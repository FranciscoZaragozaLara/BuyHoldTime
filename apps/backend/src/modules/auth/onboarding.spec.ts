import { CLAUSES, REQUIRED_CLAUSES, TERMS_VERSION, clausesFor, needsOnboarding, recommendsUcits, validateOnboarding } from './onboarding';
import { compoundAt, welcomeEmail } from './welcome-email';
import { mailerFromEnv } from '../mail/mailer';

const valid = {
  displayName: '  Ana   María López ', country: 'mx', taxResidency: 'OTHER', taxCountry: 'MX',
  favoriteBroker: 'interactive_brokers', brokers: ['gbm', 'gbm'], experience: '1to3', instruments: ['VOO', 'SGOV', 'IB01'],
  optionsExperience: 'basic', riskTolerance: 'moderate', horizon: 'gt10',
  acceptedClauses: [...REQUIRED_CLAUSES, 'marketing'], locale: 'es',
};

describe('validateOnboarding', () => {
  it('normaliza nombre, país, brokers (incluye el favorito, sin duplicados) y opt-in', () => {
    const r = validateOnboarding(valid);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.displayName).toBe('Ana María López');
    expect(r.data.country).toBe('MX');
    expect(r.data.brokers).toEqual(['interactive_brokers', 'gbm']);
    expect(r.data.marketingOptIn).toBe(true);
    expect(r.data.taxCountry).toBe('MX');
  });

  it('exige todas las casillas obligatorias; marketing es opcional', () => {
    const sinRenuncia = validateOnboarding({ ...valid, acceptedClauses: REQUIRED_CLAUSES.filter((k) => k !== 'no_claims') });
    expect(sinRenuncia).toEqual({ ok: false, errors: ['acceptedClauses'] });
    const sinMarketing = validateOnboarding({ ...valid, acceptedClauses: REQUIRED_CLAUSES });
    expect(sinMarketing.ok && sinMarketing.data.marketingOptIn).toBe(false);
  });

  it('residencia fiscal fuera de EE. UU. pide el país; en EE. UU. lo ignora', () => {
    expect(validateOnboarding({ ...valid, taxCountry: '' })).toEqual({ ok: false, errors: ['taxCountry'] });
    const us = validateOnboarding({ ...valid, taxResidency: 'US', taxCountry: 'MX' });
    expect(us.ok && us.data.taxCountry).toBeNull();
  });

  it('rechaza valores fuera de las listas y reporta cada campo', () => {
    const r = validateOnboarding({ ...valid, displayName: 'A', country: 'Mexico', favoriteBroker: 'mybank', instruments: ['VOO', 'DOGE'], experience: 'x', optionsExperience: undefined });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toEqual(expect.arrayContaining(['displayName', 'country', 'favoriteBroker', 'instruments', 'experience', 'optionsExperience']));
  });
});

describe('needsOnboarding', () => {
  it('pide el cuestionario sin alta o con términos de otra versión', () => {
    expect(needsOnboarding(null, null)).toBe(true);
    expect(needsOnboarding({ onboardedAt: null }, TERMS_VERSION)).toBe(true);
    expect(needsOnboarding({ onboardedAt: new Date() }, '2026-11-12')).toBe(true);
    expect(needsOnboarding({ onboardedAt: new Date() }, TERMS_VERSION)).toBe(false);
  });
});

describe('casillas y correo de bienvenida', () => {
  it('cada casilla está en es y en; la renuncia a reclamaciones es obligatoria', () => {
    for (const c of CLAUSES) expect(c.text.es.length > 20 && c.text.en.length > 20).toBe(true);
    expect(REQUIRED_CLAUSES).toEqual(expect.arrayContaining(['terms', 'own_decisions', 'no_claims', 'risk', 'adult']));
    expect(clausesFor('en').find((c) => c.key === 'no_claims')?.text).toMatch(/waive/);
  });

  it('incluye las casillas aceptadas, la versión, el enlace a términos y escapa el nombre', () => {
    const m = welcomeEmail({
      name: '<Ana>', locale: 'es', acceptedAt: new Date('2026-12-02T18:00:00Z'), version: TERMS_VERSION,
      acceptedClauses: REQUIRED_CLAUSES, termsUrl: 'https://buyholdtime.com/es/terms', siteUrl: 'https://buyholdtime.com', ucits: true,
    });
    expect(m.subject).toMatch(/bienvenida/);
    expect(m.html).toContain('&lt;Ana&gt;');
    expect(m.html).not.toContain('<Ana>');
    expect(m.text).toContain(TERMS_VERSION);
    expect(m.text).toContain('https://buyholdtime.com/es/terms');
    expect(m.text).toContain('renuncio a presentar demandas');
    expect(m.text).toContain('UCITS');
    expect(m.text).not.toContain('novedades, artículos'); // marketing no aceptado
    expect(m.text).toMatch(/años, no en días/);
    // Casos de paciencia y disciplina, interés compuesto ilustrativo y botón a la plataforma
    for (const who of ['Warren Buffett', 'Ronald Read', 'Grace Groner']) expect(m.html).toContain(who);
    expect(m.text).toMatch(/Ilustrativo/);
    expect(m.html).toContain('href="https://buyholdtime.com/es"');
  });

  it('interés compuesto del ejemplo: 10,000 al 10% anual', () => {
    expect(compoundAt(10)).toBe(25937);
    expect(compoundAt(20)).toBe(67275);
    expect(compoundAt(30)).toBe(174494);
  });

  it('versión en inglés sin la tarjeta UCITS si la residencia fiscal es EE. UU.', () => {
    const m = welcomeEmail({
      name: 'Ann', locale: 'en', acceptedAt: new Date('2026-12-02T18:00:00Z'), version: TERMS_VERSION,
      acceptedClauses: REQUIRED_CLAUSES, termsUrl: 'https://x.com/en/terms', siteUrl: 'https://x.com', ucits: false,
    });
    expect(m.subject).toMatch(/^Welcome/);
    expect(m.text).not.toContain('UCITS');
    expect(m.text).toContain('Patience');
  });

  it('UCITS solo para residencia fiscal fuera de EE. UU.', () => {
    expect(recommendsUcits('OTHER')).toBe(true);
    expect(recommendsUcits('US')).toBe(false);
  });
});

describe('mailerFromEnv', () => {
  it('sin credenciales no hay mailer; MAIL_* tiene prioridad sobre SMTP_* y 587 usa STARTTLS', async () => {
    expect(mailerFromEnv({})).toBeNull();
    const calls: any[] = [];
    const sent: any[] = [];
    const fake = ((opts: any) => { calls.push(opts); return { sendMail: async (m: any) => { sent.push(m); } }; }) as any;
    const m = mailerFromEnv({ MAIL_SMTP_HOST: 'smtp.resend.com', MAIL_SMTP_PORT: '587', MAIL_SMTP_USER: 'resend', MAIL_SMTP_PASS: 'k', MAIL_FROM: 'BuyHoldTime <hola@x.com>', SMTP_USER: 'gmail', SMTP_PASS: 'g' }, fake)!;
    expect(calls[0]).toMatchObject({ host: 'smtp.resend.com', port: 587, secure: false, auth: { user: 'resend' } });
    await m.send({ to: 'a@b.com', subject: 's', text: 't' });
    expect(sent[0]).toMatchObject({ from: 'BuyHoldTime <hola@x.com>', to: 'a@b.com' });
  });

  it('el error no expone la contraseña', async () => {
    const fake = (() => ({ sendMail: async () => { throw Object.assign(new Error('auth failed pass=secret'), { code: 'EAUTH' }); } })) as any;
    const m = mailerFromEnv({ SMTP_USER: 'u', SMTP_PASS: 'secret' }, fake)!;
    await expect(m.send({ to: 'a@b.com', subject: 's', text: 't' })).rejects.toThrow('Correo no enviado (EAUTH)');
  });
});
