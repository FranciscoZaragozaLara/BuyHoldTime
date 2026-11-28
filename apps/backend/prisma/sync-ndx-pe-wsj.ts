import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { databaseUrl } from './db-url';
import { fetchWsjPeHtml, parseWsjPeYields, WSJ_NDX } from '../src/modules/market-data/wsj-pe';

// P/E del Nasdaq 100 automático desde la tabla de WSJ (Birinyi Associates, viernes):
// - NDX_PE (trailing) y NDX_FWD_PE (estimado a 12 meses) en bt_market_data, fecha de corte, source 'wsj-birinyi'.
// Solo de uso interno (licencia): el P/E que se publica del Nasdaq 100 y de QQQ/TQQQ es el propio (NDX_PE_EDGAR,
// BackTesting experimental/feeds/ndx_pe.py; la ficha lo sirve con domain/own-fund-pe.ts). Ya no escribe en
// historical_eps_quarterly de QQQ/TQQQ. Idempotente. Lo corre el cron diario de market-sync (07:15 ET).
const adapter = new PrismaPg({ connectionString: databaseUrl() });
const prisma = new PrismaClient({ adapter });

async function upsertSeries(ticker: string, asOf: string, v: number) {
  const date = new Date(`${asOf}T00:00:00Z`);
  await prisma.btMarketData.upsert({
    where: { ticker_date: { ticker, date } },
    update: { open: v, high: v, low: v, close: v, adjClose: v, source: 'wsj-birinyi', isValidated: true },
    create: { ticker, date, open: v, high: v, low: v, close: v, adjClose: v, volume: BigInt(0), isValidated: true, source: 'wsj-birinyi' },
  });
}

async function main() {
  const row = parseWsjPeYields(await fetchWsjPeHtml(), WSJ_NDX);
  if (!row) throw new Error(`No se encontró la fila ${WSJ_NDX} en la tabla de WSJ (¿cambió el HTML?)`);
  if (!row.trailing) throw new Error(`WSJ sin P/E trailing del Nasdaq 100 para ${row.asOf}`);
  await upsertSeries('NDX_PE', row.asOf, row.trailing);
  if (row.estimate) await upsertSeries('NDX_FWD_PE', row.asOf, row.estimate);
  console.log(`NDX ${row.asOf}: P/E trailing ${row.trailing} · estimado ${row.estimate ?? '—'}`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
