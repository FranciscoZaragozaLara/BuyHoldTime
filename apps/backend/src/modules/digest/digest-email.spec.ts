import { digestEmail, partValue } from './digest-email';
import type { DigestData } from './digest-data';
import { BHT_CUTS, bhtBand, changeArrow, changeColor, EMAIL, fmtPct } from '../mail/email-theme';
import { unsubscribeHeaders, unsubscribeToken, unsubscribeUrl, verifyUnsubscribe } from '../mail/unsubscribe';

const data: DigestData = {
  date: '2026-12-02',
  bht: {
    value: 62.4, prev: 61.9, monthAgo: 58.0, trend: 'PULLBACK', hyBonus: 2, liqBonus: 0, oilBonus: 0,
    parts: [
      { key: 'CAPE', score: 63, weight: 20, value: 38.25 },
      { key: 'FWD', score: 36, weight: 10, value: null, band: 'Caro' },
      { key: 'CPI', score: 69, weight: 10, value: 3.95 },
      { key: 'FG', score: 32, weight: 10, value: 32.4 },
    ],
  },
  bhtMonthly: [{ month: '2026-01', value: 55 }, { month: '2026-12', value: 62 }],
  indices: [
    { symbol: '^GSPC', name: 'S&P 500', date: '2026-12-02', close: 7401.26, day: -0.03, m1: 1.2, ytd: 18.4 },
    { symbol: 'QQQ', name: 'Nasdaq-100', date: '2026-12-02', close: 666.26, day: -0.58, m1: 0.9, ytd: 21 },
  ],
  topCap: [{ symbol: 'AAPL', name: 'Apple Inc.', cap: 5.1e12, date: '2026-12-02', close: 350.95, day: -0.07, m1: 2, ytd: 30 }],
  gainers: [{ symbol: 'XYZ', name: '<Script> Corp', cap: 3e9, date: '2026-12-02', close: 12, day: 8.5, m1: null, ytd: null }],
};

describe('digestEmail', () => {
  const m = digestEmail(data, { name: 'Ana', ucits: true }, 'es', { siteUrl: 'https://buyholdtime.com', unsubscribeUrl: 'https://buyholdtime.com/backend/mail/unsubscribe?u=1&t=x&l=es' });

  it('asunto con BHT, banda y S&P 500', () => {
    expect(m.subject).toContain('BHT 62.4'); // es-MX usa punto decimal
    expect(m.subject).toContain('Codicia');
    expect(m.subject).toContain('S&P 500 -0.03%');
  });

  it('incluye todas las secciones, la invitación a la Estrategia del momento y la baja', () => {
    for (const s of ['Termómetro BHT', 'Indicadores del termómetro', 'Evolución del BHT en el último año', 'Estrategia del momento', 'Instrumentos principales', 'Top 5 por capitalización', 'Mayores alzas de la sesión', 'Dejar de recibir']) {
      expect(m.html).toContain(s);
    }
    expect(m.html).toContain('href="https://buyholdtime.com/es"');
    expect(m.text).toContain('https://buyholdtime.com/backend/mail/unsubscribe');
  });

  it('FWD solo como banda (licencia) y UCITS para residencia fiscal fuera de EE. UU.', () => {
    expect(partValue(data.bht.parts[1], 'es')).toBe('Caro');
    expect(partValue(data.bht.parts[1], 'en')).toBe('Expensive');
    expect(m.text).toContain('CSPX');
    expect(digestEmail(data, { name: 'Ann', ucits: false }, 'en', { siteUrl: 'https://x.com' }).text).not.toContain('CSPX');
  });

  it('escapa nombres de empresas y usa la paleta de bandas', () => {
    expect(m.html).toContain('&lt;Script&gt; Corp');
    expect(m.html).not.toContain('<Script>');
    expect(m.html).toContain(bhtBand(62.4, 'es').color);
  });

  it('en inglés', () => {
    const en = digestEmail(data, { name: 'Ann', ucits: false }, 'en', { siteUrl: 'https://x.com' });
    expect(en.subject).toMatch(/Summary for/);
    expect(en.html).toContain('Strategy of the moment');
    expect(en.html).not.toContain('Unsubscribe from this summary'); // sin URL de baja no hay enlace
  });

  it('formato de variaciones', () => {
    expect(fmtPct(1.234, 'en')).toBe('+1.23%');
    expect(fmtPct(-0.5, 'es')).toBe('-0.50%');
    expect(fmtPct(null, 'es')).toBe('—');
    // Una variación que redondea a cero no lleva flecha ni color (antes: «▼ -0.00%» en AMZN).
    expect(fmtPct(-0.0038, 'en')).toBe('0.00%');
    expect(changeArrow(-0.0038)).toBe('');
    expect(changeColor(-0.0038)).toBe(EMAIL.muted);
    expect(m.html).not.toContain('S&amp;P 500</strong><br>'); // sin el nombre repetido
    expect(BHT_CUTS).toEqual([40, 50, 62, 70]);
  });
});

describe('baja con un clic', () => {
  it('token HMAC estable, verificable y distinto por usuario', () => {
    const t = unsubscribeToken('u1', 's3cret');
    expect(verifyUnsubscribe('u1', t, 's3cret')).toBe(true);
    expect(verifyUnsubscribe('u2', t, 's3cret')).toBe(false);
    expect(verifyUnsubscribe('u1', t, 'otro')).toBe(false);
    expect(verifyUnsubscribe('u1', '', 's3cret')).toBe(false);
  });
  it('URL y encabezados RFC 8058', () => {
    const url = unsubscribeUrl('https://x.com/backend/', 'u 1', 's', 'en');
    expect(url).toMatch(/^https:\/\/x\.com\/backend\/mail\/unsubscribe\?u=u%201&t=[\w-]+&l=en$/);
    expect(unsubscribeHeaders(url)).toEqual({ 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
  });
});
