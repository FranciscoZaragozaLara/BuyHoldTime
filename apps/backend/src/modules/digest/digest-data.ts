// Datos del resumen diario: funciones puras (digest-data.spec.ts). La consulta a la BD está en digest.service.ts.
import type { BuyCase, RecentEvent, SellCase } from './digest-signals';

/** Un día del BHT y la variación de cada instrumento desde ese día hasta hoy (en %). */
export type BhtMoment = { date: string; value: number; since: { symbol: string; pct: number }[] };
/** Mejor momento de venta: día del BHT más alto y la caída de la que habría protegido vender ahí (por instrumento, solo
 *  los que cayeron después; ver digest-signals.dropAfter). null en `year.sell` si ninguno cayó: todavía no ocurrió. */
export type SellMoment = { date: string; value: number; protection: { symbol: string; pct: number; lowDate?: string; now: number }[] };

export type PricePoint = { date: string; close: number };
export type Perf = { date: string; close: number; day: number | null; m1: number | null; ytd: number | null };

export type DigestPart = { key: string; score: number; weight: number; value: number | null; band?: string | null };
export type DigestInstrument = { symbol: string; name: string } & Perf;
export type DigestStock = DigestInstrument & { cap: number | null };

export type DigestData = {
  date: string; // última sesión con precios
  bht: {
    value: number; prev: number | null; monthAgo: number | null; trend: string | null;
    parts: DigestPart[]; hyBonus: number; liqBonus: number; oilBonus: number;
  };
  bhtMonthly: MonthRange[]; // cierre, mínimo y máximo por mes, últimos 12 meses (el último puede ir en curso)
  bht30: { date: string; value: number }[]; // BHT diario de los últimos 30 días naturales
  /** Mejor día para comprar según el BHT (el más bajo) en los últimos 30 días, y extremos del año, con lo que pasó después. */
  best30: BhtMoment | null;
  year: { buy: BhtMoment; sell: SellMoment | null } | null;
  signals: { recent: RecentEvent[]; buy: BuyCase[]; sell: SellCase[] };
  indices: DigestInstrument[];
  topCap: DigestStock[];
  gainers: DigestStock[];
};

/** "5.1T" / "220B" / "850M" / "12K" → número; null si no se entiende. */
export function parseCap(s: string | null | undefined): number | null {
  const m = String(s ?? '').trim().toUpperCase().replace(/,/g, '').match(/^([\d.]+)\s*([KMBT]?)$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  return n * ({ '': 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 } as Record<string, number>)[m[2]];
}

const pct = (a: number, b: number | undefined) => (b && b > 0 && Number.isFinite(a) ? (a / b - 1) * 100 : null);

/** Último punto con fecha ≤ d (series ordenadas por fecha ascendente). */
function lastOnOrBefore(series: PricePoint[], d: string): PricePoint | undefined {
  let found: PricePoint | undefined;
  for (const p of series) { if (p.date <= d) found = p; else break; }
  return found;
}

function minusMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 - n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** Cierre y variación del día, 1 mes (vs el cierre de hace un mes calendario) y en el año (vs el último cierre del año anterior). */
export function perfFromSeries(series: PricePoint[]): Perf | null {
  const s = series.filter((p) => Number.isFinite(p.close) && p.close > 0).sort((a, b) => a.date.localeCompare(b.date));
  if (!s.length) return null;
  const last = s[s.length - 1];
  const prev = s.length > 1 ? s[s.length - 2] : undefined;
  const monthBase = lastOnOrBefore(s, minusMonths(last.date, 1));
  const yearBase = lastOnOrBefore(s, `${Number(last.date.slice(0, 4)) - 1}-12-31`);
  return {
    date: last.date, close: last.close, day: pct(last.close, prev?.close),
    m1: monthBase && monthBase !== last ? pct(last.close, monthBase.close) : null,
    ytd: yearBase ? pct(last.close, yearBase.close) : null,
  };
}

/** Promedio mensual del BHT de los últimos `months` meses que terminan en el mes de la última fecha. */
export type MonthRange = { month: string; close: number; min: number; max: number; minDate: string; maxDate: string };
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Por mes (últimos `months` meses que terminan en el mes de la última fecha): cierre, mínimo y máximo del BHT. */
export function monthlyBht(rows: { date: string; value: number }[], months = 12): MonthRange[] {
  if (!rows.length) return [];
  const sorted = [...rows].filter((r) => Number.isFinite(r.value)).sort((a, b) => a.date.localeCompare(b.date));
  if (!sorted.length) return [];
  const lastMonth = sorted[sorted.length - 1].date.slice(0, 7);
  const firstMonth = minusMonths(`${lastMonth}-01`, months - 1).slice(0, 7);
  const acc = new Map<string, MonthRange>();
  for (const r of sorted) {
    const m = r.date.slice(0, 7);
    if (m < firstMonth) continue;
    const a = acc.get(m);
    if (!a) { acc.set(m, { month: m, close: r.value, min: r.value, max: r.value, minDate: r.date, maxDate: r.date }); continue; }
    a.close = r.value; // filas en orden: la última del mes es el cierre
    if (r.value < a.min) { a.min = r.value; a.minDate = r.date; }
    if (r.value > a.max) { a.max = r.value; a.maxDate = r.date; }
  }
  return [...acc.values()].sort((a, b) => a.month.localeCompare(b.month)).map((a) => ({ ...a, close: r1(a.close), min: r1(a.min), max: r1(a.max) }));
}

/** Día con el BHT más bajo (mejor momento de compra según el BHT) y más alto (de venta) desde `from`; el primero en empate. */
export function bhtExtremes(rows: { date: string; value: number }[], from = ''): { low: { date: string; value: number }; high: { date: string; value: number } } | null {
  const w = rows.filter((r) => r.date >= from && Number.isFinite(r.value)).sort((a, b) => a.date.localeCompare(b.date));
  if (!w.length) return null;
  let low = w[0], high = w[0];
  for (const r of w) { if (r.value < low.value) low = r; if (r.value > high.value) high = r; }
  return { low: { date: low.date, value: low.value }, high: { date: high.date, value: high.value } };
}

/** Valor en la última fecha ≤ d (para «hace un mes» del BHT). */
export function valueOnOrBefore(rows: { date: string; value: number }[], d: string): number | null {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  let v: number | null = null;
  for (const r of sorted) { if (r.date <= d) v = r.value; else break; }
  return v;
}
export const monthBefore = (iso: string) => minusMonths(iso, 1);

/** Las n de mayor capitalización. */
export const topByCap = (stocks: DigestStock[], n = 5) =>
  stocks.filter((s) => s.cap != null).sort((a, b) => (b.cap ?? 0) - (a.cap ?? 0)).slice(0, n);

/**
 * Las n con mayor alza en la sesión, solo con precio de esa fecha y capitalización mínima (evita microcaps con saltos
 * por poca liquidez).
 */
export const topGainers = (stocks: DigestStock[], date: string, n = 5, minCap = 2e9) =>
  stocks.filter((s) => s.date === date && s.day != null && (s.cap ?? 0) >= minCap)
    .sort((a, b) => (b.day ?? -Infinity) - (a.day ?? -Infinity)).slice(0, n);
