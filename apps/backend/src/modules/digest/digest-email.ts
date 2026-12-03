// Correo del resumen diario: BHT e indicadores, evolución anual, índices, top 5 por capitalización y top 5 de la
// sesión. Función pura (digest-email.spec.ts) sobre el sistema de diseño común (mail/email-theme.ts).
import {
  BHT_BAND_COLORS, BHT_BAND_LABELS, BHT_BAND_TEXT, BHT_CUTS, EMAIL, FONT, MONO, bhtBand, bhtBandIndex, changeArrow, changeColor, emailLayout, esc,
  fmtNum, fmtPct, tint, ui, type EmailLocale,
} from '../mail/email-theme';
import type { BhtMoment, SellMoment, DigestData, DigestStock, DigestInstrument, DigestPart, MonthRange } from './digest-data';
import type { BuyCase, RecentEvent, SellCase } from './digest-signals';

export type DigestRecipient = { name: string; ucits: boolean };
export type DigestLinks = { siteUrl: string; unsubscribeUrl?: string };

/** Nombres de los indicadores: mismos textos que el portal (messages → Home.parts). */
export const PART_LABELS: Record<EmailLocale, Record<string, string>> = {
  es: { CAPE: 'CAPE de Shiller', FWD: 'P/E estimado', RATIO: 'CAPE vs media 3 años', CPI: 'Inflación (CPI)', CORE: 'Inflación núcleo', Y2M: 'Bono 2 años', '30Y': 'Bono 30 años', MG: 'Margen / PIB', VIX: 'Volatilidad (VIX)', FG: 'Fear & Greed (CNN)', MS: 'Vivienda (inventario)', PIB: 'PIB real' },
  en: { CAPE: 'Shiller CAPE', FWD: 'Forward P/E', RATIO: 'CAPE vs 3-year mean', CPI: 'Inflation (CPI)', CORE: 'Core inflation', Y2M: '2-year Treasury', '30Y': '30-year Treasury', MG: 'Margin / GDP', VIX: 'Volatility (VIX)', FG: 'Fear & Greed (CNN)', MS: 'Housing (supply)', PIB: 'Real GDP' },
};
const PART_ICONS: Record<string, string> = { CAPE: '🏛️', FWD: '🔭', RATIO: '⚖️', CPI: '🛒', CORE: '🧺', Y2M: '💵', '30Y': '🏦', MG: '📉', VIX: '🌪️', FG: '😨', MS: '🏠', PIB: '🏭' };
const FWD_BAND_EN: Record<string, string> = { Barato: 'Cheap', Justo: 'Fair', Caro: 'Expensive', Elevado: 'Elevated', Extremo: 'Extreme' };

/** Régimen de tendencia: mismos nombres y colores que el portal (frontend/src/lib/trendRegime.ts). */
const TREND: Record<string, { color: string; arrow: string; es: string; en: string }> = {
  UPTREND: { color: EMAIL.favorable, arrow: '↗', es: 'Tendencia alcista', en: 'Uptrend' },
  PULLBACK: { color: EMAIL.caution, arrow: '↘', es: 'Corrección', en: 'Pullback' },
  REBOUND: { color: EMAIL.elevated, arrow: '↗', es: 'Rebote', en: 'Rebound' },
  DOWNTREND: { color: EMAIL.risk, arrow: '↘', es: 'Tendencia bajista', en: 'Downtrend' },
};

const PERCENT_KEYS = new Set(['CPI', 'CORE', 'Y2M', '30Y', 'MG', 'PIB']);

/** Valor legible del indicador (FWD: solo su banda, por licencia). */
export function partValue(p: DigestPart, locale: EmailLocale): string {
  if (p.key === 'FWD' || p.value == null) return p.band ? (locale === 'en' ? FWD_BAND_EN[p.band] ?? p.band : p.band) : '—';
  if (PERCENT_KEYS.has(p.key)) return `${fmtNum(p.value, locale, 2)}%`;
  if (p.key === 'RATIO') return `${fmtNum(p.value, locale, 2)}×`;
  if (p.key === 'MS') return `${fmtNum(p.value, locale, 1)} ${locale === 'es' ? 'meses' : 'months'}`;
  if (p.key === 'FG') return fmtNum(p.value, locale, 0);
  return fmtNum(p.value, locale, p.key === 'CAPE' ? 1 : 2);
}

const C = {
  es: {
    tagline: 'Resumen diario del mercado',
    greeting: (n: string) => `Buenos días, ${n}`,
    intro: 'Así cerró el mercado en la última sesión. Un vistazo de dos minutos para mantener la perspectiva de largo plazo.',
    bhtTitle: 'Termómetro BHT', bhtOf: '/100',
    vsYesterday: 'vs. sesión anterior', vsMonth: 'vs. hace un mes', trend: 'Tendencia del S&P 500',
    scale: '0 = riesgo mínimo · 100 = riesgo máximo',
    partsTitle: 'Indicadores del termómetro', colIndicator: 'Indicador', colValue: 'Valor', colScore: 'Puntaje', colWeight: 'Peso',
    bonuses: (hy: number, liq: number, oil: number) => `Ajustes: crédito HY ${sign(hy)} · liquidez ${sign(liq)} · petróleo ${sign(oil)}`,
    chartTitle: 'Evolución del BHT en el último año', chartNote: 'Cada barra va del BHT mínimo al máximo del mes; la línea marca el cierre (número de arriba). El último mes puede estar en curso.',
    legendRange: 'rango del mes (mín–máx)', legendClose: 'cierre', legendBuy: 'mejor compra', legendSell: 'mejor venta',
    best30: 'Mejor día para comprar según el BHT (30 días)', yearBuy: 'Mejor momento de compra según el BHT', yearSell: 'Mejor momento de venta según el BHT', since: 'desde entonces:', sellProtect: 'vender ahí te habría protegido de una caída de:', lowAt2: 'mínimo',
    months: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
    ctaTitle: '¿Qué conviene hacer con este BHT?',
    ctaBody: (v: string, band: string) => `Con el termómetro en ${v} (${band}), entra al portal para consultar la Estrategia del momento: qué sugiere esta banda, las escaleras de compra y venta y cómo se han comportado los instrumentos en situaciones parecidas.`,
    cta: 'Ver la Estrategia del momento',
    indicesTitle: 'Instrumentos principales', topCapTitle: 'Top 5 por capitalización', gainersTitle: 'Mayores alzas de la sesión',
    colSymbol: 'Instrumento', colPrice: 'Precio', colDay: 'Día', colM1: '1 mes', colYtd: 'Año', colCap: 'Cap.',
    ucits: 'Tu residencia fiscal no es EE. UU.: equivalentes UCITS — S&P 500: CSPX o VUAA · Nasdaq-100: CNDX · liquidez: IB01.',
    gainersNote: 'Entre las acciones que sigue el portal con capitalización mayor a 2,000 millones de USD.',
    reminder: 'Recuerda: un día no define una tendencia. La paciencia y la disciplina pesan más que cualquier sesión.',
    footer: 'Recibes este resumen porque aceptaste recibir alertas de mercado de BuyHoldTime. Contenido educativo e informativo; no es asesoría de inversión, financiera ni fiscal. Precios de cierre; pueden tener retraso o ajustes.',
    unsubscribe: 'Dejar de recibir este resumen',
    subject: (v: string, band: string, spx: string, d: string) => `📊 BHT ${v} · ${band} · S&P 500 ${spx} — Resumen del ${d}`,
    preheader: (v: string, band: string, trend: string) => `Termómetro en ${v} (${band}), ${trend}. Indicadores, evolución anual y las acciones del día.`,
    dateLocale: 'es-MX',
    d30Title: 'El BHT en los últimos 30 días',
    d30Note: 'BHT diario (escala 0–100). ▲ compra · ▼ venta de la escalera del BHT · ★ mejor día para comprar según el BHT.',
    noEvents: 'Sin señales de compra ni de venta en los últimos 30 días: la escalera sigue en espera.',
    route: { voo: 'S&P 500', qqq: 'Nasdaq-100' } as Record<string, string>,
    evBuy: 'Compra', evSell: 'Venta',
    sinceBuy: 'Desde la señal:', sinceSell: 'Vender evitó una caída de hasta:', lowAt: 'mínimo', nowVsSell: 'Hoy, frente al precio de venta:',
    pending: 'Aún sin resultado positivo: la señal sigue en curso.',
    bestTitle: 'Las señales del BHT en el último episodio',
    bestBuyTitle: 'La compra más cercana al mínimo',
    bestBuyLead: (date: string, bht: string, band: string, id: string, gap: string, bottom: string) => `El ${date}, con el BHT en ${bht} (${band}), la escalera disparó la compra ${id} a solo ${gap} del mínimo del episodio (${bottom}).`,
    bestBuyIf: 'Si hubieras comprado ese día, hoy llevarías:',
    exitIf: (id: string, date: string, bht: string, band: string) => `Y si hubieras vendido con la señal ${id} del ${date} (BHT ${bht}, ${band}), la venta más cercana al máximo del episodio, habrías logrado:`,
    noExit: (route: string) => `${route}: su escalera aún no da señal de venta en este episodio; la posición seguiría abierta.`,
    bestSellTitle: 'La venta más cercana al máximo',
    bestSellLead: (date: string, bht: string, band: string, id: string, gap: string, peak: string) => `El ${date}, con el BHT en ${bht} (${band}), la escalera disparó la venta ${id} a solo ${gap} del máximo del episodio (${peak}).`,
    bestSellIfRebuy: (id: string, date: string) => `Si hubieras vendido ese día y recomprado con la siguiente señal (${id}, ${date}), hubieras ganado frente a quedarte invertido:`,
    bestSellIfToday: 'Si hubieras vendido ese día, hoy llevarías esta ventaja frente a quedarte invertido:',
    ddTitle: 'Y hubieras reducido tu caída en este episodio:',
    ddHold: 'Manteniendo', ddSignal: 'Con la señal', ddFrom: (a: string, b: string) => `de ${a} a ${b}`,
    hypo: 'Resultados históricos e hipotéticos de las señales del BHT con precios de cierre (QQQ y TQQQ ajustados por dividendos). El S&P 500 sigue la escalera del S&P 500 y QQQ/TQQQ la del Nasdaq-100. Sin comisiones ni impuestos; no garantizan resultados futuros.',
  },
  en: {
    tagline: 'Daily market summary',
    greeting: (n: string) => `Good morning, ${n}`,
    intro: 'Here is how the market closed in the last session. A two-minute look to keep a long-term perspective.',
    bhtTitle: 'BHT Thermometer', bhtOf: '/100',
    vsYesterday: 'vs. previous session', vsMonth: 'vs. a month ago', trend: 'S&P 500 trend',
    scale: '0 = lowest risk · 100 = highest risk',
    partsTitle: 'Thermometer indicators', colIndicator: 'Indicator', colValue: 'Value', colScore: 'Score', colWeight: 'Weight',
    bonuses: (hy: number, liq: number, oil: number) => `Adjustments: HY credit ${sign(hy)} · liquidity ${sign(liq)} · oil ${sign(oil)}`,
    chartTitle: 'BHT over the last year', chartNote: 'Each bar spans the month’s lowest to highest BHT; the line marks the close (number on top). The last month may be in progress.',
    legendRange: 'monthly range (low–high)', legendClose: 'close', legendBuy: 'best buy', legendSell: 'best sell',
    best30: 'Best day to buy per the BHT (30 days)', yearBuy: 'Best time to buy per the BHT', yearSell: 'Best time to sell per the BHT', since: 'since then:', sellProtect: 'selling there would have protected you from a drop of:', lowAt2: 'low',
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    ctaTitle: 'What to do with this BHT?',
    ctaBody: (v: string, band: string) => `With the thermometer at ${v} (${band}), visit the portal to check the Strategy of the moment: what this band suggests, the buy and sell ladders and how instruments behaved in similar situations.`,
    cta: 'See the Strategy of the moment',
    indicesTitle: 'Main instruments', topCapTitle: 'Top 5 by market cap', gainersTitle: 'Top gainers of the session',
    colSymbol: 'Instrument', colPrice: 'Price', colDay: 'Day', colM1: '1 month', colYtd: 'YTD', colCap: 'Cap',
    ucits: 'Your tax residence is outside the US: UCITS equivalents — S&P 500: CSPX or VUAA · Nasdaq-100: CNDX · cash: IB01.',
    gainersNote: 'Among the stocks tracked by the portal with a market cap above USD 2 billion.',
    reminder: 'Remember: one day does not make a trend. Patience and discipline matter more than any single session.',
    footer: 'You receive this summary because you opted in to BuyHoldTime market alerts. Educational and informational content; not investment, financial or tax advice. Closing prices; they may be delayed or adjusted.',
    unsubscribe: 'Unsubscribe from this summary',
    subject: (v: string, band: string, spx: string, d: string) => `📊 BHT ${v} · ${band} · S&P 500 ${spx} — Summary for ${d}`,
    preheader: (v: string, band: string, trend: string) => `Thermometer at ${v} (${band}), ${trend}. Indicators, yearly chart and today's movers.`,
    dateLocale: 'en-US',
    d30Title: 'The BHT over the last 30 days',
    d30Note: 'Daily BHT (0–100 scale). ▲ buy · ▼ sell from the BHT ladder · ★ best day to buy per the BHT.',
    noEvents: 'No buy or sell signals in the last 30 days: the ladder is on standby.',
    route: { voo: 'S&P 500', qqq: 'Nasdaq-100' } as Record<string, string>,
    evBuy: 'Buy', evSell: 'Sell',
    sinceBuy: 'Since the signal:', sinceSell: 'Selling avoided a drop of up to:', lowAt: 'low', nowVsSell: 'Today, versus the sale price:',
    pending: 'No positive result yet: the signal is still playing out.',
    bestTitle: 'BHT signals in the last episode',
    bestBuyTitle: 'The buy closest to the bottom',
    bestBuyLead: (date: string, bht: string, band: string, id: string, gap: string, bottom: string) => `On ${date}, with the BHT at ${bht} (${band}), the ladder fired buy ${id} just ${gap} from the episode's low (${bottom}).`,
    bestBuyIf: 'Had you bought that day, today you would be up:',
    exitIf: (id: string, date: string, bht: string, band: string) => `And had you sold on signal ${id} on ${date} (BHT ${bht}, ${band}), the sell closest to the episode's peak, you would have made:`,
    noExit: (route: string) => `${route}: its ladder has not fired a sell in this episode yet; the position would still be open.`,
    bestSellTitle: 'The sell closest to the peak',
    bestSellLead: (date: string, bht: string, band: string, id: string, gap: string, peak: string) => `On ${date}, with the BHT at ${bht} (${band}), the ladder fired sell ${id} just ${gap} from the episode's high (${peak}).`,
    bestSellIfRebuy: (id: string, date: string) => `Had you sold that day and bought back on the next signal (${id}, ${date}), you would have gained versus staying invested:`,
    bestSellIfToday: 'Had you sold that day, today you would have this edge versus staying invested:',
    ddTitle: 'And you would have reduced your drawdown in this episode:',
    ddHold: 'Holding', ddSignal: 'With the signal', ddFrom: (a: string, b: string) => `from ${a} to ${b}`,
    hypo: 'Historical, hypothetical results of the BHT signals using closing prices (QQQ and TQQQ adjusted for dividends). The S&P 500 follows the S&P 500 ladder and QQQ/TQQQ the Nasdaq-100 ladder. No fees or taxes; not a guarantee of future results.',
  },
} as const;

const symLabel = (s: string) => (s === '^GSPC' ? 'S&P 500' : s);
const fmtDay = (d: string, locale: EmailLocale, long = false) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString(C[locale].dateLocale, long ? { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' } : { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const absPct = (v: number, locale: EmailLocale) => `${fmtNum(Math.abs(v), locale, 1)}%`;

/** Barras diarias del BHT (30 días) con marcas de compra ▲ y venta ▼ sobre cada día con señal. */
function dailyChart(rows: { date: string; value: number }[], events: RecentEvent[], locale: EmailLocale, bestDay?: string): string {
  const H = 90;
  const byDay = new Map<string, RecentEvent[]>();
  for (const e of events) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  const marks = rows.map((r) => {
    const ev = byDay.get(r.date) ?? [];
    const html = ev.map((e) => `<span style="color:${e.kind === 'buy' ? EMAIL.favorable : EMAIL.risk}">${e.kind === 'buy' ? '▲' : '▼'}</span>`).join('')
      + (r.date === bestDay ? `<span style="color:${EMAIL.favorable}">★</span>` : '');
    return html ? `<td align="center" valign="bottom" style="font-size:11px;line-height:11px">${html}</td>` : '<td></td>';
  }).join('');
  const bars = rows.map((r, i) => {
    const h = Math.max(3, Math.round((r.value / 100) * H));
    const label = i === rows.length - 1 || byDay.has(r.date) || r.date === bestDay ? `<p style="margin:0 0 2px;${FONT};font-size:9px;font-weight:700;color:${r.date === bestDay ? EMAIL.favorableText : EMAIL.text}">${Math.round(r.value)}</p>` : '';
    return `<td align="center" valign="bottom" style="padding:0 1px">${label}<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td height="${h}" style="height:${h}px;background:${bhtBand(r.value, locale).color};border-radius:2px 2px 0 0;font-size:0;line-height:0">&nbsp;</td></tr></table></td>`;
  }).join('');
  const step = Math.max(1, Math.ceil(rows.length / 5));
  // Etiqueta cada `step` días y el último; se omite la que queda a menos de medio paso del último (se encimaban).
  const dates = rows.map((r, i) => (i % step === 0 && rows.length - 1 - i >= step / 2) || i === rows.length - 1
    ? `<td align="center" style="padding:5px 0 0;${FONT};font-size:9px;color:${EMAIL.muted};border-top:1px solid ${EMAIL.line};white-space:nowrap">${esc(new Date(`${r.date}T12:00:00Z`).toLocaleDateString(C[locale].dateLocale, { day: 'numeric', month: 'short', timeZone: 'UTC' }))}</td>`
    : `<td style="border-top:1px solid ${EMAIL.line}"></td>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr style="height:16px">${marks}</tr><tr style="height:${H + 14}px">${bars}</tr><tr>${dates}</tr></table>`;
}

function recentList(events: RecentEvent[], locale: EmailLocale): string {
  const c = C[locale];
  if (!events.length) return ui.small(`⏸️ ${c.noEvents}`, `font-size:13px;color:${EMAIL.text}`);
  return events.map((e) => {
    const buy = e.kind === 'buy';
    const head = `${buy ? '🟢' : '🔴'} <strong>${esc(buy ? c.evBuy : c.evSell)} ${esc(e.id)}</strong> · ${esc(c.route[e.route])} · ${esc(fmtDay(e.date, locale))}${e.bht != null ? ` · BHT ${esc(fmtNum(e.bht, locale, 1))}` : ''}`;
    const day = (d?: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(c.dateLocale, { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
    const out = !e.outcomes.length
      ? `<span style="color:${EMAIL.muted}">${esc(c.pending)}</span>`
      : buy
        ? `${esc(c.sinceBuy)} ${e.outcomes.map((o) => `<strong style="color:${EMAIL.favorableText}">${esc(symLabel(o.symbol))} +${esc(fmtNum(o.pct, locale, 2))}%</strong>`).join(' · ')}`
        // Venta: caída evitada hasta el mínimo posterior (con su fecha) y, aparte, dónde está hoy el precio.
        : `${esc(c.sinceSell)} ${e.outcomes.map((o) => `<strong style="color:${EMAIL.favorableText}">${esc(symLabel(o.symbol))} −${esc(fmtNum(o.pct, locale, 1))}%</strong> <span style="color:${EMAIL.muted}">(${esc(c.lowAt)} ${esc(day(o.lowDate))})</span>`).join(' · ')}`
          + `<br><span style="font-size:12px;color:${EMAIL.muted}">${esc(c.nowVsSell)} ${e.outcomes.map((o) => `<span style="color:${changeColor(-o.now)}">${esc(symLabel(o.symbol))} ${esc(fmtPct(o.now, locale, 1))}</span>`).join(' · ')}</span>`;
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0;border-left:3px solid ${buy ? EMAIL.favorable : EMAIL.risk};background:${buy ? EMAIL.favorableSoft : EMAIL.riskSoft};border-radius:0 8px 8px 0"><tr><td style="padding:10px 12px;${FONT};font-size:13px;line-height:1.55;color:${EMAIL.ink}">${head}<br>${out}</td></tr></table>`;
  }).join('');
}

/** Agrupa casos de rutas distintas con la misma fecha y tranche (p. ej. T0 del 4-abr en S&P 500 y Nasdaq-100). */
function mergeCases<T extends { date: string; id: string }>(cases: T[]): T[][] {
  const m = new Map<string, T[]>();
  for (const k of cases) m.set(`${k.date}|${k.id}`, [...(m.get(`${k.date}|${k.id}`) ?? []), k]);
  return [...m.values()];
}

function bestBuyHtml(cases: BuyCase[], locale: EmailLocale): { html: string; text: string[] } {
  const c = C[locale];
  const blocks = mergeCases(cases).map((g) => {
    const k = g[0];
    const bht = k.bht != null ? fmtNum(k.bht, locale, 1) : '—';
    const lead = c.bestBuyLead(fmtDay(k.date, locale, true), bht, k.bht != null ? bhtBand(k.bht, locale).label : '—', k.id, absPct(k.fromBottomPct, locale), fmtDay(k.bottomDate, locale));
    const rows = g.flatMap((x) => x.rows);
    const tiles = rows.map((r) => ({ label: symLabel(r.symbol), value: fmtPct(r.ret, locale, 1), color: changeColor(r.ret), note: `${fmtNum(r.price, locale, 2)} → ${fmtNum(r.today, locale, 2)}` }));
    // Ciclo completo: vender en la señal más cercana al máximo del episodio siguiente (por ruta; agrupadas por señal).
    const exits = mergeCases(g.flatMap((x) => (x.exit ? [x.exit] : [])));
    const open = g.filter((x) => !x.exit);
    const exitHtml = exits.map((eg) => {
      const e = eg[0];
      const er = eg.flatMap((x) => x.rows);
      const ebht = e.bht != null ? fmtNum(e.bht, locale, 1) : '—';
      const lead2 = c.exitIf(e.id, fmtDay(e.date, locale), ebht, e.bht != null ? bhtBand(e.bht, locale).label : '—');
      return {
        html: `<p style="margin:14px 0 6px;${FONT};font-size:14px;font-weight:700;color:${EMAIL.ink}">🎯 ${esc(lead2)}</p>${ui.stats(er.map((r) => ({ label: symLabel(r.symbol), value: fmtPct(r.ret, locale, 1), color: changeColor(r.ret), note: `${fmtNum(r.entry, locale, 2)} → ${fmtNum(r.exit, locale, 2)}` })))}`,
        text: `${lead2} ${er.map((r) => `${symLabel(r.symbol)} ${fmtPct(r.ret, locale, 1)}`).join(' · ')}`,
      };
    });
    const openNote = exits.length && open.length ? open.map((x) => c.noExit(c.route[x.route])) : [];
    return {
      html: `${ui.p(lead, 'font-size:14px')}<p style="margin:0 0 6px;${FONT};font-size:14px;font-weight:700;color:${EMAIL.ink}">${esc(c.bestBuyIf)}</p>${ui.stats(tiles)}`
        + exitHtml.map((x) => x.html).join('') + openNote.map((n) => ui.small(n)).join(''),
      text: [lead, `${c.bestBuyIf} ${rows.map((r) => `${symLabel(r.symbol)} ${fmtPct(r.ret, locale, 1)}`).join(' · ')}`, ...exitHtml.map((x) => x.text), ...openNote],
    };
  });
  return { html: blocks.map((b) => b.html).join(`<div style="height:12px"></div>`), text: blocks.flatMap((b) => b.text) };
}

function bestSellHtml(cases: SellCase[], locale: EmailLocale): { html: string; text: string[] } {
  const c = C[locale];
  const blocks = mergeCases(cases).map((g) => {
    const k = g[0];
    const bht = k.bht != null ? fmtNum(k.bht, locale, 1) : '—';
    const lead = c.bestSellLead(fmtDay(k.date, locale, true), bht, k.bht != null ? bhtBand(k.bht, locale).label : '—', k.id, absPct(k.fromPeakPct, locale), fmtDay(k.peakDate, locale));
    const ifTxt = k.rebuy ? c.bestSellIfRebuy(k.rebuy.id, fmtDay(k.rebuy.date, locale)) : c.bestSellIfToday;
    const rows = g.flatMap((x) => x.rows);
    const tiles = rows.map((r) => ({ label: symLabel(r.symbol), value: fmtPct(r.gain, locale, 1), color: changeColor(r.gain), note: `${fmtNum(r.price, locale, 2)}` }));
    const ddRows = rows.map((r) => `<tr>${ui.td(`<strong>${esc(symLabel(r.symbol))}</strong>`)}
${ui.td(`<span style="color:${EMAIL.riskText};font-weight:700">${esc(fmtPct(r.holdDD, locale, 1))}</span>`, 'right')}
${ui.td('→', 'center', `color:${EMAIL.faint}`)}
${ui.td(`<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${EMAIL.favorableSoft};color:${EMAIL.favorableText};font-weight:800">${esc(fmtPct(r.sellDD, locale, 1))}</span>`, 'right')}</tr>`).join('');
    const ddTable = ui.table(ui.th('') + ui.th(c.ddHold, 'right') + ui.th('', 'center') + ui.th(c.ddSignal, 'right'), ddRows);
    return {
      html: `${ui.p(lead, 'font-size:14px')}<p style="margin:0 0 6px;${FONT};font-size:14px;font-weight:700;color:${EMAIL.ink}">${esc(ifTxt)}</p>${ui.stats(tiles)}
<p style="margin:14px 0 6px;${FONT};font-size:14px;font-weight:700;color:${EMAIL.ink}">📉 ${esc(c.ddTitle)}</p>${ddTable}`,
      text: [lead, `${ifTxt} ${rows.map((r) => `${symLabel(r.symbol)} ${fmtPct(r.gain, locale, 1)}`).join(' · ')}`,
        `${c.ddTitle} ${rows.map((r) => `${symLabel(r.symbol)} ${c.ddFrom(fmtPct(r.holdDD, locale, 1), fmtPct(r.sellDD, locale, 1))}`).join(' · ')}`],
    };
  });
  return { html: blocks.map((b) => b.html).join(`<div style="height:14px;border-top:1px dashed ${EMAIL.line};margin-top:14px"></div>`), text: blocks.flatMap((b) => b.text) };
}

function sign(n: number) { return n > 0 ? `+${n}` : n < 0 ? `${n}` : '0'; }

const fmtCap = (v: number | null, locale: EmailLocale) =>
  v == null ? '—' : v >= 1e12 ? `${fmtNum(v / 1e12, locale, 2)} T` : `${fmtNum(v / 1e9, locale, 0)} B`;

/** Barra horizontal de las 5 bandas con un marcador en el valor. */
function bandGauge(value: number): string {
  const widths = [BHT_CUTS[0], BHT_CUTS[1] - BHT_CUTS[0], BHT_CUTS[2] - BHT_CUTS[1], BHT_CUTS[3] - BHT_CUTS[2], 100 - BHT_CUTS[3]];
  const pos = Math.min(97, Math.max(1, Math.round(value)));
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="${pos}%" style="font-size:0;line-height:0">&nbsp;</td><td style="${FONT};font-size:14px;line-height:14px;color:${EMAIL.ink}">▼</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:2px"><tr>${widths.map((w, i) => `<td width="${w}%" style="height:10px;background:${BHT_BAND_COLORS[i]};font-size:0;line-height:0;${i === 0 ? 'border-radius:5px 0 0 5px;' : ''}${i === 4 ? 'border-radius:0 5px 5px 0;' : ''}">&nbsp;</td>`).join('')}</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:4px"><tr><td style="${MONO};font-size:10px;color:${EMAIL.faint}">0</td><td align="center" style="${MONO};font-size:10px;color:${EMAIL.faint}">50</td><td align="right" style="${MONO};font-size:10px;color:${EMAIL.faint}">100</td></tr></table>`;
}

/** Mini barra del puntaje (0–100) con el color de su banda. */
function scoreBar(score: number): string {
  const w = Math.min(100, Math.max(3, Math.round(score)));
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${EMAIL.line};border-radius:4px"><tr><td width="${w}%" style="height:8px;background:${BHT_BAND_COLORS[bhtBand(score, 'es').index]};border-radius:4px;font-size:0;line-height:0">&nbsp;</td><td style="font-size:0;line-height:0">&nbsp;</td></tr></table>`;
}

const bandText = (v: number) => BHT_BAND_TEXT[bhtBandIndex(v)];
/** Fila de altura fija para gráficas de barras (`label`: la celda lleva un texto pequeño en lugar de estar vacía). */
const cell = (h: number, style: string, inner = '&nbsp;', label = false) =>
  `<tr><td height="${h}" style="height:${h}px;${style};${label ? 'font-size:9px;line-height:11px' : 'font-size:0;line-height:0'}">${inner}</td></tr>`;

/**
 * Rango mensual del BHT: barra del mínimo al máximo del mes (parte superior con el color de la banda del máximo, inferior
 * con el de la banda del mínimo) y una línea gruesa en el cierre; eje ajustado al rango del año. 🟢/🔴 = mes del BHT más
 * bajo (mejor momento de compra) y más alto (de venta) del año.
 */
function monthlyRangeChart(rows: MonthRange[], year: DigestData['year'], locale: EmailLocale): string {
  const c = C[locale];
  const lo = Math.max(0, Math.floor((Math.min(...rows.map((r) => r.min)) - 3) / 10) * 10);
  const hi = Math.min(100, Math.ceil((Math.max(...rows.map((r) => r.max)) + 3) / 10) * 10);
  const H = 140, k = H / (hi - lo), PAD = 13;
  const y = (v: number) => Math.round((hi - v) * k);
  const buyM = year?.buy.date.slice(0, 7), sellM = year?.sell?.date.slice(0, 7);
  const small = (v: number) => `<span style="${FONT};font-size:9px;line-height:11px;color:${EMAIL.muted}">${Math.round(v)}</span>`;
  const icons = rows.map((r) => (r.month === buyM || r.month === sellM ? `<td align="center" style="font-size:13px;line-height:14px">${r.month === buyM ? '🟢' : ''}${r.month === sellM ? '🔴' : ''}</td>` : '<td></td>')).join('');
  const closes = rows.map((r) => `<td align="center" style="padding:0 0 2px;${FONT};font-size:11px;font-weight:800;color:${bandText(r.close)}">${Math.round(r.close)}</td>`).join('');
  const cols = rows.map((r) => {
    const yMax = y(r.max), yClose = y(r.close), yMin = y(r.min), total = y(lo);
    const top = Math.max(0, yClose - yMax - 2), bottom = Math.max(0, yMin - yClose - 2);
    const bar = [
      cell(yMax + PAD, 'vertical-align:bottom;text-align:center', small(r.max), true),
      top ? cell(top, `background:${tint(bhtBand(r.max, locale).color, 0.45)};border-radius:4px 4px 0 0`) : '',
      cell(4, `background:${bhtBand(r.close, locale).color};border-radius:2px`),
      bottom ? cell(bottom, `background:${tint(bhtBand(r.min, locale).color, 0.45)};border-radius:0 0 4px 4px`) : '',
      cell(Math.max(0, total - yMin) + PAD, 'vertical-align:top;text-align:center', small(r.min), true),
    ].join('');
    return `<td align="center" valign="top" style="padding:0 3px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${bar}</table></td>`;
  }).join('');
  const labels = rows.map((r) => `<td align="center" style="padding:5px 0 0;${FONT};font-size:10px;color:${EMAIL.muted};border-top:1px solid ${EMAIL.line}">${esc(c.months[Number(r.month.slice(5, 7)) - 1])}</td>`).join('');
  const dot = (color: string, label: string) => `<span style="display:inline-block;margin:0 10px 4px 0;${FONT};font-size:11px;color:${EMAIL.text}"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${color};vertical-align:middle"></span>&nbsp;${esc(label)}</span>`;
  const legend = BHT_BAND_LABELS[locale].map((l, i) => dot(BHT_BAND_COLORS[i], l)).join('')
    + `<br><span style="${FONT};font-size:11px;color:${EMAIL.text}"><span style="display:inline-block;width:8px;height:14px;background:${tint(BHT_BAND_COLORS[2], 0.45)};vertical-align:middle;border-radius:2px"></span>&nbsp;${esc(c.legendRange)} &nbsp; <span style="display:inline-block;width:14px;height:4px;background:${BHT_BAND_COLORS[2]};vertical-align:middle"></span>&nbsp;${esc(c.legendClose)} &nbsp; 🟢 ${esc(c.legendBuy)}${year?.sell ? ` &nbsp; 🔴 ${esc(c.legendSell)}` : ''}</span>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed">
<tr style="height:18px"><td width="22"></td>${icons}</tr><tr><td width="22"></td>${closes}</tr>
<tr><td width="22" valign="top" style="padding-top:${PAD - 5}px;${MONO};font-size:9px;color:${EMAIL.faint}">${hi}</td>${cols}</tr>
<tr><td width="22" style="${MONO};font-size:9px;color:${EMAIL.faint}">${lo}</td>${labels}</tr></table>
<p style="margin:10px 0 0">${legend}</p>`;
}

/** Línea de un momento del BHT (fecha, valor, banda) y lo que hizo cada instrumento desde entonces. */
function momentLine(icon: string, title: string, m: BhtMoment, locale: EmailLocale, margin = '8px 0 0'): string {
  const c = C[locale];
  const since = m.since.map((s) => `<strong style="color:${changeColor(s.pct)}">${esc(symLabel(s.symbol))} ${esc(fmtPct(s.pct, locale, 1))}</strong>`).join(' · ');
  return `<p style="margin:${margin};${FONT};font-size:13px;line-height:1.6;color:${EMAIL.ink}">${icon} <strong>${esc(title)}:</strong> ${esc(fmtDay(m.date, locale))} · BHT <strong style="color:${bandText(m.value)}">${esc(fmtNum(m.value, locale, 1))}</strong> (${esc(bhtBand(m.value, locale).label)})${since ? ` — ${esc(c.since)} ${since}` : ''}</p>`;
}
/** Mejor momento de venta: caída de la que habría protegido vender ahí (al mínimo del siguiente episodio). */
function sellMomentLine(title: string, m: SellMoment, locale: EmailLocale): string {
  const c = C[locale];
  const prot = m.protection.map((s) => `<strong style="color:${EMAIL.favorableText}">${esc(symLabel(s.symbol))} −${esc(fmtNum(s.pct, locale, 1))}%</strong>${s.lowDate ? ` <span style="color:${EMAIL.muted}">(${esc(c.lowAt2)} ${esc(fmtDay(s.lowDate, locale))})</span>` : ''}`).join(' · ');
  return `<p style="margin:8px 0 0;${FONT};font-size:13px;line-height:1.6;color:${EMAIL.ink}">🔴 <strong>${esc(title)}:</strong> ${esc(fmtDay(m.date, locale))} · BHT <strong style="color:${bandText(m.value)}">${esc(fmtNum(m.value, locale, 1))}</strong> (${esc(bhtBand(m.value, locale).label)}) — ${esc(c.sellProtect)} ${prot}</p>`;
}
const sellMomentText = (title: string, m: SellMoment, locale: EmailLocale) =>
  `${title}: ${fmtDay(m.date, locale)} · BHT ${fmtNum(m.value, locale, 1)} — ${C[locale].sellProtect} ${m.protection.map((s) => `${symLabel(s.symbol)} −${fmtNum(s.pct, locale, 1)}%${s.lowDate ? ` (${C[locale].lowAt2} ${fmtDay(s.lowDate, locale)})` : ''}`).join(' · ')}`;
const momentText = (title: string, m: BhtMoment, locale: EmailLocale) =>
  `${title}: ${fmtDay(m.date, locale)} · BHT ${fmtNum(m.value, locale, 1)} — ${C[locale].since} ${m.since.map((s) => `${symLabel(s.symbol)} ${fmtPct(s.pct, locale, 1)}`).join(' · ')}`;

function instrumentRow(s: DigestInstrument | DigestStock, locale: EmailLocale, withCap = false): string {
  const label = s.symbol === '^GSPC' ? 'S&P 500' : s.symbol;
  const name = s.name && s.name !== s.symbol && s.name !== label ? `<br><span style="font-size:11px;font-weight:400;color:${EMAIL.muted}">${esc(s.name.length > 28 ? s.name.slice(0, 27) + '…' : s.name)}</span>` : '';
  return `<tr>${ui.td(`<strong>${esc(label)}</strong>${name}`)}
${withCap ? ui.td(esc(fmtCap((s as DigestStock).cap ?? null, locale)), 'right', `color:${EMAIL.muted};white-space:nowrap`) : ''}
${ui.td(esc(fmtNum(s.close, locale, 2)), 'right', `${MONO};white-space:nowrap`)}
${ui.pctCell(s.day, locale)}<td class="hide-sm" align="right" style="padding:9px 8px;${FONT};font-size:13px;color:${changeColor(s.m1)};white-space:nowrap;border-bottom:1px solid ${EMAIL.line}">${fmtPct(s.m1, locale)}</td>
<td align="right" style="padding:9px 8px;${FONT};font-size:13px;color:${changeColor(s.ytd)};white-space:nowrap;border-bottom:1px solid ${EMAIL.line}">${fmtPct(s.ytd, locale)}</td></tr>`;
}

function perfTable(rows: (DigestInstrument | DigestStock)[], locale: EmailLocale, withCap = false): string {
  const c = C[locale];
  const head = ui.th(c.colSymbol) + (withCap ? ui.th(c.colCap, 'right') : '') + ui.th(c.colPrice, 'right') + ui.th(c.colDay, 'right')
    + `<th class="hide-sm" align="right" style="padding:8px;${FONT};font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:${EMAIL.muted};border-bottom:2px solid ${EMAIL.line}">${esc(c.colM1)}</th>` + ui.th(c.colYtd, 'right');
  return ui.table(head, rows.map((r) => instrumentRow(r, locale, withCap)).join(''));
}

const MEDALS = ['🥇', '🥈', '🥉', '4', '5'];

function gainersTable(rows: DigestStock[], locale: EmailLocale): string {
  const c = C[locale];
  const head = ui.th('') + ui.th(c.colSymbol) + ui.th(c.colPrice, 'right') + ui.th(c.colDay, 'right') + ui.th(c.colCap, 'right');
  const body = rows.map((s, i) => `<tr>${ui.td(`<span style="font-size:${i < 3 ? 16 : 12}px;${i >= 3 ? `color:${EMAIL.muted};font-weight:700` : ''}">${MEDALS[i]}</span>`, 'center', 'width:28px')}
${ui.td(`<strong>${esc(s.symbol)}</strong>${s.name && s.name !== s.symbol ? `<br><span style="font-size:11px;color:${EMAIL.muted}">${esc(s.name.length > 30 ? s.name.slice(0, 29) + '…' : s.name)}</span>` : ''}`)}
${ui.td(esc(fmtNum(s.close, locale, 2)), 'right', `${MONO};white-space:nowrap`)}
<td align="right" style="padding:9px 8px;border-bottom:1px solid ${EMAIL.line}"><span style="display:inline-block;padding:3px 9px;border-radius:999px;background:${EMAIL.favorableSoft};${FONT};font-size:13px;font-weight:800;color:${EMAIL.favorableText};white-space:nowrap">${changeArrow(s.day)}${fmtPct(s.day, locale)}</span></td>
${ui.td(esc(fmtCap(s.cap, locale)), 'right', `color:${EMAIL.muted};white-space:nowrap`)}</tr>`).join('');
  return ui.table(head, body);
}

/** Correo del resumen diario (asunto, texto y HTML). */
export function digestEmail(d: DigestData, who: DigestRecipient, locale: EmailLocale, links: DigestLinks): { subject: string; text: string; html: string } {
  const c = C[locale];
  const home = `${links.siteUrl.replace(/\/$/, '')}/${locale}`;
  const v = d.bht.value;
  const vTxt = fmtNum(v, locale, 1);
  const band = bhtBand(v, locale);
  const trend = d.bht.trend ? TREND[d.bht.trend] : null;
  const trendName = trend ? trend[locale] : '—';
  const dChange = d.bht.prev != null ? v - d.bht.prev : null;
  const mChange = d.bht.monthAgo != null ? v - d.bht.monthAgo : null;
  const spx = d.indices.find((i) => i.symbol === '^GSPC');
  const dateObj = new Date(`${d.date}T12:00:00Z`);
  const longDate = dateObj.toLocaleDateString(c.dateLocale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const shortDate = dateObj.toLocaleDateString(c.dateLocale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const kicker = longDate.charAt(0).toUpperCase() + longDate.slice(1);
  const ptsDelta = (x: number | null) => (x == null ? '—' : `${x > 0 ? '▲ +' : x < 0 ? '▼ ' : ''}${fmtNum(x, locale, 1)} pts`);
  // Para el BHT, subir es más riesgo: el color sigue la lectura del mercado (sube = precaución/riesgo).
  const ptsColor = (x: number | null) => (x == null || x === 0 ? EMAIL.muted : x > 0 ? EMAIL.riskText : EMAIL.favorableText);

  const subject = c.subject(vTxt, band.label, fmtPct(spx?.day, locale), shortDate);
  const buyBest = bestBuyHtml(d.signals.buy, locale);
  const sellBest = bestSellHtml(d.signals.sell, locale);
  const recentText = d.signals.recent.length
    ? d.signals.recent.map((e) => `  ${e.kind === 'buy' ? c.evBuy : c.evSell} ${e.id} · ${c.route[e.route]} · ${fmtDay(e.date, locale)}${e.bht != null ? ` · BHT ${fmtNum(e.bht, locale, 1)}` : ''}` +
        (!e.outcomes.length ? ` — ${c.pending}`
          : e.kind === 'buy' ? ` — ${c.sinceBuy} ${e.outcomes.map((o) => `${symLabel(o.symbol)} +${fmtNum(o.pct, locale, 2)}%`).join(' · ')}`
          : ` — ${c.sinceSell} ${e.outcomes.map((o) => `${symLabel(o.symbol)} −${fmtNum(o.pct, locale, 1)}% (${c.lowAt} ${o.lowDate ? fmtDay(o.lowDate, locale) : ''})`).join(' · ')}; ${c.nowVsSell} ${e.outcomes.map((o) => `${symLabel(o.symbol)} ${fmtPct(o.now, locale, 1)}`).join(' · ')}`))
    : [`  ${c.noEvents}`];

  // ---------- Texto plano ----------
  const line = (s: DigestInstrument | DigestStock) => `  ${s.symbol.replace('^GSPC', 'S&P 500').padEnd(8)} ${fmtNum(s.close, locale, 2).padStart(10)}  ${c.colDay} ${fmtPct(s.day, locale)}  ${c.colM1} ${fmtPct(s.m1, locale)}  ${c.colYtd} ${fmtPct(s.ytd, locale)}`;
  const text = [
    c.greeting(who.name), '', c.intro, '',
    `${c.bhtTitle}: ${vTxt}${c.bhtOf} · ${band.label} · ${c.trend}: ${trendName}`,
    `${c.vsYesterday}: ${ptsDelta(dChange)} · ${c.vsMonth}: ${ptsDelta(mChange)}`, '',
    `${c.d30Title}:`, '  ' + d.bht30.map((r) => Math.round(r.value)).join(' '), ...(d.best30 ? [`  ★ ${momentText(c.best30, d.best30, locale)}`] : []), ...recentText, '',
    `${c.partsTitle}:`, ...d.bht.parts.map((p) => `  ${PART_LABELS[locale][p.key] ?? p.key}: ${partValue(p, locale)} · ${c.colScore} ${Math.round(p.score)} · ${c.colWeight} ${p.weight}`),
    `  ${c.bonuses(d.bht.hyBonus, d.bht.liqBonus, d.bht.oilBonus)}`, '',
    `${c.chartTitle}:`, '  ' + d.bhtMonthly.map((m) => `${c.months[Number(m.month.slice(5, 7)) - 1]} ${Math.round(m.min)}–${Math.round(m.max)} (${c.legendClose} ${Math.round(m.close)})`).join(' · '),
    ...(d.year ? [`  ${momentText(c.yearBuy, d.year.buy, locale)}`, ...(d.year.sell ? [`  ${sellMomentText(c.yearSell, d.year.sell, locale)}`] : [])] : []), '',
    ...(buyBest.text.length || sellBest.text.length ? [`— ${c.bestTitle} —`,
      ...(buyBest.text.length ? [`${c.bestBuyTitle}:`, ...buyBest.text, ''] : []),
      ...(sellBest.text.length ? [`${c.bestSellTitle}:`, ...sellBest.text, ''] : []), `(${c.hypo})`, ''] : []),
    c.ctaTitle, c.ctaBody(vTxt, band.label), `${c.cta}: ${home}`, '',
    `${c.indicesTitle}:`, ...d.indices.map(line), ...(who.ucits ? [`  ${c.ucits}`] : []), '',
    `${c.topCapTitle}:`, ...d.topCap.map(line), '',
    `${c.gainersTitle}:`, ...d.gainers.map((s, i) => `  ${i + 1}. ${s.symbol} ${fmtNum(s.close, locale, 2)} ${fmtPct(s.day, locale)}`), '',
    c.reminder, '', c.footer, ...(links.unsubscribeUrl ? [`${c.unsubscribe}: ${links.unsubscribeUrl}`] : []),
  ].join('\n');

  // ---------- HTML ----------
  const bhtCard = ui.card(`
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td valign="top">
<p style="margin:0 0 4px;${FONT};font-size:12px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;color:${EMAIL.accentDark}">🌡️ ${esc(c.bhtTitle)}</p>
<p style="margin:0;${FONT};line-height:1"><span style="font-size:52px;font-weight:800;color:${EMAIL.ink};letter-spacing:-1px">${esc(vTxt)}</span><span style="font-size:18px;color:${EMAIL.faint}">${c.bhtOf}</span></p>
<p style="margin:10px 0 0">${ui.badge(band.label, band.color, band.index === 2 ? EMAIL.ink : '#ffffff')}${trend ? `&nbsp;${ui.badgeOutline(`${trend.arrow} ${trendName}`, trend.color)}` : ''}</p>
</td>
<td valign="top" align="right" style="${FONT};font-size:12px;color:${EMAIL.muted};white-space:nowrap">
<p style="margin:4px 0 2px">${esc(c.vsYesterday)}</p><p style="margin:0 0 10px;font-size:15px;font-weight:700;color:${ptsColor(dChange)}">${esc(ptsDelta(dChange))}</p>
<p style="margin:0 0 2px">${esc(c.vsMonth)}</p><p style="margin:0;font-size:15px;font-weight:700;color:${ptsColor(mChange)}">${esc(ptsDelta(mChange))}</p>
</td></tr></table>
<div style="margin-top:16px">${bandGauge(v)}</div>
${ui.small(c.scale)}`, { bg: '#ffffff', border: EMAIL.line, pad: '20px 22px', accentLeft: band.color });

  const partsRows = d.bht.parts.map((p) => `<tr>
${ui.td(`<span style="font-size:15px">${PART_ICONS[p.key] ?? '•'}</span>&nbsp; ${esc(PART_LABELS[locale][p.key] ?? p.key)}`, 'left', 'white-space:nowrap')}
${ui.td(esc(partValue(p, locale)), 'right', `${MONO};white-space:nowrap;color:${EMAIL.text}`)}
<td style="padding:9px 8px;border-bottom:1px solid ${EMAIL.line};width:34%">${scoreBar(p.score)}</td>
${ui.td(`<strong style="color:${bhtBand(p.score, locale).index >= 3 ? EMAIL.riskText : bhtBand(p.score, locale).index <= 1 ? EMAIL.favorableText : EMAIL.cautionText}">${Math.round(p.score)}</strong>`, 'right')}
<td class="hide-sm" align="right" style="padding:9px 8px;${FONT};font-size:12px;color:${EMAIL.muted};border-bottom:1px solid ${EMAIL.line}">${p.weight}</td></tr>`).join('');
  const partsHead = ui.th(c.colIndicator) + ui.th(c.colValue, 'right') + ui.th(c.colScore) + ui.th('', 'right')
    + `<th class="hide-sm" align="right" style="padding:8px;${FONT};font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:${EMAIL.muted};border-bottom:2px solid ${EMAIL.line}">${esc(c.colWeight)}</th>`;

  const body = [
    ui.section(`${ui.h1(c.greeting(who.name))}${ui.p(c.intro)}`, '28px 32px 4px'),
    ui.section(bhtCard, '8px 32px 8px'),
    d.bht30.length ? ui.section(`${ui.h2(c.d30Title, '📆')}${ui.card(dailyChart(d.bht30, d.signals.recent, locale, d.best30?.date), { bg: '#ffffff' })}${ui.small(c.d30Note)}${d.best30 ? ui.card(momentLine('★', c.best30, d.best30, locale, '0'), { bg: EMAIL.favorableSoft, border: '#a7f3d0', pad: '10px 12px' }) : ''}${recentList(d.signals.recent, locale)}`) : '',
    ui.section(`${ui.h2(c.partsTitle, '🧭')}${ui.table(partsHead, partsRows)}${ui.small(c.bonuses(d.bht.hyBonus, d.bht.liqBonus, d.bht.oilBonus))}`),
    d.bhtMonthly.length ? ui.section(`${ui.h2(c.chartTitle, '📅')}${ui.card(`${monthlyRangeChart(d.bhtMonthly, d.year, locale)}${d.year ? momentLine('🟢', c.yearBuy, d.year.buy, locale) + (d.year.sell ? sellMomentLine(c.yearSell, d.year.sell, locale) : '') : ''}`, { bg: '#ffffff' })}${ui.small(c.chartNote)}`) : '',
    buyBest.html || sellBest.html ? ui.section(`${ui.h2(c.bestTitle, '🔔')}
${buyBest.html ? ui.card(`<p style="margin:0 0 10px;${FONT};font-size:15px;font-weight:800;color:${EMAIL.favorableText}">🟢 ${esc(c.bestBuyTitle)}</p>${buyBest.html}`, { bg: EMAIL.favorableSoft, border: '#a7f3d0', accentLeft: EMAIL.favorable, pad: '18px 18px' }) : ''}
${buyBest.html && sellBest.html ? '<div style="height:12px"></div>' : ''}
${sellBest.html ? ui.card(`<p style="margin:0 0 10px;${FONT};font-size:15px;font-weight:800;color:${EMAIL.riskText}">🔴 ${esc(c.bestSellTitle)}</p>${sellBest.html}`, { bg: '#fff7ed', border: '#fed7aa', accentLeft: EMAIL.elevated, pad: '18px 18px' }) : ''}
${ui.small(c.hypo)}`) : '',
    ui.section(ui.card(`${ui.h2(c.ctaTitle, '🎯')}${ui.p(c.ctaBody(vTxt, band.label), 'font-size:14px')}${ui.button(c.cta, home)}`, { bg: EMAIL.accentSoft, border: EMAIL.accentLine, pad: '20px 22px' }), '16px 32px 8px'),
    ui.section(`${ui.h2(c.indicesTitle, '📈')}${perfTable(d.indices, locale)}${who.ucits ? ui.small(`🌍 ${c.ucits}`, `color:${EMAIL.accentText}`) : ''}`),
    d.topCap.length ? ui.section(`${ui.h2(c.topCapTitle, '🏆')}${perfTable(d.topCap, locale, true)}`) : '',
    d.gainers.length ? ui.section(`${ui.h2(c.gainersTitle, '🚀')}${gainersTable(d.gainers, locale)}${ui.small(c.gainersNote)}`) : '',
    ui.section(ui.card(`<p style="margin:0;${FONT};font-size:13px;line-height:1.6;color:${EMAIL.cautionText}">⏳ ${esc(c.reminder)}</p>`, { bg: EMAIL.cautionSoft, border: EMAIL.cautionSoft, pad: '14px 16px' }), '16px 32px 24px'),
  ].join('\n');

  const html = emailLayout({
    locale, title: subject, preheader: c.preheader(vTxt, band.label, trendName), tagline: c.tagline, kicker,
    body, footerText: c.footer, siteUrl: links.siteUrl, homeUrl: home,
    unsubscribe: links.unsubscribeUrl ? { url: links.unsubscribeUrl, label: c.unsubscribe } : undefined,
  });
  return { subject, text, html };
}
