import { useMemo, useState, type ReactNode } from 'react';
import { Badge, Button, Card, CardHeader } from '../../ui';
import { ERROR_TYPE_LABELS, type ErrorType } from '../../../utils/errorType';
import { gameRhythm } from '../../../utils/gameRhythm';
import { gamePhaseFromPlyFen, type GamePhase } from '../../../utils/queueSelection';
import {
  DEFAULT_WOODPECKER_FILTERS,
  WOODPECKER_ERROR_TYPES,
  WOODPECKER_ORIGINS,
  WOODPECKER_ORIGIN_LABELS,
  WOODPECKER_PHASES,
  WOODPECKER_PHASE_LABELS,
  WOODPECKER_SIZES,
  buildWoodpeckerSet,
  defaultSetName,
  refKey,
  type WoodpeckerContent,
  type WoodpeckerFilters,
  type WoodpeckerItemRef,
  type WoodpeckerOrigin,
} from '../../../utils/woodpecker';
import type { BlunderDrill } from '../../../types/blunders';
import type { EndgameDrill } from '../../../types/endgames';
import type { Concept } from '../../../types/training';

export interface FrozenSetDraft {
  name: string;
  filters: WoodpeckerFilters;
  items: WoodpeckerItemRef[];
}

interface WoodpeckerSetBuilderProps {
  blunders: BlunderDrill[];
  endgames: EndgameDrill[];
  concepts: Pick<Concept, 'exampleFens'>[];
  archivedIds: ReadonlySet<string>;
  errorTypeOf: (drill: BlunderDrill) => ErrorType;
  dayKey: string;
  /** Epoch de «ahora»; fija el desempate de la selección y el nombre por defecto. */
  now: number;
  loading?: boolean;
  /** Si falló la carga de drills o conceptos no se congela: sin conceptos se archivarían blitz de más. */
  loadError?: string | null;
  onFreeze: (draft: FrozenSetDraft) => void;
  onCancel?: () => void;
}

const CONTENT_OPTIONS: { value: WoodpeckerContent; label: string }[] = [
  { value: 'tactics', label: 'Táctica' },
  { value: 'endgames', label: 'Finales' },
  { value: 'mixed', label: 'Mixto' },
];

const Chip = ({
  pressed,
  onClick,
  disabled,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) => (
  <button
    type="button"
    aria-pressed={pressed}
    disabled={disabled}
    onClick={onClick}
    className={`inline-flex h-8 items-center rounded-full border px-3 text-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-45 ${
      pressed
        ? 'border-accent bg-accent-tint font-medium text-accent'
        : 'border-hairline bg-surface text-fg-muted hover:border-fg-subtle'
    }`}
  >
    {children}
  </button>
);

const FilterGroup = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <div role="group" aria-label={label}>
    <p className="text-label mb-2">
      {label}
      {hint && <span className="ml-2 font-normal normal-case tracking-normal text-fg-subtle">{hint}</span>}
    </p>
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>
);

const toggle = <T,>(list: T[], value: T): T[] => (list.includes(value) ? list.filter(v => v !== value) : [...list, value]);

/**
 * «Tu set»: elige los filtros, ve cuántas posiciones cumplen, revisa la lista y
 * la congela. El set se arma solo con tus drills; nunca se rellena con material
 * que no cumpla los filtros. No hay filtro por largo de solución (v1).
 */
const WoodpeckerSetBuilder = ({
  blunders,
  endgames,
  concepts,
  archivedIds,
  errorTypeOf,
  dayKey,
  now,
  loading = false,
  loadError = null,
  onFreeze,
  onCancel,
}: WoodpeckerSetBuilderProps) => {
  const [filters, setFilters] = useState<WoodpeckerFilters>({
    ...DEFAULT_WOODPECKER_FILTERS,
    origins: [...DEFAULT_WOODPECKER_FILTERS.origins],
  });
  const [name, setName] = useState(() => defaultSetName(now));
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());

  const patch = (next: Partial<WoodpeckerFilters>) => {
    setFilters(f => ({ ...f, ...next }));
    // Cambiar un filtro rearma la lista: las posiciones sacadas a mano vuelven a entrar.
    setRemoved(new Set());
  };

  const built = useMemo(
    () => buildWoodpeckerSet({ blunders, endgames, concepts, archivedIds, errorTypeOf, filters, dayKey, now }),
    [blunders, endgames, concepts, archivedIds, errorTypeOf, filters, dayKey, now]
  );

  const drillByRef = useMemo(() => {
    const map = new Map<string, BlunderDrill | EndgameDrill>();
    for (const d of blunders) map.set(`blunder:${d.id}`, d);
    for (const d of endgames) map.set(`endgame:${d.id}`, d);
    return map;
  }, [blunders, endgames]);

  const preview = built.items.filter(i => !removed.has(refKey(i)));

  const describe = (ref: WoodpeckerItemRef) => {
    const drill = drillByRef.get(refKey(ref));
    if (!drill) return { phase: '—', origin: '—', label: null as string | null };
    const rhythm = gameRhythm(drill.game.source, drill.game.speed);
    const origin = rhythm === 'otb' ? 'OTB' : rhythm === 'slow' ? 'Rápidas / clásicas' : rhythm === 'blitz' ? 'Blitz' : 'Otro';
    if (ref.kind === 'endgame') return { phase: WOODPECKER_PHASE_LABELS.endgame, origin, label: 'Final' };
    const b = drill as BlunderDrill;
    const phase: GamePhase = gamePhaseFromPlyFen(b.ply, b.fenBefore);
    return { phase: WOODPECKER_PHASE_LABELS[phase], origin, label: ERROR_TYPE_LABELS[errorTypeOf(b)] };
  };

  const toggleOrigin = (o: WoodpeckerOrigin) => {
    const next = toggle(filters.origins, o);
    // Sin ningún origen no entra nada: se deja siempre al menos uno prendido.
    if (next.length > 0) patch({ origins: next });
  };

  return (
    <Card className="space-y-6 shadow-card">
      <CardHeader
        title="Tu set"
        subtitle="Armá un set fijo con tus propios errores. Después de congelarlo no cambia aunque aparezcan drills nuevos."
      />

      <FilterGroup label="Tamaño">
        {WOODPECKER_SIZES.map(n => (
          <Chip key={n} pressed={filters.size === n} onClick={() => patch({ size: n })}>
            {n}
          </Chip>
        ))}
      </FilterGroup>

      <FilterGroup label="Contenido">
        {CONTENT_OPTIONS.map(o => (
          <Chip key={o.value} pressed={filters.content === o.value} onClick={() => patch({ content: o.value })}>
            {o.label}
          </Chip>
        ))}
      </FilterGroup>

      <FilterGroup label="Origen">
        {WOODPECKER_ORIGINS.map(o => (
          <Chip key={o} pressed={filters.origins.includes(o)} onClick={() => toggleOrigin(o)}>
            {WOODPECKER_ORIGIN_LABELS[o]}
          </Chip>
        ))}
      </FilterGroup>

      <FilterGroup label="Fase" hint="Sin elegir ninguna, todas">
        {WOODPECKER_PHASES.map(p => (
          <Chip key={p} pressed={filters.phases.includes(p)} onClick={() => patch({ phases: toggle(filters.phases, p) })}>
            {WOODPECKER_PHASE_LABELS[p]}
          </Chip>
        ))}
      </FilterGroup>

      <FilterGroup label="Tipo de error" hint="Solo táctica; sin elegir ninguno, todos">
        {WOODPECKER_ERROR_TYPES.map(t => (
          <Chip
            key={t}
            pressed={filters.errorTypes.includes(t)}
            disabled={filters.content === 'endgames'}
            onClick={() => patch({ errorTypes: toggle(filters.errorTypes, t) })}
          >
            {ERROR_TYPE_LABELS[t]}
          </Chip>
        ))}
      </FilterGroup>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Opciones">
        <Chip pressed={filters.repeatedFirst} onClick={() => patch({ repeatedFirst: !filters.repeatedFirst })}>
          Repetidas primero
        </Chip>
        <Chip
          pressed={filters.includeArchivedBlitz}
          onClick={() => patch({ includeArchivedBlitz: !filters.includeArchivedBlitz })}
        >
          Incluir archivados de blitz
        </Chip>
      </div>

      <div className="rounded border border-hairline bg-surface-2 p-4" role="status">
        <p className="font-serif text-lg font-semibold text-fg" data-testid="woodpecker-count">
          {loading
            ? 'Cargando posiciones…'
            : built.available === 1
              ? 'Hay 1 posición que cumple'
              : `Hay ${built.available} posiciones que cumplen`}
        </p>
        {!loading && built.shortfall && (
          <p className="mt-1 text-sm text-fg-muted" data-testid="woodpecker-shortfall">
            Tu set queda con {built.shortfall.actual} de {built.shortfall.target} posiciones
          </p>
        )}
      </div>

      {loadError && (
        <p role="alert" className="rounded border border-alert bg-surface-2 p-3 text-sm text-fg" data-testid="woodpecker-load-error">
          No se pudieron cargar tus datos ({loadError}). Hasta que carguen bien no se puede congelar el set: podría
          armarse con posiciones equivocadas.
        </p>
      )}

      {!loading && preview.length > 0 && (
        <div>
          <p className="text-label mb-2">Vista previa · {preview.length} posiciones</p>
          <ol
            className="max-h-72 divide-y divide-hairline overflow-y-auto rounded border border-hairline"
            data-testid="woodpecker-preview"
          >
            {preview.map((ref, i) => {
              const d = describe(ref);
              return (
                <li key={refKey(ref)} className="flex items-center gap-3 px-3 py-1.5 text-sm">
                  <span className="w-7 shrink-0 text-right font-mono text-xs tabular-nums text-fg-subtle">{i + 1}</span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                    <Badge tone={ref.kind === 'endgame' ? 'accent' : 'alert'}>{ref.kind === 'endgame' ? 'Final' : 'Táctica'}</Badge>
                    <span className="text-fg-muted">{d.phase}</span>
                    <span className="text-fg-subtle">{d.origin}</span>
                    {ref.kind === 'blunder' && d.label && <span className="text-fg-subtle">{d.label}</span>}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Quitar posición ${i + 1}`}
                    onClick={() => setRemoved(prev => new Set(prev).add(refKey(ref)))}
                  >
                    Quitar
                  </Button>
                </li>
              );
            })}
          </ol>
          {removed.size > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-fg-muted">
              <span>Sacaste {removed.size}.</span>
              <Button variant="ghost" size="sm" onClick={() => setRemoved(new Set())}>
                Volver a armar
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="space-y-3 border-t border-hairline pt-4">
        <label className="block text-sm text-fg">
          <span className="text-label mb-1 block">Nombre del set</span>
          <input
            type="text"
            value={name}
            maxLength={60}
            onChange={e => setName(e.target.value)}
            className="h-9 w-full max-w-sm rounded border border-hairline bg-surface px-3 text-sm text-fg"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            className="h-12 px-8 text-base"
            disabled={loading || !!loadError || preview.length === 0}
            onClick={() => onFreeze({ name: name.trim() || defaultSetName(now), filters, items: preview })}
          >
            Congelar set
          </Button>
          {onCancel && (
            <Button variant="secondary" onClick={onCancel}>
              Cancelar
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
};

export default WoodpeckerSetBuilder;
