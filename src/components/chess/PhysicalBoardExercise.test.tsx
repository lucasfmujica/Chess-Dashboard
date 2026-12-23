import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PhysicalBoardExercise from './PhysicalBoardExercise';

const post = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ postTrainingAttempts: post }));
vi.mock('react-chessboard', () => ({ Chessboard: () => <div data-testid="board" /> }));

const FEN = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

const setup = (props: Partial<React.ComponentProps<typeof PhysicalBoardExercise>> = {}) => {
  const onRecord = vi.fn();
  const onReveal = vi.fn();
  const onNext = vi.fn();
  render(
    <PhysicalBoardExercise
      fen={FEN}
      orientation="white"
      resetKey="x"
      bestMoveUci="g1f3"
      playedSan="Qh5"
      errorTypeLabel="Pieza colgada"
      onRecord={onRecord}
      onReveal={onReveal}
      onNext={onNext}
      {...props}
    />
  );
  return { onRecord, onReveal, onNext };
};

describe('PhysicalBoardExercise', () => {
  beforeEach(() => {
    post.mockReset();
    post.mockResolvedValue([]);
  });

  it('antes de revelar no delata nada y muestra turno y preguntas', () => {
    setup({ previousMoveSan: 'e5' });
    expect(screen.getByText('Juegan blancas')).toBeInTheDocument();
    expect(screen.getByText(/¿Qué amenaza el rival\?/)).toBeInTheDocument();
    expect(screen.getByText('e5')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copiar FEN' })).toBeInTheDocument();
    for (const leak of ['Nf3', 'Qh5', 'Pieza colgada']) expect(screen.queryByText(leak)).toBeNull();
    expect(screen.queryByRole('button', { name: 'La encontré' })).toBeNull();
  });

  it('sin jugada previa muestra el FEN', () => {
    setup({ previousMoveSan: null });
    expect(screen.queryByText(/Última jugada/)).toBeNull();
    expect(screen.getByText(FEN)).toBeInTheDocument();
  });

  it('copia el FEN con confirmación', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar FEN' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'FEN copiado' })).toBeInTheDocument());
    expect(writeText).toHaveBeenCalledWith(FEN);
  });

  it('al revelar muestra la solución en SAN y llama onReveal', () => {
    const { onReveal } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    expect(onReveal).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Nf3')).toBeInTheDocument();
    expect(screen.getByText('Qh5')).toBeInTheDocument();
    expect(screen.getByText('Pieza colgada')).toBeInTheDocument();
  });

  it('muestra las alternativas válidas y el plan', () => {
    setup({ acceptedUci: ['g1f3', 'b1c3'], bestMoveUci: undefined, plan: 'Desarrollar rápido' });
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    expect(screen.getByText(/Alternativas válidas/)).toHaveTextContent('Nc3');
    expect(screen.getByText('Desarrollar rápido')).toBeInTheDocument();
  });

  it('«La encontré» registra de inmediato, con la confianza elegida, una sola vez', () => {
    const { onRecord, onNext } = setup({ showCandidateQuestion: true });
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    fireEvent.click(screen.getByRole('button', { name: '4' }));
    fireEvent.click(screen.getByRole('button', { name: 'La encontré' }));
    expect(onRecord).toHaveBeenCalledTimes(1);
    expect(onRecord).toHaveBeenCalledWith({ correct: true, confidence: 4 });
    expect(screen.queryByRole('button', { name: 'La encontré' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('tocar la confianza elegida la desmarca', () => {
    const { onRecord } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: 'La encontré' }));
    expect(onRecord).toHaveBeenCalledWith({ correct: true });
  });

  it('«La fallé» pregunta por la lista de candidatas y registra candidateMiss', async () => {
    const { onRecord } = setup({ showCandidateQuestion: true, itemId: 'd1' });
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    fireEvent.click(screen.getByRole('button', { name: 'La fallé' }));
    expect(onRecord).not.toHaveBeenCalled();
    expect(screen.getByText('¿La jugada correcta estaba en tu lista?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'No, ni se me ocurrió' }));
    await waitFor(() => expect(onRecord).toHaveBeenCalledWith({ correct: false, candidateMiss: 'unseen' }));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0][0]).toMatchObject({ itemKind: 'blunder', itemId: 'd1', correct: false, candidateMiss: true });
    expect(post.mock.calls[0][0][0]).not.toHaveProperty('sessionId');
  });

  it('«La fallé» sin pregunta de candidatas registra en un toque y no escribe intentos', () => {
    const { onRecord } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    fireEvent.click(screen.getByRole('button', { name: 'La fallé' }));
    expect(onRecord).toHaveBeenCalledWith({ correct: false });
    expect(post).not.toHaveBeenCalled();
  });

  it('muestra el replay de finales solo al revelar', () => {
    setup({ endgameReplay: <div>replay-real</div> });
    expect(screen.queryByText('replay-real')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    expect(screen.getByText('replay-real')).toBeInTheDocument();
  });

  it('un acierto con itemId no escribe fila de intento', () => {
    const { onRecord } = setup({ showCandidateQuestion: true, itemId: 'd1' });
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    fireEvent.click(screen.getByRole('button', { name: 'La encontré' }));
    expect(onRecord).toHaveBeenCalledWith({ correct: true });
    expect(post).not.toHaveBeenCalled();
  });

  it('registra en el SRS antes de postear y antes de que termine el POST', async () => {
    let release: () => void = () => {};
    const order: string[] = [];
    post.mockImplementationOnce(() => {
      order.push('post');
      return new Promise<void>(r => (release = r));
    });
    const onRecord = vi.fn(() => {
      order.push('record');
    });
    setup({ showCandidateQuestion: true, itemId: 'd1', onRecord });
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    fireEvent.click(screen.getByRole('button', { name: 'La fallé' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sí, la descarté' }));
    expect(order).toEqual(['record', 'post']);
    // «Siguiente» ya está disponible mientras el POST sigue pendiente.
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeInTheDocument();
    release();
  });

  it('sin selector de confianza muestra el ajuste automático y no envía confianza', () => {
    const { onRecord } = setup({ showConfidencePicker: false });
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar solución' }));
    expect(screen.queryByRole('button', { name: '3' })).toBeNull();
    expect(screen.getByText(/ajuste automático/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'La encontré' }));
    expect(onRecord).toHaveBeenCalledWith({ correct: true });
  });
});
