// Fechas reales de publicación de las series mensuales/trimestrales de FRED (ALFRED, primera publicación de cada dato):
// pone esa fecha en bt_market_data.created_at, que el termómetro usa como «desde cuándo se conoce» el dato
// (thermo-history.ts releaseKeyedSeries) y el monitor de frescura como fecha de publicación. Los datos nuevos ya llegan
// con su fecha (los crons corren a diario); este script corrige la historia cargada en bloque. Idempotente.
// Requiere FRED_API_KEY (apps/backend/.env). No toca valores, solo fechas.
//   npx ts-node prisma/sync-release-dates.ts   [SERIES=CPIAUCSL,GDP]
import 'dotenv/config';
import { Pool } from 'pg';
import { databaseUrl } from './db-url';

const ALL = ['CPIAUCSL', 'CPILFESL', 'M2SL', 'BOGMBASE', 'MSACSR', 'GDP', 'GDPC1'];
const SERIES = process.env.SERIES?.split(',').map((s) => s.trim()).filter(Boolean) ?? ALL;

async function firstReleases(id: string, key: string): Promise<Array<{ date: string; rel: string }>> {
  const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${key}&file_type=json&output_type=4&realtime_start=1776-07-04&realtime_end=9999-12-31`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`FRED ${id}: HTTP ${r.status}`); // sin la URL: lleva la llave
  const j: any = await r.json();
  return (j.observations ?? []).filter((o: any) => o.value !== '.').map((o: any) => ({ date: o.date, rel: o.realtime_start }));
}

async function main() {
  const key = process.env.FRED_API_KEY?.trim();
  if (!key) throw new Error('Define FRED_API_KEY en apps/backend/.env');
  const pool = new Pool({ connectionString: databaseUrl() });
  for (const id of SERIES) {
    const obs = await firstReleases(id, key);
    let changed = 0;
    for (let i = 0; i < obs.length; i += 500) {
      const chunk = obs.slice(i, i + 500);
      const res = await pool.query(
        `UPDATE bt_market_data m SET created_at = (v.rel::date + interval '12 hours')
         FROM (SELECT unnest($2::date[]) AS d, unnest($3::text[]) AS rel) v
         WHERE m.ticker = $1 AND m.date = v.d AND m.created_at::date <> v.rel::date`,
        [id, chunk.map((o) => o.date), chunk.map((o) => o.rel)],
      );
      changed += res.rowCount ?? 0;
    }
    console.log(`${id}: ${obs.length} primeras publicaciones (${obs[0]?.date ?? '—'} → ${obs[obs.length - 1]?.date ?? '—'}) · fechas corregidas ${changed}`);
    await new Promise((r) => setTimeout(r, 800));
  }
  await pool.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
