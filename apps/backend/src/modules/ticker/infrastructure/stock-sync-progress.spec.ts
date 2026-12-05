import { applyEdgarLine, applyGuruStatus, emptyPhase, INTERRUPTED, LOG_LINES, NOTHING_PENDING } from './stock-sync-progress';

describe('applyEdgarLine', () => {
  test('total, acción actual y fondos omitidos cuentan como avance', () => {
    const p = emptyPhase(), sk = { n: 0 };
    applyEdgarLine(p, 'Found 5 tickers in database.', sk);
    expect([p.done, p.total]).toEqual([0, 5]);
    applyEdgarLine(p, '\n>>> Skipping Fund/ETF/ADR SPY (Uses Sector/Index Benchmark)...', sk);
    expect(p.done).toBe(1);
    applyEdgarLine(p, '[1/5] EXTRACTING & UPDATING STOCK: AAPL (Apple Inc.)', sk);
    expect([p.done, p.current]).toEqual([1, 'AAPL']); // AAPL aún en curso
    applyEdgarLine(p, '[2/5] EXTRACTING & UPDATING STOCK: NVDA (NVIDIA)', sk);
    expect([p.done, p.current]).toEqual([2, 'NVDA']);
    applyEdgarLine(p, 'ALL STOCKS EXTRACTION & SYNC COMPLETED SUCCESSFULLY!', sk);
    expect([p.done, p.current]).toEqual([5, null]);
  });
  test('guarda solo las últimas líneas relevantes', () => {
    const p = emptyPhase(), sk = { n: 0 };
    for (let k = 1; k <= 30; k++) applyEdgarLine(p, `[${k}/30] EXTRACTING & UPDATING STOCK: T${k} (x)`, sk);
    expect(p.log).toHaveLength(LOG_LINES);
    expect(p.log[p.log.length - 1]).toBe('T30 (30/30)');
    expect(applyEdgarLine(p, 'Summary Table of Extracted Quarters', sk)).toBe(false);
  });
});

describe('applyGuruStatus', () => {
  const started = '2026-11-18T10:00:00.000Z';
  test('en curso: toma el avance si GuruFocus lo reporta', () => {
    const p = { ...emptyPhase(), state: 'running' as const, startedAt: started };
    const fin = applyGuruStatus(p, { running: true, lastStartedAt: started, lastFinishedAt: null, lastSummary: null, progress: { phase: 'scrape', done: 3, total: 70, current: 'NVDA' } }, 'x');
    expect(fin).toBe(false);
    expect([p.done, p.total, p.current, p.message]).toEqual([3, 70, 'NVDA', 'Scrapeando']);
  });
  test('terminado después del inicio: done con resumen', () => {
    const p = { ...emptyPhase(), state: 'running' as const, startedAt: started };
    expect(applyGuruStatus(p, { running: false, lastStartedAt: started, lastFinishedAt: '2026-11-18T10:40:00.000Z', lastSummary: { planned: 70, ok: 68 } }, 'now')).toBe(true);
    expect([p.state, p.done, p.total, p.finishedAt]).toEqual(['done', 70, 70, 'now']);
    expect(p.summary).toEqual({ planned: 70, ok: 68 });
  });
  test('terminado sin resumen: error (job abortado)', () => {
    const p = { ...emptyPhase(), state: 'running' as const, startedAt: started };
    applyGuruStatus(p, { running: false, lastStartedAt: started, lastFinishedAt: '2026-11-18T10:01:00.000Z', lastSummary: null }, 'now');
    expect(p.state).toBe('error');
  });
  test('sin nada planeado: done con mensaje de "nada pendiente" (no parece un fallo)', () => {
    const p = { ...emptyPhase(), state: 'running' as const, startedAt: started };
    applyGuruStatus(p, { running: false, lastStartedAt: started, lastFinishedAt: '2026-11-18T10:00:00.200Z', lastSummary: { planned: 0, ok: 0 } }, 'now');
    expect([p.state, p.message]).toEqual(['done', NOTHING_PENDING]);
  });
  test('scraper reiniciado a medio scrape (sin memoria de la corrida): interrumpida, no espera 6 h', () => {
    const p = { ...emptyPhase(), state: 'running' as const, startedAt: started, current: 'NBIS' };
    expect(applyGuruStatus(p, { running: false, lastStartedAt: null, lastFinishedAt: null, lastSummary: null, progress: null }, 'now')).toBe(true);
    expect([p.state, p.message, p.current, p.finishedAt]).toEqual(['error', INTERRUPTED, null, 'now']);
  });
  test('una corrida anterior a la nuestra no cuenta como terminada: interrumpida', () => {
    const p = { ...emptyPhase(), state: 'running' as const, startedAt: started };
    expect(applyGuruStatus(p, { running: false, lastStartedAt: '2026-11-18T06:00:00Z', lastFinishedAt: '2026-11-18T07:00:00.000Z', lastSummary: { planned: 70 } }, 'now')).toBe(true);
    expect([p.state, p.message]).toEqual(['error', INTERRUPTED]);
    expect(p.summary).toBeNull();
  });
  test('reloj distinto o «ya no corre» antes de registrar el fin: sigue esperando', () => {
    const p = { ...emptyPhase(), state: 'running' as const, startedAt: started };
    expect(applyGuruStatus(p, { running: false, lastStartedAt: '2026-11-18T09:59:00.000Z', lastFinishedAt: null, lastSummary: null }, 'x')).toBe(false);
    expect(p.state).toBe('running');
  });
});
