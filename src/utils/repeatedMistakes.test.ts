import { describe, it, expect } from 'vitest';
import type { BlunderDrill } from '../types/blunders';
import {
  countDrillsByPosition,
  formatMoveWithNumber,
  groupRepeatedMistakes,
  positionKey,
  uciToSan,
} from './repeatedMistakes';

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
const AFTER_D4 = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq d3 0 1';

const make = (
  id: string,
  over: Partial<BlunderDrill> = {},
  game: Partial<BlunderDrill['game']> = {}
): BlunderDrill => ({
  id,
  gameId: `g-${id}`,
  ply: 10,
  fenBefore: AFTER_E4,
  playedSan: 'e6',
  bestMoveUci: 'c7c5',
  cpLoss: 200,
  evalBefore: 0,
  evalAfter: -200,
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { opponent: 'Rival', color: 'B', result: 'L', source: 'otb', ...game },
  ...over,
});

describe('positionKey', () => {
  it('ignora los contadores de medio movimiento y de jugada', () => {
    expect(positionKey(AFTER_E4)).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3');
    expect(positionKey(AFTER_E4.replace('0 1', '7 42'))).toBe(positionKey(AFTER_E4));
  });

  it('distingue turno, derechos de enroque y casilla al paso', () => {
    const base = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    expect(positionKey(base.replace(' w ', ' b '))).not.toBe(positionKey(base));
    expect(positionKey(base.replace('KQkq', 'Kkq'))).not.toBe(positionKey(base));
    expect(positionKey(AFTER_E4.replace('e3', '-'))).not.toBe(positionKey(AFTER_E4));
  });
});

describe('countDrillsByPosition', () => {
  it('cuenta por clave EPD incluyendo todos los ritmos', () => {
    const counts = countDrillsByPosition([
      make('a', {}, { source: 'otb' }),
      make('b', { fenBefore: AFTER_E4.replace('0 1', '3 9') }, { source: 'lichess', speed: 'bullet' }),
      make('c', { fenBefore: AFTER_D4 }, { source: 'lichess', speed: 'blitz' }),
    ]);
    expect(counts.get(positionKey(AFTER_E4))).toBe(2);
    expect(counts.get(positionKey(AFTER_D4))).toBe(1);
  });
});

describe('uciToSan / formatMoveWithNumber', () => {
  it('convierte UCI a SAN y no lanza con UCI inválido', () => {
    expect(uciToSan(AFTER_E4, 'c7c5')).toBe('c5');
    expect(uciToSan(AFTER_E4, 'zzzz')).toBe('zzzz');
    expect(uciToSan('no es un fen', 'c7c5')).toBe('c7c5');
  });

  it('numera la jugada según el ply', () => {
    expect(formatMoveWithNumber('e6', 10)).toBe('5...e6');
    expect(formatMoveWithNumber('Bb5', 9)).toBe('5.Bb5');
    expect(formatMoveWithNumber('Nf3', 0)).toBe('Nf3');
  });
});

describe('groupRepeatedMistakes', () => {
  it('3 drills con la misma posición y jugada forman un grupo con ×3', () => {
    const [g, ...rest] = groupRepeatedMistakes([make('a'), make('b'), make('c')]);
    expect(rest).toHaveLength(0);
    expect(g.count).toBe(3);
    expect(g.color).toBe('B');
    expect(g.topPlayed).toEqual([{ san: 'e6', count: 3, label: '5...e6' }]);
    expect(g.bestMoveSan).toBe('c5');
    expect(g.bestMoveDiffers).toBe(false);
  });

  it('no agrupa posiciones que aparecen una sola vez', () => {
    expect(groupRepeatedMistakes([make('a'), make('b', { fenBefore: AFTER_D4 })])).toEqual([]);
  });

  it('con empate en la jugada más repetida lista todas las empatadas', () => {
    const [g] = groupRepeatedMistakes([
      make('a', { playedSan: 'e6' }),
      make('b', { playedSan: 'e6' }),
      make('c', { playedSan: 'a6', ply: 12 }),
      make('d', { playedSan: 'a6', ply: 12 }),
    ]);
    expect(g.topPlayed.map(p => p.san)).toEqual(['a6', 'e6']);
    expect(g.topPlayed.map(p => p.label)).toEqual(['6...a6', '5...e6']);
    expect(g.playedBreakdown).toHaveLength(2);
  });

  it('la mejor jugada sale del drill más reciente y marca que difiere', () => {
    const [g] = groupRepeatedMistakes([
      make('old', { bestMoveUci: 'e7e5' }, { playedDate: '2026-01-10' }),
      make('new', { bestMoveUci: 'c7c5' }, { playedDate: '2026-12-01' }),
    ]);
    expect(g.bestMoveUci).toBe('c7c5');
    expect(g.bestMoveSan).toBe('c5');
    expect(g.bestMoveDiffers).toBe(true);
    expect(g.drills.map(d => d.id)).toEqual(['new', 'old']);
  });

  it('dos drills de la misma partida en la misma posición cuentan por separado', () => {
    const [g] = groupRepeatedMistakes([make('a', { gameId: 'same' }), make('b', { gameId: 'same', ply: 14 })]);
    expect(g.count).toBe(2);
  });

  it('excluye bullet: solo-bullet no aparece y bullet + blitz no forman un grupo de 2', () => {
    const bullet = { source: 'lichess', speed: 'bullet' };
    expect(groupRepeatedMistakes([make('a', {}, bullet), make('b', {}, bullet)])).toEqual([]);
    expect(groupRepeatedMistakes([make('a', {}, bullet), make('b', {}, { source: 'lichess', speed: 'blitz' })])).toEqual(
      []
    );
  });

  it('cuenta ritmos y promedia la pérdida', () => {
    const [g] = groupRepeatedMistakes([
      make('a', { cpLoss: 100 }, { source: 'otb' }),
      make('b', { cpLoss: 300 }, { source: 'lichess', speed: 'blitz' }),
      make('c', { cpLoss: 200 }, { source: 'lichess', speed: 'blitz' }),
    ]);
    expect(g.rhythms).toEqual({ otb: 1, slow: 0, blitz: 2, bullet: 0, unknown: 0 });
    expect(g.avgCpLoss).toBe(200);
  });

  it('ordena por veces errada, luego pérdida media, luego recencia', () => {
    const posA = AFTER_E4;
    const posB = AFTER_D4;
    const posC = 'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq c3 0 1';
    const posD = 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1';
    const pair = (prefix: string, fen: string, cpLoss: number, playedDate: string) => [
      make(`${prefix}1`, { fenBefore: fen, cpLoss }, { playedDate }),
      make(`${prefix}2`, { fenBefore: fen, cpLoss }, { playedDate }),
    ];
    const groups = groupRepeatedMistakes([
      ...pair('a', posA, 200, '2026-01-01'),
      ...pair('b', posB, 400, '2026-01-01'),
      ...pair('c', posC, 200, '2026-06-01'),
      make('d1', { fenBefore: posD }),
      make('d2', { fenBefore: posD }),
      make('d3', { fenBefore: posD }),
    ]);
    expect(groups.map(g => g.key)).toEqual([
      positionKey(posD), // 3 veces
      positionKey(posB), // 2 veces, mayor pérdida
      positionKey(posC), // 2 veces, misma pérdida que A pero más reciente
      positionKey(posA),
    ]);
  });
});
