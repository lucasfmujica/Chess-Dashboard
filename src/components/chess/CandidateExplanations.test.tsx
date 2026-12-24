import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { EngineLine } from '../../hooks/useLocalEngine';

const explainSpy = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ explainCandidateMoves: explainSpy }));

// El componente no puede arrancar Stockfish en jsdom: si lo intenta, el test falla.
const engineSpy = vi.hoisted(() => vi.fn());
vi.mock('../../engine/stockfishEngine', () => ({
  StockfishEngine: class {
    constructor() {
      engineSpy();
    }
    analyzeLive() {
      return Promise.resolve();
    }
    terminate() {}
  },
}));

import CandidateExplanations from './CandidateExplanations';
import { clearCandidateExplanationsCache } from '../../hooks/useCandidateExplanations';

const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
const OTHER_FEN = 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4';

const line = (rank: number, evalCp: number, sans: string[], firstUci: string): EngineLine => ({
  rank,
  evalText: (evalCp / 100).toFixed(2),
  evalCp,
  depth: 18,
  sans,
  firstUci,
});

const LIVE = [
  line(1, 200, ['Bb5', 'a6', 'Ba4'], 'f1b5'),
  line(2, 60, ['Bc4', 'Nf6'], 'f1c4'),
  line(3, 10, ['d4', 'exd4'], 'd2d4'),
];

const ask = () => fireEvent.click(screen.getByRole('button', { name: 'Explicar candidatas' }));

beforeEach(() => {
  explainSpy.mockReset();
  engineSpy.mockReset();
  clearCandidateExplanationsCache();
});

describe('CandidateExplanations', () => {
  it('no llama a la API ni al motor hasta que se toca el botón', () => {
    render(<CandidateExplanations fen={FEN} title="Candidatas en la jugada 3.Bb5" liveLines={LIVE} />);
    expect(screen.getByText('Candidatas en la jugada 3.Bb5')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Explicar candidatas' })).toBeInTheDocument();
    expect(explainSpy).not.toHaveBeenCalled();
    expect(engineSpy).not.toHaveBeenCalled();
  });

  it('con líneas en vivo usa esas candidatas, manda etiquetas sin cifras y muestra jugada + etiqueta + línea', async () => {
    explainSpy.mockResolvedValue({
      explanations: { f1b5: 'Clava el caballo.', f1c4: 'Apunta a f7.', d2d4: 'Abre el centro.' },
      provider: 'anthropic',
    });
    render(<CandidateExplanations fen={FEN} title="Candidatas en la jugada 3.Bb5" liveLines={LIVE} />);
    ask();

    expect(await screen.findByText('Clava el caballo.')).toBeInTheDocument();
    expect(engineSpy).not.toHaveBeenCalled();
    expect(explainSpy).toHaveBeenCalledTimes(1);

    const payload = explainSpy.mock.calls[0][0];
    expect(payload.side).toBe('W');
    expect(payload.candidates.map((c: { uci: string }) => c.uci)).toEqual(['f1b5', 'f1c4', 'd2d4']);
    expect(payload.candidates[0]).toMatchObject({ san: 'Bb5', pvSan: 'Bb5 a6 Ba4', qualitative: 'Ventaja clara' });
    expect(JSON.stringify(payload)).not.toMatch(/\d+\.\d|\bcp\b/);

    expect(screen.getByText('Bb5')).toBeInTheDocument();
    expect(screen.getByText('Ventaja clara')).toBeInTheDocument();
    expect(screen.getByText('Ligera ventaja')).toBeInTheDocument();
    expect(screen.getByText('Apunta a f7.')).toBeInTheDocument();
    // Ni la cifra de Stockfish ni el botón siguen a la vista.
    expect(screen.queryByText(/2[.,]00/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Explicar candidatas' })).toBeNull();
  });

  it('con las negras a mover manda side B y lee la etiqueta desde las negras', async () => {
    explainSpy.mockResolvedValue({ explanations: { e7e5: 'Ocupa el centro.' }, provider: 'anthropic' });
    const blackFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    render(
      <CandidateExplanations
        fen={blackFen}
        title="Candidatas"
        liveLines={[line(1, -200, ['e5', 'Nf3'], 'e7e5'), line(2, -120, ['c5'], 'c7c5')]}
      />
    );
    ask();
    await screen.findByText('Ocupa el centro.');
    expect(explainSpy.mock.calls[0][0].side).toBe('B');
    expect(explainSpy.mock.calls[0][0].candidates[0].qualitative).toBe('Ventaja clara');
  });

  it('cachea por FEN: volver a la posición no repite la llamada', async () => {
    explainSpy.mockResolvedValue({ explanations: { f1b5: 'Clava el caballo.' }, provider: 'anthropic' });
    const { unmount } = render(<CandidateExplanations fen={FEN} title="T" liveLines={LIVE} />);
    ask();
    await screen.findByText('Clava el caballo.');
    unmount();

    render(<CandidateExplanations fen={FEN} title="T" liveLines={LIVE} />);
    expect(screen.getByText('Clava el caballo.')).toBeInTheDocument();
    expect(explainSpy).toHaveBeenCalledTimes(1);
  });

  it('cambiar de posición descarta el resultado anterior', async () => {
    explainSpy.mockResolvedValue({ explanations: { f1b5: 'Clava el caballo.' }, provider: 'anthropic' });
    const { rerender } = render(<CandidateExplanations fen={FEN} title="T" liveLines={LIVE} />);
    ask();
    await screen.findByText('Clava el caballo.');

    rerender(<CandidateExplanations fen={OTHER_FEN} title="T" liveLines={LIVE} />);
    await waitFor(() => expect(screen.queryByText('Clava el caballo.')).toBeNull());
    expect(screen.getByRole('button', { name: 'Explicar candidatas' })).toBeInTheDocument();
  });

  it.each([
    ['429', 'límite diario'],
    ['504', 'tardó demasiado'],
    ['503 {"error":"Falta la tabla chat_usage_daily: aplicá migrations/013"}', 'migración 013'],
    ['503 {"error":"No hay clave de narrador configurada"}', 'clave de IA'],
  ])('error %s se muestra claro y deja reintentar', async (tail, text) => {
    explainSpy.mockRejectedValue(new Error(`POST /prep?resource=explain-candidates failed: ${tail}`));
    render(<CandidateExplanations fen={FEN} title="T" liveLines={LIVE} />);
    ask();
    expect(await screen.findByRole('alert')).toHaveTextContent(new RegExp(text, 'i'));
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled();
  });

  it('sin líneas en vivo corre su propia búsqueda del motor, solo al pedir', async () => {
    render(<CandidateExplanations fen={FEN} title="T" />);
    expect(engineSpy).not.toHaveBeenCalled();
    ask();
    // El motor falso no devuelve líneas: el hook lo reporta como error limpio.
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(engineSpy).toHaveBeenCalledTimes(1);
    expect(explainSpy).not.toHaveBeenCalled();
  });
});
