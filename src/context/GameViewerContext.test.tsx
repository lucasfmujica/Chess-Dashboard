import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({
  useLocalEngine: vi.fn(),
}));

vi.mock('../hooks/useLocalEngine', () => ({ useLocalEngine: h.useLocalEngine }));
vi.mock('../components/chess/tabs/annotations/DiagnosticsPanel', () => ({
  default: ({ gameId }: { gameId?: string }) => <div data-testid="diagnostico">{gameId}</div>,
}));
vi.mock('../components/chess/MovesExplorer', () => ({ default: () => <div data-testid="maestros" /> }));
vi.mock('../hooks/useMyRepertoireMoves', () => ({ useMyRepertoireMoves: () => [] }));
vi.mock('../utils/openings', () => ({ useOpeningName: () => null }));
vi.mock('react-chessboard', () => ({
  Chessboard: ({ options }: { options: { position: string } }) => <div data-testid="board">{options.position}</div>,
}));

import { GameViewerProvider, useGameViewer } from './GameViewerContext';

const Opener = () => {
  const { openGameViewer } = useGameViewer();
  return (
    <button onClick={() => openGameViewer({ gameId: 'g-1', pgn: '1. e4 e5 2. Nf3 Nc6', title: 'Torneo de prueba' })}>abrir</button>
  );
};

/** Última llamada al motor: [fen, settings, enabled]. */
const lastEngineCall = () => h.useLocalEngine.mock.calls[h.useLocalEngine.mock.calls.length - 1];

describe('ventana de partida', () => {
  beforeEach(() => {
    h.useLocalEngine.mockReset();
    h.useLocalEngine.mockReturnValue({ lines: [], depth: 0, analyzing: false });
  });

  test('ofrece el motor en vivo apagado y, al encenderlo, analiza la jugada en pantalla', async () => {
    render(
      <GameViewerProvider>
        <Opener />
      </GameViewerProvider>
    );
    fireEvent.click(screen.getByText('abrir'));

    const toggle = await screen.findByRole('button', { name: 'Apagado' }, { timeout: 5000 });
    expect(lastEngineCall()[2]).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Jugada siguiente' }));
    fireEvent.click(toggle);

    expect(screen.getByRole('button', { name: 'Encendido' })).toBeInTheDocument();
    const [fen, , enabled] = lastEngineCall();
    expect(enabled).toBe(true);
    expect(fen).toBe(screen.getByTestId('board').textContent);
    expect(fen).toContain('4P3');
  });

  test('trae las mismas herramientas que el Tablero de análisis, para la partida abierta', async () => {
    render(
      <GameViewerProvider>
        <Opener />
      </GameViewerProvider>
    );
    fireEvent.click(screen.getByText('abrir'));

    expect(await screen.findByTestId('diagnostico', {}, { timeout: 5000 })).toHaveTextContent('g-1');
    expect(screen.getByTestId('maestros')).toBeInTheDocument();
  });

  test('soltar afuera algo que se arrastró desde la ventana no la cierra; un clic en el fondo sí', async () => {
    render(
      <GameViewerProvider>
        <Opener />
      </GameViewerProvider>
    );
    fireEvent.click(screen.getByText('abrir'));
    const backdrop = screen.getByRole('dialog');

    fireEvent.mouseDown(await screen.findByTestId('board', {}, { timeout: 5000 }));
    fireEvent.click(backdrop);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
