import { useCallback, useEffect, useState } from 'react';
import { fetchEndgameDrills, postEndgameDrills, putEndgameDrill } from '../api/client';
import { mineAllEndgames } from '../engine/mineEndgames';
import { resolveConfidence } from '../utils/srs';
import { useGames } from '../context/GamesContext';
import type { EndgameDrill } from '../types/endgames';

export interface UseEndgameDrills {
  drills: EndgameDrill[];
  loading: boolean;
  mining: boolean;
  error: string | null;
  /** Scan every game for an endgame snapshot and insert new ones — instant, no Stockfish needed. */
  mine: () => Promise<void>;
  /** Record a review outcome (nudges confidence via SRS, or uses a 1-5 pick). */
  review: (id: string, correct: boolean, confidenceOverride?: number) => Promise<void>;
}

export const useEndgameDrills = (): UseEndgameDrills => {
  const { games } = useGames();
  const [drills, setDrills] = useState<EndgameDrill[]>([]);
  const [loading, setLoading] = useState(true);
  const [mining, setMining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setDrills(await fetchEndgameDrills());
  }, []);

  useEffect(() => {
    setLoading(true);
    refetch()
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load endgame drills'))
      .finally(() => setLoading(false));
  }, [refetch]);

  const mine = useCallback(async () => {
    setMining(true);
    setError(null);
    try {
      const mined = mineAllEndgames(games);
      if (mined.length > 0) {
        await postEndgameDrills(mined);
        await refetch();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mine endgames');
    } finally {
      setMining(false);
    }
  }, [games, refetch]);

  const review = useCallback(
    async (id: string, correct: boolean, confidenceOverride?: number) => {
      const current = drills.find(d => d.id === id);
      if (!current) return;
      const confidence = resolveConfidence(current.confidence, correct, confidenceOverride);
      const updated = await putEndgameDrill(id, {
        confidence,
        lastReviewed: Date.now(),
        // Incremented server-side so the daily queue and this tab can't
        // overwrite each other's count with a stale total.
        reviewCountInc: 1,
      });
      setDrills(prev => prev.map(d => (d.id === id ? updated : d)));
    },
    [drills]
  );

  return { drills, loading, mining, error, mine, review };
};
