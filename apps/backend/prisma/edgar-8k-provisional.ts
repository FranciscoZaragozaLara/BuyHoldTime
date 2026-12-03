/**
 * Datos provisionales del comunicado de resultados (8-K, Item 2.02, anexo EX-99.1) mientras la SEC aún no tiene el
 * 10-Q/10-K del trimestre (NVDA: resultados el 17-nov-2026, 10-Q semanas después). Solo para el top 20 por capitalización.
 * El anexo no trae XBRL: se lee la tabla del estado de resultados (escala «In millions/thousands», primera columna =
 * trimestre actual). Se valida contra el trimestre anterior y se guarda con `provisional: true` y fuente 'EDGAR-8K';
 * cuando llega el 10-Q, el dato oficial del mismo trimestre lo reemplaza (el sync reconstruye la lista desde EDGAR).
 * Funciones puras + la consulta a la SEC (edgar-8k-provisional.spec.ts).
 */
import { SEC_UA } from './edgar-xbrl-instance';

/** Cuántas empresas (por capitalización) reciben el trimestre provisional del 8-K. */
export const PROVISIONAL_TOP_N = 20;

export type ReleaseFigures = { quarterEnd: string | null; revenue: number | null; netIncome: number | null; epsDiluted: number | null };

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const decode = (s: string) => s.replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#8212;|&mdash;|&#8211;|&ndash;/gi, '—').replace(/&#\d+;|&\w+;/g, ' ');
const text = (h: string) => decode(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Número de una celda: «115,844», «$ 2.70», «(1,234)» → −1234; null si no es número. */
export function cellNumber(s: string): number | null {
  const t = s.replace(/[$\s]/g, '');
  if (!/\d/.test(t)) return null;
  const neg = /^\(.*\)$/.test(t) || /^[-−–]/.test(t);
  const n = Number(t.replace(/[(),−–-]/g, ''));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** Fecha de cierre del trimestre citada en el comunicado («quarter ended October 26, 2026»). */
export function quarterEndFrom(txt: string): string | null {
  const m = txt.match(/(?:three months|quarter|fiscal quarter|quarterly period)\s+ended\s+([A-Za-z]{3,9})\.?\s+(\d{1,2}),\s+(\d{4})/i);
  if (!m) return null;
  const mo = MONTHS[m[1].slice(0, m[1].toLowerCase().startsWith('sept') ? 4 : 3).toLowerCase()];
  return mo ? `${m[3]}-${String(mo).padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
}

/**
 * Columna del trimestre actual: 0 si el encabezado lista primero el año más reciente («2026 2025», NVDA, MSFT, AAPL) o 1
 * si lista primero el anterior («2025 2026», GOOGL, AMZN). Se miran los dos primeros años tras «… ended».
 */
export function currentColumn(tableText: string): number {
  const m = tableText.match(/(?:three months|quarter|thirteen weeks)\s+ended([\s\S]{0,240})/i);
  const years = (m?.[1].match(/\b(?:19|20)\d{2}\b/g) ?? []).map(Number);
  return years.length >= 2 && years[0] < years[1] ? 1 : 0;
}

const REVENUE = /^(total\s+)?(net\s+)?(revenues?|sales|net sales)(,?\s*net)?$/i;
const NET_INCOME = /^net (income|earnings)( \(loss\))?( attributable to [\w\s.,&'-]+)?$/i;
const DILUTED = /^(diluted|diluted (earnings|net income|net earnings)( \(loss\))? per (common )?share|(earnings|net income) per (common )?share\s*[-–—:]?\s*diluted)$/i;

/** Ingresos, utilidad neta (en unidades) y EPS diluido del estado de resultados del comunicado; null donde no se encuentra. */
export function parseEarningsRelease(html: string): ReleaseFigures {
  const quarterEnd = quarterEndFrom(text(html));
  const tables: { tbl: string; own: string; before: string }[] = [];
  let pos = 0;
  for (const tbl of html.match(/<table[\s\S]*?<\/table>/gi) ?? []) {
    const at = html.indexOf(tbl, pos);
    pos = at + tbl.length;
    tables.push({ tbl, own: text(tbl.slice(0, 1500)), before: text(html.slice(Math.max(0, at - 600), at)) });
  }
  // Escala: la de la propia tabla o, si no la trae, la mención MÁS CERCANA antes de ella (otra tabla previa no cuenta).
  // En la tabla cuenta la PRIMERA mención («In millions, except … shares, which are reflected in thousands», AAPL); antes de
  // la tabla, la más cercana.
  const scaleOf = (t: { own: string; before: string }) => {
    const val = (m?: string) => (m === 'millions' ? 1e6 : m === 'thousands' ? 1e3 : m === 'billions' ? 1e9 : null);
    const all = (s: string) => [...s.matchAll(/in (millions|thousands|billions)/gi)].map((m) => m[1].toLowerCase());
    // Antes de la tabla: el último paréntesis que empieza con «(In …» y su primera escala; si no hay, la última mención.
    const paren = [...t.before.matchAll(/\(\s*in (millions|thousands|billions)/gi)].map((m) => m[1].toLowerCase()).pop();
    return val(all(t.own)[0]) ?? val(paren) ?? val(all(t.before).pop());
  };
  // Primero el estado de resultados («Three Months Ended», cifras exactas); las tablas de resumen («$115.8» en miles de
  // millones) solo si no hay otra.
  const isStatement = (t: { own: string; before: string }) => /(three months|quarter|thirteen weeks)\s+ended/i.test(t.own) && scaleOf(t) !== 1e9;
  for (const t of [...tables.filter(isStatement), ...tables.filter((x) => !isStatement(x))]) {
    const { tbl } = t;
    const scale = scaleOf(t);
    if (!scale) continue;
    const col = currentColumn(text(tbl));
    let revenue: number | null = null, netIncome: number | null = null, eps: number | null = null;
    for (const row of tbl.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
      const cells = (row.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) ?? []).map(text).filter((c) => c && c !== '$');
      if (cells.length < 2) continue;
      const label = cells[0].replace(/[:\s]+$/, '');
      const numCells = cells.slice(1).filter((c) => cellNumber(c) != null);
      const v = numCells[col] != null ? cellNumber(numCells[col]) : null;
      if (v == null) continue;
      if (revenue == null && REVENUE.test(label)) revenue = v * scale;
      else if (netIncome == null && NET_INCOME.test(label)) netIncome = v * scale;
      else if (eps == null && DILUTED.test(label) && Math.abs(v) < 1000 && /\./.test(numCells[col])) eps = v;
    }
    if (revenue != null && eps != null) return { quarterEnd, revenue, netIncome, epsDiluted: eps };
  }
  return { quarterEnd, revenue: null, netIncome: null, epsDiluted: null };
}

export type PrevQuarter = { revenue?: number | null; netIncome?: number | null; eps?: number | null };

/** ¿Las cifras son creíbles frente al trimestre anterior? Evita guardar una escala o una columna equivocada. */
export function plausible(f: ReleaseFigures, prev: PrevQuarter | null | undefined): boolean {
  if (f.revenue == null || f.epsDiluted == null || f.revenue <= 0 || !Number.isFinite(f.epsDiluted)) return false;
  if (!prev?.revenue || prev.revenue <= 0) return true;
  const r = f.revenue / prev.revenue;
  if (r < 0.4 || r > 2.5) return false;
  // Acciones implícitas (utilidad ÷ EPS) parecidas a las del trimestre anterior: detecta EPS de otra fila o columna.
  if (f.netIncome && prev.netIncome && prev.eps && Math.abs(f.epsDiluted) > 0.05 && Math.abs(prev.eps) > 0.05) {
    const s = (f.netIncome / f.epsDiluted) / (prev.netIncome / prev.eps);
    if (!(s > 0.7 && s < 1.3)) return false;
  }
  return true;
}

/** Trimestre fiscal siguiente (Q3 FY2027 → Q4 FY2027 → Q1 FY2028). */
export function nextFiscalQuarter(period: string, fiscalYear: string): { period: string; fiscalYear: string } {
  const q = Number(period.replace(/\D/g, '')) || 4;
  return q >= 4 ? { period: 'Q1', fiscalYear: String(Number(fiscalYear) + 1) } : { period: `Q${q + 1}`, fiscalYear };
}

/** Último 8-K de resultados (Item 2.02) de las submissions, si se presentó después de `after` y no hay un 10-Q/10-K posterior. */
export function earningsReleaseAfter(sub: any, after: string): { accn: string; filed: string } | null {
  const r = sub?.filings?.recent;
  if (!r?.form) return null;
  let rel: { accn: string; filed: string } | null = null, periodic = false;
  r.form.forEach((f: string, i: number) => {
    const filed = r.filingDate[i];
    if (filed <= after) return;
    if (['10-Q', '10-K', '10-Q/A', '10-K/A'].includes(f) && (r.reportDate?.[i] ?? '') > after) periodic = true;
    if (f === '8-K' && String(r.items?.[i] ?? '').split(',').map((s: string) => s.trim()).includes('2.02') && (!rel || filed > rel.filed)) rel = { accn: r.accessionNumber[i], filed };
  });
  return periodic ? null : rel;
}

/** Anexo del comunicado (EX-99.1) en el índice HTML de la presentación. */
export function exhibitFromIndex(indexHtml: string): string | null {
  for (const row of indexHtml.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    if (!/>\s*EX-99(\.0?1)?\s*</i.test(row)) continue;
    const href = row.match(/href="([^"]+\.htm[l]?)"/i)?.[1];
    if (href) return href.replace(/^\/ix\?doc=/, '');
  }
  return null;
}

export type ProvisionalQuarter = { date: string; revenue: number; netIncome: number | null; eps: number; accn: string; filed: string };

const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

/**
 * Comunicados alrededor del último trimestre guardado: `current` = el de un trimestre nuevo (presentado > 75 días después
 * del cierre guardado, sin 10-Q/10-K posterior); `previous` = el del trimestre ya guardado (presentado entre su cierre y
 * esos 75 días), que sirve para validar el lector con el dato oficial.
 */
export function releasesAround(sub: any, lastEnd: string): { current: { accn: string; filed: string } | null; previous: { accn: string; filed: string } | null } {
  const after = addDays(lastEnd, 75);
  const r = sub?.filings?.recent;
  let previous: { accn: string; filed: string } | null = null;
  r?.form?.forEach((f: string, i: number) => {
    const filed = r.filingDate[i];
    if (f === '8-K' && filed > lastEnd && filed <= after && String(r.items?.[i] ?? '').split(',').map((s: string) => s.trim()).includes('2.02') && (!previous || filed > previous.filed)) previous = { accn: r.accessionNumber[i], filed };
  });
  return { current: earningsReleaseAfter(sub, after), previous };
}

/** ¿El lector reproduce el trimestre oficial? Ingresos ±1% y EPS ±max(0.02, 1%). */
export function matchesStored(f: ReleaseFigures, stored: PrevQuarter): boolean {
  if (f.revenue == null || f.epsDiluted == null || !stored.revenue || stored.eps == null) return false;
  return Math.abs(f.revenue / stored.revenue - 1) <= 0.01 && Math.abs(f.epsDiluted - stored.eps) <= Math.max(0.02, Math.abs(stored.eps) * 0.01);
}

/**
 * Comunicado de un trimestre posterior a `lastEnd`, solo si el lector reproduce antes el comunicado del trimestre ya
 * guardado (`prev`, con su 10-Q): así cada empresa se valida con su propio formato y una tabla que no se entiende
 * (columnas, etiquetas, anexos distintos) nunca produce un dato falso; esa empresa espera su 10-Q.
 */
export async function provisionalQuarter(cik: string, lastEnd: string, prev: PrevQuarter | null, fetchFn: typeof fetch = fetch): Promise<{ quarter: ProvisionalQuarter | null; reason: string }> {
  const get = (url: string) => fetchFn(url, { headers: { 'User-Agent': SEC_UA } });
  const sub = await (await get(`https://data.sec.gov/submissions/CIK${cik}.json`)).json();
  const rel = releasesAround(sub, lastEnd);
  if (!rel.current) return { quarter: null, reason: 'sin comunicado de un trimestre nuevo' };
  if (!rel.previous || !prev) return { quarter: null, reason: 'sin comunicado del trimestre anterior para validar' };
  const read = async (accn: string) => {
    const base = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accn.replace(/-/g, '')}`;
    const ex = exhibitFromIndex(await (await get(`${base}/${accn}-index.htm`)).text());
    if (!ex) return null;
    return parseEarningsRelease(await (await get(ex.startsWith('/') ? `https://www.sec.gov${ex}` : `${base}/${ex}`)).text());
  };
  const before = await read(rel.previous.accn);
  if (!before || !matchesStored(before, prev)) return { quarter: null, reason: 'el lector no reproduce el trimestre anterior (formato no reconocido)' };
  const f = await read(rel.current.accn);
  if (!f) return { quarter: null, reason: 'sin anexo EX-99' };
  // Fecha: la citada si cae a ±12 días de la esperada (último cierre + 91 días); si no, la esperada.
  const expected = addDays(lastEnd, 91);
  const date = f.quarterEnd && Math.abs(Date.parse(f.quarterEnd) - Date.parse(expected)) <= 12 * 864e5 ? f.quarterEnd : expected;
  if (date <= addDays(lastEnd, 45) || !plausible(f, prev)) return { quarter: null, reason: 'cifras no creíbles frente al trimestre anterior' };
  return { quarter: { date, revenue: f.revenue!, netIncome: f.netIncome, eps: f.epsDiluted!, accn: rel.current.accn, filed: rel.current.filed }, reason: 'ok' };
}

/** «5.1T» / «220B» → número (para elegir el top por capitalización). */
export function capValue(s: string | null | undefined): number {
  const m = String(s ?? '').trim().toUpperCase().match(/^([\d.]+)\s*([KMBT]?)$/);
  return m ? Number(m[1]) * ({ '': 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 } as Record<string, number>)[m[2]] : 0;
}
