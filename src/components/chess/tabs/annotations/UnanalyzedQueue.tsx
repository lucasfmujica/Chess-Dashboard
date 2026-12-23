import { Badge, Button, Card, CardHeader, ResultMark } from '../../../ui';
import { gameLabel } from '../../../../utils/gameMapping';
import { getCachedAnalysis } from '../../../../hooks/useGameAnalysis';
import { isLongOrOtbGame } from '../../../../utils/guidedReview';
import { isOtbGame, REQUIRED_OTB_MOMENTS, CANDIDATE_FATE_QUESTION } from './moments';
import type { Game } from '../../../../types/chess';

interface UnanalyzedQueueProps {
  /** Already filtered and sorted by the caller (`unanalyzedGames`). */
  games: Game[];
  onAnalyze: (game: Game) => void;
  /** Abre el repaso guiado; sin esto, las partidas ya analizadas no ofrecen el botón. */
  onGuidedReview?: (game: Game) => void;
}

/**
 * The games still owing a post-mortem, at the top of the library.
 *
 * This is the entry point the training program assumes exists: a game isn't
 * finished until it has a row here, so the ones that don't should be the first
 * thing the tab shows rather than something to be remembered.
 */
const UnanalyzedQueue = ({ games, onAnalyze, onGuidedReview }: UnanalyzedQueueProps) => {
  if (games.length === 0) {
    return (
      <Card>
        <CardHeader title="Para analizar" actions={<Badge>0</Badge>} />
        <p className="mt-3 text-sm text-fg-muted">
          Todo analizado: ninguna partida de las últimas dos semanas quedó sin su fila.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader
        title="Para analizar"
        actions={
          <Badge tone="today">
            <span className="font-mono tabular-nums">{games.length}</span>
          </Badge>
        }
      />
      <p className="mt-3 text-sm text-fg-muted">
        {games.length} partida{games.length > 1 ? 's' : ''} sin analizar. Elegí una y el tablero se abre
        con la partida cargada.
      </p>

      <ul className="mt-3 divide-y divide-hairline border-t border-hairline">
        {games.map(game => {
          const hasAnalysis = !!getCachedAnalysis(game.pgn);
          const showGuidedReview = isLongOrOtbGame(game) && (!hasAnalysis || !!onGuidedReview);
          return (
            <li
              key={game.id ?? `${game.opp}-${game.date}`}
              className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm text-fg">{gameLabel(game)}</p>
                {isOtbGame(game) && (
                  <p className="mt-0.5 text-xs text-fg-muted">
                    OTB: anotá {REQUIRED_OTB_MOMENTS} momentos y respondé «{CANDIDATE_FATE_QUESTION}»
                  </p>
                )}
                {!game.pgn && (
                  <p className="mt-0.5 text-xs text-fg-subtle">
                    Sin jugadas guardadas: se puede anotar igual, pero sin tablero.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <ResultMark result={game.result} outline />
                {showGuidedReview && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!hasAnalysis}
                    onClick={() => onGuidedReview?.(game)}
                  >
                    {hasAnalysis ? 'Repaso guiado' : 'Analizá la partida primero'}
                  </Button>
                )}
                <Button variant="primary" size="sm" onClick={() => onAnalyze(game)}>
                  Analizar
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
};

export default UnanalyzedQueue;
