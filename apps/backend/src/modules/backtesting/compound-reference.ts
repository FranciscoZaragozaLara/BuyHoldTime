// Datos reales para la calculadora de interés compuesto (home): rendimientos mensuales del S&P 500 con dividendos
// reinvertidos (SPY ajustado, desde 1993) para el rango histórico por mes de inicio, y referencias para los botones de
// rendimiento (CAGR del S&P 500 y del Nasdaq-100, rendimiento promedio del bono a 10 años) y la inflación promedio (CPI).
// Funciones puras; el servicio lee las series de la BD.

type Pt = { d: string; v: number };

/** Último cierre de cada mes → { meses 'YYYY-MM', rendimientos mensuales }. */
export function monthlyReturns(daily: Pt[]): { months: string[]; returns: number[] } {
  const last = new Map<string, number>();
  for (const p of [...daily].sort((a, b) => a.d.localeCompare(b.d))) if (Number.isFinite(p.v) && p.v > 0) last.set(p.d.slice(0, 7), p.v);
  const months = [...last.keys()].sort();
  const returns: number[] = [];
  for (let i = 1; i < months.length; i++) returns.push(last.get(months[i])! / last.get(months[i - 1])! - 1);
  return { months: months.slice(1), returns };
}

/** CAGR (%) entre el primer y el último punto. */
export function cagrOf(daily: Pt[]): { cagr: number | null; from: string | null; to: string | null } {
  const s = daily.filter((p) => Number.isFinite(p.v) && p.v > 0).sort((a, b) => a.d.localeCompare(b.d));
  if (s.length < 2) return { cagr: null, from: null, to: null };
  const a = s[0], b = s[s.length - 1];
  const yrs = (Date.parse(b.d) - Date.parse(a.d)) / (365.25 * 864e5);
  return { cagr: yrs > 0 ? ((b.v / a.v) ** (1 / yrs) - 1) * 100 : null, from: a.d, to: b.d };
}

/** Promedio simple de una serie (p. ej. la tasa del bono a 10 años en %). */
export const meanOf = (s: Pt[]) => (s.length ? s.reduce((m, p) => m + p.v, 0) / s.length : null);

/** CAGR (%) de los últimos `years` años (null = toda la serie). */
export function windowCagr(series: Pt[], years: number | null): { cagr: number | null; from: string | null; to: string | null } {
  const s = series.filter((p) => Number.isFinite(p.v) && p.v > 0).sort((a, b) => a.d.localeCompare(b.d));
  if (!s.length) return { cagr: null, from: null, to: null };
  if (years == null) return cagrOf(s);
  const last = s[s.length - 1].d;
  const start = new Date(`${last}T00:00:00Z`); start.setUTCFullYear(start.getUTCFullYear() - years);
  const iso = start.toISOString().slice(0, 10);
  if (s[0].d > iso) return { cagr: null, from: null, to: null }; // la historia no alcanza
  return cagrOf(s.filter((p) => p.d >= iso));
}

/** Bandas del BHT para «comprar barato, medio o caro» (las del sitio: < 50 miedo, 50–69 neutral/codicia, ≥ 70 codicia extrema). */
export const BHT_BUY_BANDS = { cheap: [0, 50], mid: [50, 70], expensive: [70, 101] } as const;
export type BandStat = { cagr: number | null; median: number | null; n: number };

/**
 * CAGR de los `years` años siguientes a cada día, promediado por la banda del BHT de ese día (solo días cuya ventana
 * ya terminó). `px` alineado a `dates`; el precio final es el último cierre en o antes de la fecha objetivo.
 */
export function bhtBandForward(dates: string[], bht: Array<number | null>, px: Array<number | null>, years = 5): Record<keyof typeof BHT_BUY_BANDS, BandStat> {
  const acc: Record<string, number[]> = { cheap: [], mid: [], expensive: [] };
  let j = 0;
  for (let i = 0; i < dates.length; i++) {
    const b = bht[i], p0 = px[i];
    if (b == null || p0 == null || p0 <= 0) continue;
    const t = new Date(`${dates[i]}T00:00:00Z`); t.setUTCFullYear(t.getUTCFullYear() + years);
    const target = t.toISOString().slice(0, 10);
    if (target > dates[dates.length - 1]) break;
    if (j < i) j = i;
    while (j + 1 < dates.length && dates[j + 1] <= target) j++;
    let k = j; while (k > i && px[k] == null) k--;
    const p1 = px[k];
    if (p1 == null || k === i) continue;
    const band = b < 50 ? 'cheap' : b < 70 ? 'mid' : 'expensive';
    acc[band].push(((p1 / p0) ** (1 / years) - 1) * 100);
  }
  const stat = (a: number[]): BandStat => {
    if (!a.length) return { cagr: null, median: null, n: 0 };
    const s = [...a].sort((x, y) => x - y);
    return { cagr: a.reduce((m, x) => m + x, 0) / a.length, median: s[Math.floor(s.length / 2)], n: a.length };
  };
  return { cheap: stat(acc.cheap), mid: stat(acc.mid), expensive: stat(acc.expensive) };
}
