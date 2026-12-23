import { lazy, useEffect, useState } from 'react';
import LazyTab from '../../LazyTab';
import { SegmentedControl, type Segment } from '../../ui';
import { clearPracticeDrill, peekPracticeDrill, requestPracticeDrill } from '../../../utils/practiceHandoff';

const BlunderDrillsTab = lazy(() => import('./BlunderDrillsTab'));
const EndgameDrillsTab = lazy(() => import('./EndgameDrillsTab'));
const ConversionDrillsTab = lazy(() => import('./ConversionDrillsTab'));
const RepeatedMistakesView = lazy(() => import('./RepeatedMistakesView'));

/**
 * Cálculo, Finales, Conversión and Repetidas under one tab. The first three are "a position, a move, a verdict"
 * and both now run on the same `PuzzleBoard` grading; keeping them one click
 * apart makes switching between them part of a session rather than a
 * navigation decision.
 *
 * Each stays lazily loaded — the engine and the drill lists are the heaviest
 * chunks in the app, and merging the tabs shouldn't merge their bundles.
 * Conversión in particular must stay lazy: its static positions ship in their
 * own chunk, which `scripts/assert-conversion-privacy.mjs` checks at build.
 */

export type DrillsView = 'calculation' | 'endgames' | 'conversion' | 'repeated';

const VIEWS: Segment<DrillsView>[] = [
  { value: 'calculation', label: 'Cálculo' },
  { value: 'endgames', label: 'Finales' },
  { value: 'conversion', label: 'Conversión' },
  { value: 'repeated', label: 'Repetidas' },
];

/** Bare `drills` means cálculo; anything else is `drills-<view>`. */
export const drillsViewFromTab = (activeTab: string): DrillsView =>
  activeTab === 'drills-endgames'
    ? 'endgames'
    : activeTab === 'drills-conversion'
      ? 'conversion'
      : activeTab === 'drills-repetidas'
        ? 'repeated'
        : 'calculation';

interface DrillsHubTabProps {
  activeTab: string;
  onNavigate: (tab: string) => void;
}

const DrillsHubTab = ({ activeTab, onNavigate }: DrillsHubTabProps) => {
  const view = drillsViewFromTab(activeTab);
  // Drill elegido en "Repetidas": Cálculo lo abre en modo Resolver y lo suelta.
  // Llega por `practiceHandoff` porque este componente se remonta al cambiar de
  // pestaña (`key={activeTab}` en ChessDashboard); el estado local no sobrevive.
  const [practiceDrillId, setPracticeDrillId] = useState<string | null>(peekPracticeDrill);
  useEffect(() => {
    clearPracticeDrill();
  }, []);

  return (
    <div className="space-y-6">
      <SegmentedControl
        options={VIEWS}
        value={view}
        onChange={next =>
          onNavigate(next === 'calculation' ? 'drills' : next === 'repeated' ? 'drills-repetidas' : `drills-${next}`)
        }
        aria-label="Tipo de ejercicio"
      />

      <LazyTab>
        {view === 'calculation' ? (
          <BlunderDrillsTab
            initialDrillId={practiceDrillId}
            onConsumeInitialDrill={() => setPracticeDrillId(null)}
          />
        ) : view === 'endgames' ? (
          <EndgameDrillsTab />
        ) : view === 'repeated' ? (
          <RepeatedMistakesView
            onPracticeDrill={id => {
              setPracticeDrillId(id);
              requestPracticeDrill(id);
              onNavigate('drills');
            }}
          />
        ) : (
          <ConversionDrillsTab />
        )}
      </LazyTab>
    </div>
  );
};

export default DrillsHubTab;
