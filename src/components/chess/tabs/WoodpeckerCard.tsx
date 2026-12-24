import { useState } from 'react';
import { Button, Card, CardHeader } from '../../ui';
import { loadBlockHistory, todayDayKey } from '../../../utils/dailyBlock';
import {
  activeCycleOf,
  compareCycles,
  computeCycleSummary,
  formatCycleComparison,
  formatCycleDuration,
  loadActiveSetId,
  loadWoodpeckerSession,
  loadWoodpeckerSets,
  resolveActiveSet,
  saveWoodpeckerSets,
  startNextCycle,
} from '../../../utils/woodpecker';

interface WoodpeckerCardProps {
  onNavigate: (tab: string) => void;
}

/**
 * La tarjeta de estado del Woodpecker en «Hoy / Gimnasio». No suma ninguna
 * entrada a la navegación: todo lo que abre vive bajo «Más / Archivo».
 */
const WoodpeckerCard = ({ onNavigate }: WoodpeckerCardProps) => {
  const [state] = useState(() => {
    const set = resolveActiveSet(loadWoodpeckerSets(), loadActiveSetId());
    const dayKey = todayDayKey();
    const session = set ? loadWoodpeckerSession(dayKey) : null;
    return {
      set,
      resumable: !!session && session.setId === set?.id,
      blockDoneToday: loadBlockHistory().some(e => e.dayKey === dayKey),
    };
  });
  const { set, resumable, blockDoneToday } = state;

  if (!set) {
    return (
      <Card className="space-y-4 shadow-card">
        <CardHeader
          title="Woodpecker"
          subtitle="Repetí un set fijo de tus errores en ciclos cada vez más rápidos"
        />
        <Button variant="primary" onClick={() => onNavigate('woodpecker-set')}>
          Armar mi set
        </Button>
      </Card>
    );
  }

  const active = activeCycleOf(set);
  const lastCycle = set.cycles[set.cycles.length - 1];
  const nextNumber = (lastCycle?.number ?? 0) + 1;
  const cycleNumber = active?.number ?? nextNumber;
  const summaries = set.cycles.map(c => computeCycleSummary(set, c));
  const finishedLast = !active && lastCycle ? summaries[summaries.length - 1] : null;

  // Un ciclo cerrado pide el botón «Arrancar ciclo N+1»: nunca arranca solo.
  const startNext = () => {
    saveWoodpeckerSets(loadWoodpeckerSets().map(s => (s.id === set.id ? startNextCycle(s, Date.now()) : s)));
    onNavigate('woodpecker-sesion');
  };

  return (
    <Card className="space-y-4 shadow-card">
      <CardHeader
        title="Woodpecker"
        subtitle={set.name}
        actions={
          <span className="font-mono text-xs tabular-nums text-brass" data-testid="woodpecker-cycle">
            Ciclo {finishedLast ? finishedLast.number : cycleNumber}
          </span>
        }
      />

      {finishedLast ? (
        <div className="space-y-1" data-testid="woodpecker-finished">
          <p className="text-sm text-fg">
            Ciclo {finishedLast.number} terminado: {finishedLast.resolved} / {finishedLast.total} resueltos
            {finishedLast.accuracyPct !== null && ` · ${finishedLast.accuracyPct} % de acierto`} ·{' '}
            {formatCycleDuration(finishedLast.totalSeconds)}
          </p>
          <p className="text-xs text-fg-subtle">
            {formatCycleComparison(compareCycles(finishedLast, summaries[summaries.length - 2]))}
          </p>
        </div>
      ) : (
        <p className="font-mono text-sm tabular-nums text-fg" data-testid="woodpecker-progress">
          {active?.results.length ?? 0} / {set.items.length} posiciones
        </p>
      )}

      {blockDoneToday && !finishedLast && (
        <p className="text-sm text-fg-muted" role="status">
          Hoy ya hiciste el bloque de hoy. Podés seguir igual, pero cuidá la carga.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {finishedLast ? (
          <Button variant="primary" onClick={startNext}>
            Arrancar ciclo {nextNumber}
          </Button>
        ) : (
          <Button variant="primary" onClick={() => onNavigate('woodpecker-sesion')}>
            {resumable ? 'Retomar Woodpecker' : `Seguir ciclo ${cycleNumber}`}
          </Button>
        )}
        <Button variant="secondary" onClick={() => onNavigate('woodpecker')}>
          Ver ciclos
        </Button>
        <Button variant="ghost" onClick={() => onNavigate('woodpecker-set')}>
          Armar set nuevo
        </Button>
      </div>
    </Card>
  );
};

export default WoodpeckerCard;
