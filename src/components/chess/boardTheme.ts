import { createElement } from 'react';
import type { PieceRenderObject } from 'react-chessboard';
import { usePieceSet, type PieceSet } from '../../hooks/usePieceSet';

import wP from '../../assets/pieces/merida/wP.svg';
import wN from '../../assets/pieces/merida/wN.svg';
import wB from '../../assets/pieces/merida/wB.svg';
import wR from '../../assets/pieces/merida/wR.svg';
import wQ from '../../assets/pieces/merida/wQ.svg';
import wK from '../../assets/pieces/merida/wK.svg';
import bP from '../../assets/pieces/merida/bP.svg';
import bN from '../../assets/pieces/merida/bN.svg';
import bB from '../../assets/pieces/merida/bB.svg';
import bR from '../../assets/pieces/merida/bR.svg';
import bQ from '../../assets/pieces/merida/bQ.svg';
import bK from '../../assets/pieces/merida/bK.svg';
import glassWP from '../../assets/pieces/cristal/wP.svg';
import glassWN from '../../assets/pieces/cristal/wN.svg';
import glassWB from '../../assets/pieces/cristal/wB.svg';
import glassWR from '../../assets/pieces/cristal/wR.svg';
import glassWQ from '../../assets/pieces/cristal/wQ.svg';
import glassWK from '../../assets/pieces/cristal/wK.svg';
import glassBP from '../../assets/pieces/cristal/bP.svg';
import glassBN from '../../assets/pieces/cristal/bN.svg';
import glassBB from '../../assets/pieces/cristal/bB.svg';
import glassBR from '../../assets/pieces/cristal/bR.svg';
import glassBQ from '../../assets/pieces/cristal/bQ.svg';
import glassBK from '../../assets/pieces/cristal/bK.svg';

/**
 * Merida, the piece set of printed chess books and diagrams. It goes with the
 * Planilla look (paper + ink) better than react-chessboard's default
 * Cburnett, which reads as "screen". Files from Lichess's set (GPLv2+, see
 * src/assets/pieces/merida/README.md).
 */
const MERIDA: Record<string, string> = { wP, wN, wB, wR, wQ, wK, bP, bN, bB, bR, bQ, bK };

/** Translucent pieces that pick up the colour of their square (see src/assets/pieces/cristal/README.md). */
const CRISTAL: Record<string, string> = {
  wP: glassWP,
  wN: glassWN,
  wB: glassWB,
  wR: glassWR,
  wQ: glassWQ,
  wK: glassWK,
  bP: glassBP,
  bN: glassBN,
  bB: glassBB,
  bR: glassBR,
  bQ: glassBQ,
  bK: glassBK,
};

/** The files of each set, keyed by react-chessboard's piece codes. */
export const PIECE_FILES: Record<PieceSet, Record<string, string>> = { merida: MERIDA, cristal: CRISTAL };

interface PieceImageProps {
  code: string;
  svgStyle?: React.CSSProperties;
}

/* The piece itself reads the preference, so every board follows the selector
   without each `<Chessboard>` having to pass it down. */
const PieceImage = ({ code, svgStyle }: PieceImageProps) => {
  const [set] = usePieceSet();
  return createElement('img', {
    src: PIECE_FILES[set][code],
    alt: '',
    draggable: false,
    style: { width: '100%', height: '100%', display: 'block', ...svgStyle },
  });
};

const pieces: PieceRenderObject = Object.fromEntries(
  Object.keys(MERIDA).map(code => [
    code,
    (props?: { svgStyle?: React.CSSProperties }) => createElement(PieceImage, { code, svgStyle: props?.svgStyle }),
  ]),
);

/**
 * Shared square styling and pieces for every `<Chessboard>` in the app.
 *
 * These objects used to be copy-pasted into ten call sites, which meant a
 * board-colour change was a ten-file edit and the notation was silently left
 * on react-chessboard's defaults.
 *
 * The colours themselves live in `src/index.css` as `--board-*` (the "Tinta"
 * board of the Planilla design system), so the palette stays with the rest of
 * the design tokens.
 */
export const boardSquareStyles = {
  lightSquareStyle: { backgroundColor: 'rgb(var(--board-light))' },
  darkSquareStyle: { backgroundColor: 'rgb(var(--board-dark))' },
  /* Notation takes the opposite square's colour, so a-h and 1-8 stay legible
     without a halo and without competing with the pieces. */
  lightSquareNotationStyle: { color: 'rgb(var(--board-dark))', fontWeight: 600 },
  darkSquareNotationStyle: { color: 'rgb(var(--board-light))', fontWeight: 600 },
  pieces,
} as const;
