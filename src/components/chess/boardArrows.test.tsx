import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Chess } from 'chess.js';
import type { LocalEngineState } from '../../hooks/useLocalEngine';

const h = vi.hoisted(() => ({ best: {} as Record<string, string> }));

vi.mock('../../hooks/useLocalEngine', () => ({
  useLocalEngine: (fen: string, _settings: unknown, enabled: boolean): LocalEngineState => ({
    lines: enabled && h.best[fen]
      ? [{ rank: 1, evalText: '+0.20', evalCp: 20, depth: 18, sans: [], firstUci: h.best[fen] }]
      : [],
    depth: 18,
    analyzing: false,
  }),
}));
vi.mock('../../hooks/useMyRepertoireMoves', () => ({ useMyRepertoireMoves: () => [] }));
vi.mock('../../utils/openings', () => ({ useOpeningName: () => null }));

// El tablero es el real a propósito: el problema estaba en cómo dibuja las flechas.
import GameViewer from './GameViewer';
import { uniqueArrows } from './boardArrows';

const arrowsOnBoard = (root: HTMLElement) =>
  [...root.querySelectorAll('marker[id*="-arrowhead-"]')].map(m => m.id.split('-').slice(-2).join('-'));

describe('flechas del tablero', () => {
  beforeEach(() => {
    // jsdom no mide: el tablero necesita un ancho para dibujar.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 480, height: 480, top: 0, left: 0, right: 480, bottom: 480, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect);
  });
  afterEach(() => vi.restoreAllMocks());

  test('cuando el motor coincide con la jugada real, su flecha no queda pegada al avanzar', async () => {
    const board = new Chess();
    h.best = { [board.fen()]: 'e2e4' };
    board.move('e4');
    h.best[board.fen()] = 'e7e5';
    board.move('e5');
    h.best[board.fen()] = 'd2d4';

    const { container } = render(<GameViewer pgn="1. e4 e5 2. Nf3 Nc6" showEngine />);
    fireEvent.click(screen.getByRole('button', { name: 'Apagado' }));
    expect(arrowsOnBoard(container)).toEqual(['e2-e4']);

    const next = screen.getByRole('button', { name: 'Jugada siguiente' });
    await act(async () => fireEvent.click(next));
    expect(arrowsOnBoard(container)).toEqual(['e7-e5']);

    await act(async () => fireEvent.click(next));
    expect(arrowsOnBoard(container)).toEqual(['d2-d4', 'g1-f3']);
  });

  test('al cambiar de partida no quedan flechas de la anterior', async () => {
    const board = new Chess();
    h.best = { [board.fen()]: 'g1f3' };
    for (const [san, best] of [['e4', 'e7e5'], ['e5', 'g1f3'], ['Nf3', 'b8c6']]) {
      board.move(san);
      h.best[board.fen()] = best;
    }

    const { container, rerender } = render(<GameViewer pgn="1. e4 e5 2. Nf3 Nc6" showEngine />);
    fireEvent.click(screen.getByRole('button', { name: 'Apagado' }));
    // Se recorre entera, con el motor coincidiendo con la jugada real en cada posición.
    for (let i = 0; i < 4; i++) {
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Jugada siguiente' })));
    }

    await act(async () => rerender(<GameViewer pgn="1. d4 d5 2. c4 e6" showEngine />));
    expect(arrowsOnBoard(container)).toEqual(['g1-f3', 'd2-d4']);

    // Y la vuelta a la primera, como con "Partida anterior".
    await act(async () => rerender(<GameViewer pgn="1. e4 e5 2. Nf3 Nc6" showEngine />));
    expect(arrowsOnBoard(container)).toEqual(['g1-f3', 'e2-e4']);
  });

  test('uniqueArrows deja una por par de casillas y conserva la primera', () => {
    expect(
      uniqueArrows([
        { startSquare: 'e2', endSquare: 'e4', color: 'motor' },
        { startSquare: 'e2', endSquare: 'e4', color: 'jugada' },
        { startSquare: 'e2', endSquare: 'e3', color: 'jugada' },
      ])
    ).toEqual([
      { startSquare: 'e2', endSquare: 'e4', color: 'motor' },
      { startSquare: 'e2', endSquare: 'e3', color: 'jugada' },
    ]);
  });
});
