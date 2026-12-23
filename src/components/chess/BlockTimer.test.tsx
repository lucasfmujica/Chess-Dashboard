import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BlockTimer from './BlockTimer';

describe('BlockTimer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('cuenta hacia arriba y marca 1 min y 2 min sin frenar', () => {
    const start = Date.now();
    render(<BlockTimer startedAt={start} />);
    expect(screen.getByRole('timer')).toHaveTextContent('0:00');
    expect(screen.queryByText('1 min')).toBeNull();

    act(() => void vi.advanceTimersByTime(61_000));
    expect(screen.getByRole('timer')).toHaveTextContent('1:01');
    expect(screen.getByText('1 min')).toBeInTheDocument();

    act(() => void vi.advanceTimersByTime(60_000));
    expect(screen.getByText('2 min')).toBeInTheDocument();
  });

  it('congelado muestra los segundos dados y no avanza', () => {
    render(<BlockTimer startedAt={Date.now()} frozen frozenSeconds={75} />);
    expect(screen.getByRole('timer')).toHaveTextContent('1:15');
    act(() => void vi.advanceTimersByTime(30_000));
    expect(screen.getByRole('timer')).toHaveTextContent('1:15');
  });
});
