// Correo de bienvenida tras el cuestionario de alta: mensaje sobre invertir con paciencia y disciplina, casos reales,
// el poder del interés compuesto (ilustrativo) y la copia de los términos aceptados. Función pura (onboarding.spec.ts).
// HTML con tablas y estilos en línea para que se vea igual en Gmail, Outlook y Apple Mail.
import { CLAUSES, type Locale } from './onboarding';

export type WelcomeEmailInput = {
  name: string; locale: Locale; acceptedAt: Date; version: string; acceptedClauses: string[];
  termsUrl: string; siteUrl: string; ucits: boolean;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Ejemplo ilustrativo de interés compuesto: 10,000 USD al 10% anual. */
export const COMPOUND_RATE = 0.10;
export const COMPOUND_START = 10_000;
export const compoundAt = (years: number) => Math.round(COMPOUND_START * (1 + COMPOUND_RATE) ** years);
const COMPOUND_YEARS = [10, 20, 30] as const;

const C = {
  navy: '#0b1220', ink: '#0f172a', text: '#334155', muted: '#64748b', line: '#e2e8f0', bg: '#eef2f7',
  teal: '#0d9488', tealSoft: '#ccfbf1', tealText: '#115e59', amber: '#f59e0b', amberSoft: '#fef3c7', amberText: '#92400e',
};

const COPY = {
  es: {
    subject: 'Te damos la bienvenida a BuyHoldTime: tu camino de largo plazo empieza hoy',
    preheader: 'Paciencia, disciplina y tiempo: así se han construido los grandes resultados. Incluye los términos que aceptaste.',
    tagline: 'Invierte con datos. Piensa en décadas.',
    hello: (n: string) => `¡Hola, ${n}!`,
    intro: 'Gracias por unirte a BuyHoldTime. Nos alegra mucho que estés aquí y que hayas decidido tomar en serio tu futuro financiero.',
    timeTitle: 'El tiempo es tu mejor aliado',
    timeBody: 'Invertir bien no es adivinar el próximo movimiento del mercado: es tener un plan, ser constante y darle tiempo al interés compuesto. Mira lo que hace el tiempo con una inversión que no se toca:',
    timeYears: (y: number) => `${y} años`,
    timeNote: 'Ilustrativo: 10,000 USD con un rendimiento constante del 10% anual, cercano al promedio histórico de largo plazo del S&P 500 con dividendos reinvertidos. No es una promesa ni una proyección; los rendimientos reales varían y hay años negativos.',
    storiesTitle: 'Personas comunes, resultados extraordinarios',
    stories: [
      { who: 'Warren Buffett', what: 'Compró su primera acción a los 11 años. Más del 95% de su fortuna llegó después de cumplir 65: su ventaja más grande no fue un secreto, fue el tiempo.' },
      { who: 'Ronald Read', what: 'Trabajó como empleado de gasolinera y conserje en Vermont. Invirtió con constancia en empresas sólidas durante décadas, reinvirtiendo dividendos, y dejó cerca de 8 millones de dólares a su hospital y biblioteca locales.' },
      { who: 'Grace Groner', what: 'Secretaria en Abbott Laboratories. En 1935 compró 3 acciones por 180 dólares y nunca las vendió. Al morir en 2010 valían unos 7 millones, que donó a su universidad.' },
    ],
    storiesNote: 'Ninguno tuvo un método mágico: tuvieron paciencia, disciplina y la calma de no vender en los momentos de miedo.',
    principlesTitle: 'Tres hábitos que hacen la diferencia',
    principles: [
      { icon: '⏳', title: 'Paciencia', body: 'Los grandes resultados se construyen en años, no en días. Las caídas son parte del camino.' },
      { icon: '🧭', title: 'Disciplina', body: 'Un plan claro, aportaciones constantes y reglas que sigues incluso cuando el mercado asusta.' },
      { icon: '📈', title: 'Experiencia', body: 'Aprende cómo se comporta el mercado en cada ciclo con nuestros indicadores, el termómetro y los backtests.' },
    ],
    responsible: 'Invierte de manera responsable: solo con dinero que no necesitarás pronto, con un fondo de emergencia aparte y entendiendo cada instrumento antes de usarlo, sobre todo los apalancados y las opciones.',
    teamTitle: 'Estamos para sumar a tu estrategia',
    teamBody: 'Nuestro equipo está aquí para acompañarte y aportar datos y herramientas, no para reemplazar tu criterio. Si tienes dudas o ideas, responde este correo: leemos cada mensaje.',
    cta: 'Ir a BuyHoldTime',
    ucitsTitle: 'Alternativas UCITS para ti',
    ucits: 'Como tu residencia fiscal no es EE. UU., te mostraremos también ETFs UCITS (por ejemplo CSPX, VUAA, CNDX o IB01), que suelen ser más eficientes fiscalmente para inversionistas fuera de EE. UU. Consulta a un asesor fiscal de tu país.',
    acceptedTitle: 'Términos que aceptaste',
    acceptedMeta: (d: string, v: string) => `Fecha: ${d} · Versión: ${v}`,
    fullTerms: 'Leer los Términos de Uso y Aviso Legal completos',
    closing: 'Con aprecio y muchas ganas de verte crecer,',
    team: 'El equipo de BuyHoldTime',
    footer: 'Recibes este correo porque creaste una cuenta en BuyHoldTime. Contenido educativo e informativo; no es asesoría de inversión, financiera ni fiscal. Los resultados pasados no garantizan resultados futuros.',
    dateLocale: 'es-MX',
  },
  en: {
    subject: 'Welcome to BuyHoldTime: your long-term journey starts today',
    preheader: 'Patience, discipline and time: that is how great results have been built. Includes the terms you accepted.',
    tagline: 'Invest with data. Think in decades.',
    hello: (n: string) => `Hi ${n}!`,
    intro: 'Thank you for joining BuyHoldTime. We are really glad you are here and that you decided to take your financial future seriously.',
    timeTitle: 'Time is your best ally',
    timeBody: 'Investing well is not about guessing the market’s next move: it is about having a plan, staying consistent and giving compounding time to work. See what time does to an investment left untouched:',
    timeYears: (y: number) => `${y} years`,
    timeNote: 'Illustrative: USD 10,000 at a steady 10% per year, close to the S&P 500’s long-term historical average with dividends reinvested. Not a promise or a projection; real returns vary and some years are negative.',
    storiesTitle: 'Ordinary people, extraordinary results',
    stories: [
      { who: 'Warren Buffett', what: 'He bought his first stock at 11. More than 95% of his fortune came after he turned 65: his biggest edge was not a secret, it was time.' },
      { who: 'Ronald Read', what: 'He worked as a gas station attendant and janitor in Vermont. He invested steadily in solid companies for decades, reinvesting dividends, and left about USD 8 million to his local hospital and library.' },
      { who: 'Grace Groner', what: 'A secretary at Abbott Laboratories. In 1935 she bought 3 shares for USD 180 and never sold them. When she died in 2010 they were worth about USD 7 million, which she donated to her college.' },
    ],
    storiesNote: 'None of them had a magic method: they had patience, discipline and the calm not to sell in moments of fear.',
    principlesTitle: 'Three habits that make the difference',
    principles: [
      { icon: '⏳', title: 'Patience', body: 'Great results are built over years, not days. Drawdowns are part of the journey.' },
      { icon: '🧭', title: 'Discipline', body: 'A clear plan, steady contributions and rules you follow even when the market is scary.' },
      { icon: '📈', title: 'Experience', body: 'Learn how the market behaves in every cycle with our indicators, the thermometer and the backtests.' },
    ],
    responsible: 'Invest responsibly: only with money you will not need soon, with a separate emergency fund, and understanding every instrument before using it, especially leveraged products and options.',
    teamTitle: 'We are here to add to your strategy',
    teamBody: 'Our team is here to support you with data and tools, not to replace your judgment. If you have questions or ideas, just reply to this email: we read every message.',
    cta: 'Go to BuyHoldTime',
    ucitsTitle: 'UCITS alternatives for you',
    ucits: 'Since your tax residence is outside the US, we will also show you UCITS ETFs (for example CSPX, VUAA, CNDX or IB01), which are usually more tax-efficient for non-US investors. Please check with a tax advisor in your country.',
    acceptedTitle: 'Terms you accepted',
    acceptedMeta: (d: string, v: string) => `Date: ${d} · Version: ${v}`,
    fullTerms: 'Read the full Terms of Use and Legal Notice',
    closing: 'With appreciation, and looking forward to seeing you grow,',
    team: 'The BuyHoldTime team',
    footer: 'You are receiving this email because you created a BuyHoldTime account. Educational and informational content; not investment, financial or tax advice. Past results do not guarantee future results.',
    dateLocale: 'en-US',
  },
} as const;

const usd = (n: number, locale: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

/** Correo de bienvenida (asunto, texto plano y HTML). */
export function welcomeEmail(i: WelcomeEmailInput): { subject: string; text: string; html: string } {
  const c = COPY[i.locale];
  const date = i.acceptedAt.toLocaleString(c.dateLocale, { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';
  const clauses = CLAUSES.filter((cl) => i.acceptedClauses.includes(cl.key)).map((cl) => cl.text[i.locale]);
  const home = `${i.siteUrl}/${i.locale}`;
  const growth = COMPOUND_YEARS.map((y) => ({ y, v: compoundAt(y) }));
  const max = growth[growth.length - 1].v;

  // ---------- Texto plano ----------
  const text = [
    c.hello(i.name), '', c.intro, '',
    `— ${c.timeTitle} —`, c.timeBody,
    `  ${usd(COMPOUND_START, c.dateLocale)} → ` + growth.map((g) => `${c.timeYears(g.y)}: ${usd(g.v, c.dateLocale)}`).join(' · '),
    `  (${c.timeNote})`, '',
    `— ${c.storiesTitle} —`, ...c.stories.map((s) => `• ${s.who}: ${s.what}`), c.storiesNote, '',
    `— ${c.principlesTitle} —`, ...c.principles.map((p) => `${p.icon} ${p.title}: ${p.body}`), '',
    c.responsible, '',
    ...(i.ucits ? [`— ${c.ucitsTitle} —`, c.ucits, ''] : []),
    `— ${c.teamTitle} —`, c.teamBody, '', `${c.cta}: ${home}`, '',
    `— ${c.acceptedTitle} —`, c.acceptedMeta(date, i.version), ...clauses.map((t) => `✓ ${t}`), `${c.fullTerms}: ${i.termsUrl}`, '',
    c.closing, c.team, '', c.footer,
  ].join('\n');

  // ---------- HTML ----------
  const font = "font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const h2 = (t: string) => `<h2 style="margin:0 0 12px;${font};font-size:18px;line-height:1.3;color:${C.ink}">${esc(t)}</h2>`;
  const p = (t: string, extra = '') => `<p style="margin:0 0 14px;${font};font-size:15px;line-height:1.65;color:${C.text};${extra}">${esc(t)}</p>`;
  const section = (inner: string, pad = '28px 32px 8px') => `<tr><td style="padding:${pad}">${inner}</td></tr>`;

  const bars = growth.map((g) => {
    const pct = Math.max(8, Math.round((g.v / max) * 100));
    return `<tr>
<td width="72" style="padding:6px 10px 6px 0;${font};font-size:13px;color:${C.muted};white-space:nowrap">${esc(c.timeYears(g.y))}</td>
<td style="padding:6px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="${pct}%" style="background:${C.teal};height:22px;border-radius:6px;font-size:0;line-height:0">&nbsp;</td><td style="font-size:0">&nbsp;</td></tr></table></td>
<td width="96" align="right" style="padding:6px 0 6px 10px;${font};font-size:14px;font-weight:700;color:${C.ink};white-space:nowrap">${esc(usd(g.v, c.dateLocale))}</td>
</tr>`;
  }).join('');

  const stories = c.stories.map((s) => `<tr><td style="padding:0 0 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-left:4px solid ${C.amber};background:#fffbeb;border-radius:0 10px 10px 0"><tr><td style="padding:14px 16px">
<p style="margin:0 0 4px;${font};font-size:15px;font-weight:700;color:${C.ink}">${esc(s.who)}</p>
<p style="margin:0;${font};font-size:14px;line-height:1.6;color:${C.text}">${esc(s.what)}</p>
</td></tr></table></td></tr>`).join('');

  const principles = c.principles.map((pr) => `<td class="col" width="33%" valign="top" style="padding:0 6px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid ${C.line};border-radius:12px"><tr><td style="padding:16px 14px">
<div style="font-size:26px;line-height:1;margin-bottom:8px">${pr.icon}</div>
<p style="margin:0 0 6px;${font};font-size:15px;font-weight:700;color:${C.ink}">${esc(pr.title)}</p>
<p style="margin:0;${font};font-size:13px;line-height:1.55;color:${C.text}">${esc(pr.body)}</p>
</td></tr></table></td>`).join('');

  const html = `<!DOCTYPE html>
<html lang="${i.locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<title>${esc(c.subject)}</title>
<style>@media (max-width:620px){.wrap{width:100%!important}.col{display:block!important;width:100%!important;padding:0 0 10px!important}.px{padding-left:20px!important;padding-right:20px!important}}</style>
</head>
<body style="margin:0;padding:0;background:${C.bg}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg}">${esc(c.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(15,23,42,.08)">

<tr><td style="background:${C.navy};background-image:linear-gradient(135deg,${C.navy} 0%,#134e4a 100%);padding:28px 32px" class="px">
<p style="margin:0;${font};font-size:24px;font-weight:800;letter-spacing:-.3px;color:#ffffff">BuyHold<span style="color:#2dd4bf">Time</span></p>
<p style="margin:6px 0 0;${font};font-size:13px;color:#99f6e4">${esc(c.tagline)}</p>
</td></tr>

${section(`<h1 style="margin:0 0 12px;${font};font-size:26px;line-height:1.25;color:${C.ink}">${esc(c.hello(i.name))}</h1>${p(c.intro, 'font-size:16px')}`, '32px 32px 4px')}

${section(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f0fdfa;border:1px solid ${C.tealSoft};border-radius:14px"><tr><td style="padding:22px 22px 16px">
${h2(c.timeTitle)}${p(c.timeBody, 'font-size:14px')}
<p style="margin:0 0 8px;${font};font-size:13px;color:${C.muted}">${esc(usd(COMPOUND_START, c.dateLocale))} →</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${bars}</table>
<p style="margin:12px 0 0;${font};font-size:11px;line-height:1.5;color:${C.muted}">${esc(c.timeNote)}</p>
</td></tr></table>`)}

${section(`${h2(c.storiesTitle)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${stories}</table>${p(c.storiesNote, `font-style:italic;color:${C.tealText}`)}`)}

${section(`${h2(c.principlesTitle)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -6px"><tr>${principles}</tr></table>`)}

${section(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.amberSoft};border-radius:12px"><tr><td style="padding:14px 16px;${font};font-size:13px;line-height:1.6;color:${C.amberText}">⚖️ ${esc(c.responsible)}</td></tr></table>`, '20px 32px 4px')}

${i.ucits ? section(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.tealSoft};border-radius:12px"><tr><td style="padding:16px 18px">
<p style="margin:0 0 6px;${font};font-size:15px;font-weight:700;color:${C.tealText}">🌍 ${esc(c.ucitsTitle)}</p>
<p style="margin:0;${font};font-size:13px;line-height:1.6;color:${C.text}">${esc(c.ucits)}</p></td></tr></table>`, '16px 32px 4px') : ''}

${section(`${h2(c.teamTitle)}${p(c.teamBody)}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 10px"><tr><td style="background:${C.teal};border-radius:10px">
<a href="${esc(home)}" style="display:inline-block;padding:13px 26px;${font};font-size:15px;font-weight:700;color:#ffffff;text-decoration:none">${esc(c.cta)} →</a>
</td></tr></table>`, '24px 32px 8px')}

${section(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid ${C.line};border-radius:12px"><tr><td style="padding:18px 20px">
<p style="margin:0 0 4px;${font};font-size:14px;font-weight:700;color:${C.ink}">✅ ${esc(c.acceptedTitle)}</p>
<p style="margin:0 0 12px;${font};font-size:12px;color:${C.muted}">${esc(c.acceptedMeta(date, i.version))}</p>
${clauses.map((t) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px"><tr>
<td width="20" valign="top" style="${font};font-size:13px;color:${C.teal};font-weight:700">✓</td>
<td style="${font};font-size:12.5px;line-height:1.55;color:${C.text}">${esc(t)}</td></tr></table>`).join('')}
<p style="margin:8px 0 0;${font};font-size:13px"><a href="${esc(i.termsUrl)}" style="color:${C.teal};font-weight:600">${esc(c.fullTerms)}</a></p>
</td></tr></table>`, '16px 32px 8px')}

${section(`${p(c.closing, 'margin-bottom:4px')}<p style="margin:0;${font};font-size:15px;font-weight:700;color:${C.ink}">${esc(c.team)}</p>`, '20px 32px 28px')}

<tr><td style="background:#f8fafc;border-top:1px solid ${C.line};padding:18px 32px" class="px">
<p style="margin:0 0 6px;${font};font-size:11px;line-height:1.55;color:#94a3b8">${esc(c.footer)}</p>
<p style="margin:0;${font};font-size:11px"><a href="${esc(home)}" style="color:${C.muted}">${esc(i.siteUrl.replace(/^https?:\/\//, ''))}</a></p>
</td></tr>

</table></td></tr></table>
</body></html>`;
  return { subject: c.subject, text, html };
}
