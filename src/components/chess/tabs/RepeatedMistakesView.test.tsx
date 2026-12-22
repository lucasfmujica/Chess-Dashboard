import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import type { BlunderDrill } from '../../../types/blunders';

const hook = vi.hoisted(() => ({ drills: [] as unknown[] }));

vi.mock('../../../hooks/useBlunderDrills', () => ({
  useBlunderDrills: () => ({ drills: hook.drills, loading: false, error: null }),
}));
vi.mock('react-chessboard', () => ({ Chessboard: () => <div data-testid="static-board" /> }));

import RepeatedMistakesView from './RepeatedMistakesView';

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const make = (
  id: string,
  over: Partial<BlunderDrill> = {},
  game: Partial<BlunderDrill['game']> = {}
): BlunderDrill => ({
  id,
  gameId: `g-${id}`,
  ply: 10,
  fenBefore: AFTER_E4,
  playedSan: 'e6',
  bestMoveUci: 'c7c5',
  cpLoss: 200,
  evalBefore: 0,
  evalAfter: -200,
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { opponent: `Rival ${id}`, color: 'B', result: 'L', source: 'otb', ...game },
  ...over,
});

const EMPTY = 'Todavía no hay posiciones que hayas errado más de una vez.';

beforeEach(() => {
  hook.drills = [make('a'), make('b'), make('c')];
});

describe('RepeatedMistakesView', () => {
  it('3 drills con la misma posición y jugada muestran una fila con ×3 (n = 3) y la jugada repetida', () => {
    render(<RepeatedMistakesView onPracticeDrill={vi.fn()} />);
    const rows = screen.getAllByTestId('repeated-mistake');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('×3 (n = 3)');
    expect(rows[0]).toHaveTextContent('5...e6 ×3');
    expect(rows[0]).toHaveTextContent('c5');
  });

  it('"Practicar" llama onPracticeDrill con el id exacto del drill', () => {
    const onPracticeDrill = vi.fn();
    render(<RepeatedMistakesView onPracticeDrill={onPracticeDrill} />);
    const buttons = screen.getAllByRole('button', { name: 'Practicar' });
    expect(buttons).toHaveLength(3);
    const item = within(screen.getByText(/vs Rival b/).closest('li') as HTMLElement);
    fireEvent.click(item.getByRole('button', { name: 'Practicar' }));
    expect(onPracticeDrill).toHaveBeenCalledTimes(1);
    expect(onPracticeDrill).toHaveBeenCalledWith('b');
  });

  it('sin posiciones repetidas muestra el estado vacío exacto', () => {
    hook.drills = [make('a'), make('b', { fenBefore: START, ply: 1 })];
    render(<RepeatedMistakesView onPracticeDrill={vi.fn()} />);
    expect(screen.getByText(EMPTY)).toBeInTheDocument();
    expect(screen.queryByTestId('repeated-mistake')).toBeNull();
  });

  it('los filtros de ritmo y color filtran las filas', () => {
    hook.drills = [
      make('a'),
      make('b'),
      make('c', { fenBefore: START, ply: 1 }, { color: 'W', source: 'lichess', speed: 'blitz' }),
      make('d', { fenBefore: START, ply: 1 }, { color: 'W', source: 'lichess', speed: 'blitz' }),
    ];
    render(<RepeatedMistakesView onPracticeDrill={vi.fn()} />);
    expect(screen.getAllByTestId('repeated-mistake')).toHaveLength(2);

    const rhythm = screen.getByRole('tablist', { name: 'Filtro por ritmo' });
    fireEvent.click(within(rhythm).getByRole('tab', { name: 'Blitz' }));
    expect(screen.getAllByTestId('repeated-mistake')).toHaveLength(1);
    fireEvent.click(within(rhythm).getByRole('tab', { name: 'OTB' }));
    expect(screen.getAllByTestId('repeated-mistake')).toHaveLength(1);
    fireEvent.click(within(rhythm).getByRole('tab', { name: 'Rápidas y clásicas' }));
    expect(screen.getByText(EMPTY)).toBeInTheDocument();
    fireEvent.click(within(rhythm).getByRole('tab', { name: 'Todos' }));

    const color = screen.getByRole('tablist', { name: 'Filtro de color' });
    const [, white, black] = within(color).getAllByRole('tab');
    fireEvent.click(white);
    expect(screen.getAllByTestId('repeated-mistake')).toHaveLength(1);
    fireEvent.click(black);
    expect(screen.getAllByTestId('repeated-mistake')).toHaveLength(1);
  });
});
