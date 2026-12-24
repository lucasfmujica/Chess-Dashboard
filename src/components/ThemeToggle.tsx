import { SunIcon, MoonIcon, ComputerDesktopIcon } from '@heroicons/react/24/outline';
import type { ComponentType } from 'react';
import { useTheme } from '../context/ThemeContext';
import type { ThemeMode } from '../context/ThemeContext';

interface ThemeToggleProps {
  /** Hide the text label (e.g. collapsed sidebar). */
  compact?: boolean;
}

const OPTIONS: { mode: ThemeMode; label: string; icon: ComponentType<{ className?: string }> }[] = [
  { mode: 'light', label: 'Día', icon: SunIcon },
  { mode: 'dark', label: 'Noche', icon: MoonIcon },
  { mode: 'system', label: 'Sistema', icon: ComputerDesktopIcon },
];

/**
 * Día / Noche / Sistema como tres botones con `aria-pressed`. Vive en el pie
 * de la barra lateral; con la barra colapsada se apilan solo los íconos.
 */
const ThemeToggle = ({ compact = false }: ThemeToggleProps) => {
  const { mode, setMode } = useTheme();

  return (
    <div role="group" aria-label="Tema" className={`flex gap-1 ${compact ? 'flex-col' : ''}`}>
      {OPTIONS.map(o => {
        const active = mode === o.mode;
        return (
          <button
            key={o.mode}
            type="button"
            onClick={() => setMode(o.mode)}
            aria-pressed={active}
            aria-label={`Tema ${o.label}`}
            title={`Tema: ${o.label}`}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded border px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              active
                ? 'border-accent/40 bg-accent-tint text-accent'
                : 'border-hairline text-fg-muted hover:border-hairline-strong hover:text-fg'
            }`}
          >
            <o.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!compact && <span>{o.label}</span>}
          </button>
        );
      })}
    </div>
  );
};

export default ThemeToggle;
