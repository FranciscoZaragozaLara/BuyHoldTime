import { FastSyncTickersUseCase, REFRESH_MIN_INTERVAL_MS, metricsFromQuote } from './fast-sync-tickers.use-case';

jest.mock('../../../market-data/frontend-revalidate', () => ({ notifyFrontendRevalidate: jest.fn(async () => undefined) }));

describe('FastSyncTickersUseCase.refreshAll', () => {
  const make = () => {
    const uc = new FastSyncTickersUseCase({} as any);
    const executeAll = jest.spyOn(uc, 'executeAll').mockResolvedValue({ updatedCount: 1, errors: [] });
    return { uc, executeAll };
  };

  it('una sola corrida a la vez: la segunda llamada recibe la que está en curso', async () => {
    const { uc, executeAll } = make();
    const a = uc.refreshAll(1_000_000), b = uc.refreshAll(1_000_001);
    expect(a).toBe(b);
    await a;
    expect(executeAll).toHaveBeenCalledTimes(1);
  });

  it('como máximo una corrida cada REFRESH_MIN_INTERVAL_MS (un ticker que siempre falla no dispara una por visita)', async () => {
    const { uc, executeAll } = make();
    await uc.refreshAll(1_000_000);
    await uc.refreshAll(1_000_000 + REFRESH_MIN_INTERVAL_MS - 1);
    expect(uc.refreshAllInBackground(1_000_000 + 1000)).toBe(false);
    expect(executeAll).toHaveBeenCalledTimes(1);
    await uc.refreshAll(1_000_000 + REFRESH_MIN_INTERVAL_MS + 1);
    expect(executeAll).toHaveBeenCalledTimes(2);
  });
});

describe('FastSyncTickersUseCase.executeAll en lote', () => {
  const tickers = Array.from({ length: 60 }, (_, i) => ({ id: `id${i}`, symbol: i === 0 ? 'BRK.B' : `T${i}`, cap: '1B', pe: 10, forwardPe: 9, avgVolume: 1, fiftyTwoWeekHigh: 2, fiftyTwoWeekLow: 1 }));

  it('una consulta a Yahoo por cada 50 símbolos (BRK.B → BRK-B) y guarda cada cotización', async () => {
    const repo: any = { findAllSummary: jest.fn(async () => tickers), updateValuationMetrics: jest.fn(async () => undefined) };
    const uc = new FastSyncTickersUseCase(repo);
    const quote = jest.fn(async (syms: string[]) => syms.map((s) => ({ symbol: s, regularMarketPrice: 100, regularMarketChangePercent: 1.5 })));
    (uc as any).yahooFinance = { quote };
    const r = await uc.executeAll();
    expect(quote).toHaveBeenCalledTimes(2);
    expect((quote.mock.calls[0] as any[])[0][0]).toBe('BRK-B');
    expect(r.updatedCount).toBe(60);
    expect(repo.updateValuationMetrics).toHaveBeenCalledWith('id0', expect.objectContaining({ price: 100, changePercent: 1.5, pe: 10 }));
  });

  it('si la consulta en lote falla, ese lote se hace uno por uno', async () => {
    const repo: any = { findAllSummary: jest.fn(async () => tickers.slice(0, 3)), updateValuationMetrics: jest.fn() };
    const uc = new FastSyncTickersUseCase(repo);
    (uc as any).yahooFinance = { quote: jest.fn(async () => { throw new Error('429'); }) };
    const single = jest.spyOn(uc, 'executeSingle').mockResolvedValue({} as any);
    const r = await uc.executeAll();
    expect(single).toHaveBeenCalledTimes(3);
    expect(r.updatedCount).toBe(3);
  });
});

describe('metricsFromQuote', () => {
  it('formatea la capitalización y conserva lo guardado si Yahoo no trae el dato', () => {
    const m = metricsFromQuote({ regularMarketPrice: 346.05, marketCap: 5.1e12 }, { cap: 'x', pe: 30, forwardPe: 28, avgVolume: 1, fiftyTwoWeekHigh: 2, fiftyTwoWeekLow: 1 } as any);
    expect(m).toMatchObject({ price: 346.05, changePercent: 0, cap: '5.1T', pe: 30, forwardPe: 28 });
  });
});
