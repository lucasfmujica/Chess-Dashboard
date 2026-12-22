import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { BlunderDrill } from '../types/blunders';
import { gamePhaseFromPlyFen } from './queueSelection';

/**
 * Etiqueta de estudio para un drill: una sola, la primera regla que coincide.
 *
 * No hay variante principal guardada (ver `MoveAnalysis`), así que todo sale de
 * reglas estáticas con chess.js sobre `fenBefore`/`playedSan`/`bestMoveUci` y de
 * las evaluaciones ya guardadas. No toca Stockfish. Es una ayuda, no un veredicto.
 */
export type ErrorType =
  | 'mate_allowed'
  | 'hanging_piece'
  | 'tactic_allowed'
  | 'endgame_technique'
  | 'opening'
  | 'calculation_or_strategy'
  | 'unclassified';

export const ERROR_TYPE_ORDER: readonly ErrorType[] = [
  'mate_allowed',
  'hanging_piece',
  'tactic_allowed',
  'endgame_technique',
  'opening',
  'calculation_or_strategy',
  'unclassified',
];

export const MAIN_ERROR_TYPES: readonly Exclude<ErrorType, 'unclassified'>[] = [
  'mate_allowed',
  'hanging_piece',
  'tactic_allowed',
  'endgame_technique',
  'opening',
  'calculation_or_strategy',
];

export const ERROR_TYPE_LABELS: Record<ErrorType, string> = {
  mate_allowed: 'Mate permitido',
  hanging_piece: 'Pieza colgada',
  tactic_allowed: 'Táctica permitida',
  endgame_technique: 'Técnica de final',
  opening: 'Apertura',
  calculation_or_strategy: 'Error de cálculo o estrategia',
  unclassified: 'Sin clasificar',
};

/** Tono de `Badge` por etiqueta; compartido por Cálculo y Repetidas sin acoplar sus bundles. */
export const ERROR_TYPE_TONES: Record<ErrorType, 'loss' | 'alert' | 'accent' | 'neutral'> = {
  mate_allowed: 'loss',
  hanging_piece: 'alert',
  tactic_allowed: 'alert',
  endgame_technique: 'accent',
  opening: 'accent',
  calculation_or_strategy: 'neutral',
  unclassified: 'neutral',
};

export type ErrorTypeInput = Pick<
  BlunderDrill,
  'fenBefore' | 'playedSan' | 'bestMoveUci' | 'ply' | 'evalBefore' | 'evalAfter' | 'cpLoss'
>;

const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Mismo corte que `mistake` en `src/engine/analyzeGame.ts`. */
const MISTAKE_CP_LOSS = 150;
/** `toWhiteCp` codifica mate como ±(10000 − 10·n), normalizado a Blancas. */
const MATE_EVAL_THRESHOLD = 9900;
/** Último ply de apertura: jugada 12 (mismo corte que `OPENING_MAX_PLY`). */
const OPENING_MAX_PLY = 24;

const other = (color: Color): Color => (color === 'w' ? 'b' : 'w');

const bestMoveWasCapture = (fenBefore: string, bestMoveUci: string): boolean => {
  try {
    const mv = new Chess(fenBefore).move({
      from: bestMoveUci.slice(0, 2),
      to: bestMoveUci.slice(2, 4),
      promotion: bestMoveUci[4],
    });
    return Boolean(mv?.captured);
  } catch {
    return false;
  }
};

/** Pieza propia (no peón ni rey) que queda sin defensa o atacada por una de menor valor. */
const leavesPieceHanging = (chess: Chess, mover: Color, bestWasCapture: boolean): boolean => {
  const opponent = other(mover);
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== mover || sq.type === 'p' || sq.type === 'k') continue;
      const oppAttackers = chess.attackers(sq.square, opponent);
      if (oppAttackers.length === 0) continue;
      if (!chess.isAttacked(sq.square, mover)) return true;
      if (bestWasCapture) continue;
      const value = PIECE_VALUE[sq.type];
      const lowerAttacker = oppAttackers.some(attSq => {
        const att = chess.get(attSq);
        // El rey vale 0 acá, pero no puede capturar una pieza defendida: no cuenta como atacante menor.
        return !!att && att.type !== 'k' && PIECE_VALUE[att.type] < value;
      });
      if (lowerAttacker) return true;
    }
  }
  return false;
};

/**
 * ¿El rival (que mueve en `chess`) tiene una respuesta que gana material?
 * Aproximación sin PV: jaque con ventaja, captura favorable o gratis, o tenedor.
 * Cada jugada se prueba con move/undo; el tablero vuelve siempre al estado inicial.
 */
const opponentHasWinningReply = (chess: Chess, mover: Color): boolean => {
  const opponent = other(mover);
  for (const mv of chess.moves({ verbose: true })) {
    if (mv.san.endsWith('#')) return true;
    chess.move(mv);
    try {
      if (isWinningReply(chess, mv, mover, opponent)) return true;
    } finally {
      chess.undo();
    }
  }
  return false;
};

/** Evalúa `mv` ya jugada sobre `chess` (ahora mueve `mover`). */
const isWinningReply = (chess: Chess, mv: Move, mover: Color, opponent: Color): boolean => {
  const mine = mover;
  const movedValue = PIECE_VALUE[mv.piece];
  const destAttackedByMe = chess.isAttacked(mv.to, mine);
  const givesCheck = mv.san.endsWith('+');

  // Piezas de `mover` que la pieza recién movida ataca (rey incluido).
  const targets: { type: PieceSymbol; square: Square }[] = [];
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== mine) continue;
      if (sq.type !== 'k' && PIECE_VALUE[sq.type] < 3) continue;
      if (chess.attackers(sq.square, opponent).includes(mv.to)) targets.push(sq);
    }
  }

  if (givesCheck) {
    if (mv.captured || !destAttackedByMe) return true;
    if (targets.some(t => t.type !== 'k')) return true;
  }

  if (mv.captured) {
    // Capturar algo de más valor que la pieza que captura, o capturar gratis.
    // El cambio parejo y defendido no gana nada, así que no cuenta.
    if (PIECE_VALUE[mv.captured] > movedValue) return true;
    if (!destAttackedByMe) return true;
  }

  // Tenedor: ataca dos piezas de valor ≥ 3 (o rey + pieza) sin quedar colgada.
  if (targets.length >= 2) {
    if (givesCheck) return true;
    const lowerAttacker = chess
      .attackers(mv.to, mine)
      .some(attSq => {
        const att = chess.get(attSq);
        return !!att && att.type !== 'k' && PIECE_VALUE[att.type] < movedValue;
      });
    const hanging = destAttackedByMe && (lowerAttacker || !chess.isAttacked(mv.to, opponent));
    if (!hanging) return true;
  }
  return false;
};

export const errorTypeOf = (drill: ErrorTypeInput): ErrorType => {
  let chess: Chess;
  let mover: Color;
  try {
    chess = new Chess(drill.fenBefore);
    mover = chess.turn();
    if (!chess.move(drill.playedSan)) return 'unclassified';
  } catch {
    return 'unclassified';
  }

  const sign = mover === 'w' ? 1 : -1;
  const beforeMover = sign * drill.evalBefore;
  const afterMover = sign * drill.evalAfter;
  if (afterMover <= -MATE_EVAL_THRESHOLD && beforeMover > -MATE_EVAL_THRESHOLD) return 'mate_allowed';

  const costly = drill.cpLoss >= MISTAKE_CP_LOSS;
  if (costly) {
    if (leavesPieceHanging(chess, mover, bestMoveWasCapture(drill.fenBefore, drill.bestMoveUci))) {
      return 'hanging_piece';
    }
    if (opponentHasWinningReply(chess, mover)) return 'tactic_allowed';
  }

  if (gamePhaseFromPlyFen(drill.ply, drill.fenBefore) === 'endgame') return 'endgame_technique';
  if (drill.ply <= OPENING_MAX_PLY) return 'opening';
  return 'calculation_or_strategy';
};
