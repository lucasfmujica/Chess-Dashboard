import { describe, it, expect } from 'vitest';
import type { BlunderDrill } from '../types/blunders';
import { archivedBlitzIds, DEFAULT_RECENT_BLITZ_GAMES, type BlitzArchiveGame } from './blitzArchive';

/** Posición distinta por `n` (0..63): dos reyes en columnas distintas. */
const fenFor = (n: number, counters = '0 1'): string => {
  const rank = (file: number, piece: string) =>
    `${file > 0 ? file : ''}${piece}${7 - file > 0 ? 7 - file : ''}`;
  return `${rank(Math.floor(n / 8) % 8, 'k')}/8/8/8/8/8/8/${rank(n % 8, 'K')} w - - ${counters}`;
};

const BLITZ = { source: 'lichess', speed: 'blitz' };
const DAY = 86_400_000;
const BASE = Date.UTC(2026, 0, 1);
const dateOf = (dayOffset: number) => new Date(BASE + dayOffset * DAY).toISOString().slice(0, 10);

const drill = (
  id: string,
  over: Partial<BlunderDrill> = {},
  game: Partial<BlunderDrill['game']> = {}
): BlunderDrill => ({
  id,
  gameId: `g-${id}`,
  ply: 30,
  fenBefore: fenFor(0),
  playedSan: 'Kb1',
  bestMoveUci: 'a1a2',
  cpLoss: 200,
  evalBefore: 0,
  evalAfter: -200,
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { opponent: 'Rival', color: 'W', result: 'L', ...BLITZ, ...game },
  ...over,
});

/** `n` drills de blitz de una sola vez; el `i`-ésimo se jugó el día `i` (más alto = más reciente). */
const blitzDrills = (n: number): BlunderDrill[] =>
  Array.from({ length: n }, (_, i) =>
    drill(`b${i}`, { fenBefore: fenFor(i) }, { playedDate: dateOf(i) })
  );

const NO_GAMES: BlitzArchiveGame[] = [];

describe('archivedBlitzIds', () => {
  it('archiva el blitz viejo, de una sola vez, sin practicar y sin concepto', () => {
    const drills = blitzDrills(DEFAULT_RECENT_BLITZ_GAMES + 1);
    expect([...archivedBlitzIds(drills, NO_GAMES, [])]).toEqual(['b0']);
  });

  it('con menos de 30 partidas blitz no archiva nada por antigüedad', () => {
    expect(archivedBlitzIds(blitzDrills(10), NO_GAMES, []).size).toBe(0);
    expect(archivedBlitzIds(blitzDrills(DEFAULT_RECENT_BLITZ_GAMES), NO_GAMES, []).size).toBe(0);
  });

  it('las últimas 30 partidas blitz quedan; la 31 más vieja se archiva', () => {
    const drills = blitzDrills(35);
    const archived = archivedBlitzIds(drills, NO_GAMES, []);
    expect([...archived].sort()).toEqual(['b0', 'b1', 'b2', 'b3', 'b4']);
    // b5 es la #31 contando desde la más reciente (b34): la 30ª es b5, queda.
    expect(archived.has('b5')).toBe(false);
    expect(archived.has('b34')).toBe(false);
  });

  it('respeta un recentBlitzGames distinto del default', () => {
    const archived = archivedBlitzIds(blitzDrills(5), NO_GAMES, [], 2);
    expect([...archived].sort()).toEqual(['b0', 'b1', 'b2']);
    expect(archivedBlitzIds(blitzDrills(3), NO_GAMES, [], 0).size).toBe(3);
  });

  it('cuenta las partidas blitz de `games` aunque no tengan drills', () => {
    // 30 partidas recientes sin drills empujan al drill viejo fuera de la ventana.
    const games: BlitzArchiveGame[] = Array.from({ length: 30 }, (_, i) => ({
      id: `recent-${i}`,
      date: dateOf(100 + i),
      time: '10:00',
      ...BLITZ,
    }) as BlitzArchiveGame);
    const old = drill('old', { fenBefore: fenFor(1) }, { playedDate: dateOf(1) });
    expect(archivedBlitzIds([old], games, []).has('old')).toBe(true);
    expect(archivedBlitzIds([old], games.slice(0, 5), []).has('old')).toBe(false);
  });

  it('nunca archiva OTB, rápidas, clásicas, bullet ni ritmo desconocido', () => {
    const others: BlunderDrill[] = [
      drill('otb-absent', { fenBefore: fenFor(1) }, { source: undefined, speed: undefined, playedDate: dateOf(1) }),
      drill('otb', { fenBefore: fenFor(2) }, { source: 'otb', speed: undefined, playedDate: dateOf(1) }),
      drill('rapid', { fenBefore: fenFor(3) }, { speed: 'rapid', playedDate: dateOf(1) }),
      drill('classical', { fenBefore: fenFor(4) }, { speed: 'classical', playedDate: dateOf(1) }),
      drill('bullet', { fenBefore: fenFor(5) }, { speed: 'bullet', playedDate: dateOf(1) }),
      drill('unknown', { fenBefore: fenFor(6) }, { speed: 'correspondence', playedDate: dateOf(1) }),
    ];
    // Con 40 blitz recientes de fondo, cualquier otro ritmo cumpliría "viejo" y "una sola vez".
    const recentBlitz = Array.from({ length: 40 }, (_, i) =>
      drill(`r${i}`, { fenBefore: fenFor(10 + i) }, { playedDate: dateOf(200 + i) })
    );
    const archived = archivedBlitzIds([...others, ...recentBlitz], NO_GAMES, []);
    for (const d of others) expect(archived.has(d.id)).toBe(false);
  });

  it('no archiva si la misma posición se erró también en otra partida', () => {
    const drills = blitzDrills(35);
    // Misma posición (distintos contadores de jugada) en una partida OTB.
    const repeated = drill(
      'otb-repeat',
      { fenBefore: fenFor(0, '12 40') },
      { source: 'otb', speed: undefined, playedDate: dateOf(300) }
    );
    const archived = archivedBlitzIds([...drills, repeated], NO_GAMES, []);
    expect(archived.has('b0')).toBe(false);
    expect([...archived].sort()).toEqual(['b1', 'b2', 'b3', 'b4']);
  });

  it('no archiva el blitz ya practicado', () => {
    const base = blitzDrills(31);
    const reviewed = base.map(d => (d.id === 'b0' ? { ...d, reviewCount: 1 } : d));
    expect(archivedBlitzIds(reviewed, NO_GAMES, []).size).toBe(0);
    const solved = base.map(d => (d.id === 'b0' ? { ...d, solvedCount: 1 } : d));
    expect(archivedBlitzIds(solved, NO_GAMES, []).size).toBe(0);
    const seen = base.map(d => (d.id === 'b0' ? { ...d, lastReviewed: Date.now() } : d));
    expect(archivedBlitzIds(seen, NO_GAMES, []).size).toBe(0);
  });

  it('no archiva si la posición está en un concepto guardado (ignora contadores)', () => {
    const drills = blitzDrills(31);
    const concepts = [{ exampleFens: ['', fenFor(0, '7 22')] }];
    expect(archivedBlitzIds(drills, NO_GAMES, concepts).size).toBe(0);
    expect(archivedBlitzIds(drills, NO_GAMES, [{ exampleFens: [fenFor(50)] }]).has('b0')).toBe(true);
  });

  it('una partida blitz sin playedDate usa createdAt para ordenar la recencia', () => {
    const dated = blitzDrills(30).map(d => ({ ...d, createdAt: BASE + 1000 * DAY }));
    // Sin fecha: createdAt ancla la partida antes que todas las demás.
    const undated = drill(
      'undated',
      { fenBefore: fenFor(60), createdAt: BASE - 500 * DAY },
      { playedDate: undefined }
    );
    expect(archivedBlitzIds([...dated, undated], NO_GAMES, []).has('undated')).toBe(true);
    // Mismo drill, pero con createdAt reciente: entra en la ventana y otro más viejo sale.
    const recentUndated = { ...undated, createdAt: BASE + 2000 * DAY };
    const archived = archivedBlitzIds([...dated, recentUndated], NO_GAMES, []);
    expect(archived.has('undated')).toBe(false);
    expect(archived.has('b0')).toBe(true);
  });

  it('no escribe nada: devuelve un Set nuevo y deja los drills intactos', () => {
    const drills = blitzDrills(31);
    const snapshot = JSON.stringify(drills);
    archivedBlitzIds(drills, NO_GAMES, []);
    expect(JSON.stringify(drills)).toBe(snapshot);
    expect(drills.every(d => d.archived === false)).toBe(true);
  });
});
