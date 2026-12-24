import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import type { GameAnalysis, MoveAnalysis } from '../../../../engine/analyzeGame';
import type { Game } from '../../../../types/chess';
import { ERROR_TYPE_LABELS } from '../../../../utils/errorType';

interface BoardOptions {
  position: string;
  boardOrientation: 'white' | 'black';
  allowDragging: boolean;
  arrows: { startSquare: string; endSquare: string; color: string }[];
  onPieceDrop: (a: { sourceSquare: string; targetSquare: string | null }) => boolean;
  onSquareClick: (a: { square: string; piece: { pieceType: string } | null }) => void;
}

// jsdom no dibuja el tablero: el mock guarda las opciones para jugar y para mirar flechas.
const board = vi.hoisted(() => ({ options: null as unknown as BoardOptions }));
vi.mock('react-chessboard', () => ({
  Chessboard: ({ options }: { options: BoardOptions }) => {
    board.options = options;
    return <div data-testid="board" data-position={options.position} />;
  },
}));

// recharts tampoco mide en jsdom: tamaño fijo para que dibuje los puntos.
vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  const { cloneElement } = await import('react');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactElement<Record<string, unknown>> }) =>
      cloneElement(children, { width: 600, height: 84 }),
  };
});

// El repaso no puede disparar Stockfish: si algo llamara al análisis, este espía lo delata.
const analysisSpy = vi.hoisted(() => vi.fn());
vi.mock('../../../../hooks/useGameAnalysis', () => ({ useGameAnalysis: analysisSpy }));

// «Explicar candidatas» gasta cupo de IA: el espía confirma que el repaso nunca la llama solo.
const explainSpy = vi.hoisted(() => vi.fn());
vi.mock('../../../../api/client', () => ({ explainCandidateMoves: explainSpy }));

import GuidedReview from './GuidedReview';

// 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6: Blancas se equivoca en las jugadas 1, 3 y 5.
const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6';

const game = { id: 'g1', color: 'W', opp: 'Rival', date: '2026-12-20', pgn: PGN } as Game;

const mistake = (ply: number, bestMoveUci: string, cpLoss: number): MoveAnalysis => ({
  ply,
  cpLoss,
  quality: 'mistake',
  evalCp: -cpLoss,
  bestMoveUci,
});

const analysisWith = (moves: MoveAnalysis[]): GameAnalysis => ({
  depth: 13,
  evals: Array.from({ length: 7 }, () => 0),
  moves,
  accuracyWhite: 70,
  accuracyBlack: 90,
  blunders: 0,
  mistakes: moves.length,
  inaccuracies: 0,
});

const THREE = analysisWith([
  mistake(1, 'd2d4', 250),
  mistake(3, 'd2d4', 300),
  mistake(5, 'f1c4', 200),
]);

const drop = (from: string, to: string) =>
  act(() => {
    board.options.onPieceDrop({ sourceSquare: from, targetSquare: to });
  });

const tap = (square: string, pieceType: string | null) =>
  act(() => {
    board.options.onSquareClick({ square, piece: pieceType ? { pieceType } : null });
  });

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

const renderReview = (analysis: GameAnalysis = THREE, onClose = vi.fn()) => {
  render(<GuidedReview game={game} analysis={analysis} onClose={onClose} />);
  return onClose;
};

const errorLabels = Object.values(ERROR_TYPE_LABELS);

beforeEach(() => {
  board.options = null as unknown as BoardOptions;
});

describe('GuidedReview', () => {
  it('sin errores graves avisa y deja cerrar', () => {
    const onClose = renderReview(analysisWith([]));
    expect(screen.getByText('Repaso guiado')).toBeInTheDocument();
    expect(screen.getByText('vs Rival · 2026-12-20')).toBeInTheDocument();
    expect(screen.getByText('No hubo errores graves en esta partida.')).toBeInTheDocument();
    click('Cerrar');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('antes de revelar no muestra eval, flechas, mejor jugada ni etiqueta', () => {
    renderReview();
    expect(screen.getByText('Momento 1 de 3')).toBeInTheDocument();
    expect(screen.getByText('Jugada 1. ¿Qué jugarías?')).toBeInTheDocument();
    expect(screen.getByLabelText('Tus candidatos (opcional)')).toBeInTheDocument();
    expect(board.options.arrows).toEqual([]);
    expect(board.options.allowDragging).toBe(true);
    expect(screen.queryByText(/→/)).toBeNull();
    expect(screen.queryByText('Mejor jugada')).toBeNull();
    expect(screen.queryByText('En la partida')).toBeNull();
    expect(screen.queryByText(/−\d/)).toBeNull();
    for (const label of errorLabels) expect(screen.queryByText(label)).toBeNull();
    expect(screen.queryByText('¿La jugada correcta estaba en tu lista?')).toBeNull();
  });

  it('«Explicar candidatas» no aparece antes de revelar y sí después, sin llamar a la API sola', () => {
    renderReview();
    expect(screen.queryByRole('button', { name: 'Explicar candidatas' })).toBeNull();
    expect(screen.queryByText(/Candidatas en la jugada/)).toBeNull();

    click('No sé, mostrar');
    expect(screen.getByRole('button', { name: 'Explicar candidatas' })).toBeInTheDocument();
    expect(screen.getByText('Candidatas en la jugada 1')).toBeInTheDocument();
    expect(explainSpy).not.toHaveBeenCalled();
  });

  it('en el momento siguiente «Explicar candidatas» vuelve a esconderse hasta revelar', () => {
    renderReview();
    click('No sé, mostrar');
    click('Sí, la descarté');
    click('Siguiente momento');
    expect(screen.queryByRole('button', { name: 'Explicar candidatas' })).toBeNull();
  });

  it('una jugada correcta revela todo, sin pregunta, y deja avanzar', () => {
    renderReview();
    drop('d2', 'd4');

    expect(screen.getByText('Mejor jugada')).toBeInTheDocument();
    expect(screen.getByText('En la partida')).toBeInTheDocument();
    expect(screen.getAllByText('d4').length).toBeGreaterThan(0);
    expect(screen.getByText(/0\.0 → -2\.5/)).toBeInTheDocument();
    expect(screen.getByText('(−2.5)')).toBeInTheDocument();
    expect(errorLabels.some(l => screen.queryByText(l))).toBe(true);
    expect(board.options.allowDragging).toBe(false);
    expect(board.options.arrows).toHaveLength(2);
    expect(board.options.arrows[0].color).toContain('--win');
    expect(board.options.arrows[1].color).toContain('--loss');
    expect(screen.queryByText('¿La jugada correcta estaba en tu lista?')).toBeNull();

    click('Siguiente momento');
    expect(screen.getByText('Momento 2 de 3')).toBeInTheDocument();
    expect(board.options.arrows).toEqual([]);
  });

  it('una jugada incorrecta pregunta por la lista y no avanza hasta responder', () => {
    renderReview();
    drop('e2', 'e3');

    expect(screen.getByText('e3')).toBeInTheDocument();
    expect(screen.getByText('¿La jugada correcta estaba en tu lista?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sí, la descarté' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No, ni se me ocurrió' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Siguiente momento' })).toBeDisabled();

    click('Sí, la descarté');
    expect(screen.getByRole('button', { name: 'Siguiente momento' })).toBeEnabled();
    click('Siguiente momento');
    expect(screen.getByText('Momento 2 de 3')).toBeInTheDocument();
  });

  it('"No sé, mostrar" revela sin jugada probada y pregunta por la lista', () => {
    renderReview();
    fireEvent.change(screen.getByLabelText('Tus candidatos (opcional)'), {
      target: { value: 'Nf3, d4' },
    });
    click('No sé, mostrar');

    expect(screen.getByText('Sin jugada probada')).toBeInTheDocument();
    expect(screen.getByText('Mejor jugada')).toBeInTheDocument();
    expect(screen.getByText('Nf3, d4')).toBeInTheDocument();
    expect(board.options.arrows).toHaveLength(2);
    expect(screen.getByText('¿La jugada correcta estaba en tu lista?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Siguiente momento' })).toBeDisabled();

    click('No, ni se me ocurrió');
    click('Siguiente momento');
    expect(screen.getByText('Momento 2 de 3')).toBeInTheDocument();
  });

  it('una jugada ilegal no revela nada', () => {
    renderReview();
    drop('e2', 'e5');
    expect(screen.queryByText('Mejor jugada')).toBeNull();
    expect(board.options.arrows).toEqual([]);
  });

  it('tocar origen y destino juega la jugada y revela el momento', () => {
    renderReview();
    tap('d2', 'wP');
    tap('d4', null);

    expect(screen.getByText('Mejor jugada')).toBeInTheDocument();
    expect(screen.getByText('La encontraste')).toBeInTheDocument();
    expect(board.options.allowDragging).toBe(false);
    expect(board.options.arrows).toHaveLength(2);
  });

  describe('coronación', () => {
    // 1.h4 g5 2.hxg5 h6 3.gxh6 Nf6 4.h7 Ng8: en la jugada 5 Blancas corona con hxg8=Q.
    const promoGame = {
      ...game,
      pgn: '1. h4 g5 2. hxg5 h6 3. gxh6 Nf6 4. h7 Ng8 5. a3 a6',
    } as Game;
    const promoAnalysis = {
      ...analysisWith([mistake(9, 'h7g8q', 300)]),
      evals: Array.from({ length: 11 }, () => 0),
    };

    const startPromotion = () => {
      render(<GuidedReview game={promoGame} analysis={promoAnalysis} onClose={vi.fn()} />);
      tap('h7', 'wP');
      tap('g8', 'bN');
      expect(screen.getByText('¿Con qué pieza coronás?')).toBeInTheDocument();
      expect(screen.queryByText('Mejor jugada')).toBeNull();
    };

    it('elegir dama compara el UCI con sufijo y acierta', () => {
      startPromotion();
      click('Coronar a q');

      expect(screen.queryByText('¿Con qué pieza coronás?')).toBeNull();
      expect(screen.getByText('La encontraste')).toBeInTheDocument();
      expect(screen.getAllByText('hxg8=Q').length).toBeGreaterThan(0);
    });

    it('elegir otra pieza no coincide con la mejor jugada y pregunta por la lista', () => {
      startPromotion();
      click('Coronar a n');

      expect(screen.getByText('No era esa')).toBeInTheDocument();
      expect(screen.getByText('hxg8=N')).toBeInTheDocument();
      expect(screen.getByText('¿La jugada correcta estaba en tu lista?')).toBeInTheDocument();
    });
  });

  it('el último momento ofrece "Ver resumen" con los conteos correctos', () => {
    const onClose = renderReview();

    // 1) acierta
    drop('d2', 'd4');
    click('Siguiente momento');
    // 2) no sabe, la descartó
    click('No sé, mostrar');
    click('Sí, la descarté');
    click('Siguiente momento');
    // 3) prueba otra, no se le ocurrió
    drop('a2', 'a3');
    click('No, ni se me ocurrió');
    expect(screen.queryByRole('button', { name: 'Siguiente momento' })).toBeNull();
    click('Ver resumen');

    const stat = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
    expect(stat('Momentos repasados')).toBe('3');
    expect(stat('Jugadas probadas')).toBe('2');
    expect(stat('Aciertos')).toBe('1');
    const split = screen.getByText('Reparto de fallos').nextElementSibling;
    expect(split?.textContent).toMatch(/La descarté:\s*1/);
    expect(split?.textContent).toMatch(/No se me ocurrió:\s*1/);
    expect(screen.getByText('Acertaste')).toBeInTheDocument();
    expect(screen.getByText('Sin jugada probada')).toBeInTheDocument();
    expect(screen.getByText('Probaste a3')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);

    click('Cerrar');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('"Volver a repasar" arranca de nuevo desde el primer momento', () => {
    renderReview(analysisWith([mistake(1, 'd2d4', 250)]));
    drop('d2', 'd4');
    click('Ver resumen');
    click('Volver a repasar');
    expect(screen.getByText('Momento 1 de 1')).toBeInTheDocument();
    expect(board.options.arrows).toEqual([]);
    expect(screen.queryByText('Mejor jugada')).toBeNull();
  });

  it('en una partida con Negras el tablero se orienta desde las negras', () => {
    const black = { ...game, color: 'B' } as Game;
    render(
      <GuidedReview
        game={black}
        analysis={analysisWith([mistake(2, 'c7c5', 220)])}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('Jugada 1. ¿Qué jugarías?')).toBeInTheDocument();
    expect(screen.getByTestId('board').dataset.position).toContain(' b ');
    expect(board.options.boardOrientation).toBe('black');
  });
});

describe('GuidedReview · gráfica anti-spoiler', () => {
  // Plies propios de Blancas: 1 (100), 3 (300), 5 (200), 7 (250), 9 (150).
  // Peores 3 → plies 3, 5, 7 (momentos 1 a 3). Los demás errores propios: 1 y 9.
  const LONG_PGN = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7';
  const longGame = { ...game, pgn: LONG_PGN } as Game;
  const LONG = {
    ...analysisWith([
      mistake(1, 'd2d4', 100),
      mistake(3, 'd2d4', 300),
      mistake(5, 'd2d4', 200),
      mistake(7, 'd2d4', 250),
      mistake(9, 'd2d4', 150),
    ]),
    evals: Array.from({ length: 11 }, () => 0),
  } as GameAnalysis;

  const renderLong = () => render(<GuidedReview game={longGame} analysis={LONG} onClose={vi.fn()} />);
  const markerPlies = () =>
    screen
      .queryAllByTestId(/^eval-marker-\d+$/)
      .map(el => Number(el.getAttribute('data-testid')?.replace('eval-marker-', '')))
      .sort((a, b) => a - b);
  const hasGraph = () => screen.queryByRole('region', { name: 'Curva de evaluación' }) !== null;

  it('antes de jugar o tocar "No sé, mostrar" no hay gráfica, ni puntos, ni chips', () => {
    renderLong();
    expect(hasGraph()).toBe(false);
    expect(markerPlies()).toEqual([]);
    expect(screen.queryByRole('group', { name: 'Momentos críticos' })).toBeNull();
  });

  it('al revelar el primer momento solo se marca ese, no los que faltan ni los otros errores', () => {
    renderLong();
    click('No sé, mostrar');
    expect(hasGraph()).toBe(true);
    expect(markerPlies()).toEqual([3]);
    const chips = within(screen.getByRole('group', { name: 'Momentos críticos' })).getAllByRole('button');
    expect(chips).toHaveLength(1);
    expect(chips[0]).toHaveAttribute('aria-label', '2.Nf3, Error, peor error 1');
  });

  it('jugar la mejor jugada también revela la gráfica', () => {
    renderLong();
    drop('d2', 'd4');
    expect(hasGraph()).toBe(true);
    expect(markerPlies()).toEqual([3]);
  });

  it('en el momento siguiente la gráfica desaparece hasta revelarlo y suma solo lo ya revelado', () => {
    renderLong();
    click('No sé, mostrar');
    click('Sí, la descarté');
    click('Siguiente momento');

    expect(screen.getByText('Momento 2 de 3')).toBeInTheDocument();
    expect(hasGraph()).toBe(false);
    expect(markerPlies()).toEqual([]);

    click('No sé, mostrar');
    expect(hasGraph()).toBe(true);
    expect(markerPlies()).toEqual([3, 5]);
    // Ni el tercer peor error (ply 7) ni los errores propios menores (1 y 9) aparecen todavía.
    for (const p of [1, 7, 9]) expect(screen.queryByTestId(`eval-marker-${p}`)).toBeNull();
  });

  it('la gráfica compacta marca la posición del momento actual', () => {
    renderLong();
    click('No sé, mostrar');
    // El chip del momento actual queda presionado y el texto de abajo lo nombra.
    expect(screen.getByTestId('eval-marker-caption')).toHaveTextContent('2.Nf3 · Error');
  });

  it('el resumen muestra todos los puntos críticos y se pueden tocar', () => {
    renderLong();
    for (let i = 0; i < 3; i++) {
      click('No sé, mostrar');
      click('Sí, la descarté');
      click(i === 2 ? 'Ver resumen' : 'Siguiente momento');
    }

    expect(markerPlies()).toEqual([1, 3, 5, 7, 9]);
    expect(screen.getByTestId('eval-marker-3')).toHaveAttribute('data-marker-kind', 'worst');
    expect(screen.getByTestId('eval-marker-7')).toHaveAttribute('data-marker-kind', 'worst');
    expect(screen.getByTestId('eval-marker-1')).toHaveAttribute('data-marker-kind', 'own_error');
    expect(screen.getByTestId('eval-marker-9')).toHaveAttribute('data-marker-kind', 'own_error');
    expect(within(screen.getByRole('group', { name: 'Momentos críticos' })).getAllByRole('button')).toHaveLength(5);

    fireEvent.click(screen.getByTestId('eval-marker-9'));
    expect(screen.getByTestId('eval-marker-caption')).toHaveTextContent('5.O-O · Error');
  });

  it('el resumen no muestra blunders del rival ni el interruptor', () => {
    renderLong();
    for (let i = 0; i < 3; i++) {
      click('No sé, mostrar');
      click('Sí, la descarté');
      click(i === 2 ? 'Ver resumen' : 'Siguiente momento');
    }
    expect(screen.queryByLabelText('Mostrar blunders del rival')).toBeNull();
  });

  it('no dispara análisis nuevo en todo el recorrido', () => {
    renderLong();
    for (let i = 0; i < 3; i++) {
      click('No sé, mostrar');
      click('Sí, la descarté');
      click(i === 2 ? 'Ver resumen' : 'Siguiente momento');
    }
    expect(analysisSpy).not.toHaveBeenCalled();
  });

  it('"Volver a repasar" vuelve a ocultar la gráfica', () => {
    renderLong();
    for (let i = 0; i < 3; i++) {
      click('No sé, mostrar');
      click('Sí, la descarté');
      click(i === 2 ? 'Ver resumen' : 'Siguiente momento');
    }
    click('Volver a repasar');
    expect(hasGraph()).toBe(false);
    expect(markerPlies()).toEqual([]);
  });
});
