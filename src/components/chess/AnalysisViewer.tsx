import { useState } from 'react';
import type { GameViewerData } from '../../context/GameViewerContext';
import GameViewer from './GameViewer';
import DiagnosticsPanel, { type BoardMarks } from './tabs/annotations/DiagnosticsPanel';

/**
 * El visor con todas las herramientas de análisis: motor en vivo, explorador de
 * maestros, tus partidas y el diagnóstico de la posición.
 *
 * Lo comparten el Tablero de análisis y la ventana de partida para que ofrezcan
 * siempre lo mismo: una herramienta nueva se suma acá y aparece en los dos.
 */
const AnalysisViewer = ({ data, wide }: { data: GameViewerData | null; wide?: boolean }) => {
  /** Lo que el diagnóstico pinta sobre el tablero: la jugada del motor y las
   *  piezas que la jugada activó. Vive acá porque el panel se renderiza dentro
   *  del visor y la información tiene que subir al padre para poder bajar. */
  const [marks, setMarks] = useState<BoardMarks>({});

  return (
    <GameViewer
      pgn={data?.pgn}
      white={data?.white}
      black={data?.black}
      result={data?.result}
      orientation={data?.orientation}
      gameId={data?.gameId}
      source={data?.source}
      speed={data?.speed}
      showExplorer
      showEngine
      wide={wide}
      marks={marks}
      capture={position => (
        <DiagnosticsPanel position={position} gameId={data?.gameId} onMarks={setMarks} />
      )}
    />
  );
};

export default AnalysisViewer;
