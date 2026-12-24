import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import WoodpeckerSetBuilder, { type FrozenSetDraft } from './WoodpeckerSetBuilder';
import { ERROR_TYPE_LABELS } from '../../../utils/errorType';
import { defaultSetName } from '../../../utils/woodpecker';
import { lichessGame, makeBlunder, makeEndgame, many } from '../../../utils/__fixtures__/woodpeckerDrills';
import type { BlunderDrill } from '../../../types/blunders';
import type { EndgameDrill } from '../../../types/endgames';

const NOW = new Date(2026, 11, 24, 12).getTime();

interface SetupOptions {
  blunders?: BlunderDrill[];
  endgames?: EndgameDrill[];
  archivedIds?: Set<string>;
  loading?: boolean;
}

const setup = ({ blunders = [], endgames = [], archivedIds = new Set<string>(), loading }: SetupOptions = {}) => {
  const onFreeze = vi.fn<(draft: FrozenSetDraft) => void>();
  const utils = render(
    <WoodpeckerSetBuilder
      blunders={blunders}
      endgames={endgames}
      concepts={[]}
      archivedIds={archivedIds}
      errorTypeOf={() => 'calculation_or_strategy'}
      dayKey="2026-12-24"
      now={NOW}
      loading={loading}
      onFreeze={onFreeze}
    />
  );
  return { onFreeze, ...utils };
};

const group = (name: string) => within(screen.getByRole('group', { name }));
const count = () => screen.getByTestId('woodpecker-count');

describe('WoodpeckerSetBuilder', () => {
  it('ofrece tamaños 40, 60 (por defecto), 80 y 100 y los filtros de contenido, origen, fase y tipo de error', () => {
    setup({ blunders: many(5, makeBlunder) });

    for (const n of ['40', '60', '80', '100']) {
      expect(group('Tamaño').getByRole('button', { name: n })).toBeInTheDocument();
    }
    expect(group('Tamaño').getByRole('button', { name: '60' })).toHaveAttribute('aria-pressed', 'true');
    expect(group('Tamaño').getByRole('button', { name: '40' })).toHaveAttribute('aria-pressed', 'false');

    for (const label of ['Táctica', 'Finales', 'Mixto']) {
      expect(group('Contenido').getByRole('button', { name: label })).toBeInTheDocument();
    }
    expect(group('Contenido').getByRole('button', { name: 'Mixto' })).toHaveAttribute('aria-pressed', 'true');

    // Los cuatro orígenes arrancan prendidos.
    for (const label of ['OTB', 'Rápidas / clásicas', 'Blitz no archivado', 'Guardadas a mano']) {
      expect(group('Origen').getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
    }
    for (const label of ['Apertura', 'Medio juego', 'Final']) {
      expect(group('Fase').getByRole('button', { name: label })).toBeInTheDocument();
    }
    for (const label of [
      'Mate permitido',
      'Pieza colgada',
      'Táctica permitida',
      'Técnica de final',
      ERROR_TYPE_LABELS.opening,
      'Error de cálculo o estrategia',
    ]) {
      expect(group('Tipo de error').getByRole('button', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Repetidas primero' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Incluir archivados de blitz' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('no ofrece ningún filtro por largo de la solución', () => {
    setup({ blunders: many(5, makeBlunder) });
    expect(screen.queryByText(/largo|longitud|jugadas de la solución/i)).toBeNull();
  });

  it('muestra «Hay N posiciones que cumplen» con el N real', () => {
    setup({ blunders: many(10, makeBlunder), endgames: many(3, makeEndgame) });
    expect(count()).toHaveTextContent('Hay 13 posiciones que cumplen');
  });

  it('si N es menor que el tamaño, avisa «Tu set queda con N de T posiciones»', () => {
    setup({ blunders: many(10, makeBlunder), endgames: many(3, makeEndgame) });
    expect(screen.getByTestId('woodpecker-shortfall')).toHaveTextContent('Tu set queda con 13 de 60 posiciones');

    fireEvent.click(group('Tamaño').getByRole('button', { name: '40' }));
    expect(screen.getByTestId('woodpecker-shortfall')).toHaveTextContent('Tu set queda con 13 de 40 posiciones');
  });

  it('sin faltante no muestra el aviso', () => {
    setup({ blunders: many(100, makeBlunder), endgames: many(60, makeEndgame) });
    expect(screen.queryByTestId('woodpecker-shortfall')).toBeNull();
    expect(screen.getByText(/Vista previa · 60 posiciones/)).toBeInTheDocument();
  });

  it('no cuenta bullet, «solo motor» ni blitz archivados, salvo que se prenda «Incluir archivados de blitz»', () => {
    const blunders = [
      makeBlunder(1),
      makeBlunder(2),
      makeBlunder(3),
      makeBlunder(4, { game: lichessGame('bullet') }),
      makeBlunder(5, { maiaPolicy: 0.01 }),
      makeBlunder(6, { game: lichessGame('blitz') }),
    ];
    setup({ blunders, archivedIds: new Set(['b6']) });
    expect(count()).toHaveTextContent('Hay 3 posiciones que cumplen');

    fireEvent.click(screen.getByRole('button', { name: 'Incluir archivados de blitz' }));
    expect(count()).toHaveTextContent('Hay 4 posiciones que cumplen');
  });

  it('los chips de contenido, origen y fase cambian el conteo', () => {
    const blunders = [
      makeBlunder(1, { ply: 10 }),
      makeBlunder(2, { ply: 40 }),
      makeBlunder(3, { game: lichessGame('blitz') }),
    ];
    setup({ blunders, endgames: many(2, makeEndgame) });
    expect(count()).toHaveTextContent('Hay 5 posiciones');

    fireEvent.click(group('Contenido').getByRole('button', { name: 'Finales' }));
    expect(count()).toHaveTextContent('Hay 2 posiciones');

    fireEvent.click(group('Contenido').getByRole('button', { name: 'Táctica' }));
    expect(count()).toHaveTextContent('Hay 3 posiciones');

    fireEvent.click(group('Origen').getByRole('button', { name: 'Blitz no archivado' }));
    expect(count()).toHaveTextContent('Hay 2 posiciones');

    fireEvent.click(group('Fase').getByRole('button', { name: 'Apertura' }));
    expect(count()).toHaveTextContent('Hay 1 posición que cumple');
  });

  it('el tipo de error solo aplica a táctica: con «Finales» los chips quedan deshabilitados', () => {
    setup({ blunders: many(3, makeBlunder), endgames: many(3, makeEndgame) });
    expect(group('Tipo de error').getByRole('button', { name: 'Mate permitido' })).toBeEnabled();
    fireEvent.click(group('Contenido').getByRole('button', { name: 'Finales' }));
    expect(group('Tipo de error').getByRole('button', { name: 'Mate permitido' })).toBeDisabled();
  });

  it('siempre deja al menos un origen prendido', () => {
    setup({ blunders: many(3, makeBlunder) });
    for (const label of ['OTB', 'Rápidas / clásicas', 'Blitz no archivado']) {
      fireEvent.click(group('Origen').getByRole('button', { name: label }));
    }
    fireEvent.click(group('Origen').getByRole('button', { name: 'Guardadas a mano' }));
    expect(group('Origen').getByRole('button', { name: 'Guardadas a mano' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('la vista previa deja sacar una posición y «Volver a armar» la devuelve', () => {
    setup({ blunders: many(5, makeBlunder) });
    fireEvent.click(group('Contenido').getByRole('button', { name: 'Táctica' }));
    const rows = () => within(screen.getByTestId('woodpecker-preview')).getAllByRole('listitem');
    expect(rows()).toHaveLength(5);

    fireEvent.click(screen.getByRole('button', { name: 'Quitar posición 2' }));
    expect(rows()).toHaveLength(4);
    expect(screen.getByText(/Vista previa · 4 posiciones/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Volver a armar' }));
    expect(rows()).toHaveLength(5);
  });

  it('«Congelar set» entrega la lista ordenada sin las posiciones quitadas, con nombre y filtros', () => {
    const blunders = many(5, makeBlunder);
    const first = setup({ blunders });
    fireEvent.click(group('Contenido').getByRole('button', { name: 'Táctica' }));
    fireEvent.click(screen.getByRole('button', { name: 'Congelar set' }));
    const full = first.onFreeze.mock.calls[0][0];
    expect(full.items).toHaveLength(5);
    first.unmount();

    const second = setup({ blunders });
    fireEvent.click(group('Contenido').getByRole('button', { name: 'Táctica' }));
    fireEvent.click(screen.getByRole('button', { name: 'Quitar posición 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Congelar set' }));
    const trimmed = second.onFreeze.mock.calls[0][0];

    expect(trimmed.items).toEqual([full.items[0], ...full.items.slice(2)]);
    expect(trimmed.name).toBe(defaultSetName(NOW));
    expect(trimmed.filters).toMatchObject({ size: 60, content: 'tactics', repeatedFirst: true });
  });

  it('usa el nombre que escribe Lucas', () => {
    const { onFreeze } = setup({ blunders: many(3, makeBlunder) });
    fireEvent.change(screen.getByLabelText('Nombre del set'), { target: { value: '  Finales de torre  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Congelar set' }));
    expect(onFreeze.mock.calls[0][0].name).toBe('Finales de torre');
  });

  it('sin posiciones que cumplan no se puede congelar', () => {
    const { onFreeze } = setup();
    expect(count()).toHaveTextContent('Hay 0 posiciones que cumplen');
    const freeze = screen.getByRole('button', { name: 'Congelar set' });
    expect(freeze).toBeDisabled();
    fireEvent.click(freeze);
    expect(onFreeze).not.toHaveBeenCalled();
  });

  it('mientras carga no muestra un conteo falso ni deja congelar', () => {
    setup({ blunders: many(3, makeBlunder), loading: true });
    expect(count()).toHaveTextContent('Cargando posiciones…');
    expect(screen.getByRole('button', { name: 'Congelar set' })).toBeDisabled();
  });
});
