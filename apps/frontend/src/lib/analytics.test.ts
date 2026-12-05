import { afterEach, describe, expect, test, vi } from 'vitest';
import { ANALYTICS_EVENTS, track, umamiConfig } from './analytics';

const ID = '3f2a8c1e-9b4d-4e6f-a1b2-c3d4e5f60718';
const env = (o: Partial<Record<'NEXT_PUBLIC_UMAMI_WEBSITE_ID' | 'NEXT_PUBLIC_UMAMI_SRC' | 'NEXT_PUBLIC_SITE_URL', string>>) => ({
  NEXT_PUBLIC_UMAMI_WEBSITE_ID: undefined, NEXT_PUBLIC_UMAMI_SRC: undefined, NEXT_PUBLIC_SITE_URL: undefined, ...o,
});

describe('umamiConfig', () => {
  test('sin id (desarrollo) o con un id inválido no se carga nada', () => {
    expect(umamiConfig(env({ NEXT_PUBLIC_SITE_URL: 'https://buyholdtime.com' }))).toBeNull();
    expect(umamiConfig(env({ NEXT_PUBLIC_UMAMI_WEBSITE_ID: 'abc"><script>', NEXT_PUBLIC_SITE_URL: 'https://buyholdtime.com' }))).toBeNull();
  });
  test('script por defecto en stats.<dominio> y solo cuenta el dominio del sitio', () => {
    expect(umamiConfig(env({ NEXT_PUBLIC_UMAMI_WEBSITE_ID: ` ${ID} `, NEXT_PUBLIC_SITE_URL: 'https://buyholdtime.com' })))
      .toEqual({ src: 'https://stats.buyholdtime.com/script.js', websiteId: ID, domains: 'buyholdtime.com' });
  });
  test('URL del script propia; sin URL del sitio ni script no hay configuración', () => {
    expect(umamiConfig(env({ NEXT_PUBLIC_UMAMI_WEBSITE_ID: ID, NEXT_PUBLIC_UMAMI_SRC: 'https://analytics.example.com/s.js' })))
      .toEqual({ src: 'https://analytics.example.com/s.js', websiteId: ID, domains: null });
    expect(umamiConfig(env({ NEXT_PUBLIC_UMAMI_WEBSITE_ID: ID }))).toBeNull();
    expect(umamiConfig(env({ NEXT_PUBLIC_UMAMI_WEBSITE_ID: ID, NEXT_PUBLIC_UMAMI_SRC: 'javascript:alert(1)' }))).toBeNull();
  });
});

describe('track', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  test('manda el evento a Umami si está cargado', () => {
    const umami = { track: vi.fn() };
    vi.stubGlobal('window', { umami });
    track(ANALYTICS_EVENTS.login, { method: 'google' });
    expect(umami.track).toHaveBeenCalledWith('login', { method: 'google' });
  });
  test('no falla sin Umami (bloqueado o sin configurar) ni si el script lanza', () => {
    vi.stubGlobal('window', {});
    expect(() => track(ANALYTICS_EVENTS.strategyOpen)).not.toThrow();
    vi.stubGlobal('window', { umami: { track: () => { throw new Error('bloqueado'); } } });
    expect(() => track(ANALYTICS_EVENTS.signup)).not.toThrow();
  });
});
