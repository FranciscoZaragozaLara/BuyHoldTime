import { ladderEventMessage, ladderEventsOn } from './ladder-events';

const half: any = { tranches: [
  { id: 'T1', status: 'fired', date: '2022-11-04', price: 270, weight: 0.15, size: 1, lev3x: 0 },
  { id: 'T2', status: 'today', date: '2022-11-11', price: 280.5, weight: 0.25, size: 1, lev3x: 0.3 },
  { id: 'T3', status: 'pending', date: null, price: null, weight: 0.2, size: 0, lev3x: 0.6 },
] };
const sell: any = { creditCycle: false, tranches: [{ id: 'V5', status: 'today', date: '2022-11-11', price: 280.5, weight: 0.25, from3x: 1 }] };
const net: any = { events: [{ date: '2022-09-26', rule: 'Ds', pct: 50, price: 268.2 }, { date: '2022-11-11', rule: 'Bv', pct: 15, price: 280.5 }] };

describe('acciones reales de las escaleras', () => {
  test('solo las del día', () => {
    expect(ladderEventsOn('2022-11-11', half, sell, net).map((e) => `${e.kind}:${e.id}`)).toEqual(['buy:T2', 'sell:V5', 'net:Bv']);
    expect(ladderEventsOn('2022-11-14', half, sell, net)).toEqual([]);
  });

  test('mensajes de compra, venta y red de seguridad', () => {
    const [buy, sale, rescue] = ladderEventsOn('2022-11-11', half, sell, net);
    const ctx = { bht: 45.2, dd: -30.1 };
    const b = ladderEventMessage('qqq', buy, ctx, 'BHT');
    expect(b.subject).toBe('BHT: COMPRA T2 · Desaceleración en Nasdaq-100 (QQQ / TQQQ)');
    expect(b.text).toContain('Tramo: 25% del capital de reentrada · mezcla 70% QQQ / 30% TQQQ');
    expect(b.text).toContain('Precio QQQ 280.50 · caída -30.1% desde su máximo · BHT 45.2');
    const s = ladderEventMessage('voo', sale, ctx, 'BHT');
    expect(s.subject).toBe('BHT: VENTA V5 · Tendencia rota en S&P 500 (VOO / UPRO)');
    expect(s.text).toContain('Vende 25% de la posición (primero del UPRO)');
    const r = ladderEventMessage('qqq', rescue, ctx, 'BHT');
    expect(r.subject).toBe('BHT: RED DE SEGURIDAD · Barato con rebote en Nasdaq-100 (QQQ / TQQQ)');
    expect(r.text).toContain('Recompra hasta 15% del efectivo de la última venta (en QQQ)');
    for (const m of [b, s, r]) expect(m.text).toContain('Lectura del modelo, no recomendación.');
  });
});
