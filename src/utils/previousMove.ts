import { parsePgn } from '../hooks/useGameReplay';

/** Piezas y turno: lo único que se compara entre dos FEN (los contadores no importan). */
const placementAndTurn = (fen: string): string => fen.trim().split(/\s+/).slice(0, 2).join(' ');

/**
 * La última jugada (SAN) que llevó a `fenBefore`, reconstruida desde el PGN de la partida.
 *
 * `ply` es la cantidad de jugadas ya hechas en `fenBefore`, así que la jugada
 * buscada es la de índice `ply - 1`. Si el PGN falta, no parsea, no alcanza o
 * la posición resultante no coincide con `fenBefore`, devuelve `null`: nunca
 * se inventa una jugada previa.
 */
export const previousMoveSan = (pgn: string | undefined, ply: number, fenBefore: string): string | null => {
  if (!pgn || !Number.isInteger(ply) || ply <= 0) return null;
  const { fens, sans, error } = parsePgn(pgn);
  if (error || ply > sans.length) return null;
  if (placementAndTurn(fens[ply]) !== placementAndTurn(fenBefore)) return null;
  return sans[ply - 1] ?? null;
};
