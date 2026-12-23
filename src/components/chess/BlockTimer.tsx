import { useEffect, useState } from 'react';
import { ClockIcon } from '@heroicons/react/24/outline';
import { formatDuration } from './ThinkTimer';

/**
 * El reloj de un ejercicio del bloque. Cuenta hacia arriba y marca el minuto y
 * los dos minutos con un cambio de tono y una etiqueta corta: es un
 * recordatorio de ritmo, no un límite. Sin sonido, no bloquea ni avanza solo.
 * (No usa las marcas de 5 y 10 minutos de `ThinkTimer`: son para cálculo largo.)
 */

export const BLOCK_MARK_1_SECONDS = 60;
export const BLOCK_MARK_2_SECONDS = 120;

interface BlockTimerProps {
  /** Epoch millis en que se mostró el ejercicio. */
  startedAt: number;
  /** Detiene el reloj: ya se vio el resultado. */
  frozen?: boolean;
  /** Segundos a mostrar cuando está detenido. */
  frozenSeconds?: number;
}

const BlockTimer = ({ startedAt, frozen = false, frozenSeconds }: BlockTimerProps) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (frozen) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [frozen]);

  const elapsed = frozen ? (frozenSeconds ?? 0) : Math.max(0, Math.floor((now - startedAt) / 1000));
  const mark = elapsed >= BLOCK_MARK_2_SECONDS ? '2 min' : elapsed >= BLOCK_MARK_1_SECONDS ? '1 min' : null;

  const tone = frozen
    ? 'border-hairline bg-surface-2 text-fg-muted'
    : elapsed >= BLOCK_MARK_2_SECONDS
      ? 'border-accent/40 bg-accent/10 text-accent'
      : elapsed >= BLOCK_MARK_1_SECONDS
        ? 'border-win/30 bg-win/10 text-win'
        : 'border-hairline bg-surface-2 text-fg-muted';

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 transition-colors ${tone}`}
      role="timer"
      aria-label="Tiempo en este ejercicio"
    >
      <ClockIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="nums text-sm font-semibold tabular-nums">{formatDuration(elapsed)}</span>
      {mark && <span className="text-xs opacity-80">{mark}</span>}
    </div>
  );
};

export default BlockTimer;
