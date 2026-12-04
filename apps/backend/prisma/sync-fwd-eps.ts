import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { databaseUrl } from './db-url';
import { fetchFactsetReport, fwdEpsFromFactset, parseEarningsInsight, pdfText } from '../src/modules/market-data/factset-eps';
import { fetchWsjPeHtml, parseWsjPeYields } from '../src/modules/market-data/wsj-pe';
import { fallbackFwdEps, FWD_EPS_FALLBACK_DAYS } from '../src/modules/market-data/fwd-eps-fallback';

// SPX_FWD_EPS (EPS estimado a 12 meses del S&P 500) del reporte semanal Earnings Insight de FactSet
// (src/modules/market-data/factset-eps.ts), en la fecha del reporte (source 'factset-earnings-insight'). Busca el reporte
// de los días hábiles desde el último cargado (máx. 10 días atrás); sin reporte nuevo no escribe nada.
// Además guarda el P/E estimado de Birinyi de la tabla de WSJ (SPX_FWD_PE_WSJ, interno) como respaldo: si FactSet lleva
// más de FWD_EPS_FALLBACK_DAYS sin reporte, el EPS sigue el cambio relativo del de Birinyi desde el último de FactSet
// (sus niveles difieren ~4–7%, así que nunca se escribe el de Birinyi tal cual).
// DATES=2026-11-06,2026-11-13 carga reportes concretos (relleno). Lo corre el cron diario de market-sync (07:15 ET).
const adapter = new PrismaPg({ connectionString: databaseUrl() });
const prisma = new PrismaClient({ adapter });

const FACTSET_SOURCE = 'factset-earnings-insight';
const LOOKBACK_DAYS = 10;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => iso(new Date(Date.parse(`${s}T00:00:00Z`) + n * 864e5));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
const todayNy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());

async function spxClose(op: 'lte' | 'lt', date: string, skip = 0) {
  const rows = await prisma.btMarketData.findMany({ where: { ticker: '^GSPC', date: { [op]: new Date(`${date}T00:00:00Z`) } }, orderBy: { date: 'desc' }, take: skip + 1 });
  const r = rows[skip];
  return r?.close != null ? { date: iso(r.date), close: Number(r.close) } : null;
}

async function upsert(ticker: string, date: string, v: number, source: string) {
  const d = new Date(`${date}T00:00:00Z`);
  await prisma.btMarketData.upsert({
    where: { ticker_date: { ticker, date: d } },
    update: { open: v, high: v, low: v, close: v, adjClose: v, source, isValidated: true },
    create: { ticker, date: d, open: v, high: v, low: v, close: v, adjClose: v, volume: BigInt(0), isValidated: true, source },
  });
}

/** Carga el reporte de FactSet de una fecha; false si no existe. Lanza si existe pero no se puede leer. */
async function loadFactset(date: string): Promise<boolean> {
  const rep = await fetchFactsetReport(date);
  if (!rep) return false;
  const f = parseEarningsInsight(pdfText(rep.pdf), date);
  if (!f) throw new Error(`FactSet ${date}: no se encontró el P/E forward en el texto (¿cambió el formato?) ${rep.url}`);
  const qe = f.quarterEnd ? await spxClose('lte', f.quarterEnd) : null;
  const prev = await spxClose('lt', date);
  const r = fwdEpsFromFactset(f, qe?.close ?? null, prev?.close ?? null);
  await upsert('SPX_FWD_EPS', date, r.eps, FACTSET_SOURCE);
  console.log(`SPX_FWD_EPS ${date}: FactSet P/E ${f.forwardPe} · EPS ${f.epsChange != null ? `${f.epsChange > 0 ? '+' : ''}${f.epsChange}%` : '—'} desde ${f.quarterEnd ?? '—'} (P/E ${f.quarterPe ?? '—'}) → ${r.eps} [${r.method}${r.gap != null ? `, control ${(r.gap * 100).toFixed(2)}%` : ''}]`);
  return true;
}

/** P/E estimado de Birinyi (WSJ) del S&P 500 en su fecha de corte → SPX_FWD_PE_WSJ. Nunca tumba el sync. */
async function storeWsj(): Promise<void> {
  try {
    const row = parseWsjPeYields(await fetchWsjPeHtml());
    if (!row?.estimate) throw new Error('sin P/E estimado del S&P 500 en la tabla');
    await upsert('SPX_FWD_PE_WSJ', row.asOf, row.estimate, 'wsj-birinyi');
    console.log(`SPX_FWD_PE_WSJ ${row.asOf}: ${row.estimate} (referencia interna)`);
  } catch (e: any) {
    console.warn(`WSJ (respaldo) no disponible: ${e.message}`);
  }
}

/** EPS implícito de Birinyi en una fecha de corte: P/E ÷ cierre de dos sesiones antes (el que mejor reproduce su cálculo). */
async function wsjEpsAt(op: 'lte' | 'lt', date: string) {
  const pe = await prisma.btMarketData.findFirst({ where: { ticker: 'SPX_FWD_PE_WSJ', date: { [op]: new Date(`${date}T00:00:00Z`) } }, orderBy: { date: 'desc' } });
  if (!pe?.close) return null;
  const asOf = iso(pe.date), px = await spxClose('lt', asOf, 1);
  return px ? { date: asOf, eps: px.close / Number(pe.close) } : null;
}

async function main() {
  if (process.env.DATES) {
    for (const d of process.env.DATES.split(',').map((s) => s.trim()).filter(Boolean)) {
      if (!(await loadFactset(d))) throw new Error(`Sin reporte de FactSet para ${d}`);
    }
    return;
  }
  const today = todayNy();
  await storeWsj();
  const lastF = await prisma.btMarketData.findFirst({ where: { ticker: 'SPX_FWD_EPS', source: FACTSET_SOURCE }, orderBy: { date: 'desc' } });
  const lastFDate = lastF ? iso(lastF.date) : null;
  const from = lastFDate && addDays(lastFDate, 1) > addDays(today, -LOOKBACK_DAYS) ? addDays(lastFDate, 1) : addDays(today, -LOOKBACK_DAYS);
  let error: Error | null = null;
  for (let d = today; d >= from; d = addDays(d, -1)) {
    const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (wd === 0 || wd === 6) continue;
    try {
      if (await loadFactset(d)) return;
    } catch (e: any) { error = e; break; }
  }
  const age = lastFDate ? daysBetween(lastFDate, today) : Infinity;
  if (age > FWD_EPS_FALLBACK_DAYS && lastF) {
    const now = await wsjEpsAt('lte', today), then = await wsjEpsAt('lte', lastFDate!);
    const fb = fallbackFwdEps({ date: lastFDate!, eps: Number(lastF.close) }, then, now);
    if (fb) {
      await upsert('SPX_FWD_EPS', fb.date, fb.eps, 'wsj-birinyi-relative');
      console.warn(`FactSet sin reporte desde ${lastFDate} (${age} días): respaldo con el cambio de Birinyi ${then!.eps.toFixed(2)} → ${now!.eps.toFixed(2)} → SPX_FWD_EPS ${fb.date} = ${fb.eps}`);
    } else console.warn(`FactSet sin reporte desde ${lastFDate} (${age} días) y sin dato nuevo de WSJ para el respaldo`);
  } else if (!error) {
    console.log(`Sin reporte nuevo de FactSet (último ${lastFDate ?? '—'}, hace ${age} días)`);
  }
  if (error) throw error;
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
