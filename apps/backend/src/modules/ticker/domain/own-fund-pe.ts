// P/E mensual propio de los fondos que siguen al Nasdaq 100 (QQQ, y TQQQ con su subyacente): la ficha y su tabla de
// precios lo leen de historical_eps_quarterly, que en la BD guarda el de GuruFocus (desde 1990) y WSJ/Birinyi. Al
// servirlo se reemplaza por NDX_PE_EDGAR (capitalización ÷ utilidad neta de 12 meses de los miembros, reportes a la
// SEC, desde 2011; BackTesting experimental/feeds/ndx_pe.py). Antes de 2011 la tabla queda sin P/E.

/** Fondo → serie propia de P/E en bt_market_data. */
export const OWN_FUND_PE_SERIES: Readonly<Record<string, string>> = { QQQ: 'NDX_PE_EDGAR', TQQQ: 'NDX_PE_EDGAR' };

export interface MonthlyPeEntry {
  date: string; period: string; fiscalYear: string;
  revenue: 0; netIncome: 0; eps: 0; epsDiluted: 0; sharesOutstanding: 0;
  peRatio: number; source: 'edgar';
}

/** Una entrada por mes (el último dato del mes), más reciente primero, con la forma que esperan la ficha y su tabla. */
export function ownMonthlyPeEntries(rows: Array<{ date: string; value: number }>): MonthlyPeEntry[] {
  const byMonth = new Map<string, { date: string; value: number }>();
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    if (Number.isFinite(r.value) && r.value > 0) byMonth.set(r.date.slice(0, 7), r);
  }
  return [...byMonth.values()]
    .map((r) => ({
      date: r.date, period: `M${r.date.slice(5, 7)}`, fiscalYear: r.date.slice(0, 4),
      revenue: 0 as const, netIncome: 0 as const, eps: 0 as const, epsDiluted: 0 as const, sharesOutstanding: 0 as const,
      peRatio: Math.round(r.value * 1e4) / 1e4, source: 'edgar' as const,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
