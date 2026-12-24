import { describe, it, expect } from 'vitest';
import { moveQualityLabel, qualitativeEval } from './evalFormat';

describe('qualitativeEval sin lado (desde Blancas / Negras)', () => {
  it('cerca de 0 es equilibrada, con el límite exacto en 50', () => {
    expect(qualitativeEval(0)).toBe('Equilibrada');
    expect(qualitativeEval(49)).toBe('Equilibrada');
    expect(qualitativeEval(-49)).toBe('Equilibrada');
    expect(qualitativeEval(50)).toBe('Ligera ventaja blancas');
    expect(qualitativeEval(-50)).toBe('Ligera ventaja negras');
  });

  it('límites exactos de ventaja clara y decisiva', () => {
    expect(qualitativeEval(149)).toBe('Ligera ventaja blancas');
    expect(qualitativeEval(150)).toBe('Ventaja clara blancas');
    expect(qualitativeEval(299)).toBe('Ventaja clara blancas');
    expect(qualitativeEval(300)).toBe('Ventaja decisiva blancas');
    expect(qualitativeEval(-299)).toBe('Ventaja clara negras');
    expect(qualitativeEval(-300)).toBe('Ventaja decisiva negras');
  });

  it('mate desde 9000 en cualquier signo', () => {
    expect(qualitativeEval(8999)).toBe('Ventaja decisiva blancas');
    expect(qualitativeEval(9000)).toBe('Mate blancas');
    expect(qualitativeEval(-9000)).toBe('Mate negras');
    expect(qualitativeEval(10000)).toBe('Mate blancas');
  });
});

describe('qualitativeEval con lado', () => {
  it('con Blancas el signo positivo es a favor', () => {
    expect(qualitativeEval(60, 'W')).toBe('Ligera ventaja');
    expect(qualitativeEval(-60, 'W')).toBe('Ligera desventaja');
    expect(qualitativeEval(200, 'W')).toBe('Ventaja clara');
    expect(qualitativeEval(-200, 'W')).toBe('Desventaja clara');
    expect(qualitativeEval(400, 'W')).toBe('Ventaja decisiva');
    expect(qualitativeEval(-400, 'W')).toBe('Desventaja decisiva');
  });

  it('con Negras se invierte la perspectiva', () => {
    expect(qualitativeEval(60, 'B')).toBe('Ligera desventaja');
    expect(qualitativeEval(-60, 'B')).toBe('Ligera ventaja');
    expect(qualitativeEval(200, 'B')).toBe('Desventaja clara');
    expect(qualitativeEval(-200, 'B')).toBe('Ventaja clara');
    expect(qualitativeEval(400, 'B')).toBe('Desventaja decisiva');
    expect(qualitativeEval(-400, 'B')).toBe('Ventaja decisiva');
  });

  it('mate a favor / en contra según el lado', () => {
    expect(qualitativeEval(9500, 'W')).toBe('Mate a favor');
    expect(qualitativeEval(-9500, 'W')).toBe('Mate en contra');
    expect(qualitativeEval(9500, 'B')).toBe('Mate en contra');
    expect(qualitativeEval(-9500, 'B')).toBe('Mate a favor');
  });

  it('equilibrada no depende del lado', () => {
    expect(qualitativeEval(10, 'W')).toBe('Equilibrada');
    expect(qualitativeEval(-10, 'B')).toBe('Equilibrada');
  });

  it('nunca incluye cifras', () => {
    for (const cp of [0, 55, 160, 320, 9100, -55, -160, -320, -9100]) {
      expect(qualitativeEval(cp, 'W')).not.toMatch(/\d/);
      expect(qualitativeEval(cp)).not.toMatch(/\d/);
    }
  });
});

describe('moveQualityLabel', () => {
  it('traduce la calidad de la jugada', () => {
    expect(moveQualityLabel('blunder')).toBe('Error grave');
    expect(moveQualityLabel('mistake')).toBe('Error');
    expect(moveQualityLabel('inaccuracy')).toBe('Imprecisión');
  });

  it('no etiqueta jugadas sin error', () => {
    expect(moveQualityLabel('best')).toBeUndefined();
    expect(moveQualityLabel('good')).toBeUndefined();
  });
});
