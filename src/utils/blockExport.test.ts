import { describe, expect, it } from 'vitest';
import { blockToFenList, blockToPgn, exportBlockFilename } from './blockExport';
import type { DailyBlockItem } from './dailyBlock';
import type { BlunderDrill } from '../types/blunders';
import type { EndgameDrill } from '../types/endgames';
import type { ConversionItem } from '../constants/conversionQueue';

const FEN_W = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const FEN_B = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const FEN_END = '8/8/8/8/8/8/8/K6k w - - 0 1';
const FEN_PLAN = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';

const blunder: BlunderDrill = {
  id: 'b1',
  gameId: 'g1',
  ply: 3,
  fenBefore: FEN_W,
  playedSan: 'Qh5',
  bestMoveUci: 'g1f3',
  cpLoss: 300,
  evalBefore: 0,
  evalAfter: -300,
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { opponent: 'x', color: 'W', result: 'L' },
};

const endgame: EndgameDrill = {
  id: 'e1',
  gameId: 'g2',
  ply: 60,
  fen: FEN_END,
  materialDelta: 1,
  endgameType: 'pawn',
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { opponent: 'x', color: 'W', result: 'L' },
};

const withMoves: ConversionItem = {
  id: 'conv-001',
  fen: FEN_B,
  color: 'black',
  acceptedUci: ['e7e5', 'c7c5'],
  gameId: null,
  source: 'otb',
  kind: 'conversion',
};

const withPlan: ConversionItem = {
  id: 'drill-001',
  fen: FEN_PLAN,
  color: 'white',
  acceptedUci: [],
  plan: 'Rey a la oposición {y} después avanzar',
  gameId: null,
  source: 'guia',
  kind: 'guide',
};

const items: DailyBlockItem[] = [
  { kind: 'endgame', id: 'e1', drill: endgame },
  { kind: 'blunder', id: 'b1', drill: blunder },
  { kind: 'conversion', id: 'conv-001', item: withMoves },
  { kind: 'conversion', id: 'drill-001', item: withPlan },
];

const opts = { dayKey: '2026-07-28', errorTypeOf: () => 'hanging_piece' as const };

describe('blockToPgn', () => {
  it('arma una partida por ejercicio, con SetUp y FEN, en el orden del bloque', () => {
    const pgn = blockToPgn(items, opts);
    expect(pgn.match(/\[Event /g)).toHaveLength(items.length);
    expect(pgn.match(/\[SetUp "1"\]/g)).toHaveLength(items.length);
    for (const fen of [FEN_END, FEN_W, FEN_B, FEN_PLAN]) expect(pgn).toContain(`[FEN "${fen}"]`);
    expect(pgn.indexOf(FEN_END)).toBeLessThan(pgn.indexOf(FEN_W));
    expect(pgn).toContain('[Event "Bloque de hoy 28/07/2026"]');
    expect(pgn).toContain('[Date "2026.07.28"]');
    expect(pgn).toContain('[Round "2"]');
    expect(pgn).toContain('[White "Bloque 2/4"]');
    expect(pgn).toContain('[Black "Finales"]');
    expect(pgn).toContain('[Black "Táctica"]');
    expect(pgn).toContain('[Black "Conversión"]');
  });

  it('marca el turno que sale del FEN', () => {
    const games = blockToPgn(items, opts).split('\n\n[Event');
    expect(games[1]).toContain('{ Juegan blancas. } *');
    expect(games[2]).toContain('{ Juegan negras. } *');
  });

  it('por defecto no filtra ninguna solución', () => {
    const pgn = blockToPgn(items, opts);
    for (const leak of ['Nf3', 'g1f3', 'Qh5', 'e5', 'c5', 'Pieza colgada', 'Plan', 'oposición', 'continuación']) {
      expect(pgn).not.toContain(leak);
    }
    expect(blockToPgn(items, { ...opts, withSolutions: false })).toBe(pgn);
  });

  it('con soluciones incluye la mejor jugada, las alternativas, el plan y el tipo de error', () => {
    const games = blockToPgn(items, { ...opts, withSolutions: true }).split('\n\n[Event');
    expect(games[0]).toContain('Ver continuación de la partida en Jaque+');
    expect(games[1]).toContain('Tipo de error: Pieza colgada');
    expect(games[1]).toContain('2. Nf3');
    expect(games[1]).not.toContain('Qh5');
    expect(games[2]).toContain('1... e5');
    expect(games[2]).toContain('( 1... c5 )');
    expect(games[3]).toContain('Plan: Rey a la oposición y después avanzar');
  });

  it('saca las llaves de los comentarios', () => {
    const comments = blockToPgn(items, { ...opts, withSolutions: true }).match(/\{[^}]*\}/g) ?? [];
    expect(comments.every(c => c.slice(1, -1).indexOf('{') === -1)).toBe(true);
  });
});

describe('blockToFenList', () => {
  it('numera las posiciones en orden y sin soluciones', () => {
    expect(blockToFenList(items)).toBe([`1. ${FEN_END}`, `2. ${FEN_W}`, `3. ${FEN_B}`, `4. ${FEN_PLAN}`].join('\n'));
  });
});

describe('exportBlockFilename', () => {
  it('arma el nombre con y sin soluciones', () => {
    expect(exportBlockFilename('2026-07-28')).toBe('bloque-2026-07-28.pgn');
    expect(exportBlockFilename('2026-07-28', true)).toBe('bloque-2026-07-28-soluciones.pgn');
  });
});
