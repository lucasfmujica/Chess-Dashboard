import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchRepertoireLines, putRepertoireLine } from '../api/client';
import { useBlunderDrills } from './useBlunderDrills';
import { useEndgameDrills } from './useEndgameDrills';
import { useRepertoireMoves } from './useRepertoireMoves';
import { useConcepts } from './useConcepts';
import { useGames } from '../context/GamesContext';
import { isDue, nudgeConfidence } from '../utils/srs';
import {
  pickDueFirst,
  gamePhaseFromPlyFen,
  phaseRank,
  sourceSpeedRank,
  withoutBullet,
  type NeverSeenKey,
} from '../utils/queueSelection';
import { localDateKey } from '../utils/localDate';
import { programForDate, type QueueQuota } from '../constants/trainingProgram';
import { isEngineOnly } from '../constants/maia';
import { archivedBlitzIds } from '../utils/blitzArchive';
import type { BlunderDrill } from '../types/blunders';
import type { EndgameDrill } from '../types/endgames';
import type { RepertoireLine, RepertoireMove } from '../types/chess';
import type { Concept, ConceptStatus } from '../types/training';

/**
 * The unified "what do I do today" queue.
 *
 * Blunder drills, endgame drills and repertoire lines each already carry
 * confidence + lastReviewed and are already scored by utils/srs. What was
 * missing was any view that crossed the three, so ~1000 mined exercises sat
 * unserved while each tab reported its own due count in isolation. This hook
 * is that crossing: it takes the weekday's quota from the training program
 * and returns a fixed, ordered list — no filters, no choosing.
 */

export type QueueItem =
  | { kind: 'blunder'; id: string; drill: BlunderDrill }
  | { kind: 'endgame'; id: string; drill: EndgameDrill }
  | { kind: 'repertoire'; id: string; line: RepertoireLine }
  /**
   * `siblings` are the trap and alternate rows at the same position. They ride
   * along because the board needs them to answer a wrong move with the study's
   * own refutation, and the queue is the only place that has the full table.
   */
  | { kind: 'repertoire-move'; id: string; move: RepertoireMove; siblings: RepertoireMove[] }
  | { kind: 'concept'; id: string; concept: Concept };

/** Accessors for the three item shapes, all of which carry the same SRS pair. */
const drillAccessors = {
  getId: (d: BlunderDrill | EndgameDrill) => d.id,
  getConfidence: (d: BlunderDrill | EndgameDrill) => d.confidence,
  getLastReviewed: (d: BlunderDrill | EndgameDrill) => d.lastReviewed,
};

/** Epoch ms of the game the drill came from, falling back to when it was mined. */
const gameRecency = (d: BlunderDrill | EndgameDrill): number => {
  const played = d.game.playedDate ? Date.parse(d.game.playedDate) : NaN;
  return Number.isNaN(played) ? d.createdAt : played;
};

const blunderAccessors = {
  ...drillAccessors,
  getNeverSeenKey: (d: BlunderDrill): NeverSeenKey => ({
    sourceRank: sourceSpeedRank(d.game.source, d.game.speed),
    phaseRank: phaseRank(gamePhaseFromPlyFen(d.ply, d.fenBefore)),
    rookRank: 1,
    cpLoss: d.cpLoss,
    recency: gameRecency(d),
  }),
};

const endgameAccessors = {
  ...drillAccessors,
  getNeverSeenKey: (d: EndgameDrill): NeverSeenKey => ({
    sourceRank: sourceSpeedRank(d.game.source, d.game.speed),
    phaseRank: phaseRank('endgame'),
    rookRank: d.endgameType === 'rook' ? 0 : 1,
    cpLoss: Math.abs(d.materialDelta ?? 0),
    recency: gameRecency(d),
  }),
};

const lineAccessors = {
  getId: (l: RepertoireLine) => l.id,
  getConfidence: (l: RepertoireLine) => l.confidence,
  getLastReviewed: (l: RepertoireLine) => l.lastReviewed,
};

const moveAccessors = {
  getId: (m: RepertoireMove) => m.id,
  getConfidence: (m: RepertoireMove) => m.confidence,
  getLastReviewed: (m: RepertoireMove) => m.lastReviewed,
};

const conceptAccessors = {
  getId: (c: Concept) => c.id,
  getConfidence: (c: Concept) => c.confidence,
  getLastReviewed: (c: Concept) => c.lastReviewed,
};

/**
 * Concepts the queue may ask back. 'to-study' was never read, so there is
 * nothing to recall, and 'archivado' is out of the vocabulary on purpose.
 * Serving either filled Friday with reviews of material that was never learned.
 */
const REVIEWABLE_CONCEPT: ReadonlySet<ConceptStatus> = new Set(['studying', 'applied', 'mastered']);

export interface UseDailyQueue {
  items: QueueItem[];
  loading: boolean;
  error: string | null;
  /** Today's local calendar day, 'YYYY-MM-DD'. */
  dayKey: string;
  quota: QueueQuota;
  /** How many items are due across every source, ignoring the quota. */
  dueTotals: {
    blunder: number;
    endgame: number;
    repertoire: number;
    repertoireMove: number;
    concept: number;
    total: number;
  };
  /**
   * Persist one item's outcome: nudges confidence and stamps lastReviewed via
   * the same SRS the drill tabs use. Does NOT write training_attempts — the
   * caller writes those, one per answer.
   */
  resolve: (item: QueueItem, correct: boolean) => Promise<void>;
  refetchRepertoire: () => Promise<void>;
}

export const useDailyQueue = (): UseDailyQueue => {
  const blunders = useBlunderDrills();
  const endgames = useEndgameDrills();
  const repertoireMoves = useRepertoireMoves();
  const concepts = useConcepts();
  const { games } = useGames();
  const [lines, setLines] = useState<RepertoireLine[]>([]);
  const [linesLoading, setLinesLoading] = useState(true);
  const [linesError, setLinesError] = useState<string | null>(null);

  // Frozen at mount: recomputing `now` on every render would let an item flip
  // out of "due" mid-session and reorder the list under the user.
  const [now] = useState(() => Date.now());
  const dayKey = useMemo(() => localDateKey(), []);
  const quota = useMemo(() => programForDate(dayKey).quota, [dayKey]);

  const refetchRepertoire = useCallback(async () => {
    setLines(await fetchRepertoireLines());
  }, []);

  useEffect(() => {
    setLinesLoading(true);
    refetchRepertoire()
      .catch(err =>
        setLinesError(err instanceof Error ? err.message : 'Failed to load repertoire lines')
      )
      .finally(() => setLinesLoading(false));
  }, [refetchRepertoire]);

  // Same cut as the drill tab's "human" filter: a solution no 1900 finds is
  // worth looking at, not worth a Monday slot. Bullet games are not trained.
  // Blitz viejo de una sola vez: se recalcula cada vez, no se guarda en la base.
  const blitzArchived = useMemo(
    () => archivedBlitzIds(blunders.drills, games, concepts.concepts),
    [blunders.drills, games, concepts.concepts]
  );
  const trainableBlunders = useMemo(
    () => withoutBullet(blunders.drills).filter(d => !isEngineOnly(d) && !blitzArchived.has(d.id)),
    [blunders.drills, blitzArchived]
  );
  const trainableEndgames = useMemo(() => withoutBullet(endgames.drills), [endgames.drills]);
  const reviewableConcepts = useMemo(
    () => concepts.concepts.filter(c => REVIEWABLE_CONCEPT.has(c.status)),
    [concepts.concepts]
  );

  const items = useMemo<QueueItem[]>(() => {
    const chosenBlunders = pickDueFirst(
      trainableBlunders,
      quota.blunder,
      now,
      dayKey,
      blunderAccessors
    ).map<QueueItem>(drill => ({ kind: 'blunder', id: drill.id, drill }));

    const chosenEndgames = pickDueFirst(
      trainableEndgames,
      quota.endgame,
      now,
      dayKey,
      endgameAccessors
    ).map<QueueItem>(drill => ({ kind: 'endgame', id: drill.id, drill }));

    const chosenLines = pickDueFirst(
      lines,
      quota.repertoire,
      now,
      dayKey,
      lineAccessors
    ).map<QueueItem>(line => ({ kind: 'repertoire', id: line.id, line }));

    // Only `main` rows are schedulable: an `alt` is a move already covered by
    // the main one, and a `trap` is recorded because it loses.
    const chosenMoves = pickDueFirst(
      repertoireMoves.moves.filter(m => m.role === 'main'),
      quota.repertoireMove,
      now,
      dayKey,
      moveAccessors
    ).map<QueueItem>(move => ({
      kind: 'repertoire-move',
      id: move.id,
      move,
      siblings: repertoireMoves.moves.filter(
        s => s.role !== 'main' && s.chapterNo === move.chapterNo && s.pathSan === move.pathSan
      ),
    }));

    const chosenConcepts = pickDueFirst(
      reviewableConcepts,
      quota.concept,
      now,
      dayKey,
      conceptAccessors
    ).map<QueueItem>(concept => ({ kind: 'concept', id: concept.id, concept }));

    return [
      ...chosenBlunders,
      ...chosenEndgames,
      ...chosenMoves,
      ...chosenLines,
      ...chosenConcepts,
    ];
  }, [
    trainableBlunders,
    trainableEndgames,
    lines,
    repertoireMoves.moves,
    reviewableConcepts,
    quota,
    now,
    dayKey,
  ]);

  const dueTotals = useMemo(() => {
    const blunder = trainableBlunders.filter(d => isDue(d.lastReviewed, d.confidence, now)).length;
    const endgame = trainableEndgames.filter(d => isDue(d.lastReviewed, d.confidence, now)).length;
    const repertoire = lines.filter(l => isDue(l.lastReviewed, l.confidence, now)).length;
    const repertoireMove = repertoireMoves.moves.filter(
      m => m.role === 'main' && isDue(m.lastReviewed, m.confidence, now)
    ).length;
    const concept = reviewableConcepts.filter(c => isDue(c.lastReviewed, c.confidence, now)).length;
    return {
      blunder,
      endgame,
      repertoire,
      repertoireMove,
      concept,
      total: blunder + endgame + repertoire + repertoireMove + concept,
    };
  }, [trainableBlunders, trainableEndgames, lines, repertoireMoves.moves, reviewableConcepts, now]);

  const resolve = useCallback(
    async (item: QueueItem, correct: boolean) => {
      if (item.kind === 'blunder') {
        await blunders.solve(item.id, correct);
        return;
      }
      if (item.kind === 'endgame') {
        await endgames.review(item.id, correct);
        return;
      }
      if (item.kind === 'repertoire-move') {
        await repertoireMoves.review(item.id, correct);
        return;
      }
      if (item.kind === 'concept') {
        await concepts.review(item.id, correct);
        return;
      }
      // PUT /repertoire-lines is a *full replace*, not a patch: sending only
      // {confidence, lastReviewed} would null out plan, goldenRule and notes.
      // Spread the whole line and override, matching OpeningsFlashcardsTab.
      const updated = await putRepertoireLine(item.id, {
        ...item.line,
        confidence: nudgeConfidence(item.line.confidence, correct),
        lastReviewed: Date.now(),
        reviewCountInc: 1,
      });
      setLines(prev => prev.map(l => (l.id === item.id ? updated : l)));
    },
    [blunders, endgames, repertoireMoves, concepts]
  );

  return {
    items,
    loading: blunders.loading ||
      endgames.loading ||
      repertoireMoves.loading ||
      concepts.loading ||
      linesLoading,
    error: blunders.error || endgames.error || repertoireMoves.error || concepts.error || linesError,
    dayKey,
    quota,
    dueTotals,
    resolve,
    refetchRepertoire,
  };
};
