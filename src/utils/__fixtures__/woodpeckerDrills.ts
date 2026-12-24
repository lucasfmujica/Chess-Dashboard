import type { BlunderDrill } from '../../types/blunders';
import type { EndgameDrill } from '../../types/endgames';

/** Posiciones distintas con muchas piezas: una por cada `n` (hasta 127). */
export const midFen = (n: number): string => {
  const file = n % 8;
  const rank = 3 + (Math.floor(n / 8) % 4);
  const turn = Math.floor(n / 32) % 2 ? 'b' : 'w';
  const castle = Math.floor(n / 64) ? '-' : 'KQkq';
  const rows: string[] = [];
  for (let r = 8; r >= 1; r -= 1) {
    if (r === 8) rows.push('rnbqkbnr');
    else if (r === 7) rows.push('pppppppp');
    else if (r === 2) rows.push('PPPPPPPP');
    else if (r === 1) rows.push('RNBQKBNR');
    else if (r === rank) rows.push(file === 0 ? 'P7' : file === 7 ? '7P' : `${file}P${7 - file}`);
    else rows.push('8');
  }
  return `${rows.join('/')} ${turn} ${castle} - 0 1`;
};

/** Finales de torre distintos (pocas piezas: fase «final»), hasta 95. */
export const endFen = (n: number): string => {
  const file = n % 8;
  const rank = 2 + (Math.floor(n / 8) % 6);
  const turn = Math.floor(n / 48) % 2 ? 'b' : 'w';
  const rows: string[] = [];
  for (let r = 8; r >= 1; r -= 1) {
    if (r === 1) rows.push('K6k');
    else if (r === rank) rows.push(file === 0 ? 'R7' : file === 7 ? '7R' : `${file}R${7 - file}`);
    else rows.push('8');
  }
  return `${rows.join('/')} ${turn} - - 0 1`;
};

const OTB = { opponent: 'x', color: 'W', result: 'L' } as const;

export const lichessGame = (speed: string): BlunderDrill['game'] => ({ ...OTB, source: 'lichess', speed });

export const makeBlunder = (n: number, over: Partial<BlunderDrill> = {}): BlunderDrill => ({
  id: `b${n}`,
  gameId: `g-b${n}`,
  ply: 30,
  fenBefore: midFen(n),
  playedSan: 'Kb1',
  bestMoveUci: 'e2e4',
  cpLoss: 300,
  evalBefore: 0,
  evalAfter: -300,
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { ...OTB },
  ...over,
});

export const makeEndgame = (n: number, over: Partial<EndgameDrill> = {}): EndgameDrill => ({
  id: `e${n}`,
  gameId: `g-e${n}`,
  ply: 60,
  fen: endFen(n),
  materialDelta: 1,
  endgameType: 'rook',
  reviewCount: 0,
  solvedCount: 0,
  archived: false,
  createdAt: 1,
  game: { ...OTB },
  ...over,
});

export const many = <T,>(count: number, make: (n: number) => T): T[] => Array.from({ length: count }, (_, n) => make(n));
