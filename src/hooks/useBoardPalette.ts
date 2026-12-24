import { createStoredChoice } from './createStoredChoice';

export const BOARD_PALETTE_KEY = 'chess-dashboard-board-palette';

export type BoardPalette = 'torneo' | 'pizarra' | 'azul';

export const DEFAULT_BOARD_PALETTE: BoardPalette = 'torneo';

/**
 * El tablero lee --board-light / --board-dark; las paletas opcionales los pisan
 * desde [data-board-palette] en index.css. El script de index.html hace lo
 * mismo antes del primer paint para que no haya destello.
 */
const applyToDocument = (palette: BoardPalette) => {
  if (typeof document === 'undefined') return;
  if (palette === DEFAULT_BOARD_PALETTE) delete document.documentElement.dataset.boardPalette;
  else document.documentElement.dataset.boardPalette = palette;
};

/** Paleta del tablero: «torneo» (marfil + verde salvia, default), «pizarra» o «azul». */
export const useBoardPalette = createStoredChoice<BoardPalette>({
  key: BOARD_PALETTE_KEY,
  values: ['torneo', 'pizarra', 'azul'],
  fallback: DEFAULT_BOARD_PALETTE,
  onChange: applyToDocument,
});

export default useBoardPalette;
