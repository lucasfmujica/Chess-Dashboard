import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import PhysicalBoardToggle from './PhysicalBoardToggle';
import { PHYSICAL_BOARD_KEY, usePhysicalBoardMode } from '../../hooks/usePhysicalBoardMode';

// Hace de vista consumidora (Bloque, Cálculo, Finales, Conversión) con su propia instancia del hook.
const Consumer = () => {
  const [physical] = usePhysicalBoardMode();
  return <div>{physical ? 'vista física' : 'vista normal'}</div>;
};

describe('PhysicalBoardToggle', () => {
  afterEach(() => window.localStorage.clear());

  it('cambia la vista consumidora al instante, sin recargar', () => {
    render(
      <>
        <PhysicalBoardToggle />
        <Consumer />
      </>
    );
    expect(screen.getByText('vista normal')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByText('vista física')).toBeInTheDocument();
    expect(window.localStorage.getItem(PHYSICAL_BOARD_KEY)).toBe('true');
    fireEvent.click(screen.getByRole('switch'));
    expect(screen.getByText('vista normal')).toBeInTheDocument();
  });

  it('reacciona al evento storage de otra pestaña', () => {
    render(<Consumer />);
    window.localStorage.setItem(PHYSICAL_BOARD_KEY, 'true');
    fireEvent(window, new StorageEvent('storage', { key: PHYSICAL_BOARD_KEY }));
    expect(screen.getByText('vista física')).toBeInTheDocument();
  });
});
