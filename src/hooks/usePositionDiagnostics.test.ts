import { renderHook, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import type { PositionDiagnostic } from '../types/diagnostics';

const fetchPositionDiagnostics = vi.hoisted(() => vi.fn());
vi.mock('../api/client', () => ({
  fetchPositionDiagnostics,
  fetchDiagnosticsStatus: () => Promise.resolve({ analyzed: [], requested: [] }),
  requestPositionDiagnostics: vi.fn(),
  cancelPositionDiagnostics: vi.fn(),
}));

import { usePositionDiagnostics } from './usePositionDiagnostics';

test('al cambiar de partida no quedan los diagnósticos de la anterior, aunque el pedido falle', async () => {
  fetchPositionDiagnostics.mockImplementation((id: string) =>
    id === 'a' ? Promise.resolve([{ id: 'd1', ply: 1 } as unknown as PositionDiagnostic]) : Promise.reject(new Error('sin red'))
  );
  const { result, rerender } = renderHook(({ id }) => usePositionDiagnostics(id), { initialProps: { id: 'a' } });
  await waitFor(() => expect(result.current.diagnostics).toHaveLength(1));

  rerender({ id: 'b' });
  await waitFor(() => expect(result.current.error).toBe('sin red'));
  expect(result.current.diagnostics).toEqual([]);
});
