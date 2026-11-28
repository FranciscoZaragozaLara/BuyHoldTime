import { backupProblems, decideAlert, freshnessProblems, runProblems } from './ops-checks';

const src = (id: string, status: any, extra: any = {}) => ({ id, status, lastDate: '2026-11-01', ageDays: 27, staleDays: 8, ...extra }) as any;
const H = 3600e3;
const NOW = Date.parse('2026-11-28T12:00:00Z');

describe('alertas de operación', () => {
  test('frescura: solo vencidas o sin datos, con ignoradas', () => {
    const p = freshnessProblems([src('cnn', 'stale'), src('fred', 'late'), src('gdp', 'fresh'), src('guru', 'missing'), src('x', 'missing', { error: 'boom' })], new Set(['guru']));
    expect(p.map((x) => x.key)).toEqual(['data:cnn', 'data:x']);
    expect(p[0].text).toContain('último dato 2026-11-01');
    expect(p[1].text).toContain('no se pudo leer (boom)');
  });

  test('corridas: solo la última en error', () => {
    const p = runProblems([
      { source: 'exp_ndxpe', process: 'exp-daily', status: 'error', finishedAt: '2026-11-28T03:50:00Z', message: 'yahoo caído' },
      { source: 'fred_daily', process: 'market-sync', status: 'ok', finishedAt: '2026-11-28T03:10:00Z', message: null },
    ]);
    expect(p).toEqual([{ key: 'run:exp_ndxpe', text: 'exp_ndxpe: falló exp-daily (2026-11-28 03:50 UTC) — yahoo caído' }]);
  });

  test('respaldos', () => {
    const okLine = '2026-11-28T03:30:10Z /backups/daily/buyholdtime-20261128-0330.dump 120M';
    expect(backupProblems({ lastOk: okLine, lastRestoreTest: '2026-11-23T03:31:00Z ok f tickers=1/1' }, NOW)).toEqual([]);
    expect(backupProblems({}, NOW).map((x) => x.key)).toEqual(['backup:none']);
    expect(backupProblems({ lastOk: okLine }, NOW + 30 * H).map((x) => x.key)).toEqual(['backup:old']);
    expect(backupProblems({ lastOk: okLine, lastError: '2026-11-28T04:00:00Z pg_dump falló' }, NOW)).toEqual([{ key: 'backup:error', text: 'respaldos: falló — pg_dump falló' }]);
    expect(backupProblems({ lastOk: okLine, lastError: '2026-11-27T04:00:00Z viejo' }, NOW)).toEqual([]); // error anterior al último bueno
    expect(backupProblems({ lastOk: okLine, lastRestoreTest: '2026-11-23T03:31:00Z FALLO f tickers=0/141' }, NOW).map((x) => x.key)).toEqual(['backup:restore']);
    expect(backupProblems({ lastOk: okLine, lastRestoreTest: '2026-11-15T03:31:00Z ok f' }, NOW).map((x) => x.key)).toEqual(['backup:restore-old']);
  });

  test('envío: nuevos, recordatorio cada 24 h, sin repetir y aviso al resolverse', () => {
    const a = { key: 'data:cnn', text: 'cnn vencida' }, b = { key: 'backup:old', text: 'respaldo viejo' };
    expect(decideAlert(null, [], NOW, 'BHT')).toEqual({ send: false });
    const d1 = decideAlert(null, [a], NOW, 'BHT');
    expect(d1).toMatchObject({ send: true, kind: 'new', subject: 'BHT: 1 problema' });
    const s1 = (d1 as any).state;
    expect(decideAlert(s1, [a], NOW + 2 * H, 'BHT')).toEqual({ send: false });
    const d2 = decideAlert(s1, [a, b], NOW + 3 * H, 'BHT') as any;
    expect(d2.kind).toBe('new');
    expect(d2.text).toContain('Nuevo:\n• respaldo viejo');
    expect(d2.text).toContain('Sigue:\n• cnn vencida');
    expect((decideAlert(d2.state, [a, b], NOW + 28 * H, 'BHT') as any).kind).toBe('reminder');
    const d3 = decideAlert(d2.state, [], NOW + 29 * H, 'BHT') as any;
    expect(d3).toMatchObject({ kind: 'resolved', subject: 'BHT: todo en orden', state: null });
  });
});
