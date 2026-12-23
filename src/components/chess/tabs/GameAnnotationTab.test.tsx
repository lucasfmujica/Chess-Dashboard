import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, act } from '@testing-library/react';
import type { GameAnalysis, MoveAnalysis } from '../../../engine/analyzeGame';
import type { AnnotatedGame, Game } from '../../../types/chess';
import { daysAgoKey } from '../../../utils/localDate';

const h = vi.hoisted(() => ({
  games: [] as unknown[],
  annotations: [] as unknown[],
  cache: new Map<string, unknown>(),
  options: null as unknown as {
    onPieceDrop: (a: { sourceSquare: string; targetSquare: string | null }) => boolean;
  },
  fetchAnnotations: vi.fn(),
  postAnnotation: vi.fn(),
  putAnnotation: vi.fn(),
  deleteAnnotation: vi.fn(),
  analyzeAndCacheGame: vi.fn(),
  analyzeGame: vi.fn(),
}));

vi.mock('../../../api/client', () => ({
  fetchAnnotations: (...a: unknown[]) => h.fetchAnnotations(...a),
  postAnnotation: (...a: unknown[]) => h.postAnnotation(...a),
  putAnnotation: (...a: unknown[]) => h.putAnnotation(...a),
  deleteAnnotation: (...a: unknown[]) => h.deleteAnnotation(...a),
}));
vi.mock('../../../context/GamesContext', () => ({ useGames: () => ({ games: h.games }) }));
vi.mock('../../../context/UIContext', () => ({
  useUI: () => ({ pendingAnnotationGameId: null, setPendingAnnotationGameId: vi.fn() }),
}));
vi.mock('../../modals/ModalContext', () => ({ useModal: () => ({ confirm: vi.fn() }) }));
vi.mock('../../../hooks/useGameAnalysis', () => ({
  getCachedAnalysis: (pgn?: string) => (pgn ? (h.cache.get(pgn) ?? null) : null),
  analyzeAndCacheGame: (...a: unknown[]) => h.analyzeAndCacheGame(...a),
}));
vi.mock('../../../engine/analyzeGame', () => ({
  analyzeGame: (...a: unknown[]) => h.analyzeGame(...a),
}));
// El formulario trae GameViewer con motor; acá solo importa que esté abierto.
vi.mock('./annotations/AnnotationForm', () => ({ default: () => <div data-testid="annotation-form" /> }));
vi.mock('react-chessboard', () => ({
  Chessboard: ({ options }: { options: typeof h.options }) => {
    h.options = options;
    return <div data-testid="board" />;
  },
}));

import GameAnnotationTab from './GameAnnotationTab';

const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6';
// Un PGN distinto por partida: el caché de análisis se indexa por PGN.
const pgn = (extra: number) => `${PGN}${' Ba4'.repeat(extra ? 1 : 0)} ${'{c' + extra + '}'}`;

const mistake = (ply: number, bestMoveUci: string, cpLoss: number): MoveAnalysis => ({
  ply,
  cpLoss,
  quality: 'mistake',
  evalCp: -cpLoss,
  bestMoveUci,
});

const ANALYSIS: GameAnalysis = {
  depth: 13,
  evals: Array.from({ length: 7 }, () => 0),
  moves: [mistake(1, 'd2d4', 250), mistake(3, 'd2d4', 300), mistake(5, 'f1c4', 200)],
  accuracyWhite: 70,
  accuracyBlack: 90,
  blunders: 0,
  mistakes: 3,
  inaccuracies: 0,
};

const date = daysAgoKey(1);
const makeGame = (id: string, opp: string, n: number, over: Partial<Game> = {}) =>
  ({ id, opp, date, color: 'W', result: 'L', pgn: pgn(n), ...over }) as Game;

const GAMES = {
  otbAnalyzed: makeGame('g1', 'OtbConAnalisis', 1),
  otbPending: makeGame('g2', 'OtbSinAnalisis', 2),
  rapidPending: makeGame('g3', 'RapidaSinAnalisis', 3, { source: 'lichess', speed: 'rapid' }),
  classicalAnalyzed: makeGame('g4', 'ClasicaConAnalisis', 4, { source: 'lichess', speed: 'classical' }),
  blitzAnalyzed: makeGame('g5', 'BlitzAnalizada', 5, { source: 'lichess', speed: 'blitz' }),
  bulletAnalyzed: makeGame('g6', 'BulletAnalizada', 6, { source: 'lichess', speed: 'bullet' }),
  noSpeedAnalyzed: makeGame('g7', 'SinRitmoAnalizada', 7, { source: 'lichess' }),
};

// Solo filas de la cola: el estado vacío también nombra la partida en un botón.
const rowOf = (opp: string) =>
  screen.getAllByRole('listitem').find(li => li.textContent?.includes(`vs ${opp}`)) as HTMLElement;
const cardOf = (name: string) => screen.getByText(name).closest('.rounded') as HTMLElement;

const REVIEW = 'Repaso guiado';
const NEEDS = 'Analizá la partida primero';

beforeEach(() => {
  vi.clearAllMocks();
  h.cache.clear();
  h.cache.set(GAMES.otbAnalyzed.pgn!, ANALYSIS);
  h.cache.set(GAMES.classicalAnalyzed.pgn!, ANALYSIS);
  h.cache.set(GAMES.blitzAnalyzed.pgn!, ANALYSIS);
  h.cache.set(GAMES.bulletAnalyzed.pgn!, ANALYSIS);
  h.cache.set(GAMES.noSpeedAnalyzed.pgn!, ANALYSIS);
  h.games = Object.values(GAMES);
  h.annotations = [];
  h.fetchAnnotations.mockImplementation(() => Promise.resolve(h.annotations));
  Element.prototype.scrollIntoView = vi.fn();
});

const renderTab = async () => {
  render(<GameAnnotationTab />);
  // fetchAnnotations resuelve en un microtask: se espera a que el estado se asiente.
  await act(async () => {});
};

describe('GameAnnotationTab · repaso guiado en la cola', () => {
  it('ofrece el repaso en OTB y rápidas/clásicas analizadas', async () => {
    await renderTab();
    for (const opp of ['OtbConAnalisis', 'ClasicaConAnalisis']) {
      const row = rowOf(opp);
      expect(within(row).getByRole('button', { name: REVIEW })).toBeEnabled();
      expect(within(row).queryByRole('button', { name: NEEDS })).toBeNull();
    }
  });

  it('muestra "Analizá la partida primero" deshabilitado si falta el análisis', async () => {
    await renderTab();
    for (const opp of ['OtbSinAnalisis', 'RapidaSinAnalisis']) {
      const row = rowOf(opp);
      expect(within(row).getByRole('button', { name: NEEDS })).toBeDisabled();
      expect(within(row).queryByRole('button', { name: REVIEW })).toBeNull();
    }
  });

  it('nunca lo ofrece en blitz, bullet ni online sin ritmo', async () => {
    await renderTab();
    for (const opp of ['BlitzAnalizada', 'BulletAnalizada', 'SinRitmoAnalizada']) {
      const row = rowOf(opp);
      expect(within(row).queryByRole('button', { name: REVIEW })).toBeNull();
      expect(within(row).queryByRole('button', { name: NEEDS })).toBeNull();
    }
  });
});

describe('GameAnnotationTab · repaso guiado en las tarjetas', () => {
  const annotation = (id: string, gameName: string, gameId?: string) =>
    ({ id, gameName, gameId, createdAt: 1 }) as AnnotatedGame;

  beforeEach(() => {
    h.annotations = [
      annotation('a1', 'Tarjeta OTB analizada', 'g1'),
      annotation('a2', 'Tarjeta OTB sin analizar', 'g2'),
      annotation('a3', 'Tarjeta rápida sin analizar', 'g3'),
      annotation('a4', 'Tarjeta clásica analizada', 'g4'),
      annotation('a5', 'Tarjeta blitz', 'g5'),
      annotation('a6', 'Tarjeta bullet', 'g6'),
      annotation('a7', 'Tarjeta online sin ritmo', 'g7'),
      annotation('a8', 'Tarjeta sin partida'),
      annotation('a9', 'Tarjeta partida inexistente', 'zzz'),
    ];
  });

  it('habilita el botón solo con partida larga/OTB analizada', async () => {
    await renderTab();
    for (const name of ['Tarjeta OTB analizada', 'Tarjeta clásica analizada']) {
      expect(within(cardOf(name)).getByRole('button', { name: REVIEW })).toBeEnabled();
    }
  });

  it('deja deshabilitado "Analizá la partida primero" sin análisis', async () => {
    await renderTab();
    for (const name of ['Tarjeta OTB sin analizar', 'Tarjeta rápida sin analizar']) {
      expect(within(cardOf(name)).getByRole('button', { name: NEEDS })).toBeDisabled();
    }
  });

  it('no muestra nada en blitz, bullet, sin ritmo ni sin partida vinculada', async () => {
    await renderTab();
    for (const name of [
      'Tarjeta blitz',
      'Tarjeta bullet',
      'Tarjeta online sin ritmo',
      'Tarjeta sin partida',
      'Tarjeta partida inexistente',
    ]) {
      const card = cardOf(name);
      expect(within(card).queryByRole('button', { name: REVIEW })).toBeNull();
      expect(within(card).queryByRole('button', { name: NEEDS })).toBeNull();
    }
  });

  it('abre el panel al tocar el botón de la tarjeta', async () => {
    await renderTab();
    fireEvent.click(within(cardOf('Tarjeta OTB analizada')).getByRole('button', { name: REVIEW }));
    expect(screen.getByText('Momento 1 de 3')).toBeInTheDocument();
  });
});

describe('GameAnnotationTab · repaso guiado sobre el formulario', () => {
  const openForm = async (opp: string) => {
    await renderTab();
    fireEvent.click(within(rowOf(opp)).getByRole('button', { name: 'Analizar' }));
    return screen.getByTestId('annotation-form').parentElement as HTMLElement;
  };

  it('aparece arriba del post-mortem de una partida larga con análisis', async () => {
    const area = await openForm('OtbConAnalisis');
    expect(within(area).getByRole('button', { name: REVIEW })).toBeEnabled();
  });

  it('avisa que falta el análisis, deshabilitado', async () => {
    const area = await openForm('RapidaSinAnalisis');
    expect(within(area).getByRole('button', { name: NEEDS })).toBeDisabled();
  });

  it('no aparece al abrir el post-mortem de una partida blitz', async () => {
    const area = await openForm('BlitzAnalizada');
    expect(within(area).queryByRole('button', { name: REVIEW })).toBeNull();
    expect(within(area).queryByRole('button', { name: NEEDS })).toBeNull();
  });

  it('no duplica la barra cuando el panel ya está abierto para esa partida', async () => {
    const area = await openForm('OtbConAnalisis');
    fireEvent.click(within(area).getByRole('button', { name: REVIEW }));
    expect(screen.getByText('Momento 1 de 3')).toBeInTheDocument();
    expect(within(area).queryByRole('button', { name: REVIEW })).toBeNull();
  });
});

describe('GameAnnotationTab · el repaso no escribe ni analiza', () => {
  it('completarlo no guarda anotaciones, no toca el SRS y no dispara Stockfish', async () => {
    await renderTab();
    fireEvent.click(within(rowOf('OtbConAnalisis')).getByRole('button', { name: REVIEW }));

    const drop = (from: string, to: string) =>
      act(() => {
        h.options.onPieceDrop({ sourceSquare: from, targetSquare: to });
      });
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

    drop('d2', 'd4');
    press('Siguiente momento');
    press('No sé, mostrar');
    press('Sí, la descarté');
    press('Siguiente momento');
    drop('a2', 'a3');
    press('No, ni se me ocurrió');
    press('Ver resumen');
    expect(screen.getByText('Momentos repasados')).toBeInTheDocument();
    press('Cerrar');
    expect(screen.queryByText('Momentos repasados')).toBeNull();

    expect(h.postAnnotation).not.toHaveBeenCalled();
    expect(h.putAnnotation).not.toHaveBeenCalled();
    expect(h.deleteAnnotation).not.toHaveBeenCalled();
    expect(h.analyzeAndCacheGame).not.toHaveBeenCalled();
    expect(h.analyzeGame).not.toHaveBeenCalled();
    // Solo la lectura inicial de anotaciones.
    expect(h.fetchAnnotations).toHaveBeenCalledTimes(1);
  });
});
