import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BLOCK_SIZE_KEY } from '../../../utils/dailyBlock';
import {
  DEFAULT_WOODPECKER_FILTERS,
  WOODPECKER_ACTIVE_KEY,
  WOODPECKER_SESSION_KEY,
  WOODPECKER_SETS_KEY,
  loadActiveSetId,
  loadWoodpeckerSets,
  recordWoodpeckerResult,
  saveActiveSetId,
  saveWoodpeckerSets,
  startNextCycle,
  type WoodpeckerCycle,
  type WoodpeckerSet,
} from '../../../utils/woodpecker';

// Los mocks leen estos datos al importarse, antes que el resto del módulo.
const h = vi.hoisted(() => {
  const midFen = (n: number): string => {
    const file = n % 8;
    const rank = 3 + (Math.floor(n / 8) % 4);
    const turn = Math.floor(n / 32) % 2 ? 'b' : 'w';
    const rows: string[] = [];
    for (let r = 8; r >= 1; r -= 1) {
      if (r === 8) rows.push('rnbqkbnr');
      else if (r === 7) rows.push('pppppppp');
      else if (r === 2) rows.push('PPPPPPPP');
      else if (r === 1) rows.push('RNBQKBNR');
      else if (r === rank) rows.push(file === 0 ? 'P7' : file === 7 ? '7P' : `${file}P${7 - file}`);
      else rows.push('8');
    }
    return `${rows.join('/')} ${turn} KQkq - 0 1`;
  };
  const endFen = (n: number): string => {
    const file = n % 8;
    const rank = 2 + (Math.floor(n / 8) % 6);
    const rows: string[] = [];
    for (let r = 8; r >= 1; r -= 1) {
      if (r === 1) rows.push('K6k');
      else if (r === rank) rows.push(file === 0 ? 'R7' : file === 7 ? '7R' : `${file}R${7 - file}`);
      else rows.push('8');
    }
    return `${rows.join('/')} w - - 0 1`;
  };
  const game = { opponent: 'x', color: 'W', result: 'L' };
  const blunder = (n: number) => ({
    id: `b${n}`,
    gameId: `g-b${n}`,
    ply: 30,
    fenBefore: midFen(n),
    playedSan: 'Kb1',
    bestMoveUci: 'e2e4',
    cpLoss: 300,
    evalBefore: 0,
    evalAfter: -300,
    reviewCount: 0,
    solvedCount: 0,
    confidence: 2,
    archived: false,
    createdAt: 1,
    game,
  });
  const endgame = (n: number) => ({
    id: `e${n}`,
    gameId: `g-e${n}`,
    ply: 60,
    fen: endFen(n),
    materialDelta: 1,
    endgameType: 'rook',
    reviewCount: 0,
    solvedCount: 0,
    archived: false,
    createdAt: 1,
    game,
  });
  return {
    makeBlunder: blunder,
    makeEndgame: endgame,
    conceptsError: null as string | null,
    blunders: [] as unknown[],
    endgames: [] as unknown[],
    solve: vi.fn(),
    review: vi.fn(),
    postTrainingSession: vi.fn(),
    putTrainingSession: vi.fn(),
    postTrainingAttempts: vi.fn(),
    confirm: vi.fn(),
    download: vi.fn(),
    navigate: vi.fn(),
  };
});

// Todo lo que toca la red o el motor se reemplaza: acá importa el recorrido del Woodpecker.
vi.mock('../../../api/client', () => ({
  postTrainingSession: (...a: unknown[]) => h.postTrainingSession(...a),
  putTrainingSession: (...a: unknown[]) => h.putTrainingSession(...a),
  postTrainingAttempts: (...a: unknown[]) => h.postTrainingAttempts(...a),
}));
vi.mock('../../../utils/exportUtils', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../utils/exportUtils')>()),
  downloadFile: (...a: unknown[]) => h.download(...a),
}));
vi.mock('../../../hooks/useBlunderDrills', () => {
  const value = { drills: h.blunders, loading: false, solve: (...a: unknown[]) => h.solve(...a) };
  return { useBlunderDrills: () => value };
});
vi.mock('../../../hooks/useEndgameDrills', () => {
  const value = { drills: h.endgames, loading: false, review: (...a: unknown[]) => h.review(...a) };
  return { useEndgameDrills: () => value };
});
vi.mock('../../../hooks/useConcepts', () => {
  const concepts: unknown[] = [];
  return { useConcepts: () => ({ concepts, loading: false, error: h.conceptsError }) };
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
vi.mock('../CalculationExercise', () => ({ default: () => <div data-testid="calc" /> }));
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

import WoodpeckerView from './WoodpeckerView';

/* ───────────────────────── Ayudas ───────────────────────── */

/** Navegación real: la vista cambia de tab como lo hace `ChessDashboard`. */
const Harness = ({ start }: { start: string }) => {
  const [tab, setTab] = useState(start);
  return (
    <WoodpeckerView
      activeTab={tab}
      onNavigate={t => {
        h.navigate(t);
        setTab(t);
      }}
    />
  );
};

const shownId = (): string | null => {
  const el = screen.queryByTestId('puzzle') ?? screen.queryByTestId('playout');
  return el?.getAttribute('data-id') ?? null;
};

const answer = (correct: boolean) => {
  const name = screen.queryByTestId('playout') ? 'playout' : 'puzzle';
  fireEvent.click(screen.getByText(`${name}-${correct ? 'ok' : 'fail'}`));
};

const next = (last = false) => fireEvent.click(screen.getByRole('button', { name: last ? 'Ver resumen' : 'Siguiente →' }));

const frozen = (n: number, over: Partial<WoodpeckerSet> = {}): WoodpeckerSet => ({
  id: 'set-1',
  name: 'Mi set',
  createdAt: 1,
  filters: { ...DEFAULT_WOODPECKER_FILTERS, origins: [...DEFAULT_WOODPECKER_FILTERS.origins] },
  items: Array.from({ length: n }, (_, i) => ({ kind: 'blunder' as const, id: `b${i}` })),
  cycles: [],
  ...over,
});

const seed = (set: WoodpeckerSet) => {
  saveWoodpeckerSets([set]);
  saveActiveSetId(set.id);
};

const setBlockSize = (n: number) => window.localStorage.setItem(BLOCK_SIZE_KEY, JSON.stringify(n));

const progress = () => screen.findByTestId('woodpecker-session-progress');

const storedSet = (): WoodpeckerSet => loadWoodpeckerSets()[0];

beforeEach(() => {
  window.localStorage.clear();
  h.conceptsError = null;
  h.blunders.length = 0;
  h.endgames.length = 0;
  for (let i = 0; i < 45; i += 1) h.blunders.push(h.makeBlunder(i));
  for (let i = 0; i < 10; i += 1) h.endgames.push(h.makeEndgame(i));
  for (const fn of [h.solve, h.review, h.postTrainingSession, h.putTrainingSession, h.postTrainingAttempts, h.download, h.navigate]) {
    fn.mockReset();
  }
  h.solve.mockResolvedValue(undefined);
  h.review.mockResolvedValue(undefined);
  h.postTrainingAttempts.mockResolvedValue(undefined);
  h.confirm.mockReset().mockResolvedValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/* ───────────────────────── Constructor → set congelado ───────────────────────── */

describe('WoodpeckerView · «Tu set»', () => {
  it('«Congelar set» guarda el set (y lo deja activo) y lleva a los ciclos', async () => {
    h.blunders.length = 30;
    render(<Harness start="woodpecker-set" />);
    await waitFor(() => expect(screen.getByTestId('woodpecker-count')).toHaveTextContent('Hay 40 posiciones que cumplen'));
    expect(screen.getByTestId('woodpecker-shortfall')).toHaveTextContent('Tu set queda con 40 de 60 posiciones');

    fireEvent.click(screen.getByRole('button', { name: 'Congelar set' }));

    const sets = loadWoodpeckerSets();
    expect(sets).toHaveLength(1);
    expect(sets[0].items).toHaveLength(40);
    expect(sets[0].cycles).toEqual([]);
    expect(loadActiveSetId()).toBe(sets[0].id);
    expect(h.navigate).toHaveBeenCalledWith('woodpecker');
    expect(await screen.findByText('Ciclos de Woodpecker')).toBeInTheDocument();
  });

  it('el set congelado no cambia al responder, recargar ni cuando aparecen drills nuevos', async () => {
    seed(frozen(12));
    setBlockSize(10);
    const before = storedSet().items;

    const first = render(<Harness start="woodpecker-sesion" />);
    await progress();
    answer(true);
    next();
    first.unmount();

    // Aparecen drills nuevos y se «recarga» la vista.
    for (let i = 100; i < 110; i += 1) h.blunders.push(h.makeBlunder(i));
    render(<Harness start="woodpecker" />);
    await screen.findByText('Ciclos de Woodpecker');

    expect(storedSet().items).toEqual(before);
    expect(storedSet().items).toHaveLength(12);
  });

  it('un set nuevo archiva el anterior sin borrarlo y queda uno solo activo', async () => {
    seed(frozen(5, { id: 'viejo', name: 'Set viejo' }));
    h.blunders.length = 20;
    render(<Harness start="woodpecker-set" />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Congelar set' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Congelar set' }));

    const sets = loadWoodpeckerSets();
    expect(sets).toHaveLength(2);
    expect(sets[0].id).toBe('viejo');
    expect(sets[0].archivedAt).toBeTypeOf('number');
    expect(sets[1].archivedAt).toBeUndefined();
    expect(loadActiveSetId()).toBe(sets[1].id);
    expect(await screen.findByText('Sets anteriores')).toBeInTheDocument();
    expect(screen.getByText('Set viejo')).toBeInTheDocument();
  });

  it('si falla useConcepts avisa y no deja congelar (no se sabe qué blitz proteger)', async () => {
    h.conceptsError = 'sin red';
    render(<Harness start="woodpecker-set" />);
    expect(await screen.findByTestId('woodpecker-load-error')).toHaveTextContent('sin red');
    expect(screen.getByRole('button', { name: 'Congelar set' })).toBeDisabled();
    expect(loadWoodpeckerSets()).toHaveLength(0);
  });
});

/* ───────────────────────── Sesión ───────────────────────── */

describe('WoodpeckerView · sesión', () => {
  it.each([
    [undefined, 18],
    [15, 15],
    [20, 20],
    [10, 10],
  ])('con tamaño de bloque %s toma %i posiciones pendientes', async (stored, expected) => {
    seed(frozen(40));
    if (stored !== undefined) setBlockSize(stored);
    render(<Harness start="woodpecker-sesion" />);
    expect(await progress()).toHaveTextContent(`1 / ${expected} · 0 min`);
    // En el orden congelado.
    expect(shownId()).toBe('b0');
    // El ciclo 1 se abre al entrar a la primera sesión.
    await waitFor(() => expect(storedSet().cycles).toHaveLength(1));
    expect(storedSet().cycles[0]).toMatchObject({ number: 1, results: [] });
  });

  it('si quedan menos pendientes que el tamaño, la sesión es más corta', async () => {
    let set = startNextCycle(frozen(40), 100);
    for (let i = 0; i < 38; i += 1) {
      set = recordWoodpeckerResult(set, { kind: 'blunder', id: `b${i}`, outcome: 'correct', seconds: 5 }, 200 + i);
    }
    seed(set);
    render(<Harness start="woodpecker-sesion" />);
    expect(await progress()).toHaveTextContent('1 / 2 ·');
    expect(shownId()).toBe('b38');
  });

  it('responder guarda el resultado en el ciclo local y NO toca el SRS ni la base', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const drillsBefore = JSON.stringify([h.blunders, h.endgames]);
    seed(frozen(10));
    setBlockSize(10);

    render(<Harness start="woodpecker-sesion" />);
    await progress();
    // Táctica en modo Resolver; no hay modo Cálculo (escribiría training_attempts).
    expect(screen.queryByRole('tab', { name: 'Cálculo' })).toBeNull();

    for (let i = 0; i < 10; i += 1) {
      expect(shownId()).toBe(`b${i}`);
      answer(i % 2 === 0);
      // Un segundo toque del mismo tablero no cuenta dos veces.
      answer(i % 2 === 0);
      next(i === 9);
    }

    expect(await screen.findByTestId('woodpecker-session-summary')).toBeInTheDocument();
    expect(screen.getByText(/5 \/ 10 aciertos/)).toBeInTheDocument();

    const cycle = storedSet().cycles[0];
    expect(cycle.results).toHaveLength(10);
    expect(cycle.results.map(r => r.outcome)).toEqual(
      Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? 'correct' : 'wrong'))
    );
    expect(cycle.results.every(r => typeof r.seconds === 'number')).toBe(true);
    expect(cycle.finishedAt).toBeTypeOf('number');

    expect(h.solve).not.toHaveBeenCalled();
    expect(h.review).not.toHaveBeenCalled();
    expect(h.postTrainingSession).not.toHaveBeenCalled();
    expect(h.putTrainingSession).not.toHaveBeenCalled();
    expect(h.postTrainingAttempts).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    // confidence, reviewCount y solvedCount quedan como estaban.
    expect(JSON.stringify([h.blunders, h.endgames])).toBe(drillsBefore);
  });

  it('los finales se juegan con PlayoutBoard y también quedan solo en el ciclo', async () => {
    seed(
      frozen(0, {
        items: [
          { kind: 'endgame', id: 'e0' },
          { kind: 'blunder', id: 'b0' },
        ],
      })
    );
    render(<Harness start="woodpecker-sesion" />);
    await progress();
    expect(screen.getByTestId('playout')).toHaveAttribute('data-id', 'e0');
    answer(false);
    next();
    expect(shownId()).toBe('b0');
    expect(storedSet().cycles[0].results).toEqual([expect.objectContaining({ kind: 'endgame', id: 'e0', outcome: 'wrong' })]);
    expect(h.review).not.toHaveBeenCalled();
    expect(h.solve).not.toHaveBeenCalled();
  });

  it('recargar a mitad de sesión retoma en la siguiente posición sin repetir resultados', async () => {
    seed(frozen(10));
    setBlockSize(10);
    const first = render(<Harness start="woodpecker-sesion" />);
    await progress();
    answer(true);
    next();
    answer(false);
    first.unmount();

    expect(window.localStorage.getItem(WOODPECKER_SESSION_KEY)).not.toBeNull();
    render(<Harness start="woodpecker-sesion" />);
    expect(await progress()).toHaveTextContent('3 / 10');
    expect(shownId()).toBe('b2');
    expect(storedSet().cycles[0].results.map(r => r.id)).toEqual(['b0', 'b1']);
  });

  it('salir pide confirmación, deja la sesión guardada y vuelve a Hoy', async () => {
    seed(frozen(10));
    setBlockSize(10);
    render(<Harness start="woodpecker-sesion" />);
    await progress();

    h.confirm.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Salir de Woodpecker' }));
    await waitFor(() => expect(h.confirm).toHaveBeenCalledTimes(1));
    expect(h.navigate).not.toHaveBeenCalledWith('hoy');

    fireEvent.click(screen.getByRole('button', { name: 'Salir de Woodpecker' }));
    await waitFor(() => expect(h.navigate).toHaveBeenCalledWith('hoy'));
    expect(window.localStorage.getItem(WOODPECKER_SESSION_KEY)).not.toBeNull();
  });

  it('una posición que ya no llega desde la API se muestra «no disponible» y cuenta como salteada', async () => {
    seed(
      frozen(0, {
        items: [
          { kind: 'blunder', id: 'b0' },
          { kind: 'blunder', id: 'ya-no-existe' },
          { kind: 'blunder', id: 'b1' },
        ],
      })
    );
    render(<Harness start="woodpecker-sesion" />);
    await progress();
    answer(true);
    next();

    expect(screen.getByTestId('woodpecker-unavailable')).toHaveTextContent('Posición no disponible');
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como salteada' }));
    // El ciclo sigue con la próxima posición.
    expect(shownId()).toBe('b1');
    expect(storedSet().cycles[0].results).toEqual([
      expect.objectContaining({ id: 'b0', outcome: 'correct' }),
      { kind: 'blunder', id: 'ya-no-existe', outcome: 'skipped' },
    ]);

    answer(true);
    next(true);
    const done = await screen.findByTestId('woodpecker-cycle-done');
    expect(done).toHaveTextContent('Ciclo 1 terminado');
    expect(done).toHaveTextContent('2 / 3 resueltos');
  });

  it('«Saltar» una posición disponible la marca salteada sin tocar el SRS', async () => {
    seed(frozen(10));
    setBlockSize(10);
    render(<Harness start="woodpecker-sesion" />);
    await progress();
    fireEvent.click(screen.getByRole('button', { name: 'Saltar' }));
    expect(shownId()).toBe('b1');
    expect(storedSet().cycles[0].results).toEqual([{ kind: 'blunder', id: 'b0', outcome: 'skipped' }]);
    expect(h.solve).not.toHaveBeenCalled();
  });

  it('sin set activo no arranca nada y ofrece armar uno', async () => {
    render(<Harness start="woodpecker-sesion" />);
    expect(await screen.findByText('Todavía no hay un set activo.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Armar mi set' }));
    expect(h.navigate).toHaveBeenCalledWith('woodpecker-set');
  });
});

/* ───────────────────────── Fin de ciclo ───────────────────────── */

describe('WoodpeckerView · fin de ciclo', () => {
  it('al cerrar el ciclo muestra el resumen y «Arrancar ciclo 2» no arranca solo', async () => {
    seed(frozen(2));
    setBlockSize(10);
    render(<Harness start="woodpecker-sesion" />);
    await progress();
    answer(true);
    next();
    answer(false);
    next(true);

    const done = await screen.findByTestId('woodpecker-cycle-done');
    expect(done).toHaveTextContent('Ciclo 1 terminado');
    expect(done).toHaveTextContent('2 / 2 resueltos');
    expect(done).toHaveTextContent('50 % de acierto');
    expect(done).toHaveTextContent('sin ciclo anterior');

    // El ciclo 2 espera al botón.
    expect(storedSet().cycles).toHaveLength(1);
    expect(storedSet().cycles[0].finishedAt).toBeTypeOf('number');

    fireEvent.click(screen.getByRole('button', { name: 'Arrancar ciclo 2' }));
    await waitFor(() => expect(storedSet().cycles).toHaveLength(2));
    expect(storedSet().cycles[1]).toMatchObject({ number: 2, results: [] });
    // Ciclo 2: arranca otra vez desde la primera posición del set congelado.
    expect(await progress()).toHaveTextContent('1 / 2');
    expect(shownId()).toBe('b0');
  });

  it('con el ciclo ya cerrado, la sesión ofrece «Arrancar ciclo N+1» en vez de reabrirlo', async () => {
    let set = startNextCycle(frozen(1), 100);
    set = recordWoodpeckerResult(set, { kind: 'blunder', id: 'b0', outcome: 'correct', seconds: 9 }, 150);
    seed(set);
    render(<Harness start="woodpecker-sesion" />);
    expect(await screen.findByText('Ciclo 1 terminado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Arrancar ciclo 2' })).toBeInTheDocument();
    expect(storedSet().cycles).toHaveLength(1);
  });
});

/* ───────────────────────── Tabla de ciclos ───────────────────────── */

const cycle = (
  number: number,
  start: Date,
  end: Date,
  outcomes: ['correct' | 'wrong', number][]
): WoodpeckerCycle => ({
  number,
  startedAt: start.getTime(),
  finishedAt: end.getTime(),
  results: outcomes.map(([outcome, seconds], i) => ({ kind: 'blunder' as const, id: `b${i}`, outcome, seconds })),
});

describe('WoodpeckerView · ciclos', () => {
  it('la tabla muestra fechas, resueltos, % de acierto, tiempo total y la comparación con el ciclo anterior', async () => {
    seed(
      frozen(4, {
        cycles: [
          cycle(1, new Date(2027, 0, 5, 10), new Date(2027, 0, 9, 18), [
            ['correct', 600],
            ['correct', 600],
            ['wrong', 600],
            ['wrong', 600],
          ]),
          cycle(2, new Date(2027, 0, 10, 10), new Date(2027, 0, 13, 18), [
            ['correct', 400],
            ['correct', 400],
            ['correct', 400],
            ['wrong', 400],
          ]),
        ],
      })
    );
    render(<Harness start="woodpecker" />);
    await screen.findByText('Ciclos de Woodpecker');

    for (const header of ['Ciclo', 'Fechas', 'Resueltos', '% acierto', 'Tiempo total', 'vs ciclo anterior']) {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
    const row1 = within(screen.getByTestId('cycle-row-1'));
    expect(row1.getByText('05/01 a 09/01')).toBeInTheDocument();
    expect(row1.getByText('4 / 4')).toBeInTheDocument();
    expect(row1.getByText('50 %')).toBeInTheDocument();
    expect(row1.getByText('40 min')).toBeInTheDocument();
    expect(row1.getByText('sin ciclo anterior')).toBeInTheDocument();

    const row2 = within(screen.getByTestId('cycle-row-2'));
    expect(row2.getByText('10/01 a 13/01')).toBeInTheDocument();
    expect(row2.getByText('75 %')).toBeInTheDocument();
    expect(row2.getByText('27 min')).toBeInTheDocument();
    expect(row2.getByText('+25 pts · −13 min')).toBeInTheDocument();
  });

  it('si falta el tiempo de una posición, el tiempo es «sin dato» y no entra en el delta', async () => {
    const noTime: WoodpeckerCycle = {
      number: 2,
      startedAt: new Date(2027, 0, 10).getTime(),
      finishedAt: new Date(2027, 0, 11).getTime(),
      results: [
        { kind: 'blunder', id: 'b0', outcome: 'correct', seconds: 30 },
        { kind: 'blunder', id: 'b1', outcome: 'correct' },
      ],
    };
    seed(
      frozen(2, {
        cycles: [
          cycle(1, new Date(2027, 0, 5), new Date(2027, 0, 6), [
            ['correct', 100],
            ['wrong', 100],
          ]),
          noTime,
        ],
      })
    );
    render(<Harness start="woodpecker" />);
    await screen.findByText('Ciclos de Woodpecker');
    const row2 = within(screen.getByTestId('cycle-row-2'));
    expect(row2.getByText('+50 pts · sin dato')).toBeInTheDocument();
    // La celda de «Tiempo total» también dice «sin dato».
    expect(row2.getByText('sin dato')).toBeInTheDocument();
  });

  it('el ciclo en curso no se compara todavía', async () => {
    seed(
      frozen(4, {
        cycles: [
          cycle(1, new Date(2027, 0, 5), new Date(2027, 0, 6), [
            ['correct', 10],
            ['correct', 10],
            ['correct', 10],
            ['correct', 10],
          ]),
          { number: 2, startedAt: new Date(2027, 0, 8).getTime(), results: [{ kind: 'blunder', id: 'b0', outcome: 'wrong', seconds: 5 }] },
        ],
      })
    );
    render(<Harness start="woodpecker" />);
    await screen.findByText('Ciclos de Woodpecker');
    expect(within(screen.getByTestId('cycle-row-2')).getByText('en curso')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Seguir ciclo 2' })).toBeInTheDocument();
  });

  it('sin set activo ofrece armar uno', async () => {
    render(<Harness start="woodpecker" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Armar mi set' }));
    expect(h.navigate).toHaveBeenCalledWith('woodpecker-set');
  });
});

/* ───────────────────────── Tablero físico ───────────────────────── */

describe('WoodpeckerView · modo tablero físico', () => {
  beforeEach(() => {
    window.localStorage.setItem('chess-dashboard-physical-board', 'true');
    setBlockSize(10);
  });

  it('usa PhysicalBoardExercise sin mostrar la solución hasta «Mostrar solución»', async () => {
    seed(frozen(10));
    render(<Harness start="woodpecker-sesion" />);
    await progress();

    // No hay tableros interactivos de pantalla: se juega en el tablero físico.
    expect(screen.queryByTestId('puzzle')).toBeNull();
    expect(screen.getByRole('button', { name: 'Mostrar solución' })).toBeInTheDocument();
    expect(screen.queryByText(/Mejor jugada/)).toBeNull();
    expect(screen.queryByText(/Jugaste en la partida/)).toBeNull();
    expect(screen.queryByText(/Confianza SRS/)).toBeNull();
    expect(screen.queryByText('Error de cálculo o estrategia')).toBeNull();
    // El interruptor del tablero físico sigue a la vista.
    expect(screen.getByRole('switch')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    expect(screen.getByText(/Mejor jugada/)).toBeInTheDocument();
    // Sin SRS no hay confianza que elegir.
    expect(screen.queryByText(/Confianza SRS/)).toBeNull();
  });

  it('«La encontré» y «La fallé» guardan en el ciclo local, no en el SRS ni en training_attempts', async () => {
    seed(frozen(10));
    render(<Harness start="woodpecker-sesion" />);
    await progress();

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    fireEvent.click(screen.getByRole('button', { name: 'La encontré' }));
    expect(await screen.findByText('Anotado como correcto')).toBeInTheDocument();
    expect(storedSet().cycles[0].results).toEqual([expect.objectContaining({ id: 'b0', outcome: 'correct' })]);

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await progress()).toHaveTextContent('2 / 10');
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    fireEvent.click(screen.getByRole('button', { name: 'La fallé' }));
    // Sin pregunta de candidatas: ese camino escribiría training_attempts.
    expect(await screen.findByText('Anotado como fallado')).toBeInTheDocument();
    expect(storedSet().cycles[0].results.map(r => r.outcome)).toEqual(['correct', 'wrong']);

    expect(h.solve).not.toHaveBeenCalled();
    expect(h.review).not.toHaveBeenCalled();
    expect(h.postTrainingAttempts).not.toHaveBeenCalled();
    expect(h.postTrainingSession).not.toHaveBeenCalled();
    expect(h.putTrainingSession).not.toHaveBeenCalled();
  });
});

/* ───────────────────────── Export ───────────────────────── */

describe('WoodpeckerView · exportar el set completo', () => {
  const clipboard = { writeText: vi.fn() };

  beforeEach(() => {
    clipboard.writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
    seed(
      frozen(0, {
        items: [
          { kind: 'blunder', id: 'b0' },
          { kind: 'endgame', id: 'e0' },
          { kind: 'blunder', id: 'b1' },
        ],
      })
    );
  });

  it('«Exportar set (PGN)» baja el set completo con SetUp/FEN y sin soluciones', async () => {
    render(<Harness start="woodpecker" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Exportar set (PGN)' }));

    expect(h.download).toHaveBeenCalledTimes(1);
    const [pgn, filename] = h.download.mock.calls[0] as [string, string];
    expect(filename).toBe('woodpecker-mi-set.pgn');
    expect(pgn.match(/\[SetUp "1"\]/g)).toHaveLength(3);
    expect(pgn.match(/\[FEN "/g)).toHaveLength(3);
    expect(pgn).not.toContain('Tipo de error');
    expect(pgn).not.toContain('Mejor');
  });

  it('con «Incluir soluciones» baja además el archivo de soluciones', async () => {
    render(<Harness start="woodpecker" />);
    fireEvent.click(await screen.findByLabelText('Incluir soluciones'));
    fireEvent.click(screen.getByRole('button', { name: 'Exportar set (PGN)' }));

    expect(h.download).toHaveBeenCalledTimes(2);
    expect(h.download.mock.calls[0][1]).toBe('woodpecker-mi-set.pgn');
    expect(h.download.mock.calls[0][0]).not.toContain('Tipo de error');
    expect(h.download.mock.calls[1][1]).toBe('woodpecker-mi-set-soluciones.pgn');
    expect(h.download.mock.calls[1][0]).toContain('Tipo de error');
    expect(h.download.mock.calls[1][0]).toContain('e4');
  });

  it('«Copiar FENs» copia solo las posiciones, en el orden del set', async () => {
    render(<Harness start="woodpecker" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar FENs' }));
    await waitFor(() => expect(clipboard.writeText).toHaveBeenCalledTimes(1));
    const text = clipboard.writeText.mock.calls[0][0] as string;
    const lines = text.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe(`1. ${(h.blunders[0] as { fenBefore: string }).fenBefore}`);
    expect(lines[1]).toBe(`2. ${(h.endgames[0] as { fen: string }).fen}`);
    expect(text).not.toContain('e2e4');
  });
});

/* ───────────────────────── localStorage corrupto ───────────────────────── */

describe('WoodpeckerView · resiliencia a localStorage', () => {
  it('con todo corrupto la vista abre vacía y no se rompe', async () => {
    window.localStorage.setItem(WOODPECKER_SETS_KEY, '{{{no es json');
    window.localStorage.setItem(WOODPECKER_ACTIVE_KEY, '[[');
    window.localStorage.setItem(WOODPECKER_SESSION_KEY, 'basura');
    render(<Harness start="woodpecker" />);
    expect(await screen.findByRole('button', { name: 'Armar mi set' })).toBeInTheDocument();
  });

  it('una entrada corrupta se descarta y el resto del historial sigue', async () => {
    const good = frozen(3, { id: 'bueno', name: 'Set bueno' });
    window.localStorage.setItem(WOODPECKER_SETS_KEY, JSON.stringify([{ id: 'roto', items: 'no' }, 42, good]));
    saveActiveSetId('bueno');
    render(<Harness start="woodpecker" />);
    expect(await screen.findByText(/Set bueno · 3 posiciones/)).toBeInTheDocument();
  });

  it('si localStorage falla del todo, la vista igual abre', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    render(<Harness start="woodpecker" />);
    expect(await screen.findByRole('button', { name: 'Armar mi set' })).toBeInTheDocument();
  });
});
