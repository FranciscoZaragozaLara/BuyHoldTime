// Respaldo de SPX_FWD_EPS cuando FactSet lleva semanas sin reporte (prisma/sync-fwd-eps.ts). El EPS de Birinyi (tabla de
// WSJ) está ~4–7% por debajo del de FactSet, así que no se escribe tal cual: el último de FactSet se mueve con el cambio
// relativo del de Birinyi entre la fecha de ese reporte y su dato más reciente.

/** Días sin reporte de FactSet tras los que entra el respaldo (en feriados FactSet salta una o dos semanas). */
export const FWD_EPS_FALLBACK_DAYS = 21;

type Pt = { date: string; eps: number };

/**
 * lastFactset: último EPS de FactSet; wsjThen: EPS implícito de Birinyi en (o antes de) esa fecha; wsjNow: el más reciente.
 * null si falta algo o si Birinyi no tiene un dato posterior al último de FactSet.
 */
export function fallbackFwdEps(lastFactset: Pt, wsjThen: Pt | null, wsjNow: Pt | null): Pt | null {
  if (!wsjThen || !wsjNow || !(wsjThen.eps > 0) || wsjNow.date <= lastFactset.date) return null;
  return { date: wsjNow.date, eps: Math.round(lastFactset.eps * (wsjNow.eps / wsjThen.eps) * 1e4) / 1e4 };
}
