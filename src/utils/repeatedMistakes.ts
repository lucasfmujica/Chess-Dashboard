import { Chess } from 'chess.js';
import type { BlunderDrill } from '../types/blunders';
import { errorTypeOf, type ErrorType } from './errorType';
import { gameRhythm, type GameRhythm } from './gameRhythm';

/**
 * Posiciones en las que Lucas erró más de una vez. Puro y sin React: la vista
 * "Repetidas" y el archivado de blitz (PR 3) comparten `positionKey` y
 * `countDrillsByPosition` para no duplicar qué es "la misma posición".
 */

export interface PlayedMoveCount {
  san: string;
  count: number;
  /** Etiqueta con número de jugada, ej. "5...e6" o "12.Nd5". */
  label: string;
}

export interface RepeatedMistake {
  key: string;
  fen: string;
  color: 'W' | 'B';
  count: number;
  avgCpLoss: number;
  latestTimestamp: number;
  /** Jugada(s) más repetida(s) en el grupo; si hay empate, se listan todas las empatadas. */
  topPlayed: PlayedMoveCount[];
  /** Todas las jugadas jugadas en el grupo, ordenadas por frecuencia desc. */
  playedBreakdown: PlayedMoveCount[];
  /** Mejor jugada del drill más reciente (UCI y SAN). */
  bestMoveUci: string;
  bestMoveSan: string;
  /** True si los drills del grupo tienen más de un bestMoveUci distinto. */
  bestMoveDiffers: boolean;
  /** Conteo de drills del grupo por ritmo. */
  rhythms: Record<GameRhythm, number>;
  /** Tipo de error del drill más reciente (PR 1). */
  errorType: ErrorType;
  /** Drills del grupo ordenados del más reciente al más antiguo. */
  drills: BlunderDrill[];
}

/** Clave EPD: piezas, turno, enroques y al paso. Los contadores de jugadas no cuentan. */
export const positionKey = (fen: string): string => fen.trim().split(/\s+/).slice(0, 4).join(' ');

/** Cuántos drills comparten cada posición, sobre todos los ritmos recibidos (sin filtrar). */
export const countDrillsByPosition = (
  drills: readonly Pick<BlunderDrill, 'fenBefore'>[]
): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const d of drills) {
    const key = positionKey(d.fenBefore);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
};

/** UCI (4 o 5 caracteres) a SAN; si no se puede, devuelve el UCI tal cual. */
export const uciToSan = (fen: string, uci: string): string => {
  try {
    const move = new Chess(fen).move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    });
    return move?.san ?? uci;
  } catch {
    return uci;
  }
};

/** `ply` es 1-based: impar = Blancas ("5.Bb5"), par = Negras ("5...e6"). */
export const formatMoveWithNumber = (san: string, ply: number): string => {
  if (ply <= 0) return san;
  const moveNumber = Math.ceil(ply / 2);
  return ply % 2 === 1 ? `${moveNumber}.${san}` : `${moveNumber}...${san}`;
};

const timestampOf = (d: BlunderDrill): number => {
  const parsed = d.game.playedDate ? Date.parse(d.game.playedDate) : NaN;
  return Number.isNaN(parsed) ? d.createdAt : parsed;
};

const emptyRhythms = (): Record<GameRhythm, number> => ({ otb: 0, slow: 0, blitz: 0, bullet: 0, unknown: 0 });

/** Del más reciente al más antiguo; `id` asc para que el orden sea determinístico. */
const compareRecentFirst = (a: BlunderDrill, b: BlunderDrill): number =>
  timestampOf(b) - timestampOf(a) || b.createdAt - a.createdAt || b.ply - a.ply || a.id.localeCompare(b.id);

const toRepeatedMistake = (key: string, group: BlunderDrill[]): RepeatedMistake => {
  const drills = [...group].sort(compareRecentFirst);
  const latest = drills[0];

  const rhythms = emptyRhythms();
  const played = new Map<string, { count: number; ply: number }>();
  for (const d of drills) {
    rhythms[gameRhythm(d.game.source, d.game.speed)] += 1;
    // `drills` va de más reciente a más antiguo: el primer ply visto es el del drill más reciente.
    const entry = played.get(d.playedSan);
    if (entry) entry.count += 1;
    else played.set(d.playedSan, { count: 1, ply: d.ply });
  }
  const playedBreakdown: PlayedMoveCount[] = [...played]
    .map(([san, { count, ply }]) => ({ san, count, label: formatMoveWithNumber(san, ply) }))
    .sort((a, b) => b.count - a.count || a.san.localeCompare(b.san));
  const topCount = playedBreakdown[0].count;

  const turn = latest.fenBefore.split(' ')[1];
  return {
    key,
    fen: latest.fenBefore,
    color: turn === 'b' ? 'B' : turn === 'w' ? 'W' : latest.game.color,
    count: drills.length,
    avgCpLoss: drills.reduce((sum, d) => sum + d.cpLoss, 0) / drills.length,
    latestTimestamp: timestampOf(latest),
    topPlayed: playedBreakdown.filter(p => p.count === topCount),
    playedBreakdown,
    bestMoveUci: latest.bestMoveUci,
    bestMoveSan: uciToSan(latest.fenBefore, latest.bestMoveUci),
    bestMoveDiffers: new Set(drills.map(d => d.bestMoveUci)).size > 1,
    rhythms,
    errorType: errorTypeOf(latest),
    drills,
  };
};

/**
 * Agrupa por posición los drills que no son bullet y se queda con las posiciones
 * que aparecen 2 o más veces. Dos drills de la misma partida cuentan por separado
 * (son dos decisiones). Orden: más veces errada, mayor pérdida media, más reciente.
 */
export const groupRepeatedMistakes = (drills: readonly BlunderDrill[]): RepeatedMistake[] => {
  const byKey = new Map<string, BlunderDrill[]>();
  for (const d of drills) {
    if (gameRhythm(d.game.source, d.game.speed) === 'bullet') continue;
    const key = positionKey(d.fenBefore);
    const bucket = byKey.get(key);
    if (bucket) bucket.push(d);
    else byKey.set(key, [d]);
  }

  return [...byKey]
    .filter(([, group]) => group.length >= 2)
    .map(([key, group]) => toRepeatedMistake(key, group))
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.avgCpLoss - a.avgCpLoss ||
        b.latestTimestamp - a.latestTimestamp ||
        a.key.localeCompare(b.key)
    );
};
