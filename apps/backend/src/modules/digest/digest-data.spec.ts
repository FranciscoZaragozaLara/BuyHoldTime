import { bhtExtremes, monthBefore, monthlyBht, parseCap, perfFromSeries, topByCap, topGainers, valueOnOrBefore, type DigestStock } from './digest-data';

describe('parseCap', () => {
  it('entiende T/B/M/K y rechaza lo demás', () => {
    expect(parseCap('5.1T')).toBe(5.1e12);
    expect(parseCap('220B')).toBe(220e9);
    expect(parseCap(' 850m ')).toBe(850e6);
    expect(parseCap('12K')).toBe(12e3);
    expect(parseCap('n/a')).toBeNull();
    expect(parseCap(null)).toBeNull();
  });
});

describe('perfFromSeries', () => {
  const s = [
    { date: '2025-12-30', close: 90 }, { date: '2025-12-31', close: 100 }, // último cierre del año anterior
    { date: '2026-10-31', close: 110 }, { date: '2026-11-02', close: 111 }, // hace un mes ≈ 2-nov
    { date: '2026-12-01', close: 120 }, { date: '2026-12-02', close: 123 },
  ];
  it('día, 1 mes (último cierre ≤ misma fecha del mes anterior) y año (vs 31-dic)', () => {
    const p = perfFromSeries(s)!;
    expect(p.date).toBe('2026-12-02');
    expect(p.close).toBe(123);
    expect(p.day).toBeCloseTo(2.5, 6);
    expect(p.m1).toBeCloseTo((123 / 111 - 1) * 100, 6);
    expect(p.ytd).toBeCloseTo(23, 6);
  });
  it('sin historia suficiente deja nulos; serie vacía → null', () => {
    const p = perfFromSeries([{ date: '2026-12-02', close: 10 }])!;
    expect([p.day, p.m1, p.ytd]).toEqual([null, null, null]);
    expect(perfFromSeries([])).toBeNull();
  });
  it('fin de mes: 31-mar menos un mes es el 28/29-feb', () => {
    expect(monthBefore('2026-03-31')).toBe('2026-02-28');
    expect(monthBefore('2026-01-15')).toBe('2025-12-15');
  });
});

describe('BHT mensual', () => {
  it('cierre, mínimo y máximo por mes, últimos 12 meses', () => {
    const rows = [];
    for (let m = 1; m <= 14; m++) {
      const y = m <= 12 ? 2025 : 2026, mm = String(m <= 12 ? m : m - 12).padStart(2, '0');
      rows.push({ date: `${y}-${mm}-05`, value: 50 + m }, { date: `${y}-${mm}-15`, value: 40 + m }, { date: `${y}-${mm}-25`, value: 45 + m });
    }
    const out = monthlyBht(rows, 12);
    expect(out).toHaveLength(12);
    expect(out[0].month).toBe('2025-03');
    expect(out[11]).toEqual({ month: '2026-02', close: 59, min: 54, max: 64, minDate: '2026-02-15', maxDate: '2026-02-05' });
  });
  it('extremos del BHT desde una fecha (primero en empate)', () => {
    const rows = [{ date: '2026-01-02', value: 60 }, { date: '2026-02-02', value: 45 }, { date: '2026-03-02', value: 45 }, { date: '2026-04-02', value: 75 }];
    expect(bhtExtremes(rows)).toEqual({ low: { date: '2026-02-02', value: 45 }, high: { date: '2026-04-02', value: 75 } });
    expect(bhtExtremes(rows, '2026-03-01')?.low.date).toBe('2026-03-02');
    expect(bhtExtremes([], '')).toBeNull();
  });
  it('valor en la última fecha ≤ d', () => {
    const rows = [{ date: '2026-11-01', value: 50 }, { date: '2026-11-03', value: 52 }];
    expect(valueOnOrBefore(rows, '2026-11-02')).toBe(50);
    expect(valueOnOrBefore(rows, '2026-10-01')).toBeNull();
  });
});

describe('rankings', () => {
  const mk = (symbol: string, cap: number | null, day: number | null, date = '2026-12-02'): DigestStock =>
    ({ symbol, name: symbol, cap, date, close: 10, day, m1: null, ytd: null });
  const stocks = [mk('AAPL', 5.1e12, 0.1), mk('NVDA', 3.7e12, -3), mk('MSFT', 3.5e12, 0.2), mk('TINY', 1e8, 25), mk('OLD', 3e12, 9, '2026-11-28'), mk('X', null, 1)];
  it('top por capitalización ignora sin capitalización', () => {
    expect(topByCap(stocks, 3).map((s) => s.symbol)).toEqual(['AAPL', 'NVDA', 'MSFT']);
  });
  it('mayores alzas: solo de la sesión y con capitalización mínima', () => {
    expect(topGainers(stocks, '2026-12-02', 5).map((s) => s.symbol)).toEqual(['MSFT', 'AAPL', 'NVDA']);
  });
});
