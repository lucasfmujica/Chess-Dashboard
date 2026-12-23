import { pickDueFirst, gamePhaseFromPlyFen, phaseRank, sourceSpeedRank, withoutBullet } from './queueSelection';
import type { NeverSeenKey, QueueAccessors } from './queueSelection';
import { positionKey } from './repeatedMistakes';
import { localDateKey } from './localDate';
import { ERROR_TYPE_LABELS } from './errorType';
import type { ErrorType } from './errorType';
import { isEngineOnly } from '../constants/maia';
import type { BlunderDrill } from '../types/blunders';
import type { EndgameDrill } from '../types/endgames';
// Solo tipos: importar el valor arrastraría las 154 posiciones estáticas al
// chunk de esta utilidad (ver assert-conversion-privacy).
import type { ConversionItem } from '../constants/conversionQueue';
import type { ProgressMap } from './conversionProgress';

/**
 * El «Bloque de hoy»: una lista fija de ejercicios, mitad finales (con
 * conversión) y mitad táctica, intercalados. Pura y sin React para poder
 * probar el orden, que es lo que decide qué se entrena.
 */

export type DailyBlockItem =
  | { kind: 'blunder'; id: string; drill: BlunderDrill }
  | { kind: 'endgame'; id: string; drill: EndgameDrill }
  | { kind: 'conversion'; id: string; item: ConversionItem };

export type DailyBlockShortfall = { side: 'endgames' | 'tactics'; actual: number; target: number } | null;

export interface BuildDailyBlockInput {
  blunders: BlunderDrill[];
  endgames: EndgameDrill[];
  conversion: ConversionItem[];
  conversionProgress: ProgressMap;
  size: number;
  dayKey: string;
  now: number;
  archivedIds?: ReadonlySet<string>;
  errorTypeOf?: (drill: BlunderDrill) => ErrorType;
  countByPosition?: ReadonlyMap<string, number>;
}

export interface BuildDailyBlockResult {
  items: DailyBlockItem[];
  endgamesCount: number;
  tacticsCount: number;
  endgamesTarget: number;
  tacticsTarget: number;
  shortfall: DailyBlockShortfall;
}

const PRIORITY_ERROR_TYPES = new Set<ErrorType>(['hanging_piece', 'tactic_allowed', 'mate_allowed']);

/** Misma fecha que usa el resto de la app: día calendario local, no UTC. */
export const todayDayKey = (now: number = Date.now()): string => localDateKey(new Date(now));

const gameRecency = (d: BlunderDrill | EndgameDrill): number => {
  const played = d.game.playedDate ? Date.parse(d.game.playedDate) : NaN;
  return Number.isNaN(played) ? d.createdAt : played;
};

const blunderAccessors: QueueAccessors<BlunderDrill> = {
  getId: d => d.id,
  getConfidence: d => d.confidence,
  getLastReviewed: d => d.lastReviewed,
  getNeverSeenKey: (d): NeverSeenKey => ({
    sourceRank: sourceSpeedRank(d.game.source, d.game.speed),
    phaseRank: phaseRank(gamePhaseFromPlyFen(d.ply, d.fenBefore)),
    rookRank: 1,
    cpLoss: d.cpLoss,
    recency: gameRecency(d),
  }),
};

const endgameKey = (d: EndgameDrill): NeverSeenKey => ({
  sourceRank: sourceSpeedRank(d.game.source, d.game.speed),
  phaseRank: phaseRank('endgame'),
  rookRank: d.endgameType === 'rook' ? 0 : 1,
  cpLoss: Math.abs(d.materialDelta ?? 0),
  recency: gameRecency(d),
});

// Las posiciones estáticas no tienen partida ni fecha comparables: van detrás
// de los finales propios entre los nunca vistos.
const CONVERSION_NEVER_SEEN: NeverSeenKey = { sourceRank: 1, phaseRank: 1, rookRank: 1, cpLoss: 0, recency: 0 };

export const buildDailyBlock = (input: BuildDailyBlockInput): BuildDailyBlockResult => {
  const { conversionProgress, dayKey, now, archivedIds, errorTypeOf, countByPosition } = input;
  const size = Math.max(0, Math.floor(Number.isFinite(input.size) ? input.size : 0));
  const endgamesTarget = Math.ceil(size / 2);
  const tacticsTarget = Math.floor(size / 2);

  // Táctica: sin bullet, sin soluciones que solo ve el motor, sin archivados.
  const tactics = withoutBullet(input.blunders).filter(d => !isEngineOnly(d) && !archivedIds?.has(d.id));
  const groups: BlunderDrill[][] = [[], [], [], []];
  for (const d of tactics) {
    const repeated = (countByPosition?.get(positionKey(d.fenBefore)) ?? 0) >= 2;
    const priority = errorTypeOf ? PRIORITY_ERROR_TYPES.has(errorTypeOf(d)) : false;
    groups[repeated ? (priority ? 0 : 2) : priority ? 1 : 3].push(d);
  }
  const orderedTactics: DailyBlockItem[] = groups
    .flatMap(g => pickDueFirst(g, g.length, now, dayKey, blunderAccessors))
    .map(drill => ({ kind: 'blunder', id: drill.id, drill }));

  // Finales: los propios y las posiciones de conversión compiten en una sola lista.
  const endgamePool: DailyBlockItem[] = [
    ...withoutBullet(input.endgames).map((drill): DailyBlockItem => ({ kind: 'endgame', id: drill.id, drill })),
    ...input.conversion.map((item): DailyBlockItem => ({ kind: 'conversion', id: item.id, item })),
  ];
  const orderedEndgames = pickDueFirst<DailyBlockItem>(endgamePool, endgamePool.length, now, dayKey, {
    getId: e => e.id,
    getConfidence: e => (e.kind === 'conversion' ? conversionProgress[e.id]?.confidence : e.drill.confidence),
    getLastReviewed: e => (e.kind === 'conversion' ? conversionProgress[e.id]?.lastReviewed : e.drill.lastReviewed),
    getNeverSeenKey: e => (e.kind === 'conversion' ? CONVERSION_NEVER_SEEN : endgameKey(e.drill as EndgameDrill)),
  });

  // Cada mitad aporta hasta su objetivo; lo que le falte lo completa la otra.
  const baseEndgames = Math.min(endgamesTarget, orderedEndgames.length);
  const baseTactics = Math.min(tacticsTarget, orderedTactics.length);
  const missing = size - baseEndgames - baseTactics;
  const extraEndgames = Math.min(orderedEndgames.length - baseEndgames, missing);
  const extraTactics = Math.min(orderedTactics.length - baseTactics, missing - extraEndgames);
  const takeEndgames = baseEndgames + extraEndgames;
  const takeTactics = baseTactics + extraTactics;
  const endgameItems = orderedEndgames.slice(0, takeEndgames);
  const tacticItems = orderedTactics.slice(0, takeTactics);

  // F, T, F, T… y el sobrante al final.
  const items: DailyBlockItem[] = [];
  const longest = Math.max(endgameItems.length, tacticItems.length);
  for (let i = 0; i < longest; i += 1) {
    if (i < endgameItems.length) items.push(endgameItems[i]);
    if (i < tacticItems.length) items.push(tacticItems[i]);
  }

  let shortfall: DailyBlockShortfall = null;
  if (orderedEndgames.length < endgamesTarget) {
    shortfall = { side: 'endgames', actual: orderedEndgames.length, target: endgamesTarget };
  } else if (orderedTactics.length < tacticsTarget) {
    shortfall = { side: 'tactics', actual: orderedTactics.length, target: tacticsTarget };
  }

  return {
    items,
    endgamesCount: endgameItems.length,
    tacticsCount: tacticItems.length,
    endgamesTarget,
    tacticsTarget,
    shortfall,
  };
};

/* ───────────────────────── Resumen ───────────────────────── */

export type BlockOutcome = 'correct' | 'wrong' | 'skipped';

/** Qué pasó con un ejercicio del bloque. Los salteados no cuentan en nada. */
export interface BlockResult {
  kind: DailyBlockItem['kind'];
  id: string;
  outcome: BlockOutcome;
  /** Segundos desde que se mostró hasta que se resolvió. */
  seconds?: number;
}

export interface MissedType {
  key: string;
  label: string;
  count: number;
}

export interface BlockSummary {
  total: number;
  solved: number;
  firstTryCorrect: number;
  avgSeconds: number | null;
  totalSeconds: number;
  topMissedTypes: MissedType[];
}

export const computeBlockSummary = (
  entries: readonly BlockResult[],
  startedAt: number,
  finishedAt: number,
  errorTypeOf: (blunderId: string) => ErrorType
): BlockSummary => {
  const answered = entries.filter(e => e.outcome !== 'skipped');
  const timed = answered.filter(e => typeof e.seconds === 'number');
  const missed = new Map<string, MissedType>();
  const bump = (key: string, label: string) => {
    const prev = missed.get(key);
    missed.set(key, { key, label, count: (prev?.count ?? 0) + 1 });
  };
  for (const e of answered) {
    if (e.outcome !== 'wrong') continue;
    if (e.kind === 'blunder') {
      const type = errorTypeOf(e.id);
      bump(type, ERROR_TYPE_LABELS[type]);
    } else if (e.kind === 'endgame') bump('endgame', 'Finales');
    else bump('conversion', 'Conversión');
  }
  return {
    total: entries.length,
    solved: answered.length,
    firstTryCorrect: answered.filter(e => e.outcome === 'correct').length,
    avgSeconds: timed.length ? Math.round(timed.reduce((s, e) => s + (e.seconds ?? 0), 0) / timed.length) : null,
    totalSeconds: Math.max(0, Math.round((finishedAt - startedAt) / 1000)),
    topMissedTypes: [...missed.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  };
};

/* ─────────────────────── Persistencia local ─────────────────────── */

export const BLOCK_SESSION_KEY = 'chess-dashboard-bloque-session';
export const BLOCK_HISTORY_KEY = 'chess-dashboard-bloque-history';
export const BLOCK_SIZE_KEY = 'chess-dashboard-bloque-size';
export const BLOCK_HISTORY_DAYS = 60;

export interface BlockItemRef {
  kind: DailyBlockItem['kind'];
  id: string;
}

export interface BlockSession {
  dayKey: string;
  size: number;
  itemRefs: BlockItemRef[];
  currentIndex: number;
  startedAt: number;
  results: BlockResult[];
}

export interface BlockHistoryEntry extends BlockSummary {
  dayKey: string;
  finishedAt: number;
}

const KINDS = new Set<string>(['blunder', 'endgame', 'conversion']);
const OUTCOMES = new Set<string>(['correct', 'wrong', 'skipped']);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const readJson = (key: string): unknown => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeJson = (key: string, value: unknown): void => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sin espacio o sin storage: el bloque sigue, solo no se puede retomar.
  }
};

const parseRef = (v: unknown): BlockItemRef | null =>
  isObj(v) && typeof v.kind === 'string' && KINDS.has(v.kind) && typeof v.id === 'string' && v.id
    ? { kind: v.kind as BlockItemRef['kind'], id: v.id }
    : null;

const parseResult = (v: unknown): BlockResult | null => {
  const ref = parseRef(v);
  if (!ref || !isObj(v) || typeof v.outcome !== 'string' || !OUTCOMES.has(v.outcome)) return null;
  return {
    ...ref,
    outcome: v.outcome as BlockOutcome,
    ...(isNum(v.seconds) && v.seconds >= 0 && { seconds: v.seconds }),
  };
};

/** Valida lo leído de localStorage; cualquier cosa rara se descarta entera. */
export const parseBlockSession = (raw: unknown, dayKey: string): BlockSession | null => {
  if (!isObj(raw) || raw.dayKey !== dayKey) return null;
  if (!isNum(raw.size) || !isNum(raw.currentIndex) || !isNum(raw.startedAt)) return null;
  if (!Array.isArray(raw.itemRefs) || !Array.isArray(raw.results)) return null;
  const itemRefs = raw.itemRefs.map(parseRef);
  if (itemRefs.length === 0 || itemRefs.some(r => r === null)) return null;
  const results = raw.results.map(parseResult).filter((r): r is BlockResult => r !== null);
  const currentIndex = Math.floor(raw.currentIndex);
  if (currentIndex < 0 || currentIndex >= itemRefs.length) return null;
  return {
    dayKey,
    size: raw.size,
    itemRefs: itemRefs as BlockItemRef[],
    currentIndex,
    startedAt: raw.startedAt,
    results,
  };
};

/** La sesión en curso de hoy; la de otro día se borra al leerla. */
export const loadBlockSession = (dayKey: string = todayDayKey()): BlockSession | null => {
  const session = parseBlockSession(readJson(BLOCK_SESSION_KEY), dayKey);
  if (!session) {
    try {
      window.localStorage.removeItem(BLOCK_SESSION_KEY);
    } catch {
      // nada que limpiar
    }
  }
  return session;
};

export const saveBlockSession = (session: BlockSession): void => writeJson(BLOCK_SESSION_KEY, session);

export const clearBlockSession = (): void => {
  try {
    window.localStorage.removeItem(BLOCK_SESSION_KEY);
  } catch {
    // nada que limpiar
  }
};

const DAY_MS = 24 * 60 * 60 * 1000;

export const loadBlockHistory = (now: number = Date.now()): BlockHistoryEntry[] => {
  const raw = readJson(BLOCK_HISTORY_KEY);
  if (!Array.isArray(raw)) return [];
  const cutoff = now - BLOCK_HISTORY_DAYS * DAY_MS;
  return raw.flatMap((e): BlockHistoryEntry[] => {
    if (!isObj(e) || typeof e.dayKey !== 'string' || !isNum(e.finishedAt) || e.finishedAt < cutoff) return [];
    if (!isNum(e.total) || !isNum(e.solved) || !isNum(e.firstTryCorrect) || !isNum(e.totalSeconds)) return [];
    return [
      {
        dayKey: e.dayKey,
        finishedAt: e.finishedAt,
        total: e.total,
        solved: e.solved,
        firstTryCorrect: e.firstTryCorrect,
        avgSeconds: isNum(e.avgSeconds) ? e.avgSeconds : null,
        totalSeconds: e.totalSeconds,
        topMissedTypes: Array.isArray(e.topMissedTypes)
          ? e.topMissedTypes.filter(
              (t): t is MissedType =>
                isObj(t) && typeof t.key === 'string' && typeof t.label === 'string' && isNum(t.count)
            )
          : [],
      },
    ];
  });
};

export const appendBlockHistory = (
  dayKey: string,
  summary: BlockSummary,
  finishedAt: number = Date.now()
): BlockHistoryEntry[] => {
  const next = [...loadBlockHistory(finishedAt), { ...summary, dayKey, finishedAt }];
  writeJson(BLOCK_HISTORY_KEY, next);
  return next;
};
