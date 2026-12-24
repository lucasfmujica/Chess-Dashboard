import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import BoardPaletteToggle from './BoardPaletteToggle';
import { BOARD_PALETTE_KEY, useBoardPalette } from '../hooks/useBoardPalette';

const Consumer = () => {
  const [palette] = useBoardPalette();
  return <div>paleta: {palette}</div>;
};

describe('BoardPaletteToggle', () => {
  afterEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.boardPalette;
  });

  it('Torneo viene presionado por defecto', () => {
    render(<BoardPaletteToggle />);
    expect(screen.getByRole('button', { name: 'Tablero Torneo' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Tablero Pizarra' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('elegir Pizarra cambia a los consumidores, persiste y marca el <html>', () => {
    render(
      <>
        <BoardPaletteToggle />
        <Consumer />
      </>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tablero Pizarra' }));
    expect(screen.getByText('paleta: pizarra')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tablero Pizarra' })).toHaveAttribute('aria-pressed', 'true');
    expect(window.localStorage.getItem(BOARD_PALETTE_KEY)).toBe('pizarra');
    expect(document.documentElement.dataset.boardPalette).toBe('pizarra');

    fireEvent.click(screen.getByRole('button', { name: 'Tablero Torneo' }));
    expect(document.documentElement.dataset.boardPalette).toBeUndefined();
  });
});
