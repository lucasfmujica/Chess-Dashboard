import { describe, it, expect } from 'vitest';
import type { GameAnalysis, MoveAnalysis, MoveQuality } from '../engine/analyzeGame';
import {
  formatGuidedEval,
  isBestMoveMatch,
  isLongOrOtbGame,
  pickWorstMoments,
} from './guidedReview';

// 12 plies: 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Ba4 Nf6 5.O-O Be7 6.Re1 b5
const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5';

/** Mejor jugada (UCI) legal desde cada posición previa de la partida de arriba. */
const BEST: Record<number, string> = {
  1: 'd2d4',
  2: 'c7c5',
  3: 'd2d4',
  4: 'g8f6',
  5: 'f1c4',
  6: 'g8f6',
  7: 'b5c6',
  8: 'f8e7',
  9: 'd2d3',
  10: 'e8g8',
  11: 'd2d3',
  12: 'd7d6',
};

const mv = (ply: number, cpLoss: number, quality: MoveQuality, over: Partial<MoveAnalysis> = {}) =>
  ({ ply, cpLoss, quality, evalCp: 0, bestMoveUci: BEST[ply], ...over }) as MoveAnalysis;

const analysis = (moves: MoveAnalysis[]): GameAnalysis => ({
  depth: 13,
  evals: Array.from({ length: 13 }, () => 0),
  moves,
  accuracyWhite: 80,
  accuracyBlack: 80,
  blunders: 0,
  mistakes: 0,
  inaccuracies: 0,
});

describe('isLongOrOtbGame', () => {
  it.each([
    [undefined, undefined, true],
    ['otb', undefined, true],
    ['otb', 'blitz', true],
    ['lichess', 'rapid', true],
    ['lichess', 'classical', true],
    ['chesscom', 'rapid', true],
    ['chesscom', 'classical', true],
    ['lichess', 'blitz', false],
    ['chesscom', 'blitz', false],
    ['lichess', 'bullet', false],
    ['lichess', 'correspondence', false],
    ['lichess', undefined, false],
    ['chesscom', undefined, false],
  ])('source=%s speed=%s -> %s', (source, speed, expected) => {
    expect(
      isLongOrOtbGame({ source, speed } as Parameters<typeof isLongOrOtbGame>[0])
    ).toBe(expected);
  });

  it('es false sin partida', () => {
    expect(isLongOrOtbGame(null)).toBe(false);
    expect(isLongOrOtbGame(undefined)).toBe(false);
  });
});

describe('pickWorstMoments', () => {
  it('toma los 3 peores por cpLoss y los devuelve en orden de partida', () => {
    const a = analysis([
      mv(1, 160, 'mistake'),
      mv(3, 400, 'blunder'),
      mv(5, 250, 'blunder'),
      mv(7, 300, 'blunder'),
      mv(9, 180, 'mistake'),
    ]);
    const moments = pickWorstMoments({ color: 'W', pgn: PGN }, a);
    expect(moments.map(m => m.ply)).toEqual([3, 5, 7]);
    expect(moments.map(m => m.cpLoss)).toEqual([400, 250, 300]);
  });

  it('desempata por la jugada más temprana', () => {
    const a = analysis([
      mv(1, 300, 'blunder'),
      mv(3, 300, 'blunder'),
      mv(5, 300, 'blunder'),
      mv(7, 300, 'blunder'),
    ]);
    expect(pickWorstMoments({ color: 'W', pgn: PGN }, a).map(m => m.ply)).toEqual([1, 3, 5]);
  });

  it('con Blancas solo cuenta jugadas propias (plies impares)', () => {
    const a = analysis([mv(1, 200, 'mistake'), mv(2, 900, 'blunder'), mv(3, 300, 'blunder')]);
    expect(pickWorstMoments({ color: 'W', pgn: PGN }, a).map(m => m.ply)).toEqual([1, 3]);
  });

  it('con Negras solo cuenta jugadas propias (plies pares)', () => {
    const a = analysis([mv(1, 900, 'blunder'), mv(2, 200, 'mistake'), mv(4, 300, 'blunder')]);
    expect(pickWorstMoments({ color: 'B', pgn: PGN }, a).map(m => m.ply)).toEqual([2, 4]);
  });

  it('ignora inexactitudes y jugadas sin mejor jugada', () => {
    const a = analysis([
      mv(1, 60, 'inaccuracy'),
      mv(3, 500, 'blunder', { bestMoveUci: undefined }),
      mv(5, 200, 'mistake'),
    ]);
    expect(pickWorstMoments({ color: 'W', pgn: PGN }, a).map(m => m.ply)).toEqual([5]);
  });

  it('devuelve menos de 3 si no hay más errores', () => {
    const a = analysis([mv(3, 200, 'mistake')]);
    expect(pickWorstMoments({ color: 'W', pgn: PGN }, a)).toHaveLength(1);
  });

  it('devuelve [] sin errores graves', () => {
    expect(pickWorstMoments({ color: 'W', pgn: PGN }, analysis([mv(1, 10, 'good')]))).toEqual([]);
  });

  it('devuelve [] sin PGN, sin análisis o con max <= 0', () => {
    const a = analysis([mv(1, 200, 'mistake')]);
    expect(pickWorstMoments({ color: 'W', pgn: undefined }, a)).toEqual([]);
    expect(pickWorstMoments({ color: 'W', pgn: PGN }, null)).toEqual([]);
    expect(pickWorstMoments({ color: 'W', pgn: PGN }, undefined)).toEqual([]);
    expect(pickWorstMoments({ color: 'W', pgn: PGN }, a, 0)).toEqual([]);
  });

  it('saltea jugadas fuera de la partida o sin evaluación previa', () => {
    const a = analysis([
      mv(99, 500, 'blunder', { bestMoveUci: 'e2e4' }),
      mv(1, 200, 'mistake'),
    ]);
    a.evals = a.evals.slice(0, 5);
    expect(pickWorstMoments({ color: 'W', pgn: PGN }, a, 5).map(m => m.ply)).toEqual([1]);
    const b = analysis([mv(9, 200, 'mistake')]);
    b.evals = b.evals.slice(0, 5);
    expect(pickWorstMoments({ color: 'W', pgn: PGN }, b)).toEqual([]);
  });

  it('completa el momento: SAN, jugada de la partida, evaluaciones y tipo de error', () => {
    const a = analysis([mv(3, 250, 'blunder', { evalCp: -250 })]);
    a.evals[2] = 0;
    const [m] = pickWorstMoments({ color: 'W', pgn: PGN }, a);
    expect(m).toMatchObject({
      ply: 3,
      moveNumber: 2,
      playedSan: 'Nf3',
      bestMoveUci: 'd2d4',
      bestMoveSan: 'd4',
      cpLoss: 250,
      evalBefore: 0,
      evalAfter: -250,
      quality: 'blunder',
    });
    expect(m.fenBefore).toContain('4p3/4P3');
    expect(typeof m.errorType).toBe('string');
  });

  it('usa la jugada UCI como respaldo si no se puede pasar a SAN', () => {
    const a = analysis([mv(1, 200, 'mistake', { bestMoveUci: 'a1a8' })]);
    expect(pickWorstMoments({ color: 'W', pgn: PGN }, a)[0].bestMoveSan).toBe('a1a8');
  });

  it('numera la jugada de Negras con el mismo número que la de Blancas', () => {
    const a = analysis([mv(4, 200, 'mistake')]);
    expect(pickWorstMoments({ color: 'B', pgn: PGN }, a)[0]).toMatchObject({
      moveNumber: 2,
      playedSan: 'Nc6',
      bestMoveSan: 'Nf6',
    });
  });
});

describe('isBestMoveMatch', () => {
  it('compara UCI exacto sin distinguir mayúsculas', () => {
    expect(isBestMoveMatch('e2e4', 'e2e4')).toBe(true);
    expect(isBestMoveMatch('E2E4', 'e2e4')).toBe(true);
    expect(isBestMoveMatch('e2e3', 'e2e4')).toBe(false);
  });

  it('incluye el sufijo de coronación', () => {
    expect(isBestMoveMatch('a7a8q', 'a7a8q')).toBe(true);
    expect(isBestMoveMatch('a7a8n', 'a7a8q')).toBe(false);
    expect(isBestMoveMatch('a7a8', 'a7a8q')).toBe(false);
  });
});

describe('formatGuidedEval', () => {
  it('da signo explícito y marca los mates', () => {
    expect(formatGuidedEval(150)).toBe('+1.5');
    expect(formatGuidedEval(-230)).toBe('-2.3');
    expect(formatGuidedEval(0)).toBe('0.0');
    expect(formatGuidedEval(9990)).toBe('#');
    expect(formatGuidedEval(-9990)).toBe('-#');
  });
});
