import { useMemo, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { boardSquareStyles } from '../boardTheme';
import { useBlunderDrills } from '../../../hooks/useBlunderDrills';
import { Card } from '../../ui/Card';
import Badge from '../../ui/Badge';
import Button from '../../ui/Button';
import SegmentedControl from '../../ui/SegmentedControl';
import { PieceLabel } from '../../ui/PieceGlyph';
import { ERROR_TYPE_LABELS, ERROR_TYPE_TONES } from '../../../utils/errorType';
import { gameRhythm, GAME_RHYTHM_LABELS, type GameRhythm } from '../../../utils/gameRhythm';
import { groupRepeatedMistakes } from '../../../utils/repeatedMistakes';

type RhythmFilter = 'all' | 'otb' | 'slow' | 'blitz';
type ColorFilter = 'all' | 'W' | 'B';

/** Bullet nunca entra: `groupRepeatedMistakes` ya lo descarta. */
const RHYTHM_BADGE_ORDER: readonly GameRhythm[] = ['otb', 'slow', 'blitz', 'unknown'];

interface RepeatedMistakesViewProps {
  onPracticeDrill: (drillId: string) => void;
}

const RepeatedMistakesView = ({ onPracticeDrill }: RepeatedMistakesViewProps) => {
  const { drills, loading, error } = useBlunderDrills();
  const [rhythmFilter, setRhythmFilter] = useState<RhythmFilter>('all');
  const [colorFilter, setColorFilter] = useState<ColorFilter>('all');

  const groups = useMemo(() => groupRepeatedMistakes(drills), [drills]);
  const visible = useMemo(
    () =>
      groups.filter(
        g =>
          (rhythmFilter === 'all' || g.rhythms[rhythmFilter] > 0) &&
          (colorFilter === 'all' || g.color === colorFilter)
      ),
    [groups, rhythmFilter, colorFilter]
  );

  return (
    <div className="space-y-6">
      <p className="text-sm text-fg-muted">
        Posiciones en las que erraste más de una vez: un error que se repite es un hábito, no un accidente.
      </p>
      {error && <p className="text-sm text-loss">{error}</p>}

      <div className="border-b border-hairline pb-4">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <div>
            <p className="text-label mb-2">Ritmo</p>
            <SegmentedControl
              aria-label="Filtro por ritmo"
              value={rhythmFilter}
              onChange={setRhythmFilter}
              options={[
                { value: 'all', label: 'Todos' },
                { value: 'otb', label: 'OTB' },
                { value: 'slow', label: 'Rápidas y clásicas' },
                { value: 'blitz', label: 'Blitz' },
              ]}
            />
          </div>
          <div>
            <p className="text-label mb-2">Color</p>
            <SegmentedControl
              aria-label="Filtro de color"
              value={colorFilter}
              onChange={setColorFilter}
              options={[
                { value: 'all', label: 'Ambos' },
                { value: 'W', label: <PieceLabel color="W" /> },
                { value: 'B', label: <PieceLabel color="B" /> },
              ]}
            />
          </div>
        </div>
      </div>

      {loading ? (
        <Card className="text-center text-fg-muted">Cargando…</Card>
      ) : visible.length === 0 ? (
        <Card className="text-center">
          <p className="text-fg-muted">Todavía no hay posiciones que hayas errado más de una vez.</p>
          {groups.length > 0 && (
            <p className="mt-2 text-xs text-fg-subtle">Hay posiciones repetidas, pero ninguna con estos filtros.</p>
          )}
        </Card>
      ) : (
        <div className="space-y-4">
          {visible.map(group => (
            <Card key={group.key} data-testid="repeated-mistake">
              <div className="flex flex-col gap-5 sm:flex-row">
                <div className="w-full max-w-[180px] shrink-0 sm:w-44">
                  <Chessboard
                    options={{
                      position: group.fen,
                      boardOrientation: group.color === 'B' ? 'black' : 'white',
                      allowDragging: false,
                      showNotation: true,
                      ...boardSquareStyles,
                    }}
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="alert">
                      ×{group.count} (n = {group.count})
                    </Badge>
                    <Badge tone="neutral">
                      <PieceLabel color={group.color} />
                    </Badge>
                    <Badge tone={ERROR_TYPE_TONES[group.errorType]}>{ERROR_TYPE_LABELS[group.errorType]}</Badge>
                    {RHYTHM_BADGE_ORDER.filter(r => group.rhythms[r] > 0).map(r => (
                      <Badge key={r} tone="neutral">
                        {GAME_RHYTHM_LABELS[r]} ×{group.rhythms[r]}
                      </Badge>
                    ))}
                  </div>

                  <div className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2">
                    <p className="text-label">Jugada que repetís</p>
                    <p className="font-serif text-base text-loss">
                      {group.topPlayed.map((p, i) => (
                        <span key={p.san}>
                          {i > 0 && ' · '}
                          {p.label} <span className="font-mono tabular-nums">×{p.count}</span>
                        </span>
                      ))}
                    </p>
                    <p className="text-label">Mejor jugada</p>
                    <p className="font-serif text-base text-win">
                      {group.bestMoveSan}
                      {group.bestMoveDiffers && (
                        <span className="ml-2 font-sans text-xs text-fg-subtle">
                          la mejor jugada difiere entre partidas
                        </span>
                      )}
                    </p>
                    <p className="text-label">Pérdida media</p>
                    <p className="font-mono text-sm tabular-nums text-fg">
                      −{(group.avgCpLoss / 100).toFixed(1)}
                    </p>
                  </div>

                  <ul className="divide-y divide-hairline border-t border-hairline">
                    {group.drills.map(drill => (
                      <li key={drill.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <span className="text-sm text-fg-muted">
                          vs {drill.game.opponent}
                          {drill.game.playedDate && ` · ${drill.game.playedDate}`}
                          {` · ${GAME_RHYTHM_LABELS[gameRhythm(drill.game.source, drill.game.speed)]}`}
                          {' · '}
                          <span className="font-serif text-fg">{drill.playedSan}</span>
                        </span>
                        <Button variant="secondary" size="sm" onClick={() => onPracticeDrill(drill.id)}>
                          Practicar
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default RepeatedMistakesView;
