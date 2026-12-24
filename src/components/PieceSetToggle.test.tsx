import { fireEvent, render, screen } from '@testing-library/react';
import { Chessboard } from 'react-chessboard';
import { afterEach, describe, expect, it } from 'vitest';
import { PIECE_SET_KEY } from '../hooks/usePieceSet';
import { boardSquareStyles, PIECE_FILES } from './chess/boardTheme';
import PieceSetToggle from './PieceSetToggle';

const pieceSrc = (code: string) => document.querySelector(`[data-piece="${code}"] img`)?.getAttribute('src');

describe('PieceSetToggle', () => {
  afterEach(() => window.localStorage.clear());

  it('cada juego trae sus doce piezas, distintas entre sí', () => {
    const all = Object.values(PIECE_FILES).flatMap(files => Object.values(files));
    expect(all).toHaveLength(24);
    expect(new Set(all).size).toBe(24);
  });

  it('Merida viene por defecto y elegir Cristal cambia un tablero ya abierto', () => {
    render(
      <>
        <PieceSetToggle />
        <Chessboard options={{ ...boardSquareStyles }} />
      </>
    );
    expect(screen.getByRole('button', { name: 'Piezas Merida' })).toHaveAttribute('aria-pressed', 'true');
    expect(pieceSrc('bN')).toBe(PIECE_FILES.merida.bN);

    fireEvent.click(screen.getByRole('button', { name: 'Piezas Cristal' }));
    expect(screen.getByRole('button', { name: 'Piezas Cristal' })).toHaveAttribute('aria-pressed', 'true');
    expect(pieceSrc('bN')).toBe(PIECE_FILES.cristal.bN);
    expect(window.localStorage.getItem(PIECE_SET_KEY)).toBe('cristal');
  });
});
