import Script from 'next/script';
import { umamiConfig } from '@/lib/analytics';

/**
 * Script de Umami (analítica sin cookies, servidor propio) en todas las páginas, después de que la página es interactiva.
 * Respeta «No rastrear» del navegador. Nada si NEXT_PUBLIC_UMAMI_WEBSITE_ID no está definido (src/lib/analytics.ts).
 */
export function Analytics() {
  const c = umamiConfig();
  if (!c) return null;
  return (
    <Script
      id="umami"
      src={c.src}
      strategy="afterInteractive"
      data-website-id={c.websiteId}
      data-do-not-track="true"
      {...(c.domains ? { 'data-domains': c.domains } : {})}
    />
  );
}
