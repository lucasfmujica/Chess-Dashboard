import { useCallback, useSyncExternalStore } from 'react';

export const PHYSICAL_BOARD_KEY = 'chess-dashboard-physical-board';

const listeners = new Set<() => void>();

const read = (): boolean => {
  try {
    return window.localStorage.getItem(PHYSICAL_BOARD_KEY) === 'true';
  } catch {
    return false;
  }
};

// Si localStorage falla (modo privado, cuota) el valor vive en memoria para que el toggle igual responda.
let memoryFallback: boolean | null = null;

const getSnapshot = (): boolean => (memoryFallback !== null ? memoryFallback : read());

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  // Otra pestaña del navegador cambió la preferencia.
  const onStorage = (e: StorageEvent) => {
    if (e.key === PHYSICAL_BOARD_KEY || e.key === null) {
      memoryFallback = null;
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
};

const write = (value: boolean) => {
  try {
    window.localStorage.setItem(PHYSICAL_BOARD_KEY, String(value));
    memoryFallback = null;
  } catch {
    memoryFallback = value;
  }
  listeners.forEach(l => l());
};

/**
 * Preferencia única del «Modo tablero físico»: la comparten el Bloque de hoy,
 * Cálculo, Finales y Conversión. Apagada por defecto; con ella apagada las
 * cuatro vistas se ven y funcionan como siempre. Es un store de módulo (no un
 * estado por instancia) para que el toggle cambie las vistas al instante.
 */
export const usePhysicalBoardMode = (): [boolean, (value: boolean) => void] => {
  const enabled = useSyncExternalStore(subscribe, getSnapshot, () => false);
  const setEnabled = useCallback((value: boolean) => write(value), []);
  return [enabled, setEnabled];
};

export default usePhysicalBoardMode;
