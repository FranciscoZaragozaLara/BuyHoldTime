// Avisos informativos de la escalera de compra (funciones puras; signal-alerts.service.ts los revisa): «cerca de la
// ventana de compra T1» (TRANCHE_CFG.t1Near) y «capitulación cercana» (TRANCHE_CFG.t0Near). No compran ni son
// recomendación.
import type { T1NearEvent } from '../backtesting/tranches';
import { pct, type AlertCard } from './alert-card';
import { trendNote, type CardBase } from './card-context';

export const ROUTE_NAME = { qqq: 'Nasdaq-100 (QQQ / TQQQ)', voo: 'S&P 500 (VOO / UPRO)' } as const;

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

export type VolView = { ratio: number | null; vix: number | null; vixMax20: number | null };
const f2 = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(d));
const common = (b: CardBase, kind: 'near0' | 'near1') => ({ route: b.route, date: b.date, instruments: b.instruments, matrix: b.matrix, link: b.link, live: b.live, episode: b.drawdown,
  bht: { ...b.bht, trendRead: trendNote(b, { kind }) ?? b.bht.trendRead } });

export function t1NearCard(near: T1NearEvent, b: CardBase, v: VolView): AlertCard {
  const vixDrop = v.vix != null && v.vixMax20 ? (1 - v.vix / v.vixMax20) * 100 : null;
  return {
    ...common(b, 'near1'), tone: 'near1', badge: 'AVISO · CERCA DE T1', title: 'Cerca de la ventana de compra T1',
    lead: 'El pánico parece ir terminando y el BHT está debajo de 60, pero T1 todavía no cumple todas sus condiciones. El modelo no compra; es una alerta para revisar el contexto.',
    facts: [{ label: 'VIX/VIX3M', value: f2(v.ratio, 3) }, { label: 'VIX vs máx. 20 días', value: pct(vixDrop == null ? null : -vixDrop) }, { label: 'Condiciones', value: `faltan ${near.missing.length}` }],
    rule: 'Aviso cercano: BHT < 60, volatilidad cerca de normalizarse (VIX/VIX3M ≤ 1.05 o VIX ≥ 20% bajo su máximo de 20 días), crédito fuera de crisis y caída en el umbral de permiso en los últimos 5 días.',
    missing: near.missing.map((k) => MISSING[k] ?? k),
    caution: 'Históricamente estas situaciones terminaron en rebote en unos casos y en caídas mayores en otros (2018, 2022, 2025). Conviene revisar noticias, resultados y crédito antes de decidir una compra parcial.',
  };
}

export function t0NearCard(near: T1NearEvent, b: CardBase, v: VolView & { speed10: number | null }): AlertCard {
  return {
    ...common(b, 'near0'), tone: 'near0', badge: 'AVISO · CAPITULACIÓN CERCANA', title: 'Capitulación cercana (T0)',
    lead: `Caída, velocidad y pánico están cerca de los umbrales de capitulación sin cruzarlos todos${b.live ? ' (datos en vivo antes del cierre)' : ''}. El modelo no compra; es la zona donde suelen formarse los mínimos, pero también donde el cuchillo puede seguir cayendo.`,
    facts: [{ label: 'Caída en 10 días', value: pct(v.speed10) }, { label: 'VIX/VIX3M', value: f2(v.ratio, 3) }, { label: 'VIX', value: f2(v.vix) }],
    rule: 'Aviso cercano: caída ≥ 90% del umbral de T0, caída de 10 días ≥ 50% de la exigida, VIX/VIX3M ≥ 1.10 y crédito < 6%.',
    missing: near.missing.map((k) => MISSING[k] ?? k),
    caution: 'El pánico puede no haber terminado: en los casos anteriores (2008, 2011, 2018, 2020, 2025) hubo bajas adicionales de 2–22% antes del rebote, aunque a 4–6 meses casi siempre se recuperó. Si se considera una compra, que sea pequeña y revisando el contexto.',
  };
}
