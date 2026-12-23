import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import BlockSummary from './BlockSummary';

const base = { total: 10, solved: 8, firstTryCorrect: 6, avgSeconds: 45, totalSeconds: 600, topMissedTypes: [] };

describe('BlockSummary', () => {
  it('muestra resueltos, porcentaje a la primera, promedio y total', () => {
    render(<BlockSummary summary={base} onRestart={() => {}} />);
    expect(screen.getByText('8 / 10')).toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('0:45')).toBeInTheDocument();
    expect(screen.getByText('10:00')).toBeInTheDocument();
    expect(screen.getByText('Sin fallos en este bloque')).toBeInTheDocument();
  });

  it('sin resueltos ni tiempos dice «sin dato»', () => {
    render(
      <BlockSummary summary={{ ...base, solved: 0, firstTryCorrect: 0, avgSeconds: null }} onRestart={() => {}} />
    );
    expect(screen.getAllByText('sin dato')).toHaveLength(2);
  });

  it('lista los tipos fallados con n y vuelve al inicio', () => {
    const onRestart = vi.fn();
    render(
      <BlockSummary
        summary={{ ...base, topMissedTypes: [{ key: 'endgame', label: 'Finales', count: 3 }] }}
        onRestart={onRestart}
      />
    );
    expect(screen.getByText('Finales')).toBeInTheDocument();
    expect(screen.getByText('n = 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Volver al inicio del bloque' }));
    expect(onRestart).toHaveBeenCalled();
  });
});
