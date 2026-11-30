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
