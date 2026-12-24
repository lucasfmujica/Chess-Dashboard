import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, CardHeader } from '../../ui';
import BlockTimer from '../BlockTimer';
import PhysicalBoardToggle from '../PhysicalBoardToggle';
import { BlunderExercise, EndgameExercise, PhysicalExercise, QUESTIONS } from './TodayBlockTab';
import { useModal } from '../../modals/ModalContext';
import { usePhysicalBoardMode } from '../../../hooks/usePhysicalBoardMode';
import {
  activeCycleOf,
  clearWoodpeckerSession,
  compareCycles,
  computeCycleSummary,
  formatCycleComparison,
  formatCycleDuration,
  loadWoodpeckerSession,
  nextSessionSlice,
  refKey,
  saveWoodpeckerSession,
  type WoodpeckerItemRef,
  type WoodpeckerResult,
  type WoodpeckerSession as SessionData,
  type WoodpeckerSet,
} from '../../../utils/woodpecker';
import type { DailyBlockItem } from '../../../utils/dailyBlock';
import type { BlunderDrill } from '../../../types/blunders';
import type { EndgameDrill } from '../../../types/endgames';
import type { Game } from '../../../types/chess';

// Los puntos de progreso solo entran con sesiones cortas; con más, la barra alcanza.
const MAX_PROGRESS_DOTS = 25;

const secondsSince = (start: number) => Math.max(0, Math.round((Date.now() - start) / 1000));

type Resolved = { correct: boolean; seconds: number } | null;

interface WoodpeckerSessionProps {
  set: WoodpeckerSet;
  blunders: BlunderDrill[];
  endgames: EndgameDrill[];
  games: Game[];
  errorTypeLabel: (id: string) => string;
  sessionSize: number;
  dayKey: string;
  /** Guarda el resultado en el ciclo local. Nunca toca el SRS ni `training_*`. */
  onRecord: (result: WoodpeckerResult) => void;
  onStartNextCycle: () => void;
  onExit: () => void;
  onSeeCycles: () => void;
}

/**
 * Una sesión Woodpecker: las próximas 15 a 20 posiciones pendientes del ciclo
 * (10 en modo liviano). Reusa los ejercicios del bloque, pero responder acá
 * solo guarda el resultado en el ciclo: no se llama a `solve` ni `review` y no
 * se crean filas en `training_sessions` ni `training_attempts`.
 */
const WoodpeckerSession = ({
  set,
  blunders,
  endgames,
  games,
  errorTypeLabel,
  sessionSize,
  dayKey,
  onRecord,
  onStartNextCycle,
  onExit,
  onSeeCycles,
}: WoodpeckerSessionProps) => {
  const modal = useModal();
  const [physicalMode] = usePhysicalBoardMode();
  const cycle = activeCycleOf(set);

  // La sesión de hoy a medias, si es de este set y de este ciclo; si no, la lista nueva.
  const [session] = useState<SessionData | null>(() => {
    if (!cycle) return null;
    const saved = loadWoodpeckerSession(dayKey);
    if (saved && saved.setId === set.id && saved.cycleNumber === cycle.number) return saved;
    const refs = nextSessionSlice(set, sessionSize);
    if (refs.length === 0) return null;
    const first = set.items.findIndex(i => refKey(i) === refKey(refs[0]));
    const fresh: SessionData = {
      setId: set.id,
      cycleNumber: cycle.number,
      dayKey,
      startIndex: Math.max(0, first),
      currentIndex: 0,
      startedAt: Date.now(),
      itemRefs: refs,
      results: [],
    };
    saveWoodpeckerSession(fresh);
    return fresh;
  });

  const refs: WoodpeckerItemRef[] = useMemo(() => session?.itemRefs ?? [], [session]);
  const [index, setIndex] = useState(session?.currentIndex ?? 0);
  const [results, setResults] = useState<WoodpeckerResult[]>(session?.results ?? []);
  const [startedAt] = useState(session?.startedAt ?? Date.now());
  const [exerciseStartedAt, setExerciseStartedAt] = useState(() => Date.now());
  const [resolved, setResolved] = useState<Resolved>(null);
  const [revealedSeconds, setRevealedSeconds] = useState<number | null>(null);
  const [tick, setTick] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  // Si un drill ya no llega desde la API, la posición queda en `null`.
  const items = useMemo(() => {
    const byRef = new Map<string, DailyBlockItem>();
    for (const d of blunders) byRef.set(`blunder:${d.id}`, { kind: 'blunder', id: d.id, drill: d });
    for (const d of endgames) byRef.set(`endgame:${d.id}`, { kind: 'endgame', id: d.id, drill: d });
    return refs.map(r => byRef.get(refKey(r)) ?? null);
  }, [refs, blunders, endgames]);

  const persist = (nextIndex: number, nextResults: WoodpeckerResult[]) => {
    if (!session) return;
    saveWoodpeckerSession({ ...session, currentIndex: nextIndex, results: nextResults });
  };

  const record = (result: WoodpeckerResult): WoodpeckerResult[] => {
    const next = [...results, result];
    setResults(next);
    onRecord(result);
    return next;
  };

  const handleResolved = (correct: boolean) => {
    const ref = refs[index];
    if (!ref || resolved) return;
    const seconds = revealedSeconds ?? secondsSince(exerciseStartedAt);
    setResolved({ correct, seconds });
    // Se guarda ya, no al tocar «Siguiente»: recargar ahora no pierde el resultado.
    const next = record({ ...ref, outcome: correct ? 'correct' : 'wrong', seconds });
    persist(index + 1, next);
  };

  const advance = () => {
    const ref = refs[index];
    if (!ref) return;
    let nextResults = results;
    if (!resolved) nextResults = record({ ...ref, outcome: 'skipped' });
    if (index + 1 >= refs.length) {
      clearWoodpeckerSession();
      setIndex(index + 1);
      return;
    }
    setIndex(index + 1);
    setExerciseStartedAt(Date.now());
    setResolved(null);
    setRevealedSeconds(null);
    persist(index + 1, nextResults);
  };

  const exit = async () => {
    const ok = await modal.confirm('Salís de la sesión. Queda guardada para retomarla hoy.', 'Salir de Woodpecker');
    if (!ok) return;
    persist(index + (resolved ? 1 : 0), results);
    onExit();
  };

  /* ───── El ciclo ya cerró (o no hay nada pendiente) ───── */
  if (!cycle && !session) {
    const last = set.cycles[set.cycles.length - 1];
    const summaries = set.cycles.map(c => computeCycleSummary(set, c));
    const s = summaries[summaries.length - 1];
    return (
      <Card className="space-y-4 shadow-card">
        <CardHeader title={`Ciclo ${last?.number ?? 1} terminado`} subtitle={set.name} />
        {s && (
          <p className="text-sm text-fg">
            {s.resolved} / {s.total} resueltos · {s.accuracyPct ?? '—'} % de acierto ·{' '}
            {formatCycleDuration(s.totalSeconds)} · {formatCycleComparison(compareCycles(s, summaries[summaries.length - 2]))}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" onClick={onStartNextCycle}>
            Arrancar ciclo {(last?.number ?? 0) + 1}
          </Button>
          <Button variant="secondary" onClick={onSeeCycles}>
            Ver ciclos
          </Button>
        </div>
      </Card>
    );
  }

  /* ───── Fin de la sesión ───── */
  if (index >= refs.length) {
    const finishedCycle = set.cycles.find(c => c.number === session?.cycleNumber);
    const cycleDone = finishedCycle?.finishedAt !== undefined;
    const answered = results.filter(r => r.outcome !== 'skipped');
    const correct = answered.filter(r => r.outcome === 'correct').length;
    const seconds = answered.reduce((s, r) => s + (r.seconds ?? 0), 0);
    const summaries = set.cycles.map(c => computeCycleSummary(set, c));
    const cycleIdx = finishedCycle ? set.cycles.indexOf(finishedCycle) : -1;
    const cs = cycleIdx >= 0 ? summaries[cycleIdx] : undefined;
    return (
      <Card className="space-y-4 shadow-card" data-testid="woodpecker-session-summary">
        <CardHeader title="Sesión terminada" subtitle={set.name} />
        <p className="font-mono text-sm tabular-nums text-fg">
          {correct} / {answered.length} aciertos · {formatCycleDuration(seconds)}
        </p>
        {cycleDone && cs && (
          <div className="rounded border border-brass/40 bg-brass-tint p-4" data-testid="woodpecker-cycle-done">
            <p className="font-serif text-lg font-semibold text-fg">Ciclo {cs.number} terminado</p>
            <p className="mt-1 text-sm text-fg">
              {cs.resolved} / {cs.total} resueltos · {cs.accuracyPct ?? '—'} % de acierto · {formatCycleDuration(cs.totalSeconds)}
            </p>
            <p className="text-xs text-fg-muted">
              {formatCycleComparison(compareCycles(cs, summaries[cycleIdx - 1]))}
            </p>
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          {cycleDone && (
            <Button variant="primary" onClick={onStartNextCycle}>
              Arrancar ciclo {(finishedCycle?.number ?? 0) + 1}
            </Button>
          )}
          <Button variant={cycleDone ? 'secondary' : 'primary'} onClick={onSeeCycles}>
            Ver ciclos
          </Button>
        </div>
      </Card>
    );
  }

  const ref = refs[index];
  const current = items[index];
  const last = index + 1 >= refs.length;
  const sessionMinutes = Math.max(0, Math.floor((tick - startedAt) / 60_000));
  const timer = (
    <BlockTimer
      startedAt={exerciseStartedAt}
      frozen={resolved !== null || revealedSeconds !== null}
      frozenSeconds={resolved?.seconds ?? revealedSeconds ?? undefined}
    />
  );

  return (
    <div className="space-y-4">
      <Card flush className="overflow-hidden">
        <div className="border-b border-hairline bg-surface-2 px-5 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-sm tabular-nums text-fg" data-testid="woodpecker-session-progress">
                {index + 1} / {refs.length} · {sessionMinutes} min
              </span>
              <Badge tone="neutral">Ciclo {session?.cycleNumber}</Badge>
              {refs.length <= MAX_PROGRESS_DOTS && (
                <span className="flex items-center gap-1" aria-hidden="true">
                  {refs.map((r, i) => (
                    <span
                      key={refKey(r)}
                      className={`h-1.5 w-1.5 rounded-full ${
                        i < index ? 'bg-accent' : i === index ? 'bg-brass ring-2 ring-brass/30' : 'bg-hairline-strong/60'
                      }`}
                    />
                  ))}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <PhysicalBoardToggle />
              {/* En modo tablero físico el reloj va dentro del ejercicio. */}
              {!physicalMode && timer}
              <Button variant="secondary" size="sm" onClick={() => void exit()}>
                Salir de Woodpecker
              </Button>
            </div>
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-sm bg-surface"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={refs.length}
            aria-valuenow={index + 1}
            aria-label="Progreso de la sesión"
          >
            <div
              className="h-full bg-accent transition-all duration-300"
              style={{ width: `${((index + 1) / refs.length) * 100}%` }}
            />
          </div>
          {!physicalMode && <p className="mt-2 text-xs text-fg-subtle">{QUESTIONS}</p>}
        </div>

        {!current && (
          <div className="space-y-3 p-6" data-testid="woodpecker-unavailable">
            <p className="font-serif text-lg font-semibold text-fg">Posición no disponible</p>
            <p className="text-sm text-fg-muted">
              Este ejercicio ya no llega desde la API. Se marca como salteado y el ciclo sigue.
            </p>
          </div>
        )}
        {current && physicalMode && (
          <PhysicalExercise
            key={refKey(ref)}
            item={current}
            games={games}
            label={`Ejercicio ${index + 1} de ${refs.length}`}
            errorTypeLabel={errorTypeLabel}
            nextLabel={last ? 'Ver resumen' : 'Siguiente'}
            timerSlot={timer}
            onReveal={() => setRevealedSeconds(secondsSince(exerciseStartedAt))}
            onRecord={r => handleResolved(r.correct)}
            onNext={() => advance()}
            trackAttempts={false}
          />
        )}
        {current?.kind === 'blunder' && !physicalMode && (
          <BlunderExercise
            key={refKey(ref)}
            item={current}
            onResolved={correct => handleResolved(correct)}
            onNext={() => advance()}
            allowCalculation={false}
          />
        )}
        {current?.kind === 'endgame' && !physicalMode && (
          <EndgameExercise key={refKey(ref)} item={current} onResolved={correct => handleResolved(correct)} />
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-hairline px-5 py-3 sm:px-6">
          {resolved ? (
            <>
              {!physicalMode && (
                <span className={`text-sm font-medium ${resolved.correct ? 'text-win' : 'text-loss'}`}>
                  {resolved.correct ? 'Correcto' : 'Fallado'}
                </span>
              )}
              {!physicalMode && (
                <Button variant="primary" className="ml-auto" onClick={() => advance()}>
                  {last ? 'Ver resumen' : 'Siguiente →'}
                </Button>
              )}
            </>
          ) : (
            <Button variant="ghost" className="ml-auto" onClick={() => advance()}>
              {current ? 'Saltar' : 'Marcar como salteada'}
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
};

export default WoodpeckerSession;
