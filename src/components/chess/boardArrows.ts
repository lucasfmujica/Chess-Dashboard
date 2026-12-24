export interface BoardArrow {
  startSquare: string;
  endSquare: string;
  color: string;
}

/**
 * Una sola flecha por par de casillas; gana la primera.
 *
 * react-chessboard usa las casillas como `key` de cada flecha. Con dos iguales
 * (la del motor y la jugada real cuando coinciden) React pierde la cuenta y deja
 * una dibujada para siempre, así que se iban juntando flechas de otras jugadas.
 */
export const uniqueArrows = (arrows: BoardArrow[]): BoardArrow[] => {
  const seen = new Set<string>();
  return arrows.filter(a => {
    const key = `${a.startSquare}-${a.endSquare}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
