import { Area, AreaChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { markerText, type CriticalMomentMarker } from '../../utils/criticalMoments';
import { qualitativeEval } from '../../utils/evalFormat';

interface EvalGraphProps {
  /** White-normalized centipawns per position (index 0 = start). */
  evals: number[];
  ply: number;
  onSelect: (ply: number) => void;
  /** Momentos críticos a dibujar sobre la curva. Sin ellos la gráfica es la de siempre. */
  markers?: CriticalMomentMarker[];
  onSelectMarker?: (marker: CriticalMomentMarker) => void;
  /** Tooltip en palabras en vez de «+1.2». Por defecto sí: no se muestran números de Stockfish. */
  qualitative?: boolean;
  /** Lado de Lucas, para leer «ventaja» / «desventaja» desde su lado. */
  side?: 'W' | 'B';
  showOpponentBlunders?: boolean;
  /** Si se pasa, aparece el interruptor «Mostrar blunders del rival». */
  onToggleOpponentBlunders?: (next: boolean) => void;
  /** Versión baja para el repaso guiado. */
  compact?: boolean;
}

const CLAMP = 600; // ±6 pawns for display

const TOOLTIP_STYLE = {
  background: 'rgb(var(--surface))',
  border: '1px solid rgb(var(--border))',
  borderRadius: 4,
  fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
  fontSize: 12,
  color: 'rgb(var(--fg))',
};

interface Datum {
  ply: number;
  eval: number;
  cp: number;
}

/** Jugada tal como se lee en la planilla; la posición 0 es la inicial. */
const plyLabel = (p: number): string => (p === 0 ? 'Posición inicial' : `Jugada ${Math.ceil(p / 2)}`);

/** El `ply` al que apunta un clic sobre la curva, o `undefined` si el clic no cayó sobre ningún punto. */
export const plyFromChartClick = (e: unknown): number | undefined => {
  const label = (e as { activeLabel?: number | string } | null)?.activeLabel;
  return label === undefined || label === null ? undefined : Number(label);
};

const markerAriaLabel = (m: CriticalMomentMarker): string => {
  const kind =
    m.kind === 'worst' ? `peor error ${m.worstRank}` : m.kind === 'opponent_blunder' ? 'error del rival' : 'error propio';
  return `${m.moveLabel}, ${m.qualitativeLabel}, ${kind}`;
};

interface DotProps {
  marker: CriticalMomentMarker;
  cx?: number;
  cy?: number;
  onPick: (m: CriticalMomentMarker) => void;
}

/** Punto sobre la curva. Círculo transparente más grande detrás = área de toque generosa. */
const MarkerDot = ({ marker, cx, cy, onPick }: DotProps) => {
  if (cx === undefined || cy === undefined) return null;
  const { kind } = marker;
  const r = kind === 'worst' ? 9 : 5;
  const color =
    kind === 'worst' || marker.quality === 'blunder' ? 'rgb(var(--eval-blunder))' : 'rgb(var(--eval-mistake))';
  return (
    <g
      role="button"
      aria-label={markerAriaLabel(marker)}
      data-marker-kind={kind}
      data-testid={`eval-marker-${marker.ply}`}
      className="cursor-pointer"
      onClick={(e) => {
        // El clic sobre un punto no debe además contar como clic sobre la curva.
        e.stopPropagation();
        onPick(marker);
      }}
    >
      <circle cx={cx} cy={cy} r={16} fill="transparent" />
      {kind === 'opponent_blunder' ? (
        <circle cx={cx} cy={cy} r={r} fill="rgb(var(--surface))" stroke="rgb(var(--fg-muted))" strokeWidth={1.5} />
      ) : (
        <circle cx={cx} cy={cy} r={r} fill={color} stroke="rgb(var(--surface))" strokeWidth={1.5} />
      )}
      {kind === 'worst' && (
        <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={700} fill="rgb(var(--surface))">
          {marker.worstRank}
        </text>
      )}
    </g>
  );
};

/** Whole-game evaluation curve; click to jump to a move, with optional clickable critical moments. */
const EvalGraph = ({
  evals,
  ply,
  onSelect,
  markers,
  onSelectMarker,
  qualitative = true,
  side,
  showOpponentBlunders = false,
  onToggleOpponentBlunders,
  compact = false,
}: EvalGraphProps) => {
  const data: Datum[] = evals.map((cp, i) => ({ ply: i, eval: Math.max(-CLAMP, Math.min(CLAMP, cp)) / 100, cp }));
  const shown = (markers ?? []).filter((m) => m.kind !== 'opponent_blunder' || showOpponentBlunders);
  const pick = (m: CriticalMomentMarker) => {
    onSelectMarker?.(m);
    onSelect(m.ply);
  };
  const current = shown.find((m) => m.ply === ply);

  return (
    <section
      className={`rounded border border-hairline bg-surface px-4 ${compact ? 'pb-2 pt-2' : 'pb-3 pt-3'}`}
      aria-label="Curva de evaluación"
    >
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <span className="text-label">Evaluación</span>
        {!compact && <span className="text-xs text-fg-subtle">desde Blancas · tocá para ir a la jugada</span>}
      </div>
      <ResponsiveContainer width="100%" height={compact ? 84 : 120}>
        <AreaChart
          data={data}
          margin={{ top: 10, right: 10, bottom: 4, left: 10 }}
          onClick={(e) => {
            const p = plyFromChartClick(e);
            if (p !== undefined) onSelect(p);
          }}
        >
          <XAxis dataKey="ply" hide />
          <YAxis domain={[-6, 6]} hide />
          <ReferenceLine y={0} stroke="rgb(var(--border-strong))" />
          <ReferenceLine x={ply} stroke="rgb(var(--fg))" strokeWidth={1.5} />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            cursor={{ stroke: 'rgb(var(--border))' }}
            {...(qualitative
              ? {
                  content: ({ active, label }: { active?: boolean; label?: number | string }) => {
                    if (!active || label === undefined) return null;
                    const p = Number(label);
                    const marker = shown.find((m) => m.ply === p);
                    const cp = data[p]?.cp ?? 0;
                    return (
                      <div style={TOOLTIP_STYLE} className="px-2 py-1">
                        <div>{plyLabel(p)}</div>
                        <div>{qualitativeEval(cp, side)}</div>
                        {marker && <div>{marker.moveLabel + ' · ' + marker.qualitativeLabel}</div>}
                      </div>
                    );
                  },
                }
              : {
                  formatter: (v: unknown) => {
                    const n = Number(v);
                    return [`${n > 0 ? '+' : ''}${n.toFixed(1)}`, 'Evaluación'];
                  },
                  labelFormatter: (l: unknown) => plyLabel(Number(l)),
                })}
          />
          <Area
            type="monotone"
            dataKey="eval"
            stroke="rgb(var(--accent))"
            strokeWidth={1.5}
            fill="rgb(var(--accent))"
            fillOpacity={0.12}
          />
          {shown.map((m) => (
            <ReferenceDot
              key={m.ply}
              x={m.ply}
              y={data[m.ply]?.eval ?? 0}
              ifOverflow="visible"
              shape={(p: { cx?: number; cy?: number }) => <MarkerDot marker={m} cx={p.cx} cy={p.cy} onPick={pick} />}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>

      {shown.length > 0 && (
        <>
          {/* group y no list: el resumen del repaso cuenta sus propios <li>. */}
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Momentos críticos">
            {shown.map((m) => (
              <button
                key={m.ply}
                type="button"
                onClick={() => pick(m)}
                aria-label={markerAriaLabel(m)}
                aria-pressed={m.ply === ply}
                className="rounded border border-hairline bg-surface-2 px-2 py-1 font-mono text-xs text-fg hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent aria-pressed:border-accent"
              >
                {markerText(m)}
              </button>
            ))}
          </div>
          <p className="mt-1 min-h-4 text-xs text-fg-muted" aria-live="polite" data-testid="eval-marker-caption">
            {current ? `${current.moveLabel} · ${current.qualitativeLabel} · ${qualitativeEval(evals[current.ply] ?? 0, side)}` : ''}
          </p>
        </>
      )}

      {onToggleOpponentBlunders && markers !== undefined && (
        <label className="mt-1 flex items-center gap-2 text-xs text-fg-subtle">
          <input
            type="checkbox"
            checked={showOpponentBlunders}
            onChange={(e) => onToggleOpponentBlunders(e.target.checked)}
          />
          Mostrar blunders del rival
        </label>
      )}
    </section>
  );
};

export default EvalGraph;
