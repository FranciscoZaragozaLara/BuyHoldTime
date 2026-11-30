// TQQQ sintético antes de su inicio real (11-feb-2010), para graficarlo y simular sus escaleras y caídas desde 1999
// (estudio prisma/tqqq-strategy-study.ts): cada día rinde 3 × el rendimiento diario del índice Nasdaq-100 (^NDX, que es
// lo que replica TQQQ; carga prisma/sync-ndx-history.ts) menos el financiamiento de la parte prestada
// (2 × (tasa a 3 meses + margen)) y la comisión de 0.95% anual. El margen iguala el CAGR del TQQQ real 2010–2026: −0.83%
// con el índice (no incluye dividendos; error de seguimiento ~3.5% anual) o +0.47% con el precio de QQQ, que se usa si
// falta ^NDX (en 2000 el ETF se separaba 3–4% del índice algunos días y el 3× lo exageraba). Se arma hacia atrás desde
// el primer precio real, así que empata con él sin saltos. Ilustrativo: no son precios cotizados.

type Num = number | null;
export const TQQQ_SYNTH_CFG = { lev: 3, fee: 0.0095, spread: -0.0083, spreadQqq: 0.0047 };
export type SynthBase = 'ndx' | 'qqq';

const ffill = (a: Num[]) => { let l: Num = null; return a.map((v) => (v != null && Number.isFinite(v) ? (l = v) : l)); };

/**
 * Serie de TQQQ extendida: la real desde su primer dato y, antes, la sintética desde el primer dato de QQQ.
 * rate3m en % anual (DGS3MO). realFrom = primer día con precio real (null si no hay TQQQ real).
 */
export function synthTqqq(dates: string[], qqq: Num[], rate3m: Num[], real: Num[], cfg: { lev: number; fee: number; spread: number } = TQQQ_SYNTH_CFG): { px: Num[]; realFrom: string | null } {
  // Alineadas a dates (una serie más corta o vacía cuenta como sin dato; sin tasa, 0).
  const q = ffill(dates.map((_, k) => qqq[k] ?? null)), rf = ffill(dates.map((_, k) => rate3m[k] ?? null)).map((v) => (v ?? 0) / 100);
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

/**
 * Con el índice ^NDX si cubre el tramo previo al TQQQ real (desde que empieza QQQ); si no, con el precio de QQQ y su
 * margen. Las fechas sin dato del índice dentro del tramo se rellenan con el último cierre.
 */
export function synthTqqqAuto(dates: string[], ndx: Num[], qqq: Num[], rate3m: Num[], real: Num[]): { px: Num[]; realFrom: string | null; base: SynthBase } {
  const kR = real.findIndex((v) => v != null), kQ = qqq.findIndex((v) => v != null);
  const covers = kR > 0 && kQ >= 0 && ndx.slice(kQ, kR + 1).filter((v) => v != null).length >= 0.95 * (kR + 1 - kQ);
  if (covers) {
    // El índice solo hasta el inicio real (después manda el TQQQ real).
    const base = ndx.map((v, k) => (k < kQ ? null : v));
    return { ...synthTqqq(dates, base, rate3m, real, TQQQ_SYNTH_CFG), base: 'ndx' };
  }
  return { ...synthTqqq(dates, qqq, rate3m, real, { ...TQQQ_SYNTH_CFG, spread: TQQQ_SYNTH_CFG.spreadQqq }), base: 'qqq' };
}

/** Mapa fecha → precio extendido (para alinear con otras series). */
export function synthTqqqMap(ndx: Map<string, number>, qqq: Map<string, number>, rate3m: Map<string, number>, real: Map<string, number>): { map: Map<string, number>; realFrom: string | null; base: SynthBase } {
  const dates = [...new Set([...qqq.keys(), ...real.keys()])].sort();
  const at = (m: Map<string, number>) => dates.map((d) => m.get(d) ?? null);
  const { px, realFrom, base } = synthTqqqAuto(dates, at(ndx), at(qqq), at(rate3m), at(real));
  const map = new Map<string, number>();
  dates.forEach((d, k) => { if (px[k] != null) map.set(d, px[k] as number); });
  return { map, realFrom, base };
}
