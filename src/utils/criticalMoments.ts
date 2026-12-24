import type { GameAnalysis } from '../engine/analyzeGame';
import { parsePgn } from '../hooks/useGameReplay';
import { moveQualityLabel } from './evalFormat';
import { pickWorstMoments } from './guidedReview';

/**
 * Puntos clicables de la gráfica de evaluación. Todo sale del análisis cacheado:
 * acá no hay Stockfish ni escrituras.
 */

export type CriticalKind = 'worst' | 'own_error' | 'opponent_blunder';

export interface CriticalMomentMarker {
  /** Posición después de la jugada marcada (1-based): es el índice en `analysis.evals` y lo que recibe `goTo`. */
  ply: number;
  /** `12...Nxe5` (Negras) o `23.Rf1` (Blancas). */
  moveLabel: string;
  kind: CriticalKind;
  /** 1 a 3 en orden de partida; solo para `worst`. */
  worstRank?: 1 | 2 | 3;
  quality: 'mistake' | 'blunder';
  /** Eval (centipeones, normalizada a Blancas) después de la jugada; ubica el punto, no se muestra. */
  evalCp: number;
  /** Calidad de la jugada en palabras: «Error grave» / «Error». Nunca lleva cifras. */
  qualitativeLabel: string;
}

export const moveLabelFor = (ply: number, san: string): string =>
  Math.ceil(ply / 2) + (ply % 2 === 1 ? '.' : '...') + san;

/** Texto corto de un punto: «23.Rf1 · Peor error 2» o «12...Nxe5 · Error grave». */
export const markerText = (m: CriticalMomentMarker): string =>
  m.moveLabel + ' · ' + (m.kind === 'worst' ? 'Peor error ' + m.worstRank : m.qualitativeLabel);

export interface BuildCriticalMomentsInput {
  pgn?: string;
  /** Lado de Lucas en la partida. */
  side: 'W' | 'B';
  analysis: GameAnalysis | null | undefined;
  /** Suma los blunders del rival como puntos huecos. Apagado por defecto. */
  includeOpponentBlunders?: boolean;
}

/** Peores 3 errores propios, otros errores propios y (opcional) blunders del rival, en orden de partida. */
export const buildCriticalMoments = ({
  pgn,
  side,
  analysis,
  includeOpponentBlunders = false,
}: BuildCriticalMomentsInput): CriticalMomentMarker[] => {
  if (!pgn || !analysis) return [];
  const { sans } = parsePgn(pgn);
  const worst = pickWorstMoments({ color: side, pgn }, analysis, 3);
  // `pickWorstMoments` ya devuelve en orden de partida: la posición en la lista es el número.
  const rankByPly = new Map(worst.map((m, i) => [m.ply, (i + 1) as 1 | 2 | 3]));
  const ownOnOddPly = side === 'W';

  const markers: CriticalMomentMarker[] = [];
  for (const mv of analysis.moves) {
    if (mv.quality !== 'mistake' && mv.quality !== 'blunder') continue;
    const san = sans[mv.ply - 1];
    const label = moveQualityLabel(mv.quality);
    if (!san || !label) continue;
    const base = {
      ply: mv.ply,
      moveLabel: moveLabelFor(mv.ply, san),
      quality: mv.quality,
      evalCp: mv.evalCp,
      qualitativeLabel: label,
    };

    if ((mv.ply % 2 === 1) === ownOnOddPly) {
      const worstRank = rankByPly.get(mv.ply);
      markers.push(worstRank ? { ...base, kind: 'worst', worstRank } : { ...base, kind: 'own_error' });
    } else if (includeOpponentBlunders && mv.quality === 'blunder') {
      markers.push({ ...base, kind: 'opponent_blunder' });
    }
  }
  return markers.sort((a, b) => a.ply - b.ply);
};
