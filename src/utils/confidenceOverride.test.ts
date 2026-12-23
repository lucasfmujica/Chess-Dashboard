import { describe, expect, it } from 'vitest';
import { resolveConfidence, validConfidence } from './srs';
import { applyAttempt } from './conversionProgress';

describe('confianza SRS elegida a mano', () => {
  it('solo acepta enteros de 1 a 5', () => {
    for (const ok of [1, 2, 3, 4, 5]) expect(validConfidence(ok)).toBe(true);
    for (const bad of [0, 6, 2.5, NaN, -1, '3', null, undefined]) expect(validConfidence(bad)).toBe(false);
  });

  it('usa la elegida y, si no hay o es inválida, el ajuste automático', () => {
    expect(resolveConfidence(3, true, 1)).toBe(1);
    expect(resolveConfidence(3, false, 5)).toBe(5);
    expect(resolveConfidence(3, true)).toBe(4);
    expect(resolveConfidence(3, false, 9)).toBe(2);
  });

  it('applyAttempt respeta la elegida y sin ella se comporta como siempre', () => {
    expect(applyAttempt(undefined, true, 10, 2).confidence).toBe(2);
    expect(applyAttempt({ confidence: 3, reviewCount: 1, solvedCount: 0 }, true, 10).confidence).toBe(4);
    const next = applyAttempt({ confidence: 3, reviewCount: 1, solvedCount: 0 }, false, 10, 5);
    expect(next).toMatchObject({ confidence: 5, reviewCount: 2, solvedCount: 0, lastReviewed: 10 });
  });
});
