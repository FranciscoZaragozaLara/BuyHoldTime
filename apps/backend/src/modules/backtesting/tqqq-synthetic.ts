// TQQQ sintético antes de su inicio real (11-feb-2010), para graficarlo y simular sus escaleras y caídas desde 1999
// (estudio prisma/tqqq-strategy-study.ts): cada día rinde 3 × el rendimiento diario de QQQ menos el financiamiento de
// la parte prestada (2 × (tasa a 3 meses + 0.47%)) y la comisión de 0.95% anual. El margen de 0.47% iguala el CAGR del
// TQQQ real 2010–2026 (error de seguimiento ~3% anual). Se arma hacia atrás desde el primer precio real, así que empata
// con él sin saltos. Ilustrativo: no son precios cotizados.

type Num = number | null;
export const TQQQ_SYNTH_CFG = { lev: 3, fee: 0.0095, spread: 0.0047 };

const ffill = (a: Num[]) => { let l: Num = null; return a.map((v) => (v != null && Number.isFinite(v) ? (l = v) : l)); };

/**
 * Serie de TQQQ extendida: la real desde su primer dato y, antes, la sintética desde el primer dato de QQQ.
 * rate3m en % anual (DGS3MO). realFrom = primer día con precio real (null si no hay TQQQ real).
 */
export function synthTqqq(dates: string[], qqq: Num[], rate3m: Num[], real: Num[], cfg = TQQQ_SYNTH_CFG): { px: Num[]; realFrom: string | null } {
  const q = ffill(qqq), rf = ffill(rate3m).map((v) => (v ?? 0) / 100);
  const kR = real.findIndex((v, k) => v != null && q[k] != null);
  if (kR < 0) return { px: real.slice(), realFrom: null };
  const px: Num[] = real.slice();
  for (let k = kR - 1; k >= 0 && q[k] != null; k--) {
    const r = (q[k + 1] as number) / (q[k] as number) - 1;
    const day = 1 + cfg.lev * r - ((cfg.lev - 1) * (rf[k] + cfg.spread) + cfg.fee) / 252;
    px[k] = (px[k + 1] as number) / day;
  }
  return { px, realFrom: dates[kR] };
}

/** Mapa fecha → precio extendido (para alinear con otras series). */
export function synthTqqqMap(qqq: Map<string, number>, rate3m: Map<string, number>, real: Map<string, number>): { map: Map<string, number>; realFrom: string | null } {
  const dates = [...new Set([...qqq.keys(), ...real.keys()])].sort();
  const { px, realFrom } = synthTqqq(dates, dates.map((d) => qqq.get(d) ?? null), dates.map((d) => rate3m.get(d) ?? null), dates.map((d) => real.get(d) ?? null));
  const map = new Map<string, number>();
  dates.forEach((d, k) => { if (px[k] != null) map.set(d, px[k] as number); });
  return { map, realFrom };
}
