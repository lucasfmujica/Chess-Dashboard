import { describe, expect, test } from 'vitest';
import { moveCounter } from './moveCounter';

describe('moveCounter', () => {
  test('cuenta jugadas, no medias jugadas', () => {
    expect(moveCounter(0, 113)).toBe('0 / 57');
    expect(moveCounter(1, 113)).toBe('1. / 57');
    expect(moveCounter(2, 113)).toBe('1… / 57');
    expect(moveCounter(46, 113)).toBe('23… / 57');
    expect(moveCounter(113, 113)).toBe('57. / 57');
  });

  test('sin total, solo la jugada', () => {
    expect(moveCounter(10)).toBe('5…');
  });
});
