import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { previousMoveSan } from './previousMove';

const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6';

const fenAfter = (plies: number): string => {
  const chess = new Chess();
  const moves = new Chess();
  moves.loadPgn(PGN);
  for (const m of moves.history().slice(0, plies)) chess.move(m);
  return chess.fen();
};

describe('previousMoveSan', () => {
  it('devuelve la jugada que llevó a la posición', () => {
    expect(previousMoveSan(PGN, 3, fenAfter(3))).toBe('Nf3');
    expect(previousMoveSan(PGN, 4, fenAfter(4))).toBe('Nc6');
  });

  it('ignora los contadores del FEN', () => {
    const fen = fenAfter(3).split(' ').slice(0, 4).join(' ') + ' 0 1';
    expect(previousMoveSan(PGN, 3, fen)).toBe('Nf3');
  });

  it('devuelve null sin PGN, con ply <= 0 o fuera de rango', () => {
    expect(previousMoveSan(undefined, 3, fenAfter(3))).toBeNull();
    expect(previousMoveSan('', 3, fenAfter(3))).toBeNull();
    expect(previousMoveSan(PGN, 0, fenAfter(3))).toBeNull();
    expect(previousMoveSan(PGN, -1, fenAfter(3))).toBeNull();
    expect(previousMoveSan(PGN, 99, fenAfter(3))).toBeNull();
  });

  it('devuelve null si el PGN no parsea', () => {
    expect(previousMoveSan('esto no es un pgn', 3, fenAfter(3))).toBeNull();
  });

  it('devuelve null si la posición no coincide: no inventa la jugada', () => {
    expect(previousMoveSan(PGN, 4, fenAfter(3))).toBeNull();
  });
});
