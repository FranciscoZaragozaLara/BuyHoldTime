// Estudio (dic-2026): el crédito (BAA10Y → HY del modelo) llega ~2 días hábiles después de su fecha, pero la historia de
// las escaleras lo usaba el mismo día. ¿Cambian las compras, ventas y la red si se retrasa 1–3 sesiones?
// Resultado (antes de aplicarlo): QQQ 15.76% → 15.33–15.41% y caída −42% → −50% (T0 el 17-sep-2001: aquí el retraso
// es por sesiones del S&P 500, que cerró del 11 al 14-sep, y usa el crédito previo al ataque). La app aplica el rezago
// en días hábiles sobre BAA10Y (thermo-history.ts PUB_LAG_BDAYS): el dato del 13-sep ya llega el 17 y T0 sigue bloqueada.
//   npx ts-node prisma/credit-lag-study.ts
import { Pool } from 'pg';
import { databaseUrl } from './db-url';
import { computeSellTranches, computeTranches, loadTrancheSeries, prepareTranches, type BuyEvent, type SellEvent, type TrancheSeries } from '../src/modules/backtesting/tranches';
import { simulateReentry, NET_RULE, systemSince } from '../src/modules/backtesting/reentry';

const shift = (a: (number | null)[], k: number) => a.map((_, i) => (i - k >= 0 ? a[i - k] : null));
(async () => {
  const pool = new Pool({ connectionString: databaseUrl() });
  const s0 = await loadTrancheSeries((sql) => pool.query(sql).then((r) => r.rows));
  await pool.end();
  for (const [route, from] of [['qqq', '1999-03-10'], ['voo', '1993-06-01']] as const) {
    const base: Record<string, Set<string>> = {};
    console.log(`\n=== ${route.toUpperCase()}`);
    for (const k of [0, 1, 2, 3]) {
      const s: TrancheSeries = { ...s0, oas: shift(s0.oas, k) };
      const P = prepareTranches(s, route), last = s.dates[s.dates.length - 1];
      const buys: BuyEvent[] = [], sells: SellEvent[] = [];
      computeTranches(P, last, 'half', { onFire: (e) => buys.push(e) });
      computeSellTranches(P, last, (e) => sells.push(e));
      const net = simulateReentry(P, NET_RULE).netEvents;
      const ev = new Set([...buys.map((e) => `${e.date} ${e.id}`), ...sells.map((e) => `${e.date} ${e.id}`), ...net.map((e) => `${e.date} R:${e.rule}`)]);
      const sys = systemSince(P, from)!;
      const yrs = (Date.parse(sys.today) - Date.parse(sys.from)) / (365.25 * 864e5);
      const cagr = ((1 + sys.system.pct / 100) ** (1 / yrs) - 1) * 100;
      if (k === 0) { base.ev = ev; console.log(`retraso 0 (actual): ${ev.size} eventos · CAGR sistema ${cagr.toFixed(2)}% · caída ${sys.system.maxDd.pct.toFixed(1)}%`); continue; }
      const gone = [...base.ev].filter((x) => !ev.has(x)).sort(), added = [...ev].filter((x) => !base.ev.has(x)).sort();
      console.log(`retraso ${k} sesión(es): ${ev.size} eventos · CAGR ${cagr.toFixed(2)}% · caída ${sys.system.maxDd.pct.toFixed(1)}% · desaparecen ${gone.length}: ${gone.slice(0, 8).join(', ')} · aparecen ${added.length}: ${added.slice(0, 8).join(', ')}`);
    }
  }
})();
