import { useCallback, useSyncExternalStore } from 'react';

interface StoredChoiceOptions<T extends string> {
  /** Clave de localStorage. */
  key: string;
  values: readonly T[];
  fallback: T;
  /** Se llama con cada valor nuevo, también si lo cambió otra pestaña. */
  onChange?: (value: T) => void;
}

/**
 * Preferencia de una lista cerrada, guardada en localStorage. Es un store de
 * módulo para que el selector cambie todos los tableros abiertos al instante,
 * sin un provider.
 */
export const createStoredChoice = <T extends string>({ key, values, fallback, onChange }: StoredChoiceOptions<T>) => {
  const listeners = new Set<() => void>();

  /** Cualquier valor desconocido (corrupto, viejo) cae al default. */
  const sanitize = (value: unknown): T => (values.includes(value as T) ? (value as T) : fallback);

  // Si localStorage falla (modo privado, cuota) el valor vive en memoria para que el selector igual responda.
  let memoryFallback: T | null = null;

  const read = (): T => {
    try {
      return sanitize(window.localStorage.getItem(key));
    } catch {
      return fallback;
    }
  };

  const getSnapshot = (): T => (memoryFallback !== null ? memoryFallback : read());

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    // Otra pestaña del navegador cambió la preferencia.
    const onStorage = (e: StorageEvent) => {
      if (e.key === key || e.key === null) {
        memoryFallback = null;
        onChange?.(read());
        listener();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', onStorage);
    };
  };

  const write = (value: T) => {
    try {
      window.localStorage.setItem(key, value);
      memoryFallback = null;
    } catch {
      memoryFallback = value;
    }
    onChange?.(value);
    listeners.forEach(l => l());
  };

  return (): [T, (value: T) => void] => {
    const value = useSyncExternalStore(subscribe, getSnapshot, () => fallback);
    const setValue = useCallback((next: T) => write(sanitize(next)), []);
    return [value, setValue];
  };
};
