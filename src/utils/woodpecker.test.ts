import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_WOODPECKER_FILTERS,
  WOODPECKER_ACTIVE_KEY,
  WOODPECKER_ERROR_TYPES,
  WOODPECKER_SESSION_KEY,
  WOODPECKER_SETS_KEY,
  WOODPECKER_SIZES,
  activeCycleOf,
  buildWoodpeckerSet,
  compareCycles,
  computeCycleSummary,
  defaultSetName,
  filterWoodpeckerCandidates,
  formatCycleComparison,
  formatCycleDuration,
  loadActiveSetId,
  loadWoodpeckerSession,
  loadWoodpeckerSets,
  nextSessionSlice,
  parseWoodpeckerFilters,
  parseWoodpeckerSession,
  parseWoodpeckerSets,
  recordWoodpeckerResult,
  resolveActiveSet,
  saveActiveSetId,
  saveWoodpeckerSession,
  saveWoodpeckerSets,
  slugifySetName,
  startNextCycle,
  woodpeckerSessionSize,
  type CycleSummary,
  type WoodpeckerFilters,
  type WoodpeckerInput,
  type WoodpeckerItemRef,
  type WoodpeckerResult,
  type WoodpeckerSet,
} from './woodpecker';
import { BLOCK_HISTORY_KEY, BLOCK_SESSION_KEY, BLOCK_SIZE_KEY } from './dailyBlock';
import type { ErrorType } from './errorType';
import type { BlunderDrill } from '../types/blunders';
import type { EndgameDrill } from '../types/endgames';

/* ───────────────────────── Fixtures ───────────────────────── */

const DAY = '2026-12-24';
const NOW = Date.UTC(2026, 11, 24, 15);

/** Posiciones distintas con muchas piezas (medio juego u apertura según el ply). */
const midFen = (n: number): string => {
  const file = n % 8;
  const rank = 3 + (Math.floor(n / 8) % 4);
  const turn = Math.floor(n / 32) % 2 ? 'b' : 'w';
  const castle = Math.floor(n / 64) ? '-' : 'KQkq';
  const rows: string[] = [];
  for (let r = 8; r >= 1; r -= 1) {
    if (r === 8) rows.push('rnbqkbnr');
    else if (r === 7) rows.push('pppppppp');
    else if (r === 2) rows.push('PPPPPPPP');
    else if (r === 1) rows.push('RNBQKBNR');
    else if (r === rank) rows.push(file === 0 ? 'P7' : file === 7 ? '7P' : `${file}P${7 - file}`);
    else rows.push('8');
  }
  return `${rows.join('/')} ${turn} ${castle} - 0 1`;
};

/** Finales de torre distintos (6 piezas o menos: fase «final»). */
const endFen = (n: number): string => {
  const file = n % 8;
  const rank = 2 + (Math.floor(n / 8) % 6);
  const turn = Math.floor(n / 48) % 2 ? 'b' : 'w';
  const rows: string[] = [];
  for (let r = 8; r >= 1; r -= 1) {
    if (r === 1) rows.push('K6k');
    else if (r === rank) rows.push(file === 0 ? 'R7' : file === 7 ? '7R' : `${file}R${7 - file}`);
    else rows.push('8');
  }
  return `${rows.join('/')} ${turn} - - 0 1`;
};

const OTB = { opponent: 'x', color: 'W', result: 'L' } as const;
const lichess = (speed: string, playedDate?: string) =>
  ({ ...OTB, source: 'lichess', speed, ...(playedDate && { playedDate }) }) as BlunderDrill['game'];

const blunder = (n: number, over: Partial<BlunderDrill> = {}): BlunderDrill => ({
  id: `b${n}`,
  gameId: `g-b${n}`,
  ply: 30,
  fenBefore: midFen(n),
  playedSan: 'Kb1',
  bestMoveUci: 'e2e4',
  cpLoss: 300,
  evalBefore: 0,
  evalAfter: -300,
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { ...OTB },
  ...over,
});

const endgame = (n: number, over: Partial<EndgameDrill> = {}): EndgameDrill => ({
  id: `e${n}`,
  gameId: `g-e${n}`,
  ply: 60,
  fen: endFen(n),
  materialDelta: 1,
  endgameType: 'rook',
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { ...OTB },
  ...over,
});

const many = <T,>(count: number, make: (n: number) => T): T[] => Array.from({ length: count }, (_, n) => make(n));

type InputOver = Partial<Omit<WoodpeckerInput, 'filters'>> & { filters?: Partial<WoodpeckerFilters> };

const input = (over: InputOver = {}): WoodpeckerInput => ({
  blunders: [],
  endgames: [],
  concepts: [],
  archivedIds: new Set<string>(),
  errorTypeOf: () => 'calculation_or_strategy',
  dayKey: DAY,
  now: NOW,
  ...over,
  filters: { ...DEFAULT_WOODPECKER_FILTERS, origins: [...DEFAULT_WOODPECKER_FILTERS.origins], ...over.filters },
});

const ids = (items: WoodpeckerItemRef[]) => items.map(i => i.id);

const refs = (n: number): WoodpeckerItemRef[] => many(n, i => ({ kind: 'blunder' as const, id: `b${i}` }));

const makeSet = (itemCount: number, over: Partial<WoodpeckerSet> = {}): WoodpeckerSet => ({
  id: 'set-1',
  name: 'Mi set',
  createdAt: NOW,
  filters: { ...DEFAULT_WOODPECKER_FILTERS, origins: [...DEFAULT_WOODPECKER_FILTERS.origins] },
  items: refs(itemCount),
  cycles: [],
  ...over,
});

const res = (id: string, outcome: WoodpeckerResult['outcome'], seconds?: number): WoodpeckerResult => ({
  kind: 'blunder',
  id,
  outcome,
  ...(seconds !== undefined && { seconds }),
});

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

/* ───────────────────────── Armado del set ───────────────────────── */

describe('buildWoodpeckerSet · tamaño y contenido', () => {
  it('ofrece los tamaños 40, 60, 80 y 100, con 60 por defecto', () => {
    expect([...WOODPECKER_SIZES]).toEqual([40, 60, 80, 100]);
    expect(DEFAULT_WOODPECKER_FILTERS.size).toBe(60);
    expect(DEFAULT_WOODPECKER_FILTERS.content).toBe('mixed');
    expect(DEFAULT_WOODPECKER_FILTERS.repeatedFirst).toBe(true);
    expect(DEFAULT_WOODPECKER_FILTERS.includeArchivedBlitz).toBe(false);
  });

  it.each([40, 60, 80, 100] as const)('arma un set de %i cuando hay material de sobra', size => {
    const built = buildWoodpeckerSet(
      input({ blunders: many(120, blunder), endgames: many(120, endgame), filters: { size } })
    );
    expect(built.items).toHaveLength(size);
    expect(built.target).toBe(size);
    expect(built.shortfall).toBeNull();
  });

  it('en «Mixto» va mitad y mitad, intercalando finales y táctica (F, T, F, T…)', () => {
    const { items } = buildWoodpeckerSet(
      input({ blunders: many(100, blunder), endgames: many(100, endgame), filters: { size: 60 } })
    );
    expect(items.filter(i => i.kind === 'endgame')).toHaveLength(30);
    expect(items.filter(i => i.kind === 'blunder')).toHaveLength(30);
    expect(items.slice(0, 6).map(i => i.kind)).toEqual(['endgame', 'blunder', 'endgame', 'blunder', 'endgame', 'blunder']);
  });

  it('en «Mixto», si una mitad no alcanza la completa la otra (siempre dentro de los filtros)', () => {
    const { items, shortfall } = buildWoodpeckerSet(
      input({ blunders: many(100, blunder), endgames: many(5, endgame), filters: { size: 40 } })
    );
    expect(items).toHaveLength(40);
    expect(items.filter(i => i.kind === 'endgame')).toHaveLength(5);
    expect(items.filter(i => i.kind === 'blunder')).toHaveLength(35);
    expect(shortfall).toBeNull();
  });

  it('«Táctica» solo trae drills de táctica y «Finales» solo finales', () => {
    const base = { blunders: many(10, blunder), endgames: many(10, endgame) };
    const tactics = buildWoodpeckerSet(input({ ...base, filters: { content: 'tactics' } }));
    const finals = buildWoodpeckerSet(input({ ...base, filters: { content: 'endgames' } }));
    expect(tactics.items.every(i => i.kind === 'blunder')).toBe(true);
    expect(tactics.available).toBe(10);
    expect(finals.items.every(i => i.kind === 'endgame')).toBe(true);
    expect(finals.available).toBe(10);
  });

  it('con menos posiciones que el tamaño, el set queda más corto y avisa los números reales', () => {
    const built = buildWoodpeckerSet(
      input({ blunders: many(7, blunder), endgames: many(3, endgame), filters: { size: 60 } })
    );
    expect(built.items).toHaveLength(10);
    expect(built.available).toBe(10);
    expect(built.shortfall).toEqual({ actual: 10, target: 60 });
  });

  it('nunca rellena con material que no cumple los filtros', () => {
    const blunders = [...many(4, n => blunder(n)), ...many(30, n => blunder(100 + n, { game: lichess('blitz') }))];
    const built = buildWoodpeckerSet(
      input({ blunders, filters: { content: 'tactics', origins: ['otb'], size: 40 } })
    );
    expect(built.items).toHaveLength(4);
    expect(ids(built.items).every(id => Number(id.slice(1)) < 100)).toBe(true);
    expect(built.shortfall).toEqual({ actual: 4, target: 40 });
  });

  it('el orden es estable: no depende del orden en que llegan los drills', () => {
    const blunders = many(30, blunder);
    const a = buildWoodpeckerSet(input({ blunders, filters: { content: 'tactics', size: 40 } }));
    const b = buildWoodpeckerSet(input({ blunders: [...blunders].reverse(), filters: { content: 'tactics', size: 40 } }));
    expect(ids(b.items)).toEqual(ids(a.items));
  });

  it('no existe un filtro por largo de la solución', () => {
    expect(Object.keys(DEFAULT_WOODPECKER_FILTERS).sort()).toEqual(
      ['content', 'errorTypes', 'includeArchivedBlitz', 'origins', 'phases', 'repeatedFirst', 'size'].sort()
    );
  });
});

describe('filterWoodpeckerCandidates · filtros previos', () => {
  it('deja afuera bullet, «solo motor» (Maia) y los blitz archivados', () => {
    const blunders = [
      blunder(1),
      blunder(2, { game: lichess('bullet') }),
      blunder(3, { maiaPolicy: 0.01 }),
      blunder(4, { game: lichess('blitz') }),
      blunder(5, { maiaPolicy: 0.5 }),
    ];
    const endgames = [endgame(1), endgame(2, { game: lichess('bullet') })];
    const { tactics, endgames: finals, total } = filterWoodpeckerCandidates(
      input({ blunders, endgames, archivedIds: new Set(['b4']) })
    );
    expect(tactics.map(d => d.id).sort()).toEqual(['b1', 'b5']);
    expect(finals.map(d => d.id)).toEqual(['e1']);
    expect(total).toBe(3);
  });

  it('«Incluir archivados de blitz» los vuelve a traer, pero bullet y Maia siguen afuera', () => {
    const blunders = [
      blunder(1),
      blunder(2, { game: lichess('bullet') }),
      blunder(3, { maiaPolicy: 0.01 }),
      blunder(4, { game: lichess('blitz') }),
    ];
    const { tactics } = filterWoodpeckerCandidates(
      input({ blunders, archivedIds: new Set(['b4']), filters: { includeArchivedBlitz: true } })
    );
    expect(tactics.map(d => d.id).sort()).toEqual(['b1', 'b4']);
  });
});

describe('filterWoodpeckerCandidates · filtros del constructor', () => {
  it('Origen: OTB / rápidas-clásicas / blitz, en multi-selección', () => {
    const blunders = [
      blunder(1),
      blunder(2, { game: lichess('rapid') }),
      blunder(3, { game: lichess('classical') }),
      blunder(4, { game: lichess('blitz') }),
    ];
    const pick = (origins: WoodpeckerFilters['origins']) =>
      filterWoodpeckerCandidates(input({ blunders, filters: { origins } })).tactics.map(d => d.id).sort();
    expect(pick(['otb'])).toEqual(['b1']);
    expect(pick(['slow'])).toEqual(['b2', 'b3']);
    expect(pick(['blitz'])).toEqual(['b4']);
    expect(pick(['otb', 'blitz'])).toEqual(['b1', 'b4']);
    expect(pick(['otb', 'slow', 'blitz', 'manual'])).toEqual(['b1', 'b2', 'b3', 'b4']);
  });

  it('«Guardadas a mano» = misma posición (positionKey) que un exampleFens de un Concept', () => {
    const blunders = [blunder(1), blunder(2, { game: lichess('blitz') }), blunder(3)];
    // Mismo diagrama que b2, con otros contadores de jugadas: la clave EPD los ignora.
    const sameAsB2 = midFen(2).replace(' 0 1', ' 7 19');
    const concepts = [{ exampleFens: [sameAsB2] }];
    const manualOnly = filterWoodpeckerCandidates(input({ blunders, concepts, filters: { origins: ['manual'] } }));
    expect(manualOnly.tactics.map(d => d.id)).toEqual(['b2']);
    // Sin esa casilla, el concepto no cambia nada.
    const withoutManual = filterWoodpeckerCandidates(input({ blunders, concepts, filters: { origins: ['otb'] } }));
    expect(withoutManual.tactics.map(d => d.id).sort()).toEqual(['b1', 'b3']);
  });

  it('Fase: táctica por ply y piezas; los finales cuentan siempre como «Final»', () => {
    const blunders = [
      blunder(1, { ply: 10 }), // apertura
      blunder(2, { ply: 40 }), // medio juego
      blunder(3, { ply: 60, fenBefore: endFen(5) }), // pocas piezas: final
    ];
    const endgames = [endgame(1)];
    const run = (phases: WoodpeckerFilters['phases']) => {
      const r = filterWoodpeckerCandidates(input({ blunders, endgames, filters: { phases } }));
      return [...r.tactics.map(d => d.id), ...r.endgames.map(d => d.id)].sort();
    };
    expect(run(['opening'])).toEqual(['b1']);
    expect(run(['middlegame'])).toEqual(['b2']);
    expect(run(['endgame'])).toEqual(['b3', 'e1']);
    expect(run(['opening', 'middlegame'])).toEqual(['b1', 'b2']);
    // Sin elegir ninguna, todas.
    expect(run([])).toEqual(['b1', 'b2', 'b3', 'e1']);
  });

  it('Tipo de error (#49): solo táctica; los finales no se filtran por tipo', () => {
    const types: Record<string, ErrorType> = {
      b1: 'mate_allowed',
      b2: 'hanging_piece',
      b3: 'tactic_allowed',
      b4: 'calculation_or_strategy',
    };
    const blunders = [blunder(1), blunder(2), blunder(3), blunder(4)];
    const r = filterWoodpeckerCandidates(
      input({
        blunders,
        endgames: [endgame(1)],
        errorTypeOf: d => types[d.id] ?? 'unclassified',
        filters: { errorTypes: ['mate_allowed', 'hanging_piece'] },
      })
    );
    expect(r.tactics.map(d => d.id).sort()).toEqual(['b1', 'b2']);
    expect(r.endgames.map(d => d.id)).toEqual(['e1']);
  });

  it('ofrece los 6 tipos con etiqueta propia (sin «sin clasificar»)', () => {
    expect(WOODPECKER_ERROR_TYPES).toHaveLength(6);
    expect(WOODPECKER_ERROR_TYPES).not.toContain('unclassified');
  });
});

describe('filterWoodpeckerCandidates · repetidas primero (#50)', () => {
  // b1 y b2 son la misma posición (distinto contador de jugadas); b2 es la partida más reciente.
  const repeatedFen = midFen(40);
  const blunders = [
    blunder(1, { fenBefore: repeatedFen, game: lichess('blitz', '2026-01-01') }),
    blunder(2, { fenBefore: repeatedFen.replace(' 0 1', ' 3 9'), game: lichess('blitz', '2026-03-01') }),
    // Sin repetir, pero OTB y con más pérdida: sin «Repetidas primero» irían antes.
    blunder(3, { cpLoss: 900 }),
    blunder(4, { cpLoss: 800 }),
  ];

  it('las posiciones con 2 o más drills van primero y entran una sola vez (el más reciente)', () => {
    const { tactics } = filterWoodpeckerCandidates(input({ blunders, filters: { content: 'tactics' } }));
    expect(tactics.map(d => d.id)).toEqual(['b2', 'b3', 'b4']);
    expect(tactics.map(d => d.id)).not.toContain('b1');
  });

  it('con el interruptor apagado ya no van primero, pero siguen sin duplicarse', () => {
    const { tactics } = filterWoodpeckerCandidates(
      input({ blunders, filters: { content: 'tactics', repeatedFirst: false } })
    );
    expect(tactics.map(d => d.id)).toEqual(['b3', 'b4', 'b2']);
  });

  it('una misma posición no entra dos veces en el set, ni siquiera en los finales', () => {
    const endgames = [endgame(1, { createdAt: 1 }), endgame(2, { fen: endFen(1).replace(' 0 1', ' 4 30'), createdAt: 9 })];
    const { endgames: out } = filterWoodpeckerCandidates(input({ endgames, filters: { content: 'endgames' } }));
    expect(out.map(d => d.id)).toEqual(['e2']);
  });

  it('cuenta las repetidas sobre todos los drills cargados, no solo los que pasan el filtro', () => {
    // La copia bullet queda afuera, pero la posición sigue siendo una repetida.
    const fen = midFen(50);
    const all = [
      blunder(1, { fenBefore: fen }),
      blunder(2, { fenBefore: fen, game: lichess('bullet') }),
      blunder(3, { cpLoss: 900 }),
    ];
    const { tactics } = filterWoodpeckerCandidates(input({ blunders: all, filters: { content: 'tactics' } }));
    expect(tactics.map(d => d.id)).toEqual(['b1', 'b3']);
  });
});

/* ───────────────────────── Sesiones y ciclos ───────────────────────── */

describe('woodpeckerSessionSize', () => {
  it('toma el tamaño del bloque (15 a 20) o 10 en modo liviano', () => {
    expect(woodpeckerSessionSize(10)).toBe(10);
    for (const n of [15, 16, 17, 18, 19, 20]) expect(woodpeckerSessionSize(n)).toBe(n);
  });

  it('un valor raro vuelve al tamaño por defecto (18)', () => {
    for (const bad of [undefined, null, '18', 12, 25, 17.5, Number.NaN]) {
      expect(woodpeckerSessionSize(bad)).toBe(18);
    }
  });
});

describe('startNextCycle / recordWoodpeckerResult', () => {
  it('abre el ciclo 1 y no abre otro mientras haya uno en curso', () => {
    const started = startNextCycle(makeSet(3), 100);
    expect(started.cycles).toEqual([{ number: 1, startedAt: 100, results: [] }]);
    expect(startNextCycle(started, 200)).toBe(started);
    expect(activeCycleOf(started)?.number).toBe(1);
  });

  it('guarda cada resultado en orden, ignora repetidos y posiciones ajenas', () => {
    let set = startNextCycle(makeSet(3), 100);
    set = recordWoodpeckerResult(set, res('b0', 'correct', 20), 110);
    set = recordWoodpeckerResult(set, res('b0', 'wrong', 5), 111);
    set = recordWoodpeckerResult(set, res('zzz', 'correct', 5), 112);
    expect(set.cycles[0].results).toEqual([res('b0', 'correct', 20)]);
    expect(set.cycles[0].finishedAt).toBeUndefined();
  });

  it('al registrar la última posición el ciclo se cierra con esa hora', () => {
    let set = startNextCycle(makeSet(2), 100);
    set = recordWoodpeckerResult(set, res('b0', 'correct', 10), 110);
    set = recordWoodpeckerResult(set, res('b1', 'skipped'), 150);
    expect(set.cycles[0].finishedAt).toBe(150);
    expect(activeCycleOf(set)).toBeNull();
    // Cerrado: no acepta más resultados ni arranca otro solo.
    expect(recordWoodpeckerResult(set, res('b0', 'wrong', 1), 160)).toBe(set);
    expect(set.cycles).toHaveLength(1);
  });

  it('el ciclo siguiente lleva el número que corresponde', () => {
    let set = startNextCycle(makeSet(1), 100);
    set = recordWoodpeckerResult(set, res('b0', 'correct', 10), 110);
    set = startNextCycle(set, 200);
    expect(set.cycles.map(c => c.number)).toEqual([1, 2]);
    expect(set.cycles[1].results).toEqual([]);
  });

  it('no toca el set congelado: la lista y el orden siguen iguales', () => {
    const before = makeSet(5);
    let set = startNextCycle(before, 100);
    set = recordWoodpeckerResult(set, res('b0', 'correct', 10), 110);
    expect(set.items).toEqual(before.items);
  });
});

describe('nextSessionSlice', () => {
  const started = (n: number) => startNextCycle(makeSet(n), 100);

  it('toma las próximas N posiciones pendientes, en el orden congelado', () => {
    const slice = nextSessionSlice(started(40), 18);
    expect(ids(slice)).toEqual(refs(18).map(r => r.id));
  });

  it('salta lo ya resuelto y sigue desde donde quedó', () => {
    let set = started(40);
    for (let i = 0; i < 18; i += 1) set = recordWoodpeckerResult(set, res(`b${i}`, 'correct', 5), 200 + i);
    expect(ids(nextSessionSlice(set, 18))).toEqual(refs(40).slice(18, 36).map(r => r.id));
  });

  it('si quedan menos pendientes, la sesión es más corta', () => {
    let set = started(40);
    for (let i = 0; i < 36; i += 1) set = recordWoodpeckerResult(set, res(`b${i}`, 'correct', 5), 200 + i);
    expect(ids(nextSessionSlice(set, 18))).toEqual(['b36', 'b37', 'b38', 'b39']);
  });

  it('usa 10 en modo liviano y no devuelve nada sin ciclo en curso', () => {
    expect(nextSessionSlice(started(40), woodpeckerSessionSize(10))).toHaveLength(10);
    expect(nextSessionSlice(makeSet(40), 18)).toEqual([]);
  });
});

/* ───────────────────────── Resumen y comparación ───────────────────────── */

describe('computeCycleSummary', () => {
  it('cuenta resueltos, aciertos, % y tiempos (los salteados no cuentan)', () => {
    const cycle = {
      number: 1,
      startedAt: 100,
      finishedAt: 900,
      results: [res('b0', 'correct', 30), res('b1', 'wrong', 40), res('b2', 'correct', 20), res('b3', 'skipped')],
    };
    const s = computeCycleSummary(makeSet(4), cycle);
    expect(s).toMatchObject({
      number: 1,
      total: 4,
      handled: 4,
      resolved: 3,
      correct: 2,
      skipped: 1,
      accuracyPct: 67,
      totalSeconds: 90,
      avgSeconds: 30,
      finishedAt: 900,
    });
  });

  it('si falta el tiempo de una posición respondida, el tiempo es «sin dato»', () => {
    const cycle = { number: 1, startedAt: 1, results: [res('b0', 'correct', 30), res('b1', 'correct')] };
    const s = computeCycleSummary(makeSet(2), cycle);
    expect(s.totalSeconds).toBeNull();
    expect(s.avgSeconds).toBeNull();
    expect(s.accuracyPct).toBe(100);
  });

  it('un ciclo sin respondidas no inventa un porcentaje', () => {
    const s = computeCycleSummary(makeSet(2), { number: 1, startedAt: 1, results: [res('b0', 'skipped')] });
    expect(s.accuracyPct).toBeNull();
    expect(s.totalSeconds).toBeNull();
  });
});

const summary = (over: Partial<CycleSummary>): CycleSummary => ({
  number: 1,
  startedAt: 1,
  total: 60,
  handled: 60,
  resolved: 60,
  correct: 43,
  skipped: 0,
  accuracyPct: 72,
  totalSeconds: 108 * 60,
  avgSeconds: 108,
  ...over,
});

describe('compareCycles / formatCycleComparison', () => {
  it('ciclo 1: «sin ciclo anterior»', () => {
    const cmp = compareCycles(summary({}), undefined);
    expect(cmp).toEqual({ hasPrevious: false });
    expect(formatCycleComparison(cmp)).toBe('sin ciclo anterior');
    expect(compareCycles(summary({}), null)).toEqual({ hasPrevious: false });
  });

  it('delta de % en puntos y de tiempo: +13 pts · −36 min', () => {
    const prev = summary({ accuracyPct: 72, totalSeconds: 108 * 60, avgSeconds: 108 });
    const cur = summary({ number: 2, accuracyPct: 85, totalSeconds: 72 * 60, avgSeconds: 72 });
    const cmp = compareCycles(cur, prev);
    expect(cmp).toEqual({
      hasPrevious: true,
      accuracyDeltaPts: 13,
      totalSecondsDelta: -36 * 60,
      avgSecondsDelta: -36,
    });
    expect(formatCycleComparison(cmp)).toBe('+13 pts · −36 min');
  });

  it('un ciclo más lento y menos preciso muestra el signo contrario', () => {
    const cmp = compareCycles(
      summary({ accuracyPct: 70, totalSeconds: 100 * 60 }),
      summary({ accuracyPct: 75, totalSeconds: 90 * 60 })
    );
    expect(formatCycleComparison(cmp)).toBe('−5 pts · +10 min');
  });

  it('si a algún ciclo le falta el tiempo, el tiempo es «sin dato» y no entra en el delta', () => {
    const cmp = compareCycles(summary({ accuracyPct: 85, totalSeconds: null, avgSeconds: null }), summary({}));
    expect(cmp).toMatchObject({ hasPrevious: true, accuracyDeltaPts: 13, totalSecondsDelta: null, avgSecondsDelta: null });
    expect(formatCycleComparison(cmp)).toBe('+13 pts · sin dato');
  });
});

describe('formatCycleDuration', () => {
  it('formatea horas, minutos y segundos; null es «sin dato»', () => {
    expect(formatCycleDuration(108 * 60)).toBe('1 h 48 min');
    expect(formatCycleDuration(3600)).toBe('1 h');
    expect(formatCycleDuration(36 * 60)).toBe('36 min');
    expect(formatCycleDuration(45)).toBe('45 s');
    expect(formatCycleDuration(null)).toBe('sin dato');
  });
});

/* ───────────────────────── Persistencia ───────────────────────── */

const validSet = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: `Set ${id}`,
  createdAt: NOW,
  filters: DEFAULT_WOODPECKER_FILTERS,
  items: [
    { kind: 'blunder', id: 'b1' },
    { kind: 'endgame', id: 'e1' },
  ],
  cycles: [
    {
      number: 1,
      startedAt: 5,
      finishedAt: 9,
      results: [
        { kind: 'blunder', id: 'b1', outcome: 'correct', seconds: 12 },
        { kind: 'endgame', id: 'e1', outcome: 'wrong', seconds: 30 },
      ],
    },
  ],
  ...over,
});

describe('persistencia en localStorage', () => {
  it('usa las tres claves acordadas', () => {
    expect(WOODPECKER_SETS_KEY).toBe('chess-dashboard-woodpecker-sets');
    expect(WOODPECKER_ACTIVE_KEY).toBe('chess-dashboard-woodpecker-active');
    expect(WOODPECKER_SESSION_KEY).toBe('chess-dashboard-woodpecker-session');
  });

  it('guarda y vuelve a leer los sets (sobreviven a recargar)', () => {
    const set = recordWoodpeckerResult(startNextCycle(makeSet(3), 100), res('b0', 'correct', 8), 120);
    saveWoodpeckerSets([set]);
    saveActiveSetId(set.id);
    expect(loadWoodpeckerSets()).toEqual([set]);
    expect(loadActiveSetId()).toBe(set.id);
    saveActiveSetId(null);
    expect(loadActiveSetId()).toBeNull();
  });

  it('descarta solo la entrada corrupta y conserva el resto', () => {
    const parsed = parseWoodpeckerSets([
      validSet('ok-1'),
      null,
      'basura',
      { id: 'sin-items', name: 'x', createdAt: 1, items: [] },
      validSet('items-rotos', { items: [{ kind: 'blunder', id: 'b1' }, { kind: 'zzz', id: 'x' }] }),
      validSet('items-repetidos', { items: [{ kind: 'blunder', id: 'b1' }, { kind: 'blunder', id: 'b1' }] }),
      validSet('ok-1'),
      validSet('ok-2'),
    ]);
    expect(parsed.map(s => s.id)).toEqual(['ok-1', 'ok-2']);
  });

  it('un resultado roto, repetido o ajeno solo se descarta a sí mismo', () => {
    const [set] = parseWoodpeckerSets([
      validSet('a', {
        cycles: [
          {
            number: 1,
            startedAt: 5,
            results: [
              { kind: 'blunder', id: 'b1', outcome: 'correct', seconds: 12 },
              { kind: 'blunder', id: 'b1', outcome: 'wrong' },
              { kind: 'blunder', id: 'otro', outcome: 'correct' },
              { kind: 'endgame', id: 'e1', outcome: 'explotó' },
              { kind: 'endgame', id: 'e1', outcome: 'skipped', seconds: -4 },
            ],
          },
          { number: 'dos', startedAt: 1, results: [] },
        ],
      }),
    ]);
    expect(set.cycles).toHaveLength(1);
    expect(set.cycles[0].results).toEqual([
      { kind: 'blunder', id: 'b1', outcome: 'correct', seconds: 12 },
      { kind: 'endgame', id: 'e1', outcome: 'skipped' },
    ]);
  });

  it('con JSON inválido en localStorage no rompe: devuelve vacío', () => {
    window.localStorage.setItem(WOODPECKER_SETS_KEY, '{no es json');
    window.localStorage.setItem(WOODPECKER_ACTIVE_KEY, '{tampoco');
    window.localStorage.setItem(WOODPECKER_SESSION_KEY, '[[');
    expect(loadWoodpeckerSets()).toEqual([]);
    expect(loadActiveSetId()).toBeNull();
    expect(loadWoodpeckerSession(DAY)).toBeNull();
    window.localStorage.setItem(WOODPECKER_SETS_KEY, JSON.stringify({ no: 'es lista' }));
    expect(loadWoodpeckerSets()).toEqual([]);
  });

  it('si localStorage falla, degrada sin romper', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('lleno', 'QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(loadWoodpeckerSets()).toEqual([]);
    expect(loadActiveSetId()).toBeNull();
    expect(loadWoodpeckerSession(DAY)).toBeNull();
    expect(() => saveWoodpeckerSets([makeSet(2)])).not.toThrow();
    expect(() => saveActiveSetId('x')).not.toThrow();
    expect(() => saveActiveSetId(null)).not.toThrow();
  });

  it('no borra ni renombra las claves existentes del bloque', () => {
    window.localStorage.setItem(BLOCK_SESSION_KEY, '"sesion"');
    window.localStorage.setItem(BLOCK_HISTORY_KEY, '"historial"');
    window.localStorage.setItem(BLOCK_SIZE_KEY, '18');
    window.localStorage.setItem('chess-dashboard-physical-board', 'true');
    window.localStorage.setItem('chess-dashboard-theme', 'dark');
    window.localStorage.setItem('chess-dashboard-board-palette', 'torneo');
    saveWoodpeckerSets([makeSet(2)]);
    saveActiveSetId('set-1');
    saveWoodpeckerSession({
      setId: 'set-1',
      cycleNumber: 1,
      dayKey: DAY,
      startIndex: 0,
      currentIndex: 0,
      startedAt: 1,
      itemRefs: refs(2),
      results: [],
    });
    loadWoodpeckerSession('2030-01-01'); // una sesión de otro día se limpia, pero solo la propia
    expect(window.localStorage.getItem(BLOCK_SESSION_KEY)).toBe('"sesion"');
    expect(window.localStorage.getItem(BLOCK_HISTORY_KEY)).toBe('"historial"');
    expect(window.localStorage.getItem(BLOCK_SIZE_KEY)).toBe('18');
    expect(window.localStorage.getItem('chess-dashboard-physical-board')).toBe('true');
    expect(window.localStorage.getItem('chess-dashboard-theme')).toBe('dark');
    expect(window.localStorage.getItem('chess-dashboard-board-palette')).toBe('torneo');
  });
});

describe('sesión del día', () => {
  const session = {
    setId: 'set-1',
    cycleNumber: 2,
    dayKey: DAY,
    startIndex: 18,
    currentIndex: 3,
    startedAt: 1000,
    itemRefs: refs(10),
    results: [res('b0', 'correct', 12)],
  };

  it('se recupera el mismo día', () => {
    saveWoodpeckerSession(session);
    expect(loadWoodpeckerSession(DAY)).toEqual(session);
  });

  it('la de otro día se descarta al leer (y se borra la clave)', () => {
    saveWoodpeckerSession(session);
    expect(loadWoodpeckerSession('2026-12-25')).toBeNull();
    expect(window.localStorage.getItem(WOODPECKER_SESSION_KEY)).toBeNull();
  });

  it('una sesión con campos rotos se descarta entera', () => {
    expect(parseWoodpeckerSession({ ...session, currentIndex: 'x' }, DAY)).toBeNull();
    expect(parseWoodpeckerSession({ ...session, currentIndex: 99 }, DAY)).toBeNull();
    expect(parseWoodpeckerSession({ ...session, itemRefs: [] }, DAY)).toBeNull();
    expect(parseWoodpeckerSession({ ...session, itemRefs: [{ kind: 'x', id: 'a' }] }, DAY)).toBeNull();
    expect(parseWoodpeckerSession({ ...session, setId: '' }, DAY)).toBeNull();
    expect(parseWoodpeckerSession(null, DAY)).toBeNull();
  });

  it('un resultado parcial roto se descarta sin tirar la sesión', () => {
    const parsed = parseWoodpeckerSession({ ...session, results: [session.results[0], { kind: 'blunder' }] }, DAY);
    expect(parsed?.results).toEqual(session.results);
  });
});

describe('utilidades', () => {
  it('parseWoodpeckerFilters completa con los valores por defecto lo que venga raro', () => {
    expect(parseWoodpeckerFilters('basura')).toEqual(DEFAULT_WOODPECKER_FILTERS);
    const f = parseWoodpeckerFilters({
      size: 77,
      content: 'otra',
      origins: ['otb', 'nada'],
      phases: ['endgame', 3],
      errorTypes: ['mate_allowed', 'zzz'],
      repeatedFirst: 'sí',
    });
    expect(f.size).toBe(60);
    expect(f.content).toBe('mixed');
    expect(f.origins).toEqual(['otb']);
    expect(f.phases).toEqual(['endgame']);
    expect(f.errorTypes).toEqual(['mate_allowed']);
    expect(f.repeatedFirst).toBe(true);
  });

  it('el set activo es el de la clave, si existe y no está archivado', () => {
    const a = makeSet(2, { id: 'a' });
    const b = makeSet(2, { id: 'b', archivedAt: 5 });
    expect(resolveActiveSet([a, b], 'a')).toBe(a);
    expect(resolveActiveSet([a, b], 'b')).toBeNull();
    expect(resolveActiveSet([a, b], 'zzz')).toBeNull();
    expect(resolveActiveSet([a, b], null)).toBeNull();
  });

  it('slugifySetName y defaultSetName', () => {
    expect(slugifySetName('Mi Set · Finales de Torre!')).toBe('mi-set-finales-de-torre');
    expect(slugifySetName('Árbol ñandú')).toBe('arbol-nandu');
    expect(slugifySetName('???')).toBe('set');
    expect(defaultSetName(new Date(2026, 11, 24, 10).getTime())).toBe('Set 24/12/2026');
  });
});
