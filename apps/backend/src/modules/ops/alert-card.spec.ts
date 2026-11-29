import { renderEmailHtml, renderTelegram, renderText, subjectOf, type AlertCard } from './alert-card';
import { cardBase } from './card-context';

const cell = (band: number, regime: string, avg12m: number, n = 500) => ({ band, regime, n, pct: 1, avg12m, pos12m: 80, avgMdd: -12, pDd15: 20 });
const strat = (avg: number) => ({ bht: 53.9, trend: 'DOWNTREND', date: '2026-11-24', matrix: { cells: [cell(2, 'DOWNTREND', avg), cell(3, 'DOWNTREND', -9)] } });

describe('tarjeta de aviso', () => {
  const b = cardBase({
    route: 'qqq', date: '2026-11-24',
    half: { deployed: 0, avgPrice: null, today: { bht: 53.9 }, episode: { start: '2026-11-19', peak: 759.66, peakDate: '2026-10-06', peakDays: 35, days: 3, ddMax: -19.9, min: 608.45, minDate: '2026-11-20' } } as any,
    ath: { spx: { pct: -7.9, date: '2026-10-06', price: 7818.93 }, qqq: { pct: -16, date: '2026-10-06', price: 759.66 }, tqqq: { pct: -44, date: '2026-06-02', price: 87.02 } },
    strategies: { spx: strat(15.7), qqq: strat(30.2), tqqq: strat(63.6) }, link: 'https://example.test/es/indicators',
  });
  const card: AlertCard = { ...b, episode: b.drawdown, tone: 'near1', badge: 'AVISO · CERCA DE T1', title: 'Cerca de la ventana de compra T1', lead: 'El pánico <parece> terminar', facts: [{ label: 'VIX/VIX3M', value: '1.035' }], rule: 'Regla', missing: ['voto de volatilidad'], caution: 'Cuidado' };

  test('datos comunes: precio desde la caída, banda, tendencia y celda de la matriz', () => {
    expect(b.instruments[1]).toMatchObject({ name: 'QQQ', dd: -16, ath: 759.66 });
    expect(b.instruments[1].price).toBeCloseTo(638.11, 1);
    expect(b.bht).toMatchObject({ value: 53.9, band: 'Neutral', trend: 'Tendencia bajista' });
    expect(b.matrix?.header).toBe('BHT 50–55 × Tendencia bajista');
    expect(b.matrix?.rows.map((r) => [r.name, r.avg12m])).toEqual([['S&P 500', 15.7], ['QQQ', 30.2], ['TQQQ', 63.6]]);
    expect(b.drawdown?.rows[3]).toEqual({ label: 'Caída máxima del episodio', value: '-19.9% (mínimo $608.45 el 20 nov 2026)' });
  });

  test('correo HTML: secciones, colores, enlace y texto escapado', () => {
    const html = renderEmailHtml(card, 'BuyHoldTime');
    for (const s of ['AVISO · CERCA DE T1', 'Mercado en ese momento', 'BHT Index', 'Qué suele pasar en los siguientes 12 meses', 'Episodio de caída', 'Por qué se activó', 'Ver en BuyHoldTime', '+30.2%', '-16.0%']) expect(html).toContain(s);
    expect(html).toContain('El pánico &lt;parece&gt; terminar');
    expect(html).not.toContain('<parece>');
    expect(subjectOf(card, 'BuyHoldTime')).toBe('🟡 BuyHoldTime: AVISO · CERCA DE T1 · Cerca de la ventana de compra T1 — Nasdaq-100 · 24 nov 2026');
  });

  test('Telegram: solo etiquetas permitidas y menos de 4,000 caracteres; texto plano completo', () => {
    const tg = renderTelegram(card, 'BuyHoldTime');
    expect(tg.length).toBeLessThan(4000);
    const tags = [...tg.matchAll(/<\/?([a-z]+)/g)].map((m) => m[1]);
    expect(new Set(tags)).toEqual(new Set(['b', 'pre', 'i', 'a']));
    expect(tg).toContain('&lt;parece&gt;');
    expect(tg).toContain('S&amp;P 500'); // Telegram rechaza un & sin escapar
    expect(tg).not.toMatch(/&(?!amp;|lt;|gt;|quot;)/);
    const txt = renderText(card, 'BuyHoldTime');
    expect(txt).toContain('QQQ: $638.11 · -16.0% desde su máximo');
    expect(txt).toContain('QQQ: +30.2% promedio · 80% de las veces positivo');
  });
});
