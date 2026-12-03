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
  bhtMonthly: [{ month: '2026-01', close: 55, min: 48.2, max: 61, minDate: '2026-01-20', maxDate: '2026-01-05' }, { month: '2026-12', close: 62, min: 61.5, max: 62.4, minDate: '2026-12-01', maxDate: '2026-12-02' }],
  best30: { date: '2026-11-20', value: 57.3, since: [{ symbol: '^GSPC', pct: 1.2 }, { symbol: 'QQQ', pct: 2.0 }, { symbol: 'TQQQ', pct: 5.8 }] },
  year: { buy: { date: '2026-01-20', value: 48.2, since: [{ symbol: '^GSPC', pct: 9.5 }] }, sell: { date: '2026-05-13', value: 74.9, protection: [{ symbol: 'QQQ', pct: 12.5, lowDate: '2026-06-20', now: -5.8 }, { symbol: 'TQQQ', pct: 33.1, lowDate: '2026-06-20', now: -30.3 }] } },
  indices: [
    { symbol: '^GSPC', name: 'S&P 500', date: '2026-12-02', close: 7401.26, day: -0.03, m1: 1.2, ytd: 18.4 },
    { symbol: 'QQQ', name: 'Nasdaq-100', date: '2026-12-02', close: 666.26, day: -0.58, m1: 0.9, ytd: 21 },
  ],
  topCap: [{ symbol: 'AAPL', name: 'Apple Inc.', cap: 5.1e12, date: '2026-12-02', close: 350.95, day: -0.07, m1: 2, ytd: 30 }],
  gainers: [{ symbol: 'XYZ', name: '<Script> Corp', cap: 3e9, date: '2026-12-02', close: 12, day: 8.5, m1: null, ytd: null }],
  bht30: [{ date: '2026-11-06', value: 66 }, { date: '2026-11-09', value: 68 }, { date: '2026-12-02', value: 62.4 }],
  signals: {
    recent: [{ date: '2026-11-09', id: 'V5', kind: 'sell', route: 'qqq', bht: 68, outcomes: [{ symbol: 'QQQ', pct: 10.4, now: -1.9, lowDate: '2026-11-20' }, { symbol: 'TQQQ', pct: 29.5, now: -9.2, lowDate: '2026-11-20' }] }],
    buy: [
      { route: 'voo', date: '2025-04-04', id: 'T0', bht: 34, bottomDate: '2025-04-08', fromBottomPct: 1.8, rows: [{ symbol: '^GSPC', price: 5074, today: 7401, ret: 45.9 }] },
      { route: 'qqq', date: '2025-04-04', id: 'T0', bht: 34, bottomDate: '2025-04-08', fromBottomPct: 2.1, rows: [{ symbol: 'QQQ', price: 420, today: 666, ret: 58.6 }, { symbol: 'TQQQ', price: 36, today: 52, ret: 44 }],
        exit: { date: '2026-10-28', id: 'V1', bht: 70.3, rows: [{ symbol: 'QQQ', entry: 419.73, exit: 725.61, ret: 72.9 }, { symbol: 'TQQQ', entry: 20.32, exit: 72.36, ret: 256.1 }] } },
    ],
    sell: [{ route: 'qqq', date: '2026-10-28', id: 'V1', bht: 72, peakDate: '2026-10-24', fromPeakPct: -0.6, rebuy: null, until: '2026-12-02',
      rows: [{ symbol: 'QQQ', price: 725.6, peak: 730, trough: 650, holdDD: -11, sellDD: -0.6, gain: 8.9 }] }],
  },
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

  it('30 días con señales, compra más cercana al mínimo y venta más cercana al máximo', () => {
    expect(m.html).toContain('El BHT en los últimos 30 días');
    expect(m.html).toContain('Venta V5');
    expect(m.html).toContain('Vender evitó una caída de hasta');
    // La caída evitada se mide al mínimo posterior; la posición de hoy va aparte.
    expect(m.text).toContain('Vender evitó una caída de hasta: QQQ −10.4% (mínimo 20 nov 2026) · TQQQ −29.5% (mínimo 20 nov 2026); Hoy, frente al precio de venta: QQQ -1.9% · TQQQ -9.2%');
    // Compras del mismo día y tranche en las dos rutas: una sola frase con los tres instrumentos
    expect(m.text.match(/la escalera disparó la compra T0/g)).toHaveLength(1);
    expect(m.text).toContain('S&P 500 +45.9% · QQQ +58.6% · TQQQ +44.0%');
    // Ciclo completo: comprar en T0 y vender en la V más cercana al máximo (solo la ruta que ya vendió)
    expect(m.text).toContain('Y si hubieras vendido con la señal V1 del 28 oct 2026 (BHT 70.3, Codicia extrema), la venta más cercana al máximo del episodio, habrías logrado: QQQ +72.9% · TQQQ +256.1%');
    expect(m.text).toContain('S&P 500: su escalera aún no da señal de venta en este episodio; la posición seguiría abierta.');
    expect(m.text).toContain('a solo 0.6% del máximo del episodio');
    expect(m.text).toContain('QQQ de -11.0% a -0.6%');
    expect(m.text).toContain('hoy llevarías esta ventaja');
    expect(m.html).toContain('Resultados históricos e hipotéticos');
  });

  it('mejor día de compra en 30 días y extremos del año con rango mensual', () => {
    expect(m.html).toContain('Mejor día para comprar según el BHT (30 días)');
    expect(m.text).toContain('★ Mejor día para comprar según el BHT (30 días): 20 nov 2026 · BHT 57.3 — desde entonces: S&P 500 +1.2% · QQQ +2.0% · TQQQ +5.8%');
    expect(m.text).toContain('Mejor momento de compra según el BHT: 20 ene 2026 · BHT 48.2');
    // Venta: protección contra el mínimo del siguiente episodio (solo instrumentos que sí cayeron), no la variación a hoy.
    expect(m.text).toContain('Mejor momento de venta según el BHT: 13 may 2026 · BHT 74.9 — vender ahí te habría protegido de una caída de: QQQ −12.5% (mínimo 20 jun 2026) · TQQQ −33.1% (mínimo 20 jun 2026)');
    expect(m.text).toContain('ene 48–61 (cierre 55)');
    expect(m.html).toContain('🟢');
    expect(m.html).toContain('rango del mes (mín–máx)');
  });

  it('sin caída posterior al mejor momento de venta: se quita la línea y el 🔴', () => {
    const noSell = digestEmail({ ...data, year: { ...data.year!, sell: null } }, { name: 'Ana', ucits: false }, 'es', { siteUrl: 'https://x.com' });
    expect(noSell.text).not.toContain('Mejor momento de venta');
    expect(noSell.html).not.toContain('🔴</td>'); // ícono de la gráfica anual (el 🔴 de otras secciones es legítimo)
    expect(noSell.html).not.toContain('mejor venta');
    expect(noSell.text).toContain('Mejor momento de compra');
  });

  it('sin señales recientes muestra el aviso de espera', () => {
    const quiet = digestEmail({ ...data, signals: { recent: [], buy: [], sell: [] } }, { name: 'Ana', ucits: false }, 'es', { siteUrl: 'https://x.com' });
    expect(quiet.html).toContain('la escalera sigue en espera');
    expect(quiet.html).not.toContain('Las señales del BHT en el último episodio');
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
