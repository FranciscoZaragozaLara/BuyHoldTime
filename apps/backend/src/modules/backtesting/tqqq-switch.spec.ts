import { switchStateAt, tqqqExecAt, volSwitch, TQQQ_SWITCH_CFG } from './tqqq-switch';
import { systemSince } from './reentry';

describe('tqqqExecAt (ejecución de cada operación de la estrategia TQQQ)', () => {
  const qqq = [100, 110, 99, 99, 108.9];
  const tqqq = [10, 13, 9.1, 9.1, 11.83];
  // Días 0–1 en TQQQ, 2–3 en QQQ (el interruptor se apagó al cierre del día 2), día 4 de vuelta en TQQQ.
  const fracs = [1, 1, 0, 0, 1];
  it('venta: sale de lo que se tenía antes del cierre; el «desde la venta» sigue al interruptor', () => {
    // Venta al cierre del día 2 (el mismo día que el interruptor pasa a QQQ): se vendió TQQQ.
    const e = tqqqExecAt(qqq, tqqq, fracs, 2, 4, 'sell');
    expect(e).toMatchObject({ frac: 1, qqq: 99, tqqq: 9.1 });
    // De 2 a 4 la posición estaba en QQQ (días 3 y 4 rinden con la parte de 2 y 3): 99 → 108.9 = +10%, no el +30% de TQQQ.
    expect(e.pnl).toBeCloseTo(10, 6);
    expect(e.pnlTqqq).toBeCloseTo(30, 6);
    expect(e.pnlQqq).toBeCloseTo(10, 6);
  });
  it('compra: entra en lo que queda tras el cierre y encadena los tramos de cada instrumento', () => {
    const e = tqqqExecAt(qqq, tqqq, fracs, 0, 4, 'buy');
    expect(e.frac).toBe(1);
    // TQQQ días 1–2 (10 → 9.1), QQQ días 3–4 (99 → 108.9): 0.91 × 1.1 − 1
    expect(e.pnl).toBeCloseTo((0.91 * 1.1 - 1) * 100, 6);
    expect(tqqqExecAt(qqq, tqqq, fracs, 2, 4, 'buy').frac).toBe(0);
  });
  it('mitad y mitad pondera los dos rendimientos; sin precio de TQQQ no inventa el rendimiento', () => {
    const e = tqqqExecAt([100, 110], [10, 13], [0.5, 0.5], 0, 1, 'buy');
    expect(e.frac).toBe(0.5);
    expect(e.pnl).toBeCloseTo(0.5 * 30 + 0.5 * 10, 6);
    expect(tqqqExecAt([100, 110], [null, null], [1, 1], 0, 1, 'buy').pnl).toBeNull();
    expect(tqqqExecAt([100, 110], [10, 13], [1, 1], 1, 1, 'sell').pnl).toBe(0);
  });
});

/** Precio con rendimientos diarios alternos ±a (volatilidad anual ≈ a·√252). */
const path = (n: number, a: (k: number) => number) => { const p = [100]; for (let k = 1; k < n; k++) p.push(p[k - 1] * (1 + (k % 2 ? 1 : -1) * a(k))); return p; };

describe('interruptor de volatilidad de TQQQ', () => {
  test('sale arriba de 30%, vuelve debajo de 25% (histéresis)', () => {
    // 0–59 calmo (~8%), 60–99 agitado (~38%), 100–159 intermedio (~27%), 160+ calmo.
    const a = (k: number) => (k < 60 ? 0.005 : k < 100 ? 0.024 : k < 160 ? 0.017 : 0.005);
    const px = path(220, a), d = volSwitch(px);
    expect(d[19].vol).toBeNull();
    expect(d[50].on).toBe(true);
    const off = d.findIndex((x) => !x.on);
    expect(off).toBeGreaterThan(60); expect(off).toBeLessThan(75);
    expect(d[130].on).toBe(false); // ~27%: entre 25 y 30, sigue fuera
    const back = d.findIndex((x, k) => k > off && x.on);
    expect(back).toBeGreaterThan(160);
    const dates = px.map((_, k) => `2020-01-${String(k).padStart(3, '0')}`);
    const st = switchStateAt(dates, px, d, 219);
    expect(st.events.map((e) => e.on)).toEqual([false, true]);
    expect(st).toMatchObject({ on: true, since: dates[back], cfg: TQQQ_SWITCH_CFG });
  });

  test('con el interruptor apagado y BHT < 15 queda mitad y mitad hasta que se enciende (candado)', () => {
    const a = (k: number) => (k < 60 ? 0.005 : k < 100 ? 0.024 : k < 160 ? 0.017 : 0.005);
    const px = path(220, a);
    const bht = px.map((_, k) => (k >= 80 && k < 90 ? 10 : 40)); // BHT < 15 solo 10 días
    const d = volSwitch(px, bht);
    expect(d[79].frac).toBe(0);
    expect(d[80].frac).toBe(0.5);
    expect(d[120].frac).toBe(0.5); // el BHT ya subió, pero sigue mitad y mitad hasta que se enciende
    const back = d.findIndex((x, k) => k > 100 && x.on);
    expect(d[back].frac).toBe(1);
    const st = switchStateAt(px.map((_, k) => `d${k}`), px, d, 219, bht);
    expect(st.events.map((e) => e.frac)).toEqual([0, 0.5, 1]);
    expect(st.events[1].bht).toBe(10);
  });

  test('systemSince con interruptor: la parte invertida pasa a QQQ y regresa', () => {
    const n = 300, dates = Array.from({ length: n }, (_, k) => new Date(Date.UTC(2015, 0, 1 + k)).toISOString().slice(0, 10));
    const qqq = dates.map((_, k) => 100 * 1.001 ** k), tq = dates.map((_, k) => 50 * 1.003 ** k);
    const P: any = { route: 'qqq', s: { dates, bht: dates.map(() => 50), cape: dates.map(() => null), capeMedian20: dates.map(() => null) }, px: qqq, qqq,
      spMax: qqq, qMax: qqq, lastDiv: dates.map(() => -1), oas: dates.map(() => null), oasMin252: dates.map(() => null), oasMax252: dates.map(() => null), oasMax63: dates.map(() => null),
      credDiv: dates.map(() => false), e50: qqq, e200: qqq, slope: qqq, curv: qqq, lower: qqq, spx: qqq, vix: qqq, vix3m: qqq, oasSma20: qqq, vixMax10: qqq, vixMax20: qqq, vixSma20: qqq };
    // Sin escaleras: apagado del día 100 al 200.
    const frac = dates.map((_, k) => (k < 100 || k >= 200 ? 1 : 0));
    const r = systemSince(P, '2015-01-01', tq, 'tqqq', undefined, { frac, park: qqq, parkName: 'QQQ' });
    expect(r).not.toBeNull();
    if (!r) return;
    expect(r.trades.filter((t) => t.kind === 'switch').map((t) => t.id)).toEqual(['TQQQ→QQQ', 'QQQ→TQQQ']);
    // Del día 100 al 199 rinde QQQ (+0.1% diario) en lugar de TQQQ (+0.3%).
    expect(r.system.pct / 100 + 1).toBeCloseTo((tq[99] / tq[0]) * (qqq[199] / qqq[99]) * (tq[n - 1] / tq[199]), 6);
    expect(r.switch).toMatchObject({ onToday: true, fracToday: 1, changes: 2 });
    // Mitad y mitad del día 100 al 199: la mitad rinde como TQQQ y la otra como QQQ (cada parte por su lado).
    const half = dates.map((_, k) => (k < 100 || k >= 200 ? 1 : 0.5));
    const h = systemSince(P, '2015-01-01', tq, 'tqqq', undefined, { frac: half, park: qqq, parkName: 'QQQ' })!;
    const mid = 0.5 * (tq[199] / tq[99]) + 0.5 * (qqq[199] / qqq[99]);
    expect(h.system.pct / 100 + 1).toBeCloseTo((tq[99] / tq[0]) * mid * (tq[n - 1] / tq[199]), 6);
    expect(h.trades.filter((t) => t.kind === 'switch').map((t) => t.id)).toEqual(['TQQQ→½ TQQQ · ½ QQQ', '½ TQQQ · ½ QQQ→TQQQ']);
  });
});
