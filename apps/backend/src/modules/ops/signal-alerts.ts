// Avisos informativos de la escalera de compra por Telegram/correo (funciones puras; signal-alerts.service.ts los revisa):
// «cerca de la ventana de compra T1» (TRANCHE_CFG.t1Near) y «capitulación cercana» (TRANCHE_CFG.t0Near). Lectura del
// modelo: no compran ni son recomendación.
import type { T1NearEvent, TrancheRoute } from '../backtesting/tranches';

export const ROUTE_NAME: Record<TrancheRoute, string> = { qqq: 'Nasdaq-100 (QQQ / TQQQ)', voo: 'S&P 500 (VOO / UPRO)' };

const MISSING: Record<string, string> = {
  permit: 'caída suficiente hoy (permiso)',
  noVeto: 'sin veto de crédito',
  volVote: 'voto de volatilidad',
  creditEase: 'alivio del crédito',
  extraVote: 'voto extra (corrección solo del Nasdaq)',
  depth: 'profundidad de la caída',
  speed: 'velocidad de la caída (10 días)',
  panic: 'pánico (VIX/VIX3M > 1.20)',
  credit: 'crédito < 6%',
};

/** ¿Empieza una racha nueva? Más de `gapDays` días naturales desde el último día con aviso. */
export function isNewNearStreak(lastNear: string | null, date: string, gapDays = 5): boolean {
  if (!lastNear) return true;
  return (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${lastNear}T00:00:00Z`)) / 864e5 > gapDays;
}

export type NearContext = {
  route: TrancheRoute; near: T1NearEvent;
  /** Caída desde el máximo de 12 meses del índice de la ruta (%). */
  dd: number | null; bht: number | null; ratio: number | null; vix: number | null; vixMax20: number | null;
};

const f2 = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(d));

export function t1NearMessage(c: NearContext, label: string): { subject: string; text: string } {
  const name = ROUTE_NAME[c.route];
  const vixDrop = c.vix != null && c.vixMax20 ? (1 - c.vix / c.vixMax20) * 100 : null;
  const missing = c.near.missing.map((k) => MISSING[k] ?? k);
  const lines = [
    `${label} · ${name}: cerca de la ventana de compra T1 (${c.near.date})`,
    '',
    `Precio ${f2(c.near.price)} · caída ${f2(c.dd, 1)}% desde su máximo · BHT ${f2(c.bht, 1)}`,
    `Volatilidad: VIX/VIX3M ${f2(c.ratio, 3)} · VIX ${f2(c.vix)} (${f2(vixDrop, 1)}% debajo de su máximo de 20 días)`,
    `Falta para T1: ${missing.length ? missing.join(', ') : '—'}`,
    '',
    'Históricamente estas situaciones terminaron en rebote en unos casos y en caídas mayores en otros; conviene revisar el contexto (noticias, resultados, crédito) antes de decidir. Lectura del modelo, no recomendación.',
  ];
  return { subject: `${label}: cerca de T1 en ${name}`, text: lines.join('\n') };
}

export type T0NearContext = NearContext & { speed10: number | null; live: boolean };

/** «Capitulación cercana»: más cauteloso que T1 (el pánico puede no haber terminado). */
export function t0NearMessage(c: T0NearContext, label: string): { subject: string; text: string } {
  const name = ROUTE_NAME[c.route];
  const missing = c.near.missing.map((k) => MISSING[k] ?? k);
  const lines = [
    `${label} · ${name}: capitulación cercana (T0) — ${c.near.date}${c.live ? ' · datos en vivo antes del cierre' : ''}`,
    '',
    `Precio ${f2(c.near.price)} · caída ${f2(c.dd, 1)}% desde su máximo · ${f2(c.speed10, 1)}% en 10 días`,
    `Pánico: VIX/VIX3M ${f2(c.ratio, 3)} · VIX ${f2(c.vix)}`,
    `Falta para T0: ${missing.length ? missing.join(', ') : '—'}`,
    '',
    'El pánico puede no haber terminado: en los casos anteriores (2008, 2011, 2018, 2020, 2025) hubo bajas adicionales de 2–22% antes del rebote, aunque a 4–6 meses casi siempre se recuperó. Si se considera una compra, que sea pequeña y revisando el contexto. Lectura del modelo, no recomendación.',
  ];
  return { subject: `${label}: capitulación cercana en ${name}${c.live ? ' (antes del cierre)' : ''}`, text: lines.join('\n') };
}
