import { describe, expect, it } from 'vitest';
import { periodLabel, shortDay } from './freshnessPeriod';

describe('periodo del dato en el monitor de frescura', () => {
  it('trimestral: el día 1 del trimestre es el trimestre completo', () => {
    expect(periodLabel('2026-07-01', 'quarterly', 'es')).toBe('3T 2026 (jul–sep)');
    expect(periodLabel('2026-10-01', 'quarterly', 'en')).toBe('Q4 2026 (Oct–Dec)');
    expect(periodLabel('2026-09-30', 'quarterly', 'es')).toBe('3T 2026 (jul–sep)');
  });
  it('mensual, diario y fechas cortas', () => {
    expect(periodLabel('2026-10-01', 'monthly', 'es')).toBe('oct 2026');
    expect(periodLabel('2026-11-27', 'weekly', 'en')).toBe('Nov 27, 2026');
    expect(shortDay('2026-10-29', 'es')).toBe('29 oct 2026');
  });
});
