import { renderEmailHtml, renderTelegram, renderText, subjectOf, type AlertCard } from './alert-card';
import { cardBase, trendNote, type CardBase } from './card-context';

const cell = (band: number, regime: string, avg12m: number, n = 500) => ({ band, regime, n, pct: 1, avg12m, pos12m: 80, avgMdd: -12, pDd15: 20 });
const strat = (avg: number, n = 500, from = '1993-01-29', to = '2025-11-24') => ({ bht: 53.9, trend: 'DOWNTREND', date: '2026-11-24', matrix: { cells: [cell(2, 'DOWNTREND', avg, n), cell(3, 'DOWNTREND', -9)], from, to } });

describe('tarjeta de aviso', () => {
  const b = cardBase({
    route: 'qqq', date: '2026-11-24',
    half: { deployed: 0, avgPrice: null, today: { bht: 53.9 }, episode: { start: '2026-11-19', peak: 759.66, peakDate: '2026-10-06', peakDays: 35, days: 3, ddMax: -19.9, min: 608.45, minDate: '2026-11-20' } } as any,
    ath: { spx: { pct: -7.9, date: '2026-10-06', price: 7818.93 }, qqq: { pct: -16, date: '2026-10-06', price: 759.66 }, tqqq: { pct: -44, date: '2026-06-02', price: 87.02 } },
    strategies: { spx: strat(4.1), qqq: strat(3.3, 500, '1999-03-10'), tqqq: strat(64.8, 64, '2010-02-11') },
    strategies5y: { spx: strat(15.1, 49, '2021-11-24'), qqq: strat(28.5, 49, '2021-11-24'), tqqq: strat(63.4, 0, '2021-11-24') },
    sma: { price: 638.1, sma50: 700, sma200: 650, below200days: 2, deathCross: false }, link: 'https://example.test/es/indicators',
  });
  const card: AlertCard = { ...b, episode: b.drawdown, tone: 'near1', badge: 'AVISO · CERCA DE T1', title: 'Cerca de la ventana de compra T1', lead: 'El pánico <parece> terminar', facts: [{ label: 'VIX/VIX3M', value: '1.035' }], rule: 'Regla', missing: ['voto de volatilidad'], caution: 'Cuidado' };

  test('datos comunes: precio desde la caída, banda, tendencia y celda de la matriz', () => {
    expect(b.instruments[1]).toMatchObject({ name: 'QQQ', dd: -16, ath: 759.66 });
    expect(b.instruments[1].price).toBeCloseTo(638.11, 1);
    expect(b.bht).toMatchObject({ value: 53.9, band: 'Neutral', trend: 'Tendencia bajista', trendRule: 'abajo de su SMA 50 y de su SMA 200' });
    expect(b.bht.routeSma).toBe('QQQ: -8.8% vs su SMA 50 · -1.8% vs su SMA 200 (2 cierres seguidos debajo)');
    expect(b.matrix?.header).toBe('BHT 50–55 con el S&P 500 en tendencia bajista');
    expect(b.matrix?.rows.map((r) => [r.name, r.since, r.all?.avg12m, r.y5?.avg12m])).toEqual([['S&P 500', '1993', 4.1, 15.1], ['QQQ', '1999', 3.3, 28.5], ['TQQQ', '2010', 64.8, 63.4]]);
    expect(b.matrix?.y5Range).toBe('nov 2021 a nov 2025');
    expect(b.drawdown?.rows[3]).toEqual({ label: 'Caída máxima del episodio', value: '-19.9% (mínimo $608.45 el 20 nov 2026)' });
  });

  test('correo HTML: secciones, colores, enlace y texto escapado', () => {
    const html = renderEmailHtml(card, 'BuyHoldTime');
    for (const s of ['AVISO · CERCA DE T1', 'Mercado en ese momento', 'BHT Index y tendencia', 'S&amp;P 500: <b>Tendencia bajista</b>', 'Qué suele pasar en los siguientes 12 meses', 'Desde 1999', 'Últimos 5 años', '+28.5%', 'muestra pequeña', 'sin días con esta combinación', 'Episodio de caída', 'Por qué se activó', 'Ver en BuyHoldTime', '-16.0%']) expect(html).toContain(s);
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
    expect(txt).toContain('QQQ desde 1999: +3.3% promedio · 80% de las veces positivo');
    expect(txt).toContain('QQQ últimos 5 años: +28.5% promedio · 80% de las veces positivo · caída máx. -12.0% (49 días, muestra pequeña)');
    expect(txt).toContain('TQQQ últimos 5 años: sin días con esta combinación');
    expect(tg).toContain('* muestra pequeña');
  });
});

describe('lectura de la tendencia según la acción', () => {
  const base = (regime: string, sma: any = null) => ({ ctx: { regime, one: 'QQQ', sma } }) as CardBase;
  test('V5 explica la ruptura del instrumento aunque el S&P 500 siga en corrección', () => {
    const n = trendNote(base('PULLBACK', { price: 679.35, sma50: 720, sma200: 680.6, below200days: 3, deathCross: false }), { kind: 'sell', id: 'V5' })!;
    expect(n).toBe('QQQ lleva 3 cierres seguidos debajo de su SMA 200: es la ruptura de tendencia que activa V5. El S&P 500 sigue arriba de su SMA 200 (corrección): por ahora la ruptura es del Nasdaq-100.');
    expect(n).not.toMatch(/vigilar/);
  });
  test('una compra con la tendencia en contra no dice «esperar confirmación»', () => {
    const n = trendNote(base('DOWNTREND'), { kind: 'buy', id: 'T1' })!;
    expect(n).toContain('parte del diseño');
    expect(n).not.toMatch(/esperar confirmación/);
    expect(trendNote(base('UPTREND'), { kind: 'buy', id: 'T2' })).toContain('sigue a favor');
  });
});

describe('nota de la matriz', () => {
  const st = { bht: 60.8, trend: 'PULLBACK', date: '2026-11-09', matrix: { cells: [{ band: 3, regime: 'PULLBACK', n: 122, pct: 1, avg12m: 12.6, pos12m: 93, avgMdd: -6, pDd15: 5 }], from: '1993-01-29', to: '2025-11-07' } };
  const mk = (sma200: number) => cardBase({ route: 'qqq', date: '2026-11-09', half: null, ath: { spx: null, qqq: null, tqqq: null },
    strategies: { spx: st, qqq: st, tqqq: st }, sma: { price: 679.35, sma50: 720, sma200, below200days: 3, deathCross: false } });
  test('QQQ debajo de su SMA 200 con el S&P 500 en corrección: promedios posiblemente optimistas', () => {
    expect(mk(680.6).matrix?.note).toContain('pueden ser optimistas para el Nasdaq-100');
    expect(mk(600).matrix?.note).toBeNull();
  });
});
