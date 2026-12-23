import { useState } from 'react';
import { Button } from '../../ui';
import { downloadFile } from '../../../utils/exportUtils';
import { blockToFenList, blockToPgn, exportBlockFilename } from '../../../utils/blockExport';
import type { DailyBlockItem } from '../../../utils/dailyBlock';
import type { BlunderDrill } from '../../../types/blunders';
import type { ErrorType } from '../../../utils/errorType';

interface BlockExportControlsProps {
  items: DailyBlockItem[];
  dayKey: string;
  errorTypeOf?: (drill: BlunderDrill) => ErrorType;
}

const PGN_MIME = 'application/x-chess-pgn';

/** Exporta el bloque para un tablero físico: PGN (con o sin soluciones) o solo los FEN. */
const BlockExportControls = ({ items, dayKey, errorTypeOf }: BlockExportControlsProps) => {
  const [withSolutions, setWithSolutions] = useState(false);
  const [copied, setCopied] = useState(false);
  if (items.length === 0) return null;

  const exportPgn = () => {
    downloadFile(blockToPgn(items, { dayKey, errorTypeOf }), exportBlockFilename(dayKey), PGN_MIME);
    if (withSolutions) {
      downloadFile(
        blockToPgn(items, { dayKey, errorTypeOf, withSolutions: true }),
        exportBlockFilename(dayKey, true),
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
          Exportar bloque (PGN)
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
        <p className="text-xs text-fg-subtle">
          Se descargan dos archivos: el bloque sin soluciones y otro aparte con ellas.
        </p>
      )}
    </div>
  );
};

export default BlockExportControls;
