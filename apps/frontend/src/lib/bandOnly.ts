// Componentes del BHT cuyo valor viene de una fuente con licencia (P/E estimado: EPS estimado a 12 meses de FactSet):
// en lo público se muestra la banda ("Justo", "Caro"…) con su puntaje, no el número. El API ya no manda el valor:
// la parte llega con value = null y band = nivel (backend backtesting/band-only.ts). Ver
// docs/plan/data-licensing-strategy.md.
import { fwdBandLabel } from './thermoScoring';
import { levelLabel } from './levelLabels';

export const BAND_ONLY_PARTS = new Set(['FWD']);

/** Texto de la banda para un componente de solo banda (la que manda el API o, si no viene, la del valor); null
 *  para los demás o sin dato. */
export function bandOnlyText(key: string, value: number | null | undefined, locale: string, band?: string | null): string | null {
  if (!BAND_ONLY_PARTS.has(key)) return null;
  if (band) return levelLabel(band, locale);
  if (value == null || !Number.isFinite(value)) return null;
  return levelLabel(fwdBandLabel(value), locale);
}
