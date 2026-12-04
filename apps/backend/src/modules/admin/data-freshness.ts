// Monitor de frescura de datos (fase 1): por fuente, último dato disponible en la BD y estatus
// según su ritmo de publicación. No registra corridas (eso será la tabla data_source_runs, fase 2).
//
// lateDays / staleDays = antigüedad (días naturales desde el último dato hasta hoy) a partir de la
// cual la fuente está atrasada / vencida. Las series mensuales se fechan con el día 1 de su periodo, así que
// el umbral cubre hasta la publicación del periodo SIGUIENTE: un mes + su rezago de publicación + margen.
// P. ej. CPI: octubre (2026-10-01) sigue al día hasta que sale noviembre (~10-15 dic): 31 + 43 + 4 ≈ 78 días.
// Las consultas son fijas (sin entrada del usuario) y devuelven filas (serie, d).

export type SourceType = 'api' | 'file' | 'scraper' | 'computed';
export type Cadence = 'daily' | 'weekly' | 'monthly' | 'quarterly';
export type FreshnessStatus = 'fresh' | 'late' | 'stale' | 'missing';

export interface SourceConfig {
  id: string;
  type: SourceType;
  cadence: Cadence;
  lateDays: number;
  staleDays: number;
  /** SQL que devuelve filas { series, d: 'YYYY-MM-DD', p?: fecha en que llegó ese último dato } (una por serie). */
  sql: string;
  /** 'period' (por defecto): d es la fecha del periodo (FRED fecha el mes/trimestre con su día 1); 'published': d ya es
   *  la fecha de publicación (p. ej. la presentación del 10-Q/10-K en EDGAR). */
  dateKind?: 'period' | 'published';
  /** Series de bt_market_data que pertenecen a la fuente (para registrar corridas por serie). */
  series?: string[];
  /** Umbrales propios [lateDays, staleDays] de series con otro ritmo dentro de la fuente (p. ej. WTI semanal en FRED diario). */
  seriesDays?: Record<string, [number, number]>;
}

// Último dato de cada serie y cuándo llegó a la BD (created_at de esa fila; los crons revisan a diario, así que es la
// fecha de publicación con ~1 día de margen; una revisión posterior actualiza el valor pero no esta fecha).
const mdMax = (source: string | null, tickers: string[]) =>
  `SELECT DISTINCT ON (ticker) ticker AS series, date::date::text AS d, created_at::date::text AS p FROM bt_market_data WHERE ticker IN (${tickers.map((t) => `'${t}'`).join(', ')})${source ? ` AND source LIKE '${source}'` : ''} ORDER BY ticker, date DESC`;

export const DATA_SOURCES: SourceConfig[] = [
  { id: 'stock_prices', type: 'api', cadence: 'daily', lateDays: 4, staleDays: 8,
    sql: `SELECT 'historical_prices' AS series, max(date)::date::text AS d FROM historical_prices` },
  { id: 'etf_prices', type: 'api', cadence: 'daily', lateDays: 4, staleDays: 8,
    sql: mdMax('yfinance', ['^GSPC', '^IXIC', 'SPY', 'QQQ', 'TQQQ', 'VOO', 'SCHD', 'JEPQ', 'SQQQ']), series: ['^GSPC', '^IXIC', 'SPY', 'QQQ', 'TQQQ', 'VOO', 'SCHD', 'JEPQ', 'SQQQ'] },
  // WTI (EIA) llega a FRED una vez por semana con ~1 semana de rezago: sus umbrales son propios.
  { id: 'fred_daily', type: 'api', cadence: 'daily', lateDays: 4, staleDays: 8,
    sql: mdMax('fred', ['DGS2', 'DGS10', 'DGS30', 'DFEDTARU', 'BAA10Y', 'BAMLH0A0HYM2', 'BAMLH0A0HYM2EY', 'VIXCLS', 'DCOILWTICO']), series: ['DGS2', 'DGS10', 'DGS30', 'DFEDTARU', 'BAA10Y', 'BAMLH0A0HYM2', 'BAMLH0A0HYM2EY', 'VIXCLS', 'DCOILWTICO'],
    seriesDays: { DCOILWTICO: [11, 18] } },
  // CPI: el mes M sale ~43 días después del día 1 de M → el siguiente, ~74 días después del dato que se tiene.
  { id: 'fred_inflation', type: 'api', cadence: 'monthly', lateDays: 78, staleDays: 110,
    sql: mdMax('fred', ['CPIAUCSL', 'CPILFESL']), series: ['CPIAUCSL', 'CPILFESL'] },
  // M2/M0 (H.6, ~57 días) y ventas de vivienda (~55 días): el siguiente mes llega ~88 días después del dato que se tiene.
  { id: 'fred_money_housing', type: 'api', cadence: 'monthly', lateDays: 95, staleDays: 125,
    sql: mdMax('fred', ['M2SL', 'BOGMBASE', 'MSACSR']), series: ['M2SL', 'BOGMBASE', 'MSACSR'] },
  // PIB (BEA): FRED fecha cada trimestre en su primer día (Q3 = 1-jul) y la primera estimación sale ~30 días después del
  // cierre del trimestre. El siguiente (Q4, fechado 1-oct) llega a fines de enero: ~214 días después del dato que se
  // tiene. Con 150 días se marcaba atrasado cada trimestre a fines de noviembre aunque estuviera al día.
  { id: 'fred_gdp', type: 'api', cadence: 'quarterly', lateDays: 220, staleDays: 260,
    sql: mdMax('fred', ['GDP', 'GDPC1']), series: ['GDP', 'GDPC1'] },
  { id: 'cnn_fear_greed', type: 'scraper', cadence: 'daily', lateDays: 4, staleDays: 8,
    sql: mdMax('cnn', ['FEAR_GREED']), series: ['FEAR_GREED'] },
  { id: 'breadth', type: 'scraper', cadence: 'daily', lateDays: 4, staleDays: 8,
    sql: mdMax(null, ['NYSE_ADV_VOL', 'NYSE_DEC_VOL', 'NSDQ_ADV_VOL', 'NSDQ_DEC_VOL', 'SPX_ADV_VOL', 'SPX_DEC_VOL']), series: ['NYSE_ADV_VOL', 'NYSE_DEC_VOL', 'NSDQ_ADV_VOL', 'NSDQ_DEC_VOL', 'SPX_ADV_VOL', 'SPX_DEC_VOL'] },
  { id: 'finra_margin', type: 'file', cadence: 'monthly', lateDays: 85, staleDays: 120,
    sql: mdMax('finra', ['FINRA_DEBIT']), series: ['FINRA_DEBIT'] },
  // Shiller publica el mes M−1 hacia el día 3 de M: el siguiente E10 llega ~63 días después del día 1 del que se tiene.
  { id: 'shiller_cape', type: 'file', cadence: 'monthly', lateDays: 68, staleDays: 100,
    // p: primer día en que el CAPE registrado usó ese E10 (cuando Shiller lo publicó).
    sql: `SELECT 'E10 (ie_data.xls)' AS series, max(e10_month)::text AS d, (SELECT min(date)::text FROM bt_shiller_daily WHERE e10_month = (SELECT max(e10_month) FROM bt_shiller_daily)) AS p FROM bt_shiller_daily` },
  // EPS estimado del S&P 500: reporte semanal de FactSet (viernes; respaldo WSJ/Birinyi) → cron diario de market-sync.
  { id: 'spx_fwd_eps', type: 'scraper', cadence: 'weekly', lateDays: 10, staleDays: 21,
    sql: mdMax(null, ['SPX_FWD_EPS']), series: ['SPX_FWD_EPS'] },
  // P/E trailing y estimado del Nasdaq 100 (misma tabla de WSJ) → también el mes actual de QQQ/TQQQ.
  { id: 'ndx_pe', type: 'scraper', cadence: 'weekly', lateDays: 10, staleDays: 21,
    sql: mdMax(null, ['NDX_PE', 'NDX_FWD_PE']), series: ['NDX_PE', 'NDX_FWD_PE'] },
  // EPS del S&P 500 a 12 meses: columna E de ie_data.xls (Shiller), cargada por daily_update.py.
  { id: 'spx_eps', type: 'file', cadence: 'quarterly', lateDays: 200, staleDays: 280,
    sql: mdMax(null, ['SPX_EPS']), series: ['SPX_EPS'] },
  { id: 'sec_edgar', type: 'api', cadence: 'quarterly', lateDays: 60, staleDays: 100, dateKind: 'published',
    sql: `SELECT 'filedDate (10-Q/10-K)' AS series, max(e->>'filedDate') AS d FROM tickers, jsonb_array_elements(COALESCE(historical_eps_quarterly::jsonb, '[]'::jsonb)) e WHERE e->>'source' = 'EDGAR'` },
  // GuruFocus Scrapper corre a diario (cron 6 AM en su repo) y rota los tickers.
  { id: 'gurufocus', type: 'scraper', cadence: 'daily', lateDays: 3, staleDays: 7,
    sql: `SELECT 'snapshots' AS series, max("scrapeDate")::date::text AS d FROM snapshots` },
  { id: 'thermo_history', type: 'computed', cadence: 'daily', lateDays: 4, staleDays: 8,
    sql: `SELECT 'bt_thermo_history' AS series, max(date)::date::text AS d FROM bt_thermo_history` },
  { id: 'bht_forward', type: 'computed', cadence: 'daily', lateDays: 4, staleDays: 8,
    sql: `SELECT 'bt_bht_forward' AS series, max(date)::date::text AS d FROM bt_bht_forward` },
];

/** Días naturales entre dos fechas 'YYYY-MM-DD' (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

export function freshnessStatus(lastDate: string | null, today: string, lateDays: number, staleDays: number): FreshnessStatus {
  if (!lastDate) return 'missing';
  const age = daysBetween(lastDate, today);
  return age <= lateDays ? 'fresh' : age <= staleDays ? 'late' : 'stale';
}

export interface SourceFreshness {
  id: string; type: SourceType; cadence: Cadence; lateDays: number; staleDays: number;
  /** Fecha del dato más atrasado entre sus series (la fuente está tan fresca como su peor serie). */
  lastDate: string | null;
  /** Cuándo llegó ese dato (publicación, ±1 día); null si la fuente no lo registra. */
  publishedAt: string | null;
  dateKind: 'period' | 'published';
  ageDays: number | null;
  status: FreshnessStatus;
  series: { series: string; lastDate: string | null; publishedAt: string | null; status: FreshnessStatus }[];
  /** Fecha a partir de la cual la fuente pasa a "atrasada" si no llega un dato nuevo (lastDate + lateDays). */
  expectedBy: string | null;
  /** Última corrida registrada en data_source_runs (fase 2) y la última exitosa. */
  lastRun: LastRun | null;
  lastOkAt: string | null;
  /** La última corrida terminó en error (aunque el dato todavía no esté vencido). */
  runFailing: boolean;
  error?: string;
}

export type LastRun = { status: 'ok' | 'partial' | 'error'; process: string; finishedAt: string; rows: number | null; message: string | null };

/** 'YYYY-MM-DD' + n días. */
export function addDays(d: string, n: number): string {
  return new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}

const ISO = /^\d{4}-\d{2}-\d{2}/;

/** Filas de la consulta → resultado de la fuente. */
export function evaluateSource(
  cfg: SourceConfig, rows: { series: string; d: string | null; p?: string | null }[], today: string, error?: string,
  run: { lastRun: LastRun | null; lastOkAt: string | null } = { lastRun: null, lastOkAt: null },
): SourceFreshness {
  const days = (name: string) => cfg.seriesDays?.[name] ?? [cfg.lateDays, cfg.staleDays];
  const series = rows.map((r) => {
    const d = r.d && ISO.test(r.d) ? r.d.slice(0, 10) : null;
    const [late, stale] = days(r.series);
    const p = r.p && ISO.test(r.p) ? r.p.slice(0, 10) : null;
    return { series: r.series, lastDate: d, publishedAt: p, status: freshnessStatus(d, today, late, stale) };
  });
  const dates = series.map((s) => s.lastDate).filter((d): d is string => d != null).sort();
  const lastDate = series.length && dates.length === series.length ? dates[0] : null;
  // Estatus = el de la peor serie (cada una con sus umbrales); fecha esperada = la más próxima entre las series.
  const RANK: Record<FreshnessStatus, number> = { fresh: 0, late: 1, stale: 2, missing: 3 };
  const worst = !series.length || !lastDate ? 'missing' : series.reduce<FreshnessStatus>((w, x) => (RANK[x.status] > RANK[w] ? x.status : w), 'fresh');
  const expected = series.filter((x) => x.lastDate).map((x) => addDays(x.lastDate!, days(x.series)[0])).sort()[0] ?? null;
  return {
    id: cfg.id, type: cfg.type, cadence: cfg.cadence, lateDays: cfg.lateDays, staleDays: cfg.staleDays,
    lastDate, ageDays: lastDate ? daysBetween(lastDate, today) : null,
    // Publicación del dato que define la fuente (el más atrasado; si varias series lo comparten, la más reciente).
    publishedAt: series.filter((x) => x.lastDate === lastDate && x.publishedAt).map((x) => x.publishedAt!).sort().pop() ?? null,
    dateKind: cfg.dateKind ?? 'period',
    status: error ? 'missing' : worst,
    series,
    expectedBy: lastDate ? expected : null,
    lastRun: run.lastRun, lastOkAt: run.lastOkAt, runFailing: run.lastRun?.status === 'error',
    ...(error ? { error } : {}),
  };
}

export function summarize(items: SourceFreshness[]): Record<FreshnessStatus, number> & { failingRuns: number } {
  const out = { fresh: 0, late: 0, stale: 0, missing: 0, failingRuns: 0 };
  for (const i of items) { out[i.status]++; if (i.runFailing) out.failingRuns++; }
  return out;
}

/** Última corrida por fuente y la última exitosa (consulta fija sobre data_source_runs, 120 días). */
export const LAST_RUNS_SQL = `SELECT source,
  (array_agg(json_build_object('status', status, 'process', process, 'finishedAt', finished_at, 'rows', rows, 'message', message) ORDER BY finished_at DESC))[1] AS last,
  max(finished_at) FILTER (WHERE status = 'ok') AS last_ok
FROM data_source_runs WHERE finished_at > now() - interval '120 days' GROUP BY source`;

export function toRunInfo(row: { last: any; last_ok: Date | string | null } | undefined): { lastRun: LastRun | null; lastOkAt: string | null } {
  if (!row) return { lastRun: null, lastOkAt: null };
  const l = typeof row.last === 'string' ? JSON.parse(row.last) : row.last;
  const iso = (v: any) => (v == null ? null : new Date(v).toISOString());
  return {
    lastRun: l ? { status: l.status, process: l.process, finishedAt: iso(l.finishedAt)!, rows: l.rows ?? null, message: l.message ?? null } : null,
    lastOkAt: iso(row.last_ok),
  };
}

/** Serie de bt_market_data → id de su fuente (null si no pertenece a ninguna). */
export function sourceForSeries(ticker: string): string | null {
  for (const s of DATA_SOURCES) if (s.series?.includes(ticker)) return s.id;
  return null;
}
