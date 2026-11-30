// Tarjeta de un aviso de las escaleras (compra, venta, red de seguridad o aviso cercano) y sus formatos: correo HTML
// (estilos en línea y tablas, para que se vea bien en Gmail/Outlook/Apple Mail, con versión de texto) y Telegram (HTML
// de Telegram: b, i, code, pre, a). Funciones puras; los datos los junta signal-alerts.service.ts.

export type Tone = 'buy' | 'sell' | 'net' | 'near0' | 'near1' | 'regime' | 'band' | 'switch';
export type InstrumentRow = { name: string; price: number | null; dd: number | null; athDate: string | null; ath: number | null; /** Índice (sin $). */ index?: boolean };
/** Días mínimos para que un promedio de la matriz no se marque como muestra pequeña (el sitio atenúa las celdas con
 *  menos de 60 días). */
export const SMALL_SAMPLE = 60;
export type MatrixStat = { avg12m: number | null; pos12m: number | null; avgMdd: number | null; n: number };
/** Celda de la matriz para un instrumento: toda su historia (desde `since`) y los últimos 5 años. */
export type MatrixRow = { name: string; since: string | null; all: MatrixStat | null; y5: MatrixStat | null };

export interface AlertCard {
  tone: Tone;
  /** «COMPRA T2», «VENTA V5», «RED DE SEGURIDAD», «AVISO · CERCA DE T1», «CAMBIO DE RÉGIMEN»… */
  badge: string;
  title: string;
  route: string;
  date: string;
  /** Frase principal: qué pasó y qué propone el modelo. */
  lead: string;
  /** Datos de la acción (tramo, mezcla, % vendido…). */
  facts: Array<{ label: string; value: string }>;
  instruments: InstrumentRow[];
  /** trend: régimen del S&P 500 («Corrección»); trendRule: su regla (SMA 50 / SMA 200); routeSma: posición del
   *  instrumento de la ruta contra sus medias; trendRead: lectura de la tendencia para esta acción. */
  bht: { value: number | null; band: string; trend: string | null; trendRule?: string | null; routeSma?: string | null; trendRead: string | null; asOf?: string | null };
  /** y5Range: días que entran a «últimos 5 años» (p. ej. «nov 2021 – nov 2025»). */
  /** note: advertencia cuando el instrumento de la ruta no comparte la tendencia del S&P 500 que usa la matriz. */
  matrix: { header: string; rows: MatrixRow[]; y5Range?: string | null; note?: string | null } | null;
  /** Episodio de caída (compras) o ciclo de venta. */
  episode: { title: string; rows: Array<{ label: string; value: string }> } | null;
  rule: string;
  missing?: string[];
  caution?: string;
  live?: boolean;
  link?: string | null;
}

const TONE: Record<Tone, { color: string; soft: string; emoji: string }> = {
  buy: { color: '#16a34a', soft: '#dcfce7', emoji: '🟢' },
  sell: { color: '#dc2626', soft: '#fee2e2', emoji: '🔴' },
  net: { color: '#2563eb', soft: '#dbeafe', emoji: '🔵' },
  near0: { color: '#9333ea', soft: '#f3e8ff', emoji: '🟣' },
  near1: { color: '#d97706', soft: '#fef3c7', emoji: '🟡' },
  regime: { color: '#0e7490', soft: '#cffafe', emoji: '🧭' },
  band: { color: '#4f46e5', soft: '#e0e7ff', emoji: '🌡️' },
  switch: { color: '#c026d3', soft: '#fae8ff', emoji: '🔀' },
};
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const DISCLAIMER = 'Lectura de un modelo estadístico con fines educativos: no considera tu situación personal, puede equivocarse y no es una recomendación de inversión. Rendimientos pasados no garantizan resultados futuros.';

export const fmtDate = (d: string | null | undefined) => {
  if (!d) return '—';
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return `${day} ${MONTHS[m - 1]} ${y}`;
};
export const money = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const level = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const priceOf = (r: InstrumentRow, v: number | null) => (r.index ? level(v) : money(v));
export const pct = (v: number | null | undefined, d = 1, sign = true) => (v == null || !Number.isFinite(v) ? '—' : `${sign && v > 0 ? '+' : ''}${v.toFixed(d)}%`);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ddColor = (v: number | null) => (v == null ? '#475569' : v <= -20 ? '#b91c1c' : v <= -10 ? '#c2410c' : v < 0 ? '#a16207' : '#15803d');
const retColor = (v: number | null) => (v == null ? '#475569' : v >= 0 ? '#15803d' : '#b91c1c');

export function subjectOf(c: AlertCard, label: string): string {
  return `${TONE[c.tone].emoji} ${label}: ${c.badge} · ${c.title} — ${c.route.split(' (')[0]} · ${fmtDate(c.date)}`;
}

// ── Correo ────────────────────────────────────────────────────────────────────────────────────────────────────────
export function renderEmailHtml(c: AlertCard, label: string): string {
  const t = TONE[c.tone];
  const section = (title: string, body: string) => `
    <tr><td style="padding:20px 28px 0 28px;">
      <div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#64748b;font-weight:700;margin-bottom:8px;">${esc(title)}</div>
      ${body}
    </td></tr>`;
  const th = (s: string, align = 'left') => `<th style="text-align:${align};font-size:11px;color:#64748b;font-weight:600;padding:6px 8px;border-bottom:1px solid #e2e8f0;">${esc(s)}</th>`;
  const td = (s: string, align = 'left', color = '#0f172a', bold = false) => `<td style="text-align:${align};font-size:14px;color:${color};padding:8px;border-bottom:1px solid #f1f5f9;${bold ? 'font-weight:700;' : ''}">${s}</td>`;

  const facts = c.facts.length ? `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:16px;"><tr>
      ${c.facts.map((f) => `<td valign="top" style="padding:0 6px 0 0;"><div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;">
        <div style="font-size:11px;color:#64748b;">${esc(f.label)}</div><div style="font-size:16px;font-weight:700;color:#0f172a;margin-top:2px;">${esc(f.value)}</div></div></td>`).join('')}
    </tr></table>` : '';

  const instruments = section('Mercado en ese momento', `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      <tr>${th('Instrumento')}${th('Precio', 'right')}${th('Caída desde su máximo', 'right')}${th('Máximo', 'right')}</tr>
      ${c.instruments.map((r) => `<tr>${td(esc(r.name), 'left', '#0f172a', true)}${td(priceOf(r, r.price), 'right')}${td(pct(r.dd), 'right', ddColor(r.dd), true)}${td(`${priceOf(r, r.ath)}<br><span style="font-size:11px;color:#94a3b8;">${fmtDate(r.athDate)}</span>`, 'right', '#475569')}</tr>`).join('')}
    </table>${c.live ? '<div style="font-size:11px;color:#94a3b8;margin-top:6px;">Cotizaciones en vivo antes del cierre (parciales).</div>' : ''}`);

  const pill = (s: string, bold = false) => `<span style="display:inline-block;background:#f1f5f9;border-radius:999px;padding:4px 10px;font-size:13px;${bold ? 'font-weight:700;color:#0f172a;' : 'color:#334155;'}margin:0 4px 4px 0;">${s}</span>`;
  const bht = section('BHT Index y tendencia', `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
      <td width="110" valign="top"><div style="font-size:40px;font-weight:800;color:#0f172a;line-height:1;">${c.bht.value != null ? c.bht.value.toFixed(1) : '—'}</div><div style="font-size:11px;color:#94a3b8;">de 100${c.bht.asOf ? ` · al ${fmtDate(c.bht.asOf)}` : ''}</div></td>
      <td valign="top">${pill(esc(c.bht.band), true)}${c.bht.trend ? pill(`S&amp;P 500: <b>${esc(c.bht.trend)}</b>`) : ''}
        ${c.bht.trendRule ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">S&amp;P 500 ${esc(c.bht.trendRule)}</div>` : ''}
        ${c.bht.routeSma ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">${esc(c.bht.routeSma)}</div>` : ''}
        ${c.bht.trendRead ? `<div style="font-size:13px;color:#334155;margin-top:8px;line-height:1.45;">${esc(c.bht.trendRead)}</div>` : ''}</td>
    </tr></table>`);

  const statCells = (x: MatrixStat | null) => !x || !x.n
    ? `<td colspan="4" style="text-align:right;font-size:13px;color:#94a3b8;padding:8px;border-bottom:1px solid #f1f5f9;">sin días con esta combinación</td>`
    : `${td(pct(x.avg12m), 'right', retColor(x.avg12m), true)}${td(x.pos12m != null ? `${x.pos12m.toFixed(0)}%` : '—', 'right')}${td(pct(x.avgMdd), 'right', ddColor(x.avgMdd))}${td(`${x.n.toLocaleString('en-US')}${x.n < SMALL_SAMPLE ? '<br><span style="font-size:10px;color:#b45309;">muestra pequeña</span>' : ''}`, 'right', '#64748b')}`;
  const matrix = c.matrix && c.matrix.rows.length ? section('Qué suele pasar en los siguientes 12 meses', `
    <div style="font-size:13px;color:#475569;margin-bottom:6px;">${esc(c.matrix.header)}</div>
    ${c.matrix.note ? `<div style="font-size:12px;color:#92400e;background:#fffbeb;border-radius:6px;padding:6px 10px;margin-bottom:6px;line-height:1.45;">${esc(c.matrix.note)}</div>` : ''}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      <tr>${th('')}${th('Periodo')}${th('Rend. promedio', 'right')}${th('Positivo', 'right')}${th('Caída máx.', 'right')}${th('Días', 'right')}</tr>
      ${c.matrix.rows.map((r) => `<tr><td rowspan="2" valign="top" style="font-size:14px;font-weight:700;color:#0f172a;padding:8px;border-bottom:1px solid #e2e8f0;">${esc(r.name)}</td>${td(`Desde ${r.since ?? '—'}`, 'left', '#475569')}${statCells(r.all)}</tr>
      <tr>${td('Últimos 5 años', 'left', '#475569')}${statCells(r.y5)}</tr>`).join('')}
    </table>
    <div style="font-size:11px;color:#94a3b8;margin-top:6px;line-height:1.5;">Rendimiento promedio del instrumento 12 meses después de cada día con la misma banda del BHT y la misma tendencia del S&amp;P 500; «Positivo»: % de esos días que terminaron arriba; «Caída máx.»: peor caída promedio dentro de esos 12 meses.${c.matrix.y5Range ? ` Últimos 5 años: días de ${esc(c.matrix.y5Range)} (los últimos 12 meses aún no tienen resultado).` : ''}</div>`) : '';

  const episode = c.episode ? section(c.episode.title, `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
      ${c.episode.rows.map((r) => `<tr><td style="font-size:13px;color:#64748b;padding:5px 0;border-bottom:1px solid #f1f5f9;">${esc(r.label)}</td><td style="font-size:14px;color:#0f172a;font-weight:600;text-align:right;padding:5px 0;border-bottom:1px solid #f1f5f9;">${esc(r.value)}</td></tr>`).join('')}
    </table>`) : '';

  const why = section('Por qué se activó', `
    <div style="font-size:14px;color:#334155;line-height:1.5;">${esc(c.rule)}</div>
    ${c.missing?.length ? `<div style="font-size:14px;color:#334155;margin-top:8px;"><b>Falta:</b> ${esc(c.missing.join(' · '))}</div>` : ''}
    ${c.caution ? `<div style="background:${t.soft};border-left:4px solid ${t.color};border-radius:6px;padding:10px 12px;margin-top:10px;font-size:13px;color:#334155;line-height:1.5;">${esc(c.caution)}</div>` : ''}`);

  const cta = c.link ? `
    <tr><td style="padding:22px 28px 0 28px;"><a href="${esc(c.link)}" style="display:inline-block;background:${t.color};color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 18px;border-radius:10px;">Ver en BuyHoldTime →</a></td></tr>` : '';

  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.badge)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;">${esc(c.lead)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f9;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(15,23,42,.08);">
  <tr><td style="background:#0f172a;padding:16px 28px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
      <td style="color:#ffffff;font-size:16px;font-weight:800;">📈 ${esc(label)}</td>
      <td align="right" style="color:#94a3b8;font-size:12px;">${fmtDate(c.date)}</td>
    </tr></table>
  </td></tr>
  <tr><td style="height:5px;background:${t.color};"></td></tr>
  <tr><td style="padding:24px 28px 0 28px;">
    <div style="display:inline-block;background:${t.soft};color:${t.color};font-size:12px;font-weight:800;letter-spacing:.06em;padding:5px 10px;border-radius:999px;">${esc(c.badge)}</div>
    <div style="font-size:24px;font-weight:800;color:#0f172a;margin-top:10px;">${esc(c.title)}</div>
    <div style="font-size:14px;color:#64748b;margin-top:2px;">${esc(c.route)}</div>
    <div style="font-size:16px;color:#1e293b;margin-top:14px;line-height:1.5;">${esc(c.lead)}</div>
    ${facts}
  </td></tr>
  ${instruments}${bht}${matrix}${episode}${why}${cta}
  <tr><td style="padding:24px 28px 26px 28px;"><div style="border-top:1px solid #e2e8f0;padding-top:14px;font-size:11px;color:#94a3b8;line-height:1.5;">${esc(DISCLAIMER)}</div></td></tr>
</table>
</td></tr></table>
</body></html>`;
}

const statText = (x: MatrixStat | null) => (!x || !x.n ? 'sin días con esta combinación'
  : `${pct(x.avg12m)} promedio · ${x.pos12m != null ? x.pos12m.toFixed(0) : '—'}% de las veces positivo · caída máx. ${pct(x.avgMdd)} (${x.n} días${x.n < SMALL_SAMPLE ? ', muestra pequeña' : ''})`);

export function renderText(c: AlertCard, label: string): string {
  const L: string[] = [`${label} · ${c.badge} · ${c.title}`, `${c.route} · ${fmtDate(c.date)}`, '', c.lead];
  if (c.facts.length) L.push('', ...c.facts.map((f) => `${f.label}: ${f.value}`));
  L.push('', 'MERCADO EN ESE MOMENTO', ...c.instruments.map((r) => `${r.name}: ${priceOf(r, r.price)} · ${pct(r.dd)} desde su máximo (${priceOf(r, r.ath)}, ${fmtDate(r.athDate)})`));
  L.push('', `BHT INDEX: ${c.bht.value != null ? c.bht.value.toFixed(1) : '—'} · ${c.bht.band}${c.bht.trend ? ` · S&P 500: ${c.bht.trend}${c.bht.trendRule ? ` (${c.bht.trendRule})` : ''}` : ''}`);
  if (c.bht.routeSma) L.push(c.bht.routeSma);
  if (c.bht.trendRead) L.push(c.bht.trendRead);
  if (c.matrix?.rows.length) L.push('', `QUÉ SUELE PASAR EN 12 MESES (${c.matrix.header})`, ...(c.matrix.note ? [c.matrix.note] : []), ...c.matrix.rows.flatMap((r) => [
    `${r.name} desde ${r.since ?? '—'}: ${statText(r.all)}`, `${r.name} últimos 5 años: ${statText(r.y5)}`]));
  if (c.episode) L.push('', c.episode.title.toUpperCase(), ...c.episode.rows.map((r) => `${r.label}: ${r.value}`));
  L.push('', `Por qué se activó: ${c.rule}`);
  if (c.missing?.length) L.push(`Falta: ${c.missing.join(' · ')}`);
  if (c.caution) L.push('', c.caution);
  if (c.link) L.push('', c.link);
  L.push('', DISCLAIMER);
  return L.join('\n');
}

// ── Telegram ──────────────────────────────────────────────────────────────────────────────────────────────────────
const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length));
const padL = (s: string, n: number) => (s.length >= n ? s : ' '.repeat(n - s.length) + s);

export function renderTelegram(c: AlertCard, label: string): string {
  const t = TONE[c.tone];
  const L: string[] = [
    `${t.emoji} <b>${esc(c.badge)} · ${esc(c.title)}</b>`,
    `${esc(c.route)} · ${fmtDate(c.date)}${c.live ? ' · en vivo' : ''}`,
    '',
    esc(c.lead),
  ];
  if (c.facts.length) L.push('', c.facts.map((f) => `<b>${esc(f.label)}:</b> ${esc(f.value)}`).join('\n'));
  L.push('', '📉 <b>Mercado</b> · precio y caída desde su máximo', `<pre>${esc(c.instruments.map((r) => `${pad(r.name, 8)}${padL(priceOf(r, r.price), 11)} ${padL(pct(r.dd), 7)}`).join('\n'))}</pre>`);
  L.push(`🌡 <b>BHT ${c.bht.value != null ? c.bht.value.toFixed(1) : '—'}</b> · ${esc(c.bht.band)}`);
  if (c.bht.trend) L.push(`📐 <b>S&amp;P 500: ${esc(c.bht.trend)}</b>${c.bht.trendRule ? ` (${esc(c.bht.trendRule)})` : ''}`);
  if (c.bht.routeSma) L.push(esc(c.bht.routeSma));
  if (c.bht.trendRead) L.push(`<i>${esc(c.bht.trendRead)}</i>`);
  if (c.matrix?.rows.length) {
    const small = (x: MatrixStat | null) => !!x && x.n > 0 && x.n < SMALL_SAMPLE;
    const line = (lbl: string, x: MatrixStat | null) => (!x || !x.n ? `${pad(lbl, 9)}${padL('sin días', 21)}`
      : `${pad(lbl + (small(x) ? '*' : ''), 9)}${padL(pct(x.avg12m), 8)}${padL(x.pos12m != null ? `${x.pos12m.toFixed(0)}%` : '—', 6)}${padL(pct(x.avgMdd, 0), 7)}`);
    const body = c.matrix.rows.map((r) => `${r.name}\n${line(` ${r.since ?? 'hist.'}→`, r.all)}\n${line(' 5 años', r.y5)}`).join('\n');
    L.push('', `📊 <b>Qué suele pasar en 12 meses</b>`, `<i>${esc(c.matrix.header)}</i>${c.matrix.note ? `\n⚠️ <i>${esc(c.matrix.note)}</i>` : ''}`,
      `<pre>${esc(`${pad('', 9)}${padL('prom.', 8)}${padL('pos.', 6)}${padL('caída', 7)}\n${body}`)}</pre>`
        + (c.matrix.rows.some((r) => small(r.all) || small(r.y5)) ? `\n<i>* muestra pequeña (menos de ${SMALL_SAMPLE} días)</i>` : ''));
  }
  if (c.episode) L.push(`🧭 <b>${esc(c.episode.title)}</b>`, c.episode.rows.map((r) => `${esc(r.label)}: <b>${esc(r.value)}</b>`).join('\n'));
  L.push('', `<b>Por qué:</b> ${esc(c.rule)}`);
  if (c.missing?.length) L.push(`<b>Falta:</b> ${esc(c.missing.join(' · '))}`);
  if (c.caution) L.push('', `⚠️ ${esc(c.caution)}`);
  if (c.link) L.push('', `<a href="${esc(c.link)}">Ver en BuyHoldTime</a>`);
  L.push('', `<i>${esc(label)} · lectura del modelo, no recomendación.</i>`);
  return L.join('\n');
}
