import { describe, it, expect } from 'vitest';
import type { GameAnalysis, MoveAnalysis, MoveQuality } from '../engine/analyzeGame';
import { buildCriticalMoments, markerText, moveLabelFor } from './criticalMoments';

// 10 plies: 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Ba4 Nf6 5.O-O Be7
const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7';

const mv = (ply: number, quality: MoveQuality, cpLoss = 0, bestMoveUci: string | null = 'd2d4'): MoveAnalysis => ({
  ply,
  quality,
  cpLoss,
  evalCp: 40 * ply,
  bestMoveUci: bestMoveUci ?? undefined,
});

const analysisWith = (moves: MoveAnalysis[]): GameAnalysis => ({
  depth: 13,
  evals: Array.from({ length: 11 }, (_, i) => 40 * i),
  moves,
  accuracyWhite: 70,
  accuracyBlack: 90,
  blunders: 0,
  mistakes: 0,
  inaccuracies: 0,
});

describe('moveLabelFor', () => {
  it('Blancas con punto, Negras con tres puntos', () => {
    expect(moveLabelFor(1, 'e4')).toBe('1.e4');
    expect(moveLabelFor(2, 'e5')).toBe('1...e5');
    expect(moveLabelFor(23, 'Rf1')).toBe('12.Rf1');
    expect(moveLabelFor(24, 'Nxe5')).toBe('12...Nxe5');
  });
});

describe('buildCriticalMoments', () => {
  // Blancas (plies impares): 1, 3, 5, 7, 9 con pérdidas 100, 300, 200, 250, 50.
  // Peores 3 por pérdida: 3 (300), 7 (250), 5 (200). Quedan 1 (100) como error propio.
  const own = [
    mv(1, 'mistake', 100),
    mv(3, 'blunder', 300),
    mv(5, 'mistake', 200),
    mv(7, 'blunder', 250),
    mv(9, 'inaccuracy', 50),
  ];

  it('sin PGN o sin análisis devuelve vacío', () => {
    expect(buildCriticalMoments({ pgn: undefined, side: 'W', analysis: analysisWith(own) })).toEqual([]);
    expect(buildCriticalMoments({ pgn: PGN, side: 'W', analysis: null })).toEqual([]);
  });

  it('los 3 peores van numerados 1 a 3 en orden de partida; el resto propio es own_error', () => {
    const markers = buildCriticalMoments({ pgn: PGN, side: 'W', analysis: analysisWith(own) });
    expect(markers.map(m => [m.ply, m.kind, m.worstRank])).toEqual([
      [1, 'own_error', undefined],
      [3, 'worst', 1],
      [5, 'worst', 2],
      [7, 'worst', 3],
    ]);
  });

  it('ordena por ply, arma la etiqueta de jugada y usa palabras para la calidad', () => {
    const markers = buildCriticalMoments({ pgn: PGN, side: 'W', analysis: analysisWith(own) });
    expect(markers.map(m => m.ply)).toEqual([1, 3, 5, 7]);
    expect(markers[0].moveLabel).toBe('1.e4');
    expect(markers[1].moveLabel).toBe('2.Nf3');
    expect(markers[1].quality).toBe('blunder');
    expect(markers[1].qualitativeLabel).toBe('Error grave');
    expect(markers[0].qualitativeLabel).toBe('Error');
    expect(markers[1].evalCp).toBe(120);
  });

  it('la imprecisión propia no es punto crítico', () => {
    const markers = buildCriticalMoments({ pgn: PGN, side: 'W', analysis: analysisWith(own) });
    expect(markers.find(m => m.ply === 9)).toBeUndefined();
  });

  it('con Negras lo propio son los plies pares y la etiqueta lleva tres puntos', () => {
    const moves = [mv(2, 'blunder', 400), mv(4, 'mistake', 150), mv(3, 'blunder', 500)];
    const markers = buildCriticalMoments({ pgn: PGN, side: 'B', analysis: analysisWith(moves) });
    expect(markers.map(m => [m.ply, m.kind, m.worstRank, m.moveLabel])).toEqual([
      [2, 'worst', 1, '1...e5'],
      [4, 'worst', 2, '2...Nc6'],
    ]);
  });

  it('un error propio sin mejor jugada guardada no entra entre los peores pero sí es own_error', () => {
    const moves = [mv(1, 'mistake', 900, null), mv(3, 'mistake', 100)];
    const markers = buildCriticalMoments({ pgn: PGN, side: 'W', analysis: analysisWith(moves) });
    expect(markers.map(m => [m.ply, m.kind])).toEqual([
      [1, 'own_error'],
      [3, 'worst'],
    ]);
  });

  it('los blunders del rival solo aparecen si se piden, y solo los blunders', () => {
    const moves = [...own, mv(2, 'blunder', 500), mv(4, 'mistake', 300), mv(6, 'blunder', 400)];
    const off = buildCriticalMoments({ pgn: PGN, side: 'W', analysis: analysisWith(moves) });
    expect(off.some(m => m.kind === 'opponent_blunder')).toBe(false);

    const on = buildCriticalMoments({ pgn: PGN, side: 'W', analysis: analysisWith(moves), includeOpponentBlunders: true });
    expect(on.filter(m => m.kind === 'opponent_blunder').map(m => m.ply)).toEqual([2, 6]);
    expect(on.map(m => m.ply)).toEqual([...on.map(m => m.ply)].sort((a, b) => a - b));
  });

  it('un PGN más corto que el análisis ignora las jugadas que no existen', () => {
    const markers = buildCriticalMoments({ pgn: '1. e4', side: 'W', analysis: analysisWith(own) });
    expect(markers.map(m => m.ply)).toEqual([1]);
  });
});

describe('markerText', () => {
  const base = { ply: 24, moveLabel: '12...Nxe5', quality: 'blunder' as const, evalCp: 0, qualitativeLabel: 'Error grave' };
  it('error propio: jugada y calidad', () => {
    expect(markerText({ ...base, kind: 'own_error' })).toBe('12...Nxe5 · Error grave');
  });
  it('peor error: jugada y número', () => {
    expect(markerText({ ...base, moveLabel: '12.Rf1', kind: 'worst', worstRank: 2 })).toBe('12.Rf1 · Peor error 2');
  });
});
