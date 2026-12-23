import { beforeEach, describe, expect, it } from 'vitest';
import {
  BLOCK_HISTORY_KEY,
  BLOCK_SESSION_KEY,
  appendBlockHistory,
  buildDailyBlock,
  computeBlockSummary,
  loadBlockHistory,
  loadBlockSession,
  saveBlockSession,
  todayDayKey,
  type BlockResult,
  type BuildDailyBlockInput,
} from './dailyBlock';
import { positionKey } from './repeatedMistakes';
import type { ErrorType } from './errorType';
import type { BlunderDrill } from '../types/blunders';
import type { EndgameDrill } from '../types/endgames';
import type { ConversionItem } from '../constants/conversionQueue';

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;
const KEY = '2026-07-28';

const blunder = (id: string, over: Partial<BlunderDrill> = {}): BlunderDrill => ({
  id,
  gameId: `g-${id}`,
  ply: 30,
  fenBefore: '8/8/8/8/8/8/8/K6k w - - 0 1',
  playedSan: 'Kb1',
  bestMoveUci: 'a1a2',
  cpLoss: 300,
  evalBefore: 0,
  evalAfter: -300,
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { opponent: 'x', color: 'W', result: 'L' },
  ...over,
});

const endgame = (id: string, over: Partial<EndgameDrill> = {}): EndgameDrill => ({
  id,
  gameId: `g-${id}`,
  ply: 60,
  fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
  materialDelta: 1,
  endgameType: 'pawn',
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { opponent: 'x', color: 'W', result: 'L' },
  ...over,
});

const conv = (id: string): ConversionItem => ({
  id,
  fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
  color: 'white',
  acceptedUci: ['a1a2'],
  gameId: null,
  source: 'otb',
  kind: 'conversion',
});

const manyBlunders = (n: number) => Array.from({ length: n }, (_, i) => blunder(`b${i}`));
const manyEndgames = (n: number) => Array.from({ length: n }, (_, i) => endgame(`e${i}`));

const input = (over: Partial<BuildDailyBlockInput> = {}): BuildDailyBlockInput => ({
  blunders: manyBlunders(30),
  endgames: manyEndgames(30),
  conversion: [],
  conversionProgress: {},
  size: 18,
  dayKey: KEY,
  now: NOW,
  ...over,
});

describe('buildDailyBlock · tamaño', () => {
  it.each([
    [18, 9, 9],
    [10, 5, 5],
    [15, 8, 7],
    [17, 9, 8],
    [19, 10, 9],
  ])('con tamaño %i reparte %i finales y %i de táctica', (size, e, t) => {
    const r = buildDailyBlock(input({ size }));
    expect(r.items).toHaveLength(size);
    expect(r.endgamesTarget).toBe(e);
    expect(r.tacticsTarget).toBe(t);
    expect(r.endgamesCount).toBe(e);
    expect(r.tacticsCount).toBe(t);
    expect(r.shortfall).toBeNull();
  });

  it('acota un tamaño negativo o no finito a cero', () => {
    expect(buildDailyBlock(input({ size: -4 })).items).toEqual([]);
    expect(buildDailyBlock(input({ size: Number.NaN })).items).toEqual([]);
  });
});

describe('buildDailyBlock · alternancia', () => {
  it('intercala F, T, F, T… empezando por finales', () => {
    const kinds = buildDailyBlock(input({ size: 10 })).items.map(i => (i.kind === 'blunder' ? 'T' : 'F'));
    expect(kinds.join('')).toBe('FTFTFTFTFT');
  });

  it('con tamaño impar el extra de finales cierra la lista', () => {
    const kinds = buildDailyBlock(input({ size: 15 })).items.map(i => (i.kind === 'blunder' ? 'T' : 'F'));
    expect(kinds.join('')).toBe('FTFTFTFTFTFTFTF');
  });

  it('las posiciones de conversión cuentan como finales', () => {
    const r = buildDailyBlock(
      input({ size: 4, endgames: [], conversion: [conv('conv-001'), conv('conv-002'), conv('conv-003')] })
    );
    expect(r.items.map(i => i.kind)).toEqual(['conversion', 'blunder', 'conversion', 'blunder']);
  });
});

describe('buildDailyBlock · exclusiones', () => {
  it('saca bullet, soluciones solo de motor y archivados', () => {
    const blunders = [
      blunder('ok'),
      blunder('bullet', { game: { opponent: 'x', color: 'W', result: 'L', source: 'lichess', speed: 'bullet' } }),
      blunder('engine', { maiaPolicy: 0.001 }),
      blunder('archived'),
    ];
    const r = buildDailyBlock(input({ blunders, endgames: [], size: 10, archivedIds: new Set(['archived']) }));
    expect(r.items.map(i => i.id)).toEqual(['ok']);
  });

  it('saca los finales de bullet', () => {
    const endgames = [
      endgame('ok'),
      endgame('bullet', { game: { opponent: 'x', color: 'W', result: 'L', source: 'lichess', speed: 'bullet' } }),
    ];
    const r = buildDailyBlock(input({ blunders: [], endgames, size: 10 }));
    expect(r.items.map(i => i.id)).toEqual(['ok']);
  });
});

describe('buildDailyBlock · prioridad de táctica', () => {
  // `positionKey` ignora los contadores de jugadas: cada drill necesita otra colocación.
  const rep = blunder('rep', { fenBefore: 'K7/8/8/8/8/8/8/7k w - - 0 1' });
  const repOther = blunder('repOther', { fenBefore: '8/K7/8/8/8/8/8/7k w - - 0 1' });
  const single = blunder('single', { fenBefore: '8/8/K7/8/8/8/8/7k w - - 0 1' });
  const rest = blunder('rest', { fenBefore: '8/8/8/K7/8/8/8/7k w - - 0 1' });
  const types: Record<string, ErrorType> = {
    rep: 'hanging_piece',
    repOther: 'opening',
    single: 'mate_allowed',
    rest: 'calculation_or_strategy',
  };
  const counts = new Map<string, number>([
    [positionKey(rep.fenBefore), 2],
    [positionKey(repOther.fenBefore), 3],
  ]);
  const base = { endgames: [], size: 8, errorTypeOf: (d: BlunderDrill) => types[d.id] };

  it('repetida+etiqueta > etiqueta > repetida > resto', () => {
    const r = buildDailyBlock(input({ ...base, blunders: [rest, repOther, single, rep], countByPosition: counts }));
    expect(r.items.map(i => i.id)).toEqual(['rep', 'single', 'repOther', 'rest']);
  });

  it('dentro de un grupo los vencidos van primero', () => {
    const fresh = blunder('fresh', { confidence: 5, lastReviewed: NOW - DAY });
    const due = blunder('due', { confidence: 1, lastReviewed: NOW - 5 * DAY });
    const r = buildDailyBlock(input({ endgames: [], size: 4, blunders: [fresh, due] }));
    expect(r.items.map(i => i.id)).toEqual(['due', 'fresh']);
  });

  it('sin errorTypeOf ni countByPosition degrada a un solo grupo sin romper', () => {
    const r = buildDailyBlock(input({ endgames: [], size: 8, blunders: [rest, single, rep] }));
    expect(r.items).toHaveLength(3);
  });
});

describe('buildDailyBlock · estabilidad y faltantes', () => {
  it('el mismo día da el mismo orden al recomputar', () => {
    const a = buildDailyBlock(input()).items.map(i => i.id);
    const b = buildDailyBlock(input({ blunders: [...manyBlunders(30)].reverse() })).items.map(i => i.id);
    expect(b).toEqual(a);
  });

  it('si faltan finales completa con táctica y avisa', () => {
    const r = buildDailyBlock(input({ endgames: manyEndgames(3), size: 10 }));
    expect(r.items).toHaveLength(10);
    expect(r.endgamesCount).toBe(3);
    expect(r.tacticsCount).toBe(7);
    expect(r.shortfall).toEqual({ side: 'endgames', actual: 3, target: 5 });
  });

  it('si falta táctica completa con finales y avisa', () => {
    const r = buildDailyBlock(input({ blunders: manyBlunders(2), size: 10 }));
    expect(r.items).toHaveLength(10);
    expect(r.endgamesCount).toBe(8);
    expect(r.shortfall).toEqual({ side: 'tactics', actual: 2, target: 5 });
  });

  it('si faltan en ambos lados el bloque es más corto y nunca se rellena con otra cosa', () => {
    const r = buildDailyBlock(input({ blunders: manyBlunders(2), endgames: manyEndgames(3), size: 18 }));
    expect(r.items).toHaveLength(5);
    expect(r.shortfall).not.toBeNull();
  });
});

describe('computeBlockSummary', () => {
  const types: Record<string, ErrorType> = { b1: 'hanging_piece', b2: 'hanging_piece', b3: 'opening' };
  const entries: BlockResult[] = [
    { kind: 'blunder', id: 'b1', outcome: 'wrong', seconds: 30 },
    { kind: 'blunder', id: 'b2', outcome: 'wrong', seconds: 50 },
    { kind: 'blunder', id: 'b3', outcome: 'correct', seconds: 10 },
    { kind: 'endgame', id: 'e1', outcome: 'wrong', seconds: 90 },
    { kind: 'conversion', id: 'c1', outcome: 'skipped' },
  ];

  it('cuenta resueltos, aciertos, promedio y fallos agrupados, sin contar los salteados', () => {
    const s = computeBlockSummary(entries, 0, 600_000, id => types[id]);
    expect(s.total).toBe(5);
    expect(s.solved).toBe(4);
    expect(s.firstTryCorrect).toBe(1);
    expect(s.avgSeconds).toBe(45);
    expect(s.totalSeconds).toBe(600);
    expect(s.topMissedTypes.map(t => t.count)).toEqual([2, 1]);
    expect(s.topMissedTypes[0].key).toBe('hanging_piece');
    expect(s.topMissedTypes[1].label).toBe('Finales');
  });

  it('sin resultados con tiempo el promedio es null', () => {
    const s = computeBlockSummary([{ kind: 'conversion', id: 'c1', outcome: 'skipped' }], 0, 1000, () => 'unclassified');
    expect(s.avgSeconds).toBeNull();
    expect(s.solved).toBe(0);
    expect(s.topMissedTypes).toEqual([]);
  });
});

describe('persistencia', () => {
  beforeEach(() => window.localStorage.clear());

  const session = (dayKey: string) => ({
    dayKey,
    size: 10,
    itemRefs: [
      { kind: 'blunder' as const, id: 'b1' },
      { kind: 'endgame' as const, id: 'e1' },
    ],
    currentIndex: 1,
    startedAt: NOW,
    results: [{ kind: 'blunder' as const, id: 'b1', outcome: 'correct' as const, seconds: 12 }],
  });

  it('retoma la sesión del mismo día', () => {
    saveBlockSession(session(KEY));
    expect(loadBlockSession(KEY)).toEqual(session(KEY));
  });

  it('descarta la sesión de un día anterior y la borra', () => {
    saveBlockSession(session('2026-07-27'));
    expect(loadBlockSession(KEY)).toBeNull();
    expect(window.localStorage.getItem(BLOCK_SESSION_KEY)).toBeNull();
  });

  it('descarta una sesión corrupta', () => {
    window.localStorage.setItem(BLOCK_SESSION_KEY, '{"dayKey":"2026-07-28","itemRefs":[{"kind":"x"}]}');
    expect(loadBlockSession(KEY)).toBeNull();
    window.localStorage.setItem(BLOCK_SESSION_KEY, 'no es json');
    expect(loadBlockSession(KEY)).toBeNull();
  });

  it('el historial conserva solo los últimos 60 días', () => {
    const summary = computeBlockSummary([], 0, 0, () => 'unclassified');
    appendBlockHistory('2026-01-01', summary, NOW - 90 * DAY);
    const kept = appendBlockHistory(KEY, summary, NOW);
    expect(kept).toHaveLength(1);
    expect(loadBlockHistory(NOW).map(e => e.dayKey)).toEqual([KEY]);
    expect(window.localStorage.getItem(BLOCK_HISTORY_KEY)).not.toBeNull();
  });

  it('todayDayKey usa el día local', () => {
    expect(todayDayKey(new Date(2026, 6, 28, 23, 30).getTime())).toBe('2026-07-28');
  });
});
