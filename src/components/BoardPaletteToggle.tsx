import { useBoardPalette, type BoardPalette } from '../hooks/useBoardPalette';

interface BoardPaletteToggleProps {
  /** Oculta el rótulo de texto (barra lateral colapsada). */
  compact?: boolean;
}

// Colores literales (no var()): la muestra tiene que mostrar siempre su propia
// paleta, aunque la activa sea la otra y pise --board-light / --board-dark.
const OPTIONS: { id: BoardPalette; label: string; light: string; dark: string }[] = [
  { id: 'torneo', label: 'Torneo', light: '#EFEAD8', dark: '#7B9A74' },
  { id: 'pizarra', label: 'Pizarra', light: '#ECEEE9', dark: '#8B9AA8' },
  { id: 'azul', label: 'Azul', light: '#EAE9D2', dark: '#4B7399' },
];

/** Mini tablero 2x2 con las dos casillas de la paleta. */
const Swatch = ({ light, dark }: { light: string; dark: string }) => (
  <span
    aria-hidden="true"
    className="grid h-5 w-5 shrink-0 grid-cols-2 grid-rows-2 overflow-hidden rounded-sm border border-hairline-strong/50"
  >
    <span style={{ backgroundColor: light }} />
    <span style={{ backgroundColor: dark }} />
    <span style={{ backgroundColor: dark }} />
    <span style={{ backgroundColor: light }} />
  </span>
);

/** Selector de paleta del tablero: Torneo (default), Pizarra o Azul. */
const BoardPaletteToggle = ({ compact = false }: BoardPaletteToggleProps) => {
  const [palette, setPalette] = useBoardPalette();
  return (
    <div role="group" aria-label="Tablero" className={`flex gap-1 ${compact ? 'flex-col' : ''}`}>
      {OPTIONS.map(o => {
        const active = palette === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => setPalette(o.id)}
            aria-pressed={active}
            aria-label={`Tablero ${o.label}`}
            title={`Tablero: ${o.label}`}
            className={`flex flex-1 items-center justify-center gap-2 rounded border px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              active
                ? 'border-accent/40 bg-accent-tint text-accent'
                : 'border-hairline text-fg-muted hover:border-hairline-strong hover:text-fg'
            }`}
          >
            <Swatch light={o.light} dark={o.dark} />
            {!compact && <span>{o.label}</span>}
          </button>
        );
      })}
    </div>
  );
};

export default BoardPaletteToggle;
