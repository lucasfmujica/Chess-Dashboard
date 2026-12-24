import { useCallback, useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { extractPgnComments } from '../utils/pgnComments';

const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type MoveInput = string | { from: string; to: string; promotion?: string };

export interface GameReplay {
  /** FEN per position; index 0 is the start, index i is after ply i. */
  fens: string[];
  /** SAN of each ply. */
  sans: string[];
  /** Current ply (0 = start, sans.length = final position). */
  ply: number;
  /** FEN of the current ply. */
  fen: string;
  /** Total number of plies (half-moves). */
  totalPlies: number;
  /** Whether the line has at least one legal move. */
  isValid: boolean;
  error: string | null;
  goTo: (ply: number) => void;
  next: () => void;
  prev: () => void;
  first: () => void;
  last: () => void;
  /** Play a move from the current position, extending/branching the line. */
  playMove: (move: MoveInput) => boolean;
  /** Back to the loaded game, at the move the variation branches from. */
  reset: () => void;
  /** The loaded game, whole, whatever line is on the board. */
  main: { fens: string[]; sans: string[] };
  /** Go to a ply of the loaded game. The variations stay. */
  goToMain: (ply: number) => void;
  /** Lines tried on the board, in the order they were first played. */
  variations: Variation[];
  /** Index of the variation on the board; null on the game itself. */
  activeVariation: number | null;
  goToVariation: (index: number, ply: number) => void;
  removeVariation: (index: number) => void;
  /** True when the board is on a variation, past the move it branches from. */
  isVariation: boolean;
  /** First ply index where the line on the board diverges from the loaded game. */
  variationStart: number;
  /**
   * PGN comments of the loaded game, indexed like `main.fens`: index 0 is the
   * comment before the first move, index i the comment after ply i. `null`
   * where there is none (machine annotations like [%clk] are dropped).
   */
  comments: (string | null)[];
}

export interface Variation {
  /** Plies shared with the loaded game before branching off. */
  start: number;
  /** The whole line from move one, not only the plies that differ. */
  sans: string[];
}

interface Line {
  fens: string[];
  sans: string[];
}

interface ReplayState {
  ply: number;
  /** Index into `variations`, or null when following the loaded game. */
  active: number | null;
  variations: Line[];
}

const AT_START: ReplayState = { ply: 0, active: null, variations: [] };

export interface ParsedReplay {
  fens: string[];
  sans: string[];
  error: string | null;
}

/**
 * Strip PGN constructs chess.js cannot parse in the movetext: comments
 * ({...} and ;...), recursive variations (...) and NAGs ($n), and normalise
 * common OTB-PGN quirks (zeros for castling, move-suffix annotations).
 */
export const sanitizePgn = (pgn: string): string => {
  let s = pgn
    .replace(/\{[^}]*\}/g, ' ') // brace comments (e.g. clock/eval annotations)
    .replace(/;[^\n]*/g, ' ') // rest-of-line comments
    .replace(/\$\d+/g, ' '); // numeric annotation glyphs
  // Remove parenthesised variations, innermost first to handle nesting.
  let prev: string;
  do {
    prev = s;
    s = s.replace(/\([^()]*\)/g, ' ');
  } while (s !== prev);
  // Castling written with zeros (0-0-0 / 0-0) -> letters (O-O-O / O-O); long
  // castle first so it isn't half-matched. Handles both ASCII '-' and en/em
  // dashes that some exporters use.
  s = s.replace(/0[-–—]0[-–—]0/g, 'O-O-O').replace(/0[-–—]0/g, 'O-O');
  // Drop move-suffix annotations (!, ?, !!, ?!, …) attached to moves.
  s = s.replace(/[!?]/g, '');
  // Normalise spaced game-termination markers (e.g. Lichess study exports write
  // "1/2 - 1/2"); chess.js only accepts the canonical "1/2-1/2" / "1-0" / "0-1".
  s = s
    .replace(/1\s*\/\s*2\s*[-–—]\s*1\s*\/\s*2/g, '1/2-1/2')
    .replace(/(^|\s)1\s*[-–—]\s*0(\s|$)/g, (_m, a, b) => `${a}1-0${b}`)
    .replace(/(^|\s)0\s*[-–—]\s*1(\s|$)/g, (_m, a, b) => `${a}0-1${b}`);
  return s.replace(/[ \t]+/g, ' ');
};

/** Parse a PGN into per-ply FENs/SANs (index 0 = start position). Exported for reuse outside the hook (e.g. blunder mining). */
export const parsePgn = (pgn?: string): ParsedReplay => {
  if (!pgn || !pgn.trim()) {
    return { fens: [STARTING_FEN], sans: [], error: null };
  }
  try {
    const chess = new Chess();
    chess.loadPgn(sanitizePgn(pgn));
    const history = chess.history({ verbose: true });
    if (history.length === 0) {
      return { fens: [STARTING_FEN], sans: [], error: 'No moves found in PGN.' };
    }
    const fens = [history[0].before, ...history.map(m => m.after)];
    const sans = history.map(m => m.san);
    return { fens, sans, error: null };
  } catch (e) {
    return { fens: [STARTING_FEN], sans: [], error: (e as Error).message || 'Invalid PGN.' };
  }
};

/** How many plies two lines have in common from the start. */
const sharedPlies = (a: string[], b: string[]): number => {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
};

const clamp = (ply: number, line: Line): number => Math.max(0, Math.min(line.sans.length, ply));

/**
 * Parse a PGN/movetext string and expose step-through replay state plus the
 * ability to try other moves.
 *
 * The loaded game is never altered: a move that isn't in it opens a variation
 * beside it. With no game loaded, the board holds a single free line.
 */
export const useGameReplay = (pgn?: string): GameReplay => {
  const game = useMemo(() => parsePgn(pgn), [pgn]);
  const originalComments = useMemo(() => extractPgnComments(pgn), [pgn]);
  const [state, setState] = useState<ReplayState>(AT_START);

  // Reset to the loaded game whenever it changes.
  useEffect(() => setState(AT_START), [game]);

  const { ply, active, variations } = state;
  const line: Line = (active === null ? undefined : variations[active]) ?? game;
  const { fens, sans } = line;
  const hasGame = game.sans.length > 0;

  /**
   * Move along the line on the board. At or before the branching point a
   * variation and the game are the same position, so it goes back to the game:
   * otherwise "next" from there would never reach the game's own move.
   */
  const setPly = useCallback(
    (fn: (p: number, len: number) => number) =>
      setState(s => {
        const current = s.active === null ? game : s.variations[s.active];
        const target = clamp(fn(s.ply, current.sans.length), current);
        const backOnGame = game.sans.length > 0 && target <= sharedPlies(current.sans, game.sans);
        return { ...s, ply: target, active: backOnGame ? null : s.active };
      }),
    [game]
  );

  const goTo = useCallback((p: number) => setPly(() => p), [setPly]);
  const next = useCallback(() => setPly(p => p + 1), [setPly]);
  const prev = useCallback(() => setPly(p => p - 1), [setPly]);
  const first = useCallback(() => setPly(() => 0), [setPly]);
  const last = useCallback(() => setPly((_p, len) => len), [setPly]);

  const playMove = useCallback((move: MoveInput): boolean => {
    let ok = false;
    setState(s => {
      const current = s.active === null ? game : s.variations[s.active];
      const chess = new Chess(current.fens[s.ply]);
      let res = null;
      try {
        res = chess.move(move);
      } catch {
        res = null;
      }
      if (!res) return s;
      ok = true;
      const at = s.ply + 1;
      // Following the existing next move: just advance.
      if (current.sans[s.ply] === res.san) return { ...s, ply: at };

      const played: Line = {
        fens: [...current.fens.slice(0, at), chess.fen()],
        sans: [...current.sans.slice(0, s.ply), res.san],
      };
      // A variation already tried from here: reopen it instead of repeating it.
      const known = s.variations.findIndex(v => sharedPlies(v.sans, played.sans) === played.sans.length);
      if (known !== -1) return { ...s, ply: at, active: known };
      if (s.active === null) {
        return { ply: at, active: s.variations.length, variations: [...s.variations, played] };
      }
      // Inside a variation, another move replaces what followed it.
      return { ...s, ply: at, variations: s.variations.map((v, i) => (i === s.active ? played : v)) };
    });
    return ok;
  }, [game]);

  const goToMain = useCallback(
    (p: number) => setState(s => ({ ...s, active: null, ply: clamp(p, game) })),
    [game]
  );

  const goToVariation = useCallback(
    (index: number, p: number) =>
      setState(s => (s.variations[index] ? { ...s, active: index, ply: clamp(p, s.variations[index]) } : s)),
    []
  );

  const removeVariation = useCallback(
    (index: number) =>
      setState(s => {
        const removed = s.variations[index];
        if (!removed) return s;
        const rest = s.variations.filter((_v, i) => i !== index);
        if (s.active === index) {
          return { variations: rest, active: null, ply: sharedPlies(removed.sans, game.sans) };
        }
        return { ...s, variations: rest, active: s.active !== null && s.active > index ? s.active - 1 : s.active };
      }),
    [game]
  );

  const reset = useCallback(
    () =>
      setState(s => {
        // With no game there is nothing to go back to but an empty board.
        if (game.sans.length === 0) return AT_START;
        const current = s.active === null ? undefined : s.variations[s.active];
        return current ? { ...s, active: null, ply: sharedPlies(current.sans, game.sans) } : s;
      }),
    [game]
  );

  const comments = useMemo(
    () => game.fens.map((_f, i) => originalComments[i] ?? null),
    [game, originalComments]
  );
  const variationList = useMemo(
    () => (hasGame ? variations.map(v => ({ start: sharedPlies(v.sans, game.sans), sans: v.sans })) : []),
    [variations, game, hasGame]
  );

  return {
    fens,
    sans,
    ply,
    fen: fens[ply] ?? fens[fens.length - 1] ?? STARTING_FEN,
    totalPlies: sans.length,
    isValid: sans.length > 0,
    error: game.error,
    goTo,
    next,
    prev,
    first,
    last,
    playMove,
    reset,
    main: game,
    goToMain,
    variations: variationList,
    activeVariation: active,
    goToVariation,
    removeVariation,
    isVariation: active !== null,
    variationStart: sharedPlies(sans, game.sans),
    comments,
  };
};
