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
