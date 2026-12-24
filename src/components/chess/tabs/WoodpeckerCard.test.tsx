import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import WoodpeckerCard from './WoodpeckerCard';
import { BLOCK_HISTORY_KEY, todayDayKey } from '../../../utils/dailyBlock';
import {
  DEFAULT_WOODPECKER_FILTERS,
  WOODPECKER_ACTIVE_KEY,
  WOODPECKER_SESSION_KEY,
  WOODPECKER_SETS_KEY,
  loadWoodpeckerSets,
  recordWoodpeckerResult,
  saveActiveSetId,
  saveWoodpeckerSession,
  saveWoodpeckerSets,
  startNextCycle,
  type WoodpeckerSet,
} from '../../../utils/woodpecker';

const frozen = (n: number, over: Partial<WoodpeckerSet> = {}): WoodpeckerSet => ({
  id: 'set-1',
  name: 'Mi set',
  createdAt: 1,
  filters: { ...DEFAULT_WOODPECKER_FILTERS, origins: [...DEFAULT_WOODPECKER_FILTERS.origins] },
  items: Array.from({ length: n }, (_, i) => ({ kind: 'blunder' as const, id: `b${i}` })),
  cycles: [],
  ...over,
});

const seed = (set: WoodpeckerSet) => {
  saveWoodpeckerSets([set]);
  saveActiveSetId(set.id);
};

/** Un ciclo con las primeras `done` posiciones respondidas. */
const withProgress = (set: WoodpeckerSet, done: number, seconds = 30): WoodpeckerSet => {
  let next = startNextCycle(set, 1_000);
  for (let i = 0; i < done; i += 1) {
    next = recordWoodpeckerResult(next, { kind: 'blunder', id: `b${i}`, outcome: i % 4 === 3 ? 'wrong' : 'correct', seconds }, 2_000 + i);
  }
  return next;
};

const renderCard = () => {
  const onNavigate = vi.fn();
  render(<WoodpeckerCard onNavigate={onNavigate} />);
  return onNavigate;
};

beforeEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('WoodpeckerCard', () => {
  it('sin set activo ofrece «Armar mi set»', () => {
    const onNavigate = renderCard();
    expect(screen.getByRole('heading', { name: 'Woodpecker' })).toBeInTheDocument();
    expect(screen.getByText('Repetí un set fijo de tus errores en ciclos cada vez más rápidos')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Armar mi set' }));
    expect(onNavigate).toHaveBeenCalledWith('woodpecker-set');
    expect(screen.queryByRole('button', { name: /Seguir ciclo/ })).toBeNull();
  });

  it('con set activo muestra nombre, «Ciclo N», progreso y los tres accesos', () => {
    seed(withProgress(frozen(40), 18));
    const onNavigate = renderCard();

    expect(screen.getByText('Mi set')).toBeInTheDocument();
    expect(screen.getByTestId('woodpecker-cycle')).toHaveTextContent('Ciclo 1');
    expect(screen.getByTestId('woodpecker-progress')).toHaveTextContent('18 / 40 posiciones');

    fireEvent.click(screen.getByRole('button', { name: 'Seguir ciclo 1' }));
    expect(onNavigate).toHaveBeenLastCalledWith('woodpecker-sesion');
    fireEvent.click(screen.getByRole('button', { name: 'Ver ciclos' }));
    expect(onNavigate).toHaveBeenLastCalledWith('woodpecker');
    fireEvent.click(screen.getByRole('button', { name: 'Armar set nuevo' }));
    expect(onNavigate).toHaveBeenLastCalledWith('woodpecker-set');
  });

  it('un set recién congelado dice «Ciclo 1» y «0 / N»', () => {
    seed(frozen(40));
    renderCard();
    expect(screen.getByTestId('woodpecker-cycle')).toHaveTextContent('Ciclo 1');
    expect(screen.getByTestId('woodpecker-progress')).toHaveTextContent('0 / 40 posiciones');
    expect(screen.getByRole('button', { name: 'Seguir ciclo 1' })).toBeInTheDocument();
  });

  it('con una sesión Woodpecker a medias de hoy ofrece «Retomar Woodpecker»', () => {
    seed(withProgress(frozen(40), 3));
    saveWoodpeckerSession({
      setId: 'set-1',
      cycleNumber: 1,
      dayKey: todayDayKey(),
      startIndex: 0,
      currentIndex: 3,
      startedAt: 1,
      itemRefs: [{ kind: 'blunder', id: 'b0' }, { kind: 'blunder', id: 'b1' }, { kind: 'blunder', id: 'b2' }, { kind: 'blunder', id: 'b3' }],
      results: [],
    });
    renderCard();
    expect(screen.getByRole('button', { name: 'Retomar Woodpecker' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Seguir ciclo/ })).toBeNull();
  });

  it('una sesión de otro día no cuenta como a medias', () => {
    seed(withProgress(frozen(40), 3));
    saveWoodpeckerSession({
      setId: 'set-1',
      cycleNumber: 1,
      dayKey: '2020-01-01',
      startIndex: 0,
      currentIndex: 1,
      startedAt: 1,
      itemRefs: [{ kind: 'blunder', id: 'b0' }, { kind: 'blunder', id: 'b1' }],
      results: [],
    });
    renderCard();
    expect(screen.getByRole('button', { name: 'Seguir ciclo 1' })).toBeInTheDocument();
    expect(window.localStorage.getItem(WOODPECKER_SESSION_KEY)).toBeNull();
  });

  it('avisa sin bloquear si hoy ya se hizo el bloque de hoy', () => {
    seed(withProgress(frozen(40), 3));
    window.localStorage.setItem(
      BLOCK_HISTORY_KEY,
      JSON.stringify([
        { dayKey: todayDayKey(), finishedAt: Date.now(), total: 18, solved: 18, firstTryCorrect: 12, avgSeconds: 60, totalSeconds: 1000, topMissedTypes: [] },
      ])
    );
    const onNavigate = renderCard();
    expect(screen.getByRole('status')).toHaveTextContent('Hoy ya hiciste el bloque de hoy');
    // No bloquea: el botón sigue habilitado y navega.
    const go = screen.getByRole('button', { name: 'Seguir ciclo 1' });
    expect(go).toBeEnabled();
    fireEvent.click(go);
    expect(onNavigate).toHaveBeenCalledWith('woodpecker-sesion');
  });

  it('sin bloque hecho hoy no muestra el aviso', () => {
    seed(withProgress(frozen(40), 3));
    window.localStorage.setItem(
      BLOCK_HISTORY_KEY,
      JSON.stringify([
        { dayKey: '2020-01-01', finishedAt: Date.now(), total: 18, solved: 18, firstTryCorrect: 12, avgSeconds: 60, totalSeconds: 1000, topMissedTypes: [] },
      ])
    );
    renderCard();
    expect(screen.queryByText(/ya hiciste el bloque/)).toBeNull();
  });

  it('al terminar un ciclo muestra el resumen y «Arrancar ciclo 2», que no arranca solo', () => {
    seed(withProgress(frozen(4), 4, 60));
    const onNavigate = renderCard();

    const finished = screen.getByTestId('woodpecker-finished');
    expect(finished).toHaveTextContent('Ciclo 1 terminado');
    expect(finished).toHaveTextContent('4 / 4 resueltos');
    expect(finished).toHaveTextContent('75 % de acierto');
    expect(finished).toHaveTextContent('4 min');
    expect(finished).toHaveTextContent('sin ciclo anterior');
    // Sin arrancar nada hasta que se toque el botón.
    expect(loadWoodpeckerSets()[0].cycles).toHaveLength(1);
    expect(onNavigate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Arrancar ciclo 2' }));
    const cycles = loadWoodpeckerSets()[0].cycles;
    expect(cycles).toHaveLength(2);
    expect(cycles[1]).toMatchObject({ number: 2, results: [] });
    expect(onNavigate).toHaveBeenCalledWith('woodpecker-sesion');
  });

  it('el ciclo 2 en curso muestra su número y su progreso', () => {
    let set = withProgress(frozen(4), 4);
    set = startNextCycle(set, 9_000);
    set = recordWoodpeckerResult(set, { kind: 'blunder', id: 'b0', outcome: 'correct', seconds: 10 }, 9_100);
    seed(set);
    renderCard();
    expect(screen.getByTestId('woodpecker-cycle')).toHaveTextContent('Ciclo 2');
    expect(screen.getByTestId('woodpecker-progress')).toHaveTextContent('1 / 4 posiciones');
    expect(screen.getByRole('button', { name: 'Seguir ciclo 2' })).toBeInTheDocument();
  });

  it('un set archivado no cuenta como activo', () => {
    seed(frozen(10, { archivedAt: 5 }));
    renderCard();
    expect(screen.getByRole('button', { name: 'Armar mi set' })).toBeInTheDocument();
  });

  it('con localStorage corrupto no se rompe y ofrece armar un set', () => {
    window.localStorage.setItem(WOODPECKER_SETS_KEY, '{{no json');
    window.localStorage.setItem(WOODPECKER_ACTIVE_KEY, '[[');
    window.localStorage.setItem(WOODPECKER_SESSION_KEY, 'x');
    window.localStorage.setItem(BLOCK_HISTORY_KEY, 'tampoco');
    renderCard();
    expect(screen.getByRole('button', { name: 'Armar mi set' })).toBeInTheDocument();
  });

  it('si localStorage falla, igual se dibuja', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    renderCard();
    expect(screen.getByRole('button', { name: 'Armar mi set' })).toBeInTheDocument();
  });
});
