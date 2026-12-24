/**
 * Dónde está el tablero, en jugadas de ajedrez y no en medias jugadas: «23.»
 * después de la blanca, «23…» después de la negra, sobre el total de jugadas.
 */
export const moveCounter = (ply: number, totalPlies?: number): string => {
  const at = ply === 0 ? '0' : `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '…'}`;
  return totalPlies === undefined ? at : `${at} / ${Math.ceil(totalPlies / 2)}`;
};
