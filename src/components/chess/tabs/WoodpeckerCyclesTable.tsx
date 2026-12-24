import { useState } from 'react';
import { Button, Table, TBody, TD, TH, THead, TR } from '../../ui';
import { downloadFile } from '../../../utils/exportUtils';
import { exportSetFilename, blockToFenList, setToPgn } from '../../../utils/blockExport';
import {
  compareCycles,
  computeCycleSummary,
  formatCycleComparison,
  formatCycleDuration,
  slugifySetName,
  type CycleSummary,
  type WoodpeckerSet,
} from '../../../utils/woodpecker';
import type { DailyBlockItem } from '../../../utils/dailyBlock';
import type { BlunderDrill } from '../../../types/blunders';
import type { ErrorType } from '../../../utils/errorType';

/** `DD/MM` de un epoch en hora local. */
const shortDate = (ts: number): string => {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const dateRange = (s: CycleSummary): string => {
  if (s.finishedAt === undefined) return `desde ${shortDate(s.startedAt)}`;
  const from = shortDate(s.startedAt);
  const to = shortDate(s.finishedAt);
  return from === to ? from : `${from} a ${to}`;
};

interface WoodpeckerCyclesTableProps {
  set: WoodpeckerSet;
}

/**
 * Tabla compacta de ciclos: texto y números, sin gráficos. Cada ciclo se compara
 * con el anterior (ciclo 1: «sin ciclo anterior»); el que sigue en curso no se
 * compara, porque su % y su tiempo todavía son parciales.
 */
export const WoodpeckerCyclesTable = ({ set }: WoodpeckerCyclesTableProps) => {
  const summaries = set.cycles.map(c => computeCycleSummary(set, c));
  if (summaries.length === 0) {
    return <p className="text-sm text-fg-muted">Todavía no hay ciclos. Arrancá el primero desde «Seguir ciclo 1».</p>;
  }
  return (
    <Table>
      <THead>
        <TR>
          <TH>Ciclo</TH>
          <TH>Fechas</TH>
          <TH align="right">Resueltos</TH>
          <TH align="right">% acierto</TH>
          <TH align="right">Tiempo total</TH>
          <TH>vs ciclo anterior</TH>
        </TR>
      </THead>
      <TBody>
        {summaries.map((s, i) => {
          const finished = s.finishedAt !== undefined;
          return (
            <TR key={s.number} data-testid={`cycle-row-${s.number}`}>
              <TD className="font-mono">{s.number}</TD>
              <TD muted>{dateRange(s)}</TD>
              <TD align="right" className="font-mono">
                {s.resolved} / {s.total}
              </TD>
              <TD align="right" className="font-mono">
                {s.accuracyPct === null ? '—' : `${s.accuracyPct} %`}
              </TD>
              <TD align="right" className="font-mono">
                {formatCycleDuration(s.totalSeconds)}
              </TD>
              <TD muted>
                {finished ? formatCycleComparison(compareCycles(s, summaries[i - 1])) : 'en curso'}
              </TD>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
};

interface WoodpeckerExportControlsProps {
  set: WoodpeckerSet;
  /** El set completo, en el orden congelado; las posiciones que ya no llegan de la API quedan afuera. */
  items: DailyBlockItem[];
  errorTypeOf?: (drill: BlunderDrill) => ErrorType;
  dayKey: string;
}

const PGN_MIME = 'application/x-chess-pgn';

/**
 * Exporta el set completo para un tablero físico. Igual que el bloque: sin
 * soluciones por defecto y, con «Incluir soluciones», un segundo archivo aparte.
 */
export const WoodpeckerExportControls = ({ set, items, errorTypeOf, dayKey }: WoodpeckerExportControlsProps) => {
  const [withSolutions, setWithSolutions] = useState(false);
  const [copied, setCopied] = useState(false);
  if (items.length === 0) return null;
  const slug = slugifySetName(set.name);

  const exportPgn = () => {
    downloadFile(setToPgn(items, { name: set.name, dayKey, errorTypeOf }), exportSetFilename(slug), PGN_MIME);
    if (withSolutions) {
      downloadFile(
        setToPgn(items, { name: set.name, dayKey, errorTypeOf, withSolutions: true }),
        exportSetFilename(slug, true),
        PGN_MIME
      );
    }
  };

  const copyFens = async () => {
    try {
      await navigator.clipboard.writeText(blockToFenList(items));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Sin permiso de portapapeles no hay nada que confirmar.
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" onClick={exportPgn}>
          Exportar set (PGN)
        </Button>
        <Button variant="secondary" size="sm" onClick={() => void copyFens()}>
          {copied ? 'FENs copiados' : 'Copiar FENs'}
        </Button>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-fg">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={withSolutions}
            onChange={e => setWithSolutions(e.target.checked)}
          />
          <span>Incluir soluciones</span>
        </label>
      </div>
      {withSolutions && (
        <p className="text-xs text-fg-subtle">Se descargan dos archivos: el set sin soluciones y otro aparte con ellas.</p>
      )}
      {items.length < set.items.length && (
        <p className="text-xs text-fg-subtle">
          {set.items.length - items.length} posición(es) ya no llegan desde la API y no entran en el archivo.
        </p>
      )}
    </div>
  );
};
