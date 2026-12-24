import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import type { Game } from '../types/chess';

const AnalysisViewer = lazy(() => import('../components/chess/AnalysisViewer'));

export interface GameViewerData {
  /**
   * `games.id`, cuando lo cargado es una partida guardada y no un PGN pegado.
   * Es lo que permite que el diagnóstico de motores aparezca junto al tablero:
   * sin él no hay contra qué buscar.
   */
  gameId?: string;
  /** Origen y ritmo de la partida guardada: deciden si la gráfica marca momentos críticos. */
  source?: Game['source'];
  speed?: Game['speed'];
  pgn?: string;
  orientation?: 'white' | 'black';
  white?: string;
  black?: string;
  result?: string;
  title?: string;
}

interface GameViewerContextValue {
  openGameViewer: (data: GameViewerData) => void;
  closeGameViewer: () => void;
}

const GameViewerContext = createContext<GameViewerContextValue | null>(null);

export const useGameViewer = (): GameViewerContextValue => {
  const ctx = useContext(GameViewerContext);
  if (!ctx) throw new Error('useGameViewer must be used within a GameViewerProvider');
  return ctx;
};

export const GameViewerProvider = ({ children }: { children: ReactNode }) => {
  const [data, setData] = useState<GameViewerData | null>(null);

  const openGameViewer = useCallback((d: GameViewerData) => setData(d), []);
  const closeGameViewer = useCallback(() => setData(null), []);
  /** Si el clic empezó en el fondo. Soltar afuera una pieza arrastrada o un texto
   *  seleccionado también dispara `click` en el fondo, y no tiene que cerrar. */
  const pressedBackdrop = useRef(false);

  // Close on Escape
  useEffect(() => {
    if (!data) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeGameViewer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data, closeGameViewer]);

  return (
    <GameViewerContext.Provider value={{ openGameViewer, closeGameViewer }}>
      {children}
      {data && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onMouseDown={e => {
            pressedBackdrop.current = e.target === e.currentTarget;
          }}
          onClick={() => {
            if (pressedBackdrop.current) closeGameViewer();
          }}
          role="dialog"
          aria-modal="true"
          aria-label="Game replay"
        >
          <div
            className="w-full max-w-6xl max-h-[92vh] overflow-y-auto rounded-xl border border-hairline bg-surface shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-hairline">
              <h3 className="text-sm font-semibold text-fg">{data.title || 'Game Replay'}</h3>
              <button
                onClick={closeGameViewer}
                aria-label="Close"
                className="p-1.5 rounded-md text-fg-muted hover:bg-surface-2 hover:text-fg transition-colors"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5">
              <Suspense fallback={<div className="py-16 text-center text-sm text-fg-muted">Loading board…</div>}>
                <AnalysisViewer data={data} />
              </Suspense>
            </div>
          </div>
        </div>
      )}
    </GameViewerContext.Provider>
  );
};
