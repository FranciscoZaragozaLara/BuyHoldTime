import { ladderEventCard, ladderEventsOn } from './ladder-events';
import type { CardBase } from './card-context';

const half: any = { tranches: [
  { id: 'T1', status: 'fired', date: '2022-11-04', price: 270, weight: 0.15, size: 1, lev3x: 0 },
  { id: 'T2', status: 'today', date: '2022-11-11', price: 280.5, weight: 0.25, size: 1, lev3x: 0.3 },
  { id: 'T3', status: 'pending', date: null, price: null, weight: 0.2, size: 0, lev3x: 0.6 },
] };
const sell: any = { creditCycle: false, tranches: [{ id: 'V5', status: 'today', date: '2022-11-11', price: 280.5, weight: 0.25, from3x: 1 }] };
const net: any = { events: [{ date: '2022-09-26', rule: 'Ds', pct: 50, price: 268.2 }, { date: '2022-11-11', rule: 'Bv', pct: 15, price: 280.5 }] };
const base = { route: 'Nasdaq-100 (QQQ / TQQQ)', date: '2022-11-11', instruments: [], bht: { value: 45, band: 'Miedo (oportunidad)', trend: null, trendRead: null }, matrix: null, link: null,
  drawdown: { title: 'Episodio de caída', rows: [] }, sellCycle: { title: 'Ciclo de venta', rows: [] }, netState: { title: 'Efectivo de la venta', rows: [] },
  ctx: { regime: 'PULLBACK', one: 'QQQ', sma: { price: 280.5, sma50: 290, sma200: 282, below200days: 3, deathCross: false } } } as CardBase;

describe('acciones reales de las escaleras', () => {
  test('solo las del día', () => {
    expect(ladderEventsOn('2022-11-11', half, sell, net).map((e) => `${e.kind}:${e.id}`)).toEqual(['buy:T2', 'sell:V5', 'net:Bv']);
    expect(ladderEventsOn('2022-11-14', half, sell, net)).toEqual([]);
  });

  test('tarjetas de compra, venta y red de seguridad', () => {
    const [buy, sale, rescue] = ladderEventsOn('2022-11-11', half, sell, net);
    const b = ladderEventCard('qqq', buy, base);
    expect(b).toMatchObject({ tone: 'buy', badge: 'COMPRA T2', title: 'Desaceleración', episode: { title: 'Episodio de caída' } });
    expect(b.facts).toEqual([{ label: 'Tramo', value: '25%' }, { label: 'Mezcla', value: '70% QQQ · 30% TQQQ' }, { label: 'Precio QQQ', value: '$280.50' }]);
    expect(b.lead).toContain('destina 25% del capital de reentrada');
    const s = ladderEventCard('voo', sale, base);
    expect(s).toMatchObject({ tone: 'sell', badge: 'VENTA V5', title: 'Tendencia rota', episode: { title: 'Ciclo de venta' } });
    expect(s.lead).toContain('reduce 25% de la posición, empezando por UPRO');
    expect(s.rule).toContain('Tendencia rota de VOO después de al menos una venta del ciclo');
    const r = ladderEventCard('qqq', rescue, base);
    expect(r).toMatchObject({ tone: 'net', badge: 'RED DE SEGURIDAD', title: 'Barato con rebote', episode: { title: 'Efectivo de la venta' } });
    expect(r.lead).toBe('La red de seguridad recompra hasta 15% del efectivo de la última venta en QQQ.');
  });
});
