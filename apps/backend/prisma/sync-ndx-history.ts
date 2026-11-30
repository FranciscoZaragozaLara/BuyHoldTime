// Carga única: cierres diarios del índice Nasdaq-100 (^NDX, Yahoo) de 1985 a 2010 en bt_market_data, para armar el TQQQ
// sintético antes de su inicio real (backtesting/tqqq-synthetic.ts): TQQQ sigue 3× el rendimiento diario del índice, no
// el precio del ETF QQQ (que en 2000 se separaba 3–4% del índice algunos días). Después de feb-2010 se usa el TQQQ real,
// así que no hace falta actualizarla a diario. Idempotente (no duplica fechas).
//   npx ts-node prisma/sync-ndx-history.ts
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { databaseUrl } from './db-url';

const TICKER = '^NDX', FROM = Date.UTC(1985, 0, 1) / 1000, TO = Date.UTC(2011, 0, 1) / 1000;

async function main() {
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl() }) });
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(TICKER)}?period1=${FROM}&period2=${TO}&interval=1d`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`yahoo ${r.status}`);
  const res = (await r.json())?.chart?.result?.[0];
  const ts: number[] = res?.timestamp ?? [], q = res?.indicators?.quote?.[0] ?? {};
  const rows = ts.map((t, i) => ({ t, c: q.close?.[i] as number | null, o: q.open?.[i], h: q.high?.[i], l: q.low?.[i] }))
    .filter((x) => x.c != null && Number.isFinite(x.c))
    .map((x) => {
      const date = new Date(new Date(x.t * 1000).toISOString().slice(0, 10));
      const c = Number(x.c);
      return { ticker: TICKER, date, open: Number(x.o ?? c), high: Number(x.h ?? c), low: Number(x.l ?? c), close: c, adjClose: c, volume: BigInt(0), source: 'yfinance', isValidated: true };
    });
  const { count } = await prisma.btMarketData.createMany({ data: rows, skipDuplicates: true });
  const span = await prisma.btMarketData.aggregate({ where: { ticker: TICKER }, _min: { date: true }, _max: { date: true }, _count: true });
  console.log(`${TICKER}: ${rows.length} cierres de Yahoo, ${count} nuevos · en la BD ${span._count} (${span._min.date?.toISOString().slice(0, 10)} → ${span._max.date?.toISOString().slice(0, 10)})`);
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
