import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties } from 'react';
import {
  AdjustmentsHorizontalIcon,
  ArrowPathIcon,
  ArrowTrendingUpIcon,
  BoltIcon,
  CalculatorIcon,
  FlagIcon,
} from '@heroicons/react/24/outline';
import { Chessboard } from 'react-chessboard';
import { boardSquareStyles } from '../boardTheme';
import BoardFrame from '../BoardFrame';
import { Badge, Button, Card, CardHeader, SegmentedControl } from '../../ui';
import { PieceGlyph } from '../../ui/PieceGlyph';
import PuzzleBoard from '../PuzzleBoard';
import CalculationExercise from '../CalculationExercise';
import PlayoutBoard from '../PlayoutBoard';
import EndgameContinuationReplay from '../EndgameContinuationReplay';
import PhysicalBoardExercise, { type PhysicalBoardResult } from '../PhysicalBoardExercise';
import PhysicalBoardToggle from '../PhysicalBoardToggle';
import BlockTimer from '../BlockTimer';
import BlockSummary from './BlockSummary';
import BlockExportControls from './BlockExportControls';
import WoodpeckerCard from './WoodpeckerCard';
import { useModal } from '../../modals/ModalContext';
import { useBlunderDrills } from '../../../hooks/useBlunderDrills';
import { useEndgameDrills } from '../../../hooks/useEndgameDrills';
import { useConversionQueue } from '../../../hooks/useConversionQueue';
import { useConcepts } from '../../../hooks/useConcepts';
import useLocalStorage from '../../../hooks/useLocalStorage';
import { usePhysicalBoardMode } from '../../../hooks/usePhysicalBoardMode';
import { useGames } from '../../../context/GamesContext';
import { archivedBlitzIds } from '../../../utils/blitzArchive';
import { ERROR_TYPE_LABELS, errorTypeOf, type ErrorType } from '../../../utils/errorType';
import { previousMoveSan } from '../../../utils/previousMove';
import { countDrillsByPosition } from '../../../utils/repeatedMistakes';
import {
  BLOCK_SIZE_KEY,
  appendBlockHistory,
  buildDailyBlock,
  clearBlockSession,
  computeBlockSummary,
  loadBlockSession,
  saveBlockSession,
  todayDayKey,
  type BlockResult,
  type BlockSession,
  type BlockSummary as BlockSummaryData,
  type DailyBlockItem,
} from '../../../utils/dailyBlock';
import { loadActiveSetId, loadWoodpeckerSets, resolveActiveSet } from '../../../utils/woodpecker';
import type { ConversionItem } from '../../../constants/conversionQueue';
import type { Game } from '../../../types/chess';
import type { RecordOptions } from '../../../hooks/useConversionQueue';

/**
 * «Hoy / Gimnasio»: un bloque de 15 a 20 ejercicios (o 10 en modo liviano),
 * mitad finales y mitad táctica, en una lista que se congela al arrancar.
 * No escribe sesiones en la base: cada ejercicio guarda su resultado por el
 * mismo camino que su pestaña de Ejercicios; el bloque solo vive en localStorage.
 */

const DEFAULT_SIZE = 18;
const LIGHT_SIZE = 10;
const SIZE_OPTIONS = [15, 16, 17, 18, 19, 20];

const sanitizeSize = (n: unknown): number =>
  n === LIGHT_SIZE || (typeof n === 'number' && SIZE_OPTIONS.includes(n)) ? n : DEFAULT_SIZE;

export const QUESTIONS = '¿Qué amenaza el rival? · ¿Cómo lo gano? · ¿Cómo me va a ganar?';

const BOARD_GRID =
  'p-4 grid gap-6 sm:p-6 xl:grid-cols-[minmax(0,var(--board-user,var(--board-fit)))_minmax(360px,1fr)]';
const boardFit = { '--board-fit': 'calc(100dvh - 300px)' } as CSSProperties;

const secondsSince = (start: number) => Math.max(0, Math.round((Date.now() - start) / 1000));

const refKey = (r: { kind: string; id: string }) => `${r.kind}:${r.id}`;

interface ExerciseProps<T> {
  item: T;
  /**
   * Se llama una sola vez por ejercicio, con el primer resultado. `ownNext`
   * avisa que el ejercicio tiene su propio "Siguiente" (Cálculo) y el del
   * bloque debe esperarlo.
   */
  onResolved: (correct: boolean, ownNext?: boolean) => void;
  /** Para los ejercicios con "Siguiente" propio (Cálculo). */
  onNext: () => void;
}

type Resolved = { correct: boolean; seconds: number; ownNext: boolean } | null;

/* ───────────────────────── Táctica ───────────────────────── */

export const BlunderExercise = ({
  item,
  onResolved,
  onNext,
  allowCalculation = true,
}: ExerciseProps<Extract<DailyBlockItem, { kind: 'blunder' }>> & {
  /** Cálculo escribe `training_attempts`; el Woodpecker lo apaga para no tocar la base. */
  allowCalculation?: boolean;
}) => {
  const [mode, setMode] = useState<'solve' | 'calculo'>('solve');
  const { drill } = item;
  const orientation: 'white' | 'black' = drill.game.color === 'B' ? 'black' : 'white';
  return (
    <div className={BOARD_GRID} style={boardFit}>
      <div className="min-w-0">
        {mode === 'calculo' ? (
          <CalculationExercise
            fen={drill.fenBefore}
            bestMoveUci={drill.bestMoveUci}
            orientation={orientation}
            resetKey={drill.id}
            itemId={drill.id}
            onGraded={correct => onResolved(correct, true)}
            onNext={onNext}
          />
        ) : (
          <PuzzleBoard
            fen={drill.fenBefore}
            bestMoveUci={drill.bestMoveUci}
            orientation={orientation}
            resetKey={drill.id}
            onFirstResult={correct => onResolved(correct)}
          />
        )}
      </div>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="alert">Táctica</Badge>
          <Badge tone="neutral">Juegan las {orientation === 'white' ? 'blancas' : 'negras'}</Badge>
        </div>
        {allowCalculation && (
          <SegmentedControl
            aria-label="Modo de táctica"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'solve', label: 'Resolver' },
              { value: 'calculo', label: 'Cálculo' },
            ]}
          />
        )}
      </div>
    </div>
  );
};

/* ───────────────────────── Finales ───────────────────────── */

export const EndgameExercise = ({
  item,
  onResolved,
}: Omit<ExerciseProps<Extract<DailyBlockItem, { kind: 'endgame' }>>, 'onNext'>) => {
  const { drill } = item;
  const [finished, setFinished] = useState(false);
  const [showContinuation, setShowContinuation] = useState(false);
  const orientation: 'white' | 'black' = drill.game.color === 'B' ? 'black' : 'white';
  return (
    <div className={BOARD_GRID} style={boardFit}>
      <div className="min-w-0">
        {/* Oculto y no desmontado: desmontar reinicia la partida jugada. */}
        <div className={showContinuation ? 'hidden' : ''}>
          <PlayoutBoard
            fen={drill.fen}
            orientation={orientation}
            resetKey={drill.id}
            onFinish={clean => {
              setFinished(true);
              onResolved(clean);
            }}
          />
        </div>
        {showContinuation && (
          <EndgameContinuationReplay gameId={drill.gameId} fromPly={drill.ply} orientation={orientation} />
        )}
      </div>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">Final</Badge>
          <Badge tone="neutral">Juegan las {orientation === 'white' ? 'blancas' : 'negras'}</Badge>
        </div>
        <p className="text-sm text-fg-muted">
          {finished
            ? 'Terminado. Podés ver cómo siguió la partida real antes de pasar al siguiente.'
            : 'Jugalo contra el motor hasta el final.'}
        </p>
        {finished && (
          <Button variant="secondary" onClick={() => setShowContinuation(v => !v)}>
            {showContinuation ? '← Volver a mi partida' : 'Ver cómo siguió la partida real'}
          </Button>
        )}
      </div>
    </div>
  );
};

/* ───────────────────────── Conversión ───────────────────────── */

const ConversionExercise = ({
  item,
  onResolved,
}: Omit<ExerciseProps<Extract<DailyBlockItem, { kind: 'conversion' }>>, 'onNext'>) => {
  const data: ConversionItem = item.item;
  const [revealed, setRevealed] = useState(false);
  const [answered, setAnswered] = useState(false);
  const playable = data.acceptedUci.length > 0;
  const question = data.kind === 'conversion' ? '¿Mantuve la ventaja?' : '¿Lo resolví?';
  const answer = (correct: boolean) => {
    setAnswered(true);
    onResolved(correct);
  };
  return (
    <div className={BOARD_GRID} style={boardFit}>
      <div className="min-w-0">
        {playable ? (
          <PuzzleBoard
            fen={data.fen}
            bestMoveUci={data.acceptedUci[0]}
            acceptedUci={data.acceptedUci}
            orientation={data.color}
            resetKey={data.id}
            onFirstResult={correct => onResolved(correct)}
          />
        ) : (
          <BoardFrame>
            <Chessboard
              options={{
                position: data.fen,
                boardOrientation: data.color,
                allowDragging: false,
                showNotation: true,
                ...boardSquareStyles,
              }}
            />
          </BoardFrame>
        )}
      </div>
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">Conversión</Badge>
          <Badge tone="neutral">
            <PieceGlyph color={data.color === 'white' ? 'W' : 'B'} /> Juegan las{' '}
            {data.color === 'white' ? 'blancas' : 'negras'}
          </Badge>
        </div>
        {!playable && !revealed && (
          <div className="space-y-3">
            <p className="font-serif text-lg font-semibold text-fg">{question}</p>
            <p className="text-sm text-fg-muted">Pensá el plan y después mostralo para autoevaluarte.</p>
            <Button variant="primary" className="h-11 w-full" onClick={() => setRevealed(true)}>
              Mostrar el plan
            </Button>
          </div>
        )}
        {!playable && revealed && (
          <div className="space-y-3">
            {data.plan && <p className="font-serif text-base text-fg">{data.plan}</p>}
            {!answered && (
              <>
                <p className="font-serif text-lg font-semibold text-fg">{question}</p>
                <div className="flex gap-3">
                  <Button variant="danger" className="h-11 flex-1" onClick={() => answer(false)}>
                    No
                  </Button>
                  <Button variant="primary" className="h-11 flex-1" onClick={() => answer(true)}>
                    Sí
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* ───────────────────── Tablero físico ───────────────────── */

interface PhysicalExerciseProps {
  item: DailyBlockItem;
  games: Game[];
  label: string;
  errorTypeLabel: (id: string) => string;
  nextLabel: string;
  timerSlot: React.ReactNode;
  onReveal: () => void;
  onRecord: (result: PhysicalBoardResult) => void;
  onNext: () => void;
  /**
   * Con `false` no se pasa `itemId` ni se pregunta por candidatas: esa pregunta
   * es la que escribe `training_attempts`, y el Woodpecker no toca la base.
   */
  trackAttempts?: boolean;
}

/** El ejercicio en pantalla, sin tablero interactivo: se juega en el tablero físico. */
export const PhysicalExercise = ({
  item,
  games,
  label,
  errorTypeLabel,
  nextLabel,
  timerSlot,
  onReveal,
  onRecord,
  onNext,
  trackAttempts = true,
}: PhysicalExerciseProps) => {
  const shared = { exerciseLabel: label, nextLabel, timerSlot, onReveal, onRecord, onNext, resetKey: refKey(item) };
  if (item.kind === 'blunder') {
    const { drill } = item;
    const pgn = games.find(g => g.id === drill.gameId)?.pgn;
    return (
      <PhysicalBoardExercise
        {...shared}
        fen={drill.fenBefore}
        orientation={drill.game.color === 'B' ? 'black' : 'white'}
        // `ply` es la jugada errada: la previa es la anterior (hay `ply - 1` jugadas en `fenBefore`).
        previousMoveSan={previousMoveSan(pgn, drill.ply - 1, drill.fenBefore)}
        bestMoveUci={drill.bestMoveUci}
        playedSan={drill.playedSan}
        errorTypeLabel={errorTypeLabel(drill.id)}
        showCandidateQuestion={trackAttempts}
        // Sin SRS (Woodpecker) tampoco hay confianza que elegir.
        showConfidencePicker={trackAttempts}
        itemId={trackAttempts ? drill.id : undefined}
      />
    );
  }
  if (item.kind === 'endgame') {
    const { drill } = item;
    const orientation = drill.game.color === 'B' ? 'black' : 'white';
    return (
      <PhysicalBoardExercise
        {...shared}
        fen={drill.fen}
        orientation={orientation}
        showConfidencePicker={trackAttempts}
        endgameReplay={<EndgameContinuationReplay gameId={drill.gameId} fromPly={drill.ply} orientation={orientation} />}
      />
    );
  }
  const data = item.item;
  return (
    <PhysicalBoardExercise
      {...shared}
      fen={data.fen}
      orientation={data.color}
      acceptedUci={data.acceptedUci}
      plan={data.plan}
      showConfidencePicker={false}
    />
  );
};

/* ───────────────────────── Vista ───────────────────────── */

type Phase = 'home' | 'active' | 'summary';

interface TodayBlockTabProps {
  onNavigate?: (tab: string) => void;
}

type TrainingModeId =
  | 'drills'
  | 'drills-endgames'
  | 'drills-conversion'
  | 'drills-repetidas'
  | 'woodpecker'
  | 'woodpecker-set';

// Los modos vigentes de entrenamiento: misma navegación que los viejos
// «Accesos rápidos», ahora como grilla con ícono, descripción y contador.
const TRAINING_MODES: {
  id: TrainingModeId;
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
  unit: [singular: string, plural: string];
}[] = [
  {
    id: 'drills',
    label: 'Cálculo',
    description: 'Tus errores de partida: calculá la mejor jugada antes de mover.',
    icon: CalculatorIcon,
    unit: ['posición', 'posiciones'],
  },
  {
    id: 'drills-endgames',
    label: 'Finales',
    description: 'Finales de tus partidas, con la continuación jugada contra el motor.',
    icon: FlagIcon,
    unit: ['final', 'finales'],
  },
  {
    id: 'drills-conversion',
    label: 'Conversión',
    description: 'Posiciones ganadas que hay que llevar a casa sin soltar la ventaja.',
    icon: ArrowTrendingUpIcon,
    unit: ['posición', 'posiciones'],
  },
  {
    id: 'drills-repetidas',
    label: 'Repetidas',
    description: 'Posiciones donde fallaste más de una vez: las que más cuestan.',
    icon: ArrowPathIcon,
    unit: ['posición', 'posiciones'],
  },
  {
    id: 'woodpecker',
    label: 'Woodpecker',
    description: 'Tu set fijo en ciclos cada vez más rápidos, con el tiempo y el acierto de cada vuelta.',
    icon: BoltIcon,
    unit: ['posición', 'posiciones'],
  },
  {
    id: 'woodpecker-set',
    label: 'Tu set',
    description: 'Armá un set con tus propios errores: elegí tamaño, origen, fase y tipo de error.',
    icon: AdjustmentsHorizontalIcon,
    unit: ['posición', 'posiciones'],
  },
];

// Estimación de pantalla (no entra en ninguna lógica del bloque): ~2,2 min por ejercicio.
const MINUTES_PER_EXERCISE = 2.2;

// Los puntos de progreso solo entran con bloques cortos; con más, la barra alcanza.
const MAX_PROGRESS_DOTS = 25;

const TodayBlockTab = ({ onNavigate }: TodayBlockTabProps) => {
  const modal = useModal();
  const blunderDrills = useBlunderDrills();
  const endgameDrills = useEndgameDrills();
  const { games } = useGames();
  const { concepts, loading: conceptsLoading, error: conceptsError } = useConcepts();
  const [physicalMode] = usePhysicalBoardMode();

  // Las posiciones de conversión viven en su propio chunk: se piden recién acá.
  const [conversionItems, setConversionItems] = useState<ConversionItem[]>([]);
  const [conversionFailed, setConversionFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void import('../../../constants/conversionQueue')
      .then(m => {
        if (!cancelled) setConversionItems(m.ALL_CONVERSION_ITEMS);
      })
      // Si falla el chunk, el bloque sigue con finales y táctica en vez de
      // quedar en «Cargando…»; el relleno cruzado cubre lo que falte.
      .catch(() => {
        if (!cancelled) setConversionFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const conversionQueue = useConversionQueue(conversionItems);

  // Solo para el contador de la grilla; la tarjeta lee su propio estado.
  const [woodpeckerSet] = useState(() => resolveActiveSet(loadWoodpeckerSets(), loadActiveSetId()));

  const [storedSize, setStoredSize] = useLocalStorage<number>(BLOCK_SIZE_KEY, DEFAULT_SIZE);
  const size = sanitizeSize(storedSize);

  const [phase, setPhase] = useState<Phase>('home');
  const [dayKey] = useState(() => todayDayKey());
  const [saved, setSaved] = useState<BlockSession | null>(() => loadBlockSession(dayKey));

  const [items, setItems] = useState<DailyBlockItem[]>([]);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<BlockResult[]>([]);
  const [startedAt, setStartedAt] = useState(0);
  const [exerciseStartedAt, setExerciseStartedAt] = useState(0);
  const [resolved, setResolved] = useState<Resolved>(null);
  // Segundos al tocar «Mostrar solución» (modo tablero físico): congela el reloj antes de registrar.
  const [revealedSeconds, setRevealedSeconds] = useState<number | null>(null);
  const [summary, setSummary] = useState<BlockSummaryData | null>(null);
  const [tick, setTick] = useState(() => Date.now());

  const ready =
    !blunderDrills.loading &&
    !endgameDrills.loading &&
    (conversionItems.length > 0 || conversionFailed) &&
    conversionQueue.syncedAt !== null &&
    !conceptsLoading;

  const errorTypes = useMemo(() => {
    const map = new Map<string, ErrorType>();
    for (const d of blunderDrills.drills) map.set(d.id, errorTypeOf(d));
    return map;
  }, [blunderDrills.drills]);
  const errorTypesRef = useRef(errorTypes);
  errorTypesRef.current = errorTypes;
  const typeOfId = useCallback((id: string): ErrorType => errorTypesRef.current.get(id) ?? 'unclassified', []);

  // Sin conceptos cargados no se sabe qué posiciones protegen: no se archiva nada.
  const conceptsUnknown = conceptsLoading || !!conceptsError;
  const archivedIds = useMemo(
    () => (conceptsUnknown ? new Set<string>() : archivedBlitzIds(blunderDrills.drills, games, concepts)),
    [blunderDrills.drills, games, concepts, conceptsUnknown]
  );

  const build = useCallback(
    (blockSize: number) =>
      buildDailyBlock({
        blunders: blunderDrills.drills,
        endgames: endgameDrills.drills,
        conversion: conversionItems,
        conversionProgress: conversionQueue.progress,
        size: blockSize,
        dayKey,
        now: Date.now(),
        archivedIds,
        errorTypeOf: d => errorTypes.get(d.id) ?? 'unclassified',
        countByPosition: countDrillsByPosition(blunderDrills.drills),
      }),
    [blunderDrills.drills, endgameDrills.drills, conversionItems, conversionQueue.progress, dayKey, archivedIds, errorTypes]
  );

  // Solo en la portada: durante el bloque la lista está congelada y responder
  // cambia el progreso, así que recalcular acá no tiene sentido.
  const preview = useMemo(() => (phase === 'home' && ready ? build(size) : null), [phase, ready, build, size]);

  useEffect(() => {
    if (phase !== 'active') return;
    const id = setInterval(() => setTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [phase]);

  const persist = useCallback(
    (nextIndex: number, nextResults: BlockResult[], list: DailyBlockItem[], start: number) => {
      const session: BlockSession = {
        dayKey,
        size: list.length,
        itemRefs: list.map(i => ({ kind: i.kind, id: i.id })),
        currentIndex: nextIndex,
        startedAt: start,
        results: nextResults,
      };
      saveBlockSession(session);
      return session;
    },
    [dayKey]
  );

  const begin = (list: DailyBlockItem[], at: number, start: number, doneResults: BlockResult[]) => {
    setItems(list);
    setIndex(at);
    setResults(doneResults);
    setStartedAt(start);
    setExerciseStartedAt(Date.now());
    setResolved(null);
    setRevealedSeconds(null);
    setSummary(null);
    setPhase('active');
    persist(at, doneResults, list, start);
  };

  const startNew = () => {
    const block = build(size);
    if (block.items.length === 0) return;
    const now = Date.now();
    setTick(now);
    begin(block.items, 0, now, []);
  };

  const resume = () => {
    if (!saved) return;
    const byRef = new Map<string, DailyBlockItem>();
    for (const d of blunderDrills.drills) byRef.set(`blunder:${d.id}`, { kind: 'blunder', id: d.id, drill: d });
    for (const d of endgameDrills.drills) byRef.set(`endgame:${d.id}`, { kind: 'endgame', id: d.id, drill: d });
    for (const c of conversionItems) byRef.set(`conversion:${c.id}`, { kind: 'conversion', id: c.id, item: c });
    const list = saved.itemRefs.flatMap(r => byRef.get(refKey(r)) ?? []);
    if (list.length === 0) {
      clearBlockSession();
      setSaved(null);
      return;
    }
    // El tiempo fuera del bloque no cuenta: se retoma desde lo ya trabajado.
    const worked = saved.results.reduce((s, r) => s + (r.seconds ?? 0), 0);
    const now = Date.now();
    setTick(now);
    const start = now - worked * 1000;
    // Se había resuelto el último ejercicio y faltaba «Ver resumen».
    if (saved.currentIndex >= list.length) {
      setStartedAt(start);
      setItems(list);
      finish(saved.results, start);
      return;
    }
    begin(list, saved.currentIndex, start, saved.results);
  };

  const exit = async () => {
    const ok = await modal.confirm(
      'Salís del bloque. Queda guardado para retomarlo hoy.',
      'Salir del bloque'
    );
    if (!ok) return;
    // Un ejercicio ya resuelto está en `results` y su índice ya pasó al siguiente.
    setSaved(persist(index + (resolved ? 1 : 0), results, items, startedAt));
    setPhase('home');
  };

  const finish = (finalResults: BlockResult[], start: number) => {
    const finishedAt = Date.now();
    const s = computeBlockSummary(finalResults, start, finishedAt, typeOfId);
    appendBlockHistory(dayKey, s, finishedAt);
    clearBlockSession();
    setSaved(null);
    setSummary(s);
    setPhase('summary');
  };

  const advance = () => {
    const current = items[index];
    if (!current) return;
    // Un ejercicio resuelto ya quedó en `results` (y en localStorage) al
    // responder; acá solo se saltea el que no se contestó.
    const nextResults: BlockResult[] = resolved
      ? results
      : [...results, { kind: current.kind, id: current.id, outcome: 'skipped' }];
    if (index + 1 >= items.length) {
      finish(nextResults, startedAt);
      return;
    }
    setResults(nextResults);
    setIndex(index + 1);
    setExerciseStartedAt(Date.now());
    setResolved(null);
    setRevealedSeconds(null);
    persist(index + 1, nextResults, items, startedAt);
  };

  const current = items[index];

  /** Primer resultado del ejercicio en pantalla: lo guarda su SRS y congela el reloj. */
  const handleResolved = (correct: boolean, ownNext = false, confidence?: number) => {
    if (!current || resolved) return;
    const seconds = revealedSeconds ?? secondsSince(exerciseStartedAt);
    setResolved({ correct, seconds, ownNext });
    // El resultado se guarda ya, no al tocar «Siguiente»: salir o recargar
    // ahora no lo pierde ni deja repetir el ejercicio (doble repaso del SRS).
    const nextResults: BlockResult[] = [
      ...results,
      { kind: current.kind, id: current.id, outcome: correct ? 'correct' : 'wrong', seconds },
    ];
    setResults(nextResults);
    persist(index + 1, nextResults, items, startedAt);
    // Sin confianza elegida se llama igual que siempre (ajuste automático del SRS).
    const picked: [number] | [] = confidence === undefined ? [] : [confidence];
    if (current.kind === 'blunder') {
      void blunderDrills.solve(current.id, correct, ...picked);
    } else if (current.kind === 'endgame') {
      void endgameDrills.review(current.id, correct, ...picked);
    } else {
      const opts: RecordOptions = { seconds, ...(confidence !== undefined && { confidence }) };
      void conversionQueue.record(current.item, correct, opts);
    }
  };

  if (phase === 'summary' && summary) {
    return (
      <div className="space-y-6">
        <BlockSummary
          summary={summary}
          onRestart={() => setPhase('home')}
          items={items}
          dayKey={dayKey}
          errorTypeOf={d => typeOfId(d.id)}
        />
      </div>
    );
  }

  if (phase === 'active' && current) {
    const sessionMinutes = Math.max(0, Math.floor((tick - startedAt) / 60_000));
    const last = index + 1 >= items.length;
    const timer = (
      <BlockTimer
        startedAt={exerciseStartedAt}
        frozen={resolved !== null || revealedSeconds !== null}
        frozenSeconds={resolved?.seconds ?? revealedSeconds ?? undefined}
      />
    );
    return (
      <div className="space-y-4">
        <Card flush className="overflow-hidden">
          <div className="border-b border-hairline bg-surface-2 px-5 py-3 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-sm tabular-nums text-fg" data-testid="block-progress">
                  {index + 1} / {items.length} · {sessionMinutes} min
                </span>
                {items.length <= MAX_PROGRESS_DOTS && (
                  <span className="flex items-center gap-1" aria-hidden="true" data-testid="block-progress-dots">
                    {items.map((it, i) => (
                      <span
                        key={refKey(it)}
                        className={`h-1.5 w-1.5 rounded-full ${
                          i < index ? 'bg-accent' : i === index ? 'bg-brass ring-2 ring-brass/30' : 'bg-hairline-strong/60'
                        }`}
                      />
                    ))}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <PhysicalBoardToggle />
                {/* En modo tablero físico el reloj va dentro del ejercicio. */}
                {!physicalMode && timer}
                <Button variant="secondary" size="sm" onClick={() => void exit()}>
                  Salir del bloque
                </Button>
              </div>
            </div>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-sm bg-surface"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={items.length}
              aria-valuenow={index + 1}
              aria-label="Progreso del bloque"
            >
              <div
                className="h-full bg-accent transition-all duration-300"
                style={{ width: `${((index + 1) / items.length) * 100}%` }}
              />
            </div>
            {/* En modo físico el ejercicio ya muestra las preguntas. */}
            {!physicalMode && <p className="mt-2 text-xs text-fg-subtle">{QUESTIONS}</p>}
          </div>

          {physicalMode && (
            <PhysicalExercise
              key={refKey(current)}
              item={current}
              games={games}
              label={`Ejercicio ${index + 1} de ${items.length}`}
              errorTypeLabel={id => ERROR_TYPE_LABELS[typeOfId(id)]}
              nextLabel={last ? 'Ver resumen' : 'Siguiente'}
              timerSlot={timer}
              onReveal={() => setRevealedSeconds(secondsSince(exerciseStartedAt))}
              onRecord={r => handleResolved(r.correct, false, r.confidence)}
              onNext={() => advance()}
            />
          )}
          {!physicalMode && current.kind === 'blunder' && (
            <BlunderExercise
              key={refKey(current)}
              item={current}
              onResolved={handleResolved}
              onNext={() => advance()}
            />
          )}
          {!physicalMode && current.kind === 'endgame' && (
            <EndgameExercise key={refKey(current)} item={current} onResolved={handleResolved} />
          )}
          {!physicalMode && current.kind === 'conversion' && (
            <ConversionExercise key={refKey(current)} item={current} onResolved={handleResolved} />
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-hairline px-5 py-3 sm:px-6">
            {resolved ? (
              <>
                {/* En modo físico el ejercicio ya muestra «Anotado como…». */}
                {!physicalMode && (
                  <span className={`text-sm font-medium ${resolved.correct ? 'text-win' : 'text-loss'}`}>
                    {resolved.correct ? 'Correcto' : 'Fallado'}
                  </span>
                )}
                {physicalMode ? null : resolved.ownNext ? (
                  // Cálculo registra la pregunta de candidatas antes de ofrecer su propio «Siguiente».
                  <span className="ml-auto text-xs text-fg-subtle">
                    Terminá el registro de candidatas para seguir.
                  </span>
                ) : (
                  <Button variant="primary" className="ml-auto" onClick={() => advance()}>
                    {last ? 'Ver resumen' : 'Siguiente →'}
                  </Button>
                )}
              </>
            ) : (
              <Button variant="ghost" className="ml-auto" onClick={() => advance()}>
                Saltar
              </Button>
            )}
          </div>
        </Card>
      </div>
    );
  }

  // Portada
  const available = preview?.items.length ?? 0;
  const shortfall = preview?.shortfall ?? null;
  // Conversión es la mitad «finales» del bloque (ver buildDailyBlock).
  const splitEndgames = preview?.items.filter(i => i.kind !== 'blunder').length ?? 0;
  const splitTactics = available - splitEndgames;
  const estMinutes = Math.round(available * MINUTES_PER_EXERCISE);
  const repeatedPositions = [...countDrillsByPosition(blunderDrills.drills).values()].filter(n => n >= 2).length;
  const trainingCounts: Record<TrainingModeId, number | null> = {
    drills: blunderDrills.loading ? null : blunderDrills.drills.length,
    'drills-endgames': endgameDrills.loading ? null : endgameDrills.drills.length,
    'drills-conversion': conversionItems.length > 0 ? conversionItems.length : null,
    'drills-repetidas': blunderDrills.loading ? null : repeatedPositions,
    woodpecker: woodpeckerSet?.items.length ?? null,
    'woodpecker-set': null,
  };
  return (
    <div className="space-y-6">
      <Card className="space-y-5 shadow-card">
        <CardHeader
          title="Bloque de hoy"
          subtitle="Finales y táctica intercalados. La lista se arma al arrancar y no cambia mientras respondés."
        />

        {saved && (
          <div className="rounded border border-accent/40 bg-accent/10 p-4">
            <p className="font-medium text-fg">Tenés un bloque a medias</p>
            <p className="mt-1 text-sm text-fg-muted">
              Quedaste en el ejercicio {Math.min(saved.currentIndex + 1, saved.itemRefs.length)} de{' '}
              {saved.itemRefs.length}.
            </p>
            <div className="mt-3 flex flex-wrap gap-3">
              <Button variant="primary" onClick={resume} disabled={!ready}>
                Retomar bloque de hoy
              </Button>
            </div>
          </div>
        )}

        <div>
          <p className="text-label mb-2">Tamaño del bloque</p>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tamaño del bloque">
            <Button
              variant="secondary"
              size="sm"
              aria-label="Un ejercicio menos"
              disabled={size <= SIZE_OPTIONS[0] || size === LIGHT_SIZE}
              onClick={() => setStoredSize(size - 1)}
            >
              −
            </Button>
            {SIZE_OPTIONS.map(n => (
              <Button
                key={n}
                variant={n === size ? 'primary' : 'secondary'}
                size="sm"
                aria-pressed={n === size}
                onClick={() => setStoredSize(n)}
              >
                {n}
              </Button>
            ))}
            <Button
              variant="secondary"
              size="sm"
              aria-label="Un ejercicio más"
              disabled={size >= SIZE_OPTIONS[SIZE_OPTIONS.length - 1] || size === LIGHT_SIZE}
              onClick={() => setStoredSize(size + 1)}
            >
              +
            </Button>
          </div>
          <Button
            variant={size === LIGHT_SIZE ? 'primary' : 'secondary'}
            className="mt-3 h-auto flex-col items-start gap-0 py-2"
            aria-pressed={size === LIGHT_SIZE}
            onClick={() => setStoredSize(LIGHT_SIZE)}
          >
            <span>Modo liviano ({LIGHT_SIZE})</span>
            <span className="text-xs font-normal opacity-80">10 ejercicios · 20 a 25 min</span>
          </Button>
        </div>

        {preview && available > 0 && (
          <div data-testid="block-split">
            <p className="text-label mb-2">Reparto del bloque</p>
            <div
              className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-2"
              role="img"
              aria-label={`${splitEndgames} finales y ${splitTactics} de táctica`}
            >
              {splitEndgames > 0 && <div className="h-full bg-accent" style={{ flex: splitEndgames }} />}
              {splitTactics > 0 && <div className="h-full bg-brass" style={{ flex: splitTactics }} />}
            </div>
            <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs tabular-nums text-fg-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
                {splitEndgames} Finales
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-brass" aria-hidden="true" />
                {splitTactics} Táctica
              </span>
              <span>· ~{estMinutes} min</span>
            </p>
          </div>
        )}

        {preview && shortfall && (
          <p className="text-sm text-fg-muted" role="status">
            {shortfall.side === 'endgames'
              ? `Hoy hay menos finales disponibles: ${shortfall.actual} de ${shortfall.target}.`
              : `Hoy hay menos ejercicios de táctica disponibles: ${shortfall.actual} de ${shortfall.target}.`}
          </p>
        )}
        {preview && available < size && (
          <p className="text-sm text-fg-muted" role="status">
            Hay {available} ejercicio{available === 1 ? '' : 's'} disponible{available === 1 ? '' : 's'} para un
            bloque de {size}.
          </p>
        )}

        {/* Chip del tablero físico: el interruptor es el mismo, solo cambia el envoltorio. */}
        <div
          className={`inline-flex items-center rounded-full border px-3 transition-colors ${
            physicalMode ? 'border-brass bg-brass-tint text-brass' : 'border-hairline bg-surface-2 text-fg-muted'
          }`}
        >
          <PhysicalBoardToggle />
        </div>

        {preview && preview.items.length > 0 && (
          <div className="border-t border-hairline pt-4">
            <p className="text-label mb-2">Exportar el bloque armado</p>
            <BlockExportControls items={preview.items} dayKey={dayKey} errorTypeOf={d => typeOfId(d.id)} />
          </div>
        )}

        <div className="space-y-2">
          <Button
            variant="primary"
            className="h-12 w-full px-8 text-base sm:w-auto sm:min-w-[18rem]"
            disabled={!ready || available === 0}
            onClick={startNew}
          >
            {ready ? 'Arrancar bloque de hoy' : 'Cargando…'}
          </Button>
          {saved && <p className="text-xs text-fg-subtle">Arrancar uno nuevo reemplaza el bloque guardado.</p>}
        </div>
      </Card>

      <WoodpeckerCard onNavigate={tab => onNavigate?.(tab)} />

      <section aria-labelledby="training-grid-title" className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="training-grid-title" className="font-serif text-xl font-semibold leading-tight text-fg">
            Entrenamiento
          </h3>
          <button
            type="button"
            onClick={() => onNavigate?.('training')}
            className="rounded text-sm font-medium text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Plan de entrenamiento →
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TRAINING_MODES.map(m => {
            const count = trainingCounts[m.id];
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onNavigate?.(m.id)}
                className="group flex flex-col gap-3 rounded-lg border border-hairline bg-surface p-4 text-left shadow-card transition-colors hover:border-hairline-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-md bg-accent-tint text-accent">
                    <m.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  {count !== null && (
                    <span className="font-mono text-xs tabular-nums text-fg-subtle">
                      {count} {count === 1 ? m.unit[0] : m.unit[1]}
                    </span>
                  )}
                </span>
                <span>
                  <span className="block font-serif text-lg font-semibold leading-tight text-fg">{m.label}</span>
                  <span className="mt-1 block text-sm text-fg-muted">{m.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};

export default TodayBlockTab;
