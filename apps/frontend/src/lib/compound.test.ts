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

describe('mejoras de la calculadora', async () => {
  const { realValue, milestones, historicalRange, fmtMoney, fmtCompactMoney } = await import('./compound');
  it('valor en dinero de hoy', () => {
    expect(realValue(1000, 3, 10)).toBeCloseTo(1000 / 1.03 ** 10, 8);
  });
  it('hitos: duplicar lo aportado y punto de inflexión', () => {
    const lump = growthByYear(10000, 30, 10, 0);
    expect(milestones(lump, 0)).toEqual({ doubleYear: 8, tippingYear: null }); // 1.1^8 = 2.14
    const m = milestones(growthByYear(0, 40, 10, 500), 500);
    expect(m.tippingYear).not.toBeNull();
    const pts = growthByYear(0, 40, 10, 500), y = m.tippingYear!;
    expect(pts[y - 1].value - pts[y - 2].value - 6000).toBeGreaterThan(6000);
    expect(pts[y - 2].value - (y > 2 ? pts[y - 3].value : 0) - 6000).toBeLessThanOrEqual(6000);
  });
  it('rango histórico por mes de inicio', () => {
    const months = ['2000-01', '2000-02', '2000-03', '2000-04'];
    const r = historicalRange(months, [0.1, -0.1, 0.1, 0], 100, 10, 0.25)!; // ventanas de 3 meses
    expect(r.windows).toBe(2);
    const w1 = ((100 * 1.1 + 10) * 0.9 + 10) * 1.1 + 10, w2 = ((100 * 0.9 + 10) * 1.1 + 10) * 1 + 10;
    expect(r.max).toBeCloseTo(Math.max(w1, w2), 8);
    expect(r.min).toBeCloseTo(Math.min(w1, w2), 8);
    expect(r).toMatchObject({ invested: 130, firstStart: '2000-01', lastStart: '2000-02' });
    expect(historicalRange(months, [0.1], 100, 0, 1)).toBeNull();
  });
  it('formato de montos', () => {
    expect(fmtMoney(25937.42)).toBe('$25,937');
    expect([fmtCompactMoney(950), fmtCompactMoney(45200), fmtCompactMoney(1234567), fmtCompactMoney(25e6)]).toEqual(['$950', '$45k', '$1.2M', '$25M']);
  });
});
