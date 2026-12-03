// Chequeo diario de reportes nuevos en la SEC: compara el último 10-Q/10-K presentado por cada empresa
// (submissions de EDGAR) con el último reporte guardado, para sincronizar solo las que publicaron algo.
// Funciones puras + la consulta a la SEC (mismo User-Agent que el sync semanal).

export const EDGAR_UA = 'BuyHoldTime Finance admin@buyholdtime.com';
const REPORT_FORMS = new Set(['10-Q', '10-K', '10-Q/A', '10-K/A', '20-F', '40-F']);

export type Submissions = { filings?: { recent?: { form?: string[]; filingDate?: string[]; reportDate?: string[] } } };

/** Periodo (fecha de cierre) del último reporte periódico (10-Q/10-K y enmiendas) en las submissions de la SEC, o null.
 *  Se compara por periodo y no por fecha de presentación: el Q4 se deriva del 10-K y se guarda sin filedDate. */
export function latestReportFiling(sub: Submissions): string | null {
  const r = sub.filings?.recent;
  if (!r?.form || !r.reportDate) return null;
  let best: string | null = null;
  r.form.forEach((f, i) => { const d = r.reportDate![i]; if (REPORT_FORMS.has(f) && d && (!best || d > best)) best = d; });
  return best;
}

/** Símbolos cuyo último periodo reportado en la SEC es posterior al último trimestre guardado (o sin datos). */
export function symbolsToSync(stored: Map<string, string | null>, latest: Map<string, string | null>): string[] {
  const out: string[] = [];
  for (const [sym, sec] of latest) {
    if (!sec) continue;
    const mine = stored.get(sym) ?? null;
    if (!mine || sec > mine) out.push(sym);
  }
  return out.sort();
}

/** Fecha de presentación del último comunicado de resultados (8-K con Item 2.02), o null. */
export function latestEarningsRelease(sub: Submissions & { filings?: { recent?: { items?: string[] } } }): string | null {
  const r = sub.filings?.recent as any;
  if (!r?.form || !r.filingDate) return null;
  let best: string | null = null;
  r.form.forEach((f: string, i: number) => {
    if (f === '8-K' && String(r.items?.[i] ?? '').split(',').map((s: string) => s.trim()).includes('2.02') && (!best || r.filingDate[i] > best)) best = r.filingDate[i];
  });
  return best;
}

/**
 * Empresas del top (provisional del 8-K) con un comunicado de un trimestre posterior a lo guardado (incluidos
 * provisionales): presentado > 75 días después del último cierre guardado. Con el provisional ya guardado, el mismo
 * comunicado queda a < 75 días de su cierre y no se vuelve a disparar cada día.
 */
export function releasesToSync(storedAny: Map<string, string | null>, releases: Map<string, string | null>, top: Set<string>): string[] {
  const out: string[] = [];
  for (const sym of top) {
    const rel = releases.get(sym), mine = storedAny.get(sym);
    if (!rel || !mine) continue;
    if (Date.parse(rel) - Date.parse(mine) > 75 * 864e5) out.push(sym);
  }
  return out.sort();
}

/** Consulta las submissions de cada CIK (pausa entre peticiones: la SEC pide ≤ 10 por segundo). Si se pasa `releases`,
 *  también guarda ahí la fecha del último comunicado de resultados (8-K 2.02). */
export async function fetchLatestFilings(ciks: Map<string, string>, pauseMs = 150, fetchFn: typeof fetch = fetch, releases?: Map<string, string | null>): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  for (const [sym, cik] of ciks) {
    try {
      const res = await fetchFn(`https://data.sec.gov/submissions/CIK${cik}.json`, { headers: { 'User-Agent': EDGAR_UA } });
      const sub = res.ok ? ((await res.json()) as Submissions) : null;
      out.set(sym, sub ? latestReportFiling(sub) : null);
      if (releases) releases.set(sym, sub ? latestEarningsRelease(sub as any) : null);
    } catch {
      out.set(sym, null);
    }
    if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
  }
  return out;
}
