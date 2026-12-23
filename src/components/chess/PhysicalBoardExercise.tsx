import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Chessboard } from 'react-chessboard';
import { boardSquareStyles } from './boardTheme';
import BoardFrame from './BoardFrame';
import { postTrainingAttempts } from '../../api/client';
import { Badge, Button } from '../ui';
import { uciToSan } from '../../utils/repeatedMistakes';

/**
 * Un ejercicio para jugar en un tablero físico (Chessnut): la pantalla solo
 * muestra la posición, de quién es el turno y las tres preguntas; la jugada se
 * piensa y se mueve en el tablero. Hasta «Mostrar solución» no hay evaluación,
 * flechas, mejor jugada ni etiquetas que delaten nada.
 *
 * No habla con Bluetooth ni corre el motor: el registro es manual, en uno o dos
 * toques (la pregunta de candidatas solo aparece al fallar).
 */

export interface PhysicalBoardResult {
  correct: boolean;
  confidence?: number;
  candidateMiss?: 'discarded' | 'unseen';
}

interface PhysicalBoardExerciseProps {
  fen: string;
  orientation: 'white' | 'black';
  /** Remonta el ejercicio para otra posición. */
  resetKey: string;
  /** «Ejercicio 3 de 18» o «Cálculo»; nunca la solución. */
  exerciseLabel?: string;
  /** Jugada que llevó a la posición, si se pudo reconstruir; si no, solo se copia el FEN. */
  previousMoveSan?: string | null;
  bestMoveUci?: string;
  /** Conversión: la primera es la mejor y el resto, alternativas válidas. */
  acceptedUci?: string[];
  plan?: string;
  /** Jugada de la partida; solo después de revelar. */
  playedSan?: string;
  /** Etiqueta del tipo de error; solo después de revelar. */
  errorTypeLabel?: string;
  /** Finales: la continuación real de la partida, solo después de revelar. */
  endgameReplay?: ReactNode;
  showCandidateQuestion?: boolean;
  /**
   * Selector opcional de confianza 1..5. Se oculta donde el servidor no guarda la
   * confianza manual (Conversión): ahí solo rige el ajuste automático.
   */
  showConfidencePicker?: boolean;
  /** El drill, para registrar `candidateMiss` como en Cálculo (sin sesión). */
  itemId?: string;
  onReveal?: () => void;
  onRecord: (result: PhysicalBoardResult) => void | Promise<void>;
  onNext?: () => void;
  nextLabel?: string;
  timerSlot?: ReactNode;
}

const QUESTIONS = '¿Qué amenaza el rival? · ¿Cómo lo gano? · ¿Cómo me va a ganar?';
const CONFIDENCE_LEVELS = [1, 2, 3, 4, 5];

const PhysicalBoardExercise = ({
  fen,
  orientation,
  resetKey,
  exerciseLabel,
  previousMoveSan,
  bestMoveUci,
  acceptedUci,
  plan,
  playedSan,
  errorTypeLabel,
  endgameReplay,
  showCandidateQuestion = false,
  showConfidencePicker = true,
  itemId,
  onReveal,
  onRecord,
  onNext,
  nextLabel = 'Siguiente',
  timerSlot,
}: PhysicalBoardExerciseProps) => {
  const [revealed, setRevealed] = useState(false);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [pendingMiss, setPendingMiss] = useState(false);
  const [recorded, setRecorded] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);
  const startedAt = useRef(Date.now());
  // Un solo envío por ejercicio, aunque se toque dos veces antes de re-renderizar.
  const sent = useRef(false);

  useEffect(() => {
    startedAt.current = Date.now();
    sent.current = false;
    setRevealed(false);
    setConfidence(null);
    setPendingMiss(false);
    setRecorded(null);
    setCopied(false);
  }, [resetKey]);

  const turn = fen.split(/\s+/)[1] === 'b' ? 'negras' : 'blancas';

  const solutionUci = acceptedUci && acceptedUci.length > 0 ? acceptedUci : bestMoveUci ? [bestMoveUci] : [];
  const [bestSan, ...altSan] = solutionUci.map(u => uciToSan(fen, u));

  const reveal = () => {
    setRevealed(true);
    onReveal?.();
  };

  const copyFen = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(fen);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Sin permiso de portapapeles el FEN sigue a la vista cuando no hay jugada previa.
    }
  }, [fen]);

  const submit = async (correct: boolean, candidateMiss?: 'discarded' | 'unseen') => {
    if (sent.current) return;
    sent.current = true;
    setPendingMiss(false);
    const result: PhysicalBoardResult = {
      correct,
      ...(showConfidencePicker && confidence !== null && { confidence }),
      ...(candidateMiss && { candidateMiss }),
    };
    // El SRS se escribe primero: si el POST tarda y se toca «Siguiente», el registro del
    // ejercicio ya está hecho y no puede caer sobre el ejercicio siguiente.
    const recording = onRecord(result);
    setRecorded(correct);
    // Solo se escribe la fila de diagnóstico cuando hay candidateMiss, como en Cálculo.
    if (itemId && candidateMiss) {
      try {
        await postTrainingAttempts([
          {
            itemKind: 'blunder',
            itemId,
            correct,
            candidateMiss: candidateMiss === 'unseen',
            seconds: Math.round((Date.now() - startedAt.current) / 1000),
          },
        ]);
      } catch {
        // Lo importante ya está en el SRS; perder la fila de diagnóstico no justifica cortar la sesión.
      }
    }
    await recording;
  };

  const answer = (correct: boolean) => {
    if (sent.current) return;
    if (!correct && showCandidateQuestion) {
      setPendingMiss(true);
      return;
    }
    void submit(correct);
  };

  return (
    <div className="mx-auto w-full max-w-[min(100%,calc(100dvh-220px))] space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {exerciseLabel && <span className="text-label">{exerciseLabel}</span>}
          <Badge tone="neutral">Juegan {turn}</Badge>
        </div>
        {timerSlot}
      </div>

      <p className="text-sm text-fg-muted">{QUESTIONS}</p>

      <BoardFrame>
        <Chessboard
          options={{
            position: fen,
            boardOrientation: orientation,
            allowDragging: false,
            showNotation: true,
            ...boardSquareStyles,
          }}
        />
      </BoardFrame>

      <div className="flex flex-wrap items-center gap-3 text-sm text-fg-muted">
        {previousMoveSan ? (
          <span>
            Última jugada: <span className="font-mono font-medium text-fg">{previousMoveSan}</span>
          </span>
        ) : (
          <span className="min-w-0 break-all font-mono text-xs">{fen}</span>
        )}
        <Button variant="ghost" size="sm" onClick={() => void copyFen()}>
          {copied ? 'FEN copiado' : 'Copiar FEN'}
        </Button>
      </div>

      {!revealed ? (
        <Button variant="primary" className="h-14 w-full text-base" onClick={reveal}>
          Mostrar solución
        </Button>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2 rounded border border-hairline bg-surface-2 p-4">
            {bestSan && (
              <p className="font-serif text-lg text-fg">
                Mejor jugada: <span className="font-mono font-semibold">{bestSan}</span>
              </p>
            )}
            {altSan.length > 0 && (
              <p className="text-sm text-fg-muted">
                Alternativas válidas: <span className="font-mono text-fg">{altSan.join(', ')}</span>
              </p>
            )}
            {plan && <p className="font-serif text-base text-fg">{plan}</p>}
            {playedSan && (
              <p className="text-sm text-fg-muted">
                Jugaste en la partida: <span className="font-mono text-fg">{playedSan}</span>
              </p>
            )}
            {errorTypeLabel && <Badge tone="alert">{errorTypeLabel}</Badge>}
          </div>

          {endgameReplay}

          {recorded === null && !pendingMiss && (
            <div className="space-y-3">
              {showConfidencePicker ? (
                <div>
                  <p className="text-label mb-2" id="physical-confidence-label">
                    Confianza SRS (opcional · por defecto ajuste automático)
                  </p>
                  <div className="flex gap-2" role="group" aria-labelledby="physical-confidence-label">
                    {CONFIDENCE_LEVELS.map(n => (
                      <Button
                        key={n}
                        variant={confidence === n ? 'primary' : 'secondary'}
                        className="h-12 flex-1"
                        aria-pressed={confidence === n}
                        onClick={() => setConfidence(prev => (prev === n ? null : n))}
                      >
                        {n}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-fg-muted">Confianza: ajuste automático.</p>
              )}
              <div className="flex gap-3">
                <Button variant="danger" className="h-14 flex-1 text-base" onClick={() => answer(false)}>
                  La fallé
                </Button>
                <Button variant="primary" className="h-14 flex-1 text-base" onClick={() => answer(true)}>
                  La encontré
                </Button>
              </div>
            </div>
          )}

          {pendingMiss && (
            <div className="space-y-3 rounded border border-hairline bg-surface-2 p-4">
              <h4 className="font-serif text-base font-semibold text-fg">¿La jugada correcta estaba en tu lista?</h4>
              <div className="flex flex-wrap gap-3">
                <Button variant="secondary" className="h-12 flex-1" onClick={() => void submit(false, 'discarded')}>
                  Sí, la descarté
                </Button>
                <Button variant="secondary" className="h-12 flex-1" onClick={() => void submit(false, 'unseen')}>
                  No, ni se me ocurrió
                </Button>
              </div>
            </div>
          )}

          {recorded !== null && (
            <div className="space-y-3 border-t border-hairline pt-3">
              <p className={`text-sm font-medium ${recorded ? 'text-win' : 'text-loss'}`} role="status">
                {recorded ? 'Anotado como correcto' : 'Anotado como fallado'}
              </p>
              {onNext && (
                <Button variant="primary" className="h-14 w-full text-base" onClick={onNext}>
                  {nextLabel}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default PhysicalBoardExercise;
