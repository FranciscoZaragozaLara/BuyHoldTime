import { bestBuy, bestSell, changeSince, closeOnOrAfter, clusters, recentEvents, type LadderEvent, type RouteInstruments } from './digest-signals';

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
