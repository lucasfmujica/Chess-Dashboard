import { useMemo, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { Chess, type Square } from 'chess.js';
import BoardFrame from '../../BoardFrame';
import CandidateExplanations from '../../CandidateExplanations';
import { boardSquareStyles } from '../../boardTheme';
import { uniqueArrows } from '../../boardArrows';
import { Badge, Button, Card, CardHeader } from '../../../ui';
import { gameLabel } from '../../../../utils/gameMapping';
import { ERROR_TYPE_LABELS } from '../../../../utils/errorType';
import {
  formatGuidedEval,
  isBestMoveMatch,
  pickWorstMoments,
  type GuidedReviewMoment,
} from '../../../../utils/guidedReview';
import { buildCriticalMoments, type CriticalMomentMarker } from '../../../../utils/criticalMoments';
import EvalGraph from '../../../charts/EvalGraph';
import type { GameAnalysis } from '../../../../engine/analyzeGame';
import type { Game } from '../../../../types/chess';

/**
 * Repaso guiado de los 3 peores errores de una partida larga u OTB.
 *
 * Tiene que poder usarse antes del post-mortem y del motor, así que lee solo el
 * análisis cacheado y no guarda nada: no toca el SRS de los drills ni las
 * anotaciones. El estado vive en la sesión del panel y se pierde al cerrarlo.
 */

const PROMOTION_PIECES = ['q', 'r', 'b', 'n'] as const;

const GLYPHS: Record<string, { w: string; b: string }> = {
  q: { w: '♕', b: '♛' },
  r: { w: '♖', b: '♜' },
  b: { w: '♗', b: '♝' },
  n: { w: '♘', b: '♞' },
};

type CandidateFate = 'discarded' | 'missed';

interface MomentResult {
  moment: GuidedReviewMoment;
  /** SAN de la jugada probada; null si pidió "No sé, mostrar". */
  triedSan: string | null;
  isCorrect: boolean;
  /** Solo se responde cuando falló. */
  fate: CandidateFate | null;
  candidates: string;
}

interface Arrow {
  startSquare: string;
  endSquare: string;
  color: string;
}

const uciSquares = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) });

/** Casillas de la jugada de la partida, derivadas de su SAN para la flecha roja. */
const playedSquares = (moment: GuidedReviewMoment): { from: string; to: string } | null => {
  try {
    const move = new Chess(moment.fenBefore).move(moment.playedSan);
    return move ? { from: move.from, to: move.to } : null;
  } catch {
    return null;
  }
};

interface MomentStepProps {
  moment: GuidedReviewMoment;
  index: number;
  total: number;
  orientation: 'white' | 'black';
  /** Para la gráfica compacta que aparece al revelar. */
  evals: number[];
  side: 'W' | 'B';
  /** Puntos de los momentos ya cerrados; el actual se suma recién al revelarse. */
  previousMarkers: CriticalMomentMarker[];
  currentMarker?: CriticalMomentMarker;
  onNext: (result: MomentResult) => void;
}

const noop = () => {};

/** Un momento. Se monta con `key` por momento, así que el estado nace limpio en cada uno. */
const MomentStep = ({
  moment,
  index,
  total,
  orientation,
  evals,
  side,
  previousMarkers,
  currentMarker,
  onNext,
}: MomentStepProps) => {
  const [candidates, setCandidates] = useState('');
  const [outcome, setOutcome] = useState<{ triedSan: string | null; isCorrect: boolean } | null>(
    null
  );
  const [fate, setFate] = useState<CandidateFate | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string } | null>(
    null
  );

  const revealed = outcome !== null;
  const sideToMove = moment.fenBefore.split(' ')[1] === 'b' ? 'b' : 'w';
  const isLast = index + 1 >= total;
  const canAdvance = revealed && (outcome.isCorrect || fate !== null);

  const legalTargets = useMemo(() => {
    if (!selectedSquare) return [];
    try {
      return new Chess(moment.fenBefore)
        .moves({ square: selectedSquare as Square, verbose: true })
        .map(m => m.to as string);
    } catch {
      return [];
    }
  }, [selectedSquare, moment.fenBefore]);

  const arrows = useMemo<Arrow[]>(() => {
    if (!revealed) return [];
    const best = uciSquares(moment.bestMoveUci);
    const list: Arrow[] = [
      { startSquare: best.from, endSquare: best.to, color: 'rgb(var(--win) / 0.7)' },
    ];
    const played = playedSquares(moment);
    if (played) {
      list.push({
        startSquare: played.from,
        endSquare: played.to,
        color: 'rgb(var(--loss) / 0.7)',
      });
    }
    return uniqueArrows(list);
  }, [revealed, moment]);

  const squareStyles: Record<string, React.CSSProperties> = {};
  if (selectedSquare && !revealed) {
    squareStyles[selectedSquare] = {
      boxShadow: 'inset 0 0 0 3px rgb(var(--board-highlight) / 0.75)',
    };
    legalTargets.forEach(sq => {
      squareStyles[sq] = {
        background:
          'radial-gradient(circle, rgb(var(--board-highlight) / 0.5) 22%, transparent 25%)',
      };
    });
  }

  /** Valida la jugada contra la posición del momento y revela. Devuelve si fue legal. */
  const submit = (from: string, to: string, promotion?: string): boolean => {
    let move;
    try {
      move = new Chess(moment.fenBefore).move({ from, to, promotion });
    } catch {
      return false;
    }
    if (!move) return false;
    const triedUci = move.from + move.to + (move.promotion ?? '');
    setSelectedSquare(null);
    setOutcome({ triedSan: move.san, isCorrect: isBestMoveMatch(triedUci, moment.bestMoveUci) });
    return true;
  };

  const attempt = (from: string, to: string): boolean => {
    if (revealed) return false;
    try {
      const needsPromotion = new Chess(moment.fenBefore)
        .moves({ square: from as Square, verbose: true })
        .some(m => m.to === to && !!m.promotion);
      if (needsPromotion) {
        setPendingPromotion({ from, to });
        setSelectedSquare(null);
        return false;
      }
    } catch {
      return false;
    }
    return submit(from, to);
  };

  const handleSquareClick = ({
    square,
    piece,
  }: {
    square: string;
    piece: { pieceType: string } | null;
  }) => {
    if (revealed) return;
    const isMovable = !!piece && piece.pieceType[0] === sideToMove;
    if (!selectedSquare) {
      if (isMovable) setSelectedSquare(square);
      return;
    }
    if (square === selectedSquare) {
      setSelectedSquare(null);
      return;
    }
    if (legalTargets.includes(square)) {
      attempt(selectedSquare, square);
      return;
    }
    setSelectedSquare(isMovable ? square : null);
  };

  const next = () => {
    if (!outcome) return;
    onNext({
      moment,
      triedSan: outcome.triedSan,
      isCorrect: outcome.isCorrect,
      fate: outcome.isCorrect ? null : fate,
      candidates: candidates.trim(),
    });
  };

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,420px)_minmax(0,1fr)] md:items-start">
      <div className="min-w-0">
        <BoardFrame>
          <Chessboard
            options={{
              position: moment.fenBefore,
              boardOrientation: orientation,
              allowDragging: !revealed,
              showNotation: true,
              animationDurationInMs: 150,
              arrows,
              squareStyles,
              ...boardSquareStyles,
              onSquareClick: handleSquareClick,
              onPieceDrop: ({ sourceSquare, targetSquare }) => {
                if (!targetSquare) return false;
                return attempt(sourceSquare, targetSquare);
              },
            }}
          />
        </BoardFrame>

        {pendingPromotion && !revealed && (
          <div className="mt-3 rounded border border-hairline bg-surface-2 p-3">
            <p className="text-label mb-2">¿Con qué pieza coronás?</p>
            <div className="flex gap-2">
              {PROMOTION_PIECES.map(code => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    const { from, to } = pendingPromotion;
                    setPendingPromotion(null);
                    submit(from, to, code);
                  }}
                  className="flex h-12 w-12 items-center justify-center rounded border border-hairline bg-surface text-3xl leading-none text-fg hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  aria-label={`Coronar a ${code}`}
                >
                  {GLYPHS[code][sideToMove]}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="min-w-0 space-y-4">
        <div>
          <p className="font-mono text-sm tabular-nums text-fg-muted">
            Momento {index + 1} de {total}
          </p>
          <p className="mt-1 font-serif text-xl font-semibold text-fg">
            Jugada {moment.moveNumber}. ¿Qué jugarías?
          </p>
        </div>

        {!revealed ? (
          <>
            <p className="text-sm text-fg-muted">
              Arrastrá una pieza o tocá origen y destino. No hay motor: se corrige al final.
            </p>
            <div>
              <label htmlFor={`candidatos-${moment.ply}`} className="text-label mb-1 block">
                Tus candidatos (opcional)
              </label>
              <textarea
                id={`candidatos-${moment.ply}`}
                value={candidates}
                onChange={e => setCandidates(e.target.value)}
                rows={2}
                placeholder="Las jugadas que mirabas, aunque no las hayas elegido"
                className="w-full rounded border border-hairline bg-surface px-3 py-2 text-sm text-fg placeholder-fg-subtle focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
            <Button
              variant="secondary"
              onClick={() => setOutcome({ triedSan: null, isCorrect: false })}
            >
              No sé, mostrar
            </Button>
          </>
        ) : (
          <div className="space-y-4 animate-slideUp">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">{ERROR_TYPE_LABELS[moment.errorType]}</Badge>
              <Badge tone={outcome.isCorrect ? 'win' : 'alert'}>
                {outcome.isCorrect ? 'La encontraste' : 'No era esa'}
              </Badge>
            </div>

            <div className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2 border-t border-hairline pt-3">
              <p className="text-label">En la partida</p>
              <p className="font-serif text-base text-loss">{moment.playedSan}</p>
              <p className="text-label">Probaste</p>
              <p className="font-serif text-base text-fg">
                {outcome.triedSan ?? 'Sin jugada probada'}
              </p>
              <p className="text-label">Mejor jugada</p>
              <p className="font-serif text-base text-win">{moment.bestMoveSan}</p>
              <p className="text-label">Evaluación</p>
              <p className="font-mono text-sm tabular-nums text-fg">
                {formatGuidedEval(moment.evalBefore)} → {formatGuidedEval(moment.evalAfter)}{' '}
                <span className="text-loss">(−{(moment.cpLoss / 100).toFixed(1)})</span>
              </p>
              {candidates.trim() && (
                <>
                  <p className="text-label">Tus candidatos</p>
                  <p className="whitespace-pre-line text-sm text-fg">{candidates.trim()}</p>
                </>
              )}
            </div>

            {/* Solo dentro de la rama revelada: antes de jugar o de «No sé, mostrar» ni se monta. */}
            <CandidateExplanations
              key={moment.fenBefore}
              fen={moment.fenBefore}
              title={`Candidatas en la jugada ${moment.moveNumber}`}
            />

            {!outcome.isCorrect && (
              <div className="rounded border border-hairline bg-surface-2 p-3">
                <p className="text-sm font-medium text-fg">¿La jugada correcta estaba en tu lista?</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    variant={fate === 'discarded' ? 'primary' : 'secondary'}
                    size="sm"
                    aria-pressed={fate === 'discarded'}
                    onClick={() => setFate('discarded')}
                  >
                    Sí, la descarté
                  </Button>
                  <Button
                    variant={fate === 'missed' ? 'primary' : 'secondary'}
                    size="sm"
                    aria-pressed={fate === 'missed'}
                    onClick={() => setFate('missed')}
                  >
                    No, ni se me ocurrió
                  </Button>
                </div>
              </div>
            )}

            {/* Anti-spoiler: la curva delata dónde están los errores, así que solo existe tras revelar, y solo marca lo revelado. */}
            <EvalGraph
              compact
              evals={evals}
              ply={moment.ply}
              side={side}
              markers={currentMarker ? [...previousMarkers, currentMarker] : previousMarkers}
              onSelect={noop}
            />

            <Button variant="primary" disabled={!canAdvance} onClick={next} className="w-full sm:w-auto">
              {isLast ? 'Ver resumen' : 'Siguiente momento'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

interface SummaryProps {
  results: MomentResult[];
  evals: number[];
  side: 'W' | 'B';
  /** Los 3 peores y los demás errores graves propios. */
  markers: CriticalMomentMarker[];
  onRestart: () => void;
  onClose: () => void;
}

const resultText = (r: MomentResult): string => {
  if (r.triedSan === null) return 'Sin jugada probada';
  return r.isCorrect ? 'Acertaste' : `Probaste ${r.triedSan}`;
};

const Summary = ({ results, evals, side, markers, onRestart, onClose }: SummaryProps) => {
  // Selección local: el repaso no tiene visor de la partida (`GameViewerData` no lleva jugada inicial).
  const [selectedPly, setSelectedPly] = useState(0);
  const tried = results.filter(r => r.triedSan !== null).length;
  const hits = results.filter(r => r.isCorrect).length;
  const discarded = results.filter(r => !r.isCorrect && r.fate === 'discarded').length;
  const missed = results.filter(r => !r.isCorrect && r.fate === 'missed').length;

  const stats: [string, number][] = [
    ['Momentos repasados', results.length],
    ['Jugadas probadas', tried],
    ['Aciertos', hits],
  ];

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded border border-hairline bg-surface-2 px-3 py-2">
            <dt className="text-label">{label}</dt>
            <dd className="font-mono text-2xl tabular-nums text-fg">{value}</dd>
          </div>
        ))}
        <div className="rounded border border-hairline bg-surface-2 px-3 py-2">
          <dt className="text-label">Reparto de fallos</dt>
          <dd className="text-sm text-fg">
            La descarté: <span className="font-mono tabular-nums">{discarded}</span>
            <br />
            No se me ocurrió: <span className="font-mono tabular-nums">{missed}</span>
          </dd>
        </div>
      </dl>

      <EvalGraph
        evals={evals}
        ply={selectedPly}
        side={side}
        markers={markers}
        onSelect={setSelectedPly}
      />

      <ul className="divide-y divide-hairline border-y border-hairline">
        {results.map(r => (
          <li
            key={r.moment.ply}
            className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
          >
            <span className="font-serif text-fg">
              Jugada {r.moment.moveNumber}: {r.moment.playedSan} → {r.moment.bestMoveSan}
            </span>
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">{ERROR_TYPE_LABELS[r.moment.errorType]}</Badge>
              <span className="text-fg-muted">{resultText(r)}</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onRestart}>
          Volver a repasar
        </Button>
        <Button variant="primary" onClick={onClose}>
          Cerrar
        </Button>
      </div>
    </div>
  );
};

export interface GuidedReviewProps {
  game: Game;
  analysis: GameAnalysis;
  onClose: () => void;
}

const GuidedReview = ({ game, analysis, onClose }: GuidedReviewProps) => {
  const moments = useMemo(() => pickWorstMoments(game, analysis, 3), [game, analysis]);
  const [results, setResults] = useState<MomentResult[]>([]);
  // Cambia al reiniciar para remontar el paso y limpiar su estado local.
  const [round, setRound] = useState(0);

  const orientation = game.color === 'W' ? 'white' : 'black';
  const index = results.length;
  const side = game.color === 'B' ? 'B' : 'W';
  // Todos los puntos, para el resumen. Durante el repaso se filtran a los ya revelados.
  const markers = useMemo(
    () => buildCriticalMoments({ pgn: game.pgn, side, analysis }),
    [game.pgn, side, analysis]
  );
  const markerByPly = (ply: number) => markers.find(m => m.ply === ply);

  return (
    <Card>
      <CardHeader title="Repaso guiado" subtitle={gameLabel(game)} />
      <div className="mt-4">
        {moments.length === 0 ? (
          <div className="space-y-4">
            <p className="text-sm text-fg-muted">No hubo errores graves en esta partida.</p>
            <Button variant="primary" onClick={onClose}>
              Cerrar
            </Button>
          </div>
        ) : index >= moments.length ? (
          <Summary
            results={results}
            evals={analysis.evals}
            side={side}
            markers={markers}
            onRestart={() => {
              setResults([]);
              setRound(r => r + 1);
            }}
            onClose={onClose}
          />
        ) : (
          <MomentStep
            key={`${round}-${index}`}
            moment={moments[index]}
            index={index}
            total={moments.length}
            orientation={orientation}
            evals={analysis.evals}
            side={side}
            previousMarkers={results.flatMap(r => markerByPly(r.moment.ply) ?? [])}
            currentMarker={markerByPly(moments[index].ply)}
            onNext={result => setResults(prev => [...prev, result])}
          />
        )}
      </div>
    </Card>
  );
};

export default GuidedReview;
