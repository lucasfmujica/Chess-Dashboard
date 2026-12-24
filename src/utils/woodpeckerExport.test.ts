import { describe, expect, it } from 'vitest';
import { blockToFenList, blockToPgn, exportBlockFilename, exportSetFilename, setToPgn } from './blockExport';
import type { DailyBlockItem } from './dailyBlock';
import type { BlunderDrill } from '../types/blunders';
import type { EndgameDrill } from '../types/endgames';

const FEN_W = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const FEN_END = '8/8/8/8/8/8/8/K6k w - - 0 1';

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

const items: DailyBlockItem[] = [
  { kind: 'endgame', id: 'e1', drill: endgame },
  { kind: 'blunder', id: 'b1', drill: blunder },
];

describe('setToPgn (export del set de Woodpecker)', () => {
  it('baja el set completo con SetUp/FEN y sin soluciones por defecto', () => {
    const pgn = setToPgn(items, { name: 'Mi set', dayKey: '2026-12-24' });
    expect(pgn.match(/\[Event "/g)).toHaveLength(2);
    expect(pgn).toContain('[Event "Woodpecker Mi set"]');
    expect(pgn).toContain('[White "Mi set 1/2"]');
    expect(pgn).toContain('[White "Mi set 2/2"]');
    expect(pgn).toContain('[Black "Finales"]');
    expect(pgn).toContain('[Black "Táctica"]');
    expect(pgn).toContain('[Date "2026.12.24"]');
    expect(pgn.match(/\[SetUp "1"\]/g)).toHaveLength(2);
    expect(pgn).toContain(`[FEN "${FEN_END}"]`);
    expect(pgn).toContain(`[FEN "${FEN_W}"]`);
    // El orden congelado se respeta y no hay ni mejor jugada ni etiqueta de error.
    expect(pgn.indexOf(FEN_END)).toBeLessThan(pgn.indexOf(FEN_W));
    expect(pgn).not.toContain('Nf3');
    expect(pgn).not.toContain('Tipo de error');
    expect(pgn).toContain('{ Juegan blancas. } *');
  });

  it('con soluciones agrega la mejor jugada y la etiqueta de error', () => {
    const pgn = setToPgn(items, { name: 'Mi set', dayKey: '2026-12-24', withSolutions: true, errorTypeOf: () => 'hanging_piece' });
    expect(pgn).toContain('2. Nf3');
    expect(pgn).toContain('Tipo de error: Pieza colgada');
    expect(pgn).toContain('Ver continuación de la partida en Jaque+');
  });

  it('limpia comillas y llaves del nombre para no romper el PGN', () => {
    const pgn = setToPgn(items, { name: 'Set "raro" {x}', dayKey: '2026-12-24' });
    expect(pgn).toContain('[Event "Woodpecker Set \'raro\' x"]');
  });

  it('nombres de archivo: sin y con soluciones', () => {
    expect(exportSetFilename('mi-set')).toBe('woodpecker-mi-set.pgn');
    expect(exportSetFilename('mi-set', true)).toBe('woodpecker-mi-set-soluciones.pgn');
  });
});

describe('el export del bloque de hoy no cambió', () => {
  it('sigue con «Bloque de hoy», «Bloque i/n» y su nombre de archivo', () => {
    const pgn = blockToPgn(items, { dayKey: '2026-12-24' });
    expect(pgn).toContain('[Event "Bloque de hoy 24/12/2026"]');
    expect(pgn).toContain('[White "Bloque 1/2"]');
    expect(pgn).not.toContain('Woodpecker');
    expect(exportBlockFilename('2026-12-24')).toBe('bloque-2026-12-24.pgn');
    expect(exportBlockFilename('2026-12-24', true)).toBe('bloque-2026-12-24-soluciones.pgn');
    expect(blockToFenList(items)).toBe(`1. ${FEN_END}\n2. ${FEN_W}`);
  });
});
