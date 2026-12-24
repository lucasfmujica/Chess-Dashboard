import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Chess } from 'chess.js';

const h = vi.hoisted(() => ({
  analyzeGame: vi.fn(),
  postAnalysis: vi.fn(),
  drop: (_from: string, _to: string): void => {},
}));

vi.mock('../../engine/analyzeGame', () => ({ analyzeGame: h.analyzeGame }));
vi.mock('../../api/client', () => ({ postAnalysis: h.postAnalysis }));
vi.mock('../../hooks/useMyRepertoireMoves', () => ({ useMyRepertoireMoves: () => [] }));
vi.mock('../../utils/openings', () => ({ useOpeningName: () => null }));
vi.mock('react-chessboard', () => ({
  Chessboard: ({ options }: {
    options: { position: string; onPieceDrop: (d: { sourceSquare: string; targetSquare: string }) => boolean };
  }) => {
    h.drop = (sourceSquare, targetSquare) => { options.onPieceDrop({ sourceSquare, targetSquare }); };
    return <div data-testid="board">{options.position}</div>;
  },
}));

import GameViewer from './GameViewer';

const PGN = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6';
const fensOf = (pgn: string) => {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const moves = chess.history({ verbose: true });
  return [moves[0].before, ...moves.map(m => m.after)];
};

const sheet = () => screen.getByRole('region', { name: 'Planilla' });
const board = () => screen.getByTestId('board').textContent;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

/** Abre la partida, va a 2. Nf3 y ahí prueba 2… d6 en vez de 2… Nc6. */
const tryAnotherMove = () => {
  render(<GameViewer pgn={PGN} showEngine />);
  fireEvent.click(within(sheet()).getByRole('button', { name: 'Nf3' }));
  act(() => h.drop('d7', 'd6'));
};

describe('probar otra jugada en una partida', () => {
  beforeEach(() => {
    h.postAnalysis.mockReset().mockResolvedValue(undefined);
    h.analyzeGame.mockReset().mockReturnValue(new Promise(() => {}));
  });

  test('la partida sigue entera en la planilla, con la variante aparte', () => {
    tryAnotherMove();

    for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']) {
      expect(within(sheet()).getByRole('button', { name: san })).toBeInTheDocument();
    }
    const line = within(screen.getByRole('group', { name: 'Variante 1' }));
    expect(line.getByRole('button', { name: '2… d6' })).toHaveAttribute('aria-current', 'true');
  });

  test('«Volver a la partida» vuelve al punto de desvío, y desde ahí se sigue la partida', () => {
    tryAnotherMove();
    click('Volver a la partida');

    expect(board()).toBe(fensOf(PGN)[3]);
    click('Jugada siguiente');
    expect(board()).toBe(fensOf(PGN)[4]);
  });

  test('volver atrás con la flecha también retoma la partida', () => {
    tryAnotherMove();
    click('Jugada anterior');
    click('Jugada siguiente');
    expect(board()).toBe(fensOf(PGN)[4]);
  });

  test('tocar una jugada de la planilla vuelve a la partida y la variante queda anotada', () => {
    tryAnotherMove();
    fireEvent.click(within(sheet()).getByRole('button', { name: 'a6' }));

    expect(board()).toBe(fensOf(PGN)[6]);
    fireEvent.click(screen.getByRole('button', { name: '2… d6' }));
    expect(board()).toBe(fensOf('1. e4 e5 2. Nf3 d6')[4]);
  });

  test('guarda varias variantes, reabre la repetida y se pueden quitar', () => {
    tryAnotherMove();
    act(() => h.drop('d2', 'd4'));
    fireEvent.click(within(sheet()).getByRole('button', { name: 'e4' }));
    act(() => h.drop('c7', 'c5'));
    expect(screen.getAllByRole('group', { name: /^Variante/ })).toHaveLength(2);

    fireEvent.click(within(sheet()).getByRole('button', { name: 'Nf3' }));
    act(() => h.drop('d7', 'd6'));
    expect(screen.getAllByRole('group', { name: /^Variante/ })).toHaveLength(2);
    expect(screen.getByRole('button', { name: '3. d4' })).toBeInTheDocument();

    click('Quitar la variante 1');
    expect(screen.getAllByRole('group', { name: /^Variante/ })).toHaveLength(1);
    expect(board()).toBe(fensOf(PGN)[3]);
  });

  test('jugar en el tablero la jugada real sigue la partida, no abre una variante', () => {
    render(<GameViewer pgn={PGN} showEngine />);
    act(() => h.drop('e2', 'e4'));

    expect(screen.queryByRole('group', { name: /^Variante/ })).not.toBeInTheDocument();
    click('Última jugada');
    expect(board()).toBe(fensOf(PGN)[6]);
  });

  test('analizar desde una variante analiza la partida, que es con lo que se guarda', () => {
    tryAnotherMove();
    click('Analizar con Stockfish');

    expect(h.analyzeGame.mock.calls[0][0]).toEqual(fensOf(PGN));
  });

  test('sin partida cargada, el tablero sigue sirviendo para explorar libre', () => {
    render(<GameViewer showEngine />);
    act(() => h.drop('e2', 'e4'));
    click('Jugada anterior');
    click('Jugada siguiente');
    expect(board()).toBe(fensOf('1. e4')[1]);
    click('Volver al inicio');
    expect(board()).toBe(fensOf('1. e4')[0]);
  });
});
