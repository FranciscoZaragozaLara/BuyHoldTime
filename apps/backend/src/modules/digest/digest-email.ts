// Correo del resumen diario: BHT e indicadores, evolución anual, índices, top 5 por capitalización y top 5 de la
// sesión. Función pura (digest-email.spec.ts) sobre el sistema de diseño común (mail/email-theme.ts).
import {
  BHT_BAND_COLORS, BHT_BAND_LABELS, BHT_CUTS, EMAIL, FONT, MONO, bhtBand, changeArrow, changeColor, emailLayout, esc,
  fmtNum, fmtPct, ui, type EmailLocale,
} from '../mail/email-theme';
import type { DigestData, DigestStock, DigestInstrument, DigestPart } from './digest-data';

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
    chartTitle: 'Evolución del BHT en el último año', chartNote: 'Promedio mensual del BHT (escala 0–100); el último mes puede estar en curso.',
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
    chartTitle: 'BHT over the last year', chartNote: 'Monthly average of the BHT (0–100 scale); the last month may be in progress.',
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
  },
} as const;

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

/** Gráfica de barras verticales del promedio mensual del BHT (escala 0–100, color de su banda). */
function monthlyChart(rows: { month: string; value: number }[], locale: EmailLocale): string {
  const c = C[locale];
  const H = 120;
  const cols = rows.map((r) => {
    const h = Math.max(4, Math.round((r.value / 100) * H));
    return `<td align="center" valign="bottom" style="padding:0 2px">
<p style="margin:0 0 3px;${FONT};font-size:10px;font-weight:700;color:${EMAIL.text}">${Math.round(r.value)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td height="${h}" style="height:${h}px;background:${bhtBand(r.value, locale).color};border-radius:4px 4px 0 0;font-size:0;line-height:0">&nbsp;</td></tr></table></td>`;
  }).join('');
  const labels = rows.map((r) => `<td align="center" style="padding:5px 0 0;${FONT};font-size:10px;color:${EMAIL.muted};border-top:1px solid ${EMAIL.line}">${esc(c.months[Number(r.month.slice(5, 7)) - 1])}</td>`).join('');
  const legend = BHT_BAND_LABELS[locale].map((l, i) => `<span style="display:inline-block;margin:0 10px 4px 0;${FONT};font-size:11px;color:${EMAIL.text}"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${BHT_BAND_COLORS[i]};vertical-align:middle"></span>&nbsp;${esc(l)}</span>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr style="height:${H + 18}px">${cols}</tr><tr>${labels}</tr></table>
<p style="margin:10px 0 0">${legend}</p>`;
}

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

  // ---------- Texto plano ----------
  const line = (s: DigestInstrument | DigestStock) => `  ${s.symbol.replace('^GSPC', 'S&P 500').padEnd(8)} ${fmtNum(s.close, locale, 2).padStart(10)}  ${c.colDay} ${fmtPct(s.day, locale)}  ${c.colM1} ${fmtPct(s.m1, locale)}  ${c.colYtd} ${fmtPct(s.ytd, locale)}`;
  const text = [
    c.greeting(who.name), '', c.intro, '',
    `${c.bhtTitle}: ${vTxt}${c.bhtOf} · ${band.label} · ${c.trend}: ${trendName}`,
    `${c.vsYesterday}: ${ptsDelta(dChange)} · ${c.vsMonth}: ${ptsDelta(mChange)}`, '',
    `${c.partsTitle}:`, ...d.bht.parts.map((p) => `  ${PART_LABELS[locale][p.key] ?? p.key}: ${partValue(p, locale)} · ${c.colScore} ${Math.round(p.score)} · ${c.colWeight} ${p.weight}`),
    `  ${c.bonuses(d.bht.hyBonus, d.bht.liqBonus, d.bht.oilBonus)}`, '',
    `${c.chartTitle}:`, '  ' + d.bhtMonthly.map((m) => `${c.months[Number(m.month.slice(5, 7)) - 1]} ${Math.round(m.value)}`).join(' · '), '',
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
    ui.section(`${ui.h2(c.partsTitle, '🧭')}${ui.table(partsHead, partsRows)}${ui.small(c.bonuses(d.bht.hyBonus, d.bht.liqBonus, d.bht.oilBonus))}`),
    d.bhtMonthly.length ? ui.section(`${ui.h2(c.chartTitle, '📅')}${ui.card(monthlyChart(d.bhtMonthly, locale), { bg: '#ffffff' })}${ui.small(c.chartNote)}`) : '',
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
