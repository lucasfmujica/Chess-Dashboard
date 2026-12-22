import { Chess } from 'chess.js';
import type { GameAnalysis } from '../engine/analyzeGame';
import { parsePgn } from '../hooks/useGameReplay';
import type { Game } from '../types/chess';
import { errorTypeOf, type ErrorType } from './errorType';
import { gameRhythm } from './gameRhythm';

/**
 * Repaso guiado: los peores errores propios de una partida larga u OTB, para
 * revisarlos antes de abrir el motor. Todo sale del análisis ya cacheado; acá no
 * hay Stockfish ni escrituras.
 */

/** OTB y rápidas/clásicas: las partidas donde vale la pena el repaso lento. */
export const isLongOrOtbGame = (game?: Pick<Game, 'source' | 'speed'> | null): boolean => {
  if (!game) return false;
  const rhythm = gameRhythm(game.source, game.speed);
  return rhythm === 'otb' || rhythm === 'slow';
};

export interface GuidedReviewMoment {
  ply: number;
  /** `Math.ceil(ply / 2)`. */
  moveNumber: number;
  fenBefore: string;
  playedSan: string;
  bestMoveUci: string;
  bestMoveSan: string;
  cpLoss: number;
  evalBefore: number;
  evalAfter: number;
  quality: 'mistake' | 'blunder';
  errorType: ErrorType;
}

const sanFromUci = (fen: string, uci: string): string => {
  try {
    const move = new Chess(fen).move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    });
    return move?.san ?? uci;
  } catch {
    return uci;
  }
};

/**
 * Los `max` errores propios más caros, devueltos en orden de partida.
 * Se elige por `cpLoss` (desempate: el más temprano) y recién después se
 * reordena por jugada, para que el repaso recorra la partida de punta a punta.
 */
export const pickWorstMoments = (
  game: Pick<Game, 'color' | 'pgn'>,
  analysis: GameAnalysis | null | undefined,
  max = 3
): GuidedReviewMoment[] => {
  if (!game.pgn || !analysis || max <= 0) return [];
  const { fens, sans } = parsePgn(game.pgn);
  const playerMovesOnOddPly = game.color === 'W';

  const moments: GuidedReviewMoment[] = [];
  for (const mv of analysis.moves) {
    if (mv.quality !== 'mistake' && mv.quality !== 'blunder') continue;
    if (!mv.bestMoveUci) continue;
    if ((mv.ply % 2 === 1) !== playerMovesOnOddPly) continue;
    const fenBefore = fens[mv.ply - 1];
    const playedSan = sans[mv.ply - 1];
    const evalBefore = analysis.evals[mv.ply - 1];
    if (!fenBefore || !playedSan || evalBefore === undefined) continue;

    moments.push({
      ply: mv.ply,
      moveNumber: Math.ceil(mv.ply / 2),
      fenBefore,
      playedSan,
      bestMoveUci: mv.bestMoveUci,
      bestMoveSan: sanFromUci(fenBefore, mv.bestMoveUci),
      cpLoss: mv.cpLoss,
      evalBefore,
      evalAfter: mv.evalCp,
      quality: mv.quality,
      errorType: errorTypeOf({
        fenBefore,
        playedSan,
        bestMoveUci: mv.bestMoveUci,
        ply: mv.ply,
        evalBefore,
        evalAfter: mv.evalCp,
        cpLoss: mv.cpLoss,
      }),
    });
  }

  return moments
    .sort((a, b) => b.cpLoss - a.cpLoss || a.ply - b.ply)
    .slice(0, max)
    .sort((a, b) => a.ply - b.ply);
};

/** Coincidencia exacta de UCI (incluida la coronación), sin distinguir mayúsculas. */
export const isBestMoveMatch = (triedUci: string, bestMoveUci: string): boolean =>
  triedUci.trim().toLowerCase() === bestMoveUci.trim().toLowerCase();

/** Igual que `fmtEval` de los drills, con signo explícito para ventaja de Blancas. */
export const formatGuidedEval = (cp: number): string =>
  Math.abs(cp) >= 9000 ? (cp > 0 ? '#' : '-#') : (cp > 0 ? '+' : '') + (cp / 100).toFixed(1);
