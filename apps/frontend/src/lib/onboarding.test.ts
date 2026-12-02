import { describe, expect, test } from 'vitest';
import { countryOptions, initialForm, missingFields, toPayload, toggle, type OnboardingClause } from './onboarding';

const clauses: OnboardingClause[] = [
  { key: 'terms', required: true, text: 't' },
  { key: 'no_claims', required: true, text: 'n' },
  { key: 'marketing', required: false, text: 'm' },
];

describe('countryOptions', () => {
  test('prioritarios primero, nombres en el idioma, sin duplicados', () => {
    const es = countryOptions('es');
    expect(es.slice(0, 2).map((c) => c.code)).toEqual(['MX', 'US']);
    expect(es[0].name).toBe('México');
    expect(new Set(es.map((c) => c.code)).size).toBe(es.length);
    expect(countryOptions('en')[1].name).toBe('United States');
  });
});

describe('formulario', () => {
  test('estado inicial desde el perfil guardado conserva el opt-in de marketing', () => {
    const f = initialForm({ displayName: 'Ana', country: 'MX', taxResidency: 'OTHER', taxCountry: 'MX', favoriteBroker: 'gbm', brokers: ['gbm'], experience: '1to3', instruments: ['VOO'], optionsExperience: 'none', riskTolerance: null, horizon: null, marketingOptIn: true });
    expect(f.acceptedClauses).toEqual(['marketing']);
    expect(f.taxResidency).toBe('OTHER');
    expect(initialForm(null, 'Google Name').displayName).toBe('Google Name');
  });

  test('faltantes: campos obligatorios, país fiscal si no es EE. UU. y casillas obligatorias', () => {
    const f = { ...initialForm(null), displayName: 'Ana', country: 'MX', taxResidency: 'OTHER' as const, favoriteBroker: 'gbm', experience: 'lt1', optionsExperience: 'none', acceptedClauses: ['terms', 'marketing'] };
    expect(missingFields(f, clauses)).toEqual(['taxCountry', 'acceptedClauses']);
    expect(missingFields({ ...f, taxCountry: 'MX', acceptedClauses: ['terms', 'no_claims'] }, clauses)).toEqual([]);
  });

  test('payload: sin país fiscal en EE. UU. y opcionales vacíos como null', () => {
    const p = toPayload({ ...initialForm(null), displayName: ' Ana ', taxResidency: 'US', taxCountry: 'MX' }, 'en');
    expect(p).toMatchObject({ displayName: 'Ana', taxCountry: null, riskTolerance: null, horizon: null, locale: 'en' });
    expect(toggle(['a'], 'a')).toEqual([]);
    expect(toggle(['a'], 'b')).toEqual(['a', 'b']);
  });
});
