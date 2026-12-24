import { createStoredChoice } from './createStoredChoice';

export const PIECE_SET_KEY = 'chess-dashboard-piece-set';

export type PieceSet = 'merida' | 'cristal';

/** Juego de piezas de todos los tableros: «merida» (default) o «cristal» (translúcidas). */
export const usePieceSet = createStoredChoice<PieceSet>({
  key: PIECE_SET_KEY,
  values: ['merida', 'cristal'],
  fallback: 'merida',
});

export default usePieceSet;
