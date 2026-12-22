import { isBulletGame, sourceSpeedRank } from './queueSelection';

/**
 * Ritmo de una partida, para separar OTB / rápidas-clásicas / blitz sin mezclar
 * bullet. Chico y puro: lo reusan los resúmenes por tipo de error y otras vistas.
 */
export type GameRhythm = 'otb' | 'slow' | 'blitz' | 'bullet' | 'unknown';

export const GAME_RHYTHM_LABELS: Record<GameRhythm, string> = {
  otb: 'OTB',
  slow: 'Rápidas / clásicas',
  blitz: 'Blitz',
  bullet: 'Bullet',
  unknown: 'Otro',
};

/** OTB = `source` ausente o `'otb'`. Se apoya en `sourceSpeedRank` para no duplicar la política. */
export const gameRhythm = (source?: string, speed?: string): GameRhythm => {
  if (isBulletGame(source, speed)) return 'bullet';
  switch (sourceSpeedRank(source, speed)) {
    case 0:
      return 'otb';
    case 1:
      return 'slow';
    case 2:
      return 'blitz';
    case 4:
      return 'bullet';
    default:
      return 'unknown';
  }
};
