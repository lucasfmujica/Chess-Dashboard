import { useCallback, useSyncExternalStore } from 'react';

export const BOARD_PALETTE_KEY = 'chess-dashboard-board-palette';

export type BoardPalette = 'torneo' | 'pizarra';

export const DEFAULT_BOARD_PALETTE: BoardPalette = 'torneo';

const listeners = new Set<() => void>();

/** Cualquier valor que no sea una paleta conocida (corrupto, viejo) cae al default. */
export const sanitizeBoardPalette = (value: unknown): BoardPalette =>
  value === 'pizarra' || value === 'torneo' ? value : DEFAULT_BOARD_PALETTE;

const read = (): BoardPalette => {
  try {
    return sanitizeBoardPalette(window.localStorage.getItem(BOARD_PALETTE_KEY));
  } catch {
    return DEFAULT_BOARD_PALETTE;
  }
};

// Si localStorage falla (modo privado, cuota) el valor vive en memoria para que el selector igual responda.
let memoryFallback: BoardPalette | null = null;

const getSnapshot = (): BoardPalette => (memoryFallback !== null ? memoryFallback : read());

/**
 * El tablero lee --board-light / --board-dark; «pizarra» los pisa desde
 * [data-board-palette] en index.css. El script de index.html hace lo mismo
 * antes del primer paint para que no haya destello.
 */
const applyToDocument = (palette: BoardPalette) => {
  if (typeof document === 'undefined') return;
  if (palette === 'pizarra') document.documentElement.dataset.boardPalette = 'pizarra';
  else delete document.documentElement.dataset.boardPalette;
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  // Otra pestaña del navegador cambió la preferencia.
  const onStorage = (e: StorageEvent) => {
    if (e.key === BOARD_PALETTE_KEY || e.key === null) {
      memoryFallback = null;
      applyToDocument(read());
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
};

const write = (palette: BoardPalette) => {
  try {
    window.localStorage.setItem(BOARD_PALETTE_KEY, palette);
    memoryFallback = null;
  } catch {
    memoryFallback = palette;
  }
  applyToDocument(palette);
  listeners.forEach(l => l());
};

/**
 * Paleta del tablero: «torneo» (marfil + verde salvia, default) o «pizarra».
 * Es un store de módulo, como usePhysicalBoardMode, para que el selector
 * cambie todos los tableros abiertos al instante.
 */
export const useBoardPalette = (): [BoardPalette, (palette: BoardPalette) => void] => {
  const palette = useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_BOARD_PALETTE);
  const setPalette = useCallback((value: BoardPalette) => write(sanitizeBoardPalette(value)), []);
  return [palette, setPalette];
};

export default useBoardPalette;
