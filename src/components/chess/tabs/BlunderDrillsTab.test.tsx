import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import type { BlunderDrill } from '../../../types/blunders';
import { ERROR_TYPE_LABELS } from '../../../utils/errorType';

const hook = vi.hoisted(() => ({
  drills: [] as unknown[],
  games: [] as unknown[],
  concepts: [] as unknown[],
  conceptsLoading: false,
}));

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
vi.mock('../../../context/GamesContext', () => ({ useGames: () => ({ games: hook.games }) }));
vi.mock('../../../hooks/useConcepts', () => ({
  useConcepts: () => ({ concepts: hook.concepts, loading: hook.conceptsLoading, error: null }),
}));
// El tablero con motor no corre en jsdom; acá solo importa qué posición recibe.
vi.mock('../PuzzleBoard', () => ({
  default: ({ resetKey }: { resetKey: string }) => <div data-testid="puzzle" data-id={resetKey} />,
}));
vi.mock('../CalculationExercise', () => ({ default: () => <div /> }));
vi.mock('../ConceptQuickAdd', () => ({ default: () => <div /> }));
vi.mock('react-chessboard', () => ({ Chessboard: () => <div data-testid="static-board" /> }));

import BlunderDrillsTab from './BlunderDrillsTab';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const make = (
  id: string,
  over: Partial<BlunderDrill>,
  game: Partial<BlunderDrill['game']> = {}
): BlunderDrill => ({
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
  game: { opponent: 'Rival', color: 'W', result: 'L', ...game },
  ...over,
});

const mate = make(
  'otb-mate',
  {
    fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2',
    playedSan: 'g4',
    ply: 2,
    evalBefore: -100,
    evalAfter: -9990,
    cpLoss: 9000,
  },
  {}
);
const otbCalc = make('otb-calc', {}, { source: 'otb' });
const slowHang = make(
  'slow-hang',
  {
    fenBefore: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    playedSan: 'Nxe5',
    bestMoveUci: 'f1b5',
    ply: 4,
    cpLoss: 300,
  },
  { source: 'lichess', speed: 'classical' }
);
const blitzOpening = make('blitz-open', { ply: 0 }, { source: 'lichess', speed: 'blitz' });
const bulletCalc = make('bullet-calc', {}, { source: 'lichess', speed: 'bullet' });

const withoutBullet = [mate, otbCalc, slowHang, blitzOpening];
const withBullet = [...withoutBullet, bulletCalc];

const counter = () => screen.getByText(/^ejercicio \d+ de \d+$/).textContent;
const currentId = () => screen.getByTestId('puzzle').getAttribute('data-id');

beforeEach(() => {
  hook.drills = withBullet;
  hook.games = [];
  hook.concepts = [];
  hook.conceptsLoading = false;
  window.localStorage.clear();
});

describe('BlunderDrillsTab · initialDrillId', () => {
  it('abre exactamente ese drill en modo Resolver, aunque no esté en la cola de hoy', () => {
    // Vencido solo uno: el resto queda fuera del filtro "Para hoy" hasta resetearlo.
    const reviewed = { confidence: 5, lastReviewed: Date.now(), reviewCount: 1 };
    hook.drills = withBullet.map(d => (d.id === 'slow-hang' ? { ...d, ...reviewed } : d));
    const onConsume = vi.fn();
    render(<BlunderDrillsTab initialDrillId="slow-hang" onConsumeInitialDrill={onConsume} />);
    expect(currentId()).toBe('slow-hang');
    expect(screen.getByRole('tab', { name: 'Resolver', selected: true })).toBeInTheDocument();
    const queueFilter = screen.getByRole('tablist', { name: 'Filtro de cola' });
    expect(within(queueFilter).getByRole('tab', { name: 'Todos', selected: true })).toBeInTheDocument();
    expect(onConsume).toHaveBeenCalledTimes(1);
  });

  it('después de abrirlo, responder no reconstruye la cola ni salta de posición', () => {
    const { rerender } = render(<BlunderDrillsTab initialDrillId="otb-calc" onConsumeInitialDrill={vi.fn()} />);
    expect(currentId()).toBe('otb-calc');
    hook.drills = withBullet.map(d =>
      d.id === 'otb-calc' ? { ...d, confidence: 5, lastReviewed: Date.now(), reviewCount: 1 } : d
    );
    rerender(<BlunderDrillsTab initialDrillId="otb-calc" onConsumeInitialDrill={vi.fn()} />);
    expect(currentId()).toBe('otb-calc');
  });
});

describe('BlunderDrillsTab · tipo de error', () => {
  it('el drill visible muestra exactamente una etiqueta de tipo de error', () => {
    render(<BlunderDrillsTab />);
    const badge = screen.getByTestId('error-type-badge');
    expect(Object.values(ERROR_TYPE_LABELS)).toContain(badge.textContent);
  });

  it('el badge corresponde al drill que se está viendo', () => {
    render(<BlunderDrillsTab />);
    const expected: Record<string, string> = {
      'otb-mate': 'Mate permitido',
      'otb-calc': 'Error de cálculo o estrategia',
      'slow-hang': 'Pieza colgada',
      'blitz-open': 'Apertura',
      'bullet-calc': 'Error de cálculo o estrategia',
    };
    for (let i = 0; i < withBullet.length; i += 1) {
      expect(screen.getByTestId('error-type-badge')).toHaveTextContent(expected[currentId() as string]);
      fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }));
    }
  });

  it('la tabla resumen separa OTB, rápidas/clásicas y blitz, y deja bullet aparte', () => {
    render(<BlunderDrillsTab />);
    const table = within(screen.getByTestId('error-type-summary')).getByRole('table');
    const header = within(table).getAllByRole('columnheader').map(h => h.textContent);
    expect(header).toEqual([
      'Tipo de error',
      'OTB (n=2)',
      'Rápidas / clásicas (n=1)',
      'Blitz (n=1)',
      'Bullet (n=1)',
      'Total (sin bullet)',
    ]);
    const cells = (name: string) =>
      within(within(table).getByRole('row', { name: new RegExp(`^${name}`) }))
        .getAllByRole('cell')
        .map(c => c.textContent);
    // OTB, rápidas, blitz, bullet, total (sin bullet).
    expect(cells('Mate permitido')).toEqual(['1', '0', '0', '0', '1']);
    expect(cells('Pieza colgada')).toEqual(['0', '1', '0', '0', '1']);
    expect(cells('Apertura')).toEqual(['0', '0', '1', '0', '1']);
    expect(cells('Error de cálculo o estrategia')).toEqual(['1', '0', '0', '1', '1']);
    expect(cells('Total')).toEqual(['2', '1', '1', '1', '4']);
  });

  it('sin bullet no hay columna Bullet y lo aclara', () => {
    hook.drills = withoutBullet;
    render(<BlunderDrillsTab />);
    const summary = screen.getByTestId('error-type-summary');
    expect(within(summary).queryByRole('columnheader', { name: /Bullet/ })).toBeNull();
    expect(summary).toHaveTextContent('Sin partidas bullet');
  });

  it('el filtro "Tipo de error" cuenta por etiqueta y reconstruye la cola al cambiarlo', () => {
    render(<BlunderDrillsTab />);
    expect(counter()).toBe('ejercicio 1 de 5');
    const filter = screen.getByRole('tablist', { name: 'Filtro por tipo de error' });
    expect(within(filter).getAllByRole('tab').map(t => t.textContent)).toEqual([
      'Todos',
      'Mate permitido (1)',
      'Pieza colgada (1)',
      'Táctica permitida (0)',
      'Técnica de final (0)',
      'Apertura (1)',
      'Error de cálculo o estrategia (2)',
    ]);

    fireEvent.click(within(filter).getByRole('tab', { name: 'Pieza colgada (1)' }));
    expect(counter()).toBe('ejercicio 1 de 1');
    expect(currentId()).toBe('slow-hang');

    fireEvent.click(within(filter).getByRole('tab', { name: 'Error de cálculo o estrategia (2)' }));
    expect(counter()).toBe('ejercicio 1 de 2');

    fireEvent.click(within(filter).getByRole('tab', { name: 'Todos' }));
    expect(counter()).toBe('ejercicio 1 de 5');
  });

  it('responder un drill no reconstruye la cola ni salta de posición', () => {
    const { rerender } = render(<BlunderDrillsTab />);
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }));
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }));
    const before = { counter: counter(), id: currentId() };
    expect(before.counter).toBe('ejercicio 3 de 5');

    // Lo que hace `solve`: mismo drill con confianza nueva, en un array nuevo
    // (en "Para hoy" el drill dejaría de estar vencido).
    hook.drills = withBullet.map(d =>
      d.id === before.id ? { ...d, confidence: 5, lastReviewed: Date.now(), reviewCount: 1 } : d
    );
    rerender(<BlunderDrillsTab />);

    expect({ counter: counter(), id: currentId() }).toEqual(before);
  });
});

describe('BlunderDrillsTab · archivo de blitz viejo', () => {
  /** Posición distinta por `n`: dos reyes en columnas distintas. */
  const kingsFen = (n: number) => {
    const rank = (file: number, piece: string) =>
      `${file > 0 ? file : ''}${piece}${7 - file > 0 ? 7 - file : ''}`;
    return `${rank(Math.floor(n / 8) % 8, 'k')}/8/8/8/8/8/8/${rank(n % 8, 'K')} w - - 0 1`;
  };
  const day = (i: number) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
  /** 31 blitz de una sola vez: `blitz-0` es el más viejo y el único fuera de las últimas 30. */
  const blitz31 = Array.from({ length: 31 }, (_, i) =>
    make(`blitz-${i}`, { fenBefore: kingsFen(i), ply: 30 }, { source: 'lichess', speed: 'blitz', playedDate: day(i) })
  );
  const toggleName = /^Mostrar archivados de blitz \(\d+\)$/;

  beforeEach(() => {
    hook.drills = blitz31;
  });

  it('el blitz viejo de una sola vez queda oculto por defecto', () => {
    render(<BlunderDrillsTab />);
    expect(counter()).toBe('ejercicio 1 de 30');
    expect(screen.getByRole('switch', { name: 'Mostrar archivados de blitz (1)' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
    expect(currentId()).not.toBe('blitz-0');
    expect(screen.queryByText('Archivado · blitz viejo')).not.toBeInTheDocument();
  });

  it('al prender el toggle aparece en la cola con su badge', () => {
    render(<BlunderDrillsTab />);
    fireEvent.click(screen.getByRole('switch', { name: toggleName }));
    expect(screen.getByRole('switch', { name: toggleName })).toHaveAttribute('aria-checked', 'true');
    expect(counter()).toBe('ejercicio 1 de 31');
    expect(currentId()).toBe('blitz-0');
    expect(screen.getByText('Archivado · blitz viejo')).toBeInTheDocument();
    expect(window.localStorage.getItem('chess-dashboard-show-archived-blitz')).toBe('true');
  });

  it('un blitz sin archivar no lleva el badge, con el toggle prendido', () => {
    window.localStorage.setItem('chess-dashboard-show-archived-blitz', 'true');
    render(<BlunderDrillsTab />);
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente →' }));
    expect(currentId()).toBe('blitz-1');
    expect(screen.queryByText('Archivado · blitz viejo')).not.toBeInTheDocument();
  });

  it('archivar y prender el toggle no dispara ninguna escritura', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    render(<BlunderDrillsTab />);
    fireEvent.click(screen.getByRole('switch', { name: toggleName }));
    fireEvent.click(screen.getByRole('switch', { name: toggleName }));
    const writes = fetchSpy.mock.calls.filter(([, init]) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      return method === 'PUT' || method === 'DELETE';
    });
    expect(writes).toHaveLength(0);
    expect(hook.drills.every(d => (d as BlunderDrill).archived === false)).toBe(true);
    fetchSpy.mockRestore();
  });

  it('un concepto guardado con esa posición lo mantiene fuera del archivo', () => {
    hook.concepts = [{ exampleFens: [kingsFen(0).replace(' 0 1', ' 9 30')] }];
    render(<BlunderDrillsTab />);
    expect(counter()).toBe('ejercicio 1 de 31');
    expect(screen.getByRole('switch', { name: 'Mostrar archivados de blitz (0)' })).toBeInTheDocument();
  });

  it('si los conceptos cargan después de los drills, la cola se reconstruye con el drill protegido', () => {
    const protectedFen = kingsFen(0).replace(' 0 1', ' 9 30');
    hook.conceptsLoading = true;
    const { rerender } = render(<BlunderDrillsTab />);
    // Mientras cargan no se archiva nada: ni oculto transitorio ni falso archivado.
    expect(counter()).toBe('ejercicio 1 de 31');

    hook.concepts = [{ exampleFens: [protectedFen] }];
    hook.conceptsLoading = false;
    rerender(<BlunderDrillsTab />);

    expect(counter()).toBe('ejercicio 1 de 31');
    expect(screen.getByRole('switch', { name: 'Mostrar archivados de blitz (0)' })).toBeInTheDocument();
  });

  it('si los conceptos terminan de cargar sin proteger nada, la cola se reconstruye y archiva', () => {
    hook.conceptsLoading = true;
    const { rerender } = render(<BlunderDrillsTab />);
    expect(counter()).toBe('ejercicio 1 de 31');

    hook.conceptsLoading = false;
    rerender(<BlunderDrillsTab />);

    // Sin la dependencia en `conceptsLoading` la cola quedaba en 31 con el contador en (1).
    expect(counter()).toBe('ejercicio 1 de 30');
    expect(screen.getByRole('switch', { name: 'Mostrar archivados de blitz (1)' })).toBeInTheDocument();
  });
});
