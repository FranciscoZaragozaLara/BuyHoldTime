// Estudio (nov-2026): ¿conviene una estrategia de TQQQ con señales propias en lugar de aplicarle las de QQQ?
// Hoy Drawdowns aplica a TQQQ las operaciones de la escalera de QQQ (mismas fechas y fracciones, systemSince con onPx).
// Portafolio 100% TQQQ + efectivo (con la tasa a 3 meses, DGS3MO), desde 1999-03-10. Antes del TQQQ real (feb-2010) se
// usa un TQQQ sintético: 3 × rendimiento diario de QQQ − 2 × (tasa 3m + margen) − comisión 0.95%, con el margen
// calibrado para igualar el CAGR del TQQQ real 2010–2026.
// Estrategias:
//   QQQ hold / TQQQ hold                       referencias
//   C   escalera de QQQ → TQQQ                 lo que hace el sitio hoy (señales de QQQ)
//   D   escalera con indicadores de TQQQ       las mismas reglas calculadas sobre el precio de TQQQ (umbrales de QQQ)
//   D3  ídem con umbrales escalados a 3×       caídas (1+x)^3 − 1 (−15% → −38.6%…), retroceso 0.97^3
//   F·  filtros clásicos de apalancados        tendencia: TQQQ si QQQ ≥ su SMA n (si no, efectivo o QQQ);
//                                             volatilidad: fuera si la vol. de 20 días de QQQ > hi, vuelve < lo
//   C+F escalera de QQQ con el filtro encima   la parte invertida va a efectivo (o QQQ) con el filtro apagado
//   G   escalera de QQQ con T0–T1 pospuestas a T2 (TQQQ entra más tarde en la caída)
//   npx ts-node prisma/tqqq-strategy-study.ts
import { Pool } from 'pg';
import { databaseUrl } from './db-url';
import { creditAt, loadTrancheSeries, prepareTranches, SELL_CFG, TRANCHE_CFG, CREDIT_CFG, type PreparedTranches } from '../src/modules/backtesting/tranches';
import { simulateReentry, NET_RULE, systemSince } from '../src/modules/backtesting/reentry';

type Num = number | null;
const START = '1999-03-10', REAL = '2010-02-11';
const ffill = (a: Num[]) => { let l: Num = null; return a.map((v) => (v != null && Number.isFinite(v) ? (l = v) : l)); };
const smaArr = (a: Num[], w: number) => a.map((_, k) => { if (k < w - 1) return null; let s = 0; for (let j = k - w + 1; j <= k; j++) { if (a[j] == null) return null; s += a[j] as number; } return s / w; });

type Ev = { k: number; kind: 'sell' | 'buy' | 'net'; f: number; id: string };
/** Fracción de cada operación de la simulación: venta = de las unidades; compra = del efectivo (como systemSince). */
function fractions(P: PreparedTranches, sim: ReturnType<typeof simulateReentry>): Ev[] {
  let ru = 1 / (P.px[sim.k0] as number), rc = 0;
  return sim.trades.map((t) => {
    let f: number;
    if (t.kind === 'sell') { const du = t.amount / t.price; f = ru > 0 ? du / ru : 0; ru -= du; rc += t.amount; }
    else { f = rc > 0 ? t.amount / rc : 0; rc -= t.amount; ru += t.amount / t.price; }
    return { k: t.k, kind: t.kind, f: Math.min(1, Math.max(0, f)), id: t.id };
  });
}

async function main() {
  const pool = new Pool({ connectionString: databaseUrl() });
  const s = await loadTrancheSeries((sql) => pool.query(sql).then((r) => r.rows));
  const rfRows = (await pool.query(`SELECT date::text AS d, close AS v FROM bt_market_data WHERE ticker = 'DGS3MO'`)).rows as Array<{ d: string; v: unknown }>;
  await pool.end();
  const dates = s.dates, N = dates.length;
  const rfMap = new Map(rfRows.map((r) => [r.d, Number(r.v)]));
  const rf = ffill(dates.map((d) => rfMap.get(d) ?? null)).map((v) => (v ?? 0) / 100);
  const Q = ffill(s.qqq);
  const k0 = dates.findIndex((d, k) => d >= START && Q[k] != null);
  const kReal = dates.findIndex((d, k) => d >= REAL && s.tqqq?.[k] != null);
  const kEnd = N - 1;
  const rQ = (k: number) => (Q[k] as number) / (Q[k - 1] as number) - 1;

  // ── TQQQ sintético calibrado ─────────────────────────────────────────────────────────────────────────────────────
  const Treal = ffill(s.tqqq ?? []);
  const synth = (spread: number, from: number, to: number) => {
    const out: number[] = new Array(N).fill(NaN); out[from] = 1;
    for (let k = from + 1; k <= to; k++) out[k] = out[k - 1] * (1 + 3 * rQ(k) - (2 * (rf[k - 1] + spread) + 0.0095) / 252);
    return out;
  };
  const yrs = (a: number, b: number) => (Date.parse(dates[b]) - Date.parse(dates[a])) / (365.25 * 864e5);
  const cagr = (v0: number, v1: number, a: number, b: number) => ((v1 / v0) ** (1 / yrs(a, b)) - 1) * 100;
  const realCagr = cagr(Treal[kReal] as number, Treal[kEnd] as number, kReal, kEnd);
  let lo = -0.05, hi = 0.05;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; const x = synth(m, kReal, kEnd); (cagr(1, x[kEnd], kReal, kEnd) > realCagr ? (lo = m) : (hi = m)); }
  const spread = (lo + hi) / 2;
  const chk = synth(spread, kReal, kEnd);
  let te = 0, n = 0; const yr: Record<string, [number, number, number, number]> = {};
  for (let k = kReal + 1; k <= kEnd; k++) {
    const a = chk[k] / chk[k - 1] - 1, b = (Treal[k] as number) / (Treal[k - 1] as number) - 1; te += (a - b) ** 2; n++;
    const y = dates[k].slice(0, 4); yr[y] ??= [chk[k - 1], 0, Treal[k - 1] as number, 0]; yr[y][1] = chk[k]; yr[y][3] = Treal[k] as number;
  }
  console.log(`TQQQ sintético: margen ${(spread * 100).toFixed(2)}% · CAGR real 2010–${dates[kEnd].slice(0, 4)} ${realCagr.toFixed(2)}% · error de seguimiento ${(Math.sqrt(te / n) * Math.sqrt(252) * 100).toFixed(1)}% anual`);
  console.log('  año: sintético vs real ' + Object.entries(yr).map(([y, v]) => `${y} ${((v[1] / v[0] - 1) * 100).toFixed(0)}/${((v[3] / v[2] - 1) * 100).toFixed(0)}`).join(' · '));
  // Serie completa: sintético hasta feb-2010, real después (encadenado).
  const sy = synth(spread, k0, kReal);
  const T: Num[] = dates.map((_, k) => (k < k0 ? null : k <= kReal ? sy[k] * ((Treal[kReal] as number) / sy[kReal]) : Treal[k]));
  const rT = (k: number) => (T[k] as number) / (T[k - 1] as number) - 1;

  // ── Motor: manga invertida (TQQQ, o QQQ/efectivo con el filtro apagado) + efectivo ───────────────────────────────
  type Park = 'cash' | 'qqq';
  type Run = { vals: number[]; lev: number[]; trades: number };
  const run = (evs: Ev[], on: (k: number) => boolean = () => true, park: Park = 'cash', cashYield = true, asset: 'T' | 'Q' = 'T'): Run => {
    let R = 1, C = 0, q = 0, sw = 0, prevOn = on(k0);
    const vals: number[] = new Array(N).fill(NaN), lev: number[] = new Array(N).fill(NaN);
    const ev = [...evs].sort((a, b) => a.k - b.k);
    for (let k = k0; k <= kEnd; k++) {
      if (k > k0) {
        const r = asset === 'Q' ? rQ(k) : prevOn ? rT(k) : park === 'qqq' ? rQ(k) : rf[k - 1] / 252;
        R *= 1 + r; C *= 1 + (cashYield ? rf[k - 1] / 252 : 0);
      }
      for (; q < ev.length && ev[q].k <= k; q++) {
        const e = ev[q];
        if (e.k < k0) continue;
        if (e.kind === 'sell') { const x = R * e.f; R -= x; C += x; } else { const x = C * e.f; C -= x; R += x; }
      }
      const o = on(k); if (o !== prevOn) sw++; prevOn = o;
      vals[k] = R + C;
      lev[k] = (R / (R + C)) * (asset === 'Q' ? 1 : o ? 3 : park === 'qqq' ? 1 : 0);
    }
    return { vals, lev, trades: evs.filter((e) => e.k >= k0).length + sw };
  };
  const stats = (r: Run, a: number, b: number) => {
    let peak = r.vals[a], dd = 0; const rets: number[] = [];
    let ex = 0, lsum = 0;
    for (let k = a; k <= b; k++) {
      const v = r.vals[k]; if (v > peak) peak = v; dd = Math.min(dd, v / peak - 1);
      if (k > a) { const x = v / r.vals[k - 1] - 1; rets.push(x); ex += x - rf[k - 1] / 252; }
      lsum += r.lev[k];
    }
    const mean = rets.reduce((x, y) => x + y, 0) / rets.length;
    const sd = Math.sqrt(rets.reduce((x, y) => x + (y - mean) ** 2, 0) / rets.length);
    const c = cagr(r.vals[a], r.vals[b], a, b);
    return { cagr: c, dd: dd * 100, mar: c / Math.abs(dd * 100), sharpe: ((ex / rets.length) / sd) * Math.sqrt(252), lev: lsum / (b - a + 1) };
  };

  // ── Señales ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const P = prepareTranches(s, 'qqq');
  const simQ = simulateReentry(P, NET_RULE);
  const evQ = fractions(P, simQ);
  // Réplica: sin rendimiento del efectivo, la escalera de QQQ sobre QQQ debe dar lo mismo que systemSince.
  const ref = systemSince(P, START)!;
  const rep = run(evQ, () => true, 'cash', false, 'Q');
  console.log(`réplica: systemSince QQQ ${ref.system.pct.toFixed(1)}% · motor ${((rep.vals[kEnd] - 1) * 100).toFixed(1)}%`);

  const sT = { ...s, qqq: T };
  const PT = prepareTranches(sT, 'qqq');
  const evD = fractions(PT, simulateReentry(PT, NET_RULE));
  // D3: umbrales de caída de QQQ escalados a 3× ((1+x)^3 − 1) y retroceso de 3% → 0.97^3.
  const sc = (x: number) => ((1 + x / 100) ** 3 - 1) * 100;
  const ndx0 = { ...TRANCHE_CFG.ndx }, pb0 = SELL_CFG.pullback, cdd0 = CREDIT_CFG.dd;
  Object.assign(TRANCHE_CFG.ndx, Object.fromEntries(Object.entries(ndx0).map(([k, v]) => [k, sc(v)])));
  (SELL_CFG as any).pullback = pb0 ** 3; (CREDIT_CFG as any).dd = sc(cdd0);
  const PT3 = prepareTranches(sT, 'qqq');
  const evD3 = fractions(PT3, simulateReentry(PT3, NET_RULE));
  Object.assign(TRANCHE_CFG.ndx, ndx0); (SELL_CFG as any).pullback = pb0; (CREDIT_CFG as any).dd = cdd0;

  // G: compras T0/T1 pospuestas a T2 del mismo episodio (fracción combinada 1 − Π(1 − g)).
  const evG: Ev[] = [];
  let pend: number[] = [];
  for (const e of evQ) {
    if (e.kind === 'buy' && /^T[01]/.test(e.id)) { pend.push(e.f); continue; }
    if (e.kind === 'buy' && /^T2/.test(e.id) && pend.length) { evG.push({ ...e, f: 1 - pend.reduce((p, g) => p * (1 - g), 1 - e.f) }); pend = []; continue; }
    if (e.kind === 'sell' || e.kind === 'net' || /^T[34]/.test(e.id)) {
      if (pend.length && e.kind !== 'sell') { evG.push({ ...e, f: 1 - pend.reduce((p, g) => p * (1 - g), 1 - e.f) }); pend = []; continue; }
      if (e.kind === 'sell') pend = []; // el episodio terminó sin T2: el efectivo queda para el ciclo siguiente
    }
    evG.push(e);
  }

  // Filtros
  const trend = (w: number, band = 0) => {
    const m = smaArr(Q, w); let st = true;
    const o = dates.map((_, k) => { const p = Q[k], x = m[k]; if (p == null || x == null) return st; if (st && p < x * (1 - band)) st = false; else if (!st && p > x * (1 + band)) st = true; return st; });
    return (k: number) => o[k];
  };
  const vol = (hiV: number, loV: number, w = 20) => {
    let st = true; const o: boolean[] = new Array(N).fill(true);
    for (let k = w + 1; k < N; k++) {
      const r: number[] = [];
      for (let j = k - w + 1; j <= k; j++) if (Q[j] != null && Q[j - 1] != null) r.push(Math.log((Q[j] as number) / (Q[j - 1] as number)));
      const m = r.reduce((a, b) => a + b, 0) / r.length;
      const v = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / r.length) * Math.sqrt(252);
      if (st && v > hiV) st = false; else if (!st && v < loV) st = true;
      o[k] = st;
    }
    return (k: number) => o[k];
  };
  const both = (a: (k: number) => boolean, b: (k: number) => boolean) => (k: number) => a(k) && b(k);
  const T200 = trend(200), V30 = vol(0.30, 0.25);

  const rows: Array<[string, Run]> = [
    ['QQQ hold', run([], () => true, 'cash', true, 'Q')],
    ['TQQQ hold', run([])],
    ['C  escalera QQQ → TQQQ (hoy)', run(evQ)],
    ['C  sin rendimiento del efectivo', run(evQ, () => true, 'cash', false)],
    ['D  escalera con indicadores TQQQ', run(evD)],
    ['D3 ídem, umbrales escalados 3×', run(evD3)],
    ['G  T0–T1 pospuestas a T2', run(evG)],
    ['F  SMA200 QQQ → efectivo', run([], T200)],
    ['F  SMA200 QQQ → QQQ', run([], T200, 'qqq')],
    ['F  SMA200 ±2% → efectivo', run([], trend(200, 0.02))],
    ['F  SMA150 → efectivo', run([], trend(150))],
    ['F  SMA250 → efectivo', run([], trend(250))],
    ['F  vol 30/25 → efectivo', run([], V30)],
    ['F  vol 25/20 → efectivo', run([], vol(0.25, 0.20))],
    ['F  vol 35/30 → efectivo', run([], vol(0.35, 0.30))],
    ['F  SMA200 + vol 30/25', run([], both(T200, V30))],
    ['C+F SMA200 → efectivo', run(evQ, T200)],
    ['C+F SMA200 → QQQ', run(evQ, T200, 'qqq')],
    ['C+F SMA200 ±2% → efectivo', run(evQ, trend(200, 0.02))],
    ['C+F vol 30/25 → efectivo', run(evQ, V30)],
    ['C+F vol 30/25 → QQQ', run(evQ, V30, 'qqq')],
    ['C+F SMA200 + vol 30/25', run(evQ, both(T200, V30))],
    ['G+F vol 30/25 → efectivo', run(evG, V30)],
    // Ejecución un día después de la señal (al cierre siguiente), para no depender de operar en el mismo cierre.
    ['C+F vol 30/25 → QQQ (1 día tarde)', run(evQ, (k) => V30(Math.max(0, k - 1)), 'qqq')],
    ['C+F vol 30/25 → efectivo (1 día tarde)', run(evQ, (k) => V30(Math.max(0, k - 1)))],
  ];
  const at = (d: string) => dates.findIndex((x) => x >= d);
  const PERIODS: Array<[string, number, number]> = [
    [`${START.slice(0, 4)}–${dates[kEnd].slice(0, 4)}`, k0, kEnd],
    [`2010–${dates[kEnd].slice(0, 4)} (real)`, kReal, kEnd],
    ['1999–2009', k0, at('2010-01-01') - 1],
    ['2010–2019', at('2010-01-01'), at('2020-01-01') - 1],
    [`2020–${dates[kEnd].slice(0, 4)}`, at('2020-01-01'), kEnd],
  ];
  for (const [name, a, b] of PERIODS) {
    console.log(`\n── ${name} ${'─'.repeat(60)}`);
    console.log(`${'estrategia'.padEnd(34)} ${'CAGR'.padStart(7)} ${'caída'.padStart(7)} ${'MAR'.padStart(5)} ${'Sharpe'.padStart(6)} ${'apal.'.padStart(5)}${a === k0 && b === kEnd ? '  oper.' : ''}`);
    for (const [label, r] of rows) {
      const x = stats(r, a, b);
      console.log(`${label.padEnd(34)} ${x.cagr.toFixed(1).padStart(6)}% ${x.dd.toFixed(1).padStart(6)}% ${x.mar.toFixed(2).padStart(5)} ${x.sharpe.toFixed(2).padStart(6)} ${x.lev.toFixed(2).padStart(5)}${a === k0 && b === kEnd ? `  ${String(r.trades).padStart(5)}` : ''}`);
    }
  }
  // Sensibilidad del filtro de volatilidad sobre la escalera (C+F): ventana, umbral (vuelve 5 puntos abajo) y destino.
  const kWF = at('2013-01-01');
  console.log(`\n── Sensibilidad C+F vol (ventana/umbral → destino): CAGR / caída · 1999–2026 | 2010–2026 | 1999–2012 | 2013–2026`);
  const cBase = rows.find((x) => x[0].startsWith('C  escalera'))![1];
  const fmt = (r: Run, a: number, b: number) => { const x = stats(r, a, b); return `${x.cagr.toFixed(1).padStart(5)} / ${x.dd.toFixed(0).padStart(3)}`; };
  console.log(`${'C (hoy)'.padEnd(20)} ${fmt(cBase, k0, kEnd)} | ${fmt(cBase, kReal, kEnd)} | ${fmt(cBase, k0, kWF - 1)} | ${fmt(cBase, kWF, kEnd)}`);
  const grid: Array<{ key: string; r: Run }> = [];
  for (const w of [10, 20, 40]) for (const h of [0.25, 0.30, 0.35, 0.40]) for (const park of ['cash', 'qqq'] as Park[]) {
    const r = run(evQ, vol(h, h - 0.05, w), park);
    const key = `${w}d ${Math.round(h * 100)}/${Math.round(h * 100) - 5} → ${park === 'qqq' ? 'QQQ' : 'efect.'}`;
    grid.push({ key, r });
    console.log(`${key.padEnd(20)} ${fmt(r, k0, kEnd)} | ${fmt(r, kReal, kEnd)} | ${fmt(r, k0, kWF - 1)} | ${fmt(r, kWF, kEnd)}`);
  }
  // Fuera de muestra: el mejor MAR de 1999–2012, medido en 2013–2026.
  const best = grid.map((g) => ({ ...g, m: stats(g.r, k0, kWF - 1).mar })).sort((a, b) => b.m - a.m)[0];
  const o = stats(best.r, kWF, kEnd), c = stats(cBase, kWF, kEnd);
  console.log(`fuera de muestra: mejor 1999–2012 = ${best.key} (MAR ${best.m.toFixed(2)}) → 2013–2026 CAGR ${o.cagr.toFixed(1)}% caída ${o.dd.toFixed(1)}% MAR ${o.mar.toFixed(2)} · C ${c.cagr.toFixed(1)}% ${c.dd.toFixed(1)}% MAR ${c.mar.toFixed(2)}`);
  const beat = grid.filter((g) => stats(g.r, kWF, kEnd).mar > c.mar).length;
  console.log(`combinaciones con mejor MAR que C en 2013–2026: ${beat} de ${grid.length}; en 1999–2012: ${grid.filter((g) => stats(g.r, k0, kWF - 1).mar > stats(cBase, k0, kWF - 1).mar).length} de ${grid.length}`);
  // Días con el filtro apagado y episodios (20d 30/25).
  const f = vol(0.30, 0.25);
  const offs: string[] = []; let st = -1;
  for (let k = k0; k <= kEnd; k++) { const on = f(k); if (!on && st < 0) st = k; if (on && st >= 0) { offs.push(`${dates[st]}→${dates[k]} (${k - st}d, QQQ ${(((Q[k] as number) / (Q[st] as number) - 1) * 100).toFixed(0)}%)`); st = -1; } }
  if (st >= 0) offs.push(`${dates[st]}→hoy`);
  console.log(`\nFiltro 20d 30/25 apagado ${offs.length} veces: ${offs.join(' · ')}`);

  // ── BHT ultra barato: ¿quedarse en TQQQ aunque el interruptor diga QQQ? (pedido del usuario, 29-nov-2026) ─────────
  // OR: TQQQ si el interruptor está encendido o el BHT < X (al subir de X con la volatilidad alta, vuelve a QQQ).
  // Candado: con BHT < X entra a TQQQ y se queda hasta que el interruptor se encienda solo (volatilidad < 25%).
  const B = ffill(s.bht ?? []);
  const orX = (X: number) => (k: number) => V30(k) || (B[k] != null && (B[k] as number) < X);
  const latchX = (X: number) => {
    const o: boolean[] = new Array(N).fill(true); let latched = false;
    for (let k = 0; k < N; k++) {
      const v = V30(k);
      if (v) latched = false; else if (B[k] != null && (B[k] as number) < X) latched = true;
      o[k] = v || latched;
    }
    return (k: number) => o[k];
  };
  const base30 = run(evQ, V30, 'qqq');
  const cheap: Array<[string, Run]> = [['C+F vol 30/25 → QQQ (base)', base30]];
  for (const X of [25, 20, 15, 10, 5]) {
    cheap.push([`  + BHT < ${X} → TQQQ (OR)`, run(evQ, orX(X), 'qqq')]);
    cheap.push([`  + BHT < ${X} → TQQQ (candado)`, run(evQ, latchX(X), 'qqq')]);
  }
  cheap.push(['C  sin interruptor (siempre TQQQ)', cBase]);
  const EPIS: Array<[string, string, string]> = [['2008–09', '2008-09-01', '2010-06-30'], ['2020', '2020-02-01', '2021-06-30'], ['2001–03', '2001-09-01', '2003-12-31'], ['2011', '2011-07-01', '2012-06-29']];
  console.log(`\n── BHT ultra barato con el interruptor (destino QQQ) · CAGR / caída máx. · episodios: rendimiento del periodo`);
  console.log(`${''.padEnd(34)} ${'1999–2026'.padStart(14)} ${'2010–2026'.padStart(14)} ${'2013–2026'.padStart(14)} ` + EPIS.map(([n]) => n.padStart(9)).join(' '));
  for (const [label, r] of cheap) {
    const f = (a: number, b: number) => { const x = stats(r, a, b); return `${x.cagr.toFixed(1).padStart(5)} / ${x.dd.toFixed(0).padStart(3)}`.padStart(14); };
    const ep = EPIS.map(([, a, b]) => { const i = at(a), j = at(b); return `${((r.vals[j] / r.vals[i] - 1) * 100).toFixed(0)}%`.padStart(9); }).join(' ');
    console.log(`${label.padEnd(34)} ${f(k0, kEnd)} ${f(kReal, kEnd)} ${f(kWF, kEnd)} ${ep}`);
  }
  // Mitad y mitad: con el interruptor apagado y BHT < X, la parte invertida queda 50% TQQQ / 50% QQQ (en vez de 100%
  // QQQ). Cada parte evoluciona sola y solo se rebalancea cuando cambia el objetivo; las ventas salen en proporción y
  // las compras entran con la mezcla objetivo.
  const runMix = (target: (k: number) => number): Run => {
    let Rt = 1, Rq = 0, C = 0, q = 0, sw = 0, tPrev = -1;
    const vals: number[] = new Array(N).fill(NaN), lev: number[] = new Array(N).fill(NaN);
    for (let k = k0; k <= kEnd; k++) {
      if (k > k0) { Rt *= 1 + rT(k); Rq *= 1 + rQ(k); C *= 1 + rf[k - 1] / 252; }
      const f = target(k);
      for (; q < evQ.length && evQ[q].k <= k; q++) {
        const e = evQ[q]; if (e.k < k0) continue;
        if (e.kind === 'sell') { const x = (Rt + Rq) * e.f; Rt -= Rt * e.f; Rq -= Rq * e.f; C += x; } else { const x = C * e.f; C -= x; Rt += x * f; Rq += x * (1 - f); }
      }
      if (f !== tPrev) { const R = Rt + Rq; Rt = R * f; Rq = R * (1 - f); if (tPrev >= 0) sw++; tPrev = f; }
      vals[k] = Rt + Rq + C; lev[k] = (3 * Rt + Rq) / vals[k];
    }
    return { vals, lev, trades: evQ.length + sw };
  };
  const halfOr = (X: number) => (k: number) => (V30(k) ? 1 : B[k] != null && (B[k] as number) < X ? 0.5 : 0);
  const halfLatch = (X: number) => { const g = latchX(X); return (k: number) => (V30(k) ? 1 : g(k) ? 0.5 : 0); };
  const mixRows: Array<[string, Run]> = [['C+F vol 30/25 → QQQ (base, motor mezcla)', runMix((k) => (V30(k) ? 1 : 0))]];
  for (const X of [25, 20, 15, 10, 5]) {
    mixRows.push([`  + BHT < ${X} → ½ TQQQ (OR)`, runMix(halfOr(X))]);
    mixRows.push([`  + BHT < ${X} → ½ TQQQ (candado)`, runMix(halfLatch(X))]);
  }
  mixRows.push(['  + BHT < 10 → TQQQ completo (OR)', runMix((k) => (orX(10)(k) ? 1 : 0))]);
  console.log(`\n── Mitad TQQQ / mitad QQQ con BHT ultra barato · CAGR / caída máx. · episodios`);
  for (const [label, r] of mixRows) {
    const f = (a: number, b: number) => { const x = stats(r, a, b); return `${x.cagr.toFixed(1).padStart(5)} / ${x.dd.toFixed(0).padStart(3)}`.padStart(14); };
    const ep = EPIS.map(([, a, b]) => { const i = at(a), j = at(b); return `${((r.vals[j] / r.vals[i] - 1) * 100).toFixed(0)}%`.padStart(9); }).join(' ');
    let peak = r.vals[k0], pk = k0, best = 0, bp = k0, bt = k0;
    for (let k = k0; k <= kEnd; k++) { if (r.vals[k] > peak) { peak = r.vals[k]; pk = k; } const d = r.vals[k] / peak - 1; if (d < best) { best = d; bp = pk; bt = k; } }
    const x = stats(r, k0, kEnd);
    console.log(`${label.padEnd(42)} ${f(k0, kEnd)} ${f(kReal, kEnd)} ${f(kWF, kEnd)} ${ep}  MAR ${x.mar.toFixed(2)} · caída ${dates[bp]}→${dates[bt]}`);
  }

  // ── Crédito 2007–2009, pérdida adicional antes del piso y burbuja punto com (pedido del usuario, 29-nov-2026) ───
  const cr = dates.map((_, k) => (k >= k0 ? creditAt(P, k) : null));
  const runs = (from: string, to: string, f: (k: number) => boolean) => {
    const out: string[] = []; let st = -1;
    for (let k = at(from); k <= at(to); k++) { const v = f(k); if (v && st < 0) st = k; if (!v && st >= 0) { out.push(`${dates[st]}→${dates[k - 1]}`); st = -1; } }
    if (st >= 0) out.push(`${dates[st]}→…`);
    return out.join(', ') || 'ninguno';
  };
  console.log(`\n── Crédito 2007–2009 (CREDIT_CFG: crisis = divergencia en los últimos 252 días y HY ≥ 1.5× su mínimo de 12 meses; alivio = HY ≥ 10% bajo su máximo de 63 días)`);
  console.log(`divergencias crédito-bolsa: ${runs('2007-01-01', '2009-12-31', (k) => !!cr[k]?.div)}`);
  console.log(`crisis vigente: ${runs('2007-01-01', '2010-06-30', (k) => !!cr[k]?.crisis)}`);
  console.log(`crisis y aliviándose: ${runs('2008-01-01', '2009-12-31', (k) => !!cr[k]?.crisis && !!cr[k]?.easing)}`);
  const kHy = (d: string) => { const k = at(d); return `${d}: HY ${cr[k]?.oas?.toFixed(2)} · ${cr[k]?.ratio?.toFixed(2)}× mín. 12m · ${cr[k]?.fromMax63?.toFixed(1)}% vs máx. 63d`; };
  console.log([kHy('2008-12-15'), kHy('2009-01-20'), kHy('2009-03-09'), kHy('2009-04-15'), kHy('2009-06-01')].join('\n'));
  // Crédito «estresado» (como la red Bv): HY ≥ 1.5× su mínimo de 12 meses y todavía sin alivio (≥ 10% bajo su máximo de 63 días).
  const stressed = (k: number) => (cr[k]?.ratio ?? 0) >= CREDIT_CFG.ratio && !cr[k]?.easing;
  let hyPk = at('2008-01-01'); for (let k = hyPk; k <= at('2009-12-31'); k++) if ((cr[k]?.oas ?? 0) > (cr[hyPk]?.oas ?? 0)) hyPk = k;
  console.log(`pico del HY (modelo Baa×1.91): ${dates[hyPk]} ${cr[hyPk]?.oas?.toFixed(2)}%`);
  console.log(`alivio (HY ≥ 10% bajo su máx. 63d) 2008-10→2009-12: ${runs('2008-10-01', '2009-12-31', (k) => !!cr[k]?.easing)}`);
  console.log(`estresado sin alivio 2008-09→2009-12: ${runs('2008-09-01', '2009-12-31', stressed)}`);
  console.log(`HY < 1.5× su mínimo de 12 meses desde: ${runs('2009-01-01', '2009-12-31', (k) => (cr[k]?.ratio ?? 9) < CREDIT_CFG.ratio)}`);
  // Pérdida adicional: del primer día con BHT < X al piso siguiente de QQQ.
  const entryLoss = (from: string, to: string, X: number) => {
    const ks = dates.map((_, k) => k).filter((k) => k >= at(from) && k <= at(to) && B[k] != null && (B[k] as number) < X);
    if (!ks.length) return `BHT < ${X}: nunca (mínimo ${Math.min(...dates.map((_, k) => k).filter((k) => k >= at(from) && k <= at(to) && B[k] != null).map((k) => B[k] as number)).toFixed(1)})`;
    const e = ks[0]; let lo = e;
    for (let k = e; k <= at(to); k++) if ((Q[k] as number) < (Q[lo] as number)) lo = k;
    const t = ((T[lo] as number) / (T[e] as number) - 1) * 100, qd = ((Q[lo] as number) / (Q[e] as number) - 1) * 100;
    let rec = -1; for (let k = lo; k <= kEnd; k++) if ((T[k] as number) >= (T[e] as number)) { rec = k; break; }
    return `BHT < ${X}: compra ${dates[e]} (BHT ${(B[e] as number).toFixed(1)}, QQQ ${(Q[e] as number).toFixed(2)}) → piso ${dates[lo]} (BHT ${(B[lo] as number).toFixed(1)}): TQQQ ${t.toFixed(1)}%, QQQ ${qd.toFixed(1)}%, mitad y mitad ${((t + qd) / 2).toFixed(1)}% · TQQQ recupera la compra ${rec >= 0 ? dates[rec] : 'nunca'}`;
  };
  console.log('\n── Comprar TQQQ con BHT ultra barato antes del piso');
  for (const X of [15, 10, 5]) console.log(`2008–09 ${entryLoss('2008-01-01', '2009-12-31', X)}`);
  for (const X of [25, 20, 15]) console.log(`2000–03 ${entryLoss('2000-03-10', '2003-12-31', X)}`);
  for (const X of [15, 10]) console.log(`2020    ${entryLoss('2020-01-01', '2020-12-31', X)}`);
  // ½ TQQQ con BHT < 15 solo si no hay crisis de crédito o ya se alivia.
  const credOk = (k: number) => !cr[k]?.crisis || !!cr[k]?.easing;
  const notStressed = (k: number) => !cr[k]?.crisis && !stressed(k);
  const halfCred = (X: number, latch: boolean) => { const g = latch ? latchX(X) : orX(X); return (k: number) => (V30(k) ? 1 : g(k) && credOk(k) ? 0.5 : 0); };
  console.log('\n── ½ TQQQ con BHT < 15 y filtro de crédito (sin crisis o crisis aliviándose)');
  for (const [label, r] of [['½ TQQQ BHT < 15 candado', runMix(halfLatch(15))], ['½ TQQQ BHT < 15 candado + crédito', runMix(halfCred(15, true))], ['½ TQQQ BHT < 15 OR + crédito', runMix(halfCred(15, false))], ['TQQQ completo BHT < 15 candado + crédito', runMix((k) => (V30(k) ? 1 : latchX(15)(k) && credOk(k) ? 1 : 0))]] as Array<[string, Run]>) {
    const f = (a: number, b: number) => { const x = stats(r, a, b); return `${x.cagr.toFixed(1)}% / ${x.dd.toFixed(1)}% (MAR ${x.mar.toFixed(2)})`; };
    console.log(`${label.padEnd(42)} 1999–2026 ${f(k0, kEnd)} · 2010–2026 ${f(kReal, kEnd)} · 2008–10 ${((r.vals[at('2010-06-30')] / r.vals[at('2008-09-01')] - 1) * 100).toFixed(0)}% · 2020–21 ${((r.vals[at('2021-06-30')] / r.vals[at('2020-02-01')] - 1) * 100).toFixed(0)}%`);
  }
  for (const [label, r] of [['½ TQQQ BHT < 15 candado + no estresado', runMix((k) => (V30(k) ? 1 : latchX(15)(k) && notStressed(k) ? 0.5 : 0))], ['½ TQQQ BHT < 15 OR + no estresado', runMix((k) => (V30(k) ? 1 : orX(15)(k) && notStressed(k) ? 0.5 : 0))]] as Array<[string, Run]>) {
    const f = (a: number, b: number) => { const x = stats(r, a, b); return `${x.cagr.toFixed(1)}% / ${x.dd.toFixed(1)}% (MAR ${x.mar.toFixed(2)})`; };
    console.log(`${label.padEnd(42)} 1999–2026 ${f(k0, kEnd)} · 2010–2026 ${f(kReal, kEnd)} · 2008–10 ${((r.vals[at('2010-06-30')] / r.vals[at('2008-09-01')] - 1) * 100).toFixed(0)}% · 2020–21 ${((r.vals[at('2021-06-30')] / r.vals[at('2020-02-01')] - 1) * 100).toFixed(0)}%`);
  }
  console.log(`días con ½ TQQQ (candado + no estresado) 2009: ${runs('2008-09-01', '2010-06-30', (k) => !V30(k) && latchX(15)(k) && notStressed(k))}`);
  console.log(`días con ½ TQQQ (candado + crédito) 2009: ${runs('2008-09-01', '2010-06-30', (k) => halfCred(15, true)(k) === 0.5)} · 2020: ${runs('2020-01-01', '2021-06-30', (k) => halfCred(15, true)(k) === 0.5)}`);
  console.log(`días con ½ TQQQ (candado sin crédito) 2009: ${runs('2008-09-01', '2010-06-30', (k) => halfLatch(15)(k) === 0.5)} · 2020: ${runs('2020-01-01', '2021-06-30', (k) => halfLatch(15)(k) === 0.5)}`);

  // Dónde ocurre la caída máxima 1999–2026 (la excepción compra TQQQ antes del piso de mar-2009).
  for (const [label, r] of [cheap[0], cheap[5], cheap[6]]) {
    let peak = r.vals[k0], pk = k0, best = 0, bp = k0, bt = k0;
    for (let k = k0; k <= kEnd; k++) { if (r.vals[k] > peak) { peak = r.vals[k]; pk = k; } const d = r.vals[k] / peak - 1; if (d < best) { best = d; bp = pk; bt = k; } }
    console.log(`caída máx. ${label.trim()}: ${(best * 100).toFixed(1)}% (${dates[bp]} → ${dates[bt]})`);
  }
  // Días en que la excepción cambia la decisión (interruptor apagado pero BHT < X) y qué hizo QQQ 20/60 sesiones después.
  for (const X of [15, 10, 5]) {
    const days = dates.map((_, k) => k).filter((k) => k >= k0 && !V30(k) && B[k] != null && (B[k] as number) < X);
    const fwd = (h: number) => { const v = days.filter((k) => k + h <= kEnd).map((k) => ((T[k + h] as number) / (T[k] as number) - 1) * 100); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; };
    const qfwd = (h: number) => { const v = days.filter((k) => k + h <= kEnd).map((k) => ((Q[k + h] as number) / (Q[k] as number) - 1) * 100); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; };
    console.log(`BHT < ${X} con el interruptor apagado: ${days.length} días (${[...new Set(days.map((k) => dates[k].slice(0, 7)))].join(' ')}) · promedio a 20/60 sesiones: TQQQ ${fwd(20).toFixed(1)}% / ${fwd(60).toFixed(1)}%, QQQ ${qfwd(20).toFixed(1)}% / ${qfwd(60).toFixed(1)}%`);
  }

  // Años calendario: C contra las mejores alternativas.
  const pick = ['TQQQ hold', 'C  escalera QQQ → TQQQ (hoy)', 'D3 ídem, umbrales escalados 3×', 'F  SMA200 QQQ → efectivo', 'C+F vol 30/25 → efectivo', 'C+F SMA200 → efectivo'];
  console.log(`\n── Años calendario (${pick.map((p, i) => `${i + 1}=${p.trim()}`).join(' · ')})`);
  for (let y = 2000; y <= Number(dates[kEnd].slice(0, 4)); y++) {
    const a = Math.max(k0, at(`${y}-01-01`) - 1), b = y === Number(dates[kEnd].slice(0, 4)) ? kEnd : at(`${y + 1}-01-01`) - 1;
    console.log(`${y} ` + pick.map((p) => { const r = rows.find((x) => x[0] === p)![1]; return `${((r.vals[b] / r.vals[a] - 1) * 100).toFixed(0).padStart(6)}%`; }).join(' '));
  }
  // Eventos de D3 contra C en 2020–2026 (para ver qué cambia con señales propias).
  const lab = (e: Ev) => `${dates[e.k]} ${e.id} ${Math.round(e.f * 100)}%`;
  console.log('\nC  2020+:', evQ.filter((e) => dates[e.k] >= '2020-01-01').map(lab).join(' | '));
  console.log('D3 2020+:', evD3.filter((e) => dates[e.k] >= '2020-01-01').map(lab).join(' | '));
  console.log('D  2020+:', evD.filter((e) => dates[e.k] >= '2020-01-01').map(lab).join(' | '));
}
main().catch((e) => { console.error(e); process.exit(1); });
