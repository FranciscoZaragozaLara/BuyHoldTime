// Componentes del BHT cuyo valor viene de una fuente con licencia (FWD: P/E estimado del S&P 500 con el EPS de
// Birinyi publicado por WSJ). El API público manda su banda ("Justo", "Caro"…) y su puntaje, no el número:
// value = null y band = nivel. Mismas bandas que FWD_BANDS del frontend (src/lib/thermoScoring.ts).
// Ver docs/plan/data-licensing-strategy.md.

/** [límite superior (exclusivo), nivel] en orden; el último cubre el resto. */
export const FWD_BAND_LIMITS: ReadonlyArray<readonly [number, string]> = [[16, 'Barato'], [20.5, 'Justo'], [23.5, 'Caro'], [25.5, 'Elevado'], [Infinity, 'Extremo']];

export function fwdBand(v: number | null | undefined): string | null {
  if (v == null || !Number.isFinite(v)) return null;
  return FWD_BAND_LIMITS.find(([hi]) => v < hi)![1];
}

/** Parte → función que da su banda. */
export const BAND_ONLY_PARTS: Readonly<Record<string, (v: number | null | undefined) => string | null>> = { FWD: fwdBand };

type Part = { value?: number | null; [k: string]: unknown };

/** La parte con su banda en lugar del valor (las demás, sin cambios). */
export function maskPart<P extends Part>(key: string | undefined, p: P): P & { band?: string | null } {
  const band = key ? BAND_ONLY_PARTS[key] : undefined;
  return band ? { ...p, value: null, band: band(p.value) } : p;
}

/** Arreglo de partes con `key` (thermo-live, bht-forward/detail). */
export function maskPartsArray<P extends Part & { key?: string }>(parts: P[] | null | undefined): Array<P & { band?: string | null }> | null | undefined {
  return Array.isArray(parts) ? parts.map((p) => maskPart(p.key, p)) : parts;
}

/** Partes por clave (thermo-parts-monthly). */
export function maskPartsRecord<P extends Part>(parts: Record<string, P> | null | undefined): Record<string, P & { band?: string | null }> | null | undefined {
  if (!parts || typeof parts !== 'object') return parts;
  return Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, maskPart(k, p)]));
}

/** Respuesta con `parts` en arreglo o por clave: la misma respuesta con las partes de solo banda enmascaradas. */
export function maskResponse<T>(r: T): T {
  if (!r || typeof r !== 'object') return r;
  if (Array.isArray(r)) return r.map((x) => maskResponse(x)) as T;
  const o = r as Record<string, unknown>;
  if (!('parts' in o)) return r;
  const parts = Array.isArray(o.parts) ? maskPartsArray(o.parts as Part[]) : maskPartsRecord(o.parts as Record<string, Part>);
  return { ...o, parts } as T;
}

/** Indicadores de la tabla `indicators` que solo se publican como banda. */
export const BAND_ONLY_INDICATORS: Readonly<Record<string, (v: number | null | undefined) => string | null>> = { fwd_pe_ratio: fwdBand };

/** Indicador de solo banda: sin valor (currentValue = null) y con `band`; los demás, sin cambios. */
export function maskIndicator<I extends { key?: string; currentValue?: number | null }>(i: I): I & { band?: string | null } {
  const band = i?.key ? BAND_ONLY_INDICATORS[i.key] : undefined;
  return band ? { ...i, currentValue: null, band: band(i.currentValue) } : i;
}

/** Detalle de un indicador ({ indicator, history }): el de solo banda va sin valor ni historia. */
export function maskIndicatorDetails<D extends { indicator?: any; history?: unknown[] }>(d: D): D {
  if (!d?.indicator?.key || !BAND_ONLY_INDICATORS[d.indicator.key]) return d;
  return { ...d, indicator: maskIndicator(d.indicator), history: [] };
}
