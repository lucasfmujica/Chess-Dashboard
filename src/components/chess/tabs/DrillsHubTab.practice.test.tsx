import { StrictMode, useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import type { BlunderDrill } from '../../../types/blunders';

const hook = vi.hoisted(() => ({ drills: [] as unknown[] }));

vi.mock('../../../hooks/useBlunderDrills', () => ({
  useBlunderDrills: () => ({
    drills: hook.drills,
    loading: false,
    mining: false,
    batch: null,
    pendingAnalysisCount: 0,
    error: null,
    mine: vi.fn(),
    analyzeAndMine: vi.fn(),
    cancelBatch: vi.fn(),
    review: vi.fn(),
    solve: vi.fn(),
  }),
}));
vi.mock('../PuzzleBoard', () => ({
  default: ({ resetKey }: { resetKey: string }) => <div data-testid="puzzle" data-id={resetKey} />,
}));
vi.mock('../CalculationExercise', () => ({ default: () => <div /> }));
vi.mock('../ConceptQuickAdd', () => ({ default: () => <div /> }));
vi.mock('react-chessboard', () => ({ Chessboard: () => <div data-testid="static-board" /> }));

import DrillsHubTab from './DrillsHubTab';
import { clearPracticeDrill } from '../../../utils/practiceHandoff';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';

const make = (id: string, over: Partial<BlunderDrill> = {}): BlunderDrill => ({
  id,
  gameId: `g-${id}`,
  ply: 30,
  fenBefore: START,
  playedSan: 'a3',
  bestMoveUci: 'e2e4',
  cpLoss: 200,
  evalBefore: 0,
  evalAfter: -200,
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { opponent: `Rival ${id}`, color: 'W', result: 'L', source: 'otb' },
  ...over,
});

// Mismo wrapper que ChessDashboard: `key={activeTab}` remonta el hub al cambiar de pestaña.
const Harness = () => {
  const [activeTab, setActiveTab] = useState('drills-repetidas');
  return (
    <StrictMode>
      <button onClick={() => setActiveTab('overview')}>salir</button>
      <button onClick={() => setActiveTab('drills')}>entrar a Cálculo</button>
      <div key={activeTab} className="animate-fadeIn">
        {activeTab.startsWith('drills') && <DrillsHubTab activeTab={activeTab} onNavigate={setActiveTab} />}
      </div>
    </StrictMode>
  );
};

const currentId = () => screen.getByTestId('puzzle').getAttribute('data-id');
const practice = async (opponent: string) => {
  const row = (await screen.findByText(new RegExp(`vs Rival ${opponent}`))).closest('li') as HTMLElement;
  fireEvent.click(within(row).getByRole('button', { name: 'Practicar' }));
};

const recent = { confidence: 5, lastReviewed: Date.now(), reviewCount: 1 };

beforeEach(() => {
  clearPracticeDrill();
  // `first-1`/`first-2` están vencidos (sin revisar) y van primero en la cola;
  // los dos repetidos (misma posición y jugada) están al día, o sea fuera de "Para hoy".
  hook.drills = [
    make('first-1', { fenBefore: AFTER_E4, playedSan: 'e5' }),
    make('first-2', { fenBefore: AFTER_E4, playedSan: 'd5' }),
    make('rep-a', { fenBefore: START, ...recent }),
    make('rep-b', { fenBefore: START, ...recent }),
  ];
});

describe('DrillsHubTab · Practicar desde Repetidas (con remontaje por key y StrictMode)', () => {
  it('abre exactamente el drill elegido en Resolver y "Todos", aunque no sea el primero ni esté vencido', async () => {
    render(<Harness />);
    await practice('rep-b');
    await waitFor(() => expect(currentId()).toBe('rep-b'));
    expect(screen.getByRole('tab', { name: 'Resolver', selected: true })).toBeInTheDocument();
    const queueFilter = screen.getByRole('tablist', { name: 'Filtro de cola' });
    expect(within(queueFilter).getByRole('tab', { name: 'Todos', selected: true })).toBeInTheDocument();
  });

  it('el otro drill del grupo también abre el suyo, no el primero de la cola', async () => {
    render(<Harness />);
    await practice('rep-a');
    await waitFor(() => expect(currentId()).toBe('rep-a'));
  });

  it('salir de Cálculo y volver a entrar normalmente no reabre el drill practicado', async () => {
    render(<Harness />);
    await practice('rep-b');
    await waitFor(() => expect(currentId()).toBe('rep-b'));

    fireEvent.click(screen.getByRole('button', { name: 'salir' }));
    expect(screen.queryByTestId('puzzle')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'entrar a Cálculo' }));

    await waitFor(() => expect(screen.getByTestId('puzzle')).toBeInTheDocument());
    expect(currentId()).not.toBe('rep-b');
  });

  it('un id que no existe en drills no rompe nada y no queda pegado', async () => {
    const { unmount } = render(<Harness />);
    await practice('rep-b');
    await waitFor(() => expect(currentId()).toBe('rep-b'));
    unmount();

    hook.drills = hook.drills.filter(d => (d as BlunderDrill).id !== 'rep-b');
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'entrar a Cálculo' }));
    await waitFor(() => expect(screen.getByTestId('puzzle')).toBeInTheDocument());
    expect(currentId()).not.toBe('rep-b');
  });

  it('mantiene la cola congelada: responder (mismo drill, confianza nueva) no salta de posición', async () => {
    const { rerender } = render(<Harness />);
    await practice('rep-b');
    await waitFor(() => expect(currentId()).toBe('rep-b'));

    hook.drills = hook.drills.map(d =>
      (d as BlunderDrill).id === 'rep-b' ? { ...(d as BlunderDrill), confidence: 3, lastReviewed: Date.now() } : d
    );
    rerender(<Harness />);
    expect(currentId()).toBe('rep-b');
  });
});
