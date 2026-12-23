import { Button, Card, CardHeader, ClockBar, StatCard } from '../../ui';
import { formatDuration } from '../ThinkTimer';
import BlockExportControls from './BlockExportControls';
import type { BlockSummary as BlockSummaryData, DailyBlockItem } from '../../../utils/dailyBlock';
import type { BlunderDrill } from '../../../types/blunders';
import type { ErrorType } from '../../../utils/errorType';

/** Lo que dejó el bloque: cuántos, cuántos a la primera, dónde falló y cuánto tardó. */

const NO_DATA = 'sin dato';

interface BlockSummaryProps {
  summary: BlockSummaryData;
  onRestart: () => void;
  /** Los ejercicios del bloque terminado; con ellos se ofrece exportarlo. */
  items?: DailyBlockItem[];
  dayKey?: string;
  errorTypeOf?: (drill: BlunderDrill) => ErrorType;
}

const BlockSummary = ({ summary, onRestart, items, dayKey, errorTypeOf }: BlockSummaryProps) => {
  const { total, solved, firstTryCorrect, avgSeconds, totalSeconds, topMissedTypes } = summary;
  const pct = solved > 0 ? Math.round((firstTryCorrect / solved) * 100) : null;

  return (
    <Card className="space-y-6">
      <CardHeader title="Bloque terminado" />
      <ClockBar>
        <StatCard title="Resueltos" value={`${solved} / ${total}`} subtitle={`n = ${total}`} />
        <StatCard
          title="A la primera"
          value={pct === null ? NO_DATA : `${pct}%`}
          subtitle={pct === null ? undefined : `${firstTryCorrect} de ${solved}`}
        />
        <StatCard
          title="Promedio"
          value={avgSeconds === null ? NO_DATA : formatDuration(avgSeconds)}
          subtitle="por ejercicio"
        />
        <StatCard title="Tiempo total" value={formatDuration(totalSeconds)} subtitle="del bloque" />
      </ClockBar>

      <div>
        <p className="text-label mb-2">Tipos de error más fallados</p>
        {topMissedTypes.length === 0 ? (
          <p className="text-sm text-fg-muted">Sin fallos en este bloque</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {topMissedTypes.map(t => (
              <li key={t.key} className="flex items-center justify-between py-2 text-sm">
                <span className="text-fg">{t.label}</span>
                <span className="font-mono tabular-nums text-fg-muted">n = {t.count}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {items && items.length > 0 && dayKey && (
        <div>
          <p className="text-label mb-2">Exportar el bloque</p>
          <BlockExportControls items={items} dayKey={dayKey} errorTypeOf={errorTypeOf} />
        </div>
      )}

      <Button variant="primary" className="h-11 w-full" onClick={onRestart}>
        Volver al inicio del bloque
      </Button>
    </Card>
  );
};

export default BlockSummary;
