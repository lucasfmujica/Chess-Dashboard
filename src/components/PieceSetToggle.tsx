import { usePieceSet, type PieceSet } from '../hooks/usePieceSet';
import { PIECE_FILES } from './chess/boardTheme';

interface PieceSetToggleProps {
  /** Oculta el rótulo de texto (barra lateral colapsada). */
  compact?: boolean;
}

const OPTIONS: { id: PieceSet; label: string }[] = [
  { id: 'merida', label: 'Merida' },
  { id: 'cristal', label: 'Cristal' },
];

/** Selector del juego de piezas: Merida (default) o Cristal (translúcidas). */
const PieceSetToggle = ({ compact = false }: PieceSetToggleProps) => {
  const [set, setSet] = usePieceSet();
  return (
    <div role="group" aria-label="Piezas" className={`flex gap-1 ${compact ? 'flex-col' : ''}`}>
      {OPTIONS.map(o => {
        const active = set === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => setSet(o.id)}
            aria-pressed={active}
            aria-label={`Piezas ${o.label}`}
            title={`Piezas: ${o.label}`}
            className={`flex flex-1 items-center justify-center gap-2 rounded border px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              active
                ? 'border-accent/40 bg-accent-tint text-accent'
                : 'border-hairline text-fg-muted hover:border-hairline-strong hover:text-fg'
            }`}
          >
            {/* Sobre la casilla del tablero activo: así se ve el tinte del cristal. */}
            <span className="h-5 w-5 shrink-0 rounded-sm" style={{ backgroundColor: 'rgb(var(--board-dark))' }}>
              <img src={PIECE_FILES[o.id].wN} alt="" className="h-full w-full" />
            </span>
            {!compact && <span>{o.label}</span>}
          </button>
        );
      })}
    </div>
  );
};

export default PieceSetToggle;
