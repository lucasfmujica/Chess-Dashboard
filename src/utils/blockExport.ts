import { ERROR_TYPE_LABELS, errorTypeOf as defaultErrorTypeOf } from './errorType';
import type { ErrorType } from './errorType';
import { todayDayKey } from './dailyBlock';
import type { DailyBlockItem } from './dailyBlock';
import { uciToSan } from './repeatedMistakes';
import type { BlunderDrill } from '../types/blunders';

/**
 * Exporta el bloque del día para cargarlo en un tablero físico (PGN con
 * `SetUp`/`FEN`, uno por ejercicio) o copiar solo las posiciones.
 *
 * Solo tipos de `dailyBlock`/`conversionQueue`: importar el valor de las
 * posiciones estáticas arrastraría las 154 posiciones a este chunk (ver
 * assert-conversion-privacy). Por defecto no se filtra ninguna solución.
 */

export interface BlockExportOptions {
  /** `AAAA-MM-DD`; por defecto, hoy. */
  dayKey?: string;
  withSolutions?: boolean;
  errorTypeOf?: (drill: BlunderDrill) => ErrorType;
}

const SIDE_LABEL: Record<DailyBlockItem['kind'], string> = {
  endgame: 'Finales',
  blunder: 'Táctica',
  conversion: 'Conversión',
};

const fenOf = (item: DailyBlockItem): string =>
  item.kind === 'blunder' ? item.drill.fenBefore : item.kind === 'endgame' ? item.drill.fen : item.item.fen;

/** Llaves y saltos de línea rompen un comentario PGN: se quitan. */
const sanitizeComment = (text: string): string => text.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();

const comment = (text: string): string => `{ ${sanitizeComment(text)} }`;

const turnOf = (fen: string): 'w' | 'b' => (fen.split(/\s+/)[1] === 'b' ? 'b' : 'w');

const turnText = (fen: string): string => (turnOf(fen) === 'b' ? 'Juegan negras.' : 'Juegan blancas.');

/** `12. Nf3` o `12... Nf3`, con el número de jugada que trae el FEN. */
const numbered = (fen: string, san: string): string => {
  const fullmove = Number.parseInt(fen.split(/\s+/)[5] ?? '', 10);
  const n = Number.isFinite(fullmove) && fullmove > 0 ? fullmove : 1;
  return turnOf(fen) === 'b' ? `${n}... ${san}` : `${n}. ${san}`;
};

const solutionMovetext = (item: DailyBlockItem, fen: string, errorTypeOf: (d: BlunderDrill) => ErrorType): string => {
  const parts: string[] = [comment(turnText(fen))];
  if (item.kind === 'endgame') {
    parts.push(comment('Ver continuación de la partida en Jaque+'));
    return `${parts.join(' ')} *`;
  }
  if (item.kind === 'blunder') {
    parts.push(comment(`Tipo de error: ${ERROR_TYPE_LABELS[errorTypeOf(item.drill)]}`));
    if (item.drill.bestMoveUci) {
      parts.push(numbered(fen, uciToSan(fen, item.drill.bestMoveUci)));
    }
    return `${parts.join(' ')} *`;
  }
  const { acceptedUci, plan } = item.item;
  if (plan) parts.push(comment(`Plan: ${plan}`));
  if (acceptedUci.length > 0) {
    const [best, ...alternatives] = acceptedUci;
    parts.push(numbered(fen, uciToSan(fen, best)));
    for (const alt of alternatives) parts.push(`( ${numbered(fen, uciToSan(fen, alt))} )`);
  }
  return `${parts.join(' ')} *`;
};

/** `AAAA-MM-DD` → `DD/MM/AAAA`; lo que no tiene ese formato se deja tal cual. */
const displayDate = (dayKey: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : dayKey;
};

export const blockToPgn = (items: DailyBlockItem[], options: BlockExportOptions = {}): string => {
  const dayKey = options.dayKey ?? todayDayKey();
  const errorTypeOf = options.errorTypeOf ?? defaultErrorTypeOf;
  const pgnDate = dayKey.replace(/-/g, '.');
  return items
    .map((item, i) => {
      const fen = fenOf(item);
      const headers = [
        `[Event "Bloque de hoy ${displayDate(dayKey)}"]`,
        '[Site "Jaque+"]',
        `[Date "${pgnDate}"]`,
        `[Round "${i + 1}"]`,
        `[White "Bloque ${i + 1}/${items.length}"]`,
        `[Black "${SIDE_LABEL[item.kind]}"]`,
        '[Result "*"]',
        '[SetUp "1"]',
        `[FEN "${fen}"]`,
      ].join('\n');
      const movetext = options.withSolutions
        ? solutionMovetext(item, fen, errorTypeOf)
        : `${comment(turnText(fen))} *`;
      return `${headers}\n\n${movetext}`;
    })
    .join('\n\n');
};

/** `1. <FEN>` por línea, en el orden del bloque y sin soluciones. */
export const blockToFenList = (items: DailyBlockItem[]): string =>
  items.map((item, i) => `${i + 1}. ${fenOf(item)}`).join('\n');

export const exportBlockFilename = (dayKey: string, withSolutions = false): string =>
  `bloque-${dayKey}${withSolutions ? '-soluciones' : ''}.pgn`;

/**
 * Export del set de Woodpecker: mismo formato que el bloque (un PGN por
 * posición, con `SetUp`/`FEN`), pero con el nombre del set en vez de la fecha
 * del bloque. Función hermana de `blockToPgn`: la salida del bloque no cambia.
 */
export interface SetExportOptions {
  /** Nombre visible del set; va en `Event` y en `White`. */
  name: string;
  /** `AAAA-MM-DD` de la exportación; por defecto, hoy. */
  dayKey?: string;
  withSolutions?: boolean;
  errorTypeOf?: (drill: BlunderDrill) => ErrorType;
}

export const setToPgn = (items: DailyBlockItem[], options: SetExportOptions): string => {
  const dayKey = options.dayKey ?? todayDayKey();
  const errorTypeOf = options.errorTypeOf ?? defaultErrorTypeOf;
  // Las comillas romperían el valor de un encabezado PGN.
  const name = sanitizeComment(options.name).replace(/"/g, "'") || 'Set';
  const pgnDate = dayKey.replace(/-/g, '.');
  return items
    .map((item, i) => {
      const fen = fenOf(item);
      const headers = [
        `[Event "Woodpecker ${name}"]`,
        '[Site "Jaque+"]',
        `[Date "${pgnDate}"]`,
        `[Round "${i + 1}"]`,
        `[White "${name} ${i + 1}/${items.length}"]`,
        `[Black "${SIDE_LABEL[item.kind]}"]`,
        '[Result "*"]',
        '[SetUp "1"]',
        `[FEN "${fen}"]`,
      ].join('\n');
      const movetext = options.withSolutions
        ? solutionMovetext(item, fen, errorTypeOf)
        : `${comment(turnText(fen))} *`;
      return `${headers}\n\n${movetext}`;
    })
    .join('\n\n');
};

/** `woodpecker-<slug>.pgn` o `woodpecker-<slug>-soluciones.pgn`. */
export const exportSetFilename = (slug: string, withSolutions = false): string =>
  `woodpecker-${slug}${withSolutions ? '-soluciones' : ''}.pgn`;
