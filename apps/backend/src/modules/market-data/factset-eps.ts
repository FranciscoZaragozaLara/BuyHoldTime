import { inflateSync } from 'node:zlib';

// Reporte semanal «Earnings Insight» de FactSet (PDF público; casi siempre los viernes, a veces con una versión «A»
// corregida; sin reporte la semana de Thanksgiving). Es la fuente de SPX_FWD_EPS (EPS estimado a 12 meses del S&P 500)
// desde dic-2026: su nivel coincide con el de Yardeni (30-sep-2026: 402.7 vs 401.75) y no tiene el ruido de la fuente
// anterior, que dividía el P/E semanal de Birinyi (WSJ, calculado con un precio de días antes) entre el cierre del viernes.
//
// Del texto se leen:
//   «The forward 12-month P/E ratio for the S&P 500 is 17.5»
//   «Since the end of the third quarter (September 30), the price of the index has decreased by 3.2% while the forward
//    12-month EPS estimate has increased by 4.8%»
//   «… below the forward 12-month P/E ratio of 19.0 recorded at the end of the third quarter»
// EPS = cierre del S&P 500 al cierre del trimestre ÷ P/E de ese día × (1 + cambio del EPS). El ancla es fija en todo el
// trimestre y el cambio trae un decimal (±0.05%), así que la serie no salta de semana a semana. Control: el cierre previo
// al reporte (FactSet usa el del jueves) ÷ P/E de hoy debe dar lo mismo con 2% de tolerancia; si no, el reporte no se usa.
// Contenido con derechos de FactSet: dato interno (SPX_FWD_EPS no se sirve al público, ver backtesting/licensed-series.ts).

export const FACTSET_EI_BASE = 'https://advantage.factset.com/hubfs/Website/Resources%20Section/Research%20Desk/Earnings%20Insight/';

/** URLs posibles del reporte de una fecha (YYYY-MM-DD): primero la versión corregida «A». */
export function factsetReportUrls(date: string): string[] {
  const [y, m, d] = date.split('-');
  const stem = `${FACTSET_EI_BASE}EarningsInsight_${m}${d}${y.slice(2)}`;
  return [`${stem}A.pdf`, `${stem}.pdf`];
}

const unescapePdf = (s: string) =>
  s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, c: string) =>
    /^[0-7]+$/.test(c) ? String.fromCharCode(parseInt(c, 8)) : ({ n: '\n', r: '\r', t: '\t', b: '', f: '' } as Record<string, string>)[c] ?? c);

/** Texto de un PDF: descomprime los streams (FlateDecode) y junta las cadenas de los operadores Tj / TJ. */
export function pdfText(buf: Buffer): string {
  const raw = buf.toString('latin1'), out: string[] = [];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length, end = raw.indexOf('endstream', start);
    if (end < 0) break;
    re.lastIndex = end + 'endstream'.length; // sin esto, «endstream\n» cuenta como el inicio del siguiente stream
    let body: string;
    try { body = inflateSync(Buffer.from(raw.slice(start, end).replace(/\r?\n$/, ''), 'latin1')).toString('latin1'); } catch { continue; }
    for (const t of body.matchAll(/\[((?:\\.|[^\]\\])*)\]\s*TJ|\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
      out.push(t[1] != null ? [...t[1].matchAll(/\(((?:\\.|[^\\)])*)\)/g)].map((x) => unescapePdf(x[1])).join('') : unescapePdf(t[2]));
    }
    out.push('\n');
  }
  return out.join(' ');
}

const Q_END: Record<string, [number, number]> = { first: [3, 31], second: [6, 30], third: [9, 30], fourth: [12, 31] };

export type FactsetFwd = {
  /** P/E forward a 12 meses del reporte. */
  forwardPe: number;
  /** Cierre del trimestre de referencia (YYYY-MM-DD) y su P/E forward. */
  quarterEnd: string | null; quarterPe: number | null;
  /** % de cambio desde el cierre del trimestre: precio del índice y EPS estimado a 12 meses. */
  priceChange: number | null; epsChange: number | null;
};

/**
 * Cifras del texto del reporte. Las palabras y números del PDF vienen partidos en pedazos («thir d», «17 . 5»), así que
 * se busca sobre el texto sin espacios. reportDate (YYYY-MM-DD) ubica el año del cierre de trimestre citado.
 */
export function parseEarningsInsight(text: string, reportDate: string): FactsetFwd | null {
  const t = text.replace(/\s+/g, '').replace(/[‐-―­]/g, '-');
  const num = '(\\d+(?:\\.\\d+)?)';
  const pe = t.match(new RegExp(`Theforward12-?monthP/EratiofortheS&P500is${num}`, 'i'));
  if (!pe) return null;
  const since = t.match(new RegExp(`Sincetheendofthe(first|second|third|fourth)quarter\\([A-Za-z]+\\d{1,2}\\),thepriceoftheindexhas(in|de)creasedby${num}%whiletheforward12-?monthEPSestimatehas(in|de)creasedby${num}%`, 'i'));
  const qpe = t.match(new RegExp(`theforward12-?monthP/Eratioof${num}recordedattheendofthe(first|second|third|fourth)quarter`, 'i'));
  const qWord = (since?.[1] ?? qpe?.[2])?.toLowerCase();
  let quarterEnd: string | null = null;
  if (qWord) {
    const [qm, qd] = Q_END[qWord], ry = +reportDate.slice(0, 4), rm = +reportDate.slice(5, 7);
    quarterEnd = `${qm <= rm ? ry : ry - 1}-${String(qm).padStart(2, '0')}-${qd}`;
  }
  const sign = (w: string) => (w.toLowerCase() === 'de' ? -1 : 1);
  return {
    forwardPe: +pe[1], quarterEnd,
    quarterPe: qpe && (!since || qpe[2].toLowerCase() === since[1].toLowerCase()) ? +qpe[1] : null,
    priceChange: since ? sign(since[2]) * +since[3] : null,
    epsChange: since ? sign(since[4]) * +since[5] : null,
  };
}

/**
 * EPS estimado a 12 meses. closeAtQuarterEnd: cierre del S&P 500 en quarterEnd; closeBeforeReport: último cierre antes de
 * la fecha del reporte. Ancla del trimestre si hay datos; si no, cierre previo ÷ P/E. Lanza si los dos métodos difieren > 2%
 * (texto mal leído o formato nuevo): mejor no escribir que escribir un dato malo.
 */
export function fwdEpsFromFactset(f: FactsetFwd, closeAtQuarterEnd: number | null, closeBeforeReport: number | null): { eps: number; method: 'anchor' | 'direct'; gap: number | null } {
  const anchor = f.quarterPe && f.epsChange != null && closeAtQuarterEnd ? (closeAtQuarterEnd / f.quarterPe) * (1 + f.epsChange / 100) : null;
  const direct = closeBeforeReport ? closeBeforeReport / f.forwardPe : null;
  const gap = anchor != null && direct != null ? anchor / direct - 1 : null;
  if (gap != null && Math.abs(gap) > 0.02) throw new Error(`FactSet: ancla ${anchor!.toFixed(2)} vs cierre ÷ P/E ${direct!.toFixed(2)} (${(gap * 100).toFixed(1)}%)`);
  const eps = anchor ?? direct;
  if (eps == null) throw new Error('FactSet: sin precios para calcular el EPS');
  return { eps: Math.round(eps * 1e4) / 1e4, method: anchor != null ? 'anchor' : 'direct', gap };
}

/** Descarga el reporte de una fecha (versión «A» primero); null si no existe (404). */
export async function fetchFactsetReport(date: string, fetchFn: typeof fetch = fetch): Promise<{ url: string; pdf: Buffer } | null> {
  for (const url of factsetReportUrls(date)) {
    const res = await fetchFn(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (res.status === 404 || res.status === 403) continue;
    if (!res.ok) throw new Error(`FactSet HTTP ${res.status} (${url})`);
    if (!(res.headers.get('content-type') ?? '').includes('pdf')) continue;
    return { url, pdf: Buffer.from(await res.arrayBuffer()) };
  }
  return null;
}
