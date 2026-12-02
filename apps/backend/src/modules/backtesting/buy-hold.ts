// Reglas de archivos de resultados de los backtests (refresco de estrategias).
//
// Los buy & hold corren run_generic_bh.py con TICKER y START_DATE: escribe métricas y curva con la
// fecha de inicio en el nombre (result_spy_bh_2010-09-09_equity.json). Los scripts viejos por
// estrategia (run_spy_bh_2010.py, run_voo_bh.py) solo escriben métricas, sin curva ni fecha, y la
// curva se tomaba del archivo genérico del ticker, que puede empezar en otra fecha (SPY desde 1993:
// SPY_BH_2010 mostraba 3.2M en lugar de ~0.9M) o no actualizarse (VOO_BH_2010).

/** Tickers de buy & hold con script propio (otro pipeline de datos). */
const OWN_BH_SCRIPTS: Readonly<Record<string, string>> = { SCHD: 'run_schd_bh.py' };

export function isBuyHoldCode(code: string): boolean {
  return code.startsWith('BH_') || code.includes('_BH');
}

/** Script de un buy & hold, o null si la estrategia no es buy & hold. */
export function buyHoldScript(code: string, ticker?: string): string | null {
  if (!isBuyHoldCode(code)) return null;
  return OWN_BH_SCRIPTS[(ticker ?? '').toUpperCase()] ?? 'run_generic_bh.py';
}

/**
 * Archivos de métricas en orden de preferencia: primero los que llevan la fecha de inicio (son de esta
 * corrida), después los sin fecha, que pueden ser de un script viejo o de otro inicio.
 */
export function metricsFileCandidates(code: string, start: string, ticker?: string, legacyPrefix?: string): string[] {
  const lower = code.toLowerCase();
  const bh = isBuyHoldCode(code) && ticker ? `${ticker.toLowerCase()}_bh` : null;
  return [
    `result_${lower}_${start}.json`,
    bh ? `result_${bh}_${start}.json` : null,
    `result_${lower}.json`,
    legacyPrefix ? `result_${legacyPrefix}.json` : null,
    bh ? `result_${bh}.json` : null,
  ].filter((f): f is string => !!f);
}

/** Curvas de capital en orden de preferencia (mismo criterio: primero las fechadas). */
export function equityFileCandidates(code: string, start: string, ticker?: string): string[] {
  const lower = code.toLowerCase();
  const bh = isBuyHoldCode(code) && ticker ? `${ticker.toLowerCase()}_bh` : null;
  return [
    `result_${lower}_${start}_equity.json`,
    bh ? `result_${bh}_${start}_equity.json` : null,
    `result_${lower}_equity_full.json`,
    `result_${lower}.json`,
    bh ? `result_${bh}_equity_full.json` : null,
  ].filter((f): f is string => !!f);
}

/** ¿La curva empieza en el inicio de la estrategia (± tolerancia por feriados)? Evita tomar la de otro inicio. */
export function equityStartsAt(eq: { date?: string; Date?: string }[], start: string, toleranceDays = 7): boolean {
  const first = String(eq[0]?.date ?? eq[0]?.Date ?? '').slice(0, 10);
  if (!first) return false;
  const diff = (Date.parse(first) - Date.parse(start)) / 86_400_000;
  return Number.isFinite(diff) && diff >= -toleranceDays && diff <= toleranceDays;
}

/**
 * Primer día (anterior a `before`) en que la curva guardada difiere de la regenerada más que `tol` (relativo), o
 * null. Se compara toda la historia común: una curva tomada de otro inicio puede coincidir al principio y al final
 * (planchados) y diferir en medio (SPY_BH_2010: 17-ago a 20-nov con la curva de 1993). Los días desde `before`
 * se excluyen porque pueden ser intradía.
 */
export function firstEquityMismatch(db: { date: string; value: number }[], regen: Map<string, number>, before: string, tol = 0.015): string | null {
  for (const r of db) {
    if (r.date >= before) continue;
    const v = regen.get(r.date);
    if (v == null || !Number.isFinite(v) || !Number.isFinite(r.value)) continue;
    if (Math.abs(v - r.value) / Math.max(1, Math.abs(r.value)) > tol) return r.date;
  }
  return null;
}
