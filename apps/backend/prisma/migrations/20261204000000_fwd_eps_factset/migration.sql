-- SPX_FWD_EPS pasa a FactSet (prisma/sync-fwd-eps.ts). Los puntos de WSJ/Birinyi (6-nov a 4-dic-2026: P/E semanal ÷ cierre
-- del viernes, ±5% de ruido por semana y ~7% por debajo del nivel Yardeni/FactSet) salen de SPX_FWD_EPS y quedan como su
-- P/E original en SPX_FWD_PE_WSJ (P/E = cierre de ese día ÷ EPS guardado), la referencia interna del respaldo.
-- Después: DATES=2026-11-06,2026-11-13,2026-11-20,2026-12-04 npx tsx prisma/sync-fwd-eps.ts y el termómetro/BHT con
-- FROM=2026-11-06 (compute-thermo-history.ts y compute-bht-forward.ts). Idempotente.
INSERT INTO "bt_market_data" ("id", "ticker", "date", "open", "high", "low", "close", "adj_close", "volume", "source", "is_validated")
SELECT gen_random_uuid()::text, 'SPX_FWD_PE_WSJ', e."date", pe.v, pe.v, pe.v, pe.v, pe.v, 0, 'wsj-birinyi', true
FROM "bt_market_data" e
CROSS JOIN LATERAL (SELECT round((p."close" / e."close")::numeric, 2)::float8 AS v FROM "bt_market_data" p WHERE p."ticker" = '^GSPC' AND p."date" = e."date") pe
WHERE e."ticker" = 'SPX_FWD_EPS' AND e."source" = 'wsj-birinyi' AND e."close" > 0
ON CONFLICT ("ticker", "date") DO NOTHING;

DELETE FROM "bt_market_data" WHERE "ticker" = 'SPX_FWD_EPS' AND "source" = 'wsj-birinyi';
