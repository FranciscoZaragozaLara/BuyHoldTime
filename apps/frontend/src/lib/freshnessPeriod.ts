// Etiqueta del periodo de un dato en el monitor de frescura: FRED fecha el mes y el trimestre con su día 1, así que
// «2026-07-01» de una serie trimestral es el 3T (jul–sep), no julio. Función pura.
export type Cadence = 'daily' | 'weekly' | 'monthly' | 'quarterly';

const MONTHS = { es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };

/** Fecha corta: «29 oct 2026» / «Oct 29, 2026». */
export function shortDay(d: string, locale: string): string {
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  const M = MONTHS[locale === 'es' ? 'es' : 'en'][m - 1];
  return locale === 'es' ? `${day} ${M} ${y}` : `${M} ${day}, ${y}`;
}

/** Periodo del dato: trimestral «3T 2026 (jul–sep)» / «Q3 2026 (Jul–Sep)»; mensual «oct 2026»; diario y semanal, la fecha. */
export function periodLabel(d: string, cadence: Cadence, locale: string): string {
  const es = locale === 'es';
  const [y, m] = d.slice(0, 10).split('-').map(Number);
  const M = MONTHS[es ? 'es' : 'en'];
  if (cadence === 'quarterly') {
    const q = Math.floor((m - 1) / 3), first = q * 3;
    return `${es ? `${q + 1}T` : `Q${q + 1}`} ${y} (${M[first]}–${M[first + 2]})`;
  }
  if (cadence === 'monthly') return `${M[m - 1]} ${y}`;
  return shortDay(d, locale);
}
