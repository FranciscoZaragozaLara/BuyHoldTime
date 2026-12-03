// Correo de bienvenida tras el cuestionario de alta: mensaje sobre invertir con paciencia y disciplina, casos reales,
// el poder del interés compuesto (ilustrativo) y la copia de los términos aceptados. Función pura (onboarding.spec.ts).
// Diseño: sistema común de todos los correos (mail/email-theme.ts, docs/email-design.md).
import { CLAUSES, type Locale } from './onboarding';
import { EMAIL, FONT, emailLayout, esc, ui } from '../mail/email-theme';

export type WelcomeEmailInput = {
  name: string; locale: Locale; acceptedAt: Date; version: string; acceptedClauses: string[];
  termsUrl: string; siteUrl: string; ucits: boolean;
};


/** Ejemplo ilustrativo de interés compuesto: 10,000 USD al 10% anual. */
export const COMPOUND_RATE = 0.10;
export const COMPOUND_START = 10_000;
export const compoundAt = (years: number) => Math.round(COMPOUND_START * (1 + COMPOUND_RATE) ** years);
const COMPOUND_YEARS = [10, 20, 30] as const;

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

  // ---------- HTML (sistema de diseño común: mail/email-theme.ts) ----------
  const bars = growth.map((g) => {
    const pct = Math.max(8, Math.round((g.v / max) * 100));
    return `<tr>
<td width="72" style="padding:6px 10px 6px 0;${FONT};font-size:13px;color:${EMAIL.muted};white-space:nowrap">${esc(c.timeYears(g.y))}</td>
<td style="padding:6px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="${pct}%" style="background:${EMAIL.accentDark};height:22px;border-radius:6px;font-size:0;line-height:0">&nbsp;</td><td style="font-size:0">&nbsp;</td></tr></table></td>
<td width="96" align="right" style="padding:6px 0 6px 10px;${FONT};font-size:14px;font-weight:700;color:${EMAIL.ink};white-space:nowrap">${esc(usd(g.v, c.dateLocale))}</td>
</tr>`;
  }).join('');

  const stories = c.stories.map((s) => `<tr><td style="padding:0 0 12px">${ui.card(
    `<p style="margin:0 0 4px;${FONT};font-size:15px;font-weight:700;color:${EMAIL.ink}">${esc(s.who)}</p>
<p style="margin:0;${FONT};font-size:14px;line-height:1.6;color:${EMAIL.text}">${esc(s.what)}</p>`,
    { bg: '#fffbeb', border: '#fde68a', accentLeft: EMAIL.caution, pad: '14px 16px' },
  )}</td></tr>`).join('');

  const principles = c.principles.map((pr) => `<td class="col" width="33%" valign="top" style="padding:0 6px">${ui.card(
    `<div style="font-size:26px;line-height:1;margin-bottom:8px">${pr.icon}</div>
<p style="margin:0 0 6px;${FONT};font-size:15px;font-weight:700;color:${EMAIL.ink}">${esc(pr.title)}</p>
<p style="margin:0;${FONT};font-size:13px;line-height:1.55;color:${EMAIL.text}">${esc(pr.body)}</p>`,
    { pad: '16px 14px' },
  )}</td>`).join('');

  const accepted = clauses.map((t) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px"><tr>
<td width="20" valign="top" style="${FONT};font-size:13px;color:${EMAIL.accentDark};font-weight:700">✓</td>
<td style="${FONT};font-size:12.5px;line-height:1.55;color:${EMAIL.text}">${esc(t)}</td></tr></table>`).join('');

  const body = [
    ui.section(`${ui.h1(c.hello(i.name))}${ui.p(c.intro, 'font-size:16px')}`, '32px 32px 4px'),
    ui.section(ui.card(`${ui.h2(c.timeTitle, '⏳')}${ui.p(c.timeBody, 'font-size:14px')}
<p style="margin:0 0 8px;${FONT};font-size:13px;color:${EMAIL.muted}">${esc(usd(COMPOUND_START, c.dateLocale))} →</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${bars}</table>${ui.small(c.timeNote)}`, { bg: EMAIL.accentSoft, border: EMAIL.accentLine, pad: '22px 22px 16px' })),
    ui.section(`${ui.h2(c.storiesTitle, '🌟')}<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${stories}</table>${ui.p(c.storiesNote, `font-style:italic;color:${EMAIL.accentText}`)}`),
    ui.section(`${ui.h2(c.principlesTitle, '🧭')}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -6px"><tr>${principles}</tr></table>`),
    ui.section(ui.card(`<p style="margin:0;${FONT};font-size:13px;line-height:1.6;color:${EMAIL.cautionText}">⚖️ ${esc(c.responsible)}</p>`, { bg: EMAIL.cautionSoft, border: EMAIL.cautionSoft, pad: '14px 16px' }), '20px 32px 4px'),
    i.ucits ? ui.section(ui.card(`<p style="margin:0 0 6px;${FONT};font-size:15px;font-weight:700;color:${EMAIL.accentText}">🌍 ${esc(c.ucitsTitle)}</p>
<p style="margin:0;${FONT};font-size:13px;line-height:1.6;color:${EMAIL.text}">${esc(c.ucits)}</p>`, { bg: '#ffffff', border: EMAIL.accentLine, pad: '16px 18px' }), '16px 32px 4px') : '',
    ui.section(`${ui.h2(c.teamTitle, '🤝')}${ui.p(c.teamBody)}${ui.button(c.cta, home)}`, '24px 32px 8px'),
    ui.section(ui.card(`<p style="margin:0 0 4px;${FONT};font-size:14px;font-weight:700;color:${EMAIL.ink}">✅ ${esc(c.acceptedTitle)}</p>
<p style="margin:0 0 12px;${FONT};font-size:12px;color:${EMAIL.muted}">${esc(c.acceptedMeta(date, i.version))}</p>${accepted}
<p style="margin:8px 0 0;${FONT};font-size:13px"><a href="${esc(i.termsUrl)}" style="color:${EMAIL.accentDark};font-weight:600">${esc(c.fullTerms)}</a></p>`), '16px 32px 8px'),
    ui.section(`${ui.p(c.closing, 'margin-bottom:4px')}<p style="margin:0;${FONT};font-size:15px;font-weight:700;color:${EMAIL.ink}">${esc(c.team)}</p>`, '20px 32px 28px'),
  ].join('\n');

  const html = emailLayout({
    locale: i.locale, title: c.subject, preheader: c.preheader, tagline: c.tagline,
    body, footerText: c.footer, siteUrl: i.siteUrl, homeUrl: home,
  });
  return { subject: c.subject, text, html };
}

