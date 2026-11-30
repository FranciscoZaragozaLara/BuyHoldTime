import { cagrOf, meanOf, monthlyReturns } from './compound-reference';

describe('referencias de la calculadora', () => {
  test('rendimientos mensuales con el último cierre de cada mes', () => {
    const r = monthlyReturns([{ d: '2020-01-15', v: 90 }, { d: '2020-01-31', v: 100 }, { d: '2020-02-28', v: 110 }, { d: '2020-03-31', v: 99 }]);
    expect(r.months).toEqual(['2020-02', '2020-03']);
    expect(r.returns[0]).toBeCloseTo(0.1, 10);
    expect(r.returns[1]).toBeCloseTo(-0.1, 10);
  });
  test('CAGR y promedio', () => {
    const c = cagrOf([{ d: '2000-01-01', v: 100 }, { d: '2010-01-01', v: 200 }]);
    expect(c.cagr!).toBeCloseTo((2 ** (1 / ((Date.parse('2010-01-01') - Date.parse('2000-01-01')) / (365.25 * 864e5))) - 1) * 100, 6);
    expect(cagrOf([]).cagr).toBeNull();
    expect(meanOf([{ d: 'a', v: 2 }, { d: 'b', v: 4 }])).toBe(3);
  });
});

describe('rendimientos por periodo y por BHT al comprar', () => {
  const { windowCagr, bhtBandForward } = require('./compound-reference');
  test('CAGR de los últimos N años y sin historia suficiente', () => {
    const s = [{ d: '2010-01-01', v: 100 }, { d: '2020-01-01', v: 150 }, { d: '2025-01-01', v: 300 }];
    expect(windowCagr(s, 5).from).toBe('2020-01-01');
    expect(windowCagr(s, 5).cagr).toBeCloseTo((2 ** (1 / ((Date.parse('2025-01-01') - Date.parse('2020-01-01')) / (365.25 * 864e5))) - 1) * 100, 6);
    expect(windowCagr(s, 30).cagr).toBeNull();
    expect(windowCagr(s, null).from).toBe('2010-01-01');
  });
  test('CAGR a 5 años promediado por banda del BHT del día de compra', () => {
    const dates = ['2000-01-03', '2001-01-02', '2005-01-03', '2006-01-03', '2007-01-02'];
    const bht = [30, 80, 60, 60, 60];
    const px = [100, 200, 161.05, 400, 500];
    const r = bhtBandForward(dates, bht, px, 5);
    expect(r.cheap.n).toBe(1);
    expect(r.cheap.cagr).toBeCloseTo(((161.05 / 100) ** 0.2 - 1) * 100, 6); // 2000-01-03 → último cierre ≤ 2005-01-03
    expect(r.expensive.cagr).toBeCloseTo(((161.05 / 200) ** 0.2 - 1) * 100, 6); // 2001-01-02 → 2006-01-02: último cierre previo, el del 2005-01-03
    expect(r.mid.n).toBe(0); // 2005 en adelante: la ventana de 5 años no terminó
  });
});
