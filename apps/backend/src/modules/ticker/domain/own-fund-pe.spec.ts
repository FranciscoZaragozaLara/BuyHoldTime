import { OWN_FUND_PE_SERIES, ownMonthlyPeEntries } from './own-fund-pe';

describe('P/E propio de QQQ/TQQQ', () => {
  test('una entrada por mes con el último dato, más reciente primero; descarta vacíos', () => {
    const e = ownMonthlyPeEntries([
      { date: '2026-10-30', value: 28.5712 }, { date: '2011-01-31', value: 18.79 },
      { date: '2026-11-25', value: 25.13 }, { date: '2026-11-27', value: 26.32 }, { date: '2026-09-30', value: 0 },
    ]);
    expect(e.map((x) => [x.date, x.peRatio])).toEqual([['2026-11-27', 26.32], ['2026-10-30', 28.5712], ['2011-01-31', 18.79]]);
    expect(e[0]).toMatchObject({ period: 'M11', fiscalYear: '2026', eps: 0, source: 'edgar' });
  });
  test('QQQ y TQQQ usan la serie propia; los demás fondos no', () => {
    expect(OWN_FUND_PE_SERIES.QQQ).toBe('NDX_PE_EDGAR');
    expect(OWN_FUND_PE_SERIES.TQQQ).toBe('NDX_PE_EDGAR');
    expect(OWN_FUND_PE_SERIES.VOO).toBeUndefined();
  });
});
