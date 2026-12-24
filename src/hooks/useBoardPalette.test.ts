import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const KEY = 'chess-dashboard-board-palette';

// El hook es un store de módulo (con fallback en memoria): se re-importa en
// cada test para que el estado de uno no se filtre al siguiente.
const load = async () => {
  vi.resetModules();
  return import('./useBoardPalette');
};

describe('useBoardPalette', () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.boardPalette;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('arranca en «torneo» cuando no hay nada guardado', async () => {
    const { useBoardPalette } = await load();
    const { result } = renderHook(() => useBoardPalette());
    expect(result.current[0]).toBe('torneo');
  });

  it('lee «pizarra» desde localStorage', async () => {
    window.localStorage.setItem(KEY, 'pizarra');
    const { useBoardPalette } = await load();
    const { result } = renderHook(() => useBoardPalette());
    expect(result.current[0]).toBe('pizarra');
  });

  it('«azul» persiste y marca el <html>', async () => {
    const { useBoardPalette } = await load();
    const { result } = renderHook(() => useBoardPalette());
    act(() => result.current[1]('azul'));
    expect(result.current[0]).toBe('azul');
    expect(window.localStorage.getItem(KEY)).toBe('azul');
    expect(document.documentElement.dataset.boardPalette).toBe('azul');
  });

  it('un valor corrupto cae a «torneo»', async () => {
    window.localStorage.setItem(KEY, '{"no":"es una paleta"}');
    const { useBoardPalette } = await load();
    const { result } = renderHook(() => useBoardPalette());
    expect(result.current[0]).toBe('torneo');
  });

  it('guardar «pizarra» persiste y marca el <html>; volver a «torneo» lo limpia', async () => {
    const { useBoardPalette } = await load();
    const { result } = renderHook(() => useBoardPalette());

    act(() => result.current[1]('pizarra'));
    expect(result.current[0]).toBe('pizarra');
    expect(window.localStorage.getItem(KEY)).toBe('pizarra');
    expect(document.documentElement.dataset.boardPalette).toBe('pizarra');

    act(() => result.current[1]('torneo'));
    expect(result.current[0]).toBe('torneo');
    expect(window.localStorage.getItem(KEY)).toBe('torneo');
    expect(document.documentElement.dataset.boardPalette).toBeUndefined();
  });

  it('ignora un valor inválido al guardar', async () => {
    const { useBoardPalette } = await load();
    const { result } = renderHook(() => useBoardPalette());
    act(() => result.current[1]('neon' as never));
    expect(result.current[0]).toBe('torneo');
    expect(window.localStorage.getItem(KEY)).toBe('torneo');
  });

  it('dos componentes comparten el cambio al instante', async () => {
    const { useBoardPalette } = await load();
    const a = renderHook(() => useBoardPalette());
    const b = renderHook(() => useBoardPalette());
    act(() => a.result.current[1]('pizarra'));
    expect(b.result.current[0]).toBe('pizarra');
  });

  it('si localStorage no está disponible, el selector igual responde (en memoria)', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denegado');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('cuota');
    });
    const { useBoardPalette } = await load();
    const { result } = renderHook(() => useBoardPalette());
    expect(result.current[0]).toBe('torneo');
    act(() => result.current[1]('pizarra'));
    expect(result.current[0]).toBe('pizarra');
  });
});
