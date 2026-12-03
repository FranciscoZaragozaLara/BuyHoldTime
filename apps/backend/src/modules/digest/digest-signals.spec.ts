import { bestBuy, bestSell, changeSince, closeOnOrAfter, dropAfter, protectionSince, roundTrip, routeProtection, clusters, recentEvents, type LadderEvent, type RouteInstruments } from './digest-signals';

// Serie diaria sintética: sube a 120 (pico 1-mar), cae a 80 (fondo 1-may), recupera a 130 (hoy 30-jun).
function series(scale = 1) {
  const out: { date: string; close: number }[] = [];
  const pts: [string, number][] = [['2026-01-01', 100], ['2026-03-01', 120], ['2026-05-01', 80], ['2026-06-30', 130]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [d0, v0] = pts[i], [d1, v1] = pts[i + 1];
    const n = (Date.parse(d1) - Date.parse(d0)) / 864e5;
    for (let k = 0; k < n; k++) out.push({ date: new Date(Date.parse(d0) + k * 864e5).toISOString().slice(0, 10), close: (v0 + ((v1 - v0) * k) / n) * scale });
  }
  out.push({ date: '2026-06-30', close: 130 * scale });
  return out;
}
const inst: RouteInstruments = {
  voo: [{ symbol: '^GSPC', series: series() }],
  qqq: [{ symbol: 'QQQ', series: series(2) }, { symbol: 'TQQQ', series: series(0.5) }],
};
const bht = (d: string) => (d < '2026-04-01' ? 72 : 38);

const events: LadderEvent[] = [
  { date: '2026-03-05', id: 'V1', kind: 'sell', route: 'voo' }, // cerca del pico
  { date: '2026-03-25', id: 'V4', kind: 'sell', route: 'voo' },
  { date: '2026-04-20', id: 'T1', kind: 'buy', route: 'voo' },
  { date: '2026-05-02', id: 'T2', kind: 'buy', route: 'voo' }, // cerca del fondo
  { date: '2026-05-20', id: 'T3', kind: 'buy', route: 'voo' },
  { date: '2026-06-15', id: 'V5', kind: 'sell', route: 'qqq' },
];

describe('clusters y cierre', () => {
  it('agrupa por separación en días', () => {
    expect(clusters([{ date: '2026-01-01' }, { date: '2026-02-01' }, { date: '2026-09-01' }], 120).map((c) => c.length)).toEqual([2, 1]);
  });
  it('cierre del día o del siguiente', () => {
    expect(closeOnOrAfter([{ date: '2026-01-02', close: 1 }, { date: '2026-01-05', close: 2 }], '2026-01-03')?.close).toBe(2);
  });
});

describe('compra más cercana al mínimo', () => {
  it('elige T2 (1 día después del fondo) y mide el rendimiento hasta hoy', () => {
    const b = bestBuy(events, 'voo', inst, bht)!;
    expect(b.id).toBe('T2');
    expect(b.bottomDate).toBe('2026-05-01');
    expect(b.fromBottomPct).toBeLessThan(1.5);
    expect(b.bht).toBe(38);
    expect(b.rows[0].symbol).toBe('^GSPC');
    expect(b.rows[0].ret).toBeCloseTo((130 / b.rows[0].price - 1) * 100, 6);
  });
  it('sin compras en la ruta → null', () => {
    expect(bestBuy(events, 'qqq', inst, bht)).toBeNull();
  });
});

describe('venta más cercana al máximo', () => {
  it('elige V1, recompra con la siguiente compra y reduce la caída', () => {
    const s = bestSell(events, 'voo', inst, bht)!;
    expect(s.id).toBe('V1');
    expect(s.peakDate).toBe('2026-03-01');
    expect(s.rebuy).toEqual({ date: '2026-04-20', id: 'T1' });
    const r = s.rows[0];
    expect(r.holdDD).toBeCloseTo((80 / 120 - 1) * 100, 1); // −33%
    expect(r.sellDD).toBeGreaterThan(-3); // vendió a ~1% del pico
    const rebuy = closeOnOrAfter(inst.voo[0].series, '2026-04-20')!.close;
    expect(r.gain).toBeCloseTo((r.price / rebuy - 1) * 100, 6);
    expect(r.gain).toBeGreaterThan(0);
  });
  it('sin recompra posterior: la ventaja va hasta hoy (puede ser negativa)', () => {
    const s = bestSell(events, 'qqq', inst, bht)!;
    expect(s.rebuy).toBeNull();
    expect(s.until).toBe('2026-06-30');
    expect(s.rows.map((r) => r.symbol)).toEqual(['QQQ', 'TQQQ']);
  });
});

describe('eventos recientes', () => {
  it('solo resultados positivos: compra que sube, venta que evitó caída', () => {
    const r = recentEvents(events, '2026-05-01', inst, bht);
    expect(r.map((e) => e.id)).toEqual(['T2', 'T3', 'V5']);
    expect(r[0].outcomes[0].symbol).toBe('^GSPC');
    expect(r[0].outcomes[0].pct).toBeGreaterThan(0);
    expect(r[2].outcomes).toEqual([]); // vendió el 15-jun y el precio siguió subiendo: no hay resultado positivo
  });
});

describe('variación desde una fecha', () => {
  it('todos los instrumentos, con signo', () => {
    const r = changeSince(inst, '2026-03-01');
    expect(r.map((x) => x.symbol)).toEqual(['^GSPC', 'QQQ', 'TQQQ']);
    expect(r[0].pct).toBeCloseTo((130 / 120 - 1) * 100, 6);
    expect(changeSince(inst, '2026-07-01')).toEqual([]);
  });
});

describe('venta reciente: caída evitada al mínimo posterior', () => {
  it('mide contra el peor cierre después de vender (hasta la recompra), no contra hoy', () => {
    // V1 del 5-mar (≈120): el precio cae a 80 (1-may) y la ruta voo recompra con T1 el 20-abr.
    const r = recentEvents(events, '2026-03-01', inst, bht).find((e) => e.id === 'V1')!;
    const o = r.outcomes[0];
    const sold = closeOnOrAfter(inst.voo[0].series, '2026-03-05')!.close;
    const lowToRebuy = closeOnOrAfter(inst.voo[0].series, '2026-04-20')!.close; // mínimo hasta la recompra
    expect(o.lowDate).toBe('2026-04-20');
    expect(o.pct).toBeCloseTo(-(lowToRebuy / sold - 1) * 100, 6);
    expect(o.now).toBeGreaterThan(0); // hoy (130) está arriba del precio de venta
  });
});

describe('dropAfter: protección contra el mínimo del siguiente episodio', () => {
  const pts = (vals: number[]) => vals.map((close, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, close }));
  it('termina cuando el precio recupera el de venta', () => {
    // vende a 100 (día 1), cae a 85, recupera 101 (fin del episodio) y luego cae a 70 (otro episodio, no cuenta)
    const r = dropAfter(pts([100, 95, 85, 92, 101, 80, 70]), '2026-01-01')!;
    expect(r.pct).toBeCloseTo(15, 6);
    expect(r.lowDate).toBe('2026-01-03');
    expect(r.now).toBeCloseTo(-30, 6);
  });
  it('venta temprana: primero sube y después cae debajo del precio de venta', () => {
    const r = dropAfter(pts([100, 104, 108, 96, 90, 95]), '2026-01-01')!;
    expect(r.pct).toBeCloseTo(10, 6);
    expect(r.lowDate).toBe('2026-01-05');
  });
  it('se corta en la recompra (`until`)', () => {
    expect(dropAfter(pts([100, 95, 90, 80]), '2026-01-01', '2026-01-03')?.lowDate).toBe('2026-01-03');
  });
  it('un vaivén de un día arriba del precio de venta no corta el episodio (caso V5 9-nov)', () => {
    const r = dropAfter(pts([100, 99, 101, 102, 95, 90, 96]), '2026-01-01')!;
    expect(r.pct).toBeCloseTo(10, 6);
    expect(r.lowDate).toBe('2026-01-06');
  });
  it('salta un episodio cuyo mínimo quedó arriba del precio de venta', () => {
    const r = dropAfter(pts([100, 110, 103, 112, 95, 99]), '2026-01-01')!;
    expect(r.pct).toBeCloseTo(5, 6);
    expect(r.lowDate).toBe('2026-01-05');
  });
  it('sin caída debajo del precio de venta → null (no hubo protección)', () => {
    expect(dropAfter(pts([100, 101, 103, 102, 105]), '2026-01-01')).toBeNull();
  });
  it('protectionSince: solo instrumentos que cayeron después', () => {
    // 30-jun es el último día: no hay cierres posteriores → sin protección
    expect(protectionSince(inst, '2026-06-30')).toEqual([]);
    expect(protectionSince(inst, '2026-03-01').map((o) => o.symbol)).toEqual(['^GSPC', 'QQQ', 'TQQQ']);
  });
});

describe('routeProtection: mismo episodio para la ruta', () => {
  const pts = (vals: number[]) => vals.map((close, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, close }));
  it('TQQQ se mide en el episodio de QQQ aunque no recupere su propio máximo (caso 15-may-2026)', () => {
    const r = routeProtection([
      { symbol: 'QQQ', series: pts([100, 95, 90, 101, 70]) },   // episodio: días 2–3 (recupera el día 4)
      { symbol: 'TQQQ', series: pts([100, 85, 70, 99, 30]) },   // no recupera; sin la regla tomaría el día 5
    ], '2026-01-01');
    expect(r.map((o) => [o.symbol, o.lowDate])).toEqual([['QQQ', '2026-01-03'], ['TQQQ', '2026-01-03']]);
    expect(r[1].pct).toBeCloseTo(30, 6);
  });
  it('sin episodio en la referencia → sin protección para nadie', () => {
    expect(routeProtection([{ symbol: 'QQQ', series: pts([100, 102, 104]) }, { symbol: 'TQQQ', series: pts([100, 90, 80]) }], '2026-01-01')).toEqual([]);
  });
});

describe('roundTrip: comprar cerca del mínimo y vender cerca del máximo', () => {
  const buy = bestBuy(events, 'voo', inst, bht)!; // T2 del 2-may (fondo)
  const sellCase = (date: string, route: 'voo' | 'qqq' = 'voo') => ({ route, date, id: 'V1', bht: 72, peakDate: date, fromPeakPct: 0, rebuy: null, until: date, rows: [] });
  it('venta posterior a la compra: rendimiento compra → venta por instrumento de la ruta', () => {
    const r = roundTrip(buy, sellCase('2026-06-20'), inst)!;
    const a = closeOnOrAfter(inst.voo[0].series, '2026-05-02')!.close, b = closeOnOrAfter(inst.voo[0].series, '2026-06-20')!.close;
    expect(r.id).toBe('V1');
    expect(r.rows[0]).toEqual({ symbol: '^GSPC', entry: a, exit: b, ret: (b / a - 1) * 100 });
  });
  it('sin venta posterior (la última venta es anterior a la compra) o de otra ruta → null', () => {
    expect(roundTrip(buy, sellCase('2026-03-05'), inst)).toBeNull();
    expect(roundTrip(buy, sellCase('2026-06-20', 'qqq'), inst)).toBeNull();
    expect(roundTrip(buy, null, inst)).toBeNull();
  });
});
