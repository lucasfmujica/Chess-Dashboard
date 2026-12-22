import { describe, it, expect } from 'vitest';
import {
  errorTypeOf,
  ERROR_TYPE_LABELS,
  ERROR_TYPE_ORDER,
  MAIN_ERROR_TYPES,
  type ErrorTypeInput,
} from './errorType';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

/** Posición + jugada; los números son los de un blunder típico salvo que el caso diga otra cosa. */
const drill = (over: Partial<ErrorTypeInput> & Pick<ErrorTypeInput, 'fenBefore' | 'playedSan'>): ErrorTypeInput => ({
  bestMoveUci: 'e2e4',
  ply: 30,
  evalBefore: 0,
  evalAfter: -300,
  cpLoss: 300,
  ...over,
});

describe('errorTypeOf · mate permitido', () => {
  it('Blancas: 1.f3 e5 2.g4?? deja mate en 1', () => {
    expect(
      errorTypeOf(
        drill({
          fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2',
          playedSan: 'g4',
          ply: 2,
          evalBefore: -100,
          evalAfter: -9990,
          cpLoss: 9000,
        })
      )
    ).toBe('mate_allowed');
  });

  it('Negras: 3...Nf6?? permite Qxf7#', () => {
    expect(
      errorTypeOf(
        drill({
          fenBefore: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
          playedSan: 'Nf6',
          ply: 5,
          evalBefore: 200,
          evalAfter: 9990,
          cpLoss: 9000,
        })
      )
    ).toBe('mate_allowed');
  });

  it('si evalBefore ya era mate en contra no es mate_allowed', () => {
    expect(
      errorTypeOf(
        drill({
          fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2',
          playedSan: 'g4',
          ply: 2,
          evalBefore: -9980,
          evalAfter: -9990,
          cpLoss: 10,
        })
      )
    ).not.toBe('mate_allowed');
  });
});

describe('errorTypeOf · pieza colgada', () => {
  it('Blancas: Nxe5 deja el caballo sin defensa', () => {
    expect(
      errorTypeOf(
        drill({
          fenBefore: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
          playedSan: 'Nxe5',
          bestMoveUci: 'f1b5',
          ply: 4,
        })
      )
    ).toBe('hanging_piece');
  });

  it('Negras: ...Qh4 deja la dama sin defensa frente al caballo', () => {
    expect(
      errorTypeOf(
        drill({
          fenBefore: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R b KQkq - 3 3',
          playedSan: 'Qh4',
          bestMoveUci: 'g8f6',
          ply: 5,
        })
      )
    ).toBe('hanging_piece');
  });

  const KNIGHT_UNDER_PAWN = 'rnbqkbnr/ppp2ppp/8/3pp3/8/2NP1N2/PPP1PPPP/R1BQKB1R w KQkq - 0 4';

  it('pieza defendida pero atacada por un peón, y la mejor jugada no es captura', () => {
    expect(
      errorTypeOf(drill({ fenBefore: KNIGHT_UNDER_PAWN, playedSan: 'Ne4', bestMoveUci: 'e2e4', ply: 6, cpLoss: 200 }))
    ).toBe('hanging_piece');
  });

  it('con la mejor jugada siendo captura no se marca colgada (cae en otra regla)', () => {
    const label = errorTypeOf(
      drill({ fenBefore: KNIGHT_UNDER_PAWN, playedSan: 'Ne4', bestMoveUci: 'c3d5', ply: 6, cpLoss: 200 })
    );
    expect(label).not.toBe('hanging_piece');
    // dxe4 gana un caballo por un peón: lo recoge la regla de táctica.
    expect(label).toBe('tactic_allowed');
  });

  it('pieza defendida y atacada por una de igual valor no cuenta', () => {
    expect(
      errorTypeOf(
        drill({
          fenBefore: 'rnbqkb1r/ppp2ppp/3p1n2/4p3/8/2NP1N2/PPP1PPPP/R1BQKB1R w KQkq - 0 4',
          playedSan: 'Ne4',
          bestMoveUci: 'e2e4',
          ply: 6,
          cpLoss: 200,
        })
      )
    ).not.toBe('hanging_piece');
  });

  it('en un final (≤ 6 piezas) la pieza colgada gana sobre la técnica de final', () => {
    expect(
      errorTypeOf(
        drill({
          fenBefore: '6k1/5ppp/8/8/3b4/8/5PPP/2R3K1 w - - 0 30',
          playedSan: 'Rc3',
          bestMoveUci: 'g2g3',
          ply: 60,
          cpLoss: 400,
        })
      )
    ).toBe('hanging_piece');
  });

  it('pieza defendida y atacada solo por el rey rival no está colgada (cae en técnica de final)', () => {
    // El rey negro en d5 ataca al caballo de d4, pero el peón e3 lo defiende.
    expect(
      errorTypeOf(
        drill({ fenBefore: '8/8/8/3k4/3N4/4P3/8/6K1 w - - 0 50', playedSan: 'Kg2', bestMoveUci: 'g1f2', ply: 100, cpLoss: 200 })
      )
    ).toBe('endgame_technique');
  });

  it('con cpLoss < 150 no es pieza colgada ni táctica', () => {
    const hangingFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    expect(
      errorTypeOf(drill({ fenBefore: hangingFen, playedSan: 'Nxe5', bestMoveUci: 'f1b5', ply: 4, cpLoss: 100 }))
    ).toBe('opening');
    expect(
      errorTypeOf(
        drill({ fenBefore: '6k1/5ppp/8/8/3b4/8/5PPP/2R3K1 w - - 0 30', playedSan: 'Rc3', ply: 60, cpLoss: 100 })
      )
    ).toBe('endgame_technique');
  });
});

describe('errorTypeOf · táctica permitida', () => {
  it('tenedor del caballo sobre dama y torre (Blancas)', () => {
    expect(
      errorTypeOf(drill({ fenBefore: '4k3/8/8/3n4/8/8/6PP/1R1Q2K1 w - - 0 30', playedSan: 'h3', ply: 60, cpLoss: 400 }))
    ).toBe('tactic_allowed');
  });

  it('tenedor del caballo sobre dama y torre (Negras)', () => {
    expect(
      errorTypeOf(drill({ fenBefore: '1r1q2k1/6pp/8/8/3N4/8/8/4K3 b - - 0 30', playedSan: 'h6', ply: 61, cpLoss: 400 }))
    ).toBe('tactic_allowed');
  });

  it('jaque con tenedor: ...Nf2+ sobre rey y dama', () => {
    expect(
      errorTypeOf(drill({ fenBefore: '4k3/pppp1ppp/8/8/4n3/8/PPPP2PP/3Q3K w - - 0 20', playedSan: 'a3', ply: 40, cpLoss: 500 }))
    ).toBe('tactic_allowed');
  });

  it('captura gratis de un peón que queda sin defensa', () => {
    expect(
      errorTypeOf(
        drill({
          fenBefore: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 4 4',
          playedSan: 'Bc4',
          ply: 6,
          cpLoss: 200,
        })
      )
    ).toBe('tactic_allowed');
  });
});

describe('errorTypeOf · técnica de final', () => {
  it('torre y peones contra rey solo (Blancas)', () => {
    expect(
      errorTypeOf(drill({ fenBefore: '6k1/8/8/8/8/8/5PPP/3R1K2 w - - 0 50', playedSan: 'Ke2', ply: 100, cpLoss: 200 }))
    ).toBe('endgame_technique');
  });

  it('caballo y peones contra rey solo (Blancas)', () => {
    expect(
      errorTypeOf(drill({ fenBefore: '7k/8/8/8/8/5NPP/6K1/8 w - - 0 60', playedSan: 'Kf2', ply: 120, cpLoss: 200 }))
    ).toBe('endgame_technique');
  });

  it('torre contra rey solo (Negras)', () => {
    expect(
      errorTypeOf(drill({ fenBefore: '3r1k2/5ppp/8/8/8/8/8/6K1 b - - 0 50', playedSan: 'Ke7', ply: 101, cpLoss: 200 }))
    ).toBe('endgame_technique');
  });

  it('un final con ply ≤ 24 sigue siendo final, no apertura', () => {
    expect(
      errorTypeOf(drill({ fenBefore: '6k1/8/8/8/8/8/5PPP/3R1K2 w - - 0 50', playedSan: 'Ke2', ply: 10, cpLoss: 200 }))
    ).toBe('endgame_technique');
  });
});

describe('errorTypeOf · apertura', () => {
  it('jugada lateral en la posición inicial', () => {
    expect(errorTypeOf(drill({ fenBefore: START, playedSan: 'a3', ply: 0, cpLoss: 200 }))).toBe('opening');
  });

  it('3...a6 en la Ruy López, sin nada colgado ni táctica', () => {
    expect(
      errorTypeOf(
        drill({
          fenBefore: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
          playedSan: 'a6',
          ply: 5,
          cpLoss: 200,
        })
      )
    ).toBe('opening');
  });

  it('el corte es ply 24 inclusive', () => {
    expect(errorTypeOf(drill({ fenBefore: START, playedSan: 'a3', ply: 24, cpLoss: 200 }))).toBe('opening');
    expect(errorTypeOf(drill({ fenBefore: START, playedSan: 'a3', ply: 25, cpLoss: 200 }))).toBe(
      'calculation_or_strategy'
    );
  });
});

describe('errorTypeOf · error de cálculo o estrategia', () => {
  it('medio juego con ply > 24 y nada colgado', () => {
    expect(errorTypeOf(drill({ fenBefore: START, playedSan: 'a3', ply: 30, cpLoss: 200 }))).toBe(
      'calculation_or_strategy'
    );
  });

  it('1.e4 e5 2.h3 en ply 40', () => {
    expect(errorTypeOf(drill({ fenBefore: AFTER_E4_E5, playedSan: 'h3', ply: 40, cpLoss: 200 }))).toBe(
      'calculation_or_strategy'
    );
  });
});

describe('errorTypeOf · entradas inválidas', () => {
  it('SAN que no se puede jugar → unclassified', () => {
    expect(errorTypeOf(drill({ fenBefore: START, playedSan: 'Qh8' }))).toBe('unclassified');
    expect(errorTypeOf(drill({ fenBefore: START, playedSan: '' }))).toBe('unclassified');
  });

  it('FEN inválido → unclassified, sin lanzar', () => {
    expect(() => errorTypeOf(drill({ fenBefore: 'no es un fen', playedSan: 'e4' }))).not.toThrow();
    expect(errorTypeOf(drill({ fenBefore: 'no es un fen', playedSan: 'e4' }))).toBe('unclassified');
  });
});

describe('constantes', () => {
  it('cada tipo tiene etiqueta y el orden los cubre a todos', () => {
    expect([...ERROR_TYPE_ORDER].sort()).toEqual(Object.keys(ERROR_TYPE_LABELS).sort());
    expect(MAIN_ERROR_TYPES).toEqual(ERROR_TYPE_ORDER.filter(t => t !== 'unclassified'));
  });
});
