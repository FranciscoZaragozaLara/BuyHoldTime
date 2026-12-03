/**
 * Duración de los hechos XBRL de SEC EDGAR.
 * Un trimestre dura entre 70 y 125 días (COST: Q4 de 16 semanas); los acumulados
 * de 6 y 9 meses y el año fiscal completo (350-375 días) NO son trimestres.
 * Ver docs/eps-quarterly-calculation-rules.md (regla 2).
 */
export const QUARTER_MIN_DAYS = 70;
export const QUARTER_MAX_DAYS = 125;

export interface EdgarFact {
  start?: string;
  end?: string;
}

export function factDays(u: EdgarFact): number | null {
  if (!u.start || !u.end) return null;
  return (new Date(u.end).getTime() - new Date(u.start).getTime()) / 86400000;
}

export function isQuarterFact(u: EdgarFact): boolean {
  const days = factDays(u);
  return days !== null && days >= QUARTER_MIN_DAYS && days <= QUARTER_MAX_DAYS;
}

export const FY_MIN_DAYS = 350;
export const FY_MAX_DAYS = 375;

/** Año fiscal completo (10-K): 350-375 días. */
export function isFiscalYearFact(u: EdgarFact): boolean {
  const days = factDays(u);
  return days !== null && days >= FY_MIN_DAYS && days <= FY_MAX_DAYS;
}

/**
 * Importe del Q4 = anual - (Q1 + Q2 + Q3). El 10-K no publica el Q4 por separado.
 * Sin dato anual devuelve 0; respeta pérdidas (anual negativo).
 */
export function deriveQ4Amount(annual: number | undefined, q1q2q3: number[]): number {
  if (annual === undefined || annual === null || Number.isNaN(annual)) return 0;
  const sum = q1q2q3.reduce((a, b) => a + (b || 0), 0);
  return Math.round(annual - sum);
}

/**
 * Conceptos us-gaap de utilidad neta, por prioridad. Cada empresa publica sus
 * trimestres bajo uno distinto (AVGO y MA: ProfitLoss; BKNG: ...AvailableToCommonStockholdersBasic)
 * y NetIncomeLoss a veces solo trae el año completo.
 */
export const NET_INCOME_CONCEPTS = [
  'NetIncomeLoss',
  'ProfitLoss',
  'NetIncomeLossAvailableToCommonStockholdersBasic',
] as const;

/**
 * Une listas de hechos por prioridad: se conservan todos los de la primera lista y,
 * de las siguientes, solo los periodos (start|end) que aún no están cubiertos.
 */
export function mergeFactsByPriority<T extends EdgarFact>(lists: T[][]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const list of lists) {
    const added: string[] = [];
    for (const u of list) {
      const key = `${u.start ?? ''}|${u.end ?? ''}`;
      if (seen.has(key)) continue;
      out.push(u);
      added.push(key);
    }
    added.forEach((k) => seen.add(k));
  }
  return out;
}

/** Hechos de utilidad neta (USD) de un bloque us-gaap, uniendo los conceptos por prioridad. */
export function netIncomeFacts(usGaap: any): any[] {
  return mergeFactsByPriority(
    NET_INCOME_CONCEPTS.map((tag) => (usGaap?.[tag]?.units?.USD as any[]) || []),
  );
}

/** Fin del trimestre más reciente (70-125 días) entre los hechos, o null. */
export function lastQuarterEnd(facts: EdgarFact[]): string | null {
  let last: string | null = null;
  for (const u of facts) {
    if (isQuarterFact(u) && u.end && (last === null || u.end > last)) last = u.end;
  }
  return last;
}

/**
 * Completa `primary` con `secondary` solo si `secondary` llega a un trimestre más
 * reciente (el concepto principal quedó desactualizado). Si `primary` está al día
 * se devuelve tal cual, para no alterar a las empresas que ya funcionan.
 */
export function mergeIfNewer<T extends EdgarFact>(primary: T[], secondary: T[]): T[] {
  const p = lastQuarterEnd(primary);
  const s = lastQuarterEnd(secondary);
  if (s !== null && (p === null || s > p)) return mergeFactsByPriority([primary, secondary]);
  return primary;
}

/**
 * Hechos de EPS (USD/shares): diluido si existe, si no básico. Cada uno se completa con
 * "IncomeLossFromContinuingOperationsPer…Share" cuando el concepto EarningsPerShare… quedó
 * en el pasado (MNST: se detiene en 2011).
 */
export function epsFacts(usGaap: any): any[] {
  const get = (tag: string): any[] => usGaap?.[tag]?.units?.['USD/shares'] || [];
  const diluted = mergeIfNewer(
    get('EarningsPerShareDiluted'),
    get('IncomeLossFromContinuingOperationsPerDilutedShare'),
  );
  if (diluted.length > 0) return diluted;
  return mergeIfNewer(
    get('EarningsPerShareBasic'),
    get('IncomeLossFromContinuingOperationsPerBasicShare'),
  );
}

/** Conceptos us-gaap de ingresos, en orden de prioridad (cada empresa usa uno distinto). */
export const REVENUE_CONCEPTS = [
  'RevenueFromContractWithCustomerExcludingAssessedTax',
  'Revenues',
  'RevenueFromContractWithCustomerIncludingAssessedTax',
  'SalesRevenueNet',
  'RevenuesNetOfInterestExpense', // bancos (JPM): ingresos netos de gasto por intereses
];

/** Hechos de ingresos (USD): un concepto completa los periodos que le faltan al anterior. */
export function revenueFacts(usGaap: any): any[] {
  return mergeFactsByPriority(
    REVENUE_CONCEPTS.map((tag) => (usGaap?.[tag]?.units?.USD as any[]) || []),
  );
}

/**
 * Utilidad operativa (EBIT ≈ OperatingIncomeLoss). Bancos y aseguradoras no la reportan (su estado de resultados no
 * separa lo operativo): quedan sin dato en vez de usar otro concepto que no es comparable.
 */
export const OPERATING_INCOME_CONCEPTS = ['OperatingIncomeLoss'];

/** Hechos de utilidad operativa (USD). */
export function operatingIncomeFacts(usGaap: any): any[] {
  return mergeFactsByPriority(
    OPERATING_INCOME_CONCEPTS.map((tag) => (usGaap?.[tag]?.units?.USD as any[]) || []),
  );
}

/** Q4 = anual − (Q1+Q2+Q3), o null si falta el anual o algún trimestre (a diferencia de deriveQ4Amount, no inventa 0:
 *  la utilidad operativa puede ser negativa o cero de verdad). */
export function deriveQ4OrNull(annual: number | null | undefined, q1q2q3: Array<number | null | undefined>): number | null {
  if (annual == null || Number.isNaN(annual) || q1q2q3.length !== 3 || q1q2q3.some((v) => v == null)) return null;
  return Math.round(annual - (q1q2q3 as number[]).reduce((a, b) => a + b, 0));
}

/**
 * Trimestre fiscal (Q1–Q4) y año fiscal de un trimestre que cierra en `end` (YYYY-MM-DD), para una empresa cuyo año
 * fiscal cierra en `closingMonth` (1–12, mes del último 10-K). Se cuenta en meses desde el cierre fiscal anterior y se
 * redondea a múltiplos de 3, con medio mes de tolerancia para años de 52/53 semanas (cierre el 31-oct o el 1-nov).
 * Año fiscal = año calendario en que cierra (NVDA: el trimestre de oct-2026 es Q3 FY2027).
 * Antes se agrupaban los cierres en bloques fijos (ago/sep/oct como Apple): con cierre en octubre (ADI) los trimestres de
 * mayo y agosto salían Q3 y Q4, sin Q2 ni Q3, y el Q4 del 10-K nunca se derivaba.
 */
/**
 * EPS estimado para trimestres con utilidad neta pero sin EPS etiquetado, posteriores al último EPS disponible.
 * BKR etiqueta su EPS con una dimensión (clase de acción) y companyfacts excluye esos hechos: su EPS se quedó en 2022
 * mientras la utilidad y los ingresos seguían al día, y el sync (que arma los trimestres desde el EPS) descartaba todo lo
 * posterior. EPS = utilidad / acciones diluidas promedio del trimestre; si no hay, acciones de la portada (dei) del primer
 * reporte presentado después del cierre (≤ 120 días).
 */
export function estimatedEpsFacts(
  netByEnd: Map<string, number>, epsEnds: string[], dilutedByEnd: Map<string, number>,
  cover: { end: string; val: number }[], annualNetByEnd: Map<string, number> = new Map(),
): { end: string; val: number; estimated: true }[] {
  // Q4: la utilidad de 3 meses no se reporta (solo la anual del 10-K) → Q4 = anual − los 3 trimestres del año fiscal.
  const net = new Map(netByEnd);
  for (const [fyEnd, annual] of annualNetByEnd) {
    if (net.has(fyEnd)) continue;
    const t = Date.parse(fyEnd);
    const q123 = [...netByEnd].filter(([e]) => { const d = (t - Date.parse(e)) / 864e5; return d >= 60 && d <= 300; });
    if (q123.length === 3) net.set(fyEnd, annual - q123.reduce((a, [, v]) => a + v, 0));
  }
  netByEnd = net;
  const lastEps = epsEnds.reduce<string | null>((m, e) => (!m || e > m ? e : m), null);
  const sortedCover = [...cover].filter((c) => c.val > 0).sort((a, b) => a.end.localeCompare(b.end));
  const coverAfter = (end: string) => {
    const lim = new Date(Date.parse(end) + 120 * 864e5).toISOString().slice(0, 10);
    return sortedCover.find((c) => c.end >= end && c.end <= lim)?.val;
  };
  const out: { end: string; val: number; estimated: true }[] = [];
  for (const [end, ni] of netByEnd) {
    if (lastEps && end <= lastEps) continue;
    if (epsEnds.includes(end)) continue;
    const shares = dilutedByEnd.get(end) || coverAfter(end);
    if (!shares) continue;
    out.push({ end, val: Math.round((ni / shares) * 10000) / 10000, estimated: true });
  }
  return out.sort((a, b) => a.end.localeCompare(b.end));
}

/** Mes de cierre fiscal a partir del fin del último 10-K: un cierre en los primeros 7 días (año de 52/53 semanas: COST el
 *  1-sep, ADI el 1-nov) corresponde al mes anterior. */
export function closingMonthOf(fyEnd: string): number {
  const [, m, d] = fyEnd.split('-').map(Number);
  return d <= 7 ? (m === 1 ? 12 : m - 1) : m;
}

export function fiscalQuarter(end: string, closingMonth: number): { period: 'Q1' | 'Q2' | 'Q3' | 'Q4'; fyNum: number } {
  const [y, m, d] = end.split('-').map(Number);
  const t = y * 12 + (m - 1) + d / 31; // meses continuos
  const fye = (year: number) => year * 12 + closingMonth; // fin del mes de cierre de ese año
  let fyeYear = y;
  while (fye(fyeYear) > t + 0.5) fyeYear--;
  while (fye(fyeYear + 1) <= t + 0.5) fyeYear++;
  const q = Math.round((t - fye(fyeYear)) / 3);
  if (q <= 0) return { period: 'Q4', fyNum: fyeYear };
  if (q >= 4) return { period: 'Q4', fyNum: fyeYear + 1 };
  return { period: `Q${q}` as 'Q1' | 'Q2' | 'Q3', fyNum: fyeYear + 1 };
}
