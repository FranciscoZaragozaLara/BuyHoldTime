// Interés compuesto (calculadora de la home y del simulador): monto inicial que crece a una tasa anual y aportes
// mensuales al final de cada mes, capitalizados a la tasa mensual equivalente ((1 + r)^(1/12) − 1). Función pura.

export type GrowthPoint = { year: number; invested: number; value: number; gain: number; perfPct: number; multiple: number };

/** Valor tras `years` años (pueden ser fracciones) con tasa anual `ratePct` (> −100%) y aporte mensual `monthly`. */
export function futureValue(initial: number, years: number, ratePct: number, monthly: number): { value: number; invested: number } {
  const n = Math.max(0, years), r = Math.max(-0.99, ratePct / 100), m = Math.max(0, monthly);
  const months = n * 12;
  const rm = Math.pow(1 + r, 1 / 12) - 1;
  const lump = initial * Math.pow(1 + r, n);
  const annuity = m <= 0 ? 0 : Math.abs(rm) < 1e-12 ? m * months : m * ((Math.pow(1 + rm, months) - 1) / rm);
  return { value: lump + annuity, invested: initial + m * months };
}

/** Un punto por año completo, del 1 al `years` (piso). */
export function growthByYear(initial: number, years: number, ratePct: number, monthly: number): GrowthPoint[] {
  const out: GrowthPoint[] = [];
  for (let y = 1; y <= Math.floor(Math.max(0, years)); y++) {
    const { value, invested } = futureValue(initial, y, ratePct, monthly);
    out.push({ year: y, invested, value, gain: value - invested, perfPct: invested > 0 ? (value / invested - 1) * 100 : 0, multiple: invested > 0 ? value / invested : 0 });
  }
  return out;
}

/** Valor en dinero de hoy: descuenta la inflación anual `inflPct` durante `years`. */
export const realValue = (value: number, inflPct: number, years: number) => value / Math.pow(1 + inflPct / 100, Math.max(0, years));

/**
 * Hitos: año en que el valor duplica lo aportado y, con aportes, el «punto de inflexión»: el primer año en que el
 * mercado (el crecimiento del año sin contar los aportes) suma más que tus aportes de ese año.
 */
export function milestones(points: GrowthPoint[], monthly: number): { doubleYear: number | null; tippingYear: number | null } {
  const dbl = points.find((p) => p.invested > 0 && p.value >= 2 * p.invested)?.year ?? null;
  let tip: number | null = null;
  if (monthly > 0) {
    for (let i = 0; i < points.length; i++) {
      const prev = i ? points[i - 1].value : points[0].invested - 12 * monthly; // valor inicial antes del año 1
      if (points[i].value - prev - 12 * monthly > 12 * monthly) { tip = points[i].year; break; }
    }
  }
  return { doubleYear: dbl, tippingYear: tip };
}

export type HistoryRange = {
  windows: number; invested: number; min: number; p10: number; median: number; p90: number; max: number;
  worstStart: string; bestStart: string; pctAboveInvested: number; firstStart: string; lastStart: string;
};
/**
 * Lo que habría pasado con rendimientos mensuales reales (p. ej. S&P 500 con dividendos desde 1993): una ventana de
 * `years` años por cada mes de inicio posible; aportes al final de cada mes (como futureValue). null si la historia no
 * alcanza para una sola ventana.
 */
export function historicalRange(months: string[], returns: number[], initial: number, monthly: number, years: number): HistoryRange | null {
  const n = Math.round(Math.max(0, years) * 12);
  if (n < 1 || returns.length < n) return null;
  const out: Array<{ start: string; v: number }> = [];
  for (let s = 0; s + n <= returns.length; s++) {
    let v = initial;
    for (let i = s; i < s + n; i++) v = v * (1 + returns[i]) + monthly;
    out.push({ start: months[s], v });
  }
  const sorted = out.map((x) => x.v).sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))];
  const invested = initial + monthly * n;
  const worst = out.reduce((a, b) => (b.v < a.v ? b : a)), best = out.reduce((a, b) => (b.v > a.v ? b : a));
  return {
    windows: out.length, invested, min: sorted[0], p10: q(0.1), median: q(0.5), p90: q(0.9), max: sorted[sorted.length - 1],
    worstStart: worst.start, bestStart: best.start, pctAboveInvested: (out.filter((x) => x.v > invested).length / out.length) * 100,
    firstStart: out[0].start, lastStart: out[out.length - 1].start,
  };
}

/** $12,345 (sin centavos). */
export const fmtMoney = (v: number) => `${v < 0 ? '−' : ''}$${Math.round(Math.abs(v)).toLocaleString('en-US')}`;
/** Eje: $950 · $45k · $1.2M · $3.4B. */
export function fmtCompactMoney(v: number): string {
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(a >= 1e10 ? 0 : 1)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e3) return `${s}$${Math.round(a / 1e3)}k`;
  return `${s}$${Math.round(a)}`;
}
