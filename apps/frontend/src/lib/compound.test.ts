import { describe, expect, it } from 'vitest';
import { futureValue, growthByYear } from './compound';

describe('interés compuesto', () => {
  it('monto inicial: P·(1+r)^n', () => {
    expect(futureValue(10000, 10, 10, 0).value).toBeCloseTo(10000 * 1.1 ** 10, 6);
    expect(futureValue(10000, 10, 10, 0).invested).toBe(10000);
  });
  it('aportes mensuales a la tasa mensual equivalente', () => {
    const rm = 1.1 ** (1 / 12) - 1;
    expect(futureValue(0, 1, 10, 100).value).toBeCloseTo(100 * ((1 + rm) ** 12 - 1) / rm, 6);
    expect(futureValue(0, 2, 0, 100).value).toBe(2400);
  });
  it('con tasa negativa los aportes también pierden (antes la tarjeta los sumaba sin tasa)', () => {
    const v = futureValue(1000, 5, -10, 100);
    expect(v.value).toBeLessThan(v.invested);
    expect(v.value).toBeCloseTo(1000 * 0.9 ** 5 + 100 * ((0.9 ** (1 / 12)) ** 60 - 1) / (0.9 ** (1 / 12) - 1), 6);
  });
  it('desglose por año completo', () => {
    const rows = growthByYear(10000, 3.7, 10, 0);
    expect(rows.map((r) => r.year)).toEqual([1, 2, 3]);
    expect(rows[2]).toMatchObject({ invested: 10000, multiple: expect.closeTo(1.331, 6) });
    expect(growthByYear(10000, 0, 10, 0)).toEqual([]);
  });
});
