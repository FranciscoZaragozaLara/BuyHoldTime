// Analítica web sin cookies con Umami (servidor propio en stats.<dominio>; ver docker-compose.prod.yml y
// docs/DEPLOY-HOSTINGER.md, «Analítica»). Sin NEXT_PUBLIC_UMAMI_WEBSITE_ID no se carga nada (desarrollo, pruebas).
// Eventos sin datos personales: solo nombres y propiedades genéricas (método de acceso, idioma).

export type UmamiConfig = { src: string; websiteId: string; domains: string | null };
type Env = Record<'NEXT_PUBLIC_UMAMI_WEBSITE_ID' | 'NEXT_PUBLIC_UMAMI_SRC' | 'NEXT_PUBLIC_SITE_URL', string | undefined>;

// Referencias literales: Next incrusta las NEXT_PUBLIC_* al compilar solo si se escriben así.
const PUBLIC_ENV: Env = {
  NEXT_PUBLIC_UMAMI_WEBSITE_ID: process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID,
  NEXT_PUBLIC_UMAMI_SRC: process.env.NEXT_PUBLIC_UMAMI_SRC,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Script de Umami: id del sitio (UUID que da Umami al registrar el sitio), URL del script (por defecto
 * https://stats.<host del sitio>/script.js) y dominio que cuenta (el del sitio: localhost y otros no suman).
 * null si falta el id o no es válido.
 */
export function umamiConfig(env: Env = PUBLIC_ENV): UmamiConfig | null {
  const websiteId = env.NEXT_PUBLIC_UMAMI_WEBSITE_ID?.trim();
  if (!websiteId || !UUID.test(websiteId)) return null;
  let host: string | null = null;
  try { host = env.NEXT_PUBLIC_SITE_URL ? new URL(env.NEXT_PUBLIC_SITE_URL).hostname : null; } catch { host = null; }
  const src = env.NEXT_PUBLIC_UMAMI_SRC?.trim() || (host ? `https://stats.${host}/script.js` : null);
  if (!src || !/^https?:\/\//.test(src)) return null;
  return { src, websiteId, domains: host };
}

/** Eventos propios que se registran (nombres estables: los usan los reportes de Umami). */
export const ANALYTICS_EVENTS = {
  login: 'login',
  signup: 'signup',
  onboardingCompleted: 'onboarding_completed',
  strategyOpen: 'strategy_open',
} as const;
export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[keyof typeof ANALYTICS_EVENTS];

type UmamiWindow = { umami?: { track: (event: string, data?: Record<string, string | number | boolean>) => void } };

/** Registra un evento. No hace nada en el servidor, si Umami no está configurado o si el navegador lo bloquea. */
export function track(event: AnalyticsEvent, data?: Record<string, string | number | boolean>): void {
  if (typeof window === 'undefined') return;
  try { (window as unknown as UmamiWindow).umami?.track(event, data); } catch { /* sin analítica */ }
}
