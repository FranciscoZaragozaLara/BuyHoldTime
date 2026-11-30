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
