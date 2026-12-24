import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, CardHeader } from '../../ui';
import WoodpeckerSetBuilder, { type FrozenSetDraft } from './WoodpeckerSetBuilder';
import WoodpeckerSession from './WoodpeckerSession';
import { WoodpeckerCyclesTable, WoodpeckerExportControls } from './WoodpeckerCyclesTable';
import { useBlunderDrills } from '../../../hooks/useBlunderDrills';
import { useEndgameDrills } from '../../../hooks/useEndgameDrills';
import { useConcepts } from '../../../hooks/useConcepts';
import useLocalStorage from '../../../hooks/useLocalStorage';
import { useGames } from '../../../context/GamesContext';
import { archivedBlitzIds } from '../../../utils/blitzArchive';
import { BLOCK_SIZE_KEY } from '../../../utils/dailyBlock';
import type { DailyBlockItem } from '../../../utils/dailyBlock';
import { ERROR_TYPE_LABELS, errorTypeOf, type ErrorType } from '../../../utils/errorType';
import {
  activeCycleOf,
  clearWoodpeckerSession,
  loadActiveSetId,
  loadWoodpeckerSets,
  recordWoodpeckerResult,
  resolveActiveSet,
  saveActiveSetId,
  saveWoodpeckerSets,
  startNextCycle,
  todayWoodpeckerDayKey,
  woodpeckerSessionSize,
  type WoodpeckerResult,
  type WoodpeckerSet,
} from '../../../utils/woodpecker';

interface WoodpeckerViewProps {
  /** `woodpecker` (ciclos), `woodpecker-set` (constructor) o `woodpecker-sesion`. */
  activeTab: string;
  onNavigate: (tab: string) => void;
}

const newSetId = (now: number): string => `wp-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * «Woodpecker y Tu set», bajo «Más / Archivo». El set, los ciclos y la sesión
 * viven solo en localStorage; esta vista lee los drills pero nunca llama a
 * `solve` ni `review`, así que el SRS diario no se entera.
 */
const WoodpeckerView = ({ activeTab, onNavigate }: WoodpeckerViewProps) => {
  const blunderDrills = useBlunderDrills();
  const endgameDrills = useEndgameDrills();
  const { games } = useGames();
  const { concepts, loading: conceptsLoading, error: conceptsError } = useConcepts();
  const [storedBlockSize] = useLocalStorage<number>(BLOCK_SIZE_KEY, 18);

  const [dayKey] = useState(() => todayWoodpeckerDayKey());
  const [now] = useState(() => Date.now());
  const [sets, setSetsState] = useState<WoodpeckerSet[]>(() => loadWoodpeckerSets());
  const [activeId, setActiveId] = useState<string | null>(() => loadActiveSetId());
  const setsRef = useRef(sets);

  // Una sola vía de escritura: el estado y localStorage siempre quedan iguales.
  const commit = useCallback((next: WoodpeckerSet[]) => {
    setsRef.current = next;
    setSetsState(next);
    saveWoodpeckerSets(next);
  }, []);

  const activeSet = resolveActiveSet(sets, activeId);

  const ready = !blunderDrills.loading && !endgameDrills.loading && !conceptsLoading;
  // Un fallo de cualquiera de las tres cargas deja el set a medias (p. ej. sin saber qué blitz proteger).
  const loadError = conceptsError ?? blunderDrills.error ?? endgameDrills.error ?? null;
  const route =activeTab === 'woodpecker-set' ? 'set' : activeTab === 'woodpecker-sesion' ? 'sesion' : 'ciclos';

  const errorTypes = useMemo(() => {
    const map = new Map<string, ErrorType>();
    for (const d of blunderDrills.drills) map.set(d.id, errorTypeOf(d));
    return map;
  }, [blunderDrills.drills]);
  const typeOfDrill = useCallback((d: { id: string }): ErrorType => errorTypes.get(d.id) ?? 'unclassified', [errorTypes]);

  // Sin conceptos cargados no se sabe qué posiciones protegen: no se archiva nada.
  const conceptsUnknown = conceptsLoading || !!conceptsError;
  const archivedIds = useMemo(
    () => (conceptsUnknown ? new Set<string>() : archivedBlitzIds(blunderDrills.drills, games, concepts)),
    [blunderDrills.drills, games, concepts, conceptsUnknown]
  );

  // El ciclo 1 se abre al entrar a la primera sesión, no al congelar: sus fechas
  // son las del entrenamiento y no las del día en que se armó el set.
  useEffect(() => {
    if (route !== 'sesion' || !activeSet || activeSet.cycles.length > 0) return;
    commit(setsRef.current.map(s => (s.id === activeSet.id ? startNextCycle(s, Date.now()) : s)));
  }, [route, activeSet, commit]);

  const freeze = (draft: FrozenSetDraft) => {
    const at = Date.now();
    const id = newSetId(at);
    // Un solo set activo: el anterior pasa al historial local, sin borrarse.
    const archived = setsRef.current.map(s => (s.id === activeSet?.id && s.archivedAt === undefined ? { ...s, archivedAt: at } : s));
    commit([...archived, { id, name: draft.name, createdAt: at, filters: draft.filters, items: draft.items, cycles: [] }]);
    saveActiveSetId(id);
    setActiveId(id);
    clearWoodpeckerSession();
    onNavigate('woodpecker');
  };

  const record = (result: WoodpeckerResult) => {
    if (!activeSet) return;
    commit(setsRef.current.map(s => (s.id === activeSet.id ? recordWoodpeckerResult(s, result, Date.now()) : s)));
  };

  const startNext = () => {
    if (!activeSet) return;
    clearWoodpeckerSession();
    commit(setsRef.current.map(s => (s.id === activeSet.id ? startNextCycle(s, Date.now()) : s)));
    // La `key` de la sesión incluye la cantidad de ciclos: el nuevo remonta y arma su lista.
    onNavigate('woodpecker-sesion');
  };

  if (route === 'set') {
    return (
      <div className="space-y-6">
        <WoodpeckerSetBuilder
          blunders={blunderDrills.drills}
          endgames={endgameDrills.drills}
          concepts={concepts}
          archivedIds={archivedIds}
          errorTypeOf={d => typeOfDrill(d)}
          dayKey={dayKey}
          now={now}
          loading={!ready}
          loadError={loadError}
          onFreeze={freeze}
          onCancel={() => onNavigate(activeSet ? 'woodpecker' : 'hoy')}
        />
      </div>
    );
  }

  if (route === 'sesion') {
    if (!activeSet) {
      return (
        <Card className="space-y-4 shadow-card">
          <CardHeader title="Woodpecker" subtitle="Todavía no hay un set activo." />
          <Button variant="primary" onClick={() => onNavigate('woodpecker-set')}>
            Armar mi set
          </Button>
        </Card>
      );
    }
    if (!ready || (activeSet.cycles.length === 0 && !activeCycleOf(activeSet))) {
      return <p className="text-sm text-fg-muted">Cargando…</p>;
    }
    return (
      <WoodpeckerSession
        // Un ciclo nuevo remonta la sesión.
        key={`${activeSet.id}:${activeSet.cycles.length}`}
        set={activeSet}
        blunders={blunderDrills.drills}
        endgames={endgameDrills.drills}
        games={games}
        errorTypeLabel={id => ERROR_TYPE_LABELS[errorTypes.get(id) ?? 'unclassified']}
        sessionSize={woodpeckerSessionSize(storedBlockSize)}
        dayKey={dayKey}
        onRecord={record}
        onStartNextCycle={startNext}
        onExit={() => onNavigate('hoy')}
        onSeeCycles={() => onNavigate('woodpecker')}
      />
    );
  }

  /* ───── Ciclos ───── */
  if (!activeSet) {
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

  const byRef = new Map<string, DailyBlockItem>();
  for (const d of blunderDrills.drills) byRef.set(`blunder:${d.id}`, { kind: 'blunder', id: d.id, drill: d });
  for (const d of endgameDrills.drills) byRef.set(`endgame:${d.id}`, { kind: 'endgame', id: d.id, drill: d });
  const exportItems = activeSet.items.flatMap(r => byRef.get(`${r.kind}:${r.id}`) ?? []);
  const active = activeCycleOf(activeSet);
  const lastNumber = activeSet.cycles[activeSet.cycles.length - 1]?.number ?? 0;
  const history = sets.filter(s => s.id !== activeSet.id && s.archivedAt !== undefined);

  return (
    <div className="space-y-6">
      <Card className="space-y-5 shadow-card">
        <CardHeader
          title="Ciclos de Woodpecker"
          subtitle={`${activeSet.name} · ${activeSet.items.length} posiciones`}
          actions={
            <div className="flex flex-wrap gap-2">
              {active || lastNumber === 0 ? (
                <Button variant="primary" size="sm" onClick={() => onNavigate('woodpecker-sesion')}>
                  Seguir ciclo {active?.number ?? 1}
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={startNext}>
                  Arrancar ciclo {lastNumber + 1}
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => onNavigate('woodpecker-set')}>
                Armar set nuevo
              </Button>
            </div>
          }
        />
        <WoodpeckerCyclesTable set={activeSet} />
        <div className="border-t border-hairline pt-4">
          <p className="text-label mb-2">Exportar el set completo</p>
          <WoodpeckerExportControls
            set={activeSet}
            items={exportItems}
            dayKey={dayKey}
            errorTypeOf={d => typeOfDrill(d)}
          />
        </div>
      </Card>

      {history.length > 0 && (
        <Card className="space-y-2 shadow-card">
          <CardHeader title="Sets anteriores" subtitle="Quedan guardados en este navegador" />
          <ul className="divide-y divide-hairline text-sm">
            {history.map(s => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-fg">{s.name}</span>
                <span className="font-mono text-xs tabular-nums text-fg-subtle">
                  {s.items.length} posiciones · {s.cycles.length} {s.cycles.length === 1 ? 'ciclo' : 'ciclos'}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
};

export default WoodpeckerView;
