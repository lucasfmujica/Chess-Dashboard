import { describe, it, expect } from 'vitest';
import { gameRhythm, GAME_RHYTHM_LABELS } from './gameRhythm';

describe('gameRhythm', () => {
  it('source ausente u "otb" es OTB, con o sin speed', () => {
    expect(gameRhythm()).toBe('otb');
    expect(gameRhythm(undefined, 'classical')).toBe('otb');
    expect(gameRhythm('otb')).toBe('otb');
    expect(gameRhythm('otb', 'blitz')).toBe('otb');
  });

  it('clásicas y rápidas online son "slow", de lichess o chesscom', () => {
    expect(gameRhythm('lichess', 'classical')).toBe('slow');
    expect(gameRhythm('lichess', 'rapid')).toBe('slow');
    expect(gameRhythm('chesscom', 'classical')).toBe('slow');
    expect(gameRhythm('chesscom', 'rapid')).toBe('slow');
  });

  it('blitz y bullet online', () => {
    expect(gameRhythm('lichess', 'blitz')).toBe('blitz');
    expect(gameRhythm('lichess', 'bullet')).toBe('bullet');
  });

  it('speed ausente o desconocido online es "unknown"', () => {
    expect(gameRhythm('lichess')).toBe('unknown');
    expect(gameRhythm('lichess', 'correspondence')).toBe('unknown');
    expect(gameRhythm('lichess', 'ultraBullet')).toBe('unknown');
  });

  it('tiene una etiqueta por ritmo', () => {
    expect(GAME_RHYTHM_LABELS).toEqual({
      otb: 'OTB',
      slow: 'Rápidas / clásicas',
      blitz: 'Blitz',
      bullet: 'Bullet',
      unknown: 'Otro',
    });
  });
});
