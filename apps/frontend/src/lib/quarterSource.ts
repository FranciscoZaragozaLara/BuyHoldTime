// Insignia de la fuente de un trimestre (popovers de EPS TTM y EPS fiscal).
//  - provisional: cifras del comunicado de resultados (8-K) antes del 10-Q (backend prisma/edgar-8k-provisional.ts).
//  - epsEstimated: EPS = utilidad ÷ acciones porque la empresa no lo etiqueta en XBRL (BKR; estimatedEpsFacts).
export type QuarterSourceInput = { source?: string | null; provisional?: boolean | null; epsEstimated?: boolean | null };
export type QuarterBadge = { label: string; tone: 'official' | 'provisional' | 'estimated' | 'other'; title: string };

export function quarterSourceBadge(q: QuarterSourceInput, locale: string): QuarterBadge {
  const es = locale === 'es';
  if (q.provisional) return { label: '8-K PROV.', tone: 'provisional', title: es ? 'Provisional: comunicado de resultados (8-K); se reemplaza al publicarse el 10-Q' : 'Provisional: earnings release (8-K); replaced when the 10-Q is filed' };
  if (q.epsEstimated) return { label: 'EDGAR EST.', tone: 'estimated', title: es ? 'EPS estimado: utilidad neta ÷ acciones (la empresa no etiqueta el EPS en XBRL)' : 'Estimated EPS: net income ÷ shares (the company does not tag EPS in XBRL)' };
  const src = q.source || 'EDGAR';
  return { label: src, tone: src === 'EDGAR' ? 'official' : 'other', title: src };
}

export const QUARTER_BADGE_CLASS: Record<QuarterBadge['tone'], string> = {
  official: 'bg-favorable-500/15 text-favorable-400 border-favorable-500/30',
  provisional: 'bg-caution-500/15 text-caution-300 border-caution-500/40',
  estimated: 'bg-elevated-500/15 text-elevated-400 border-elevated-500/30',
  other: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
};
