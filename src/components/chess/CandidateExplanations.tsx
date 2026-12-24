import { Button } from '../ui';
import { useCandidateExplanations } from '../../hooks/useCandidateExplanations';
import type { EngineLine } from '../../hooks/useLocalEngine';

interface CandidateExplanationsProps {
  /** Posición a explicar (la de antes del error). */
  fen: string;
  /** «Candidatas en la jugada 12»: dice de qué posición hablan las líneas. */
  title: string;
  /** Líneas MultiPV de un motor en vivo sobre ESTA misma posición, si las hay. */
  liveLines?: EngineLine[];
}

/**
 * Botón discreto «Explicar candidatas»: nada corre hasta tocarlo, porque cada
 * pedido gasta cupo del chat diario. Muestra la jugada, su etiqueta en palabras
 * y una línea; nunca la cifra de Stockfish.
 */
const CandidateExplanations = ({ fen, title, liveLines }: CandidateExplanationsProps) => {
  const { status, items, error, explain } = useCandidateExplanations(fen, liveLines);
  const busy = status === 'engine' || status === 'explaining';

  return (
    <section
      aria-label={title}
      className="rounded-sm border border-hairline border-t-[3px] border-t-hairline-strong bg-surface p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-label !text-fg-muted">{title}</h3>
        {status !== 'ready' && (
          <Button variant="secondary" size="sm" onClick={explain} disabled={busy}>
            {status === 'error' ? 'Reintentar' : 'Explicar candidatas'}
          </Button>
        )}
      </div>

      {status === 'engine' && <p role="status" className="text-xs text-fg-muted">Buscando las candidatas con Stockfish…</p>}
      {status === 'explaining' && <p role="status" className="text-xs text-fg-muted">Escribiendo las explicaciones…</p>}
      {status === 'error' && error && (
        <p role="alert" className="text-xs text-loss">
          {error}
        </p>
      )}

      {status === 'ready' && (
        <ul className="divide-y divide-hairline">
          {items.map(item => (
            <li key={item.uci} className="py-2 first:pt-0 last:pb-0">
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-serif text-base font-bold text-fg">{item.san}</span>
                <span className="text-xs text-brass">{item.qualitative}</span>
              </p>
              <p className="mt-0.5 text-sm text-fg-muted">{item.explanation}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default CandidateExplanations;
