// Sistema de diseño de TODOS los correos de BuyHoldTime (principios en docs/email-design.md).
// Colores = tokens del portal (apps/frontend/src/lib/designTokens.ts y components/backtesting/bhtBands.ts):
// un solo acento (turquesa) y la lectura del mercado (favorable/caution/elevated/risk). HTML con tablas y estilos en
// línea (Gmail, Outlook, Apple Mail), ancho 600 px que se apila en móvil, encabezado oscuro de marca, cuerpo claro
// legible, pie con aviso legal y, en correos recurrentes, enlace de baja.

export const EMAIL = {
  navy: '#0b1220', navy2: '#134e4a', ink: '#0f172a', text: '#334155', muted: '#64748b', faint: '#94a3b8',
  line: '#e2e8f0', bg: '#eef2f7', card: '#f8fafc', white: '#ffffff',
  accent: '#14b8a6', accentDark: '#0d9488', accentSoft: '#f0fdfa', accentLine: '#ccfbf1', accentText: '#115e59', accentLight: '#2dd4bf',
  favorable: '#10b981', favorableSoft: '#ecfdf5', favorableText: '#047857',
  caution: '#f59e0b', cautionSoft: '#fef3c7', cautionText: '#92400e',
  elevated: '#f97316', risk: '#ef4444', riskSoft: '#fef2f2', riskText: '#b91c1c',
} as const;

// Fuente en línea corta (respaldo seguro); la de marca va una vez en el <style> del encabezado con !important, que gana a
// la de línea. Así el HTML pesa ~10 KB menos (Gmail recorta los correos de más de 102 KB). Los números monoespaciados
// llevan !important en línea, que gana al del encabezado.
export const FONT = "font-family:Arial,sans-serif";
export const MONO = "font-family:Menlo,Consolas,monospace!important";
export const BRAND_FONT = "'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export type EmailLocale = 'es' | 'en';

/** Bandas del BHT: mismos cortes y colores que BHT_BANDS del portal (test en el frontend que lo exige). */
export const BHT_CUTS = [40, 50, 62, 70] as const;
export const BHT_BAND_COLORS = ['#22c55e', '#84cc36', '#eab308', EMAIL.elevated, EMAIL.risk] as const;
export const BHT_BAND_LABELS: Record<EmailLocale, readonly string[]> = {
  es: ['Miedo extremo', 'Miedo', 'Neutral', 'Codicia', 'Codicia extrema'],
  en: ['Extreme fear', 'Fear', 'Neutral', 'Greed', 'Extreme greed'],
};
export const bhtBandIndex = (v: number) => BHT_CUTS.filter((c) => v >= c).length;
/** Color de texto legible sobre blanco para cada banda (el amarillo neutral se oscurece). */
export const BHT_BAND_TEXT = ['#15803d', '#4d7c0f', '#a16207', '#c2410c', '#b91c1c'] as const;

/** Mezcla un color #rrggbb con blanco (amount 0 = igual, 1 = blanco), para fondos y rangos suaves. */
export function tint(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (255 - c) * amount));
  return `#${ch.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}
export const bhtBand = (v: number, locale: EmailLocale) => {
  const i = bhtBandIndex(v);
  return { index: i, color: BHT_BAND_COLORS[i], label: BHT_BAND_LABELS[locale][i] };
};

/** Variación redondeada a 2 decimales (−0.004 % cuenta como 0: sin flecha ni color). */
const r2 = (v: number) => Math.round(v * 100) / 100 || 0;

/** Variación con signo y color (sube = favorable, baja = riesgo). */
export const fmtPct = (v: number | null | undefined, locale: EmailLocale, digits = 2) =>
  v == null || !Number.isFinite(v) ? '—' : `${r2(v) > 0 ? '+' : ''}${(digits === 2 ? r2(v) : v).toLocaleString(locale === 'es' ? 'es-MX' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
export const changeColor = (v: number | null | undefined) => (v == null || !Number.isFinite(v) || r2(v) === 0 ? EMAIL.muted : v > 0 ? EMAIL.favorableText : EMAIL.riskText);
export const changeArrow = (v: number | null | undefined) => (v == null || !Number.isFinite(v) || r2(v) === 0 ? '' : v > 0 ? '▲ ' : '▼ ');
export const fmtNum = (v: number | null | undefined, locale: EmailLocale, digits = 2) =>
  v == null || !Number.isFinite(v) ? '—' : v.toLocaleString(locale === 'es' ? 'es-MX' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

// ---------- Componentes ----------
export const ui = {
  section: (inner: string, pad = '24px 32px 8px') => `<tr><td class="px" style="padding:${pad}">${inner}</td></tr>`,
  h1: (t: string) => `<h1 style="margin:0 0 10px;${FONT};font-size:26px;line-height:1.25;color:${EMAIL.ink}">${esc(t)}</h1>`,
  h2: (t: string, icon = '') => `<h2 style="margin:0 0 12px;${FONT};font-size:18px;line-height:1.3;color:${EMAIL.ink}">${icon ? `${icon}&nbsp; ` : ''}${esc(t)}</h2>`,
  p: (t: string, extra = '') => `<p style="margin:0 0 14px;${FONT};font-size:15px;line-height:1.65;color:${EMAIL.text};${extra}">${esc(t)}</p>`,
  small: (t: string, extra = '') => `<p style="margin:8px 0 0;${FONT};font-size:11px;line-height:1.5;color:${EMAIL.muted};${extra}">${esc(t)}</p>`,
  card: (inner: string, opts: { bg?: string; border?: string; pad?: string; accentLeft?: string } = {}) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${opts.bg ?? EMAIL.card};border:1px solid ${opts.border ?? EMAIL.line};border-radius:14px;${opts.accentLeft ? `border-left:4px solid ${opts.accentLeft};` : ''}"><tr><td style="padding:${opts.pad ?? '18px 20px'}">${inner}</td></tr></table>`,
  button: (label: string, href: string) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 10px"><tr><td style="background:${EMAIL.accentDark};border-radius:10px">
<a href="${esc(href)}" style="display:inline-block;padding:13px 26px;${FONT};font-size:15px;font-weight:700;color:#ffffff;text-decoration:none">${esc(label)} →</a></td></tr></table>`,
  /** Insignia de color (banda, régimen). */
  badge: (t: string, color: string, textColor = '#ffffff') =>
    `<span style="display:inline-block;padding:3px 10px;border-radius:999px;background:${color};${FONT};font-size:12px;font-weight:700;color:${textColor}">${esc(t)}</span>`,
  /** Fichas de cifra (una por columna; se apilan en móvil): etiqueta, valor grande coloreado y nota. */
  stats: (tiles: { label: string; value: string; color: string; note?: string }[]) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0"><tr>${tiles.map((t) => `<td class="col" width="${Math.floor(100 / tiles.length)}%" valign="top" style="padding:0 4px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid ${EMAIL.line};border-radius:12px"><tr><td align="center" style="padding:12px 8px">
<p style="margin:0 0 4px;${FONT};font-size:12px;font-weight:700;color:${EMAIL.muted}">${esc(t.label)}</p>
<p style="margin:0;${FONT};font-size:24px;font-weight:800;letter-spacing:-.5px;color:${t.color}">${esc(t.value)}</p>
${t.note ? `<p style="margin:4px 0 0;${FONT};font-size:11px;color:${EMAIL.muted}">${esc(t.note)}</p>` : ''}
</td></tr></table></td>`).join('')}</tr></table>`,
  /** Insignia con contorno (estado secundario, p. ej. tendencia). */
  badgeOutline: (t: string, color: string) =>
    `<span style="display:inline-block;padding:2px 9px;border-radius:999px;border:1px solid ${color};background:#ffffff;${FONT};font-size:12px;font-weight:700;color:${color}">${esc(t)}</span>`,
  /** Celda de variación coloreada. */
  pctCell: (v: number | null | undefined, locale: EmailLocale, align = 'right') =>
    `<td align="${align}" style="padding:9px 8px;${FONT};font-size:13px;font-weight:700;color:${changeColor(v)};white-space:nowrap;border-bottom:1px solid ${EMAIL.line}">${changeArrow(v)}${fmtPct(v, locale)}</td>`,
  th: (t: string, align = 'left') => `<th align="${align}" style="padding:8px;${FONT};font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:${EMAIL.muted};border-bottom:2px solid ${EMAIL.line}">${esc(t)}</th>`,
  td: (html: string, align = 'left', extra = '') => `<td align="${align}" style="padding:9px 8px;${FONT};font-size:13px;color:${EMAIL.ink};border-bottom:1px solid ${EMAIL.line};${extra}">${html}</td>`,
  table: (head: string, rows: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>${head}</tr>${rows}</table>`,
};

export type LayoutInput = {
  locale: EmailLocale; title: string; preheader: string; tagline: string; kicker?: string;
  body: string; footerText: string; siteUrl: string; homeUrl: string;
  unsubscribe?: { url: string; label: string };
};

/** Estructura común: preheader oculto, encabezado oscuro de marca, cuerpo (filas `ui.section`) y pie. */
export function emailLayout(i: LayoutInput): string {
  return `<!DOCTYPE html>
<html lang="${i.locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${esc(i.title)}</title>
<style>body,table,td,th,p,h1,h2,span,a,div{font-family:${BRAND_FONT}!important}@media (max-width:620px){.wrap{width:100%!important}.col{display:block!important;width:100%!important;padding:0 0 10px!important}.px{padding-left:18px!important;padding-right:18px!important}.hide-sm{display:none!important}}</style>
</head>
<body style="margin:0;padding:0;background:${EMAIL.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${EMAIL.bg}">${esc(i.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${EMAIL.bg}"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(15,23,42,.08)">
<tr><td class="px" style="background:${EMAIL.navy};background-image:linear-gradient(135deg,${EMAIL.navy} 0%,${EMAIL.navy2} 100%);padding:26px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td><p style="margin:0;${FONT};font-size:24px;font-weight:800;letter-spacing:-.3px;color:#ffffff;white-space:nowrap">📈 BuyHold<span style="color:${EMAIL.accentLight}">Time</span></p>
${i.tagline ? `<p style="margin:6px 0 0;${FONT};font-size:13px;color:#99f6e4">${esc(i.tagline)}</p>` : ''}</td>
${i.kicker ? `<td align="right" valign="top" style="${FONT};font-size:12px;color:#99f6e4;white-space:nowrap">${esc(i.kicker)}</td>` : ''}
</tr></table></td></tr>
${i.body}
<tr><td class="px" style="background:${EMAIL.card};border-top:1px solid ${EMAIL.line};padding:18px 32px">
<p style="margin:0 0 6px;${FONT};font-size:11px;line-height:1.55;color:${EMAIL.faint}">${esc(i.footerText)}</p>
<p style="margin:0;${FONT};font-size:11px;color:${EMAIL.muted}"><a href="${esc(i.homeUrl)}" style="color:${EMAIL.muted}">${esc(i.siteUrl.replace(/^https?:\/\//, ''))}</a>${i.unsubscribe ? ` · <a href="${esc(i.unsubscribe.url)}" style="color:${EMAIL.muted}">${esc(i.unsubscribe.label)}</a>` : ''}</p>
</td></tr>
</table></td></tr></table>
</body></html>`;
}
