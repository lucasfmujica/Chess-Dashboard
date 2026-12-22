import type { BlunderDrill } from '../types/blunders';
import type { Game } from '../types/chess';
import type { Concept } from '../types/training';
import { gameRhythm } from './gameRhythm';
import { countDrillsByPosition, positionKey } from './repeatedMistakes';

/**
 * Archivado de errores viejos de una sola vez en blitz. Se recalcula cada vez
 * a partir de los datos: no hay columna ni escritura (`archived` no se toca),
 * así que repetir el error o practicar el drill lo "desarchiva" solo.
 */

export const DEFAULT_RECENT_BLITZ_GAMES = 30;
export const SHOW_ARCHIVED_BLITZ_STORAGE_KEY = 'chess-dashboard-show-archived-blitz';

export type BlitzArchiveGame = Pick<Game, 'id' | 'date' | 'time' | 'source' | 'speed'>;
export type BlitzArchiveConcept = Pick<Concept, 'exampleFens'>;

const gameTimestamp = (g: BlitzArchiveGame): number => {
  if (!g.date) return 0;
  const parsed = Date.parse(g.time ? `${g.date}T${g.time}` : g.date);
  const ts = Number.isNaN(parsed) ? Date.parse(g.date) : parsed;
  return Number.isNaN(ts) ? 0 : ts;
};

const drillGameTimestamp = (d: BlunderDrill): number => {
  const parsed = d.game.playedDate ? Date.parse(d.game.playedDate) : NaN;
  return Number.isNaN(parsed) ? d.createdAt : parsed;
};

const isBlitz = (source?: string, speed?: string): boolean => gameRhythm(source, speed) === 'blitz';

const neverPracticed = (d: BlunderDrill): boolean =>
  d.reviewCount === 0 && d.solvedCount === 0 && !d.lastReviewed;

/** Ids de las últimas `limit` partidas blitz, de la más reciente a la más vieja. */
const recentBlitzGameIds = (
  drills: readonly BlunderDrill[],
  games: readonly BlitzArchiveGame[],
  limit: number
): Set<string> => {
  const blitzGameTs = new Map<string, number>();
  for (const g of games) {
    if (g.id && isBlitz(g.source, g.speed)) blitzGameTs.set(g.id, gameTimestamp(g));
  }
  // La partida puede no estar cargada (o sin fecha): el drill aporta la suya.
  for (const d of drills) {
    if (!isBlitz(d.game.source, d.game.speed)) continue;
    if (!blitzGameTs.get(d.gameId)) blitzGameTs.set(d.gameId, drillGameTimestamp(d));
  }
  const newestFirst = [...blitzGameTs].sort(([idA, tsA], [idB, tsB]) => tsB - tsA || idB.localeCompare(idA));
  return new Set(newestFirst.slice(0, Math.max(0, limit)).map(([id]) => id));
};

export const archivedBlitzIds = (
  drills: readonly BlunderDrill[],
  games: readonly BlitzArchiveGame[],
  concepts: readonly BlitzArchiveConcept[],
  recentBlitzGames: number = DEFAULT_RECENT_BLITZ_GAMES
): Set<string> => {
  const archived = new Set<string>();
  const positionCounts = countDrillsByPosition(drills);
  const recentIds = recentBlitzGameIds(drills, games, recentBlitzGames);
  const conceptKeys = new Set<string>();
  for (const c of concepts) {
    for (const fen of c.exampleFens ?? []) {
      if (fen) conceptKeys.add(positionKey(fen));
    }
  }

  for (const d of drills) {
    if (!isBlitz(d.game.source, d.game.speed)) continue;
    const key = positionKey(d.fenBefore);
    if (positionCounts.get(key) !== 1) continue;
    if (recentIds.has(d.gameId)) continue;
    if (!neverPracticed(d)) continue;
    if (conceptKeys.has(key)) continue;
    archived.add(d.id);
  }
  return archived;
};
