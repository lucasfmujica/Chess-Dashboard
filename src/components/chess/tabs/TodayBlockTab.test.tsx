import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor , within } from '@testing-library/react';
import { BLOCK_SESSION_KEY, BLOCK_SIZE_KEY, type BlockSession } from '../../../utils/dailyBlock';

// Los mocks leen estos datos al importarse el componente, antes que el resto
// del módulo: por eso se arman dentro de vi.hoisted.
const h = vi.hoisted(() => {
  const FEN = '8/8/8/8/8/8/8/K6k w - - 0 1';
  const game = { opponent: 'x', color: 'W', result: 'L' };
  const blunder = (id: string) => ({
    id,
    gameId: `g-${id}`,
    ply: 30,
    fenBefore: FEN,
    playedSan: 'Kb1',
    bestMoveUci: 'a1a2',
    cpLoss: 300,
    evalBefore: 0,
    evalAfter: -300,
    reviewCount: 0,
    solvedCount: 0,
    archived: false,
    createdAt: 1,
    game,
  });
  const endgame = (id: string) => ({
    id,
    gameId: `g-${id}`,
    ply: 60,
    fen: FEN,
    materialDelta: 1,
    endgameType: 'pawn',
    reviewCount: 0,
    solvedCount: 0,
    archived: false,
    createdAt: 1,
    game,
  });
  const conv = (id: string) => ({
    id,
    kind: 'conversion',
    fen: FEN,
    color: 'white',
    acceptedUci: ['a1a2'],
    gameId: null,
    source: 'game',
  });
  return {
    blunders: ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'].map(blunder) as unknown[],
    endgames: ['e1', 'e2', 'e3'].map(endgame) as unknown[],
    conversion: [conv('c1'), conv('c2')] as unknown[],
    solve: vi.fn(),
    review: vi.fn(),
    record: vi.fn(),
    confirm: vi.fn(),
    postTrainingSession: vi.fn(),
    putTrainingSession: vi.fn(),
  };
});

// Todo lo que toca la red o el motor se reemplaza: acá importa el recorrido del bloque.
vi.mock('../../../api/client', () => ({
  postTrainingSession: (...a: unknown[]) => h.postTrainingSession(...a),
  putTrainingSession: (...a: unknown[]) => h.putTrainingSession(...a),
}));
vi.mock('../../../constants/conversionQueue', () => ({ ALL_CONVERSION_ITEMS: h.conversion }));
vi.mock('../../../hooks/useBlunderDrills', () => {
  const value = { drills: h.blunders, loading: false, solve: (...a: unknown[]) => h.solve(...a) };
  return { useBlunderDrills: () => value };
});
vi.mock('../../../hooks/useEndgameDrills', () => {
  const value = { drills: h.endgames, loading: false, review: (...a: unknown[]) => h.review(...a) };
  return { useEndgameDrills: () => value };
});
vi.mock('../../../hooks/useConversionQueue', () => {
  const value = { progress: {}, syncedAt: 1, record: (...a: unknown[]) => h.record(...a) };
  return { useConversionQueue: () => value };
});
vi.mock('../../../hooks/useConcepts', () => {
  const value = { concepts: [], loading: false, error: null };
  return { useConcepts: () => value };
});
vi.mock('../../../context/GamesContext', () => {
  const value = { games: [] };
  return { useGames: () => value };
});
vi.mock('../../modals/ModalContext', () => {
  const value = { confirm: (...a: unknown[]) => h.confirm(...a) };
  return { useModal: () => value };
});
vi.mock('react-chessboard', () => ({ Chessboard: () => <div data-testid="static-board" /> }));
vi.mock('../EndgameContinuationReplay', () => ({ default: () => null }));
vi.mock('../PuzzleBoard', () => ({
  default: ({ resetKey, onFirstResult }: { resetKey: string; onFirstResult: (c: boolean) => void }) => (
    <div data-testid="puzzle" data-id={resetKey}>
      <button onClick={() => onFirstResult(true)}>puzzle-ok</button>
      <button onClick={() => onFirstResult(false)}>puzzle-fail</button>
    </div>
  ),
}));
vi.mock('../PlayoutBoard', () => ({
  default: ({ resetKey, onFinish }: { resetKey: string; onFinish: (c: boolean) => void }) => (
    <div data-testid="playout" data-id={resetKey}>
      <button onClick={() => onFinish(true)}>playout-ok</button>
      <button onClick={() => onFinish(false)}>playout-fail</button>
    </div>
  ),
}));
// Cálculo real pregunta por candidatas y recién después ofrece su «Siguiente»:
// el stub separa esos dos momentos.
vi.mock('../CalculationExercise', () => ({
  default: ({
    resetKey,
    onGraded,
    onNext,
  }: {
    resetKey: string;
    onGraded: (c: boolean, g: unknown) => void;
    onNext: () => void;
  }) => (
    <div data-testid="calc" data-id={resetKey}>
      <button onClick={() => onGraded(false, 'miss')}>calc-fail</button>
      <button onClick={onNext}>calc-next</button>
    </div>
  ),
}));

import TodayBlockTab from './TodayBlockTab';

const shownId = (): string | null => {
  const el = screen.queryByTestId('puzzle') ?? screen.queryByTestId('playout') ?? screen.queryByTestId('calc');
  return el?.getAttribute('data-id') ?? null;
};

/** Responde el ejercicio en pantalla con el botón de su tablero. */
const answer = (correct: boolean) => {
  const id = shownId() as string;
  const name = screen.queryByTestId('playout') ? 'playout' : 'puzzle';
  fireEvent.click(screen.getByText(`${name}-${correct ? 'ok' : 'fail'}`));
  return id;
};

/**
 * Toca un botón de la portada recién cuando está habilitado: «Retomar» existe
 * apenas hay sesión guardada pero queda disabled hasta que cargan el chunk de
 * conversión y la sincronización, y fireEvent.click ignora los botones disabled.
 */
const clickWhenEnabled = async (name: string) => {
  const btn = await screen.findByRole('button', { name });
  await waitFor(() => expect(btn).toBeEnabled());
  fireEvent.click(btn);
};

const start = async () => {
  render(<TodayBlockTab />);
  await clickWhenEnabled('Arrancar bloque de hoy');
  await screen.findByTestId('block-progress');
};

const savedSession = (): BlockSession => JSON.parse(window.localStorage.getItem(BLOCK_SESSION_KEY) as string);

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem(BLOCK_SIZE_KEY, JSON.stringify(10));
  h.solve.mockReset().mockResolvedValue(undefined);
  h.review.mockReset().mockResolvedValue(undefined);
  h.record.mockReset().mockResolvedValue(undefined);
  h.confirm.mockReset().mockResolvedValue(true);
  h.postTrainingSession.mockReset();
  h.putTrainingSession.mockReset();
});

describe('TodayBlockTab', () => {
  it('muestra «n / total · m min» y recorre la lista congelada al responder', async () => {
    await start();
    expect(screen.getByTestId('block-progress')).toHaveTextContent('1 / 10 · 0 min');
    const frozen = savedSession().itemRefs.map(r => r.id);
    expect(frozen).toHaveLength(10);

    for (let i = 0; i < 4; i += 1) {
      expect(shownId()).toBe(frozen[i]);
      expect(screen.getByTestId('block-progress')).toHaveTextContent(`${i + 1} / 10`);
      answer(i % 2 === 0);
      fireEvent.click(screen.getByRole('button', { name: 'Siguiente →' }));
    }
    expect(shownId()).toBe(frozen[4]);
    expect(screen.getByTestId('block-progress')).toHaveTextContent('5 / 10');
  });

  it('guarda el SRS de cada tipo por su camino y no crea training_sessions', async () => {
    await start();
    const frozen = savedSession().itemRefs;
    const seen = new Set<string>();
    for (let i = 0; i < 10; i += 1) {
      const kind = frozen[i].kind;
      answer(true);
      // Un segundo toque del mismo tablero no repite el repaso.
      answer(true);
      seen.add(kind);
      fireEvent.click(screen.getByRole('button', { name: i === 9 ? 'Ver resumen' : 'Siguiente →' }));
    }
    const count = (k: string) => frozen.filter(r => r.kind === k).length;
    expect(seen).toEqual(new Set(['blunder', 'endgame', 'conversion']));
    expect(h.solve).toHaveBeenCalledTimes(count('blunder'));
    expect(h.review).toHaveBeenCalledTimes(count('endgame'));
    expect(h.record).toHaveBeenCalledTimes(count('conversion'));
    expect(h.solve).toHaveBeenCalledWith(expect.any(String), true);
    expect(h.postTrainingSession).not.toHaveBeenCalled();
    expect(h.putTrainingSession).not.toHaveBeenCalled();
  });

  it('persiste el resultado al responder, antes de «Siguiente»', async () => {
    await start();
    const first = answer(false);
    const session = savedSession();
    expect(session.currentIndex).toBe(1);
    expect(session.results).toEqual([expect.objectContaining({ id: first, outcome: 'wrong' })]);
  });

  it('salir pide confirmación y no deja repetir un ejercicio ya resuelto al retomar', async () => {
    await start();
    const frozen = savedSession().itemRefs.map(r => r.id);

    // Cancelar la confirmación deja el bloque donde estaba.
    h.confirm.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Salir del bloque' }));
    await waitFor(() => expect(h.confirm).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('block-progress')).toBeInTheDocument();

    const first = answer(true);
    fireEvent.click(screen.getByRole('button', { name: 'Salir del bloque' }));
    await clickWhenEnabled('Retomar bloque de hoy');

    await screen.findByTestId('block-progress');
    expect(screen.getByTestId('block-progress')).toHaveTextContent('2 / 10');
    expect(shownId()).toBe(frozen[1]);
    expect(shownId()).not.toBe(first);
    expect(h.solve.mock.calls.length + h.review.mock.calls.length + h.record.mock.calls.length).toBe(1);
  });

  it('recargar tras responder retoma en el siguiente ejercicio', async () => {
    const { unmount } = render(<TodayBlockTab />);
    await clickWhenEnabled('Arrancar bloque de hoy');
    await screen.findByTestId('block-progress');
    const frozen = savedSession().itemRefs.map(r => r.id);
    answer(true);
    unmount();

    render(<TodayBlockTab />);
    await clickWhenEnabled('Retomar bloque de hoy');
    await screen.findByTestId('block-progress');
    expect(shownId()).toBe(frozen[1]);
  });

  it('en Cálculo no ofrece «Siguiente →» hasta que termina el flujo de candidatas', async () => {
    await start();
    // Se saltea hasta llegar a una táctica.
    while (!shownId()?.startsWith('b')) fireEvent.click(screen.getByRole('button', { name: 'Saltar' }));
    const before = screen.getByTestId('block-progress').textContent;

    fireEvent.click(screen.getByRole('tab', { name: 'Cálculo' }));
    fireEvent.click(screen.getByText('calc-fail'));

    expect(screen.getByText('Fallado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Siguiente →' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ver resumen' })).toBeNull();
    expect(screen.getByTestId('block-progress').textContent).toBe(before);

    // El «Siguiente» propio de Cálculo (ya registrada la candidata) avanza.
    fireEvent.click(screen.getByText('calc-next'));
    await waitFor(() => expect(screen.getByTestId('block-progress').textContent).not.toBe(before));
    expect(h.solve).toHaveBeenCalledTimes(1);
  });
});

describe('TodayBlockTab · Woodpecker', () => {
  it('muestra la tarjeta «Woodpecker» debajo del bloque, con «Armar mi set» si no hay set', async () => {
    const onNavigate = vi.fn();
    render(<TodayBlockTab onNavigate={onNavigate} />);

    expect(screen.getByRole('heading', { name: 'Woodpecker' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Armar mi set' }));
    expect(onNavigate).toHaveBeenCalledWith('woodpecker-set');
    // El bloque de hoy sigue donde estaba.
    expect(await screen.findByRole('button', { name: 'Arrancar bloque de hoy' })).toBeInTheDocument();
  });

  it('la grilla suma «Woodpecker» y «Tu set» a las cuatro tarjetas de entrenamiento', () => {
    const onNavigate = vi.fn();
    render(<TodayBlockTab onNavigate={onNavigate} />);

    const grid = within(screen.getByRole('region', { name: 'Entrenamiento' }));
    const cards = grid.getAllByRole('button', { name: /(Cálculo|Finales|Conversión|Repetidas|Woodpecker|Tu set)/ });
    expect(cards).toHaveLength(6);

    fireEvent.click(grid.getByRole('button', { name: /Woodpecker/ }));
    expect(onNavigate).toHaveBeenLastCalledWith('woodpecker');
    fireEvent.click(grid.getByRole('button', { name: /^Tu set/ }));
    expect(onNavigate).toHaveBeenLastCalledWith('woodpecker-set');
    // Las cuatro de siempre siguen yendo adonde iban.
    fireEvent.click(grid.getByRole('button', { name: /Repetidas/ }));
    expect(onNavigate).toHaveBeenLastCalledWith('drills-repetidas');
  });

  it('con un set activo la grilla cuenta sus posiciones y la tarjeta ofrece seguir el ciclo', () => {
    window.localStorage.setItem(
      'chess-dashboard-woodpecker-sets',
      JSON.stringify([
        {
          id: 's1',
          name: 'Mi set',
          createdAt: 1,
          filters: {},
          items: ['b1', 'b2', 'b3'].map(id => ({ kind: 'blunder', id })),
          cycles: [],
        },
      ])
    );
    window.localStorage.setItem('chess-dashboard-woodpecker-active', JSON.stringify('s1'));
    render(<TodayBlockTab onNavigate={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Seguir ciclo 1' })).toBeInTheDocument();
    const grid = within(screen.getByRole('region', { name: 'Entrenamiento' }));
    expect(grid.getByRole('button', { name: /Woodpecker/ })).toHaveTextContent('3 posiciones');
  });

  it('el bloque de hoy sigue usando el SRS: «Cálculo» sigue disponible allí', async () => {
    await start();
    while (!shownId()?.startsWith('b')) fireEvent.click(screen.getByRole('button', { name: 'Saltar' }));
    expect(screen.getByRole('tab', { name: 'Cálculo' })).toBeInTheDocument();
    answer(true);
    expect(h.solve).toHaveBeenCalledTimes(1);
  });
});
