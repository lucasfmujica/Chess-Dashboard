import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import type { CriticalMomentMarker } from '../../utils/criticalMoments';

// jsdom no mide el layout: ResponsiveContainer recibe un tamaño fijo para que recharts dibuje.
vi.mock('recharts', async () => {
  const actual = await vi.importActual<typeof import('recharts')>('recharts');
  const { cloneElement } = await import('react');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactElement<Record<string, unknown>> }) =>
      cloneElement(children, { width: 600, height: 120 }),
  };
});

import EvalGraph, { plyFromChartClick } from './EvalGraph';

const EVALS = [0, 20, 60, 40, -180, -200, -420, -390, -400, -410, -9500];

const marker = (over: Partial<CriticalMomentMarker>): CriticalMomentMarker => ({
  ply: 4,
  moveLabel: '2...Nc6',
  kind: 'own_error',
  quality: 'mistake',
  evalCp: -180,
  qualitativeLabel: 'Error',
  ...over,
});

const MARKERS: CriticalMomentMarker[] = [
  marker({ ply: 4, moveLabel: '2...Nc6', kind: 'worst', worstRank: 1, quality: 'blunder', qualitativeLabel: 'Error grave' }),
  marker({ ply: 6, moveLabel: '3...a6', kind: 'own_error' }),
  marker({ ply: 8, moveLabel: '4...Nf6', kind: 'opponent_blunder', quality: 'blunder', qualitativeLabel: 'Error grave' }),
];

const renderGraph = (props: Partial<React.ComponentProps<typeof EvalGraph>> = {}) => {
  const onSelect = vi.fn();
  const onSelectMarker = vi.fn();
  render(
    <EvalGraph evals={EVALS} ply={0} side="B" onSelect={onSelect} onSelectMarker={onSelectMarker} {...props} />
  );
  return { onSelect, onSelectMarker };
};

describe('EvalGraph sin marcadores', () => {
  it('se comporta como siempre: curva, sin chips ni interruptor', () => {
    renderGraph();
    expect(screen.getByRole('region', { name: 'Curva de evaluación' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Momentos críticos' })).toBeNull();
    expect(screen.queryByLabelText('Mostrar blunders del rival')).toBeNull();
  });

  it('un clic sobre la curva lleva a esa jugada, y fuera de ella no hace nada', () => {
    expect(plyFromChartClick({ activeLabel: 7 })).toBe(7);
    expect(plyFromChartClick({ activeLabel: '12' })).toBe(12);
    expect(plyFromChartClick({ activeLabel: 0 })).toBe(0);
    expect(plyFromChartClick({})).toBeUndefined();
    expect(plyFromChartClick(null)).toBeUndefined();
  });
});

describe('EvalGraph con marcadores', () => {
  it('dibuja los puntos propios y oculta los del rival por defecto', () => {
    renderGraph({ markers: MARKERS });
    expect(screen.getByTestId('eval-marker-4')).toHaveAttribute('data-marker-kind', 'worst');
    expect(screen.getByTestId('eval-marker-6')).toHaveAttribute('data-marker-kind', 'own_error');
    expect(screen.queryByTestId('eval-marker-8')).toBeNull();
  });

  it('el peor error lleva su número', () => {
    renderGraph({ markers: MARKERS });
    expect(screen.getByTestId('eval-marker-4')).toHaveTextContent('1');
  });

  it('con showOpponentBlunders aparece el punto hueco del rival', () => {
    renderGraph({ markers: MARKERS, showOpponentBlunders: true });
    expect(screen.getByTestId('eval-marker-8')).toHaveAttribute('data-marker-kind', 'opponent_blunder');
  });

  it('tocar un punto llama onSelectMarker y onSelect con su ply', () => {
    const { onSelect, onSelectMarker } = renderGraph({ markers: MARKERS });
    fireEvent.click(screen.getByTestId('eval-marker-6'));
    expect(onSelectMarker).toHaveBeenCalledWith(MARKERS[1]);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(6);
  });

  it('los puntos tienen aria-label con la jugada y la etiqueta cualitativa, sin cifras de evaluación', () => {
    renderGraph({ markers: MARKERS });
    const dot = screen.getByTestId('eval-marker-4');
    expect(dot).toHaveAttribute('aria-label', '2...Nc6, Error grave, peor error 1');
    expect(screen.getByTestId('eval-marker-6')).toHaveAttribute('aria-label', '3...a6, Error, error propio');
  });

  it('los chips salen en orden de partida, son botones y no muestran eval', () => {
    renderGraph({ markers: MARKERS });
    const chips = screen.getByRole('group', { name: 'Momentos críticos' }).querySelectorAll('button');
    expect(Array.from(chips).map(c => c.textContent)).toEqual(['2...Nc6 · Peor error 1', '3...a6 · Error']);
    expect(chips[0]).toHaveAttribute('aria-label', '2...Nc6, Error grave, peor error 1');
  });

  it('tocar un chip salta a esa jugada', () => {
    const { onSelect, onSelectMarker } = renderGraph({ markers: MARKERS });
    // El punto SVG comparte aria-label con el chip: se acota a la fila de chips.
    const chips = within(screen.getByRole('group', { name: 'Momentos críticos' }));
    fireEvent.click(chips.getByRole('button', { name: '2...Nc6, Error grave, peor error 1' }));
    expect(onSelectMarker).toHaveBeenCalledWith(MARKERS[0]);
    expect(onSelect).toHaveBeenCalledWith(4);
  });

  it('el chip es alcanzable con teclado (botón nativo, sin tabindex negativo)', () => {
    renderGraph({ markers: MARKERS });
    const chip = within(screen.getByRole('group', { name: 'Momentos críticos' })).getByRole('button', {
      name: '3...a6, Error, error propio',
    });
    chip.focus();
    expect(chip).toHaveFocus();
    expect(chip.getAttribute('tabindex')).toBeNull();
  });

  it('al estar en un punto, el texto de abajo dice la jugada y la etiqueta, sin números', () => {
    renderGraph({ markers: MARKERS, ply: 4 });
    const caption = screen.getByTestId('eval-marker-caption');
    expect(caption).toHaveTextContent('2...Nc6 · Error grave · Ventaja clara');
    expect(caption.textContent).not.toMatch(/[+-]?\d+\.\d/);
  });

  it('fuera de un punto el texto de abajo queda vacío', () => {
    renderGraph({ markers: MARKERS, ply: 5 });
    expect(screen.getByTestId('eval-marker-caption')).toBeEmptyDOMElement();
  });

  it('por defecto la gráfica no muestra ningún número de evaluación', () => {
    const { container } = render(
      <EvalGraph evals={EVALS} ply={4} side="B" onSelect={vi.fn()} markers={MARKERS} />
    );
    const visible = container.textContent ?? '';
    // Ni «+1.2» ni centipeones: solo texto y el número de orden del peor error.
    expect(visible).not.toMatch(/[+-]\d+\.\d/);
    expect(visible).not.toMatch(/\d{3,}|[+-]\d/);
  });
});

describe('EvalGraph, interruptor del rival', () => {
  it('aparece solo si hay marcadores y un handler, apagado por defecto', () => {
    const onToggle = vi.fn();
    renderGraph({ markers: MARKERS, onToggleOpponentBlunders: onToggle });
    const toggle = screen.getByLabelText('Mostrar blunders del rival') as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('sin marcadores (PGN pegado, blitz) no hay interruptor', () => {
    renderGraph({ markers: undefined, onToggleOpponentBlunders: vi.fn() });
    expect(screen.queryByLabelText('Mostrar blunders del rival')).toBeNull();
  });
});

describe('EvalGraph compacta', () => {
  it('omite la leyenda larga', () => {
    renderGraph({ compact: true });
    expect(screen.queryByText(/tocá para ir a la jugada/)).toBeNull();
  });
});
