// Datos del resumen diario: funciones puras (digest-data.spec.ts). La consulta a la BD está en digest.service.ts.
import type { BuyCase, RecentEvent, SellCase } from './digest-signals';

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
  bhtMonthly: { month: string; value: number }[]; // promedio mensual, últimos 12 meses (el último puede ir en curso)
  bht30: { date: string; value: number }[]; // BHT diario de los últimos 30 días naturales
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
export function monthlyBht(rows: { date: string; value: number }[], months = 12): { month: string; value: number }[] {
  if (!rows.length) return [];
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const lastMonth = sorted[sorted.length - 1].date.slice(0, 7);
  const firstMonth = minusMonths(`${lastMonth}-01`, months - 1).slice(0, 7);
  const acc = new Map<string, { sum: number; n: number }>();
  for (const r of sorted) {
    const m = r.date.slice(0, 7);
    if (m < firstMonth || !Number.isFinite(r.value)) continue;
    const a = acc.get(m) ?? { sum: 0, n: 0 };
    a.sum += r.value; a.n += 1; acc.set(m, a);
  }
  return [...acc.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, a]) => ({ month, value: Math.round((a.sum / a.n) * 10) / 10 }));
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
