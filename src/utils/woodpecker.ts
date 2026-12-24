import { gamePhaseFromPlyFen, phaseRank, pickDueFirst, sourceSpeedRank, withoutBullet } from './queueSelection';
import type { GamePhase, NeverSeenKey, QueueAccessors } from './queueSelection';
import { gameRhythm } from './gameRhythm';
import { countDrillsByPosition, positionKey } from './repeatedMistakes';
import { ERROR_TYPE_ORDER } from './errorType';
import type { ErrorType } from './errorType';
import { localDateKey } from './localDate';
import { isEngineOnly } from '../constants/maia';
import type { BlunderDrill } from '../types/blunders';
import type { EndgameDrill } from '../types/endgames';
import type { Concept } from '../types/training';

/**
 * Modo Woodpecker: un set cerrado de errores propios que se repite en ciclos.
 * Todo el estado vive en localStorage (sin tablas ni endpoints) y nada de acá
 * toca el SRS: el resultado de cada posición se guarda solo en el ciclo local.
 * Puro y sin React, para probar lo que decide qué se entrena y cómo se compara.
 */

/* ───────────────────────── Tipos ───────────────────────── */

export const WOODPECKER_SIZES = [40, 60, 80, 100] as const;
export type WoodpeckerSize = (typeof WOODPECKER_SIZES)[number];
export const DEFAULT_WOODPECKER_SIZE: WoodpeckerSize = 60;

export type WoodpeckerContent = 'tactics' | 'endgames' | 'mixed';
export type WoodpeckerOrigin = 'otb' | 'slow' | 'blitz' | 'manual';

export const WOODPECKER_ORIGINS: readonly WoodpeckerOrigin[] = ['otb', 'slow', 'blitz', 'manual'];
export const WOODPECKER_PHASES: readonly GamePhase[] = ['opening', 'middlegame', 'endgame'];
/** Los tipos con etiqueta propia; «sin clasificar» no es un filtro que Lucas elija. */
export const WOODPECKER_ERROR_TYPES: readonly ErrorType[] = ERROR_TYPE_ORDER.filter(t => t !== 'unclassified');

export const WOODPECKER_ORIGIN_LABELS: Record<WoodpeckerOrigin, string> = {
  otb: 'OTB',
  slow: 'Rápidas / clásicas',
  blitz: 'Blitz no archivado',
  manual: 'Guardadas a mano',
};

export const WOODPECKER_PHASE_LABELS: Record<GamePhase, string> = {
  opening: 'Apertura',
  middlegame: 'Medio juego',
  endgame: 'Final',
};

/**
 * Los filtros que elige Lucas. Una lista vacía de fases o de tipos de error es
 * «sin restricción»; los orígenes vienen todos prendidos por defecto.
 * No hay filtro por largo de solución: no se guarda la PV (ver spec 3.3).
 */
export interface WoodpeckerFilters {
  size: WoodpeckerSize;
  content: WoodpeckerContent;
  origins: WoodpeckerOrigin[];
  phases: GamePhase[];
  errorTypes: ErrorType[];
  repeatedFirst: boolean;
  includeArchivedBlitz: boolean;
}

export const DEFAULT_WOODPECKER_FILTERS: WoodpeckerFilters = {
  size: DEFAULT_WOODPECKER_SIZE,
  content: 'mixed',
  origins: [...WOODPECKER_ORIGINS],
  phases: [],
  errorTypes: [],
  repeatedFirst: true,
  includeArchivedBlitz: false,
};

export interface WoodpeckerItemRef {
  kind: 'blunder' | 'endgame';
  id: string;
}

export type WoodpeckerOutcome = 'correct' | 'wrong' | 'skipped';

export interface WoodpeckerResult extends WoodpeckerItemRef {
  outcome: WoodpeckerOutcome;
  /** Segundos desde que se mostró hasta que se resolvió; los salteados no tienen. */
  seconds?: number;
}

export interface WoodpeckerCycle {
  number: number;
  startedAt: number;
  finishedAt?: number;
  results: WoodpeckerResult[];
}

export interface WoodpeckerSet {
  id: string;
  name: string;
  createdAt: number;
  filters: WoodpeckerFilters;
  /** Lista congelada y ordenada: cambiar filtros después no la toca. */
  items: WoodpeckerItemRef[];
  cycles: WoodpeckerCycle[];
  archivedAt?: number;
}

export interface WoodpeckerSession {
  setId: string;
  cycleNumber: number;
  dayKey: string;
  /** Posición en el orden congelado del set de la primera posición de la sesión. */
  startIndex: number;
  /** Índice dentro de `itemRefs` de la posición en pantalla. */
  currentIndex: number;
  startedAt: number;
  /** Las posiciones de esta sesión, fijadas al arrancar (no se recalculan al responder). */
  itemRefs: WoodpeckerItemRef[];
  results: WoodpeckerResult[];
}

/* ───────────────────────── Armado del set ───────────────────────── */

type ConceptExamples = Pick<Concept, 'exampleFens'>;

export interface WoodpeckerInput {
  blunders: readonly BlunderDrill[];
  endgames: readonly EndgameDrill[];
  concepts: readonly ConceptExamples[];
  /** Ids de `archivedBlitzIds`; se ignoran con `includeArchivedBlitz`. */
  archivedIds?: ReadonlySet<string>;
  errorTypeOf: (drill: BlunderDrill) => ErrorType;
  filters: WoodpeckerFilters;
  dayKey: string;
  now: number;
}

export interface WoodpeckerCandidates {
  tactics: BlunderDrill[];
  endgames: EndgameDrill[];
  /** Cuántas posiciones cumplen los filtros (el «Hay N» del constructor). */
  total: number;
}

export interface WoodpeckerBuild {
  items: WoodpeckerItemRef[];
  /** Cuántas posiciones cumplen los filtros, aunque el set quede más corto. */
  available: number;
  target: number;
  /** N < tamaño elegido: se avisa «Tu set queda con N de T posiciones». */
  shortfall: { actual: number; target: number } | null;
}

const gameRecency = (d: BlunderDrill | EndgameDrill): number => {
  const played = d.game.playedDate ? Date.parse(d.game.playedDate) : NaN;
  return Number.isNaN(played) ? d.createdAt : played;
};

const byNewest = (a: BlunderDrill | EndgameDrill, b: BlunderDrill | EndgameDrill): number =>
  gameRecency(b) - gameRecency(a) || b.createdAt - a.createdAt || a.id.localeCompare(b.id);

/** Un representante por posición: el más reciente. */
const onePerPosition = <T extends BlunderDrill | EndgameDrill>(drills: T[], fenOf: (d: T) => string): T[] => {
  const best = new Map<string, T>();
  for (const d of drills) {
    const key = positionKey(fenOf(d));
    const prev = best.get(key);
    if (!prev || byNewest(d, prev) < 0) best.set(key, d);
  }
  // Se conserva el orden de entrada de los representantes.
  const keep = new Set(best.values());
  return drills.filter(d => keep.has(d));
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

const endgameAccessors: QueueAccessors<EndgameDrill> = {
  getId: d => d.id,
  getConfidence: d => d.confidence,
  getLastReviewed: d => d.lastReviewed,
  getNeverSeenKey: (d): NeverSeenKey => ({
    sourceRank: sourceSpeedRank(d.game.source, d.game.speed),
    phaseRank: phaseRank('endgame'),
    rookRank: d.endgameType === 'rook' ? 0 : 1,
    cpLoss: Math.abs(d.materialDelta ?? 0),
    recency: gameRecency(d),
  }),
};

const conceptKeysOf = (concepts: readonly ConceptExamples[]): Set<string> => {
  const keys = new Set<string>();
  for (const c of concepts) {
    for (const fen of c.exampleFens ?? []) {
      if (fen) keys.add(positionKey(fen));
    }
  }
  return keys;
};

/**
 * Qué posiciones cumplen los filtros, ya ordenadas por tipo (táctica / finales).
 * Mismos filtros previos que el bloque: sin bullet, sin «solo motor» y sin los
 * blitz archivados salvo que se pida. Nunca rellena con material fuera de filtro.
 */
export const filterWoodpeckerCandidates = (input: WoodpeckerInput): WoodpeckerCandidates => {
  const { filters, dayKey, now } = input;
  const manualKeys = filters.origins.includes('manual') ? conceptKeysOf(input.concepts) : new Set<string>();

  const originOk = (game: { source?: string; speed?: string }, fen: string): boolean => {
    const rhythm = gameRhythm(game.source, game.speed);
    if ((rhythm === 'otb' || rhythm === 'slow' || rhythm === 'blitz') && filters.origins.includes(rhythm)) return true;
    return manualKeys.has(positionKey(fen));
  };
  const archived = filters.includeArchivedBlitz ? undefined : input.archivedIds;

  let tactics: BlunderDrill[] = [];
  if (filters.content !== 'endgames') {
    const wantedTypes = new Set(filters.errorTypes);
    const wantedPhases = new Set(filters.phases);
    const pool = withoutBullet([...input.blunders]).filter(
      d =>
        !isEngineOnly(d) &&
        !archived?.has(d.id) &&
        originOk(d.game, d.fenBefore) &&
        (wantedPhases.size === 0 || wantedPhases.has(gamePhaseFromPlyFen(d.ply, d.fenBefore))) &&
        (wantedTypes.size === 0 || wantedTypes.has(input.errorTypeOf(d)))
    );
    // Las repetidas se cuentan sobre todos los drills cargados, no solo los del filtro.
    const counts = countDrillsByPosition(input.blunders);
    const unique = onePerPosition(pool, d => d.fenBefore);
    const isRepeated = (d: BlunderDrill) => (counts.get(positionKey(d.fenBefore)) ?? 0) >= 2;
    const groups: BlunderDrill[][] = filters.repeatedFirst
      ? [unique.filter(isRepeated), unique.filter(d => !isRepeated(d))]
      : [unique];
    tactics = groups.flatMap(g => pickDueFirst(g, g.length, now, dayKey, blunderAccessors));
  }

  let endgames: EndgameDrill[] = [];
  if (filters.content !== 'tactics') {
    const wantedPhases = new Set(filters.phases);
    // Los finales cuentan siempre como «Final»; sin etiqueta de error, ese filtro no los toca.
    const phaseOk = wantedPhases.size === 0 || wantedPhases.has('endgame');
    const pool = phaseOk
      ? withoutBullet([...input.endgames]).filter(d => originOk(d.game, d.fen))
      : [];
    const unique = onePerPosition(pool, d => d.fen);
    endgames = pickDueFirst(unique, unique.length, now, dayKey, endgameAccessors);
  }

  return { tactics, endgames, total: tactics.length + endgames.length };
};

/**
 * El set con los filtros dados: hasta `size` posiciones. En «Mixto» va mitad
 * finales y mitad táctica, F, T, F, T…, y si una mitad no alcanza la completa
 * la otra (siempre dentro de los filtros).
 */
export const buildWoodpeckerSet = (input: WoodpeckerInput): WoodpeckerBuild => {
  const { filters } = input;
  const target = filters.size;
  const { tactics, endgames, total } = filterWoodpeckerCandidates(input);
  const ref = (kind: WoodpeckerItemRef['kind']) => (d: { id: string }): WoodpeckerItemRef => ({ kind, id: d.id });

  let items: WoodpeckerItemRef[];
  if (filters.content === 'tactics') items = tactics.slice(0, target).map(ref('blunder'));
  else if (filters.content === 'endgames') items = endgames.slice(0, target).map(ref('endgame'));
  else {
    const endgamesTarget = Math.ceil(target / 2);
    const tacticsTarget = Math.floor(target / 2);
    const baseE = Math.min(endgamesTarget, endgames.length);
    const baseT = Math.min(tacticsTarget, tactics.length);
    const missing = target - baseE - baseT;
    const extraE = Math.min(endgames.length - baseE, missing);
    const extraT = Math.min(tactics.length - baseT, missing - extraE);
    const e = endgames.slice(0, baseE + extraE).map(ref('endgame'));
    const t = tactics.slice(0, baseT + extraT).map(ref('blunder'));
    items = [];
    for (let i = 0; i < Math.max(e.length, t.length); i += 1) {
      if (i < e.length) items.push(e[i]);
      if (i < t.length) items.push(t[i]);
    }
  }
  return {
    items,
    available: total,
    target,
    shortfall: total < target ? { actual: total, target } : null,
  };
};

/* ───────────────────────── Ciclos ───────────────────────── */

export const refKey = (r: WoodpeckerItemRef): string => `${r.kind}:${r.id}`;

/** El ciclo en curso: el último, si todavía no cerró. */
export const activeCycleOf = (set: WoodpeckerSet): WoodpeckerCycle | null => {
  const last = set.cycles[set.cycles.length - 1];
  return last && last.finishedAt === undefined ? last : null;
};

export const isCycleComplete = (set: WoodpeckerSet, cycle: WoodpeckerCycle): boolean => {
  const done = new Set(cycle.results.map(refKey));
  return set.items.length > 0 && set.items.every(i => done.has(refKey(i)));
};

/** Abre el ciclo siguiente (el 1 si no hay ninguno). No arranca solo: lo llama el botón. */
export const startNextCycle = (set: WoodpeckerSet, now: number): WoodpeckerSet => {
  if (activeCycleOf(set)) return set;
  const number = (set.cycles[set.cycles.length - 1]?.number ?? 0) + 1;
  return { ...set, cycles: [...set.cycles, { number, startedAt: now, results: [] }] };
};

/**
 * Guarda el resultado de una posición en el ciclo en curso. Una posición ya
 * registrada no se pisa (un segundo toque no cuenta dos veces). Al registrar la
 * última, el ciclo se cierra con esa hora.
 */
export const recordWoodpeckerResult = (
  set: WoodpeckerSet,
  result: WoodpeckerResult,
  now: number
): WoodpeckerSet => {
  const cycle = activeCycleOf(set);
  if (!cycle) return set;
  if (cycle.results.some(r => refKey(r) === refKey(result))) return set;
  if (!set.items.some(i => refKey(i) === refKey(result))) return set;
  const updated: WoodpeckerCycle = { ...cycle, results: [...cycle.results, result] };
  if (isCycleComplete(set, updated)) updated.finishedAt = now;
  return { ...set, cycles: [...set.cycles.slice(0, -1), updated] };
};

/** Tamaño de sesión según el bloque: 15 a 20 (por defecto 18) o 10 en liviano. */
export const WOODPECKER_DEFAULT_SESSION = 18;
export const WOODPECKER_LIGHT_SESSION = 10;

export const woodpeckerSessionSize = (storedBlockSize: unknown): number =>
  storedBlockSize === WOODPECKER_LIGHT_SESSION ||
  (typeof storedBlockSize === 'number' &&
    Number.isInteger(storedBlockSize) &&
    storedBlockSize >= 15 &&
    storedBlockSize <= 20)
    ? (storedBlockSize as number)
    : WOODPECKER_DEFAULT_SESSION;

/** Las próximas `sessionSize` posiciones sin resultado del ciclo, en el orden congelado. */
export const nextSessionSlice = (set: WoodpeckerSet, sessionSize: number): WoodpeckerItemRef[] => {
  const cycle = activeCycleOf(set);
  if (!cycle) return [];
  const done = new Set(cycle.results.map(refKey));
  const n = Math.max(0, Math.floor(Number.isFinite(sessionSize) ? sessionSize : 0));
  return set.items.filter(i => !done.has(refKey(i))).slice(0, n);
};

export interface CycleSummary {
  number: number;
  startedAt: number;
  finishedAt?: number;
  total: number;
  /** Con resultado, sean aciertos, fallos o salteadas. */
  handled: number;
  /** Respondidas (acierto o fallo): lo que cuenta como «resueltos». */
  resolved: number;
  correct: number;
  skipped: number;
  /** Entero 0 a 100; `null` si no hay respondidas. */
  accuracyPct: number | null;
  /** `null` = «sin dato»: falta el tiempo de alguna posición respondida. */
  totalSeconds: number | null;
  avgSeconds: number | null;
}

export const computeCycleSummary = (set: WoodpeckerSet, cycle: WoodpeckerCycle): CycleSummary => {
  const answered = cycle.results.filter(r => r.outcome !== 'skipped');
  const correct = answered.filter(r => r.outcome === 'correct').length;
  const timeKnown = answered.length > 0 && answered.every(r => typeof r.seconds === 'number');
  const totalSeconds = timeKnown ? Math.round(answered.reduce((s, r) => s + (r.seconds ?? 0), 0)) : null;
  return {
    number: cycle.number,
    startedAt: cycle.startedAt,
    ...(cycle.finishedAt !== undefined && { finishedAt: cycle.finishedAt }),
    total: set.items.length,
    handled: cycle.results.length,
    resolved: answered.length,
    correct,
    skipped: cycle.results.length - answered.length,
    accuracyPct: answered.length > 0 ? Math.round((correct / answered.length) * 100) : null,
    totalSeconds,
    avgSeconds: totalSeconds !== null ? Math.round(totalSeconds / answered.length) : null,
  };
};

export type CycleComparison =
  | { hasPrevious: false }
  | {
      hasPrevious: true;
      /** Puntos porcentuales; `null` si alguno de los dos ciclos no tiene respondidas. */
      accuracyDeltaPts: number | null;
      /** Segundos; `null` si a alguno de los dos le falta el tiempo («sin dato»). */
      totalSecondsDelta: number | null;
      avgSecondsDelta: number | null;
    };

export const compareCycles = (current: CycleSummary, previous: CycleSummary | null | undefined): CycleComparison => {
  if (!previous) return { hasPrevious: false };
  const diff = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : a - b);
  return {
    hasPrevious: true,
    accuracyDeltaPts: diff(current.accuracyPct, previous.accuracyPct),
    totalSecondsDelta: diff(current.totalSeconds, previous.totalSeconds),
    avgSecondsDelta: diff(current.avgSeconds, previous.avgSeconds),
  };
};

/** `1 h 48 min`, `36 min`, `45 s`; `null` es «sin dato». */
export const formatCycleDuration = (seconds: number | null): string => {
  if (seconds === null) return 'sin dato';
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const totalMin = Math.round(s / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
};

const signed = (n: number): string => (n > 0 ? '+' : n < 0 ? '−' : '');

/** `+13 pts · −36 min`, `sin ciclo anterior`, o `sin dato` por cada parte que falte. */
export const formatCycleComparison = (cmp: CycleComparison): string => {
  if (!cmp.hasPrevious) return 'sin ciclo anterior';
  const pts = cmp.accuracyDeltaPts === null ? 'sin dato' : `${signed(cmp.accuracyDeltaPts)}${Math.abs(cmp.accuracyDeltaPts)} pts`;
  const time =
    cmp.totalSecondsDelta === null
      ? 'sin dato'
      : `${signed(cmp.totalSecondsDelta)}${formatCycleDuration(Math.abs(cmp.totalSecondsDelta))}`;
  return `${pts} · ${time}`;
};

/* ───────────────────── Persistencia local ───────────────────── */

export const WOODPECKER_SETS_KEY = 'chess-dashboard-woodpecker-sets';
export const WOODPECKER_ACTIVE_KEY = 'chess-dashboard-woodpecker-active';
export const WOODPECKER_SESSION_KEY = 'chess-dashboard-woodpecker-session';

const KINDS = new Set<string>(['blunder', 'endgame']);
const OUTCOMES = new Set<string>(['correct', 'wrong', 'skipped']);
const SET_SIZES = new Set<number>(WOODPECKER_SIZES);
const CONTENTS = new Set<string>(['tactics', 'endgames', 'mixed']);
const ORIGIN_SET = new Set<string>(WOODPECKER_ORIGINS);
const PHASE_SET = new Set<string>(WOODPECKER_PHASES);
const ERROR_TYPE_SET = new Set<string>(ERROR_TYPE_ORDER);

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
    // Sin espacio o sin storage: el Woodpecker sigue en memoria, solo no sobrevive a recargar.
  }
};

const removeKey = (key: string): void => {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // nada que limpiar
  }
};

const pickList = <T extends string>(v: unknown, allowed: ReadonlySet<string>): T[] =>
  Array.isArray(v) ? (v.filter((x): x is T => typeof x === 'string' && allowed.has(x))) : [];

export const parseWoodpeckerFilters = (raw: unknown): WoodpeckerFilters => {
  const d = DEFAULT_WOODPECKER_FILTERS;
  if (!isObj(raw)) return { ...d, origins: [...d.origins] };
  const origins = pickList<WoodpeckerOrigin>(raw.origins, ORIGIN_SET);
  return {
    size: isNum(raw.size) && SET_SIZES.has(raw.size) ? (raw.size as WoodpeckerSize) : d.size,
    content: typeof raw.content === 'string' && CONTENTS.has(raw.content) ? (raw.content as WoodpeckerContent) : d.content,
    origins: origins.length > 0 ? origins : [...d.origins],
    phases: pickList<GamePhase>(raw.phases, PHASE_SET),
    errorTypes: pickList<ErrorType>(raw.errorTypes, ERROR_TYPE_SET),
    repeatedFirst: typeof raw.repeatedFirst === 'boolean' ? raw.repeatedFirst : d.repeatedFirst,
    includeArchivedBlitz: typeof raw.includeArchivedBlitz === 'boolean' ? raw.includeArchivedBlitz : d.includeArchivedBlitz,
  };
};

const parseRef = (v: unknown): WoodpeckerItemRef | null =>
  isObj(v) && typeof v.kind === 'string' && KINDS.has(v.kind) && typeof v.id === 'string' && v.id
    ? { kind: v.kind as WoodpeckerItemRef['kind'], id: v.id }
    : null;

const parseResult = (v: unknown): WoodpeckerResult | null => {
  const ref = parseRef(v);
  if (!ref || !isObj(v) || typeof v.outcome !== 'string' || !OUTCOMES.has(v.outcome)) return null;
  return {
    ...ref,
    outcome: v.outcome as WoodpeckerOutcome,
    ...(isNum(v.seconds) && v.seconds >= 0 && { seconds: v.seconds }),
  };
};

const parseCycle = (v: unknown, validKeys: ReadonlySet<string>): WoodpeckerCycle | null => {
  if (!isObj(v) || !isNum(v.number) || v.number < 1 || !isNum(v.startedAt)) return null;
  const seen = new Set<string>();
  // Un resultado roto, repetido o de una posición que no es del set se descarta solo a él.
  const results = (Array.isArray(v.results) ? v.results : [])
    .map(parseResult)
    .filter((r): r is WoodpeckerResult => {
      if (!r || !validKeys.has(refKey(r)) || seen.has(refKey(r))) return false;
      seen.add(refKey(r));
      return true;
    });
  return {
    number: Math.floor(v.number),
    startedAt: v.startedAt,
    ...(isNum(v.finishedAt) && { finishedAt: v.finishedAt }),
    results,
  };
};

/** Un set válido o `null`: si la lista congelada viene rota se descarta el set entero. */
export const parseWoodpeckerSet = (raw: unknown): WoodpeckerSet | null => {
  if (!isObj(raw) || typeof raw.id !== 'string' || !raw.id || typeof raw.name !== 'string' || !isNum(raw.createdAt)) {
    return null;
  }
  if (!Array.isArray(raw.items) || raw.items.length === 0) return null;
  const items = raw.items.map(parseRef);
  if (items.some(i => i === null)) return null;
  const refs = items as WoodpeckerItemRef[];
  const keys = new Set(refs.map(refKey));
  if (keys.size !== refs.length) return null;
  const cycles = (Array.isArray(raw.cycles) ? raw.cycles : [])
    .map(c => parseCycle(c, keys))
    .filter((c): c is WoodpeckerCycle => c !== null);
  return {
    id: raw.id,
    name: raw.name,
    createdAt: raw.createdAt,
    filters: parseWoodpeckerFilters(raw.filters),
    items: refs,
    cycles,
    ...(isNum(raw.archivedAt) && { archivedAt: raw.archivedAt }),
  };
};

export const parseWoodpeckerSets = (raw: unknown): WoodpeckerSet[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap(entry => {
    const set = parseWoodpeckerSet(entry);
    if (!set || seen.has(set.id)) return [];
    seen.add(set.id);
    return [set];
  });
};

export const loadWoodpeckerSets = (): WoodpeckerSet[] => parseWoodpeckerSets(readJson(WOODPECKER_SETS_KEY));

export const saveWoodpeckerSets = (sets: readonly WoodpeckerSet[]): void => writeJson(WOODPECKER_SETS_KEY, sets);

export const loadActiveSetId = (): string | null => {
  const raw = readJson(WOODPECKER_ACTIVE_KEY);
  return typeof raw === 'string' && raw ? raw : null;
};

export const saveActiveSetId = (id: string | null): void => {
  if (id === null) removeKey(WOODPECKER_ACTIVE_KEY);
  else writeJson(WOODPECKER_ACTIVE_KEY, id);
};

/** El set activo: el de la clave, si existe y no está archivado. */
export const resolveActiveSet = (sets: readonly WoodpeckerSet[], activeId: string | null): WoodpeckerSet | null =>
  (activeId && sets.find(s => s.id === activeId && s.archivedAt === undefined)) || null;

/** Valida la sesión del día; la de otro día o con algo roto se descarta entera. */
export const parseWoodpeckerSession = (raw: unknown, dayKey: string): WoodpeckerSession | null => {
  if (!isObj(raw) || raw.dayKey !== dayKey || typeof raw.setId !== 'string' || !raw.setId) return null;
  if (!isNum(raw.cycleNumber) || !isNum(raw.startIndex) || !isNum(raw.currentIndex) || !isNum(raw.startedAt)) return null;
  if (!Array.isArray(raw.itemRefs) || !Array.isArray(raw.results)) return null;
  const itemRefs = raw.itemRefs.map(parseRef);
  if (itemRefs.length === 0 || itemRefs.some(r => r === null)) return null;
  const currentIndex = Math.floor(raw.currentIndex);
  if (currentIndex < 0 || currentIndex > itemRefs.length) return null;
  return {
    setId: raw.setId,
    cycleNumber: Math.floor(raw.cycleNumber),
    dayKey,
    startIndex: Math.max(0, Math.floor(raw.startIndex)),
    currentIndex,
    startedAt: raw.startedAt,
    itemRefs: itemRefs as WoodpeckerItemRef[],
    results: raw.results.map(parseResult).filter((r): r is WoodpeckerResult => r !== null),
  };
};

export const todayWoodpeckerDayKey = (now: number = Date.now()): string => localDateKey(new Date(now));

export const loadWoodpeckerSession = (dayKey: string = todayWoodpeckerDayKey()): WoodpeckerSession | null => {
  const session = parseWoodpeckerSession(readJson(WOODPECKER_SESSION_KEY), dayKey);
  if (!session) removeKey(WOODPECKER_SESSION_KEY);
  return session;
};

export const saveWoodpeckerSession = (session: WoodpeckerSession): void => writeJson(WOODPECKER_SESSION_KEY, session);

export const clearWoodpeckerSession = (): void => removeKey(WOODPECKER_SESSION_KEY);

/** Nombre por defecto de un set nuevo: `Set 24/12/2026`. */
export const defaultSetName = (now: number): string => {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, '0');
  return `Set ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/** Para el nombre de archivo: minúsculas, sin tildes, guiones. */
export const slugifySetName = (name: string): string => {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'set';
};
