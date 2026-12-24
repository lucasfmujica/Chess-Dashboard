/** White-relative win percentage from a centipawn eval (logistic curve, matches Lichess's formula). */
export const winPct = (cp: number): number => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

/** Format a centipawn eval as a short signed string, e.g. "+1.2" or "-#" for mate. */
export const formatEval = (cp: number): string => {
  if (Math.abs(cp) >= 9000) return cp > 0 ? '#' : '-#';
  const v = cp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(1);
};

/** Cortes en centipeones de la escala cualitativa (valor absoluto, desde la perspectiva de quien mira). */
export const QUALITATIVE_CUTS = { mate: 9000, decisive: 300, clear: 150, slight: 50 } as const;

/**
 * Evaluación en palabras, sin cifras: la gráfica no muestra números de Stockfish por defecto.
 * `cpWhite` va normalizada a Blancas. Con `side` se lee desde ese lado («Ventaja» / «Desventaja»);
 * sin `side` se nombra el color que está mejor.
 */
export const qualitativeEval = (cpWhite: number, side?: 'W' | 'B'): string => {
  const abs = Math.abs(cpWhite);
  if (abs < QUALITATIVE_CUTS.slight) return 'Equilibrada';

  const whiteBetter = cpWhite > 0;
  const mine = side ? whiteBetter === (side === 'W') : whiteBetter;
  const who = whiteBetter ? 'blancas' : 'negras';

  if (abs >= QUALITATIVE_CUTS.mate) {
    if (!side) return 'Mate ' + who;
    return mine ? 'Mate a favor' : 'Mate en contra';
  }
  const [adv, dis] =
    abs >= QUALITATIVE_CUTS.decisive
      ? ['Ventaja decisiva', 'Desventaja decisiva']
      : abs >= QUALITATIVE_CUTS.clear
        ? ['Ventaja clara', 'Desventaja clara']
        : ['Ligera ventaja', 'Ligera desventaja'];
  if (!side) return adv + ' ' + who;
  return mine ? adv : dis;
};

const MOVE_QUALITY_LABELS: Record<string, string> = {
  blunder: 'Error grave',
  mistake: 'Error',
  inaccuracy: 'Imprecisión',
};

/** Etiqueta de una jugada marcada por el análisis; `undefined` si no es un error. */
export const moveQualityLabel = (quality: string): string | undefined => MOVE_QUALITY_LABELS[quality];
