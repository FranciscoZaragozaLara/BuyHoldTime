// Estudio (nov-2026): T1 de QQQ no compró en la caída de oct–nov 2026 (−19.9%) porque permiso, veto de crédito y voto
// de volatilidad nunca coincidieron el mismo día. Variantes (opciones de estudio de computeTranches, por defecto apagadas):
//   P5/P10   permiso de T1 válido si la caída tocó el umbral en las últimas 5/10 sesiones del episodio
//   F        veto solo con dato de crédito del día (no el repetido por feriados)
//   R1.25/R1.35  veto solo si además HY ≥ 1.25/1.35 × su mínimo de 12 meses (nivel de peligro)
//   L55      señal por caída del VIX (voto B) con BHT < 55 en lugar de 50 · R1.25+L55 = ambas
//   S50/S55/S60  propuesta del usuario: T1 compra aunque haya veto o falte el voto si BHT < 50/55/60, la volatilidad se
//            acerca (VIX/VIX3M ≤ 1.05 o VIX ≥ 20% bajo su máximo de 20 días) y el crédito no está en nivel de crisis
//   npx ts-node prisma/t1-credit-study.ts
// Por variante: CAGR y caída máxima del sistema real 1× (escaleras de compra y venta, systemSince; VOO desde 1993-06,
// QQQ desde 1999-03), T1 que cambian frente a la base (fecha y precio contra el mínimo del episodio) y oct–nov 2026.
import { Pool } from 'pg';
import { databaseUrl } from './db-url';
import { computeTranches, loadTrancheSeries, prepareTranches, type BuyEvent, type EpisodeSummary, type TrancheOpts } from '../src/modules/backtesting/tranches';
import { systemSince } from '../src/modules/backtesting/reentry';

const SOFT = (bhtMax: number) => ({ t1Soft: { bhtMax, ratioMax: 1.05, vixDrop: 0.2 } });
const ONLY = process.env.ONLY?.split(',');
const ALL: Array<{ key: string; opts: TrancheOpts }> = [
  { key: 'base', opts: {} },
  { key: 'P5', opts: { permitLookback: 5 } },
  { key: 'P10', opts: { permitLookback: 10 } },
  { key: 'F', opts: { vetoFresh: true } },
  { key: 'R1.25', opts: { vetoMinRatio: 1.25 } },
  { key: 'R1.35', opts: { vetoMinRatio: 1.35 } },
  { key: 'S50', opts: SOFT(50) },
  { key: 'S55', opts: SOFT(55) },
  { key: 'S60', opts: SOFT(60) },
  { key: 'S55+P5', opts: { ...SOFT(55), permitLookback: 5 } },
  { key: 'L55', opts: { lvlMaxBht: 55 } },
  { key: 'R1.25+L55', opts: { vetoMinRatio: 1.25, lvlMaxBht: 55 } },
];
const VARIANTS = ONLY ? ALL.filter((v) => v.key === 'base' || ONLY.includes(v.key)) : ALL;
const ROUTES = [['voo', '1993-06-01'], ['qqq', '1999-03-10']] as const;
const pct = (a: number, b: number) => (a / b - 1) * 100;
const sg = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;

async function main() {
  const pool = new Pool({ connectionString: databaseUrl() });
  const s = await loadTrancheSeries((sql) => pool.query(sql).then((r) => r.rows));
  await pool.end();
  const last = s.dates[s.dates.length - 1];
  for (const [route, from] of ROUTES) {
    const P = prepareTranches(s, route);
    console.log(`\n================ ${route.toUpperCase()} (sistema desde ${from})`);
    const runs = VARIANTS.map((v) => {
      const eps: EpisodeSummary[] = [], buys: BuyEvent[] = [];
      computeTranches(P, last, 'half', { ...v.opts, onEpisodeEnd: (e) => eps.push(e), onFire: (e) => buys.push(e) });
      const sys = systemSince(P, from, undefined, undefined, v.opts)!;
      const yrs = (Date.parse(sys.today) - Date.parse(sys.from)) / (365.25 * 864e5);
      return { v, eps, buys, cagr: ((1 + sys.system.pct / 100) ** (1 / yrs) - 1) * 100, dd: sys.system.maxDd.pct, hold: ((1 + sys.hold.pct / 100) ** (1 / yrs) - 1) * 100 };
    });
    const base = runs[0];
    const minOf = (r: typeof base, date: string) => {
      const e = r.eps.find((x) => x.start <= date && (x.end == null || date <= x.end));
      return e?.min ?? null;
    };
    console.log(`hold ${base.hold.toFixed(2)}%`);
    for (const r of runs) {
      const t1 = r.buys.filter((b) => b.id === 'T1');
      const baseT1 = new Set(base.buys.filter((b) => b.id === 'T1').map((b) => b.date));
      const mine = new Set(t1.map((b) => b.date));
      const added = t1.filter((b) => !baseT1.has(b.date)).map((b) => { const m = minOf(r, b.date); return `${b.date} ${b.price.toFixed(2)}${m ? ` (${sg(pct(b.price, m))} vs mín)` : ''}`; });
      const lost = [...baseT1].filter((d) => !mine.has(d));
      const nov = r.buys.filter((b) => b.date >= '2026-10-01').map((b) => `${b.id} ${b.date} ${b.price.toFixed(2)}`).join(', ') || '—';
      console.log(`\n${r.v.key.padEnd(7)} CAGR ${r.cagr.toFixed(2)}% (${r.cagr - base.cagr >= 0 ? '+' : ''}${(r.cagr - base.cagr).toFixed(2)}) · caída máx ${r.dd.toFixed(1)}% · T1 ${t1.length} · oct–nov 2026: ${nov}`);
      if (r !== base) {
        if (added.length) console.log(`        T1 nuevos/movidos: ${added.join(' · ')}`);
        if (lost.length) console.log(`        T1 de la base que ya no ocurren ese día: ${lost.join(', ')}`);
      }
    }
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
