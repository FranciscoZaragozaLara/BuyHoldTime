// Cuestionario de alta: perfil de inversionista + aceptación de términos + correo de bienvenida.
// Funciones puras (testeadas en onboarding.spec.ts). El texto de las casillas vive aquí y es la
// fuente única: el frontend lo pide a GET /auth/onboarding y el correo de bienvenida lo repite.

/** Versión de los términos que se acepta. Debe coincidir con LEGAL_UPDATED del frontend (src/lib/legal.ts). */
export const TERMS_VERSION = '2026-12-02';

export type Locale = 'es' | 'en';

export const BROKERS = [
  'interactive_brokers', 'charles_schwab', 'fidelity', 'vanguard', 'etrade', 'robinhood', 'webull', 'tastytrade',
  'trading212', 'degiro', 'saxo', 'xtb', 'etoro', 'gbm', 'hapi', 'flink', 'kuspit', 'actinver', 'other',
] as const;
export const INSTRUMENTS = [
  'QQQ', 'VOO', 'SPY', 'TQQQ', 'UPRO', 'SGOV', 'BIL', 'IB01', 'CSPX', 'VUAA', 'CNDX', 'SCHD', 'JEPQ', 'STOCKS', 'OTHER',
] as const;
export const EXPERIENCE = ['none', 'lt1', '1to3', '3to5', 'gt5'] as const;
export const OPTIONS_EXPERIENCE = ['none', 'basic', 'intermediate', 'advanced'] as const;
export const RISK_TOLERANCE = ['conservative', 'moderate', 'aggressive'] as const;
export const HORIZON = ['lt3', '3to10', 'gt10'] as const;
export const TAX_RESIDENCY = ['US', 'OTHER'] as const;

export type Clause = { key: string; required: boolean; text: Record<Locale, string> };

/** Casillas del alta. Las obligatorias se deben marcar todas; `marketing` es opcional. */
export const CLAUSES: readonly Clause[] = [
  {
    key: 'terms', required: true,
    text: {
      es: 'He leído y acepto los Términos de Uso y Aviso Legal de BuyHoldTime.',
      en: 'I have read and accept the BuyHoldTime Terms of Use and Legal Notice.',
    },
  },
  {
    key: 'own_decisions', required: true,
    text: {
      es: 'Entiendo que BuyHoldTime ofrece contenido educativo e informativo, no asesoría de inversión, financiera, fiscal ni legal, y que toda decisión de inversión o fiscal que tome es exclusivamente mi responsabilidad.',
      en: 'I understand that BuyHoldTime provides educational and informational content, not investment, financial, tax or legal advice, and that every investment or tax decision I make is solely my responsibility.',
    },
  },
  {
    key: 'no_claims', required: true,
    text: {
      es: 'En la máxima medida permitida por la ley aplicable, renuncio a presentar demandas o reclamaciones contra BuyHoldTime, sus titulares y colaboradores por pérdidas o daños derivados del uso de la plataforma o de decisiones basadas en su contenido.',
      en: 'To the fullest extent permitted by applicable law, I waive any lawsuit or claim against BuyHoldTime, its owners and contributors for losses or damages arising from the use of the platform or from decisions based on its content.',
    },
  },
  {
    key: 'risk', required: true,
    text: {
      es: 'Sé que invertir implica riesgo, que puedo perder parte o todo mi capital, que los instrumentos apalancados (como TQQQ) y las opciones pueden amplificar las pérdidas y que los resultados pasados o simulados no garantizan resultados futuros.',
      en: 'I know that investing involves risk, that I may lose part or all of my capital, that leveraged instruments (such as TQQQ) and options can amplify losses, and that past or simulated results do not guarantee future results.',
    },
  },
  {
    key: 'adult', required: true,
    text: {
      es: 'Soy mayor de 18 años (o de la mayoría de edad en mi país) y tengo capacidad legal para aceptar estos términos.',
      en: 'I am at least 18 years old (or the age of majority in my country) and have the legal capacity to accept these terms.',
    },
  },
  {
    key: 'marketing', required: false,
    text: {
      es: 'Quiero recibir novedades, artículos y alertas de mercado por correo (opcional; puedo darme de baja cuando quiera).',
      en: 'I want to receive news, articles and market alerts by email (optional; I can unsubscribe at any time).',
    },
  },
];

export const REQUIRED_CLAUSES = CLAUSES.filter((c) => c.required).map((c) => c.key);

export type OnboardingInput = {
  displayName?: unknown; country?: unknown; taxResidency?: unknown; taxCountry?: unknown;
  favoriteBroker?: unknown; brokers?: unknown; experience?: unknown; instruments?: unknown;
  optionsExperience?: unknown; riskTolerance?: unknown; horizon?: unknown; acceptedClauses?: unknown; locale?: unknown;
};

export type OnboardingData = {
  displayName: string; country: string; taxResidency: (typeof TAX_RESIDENCY)[number]; taxCountry: string | null;
  favoriteBroker: string; brokers: string[]; experience: string; instruments: string[]; optionsExperience: string;
  riskTolerance: string | null; horizon: string | null; acceptedClauses: string[]; marketingOptIn: boolean; locale: Locale;
};

const COUNTRY = /^[A-Z]{2}$/;
const oneOf = <T extends readonly string[]>(list: T, v: unknown): v is T[number] => typeof v === 'string' && (list as readonly string[]).includes(v);
const listOf = (list: readonly string[], v: unknown): string[] | null =>
  Array.isArray(v) && v.every((x) => typeof x === 'string' && list.includes(x)) ? [...new Set(v as string[])] : null;
const country = (v: unknown) => (typeof v === 'string' && COUNTRY.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : null);

/** Valida y normaliza el cuestionario. Devuelve la lista de campos con error (claves estables para el frontend). */
export function validateOnboarding(input: OnboardingInput): { ok: true; data: OnboardingData } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const name = typeof input.displayName === 'string' ? input.displayName.trim().replace(/\s+/g, ' ') : '';
  if (name.length < 2 || name.length > 80) errors.push('displayName');
  const ctry = country(input.country);
  if (!ctry) errors.push('country');
  if (!oneOf(TAX_RESIDENCY, input.taxResidency)) errors.push('taxResidency');
  const taxCountry = input.taxResidency === 'OTHER' ? country(input.taxCountry) : null;
  if (input.taxResidency === 'OTHER' && !taxCountry) errors.push('taxCountry');
  if (!oneOf(BROKERS, input.favoriteBroker)) errors.push('favoriteBroker');
  const brokers = listOf(BROKERS, input.brokers ?? []);
  if (!brokers) errors.push('brokers');
  if (!oneOf(EXPERIENCE, input.experience)) errors.push('experience');
  const instruments = listOf(INSTRUMENTS, input.instruments ?? []);
  if (!instruments) errors.push('instruments');
  if (!oneOf(OPTIONS_EXPERIENCE, input.optionsExperience)) errors.push('optionsExperience');
  if (input.riskTolerance != null && input.riskTolerance !== '' && !oneOf(RISK_TOLERANCE, input.riskTolerance)) errors.push('riskTolerance');
  if (input.horizon != null && input.horizon !== '' && !oneOf(HORIZON, input.horizon)) errors.push('horizon');
  const accepted = listOf(CLAUSES.map((c) => c.key), input.acceptedClauses ?? []);
  if (!accepted || REQUIRED_CLAUSES.some((k) => !accepted.includes(k))) errors.push('acceptedClauses');
  if (errors.length) return { ok: false, errors };

  // El favorito siempre cuenta como broker que usa.
  const allBrokers = brokers!.includes(input.favoriteBroker as string) ? brokers! : [input.favoriteBroker as string, ...brokers!];
  return {
    ok: true,
    data: {
      displayName: name, country: ctry!, taxResidency: input.taxResidency as 'US' | 'OTHER', taxCountry,
      favoriteBroker: input.favoriteBroker as string, brokers: allBrokers, experience: input.experience as string,
      instruments: instruments!, optionsExperience: input.optionsExperience as string,
      riskTolerance: (input.riskTolerance as string) || null, horizon: (input.horizon as string) || null,
      acceptedClauses: accepted!, marketingOptIn: accepted!.includes('marketing'), locale: input.locale === 'en' ? 'en' : 'es',
    },
  };
}

/** ¿Debe mostrarse el cuestionario? Sin alta completa o con términos de una versión anterior. */
export function needsOnboarding(user: { onboardedAt: Date | null } | null, lastAcceptedVersion: string | null, version = TERMS_VERSION): boolean {
  return !user?.onboardedAt || lastAcceptedVersion !== version;
}

/** Residentes fiscales fuera de EE. UU.: ETFs UCITS (acumulación, sin retención del 30% ni impuesto de sucesión de EE. UU.). */
export const recommendsUcits = (taxResidency: string | null | undefined) => taxResidency === 'OTHER';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export type WelcomeEmailInput = {
  name: string; locale: Locale; acceptedAt: Date; version: string; acceptedClauses: string[];
  termsUrl: string; siteUrl: string; ucits: boolean;
};

const COPY = {
  es: {
    subject: 'Bienvenido a BuyHoldTime: tu cuenta y los términos que aceptaste',
    hello: (n: string) => `Hola, ${n}:`,
    intro: 'Gracias por unirte a BuyHoldTime. Nos alegra mucho que estés aquí.',
    body: [
      'Invertir bien no es adivinar el próximo movimiento del mercado: es tener un plan, ser constante y darle tiempo al interés compuesto. Los grandes resultados se construyen en años, no en días.',
      'Te animamos a invertir de manera responsable: solo con dinero que no necesitarás pronto, entendiendo cada instrumento antes de usarlo —sobre todo los apalancados y las opciones— y con un fondo de emergencia aparte.',
      'La experiencia se desarrolla paso a paso. Usa los indicadores, el termómetro y los backtests para aprender cómo se comporta el mercado en distintos ciclos, y ajusta tu estrategia con calma.',
      'Nuestro equipo está aquí para sumar a tu estrategia, no para reemplazar tu criterio. Si tienes dudas o ideas, respóndenos: leemos cada mensaje.',
    ],
    ucits: 'Como indicaste que tu residencia fiscal no es EE. UU., te mostraremos también alternativas UCITS (por ejemplo CSPX, VUAA, CNDX o IB01), que suelen ser más eficientes fiscalmente para inversionistas fuera de EE. UU. Consulta a un asesor fiscal de tu país.',
    acceptedTitle: 'Términos que aceptaste',
    acceptedMeta: (d: string, v: string) => `Fecha: ${d} · Versión de los términos: ${v}`,
    fullTerms: 'Texto completo de los Términos de Uso y Aviso Legal',
    closing: 'Con aprecio,',
    team: 'El equipo de BuyHoldTime',
    footer: 'Recibes este correo porque creaste una cuenta en BuyHoldTime. Contenido educativo; no es asesoría de inversión.',
    dateLocale: 'es-MX',
  },
  en: {
    subject: 'Welcome to BuyHoldTime: your account and the terms you accepted',
    hello: (n: string) => `Hi ${n},`,
    intro: 'Thank you for joining BuyHoldTime. We are really glad you are here.',
    body: [
      'Investing well is not about guessing the market’s next move: it is about having a plan, staying consistent and giving compounding time to work. Great results are built over years, not days.',
      'We encourage you to invest responsibly: only with money you will not need soon, understanding every instrument before using it —especially leveraged products and options— and keeping a separate emergency fund.',
      'Experience is built step by step. Use the indicators, the thermometer and the backtests to learn how the market behaves across cycles, and adjust your strategy calmly.',
      'Our team is here to add to your strategy, not to replace your judgment. If you have questions or ideas, just reply: we read every message.',
    ],
    ucits: 'Since you told us your tax residence is outside the US, we will also show you UCITS alternatives (for example CSPX, VUAA, CNDX or IB01), which are usually more tax-efficient for non-US investors. Please check with a tax advisor in your country.',
    acceptedTitle: 'Terms you accepted',
    acceptedMeta: (d: string, v: string) => `Date: ${d} · Terms version: ${v}`,
    fullTerms: 'Full text of the Terms of Use and Legal Notice',
    closing: 'Warm regards,',
    team: 'The BuyHoldTime team',
    footer: 'You are receiving this email because you created a BuyHoldTime account. Educational content; not investment advice.',
    dateLocale: 'en-US',
  },
} as const;

/** Correo de bienvenida con copia de las casillas aceptadas (texto y HTML). */
export function welcomeEmail(i: WelcomeEmailInput): { subject: string; text: string; html: string } {
  const c = COPY[i.locale];
  const date = i.acceptedAt.toLocaleString(c.dateLocale, { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';
  const clauses = CLAUSES.filter((cl) => i.acceptedClauses.includes(cl.key)).map((cl) => cl.text[i.locale]);
  const paras = [c.intro, ...c.body, ...(i.ucits ? [c.ucits] : [])];

  const text = [
    c.hello(i.name), '', ...paras.flatMap((p) => [p, '']),
    `${c.acceptedTitle}`, c.acceptedMeta(date, i.version), ...clauses.map((t) => `✓ ${t}`), '',
    `${c.fullTerms}: ${i.termsUrl}`, '', c.closing, c.team, i.siteUrl, '', c.footer,
  ].join('\n');

  const p = (t: string) => `<p style="margin:0 0 14px;line-height:1.6;color:#1e293b">${esc(t)}</p>`;
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
<h1 style="margin:0 0 18px;font-size:22px;color:#0f172a">BuyHoldTime</h1>
${p(c.hello(i.name))}${paras.map(p).join('')}
<div style="margin:22px 0;padding:16px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc">
<h2 style="margin:0 0 6px;font-size:15px;color:#0f172a">${esc(c.acceptedTitle)}</h2>
<p style="margin:0 0 10px;font-size:12px;color:#64748b">${esc(c.acceptedMeta(date, i.version))}</p>
<ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.5;color:#334155">${clauses.map((t) => `<li style="margin-bottom:6px">${esc(t)}</li>`).join('')}</ul>
<p style="margin:12px 0 0;font-size:13px"><a href="${esc(i.termsUrl)}" style="color:#0f766e">${esc(c.fullTerms)}</a></p>
</div>
${p(c.closing)}<p style="margin:0 0 20px;color:#1e293b"><strong>${esc(c.team)}</strong><br><a href="${esc(i.siteUrl)}" style="color:#0f766e">${esc(i.siteUrl.replace(/^https?:\/\//, ''))}</a></p>
<p style="margin:0;font-size:11px;color:#94a3b8">${esc(c.footer)}</p>
</div></body></html>`;
  return { subject: c.subject, text, html };
}

/** Casillas en el idioma pedido, para el formulario. */
export const clausesFor = (locale: Locale) => CLAUSES.map((c) => ({ key: c.key, required: c.required, text: c.text[locale] }));
