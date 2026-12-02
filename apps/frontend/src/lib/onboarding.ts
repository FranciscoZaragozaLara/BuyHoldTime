// Cuestionario de alta: tipos de GET /auth/onboarding y funciones puras del formulario.
// Las opciones y el texto de las casillas los define el backend (src/modules/auth/onboarding.ts).

export type OnboardingClause = { key: string; required: boolean; text: string };

export type OnboardingProfile = {
  displayName: string; country: string | null; taxResidency: string | null; taxCountry: string | null;
  favoriteBroker: string | null; brokers: string[]; experience: string | null; instruments: string[];
  optionsExperience: string | null; riskTolerance: string | null; horizon: string | null; marketingOptIn: boolean;
};

export type OnboardingState = {
  needed: boolean;
  termsVersion: string;
  emailVerified: boolean;
  clauses: OnboardingClause[];
  options: {
    brokers: string[]; instruments: string[]; experience: string[]; optionsExperience: string[];
    riskTolerance: string[]; horizon: string[];
  };
  profile: OnboardingProfile | null;
};

export type OnboardingForm = {
  displayName: string; country: string; taxResidency: '' | 'US' | 'OTHER'; taxCountry: string;
  favoriteBroker: string; brokers: string[]; experience: string; instruments: string[]; optionsExperience: string;
  riskTolerance: string; horizon: string; acceptedClauses: string[];
};

/** Nombres comerciales (no se traducen). */
export const BROKER_LABELS: Record<string, string> = {
  interactive_brokers: 'Interactive Brokers', charles_schwab: 'Charles Schwab', fidelity: 'Fidelity', vanguard: 'Vanguard',
  etrade: 'E*TRADE', robinhood: 'Robinhood', webull: 'Webull', tastytrade: 'tastytrade', trading212: 'Trading 212',
  degiro: 'DEGIRO', saxo: 'Saxo', xtb: 'XTB', etoro: 'eToro', gbm: 'GBM+', hapi: 'Hapi', flink: 'Flink',
  kuspit: 'Kuspit', actinver: 'Actinver',
};

/** Instrumentos UCITS de la lista (se destacan para residentes fiscales fuera de EE. UU.). */
export const UCITS_INSTRUMENTS = new Set(['IB01', 'CSPX', 'VUAA', 'CNDX']);

// ISO 3166-1 alfa-2. Los primeros se muestran arriba de la lista.
const PRIORITY = ['MX', 'US', 'ES', 'CO', 'AR', 'CL', 'PE', 'CA'];
const ALL =
  'AD AE AF AG AI AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CU CV CW CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FO FR GA GB GD GE GH GI GL GM GN GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PR PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WS XK YE ZA ZM ZW'.split(' ');

/** Países con nombre en el idioma, los prioritarios primero y el resto en orden alfabético. */
export function countryOptions(locale: string): { code: string; name: string }[] {
  let dn: Intl.DisplayNames | null = null;
  try { dn = new Intl.DisplayNames([locale], { type: 'region' }); } catch { /* sin soporte: código */ }
  const name = (c: string) => dn?.of(c) ?? c;
  const rest = ALL.filter((c) => !PRIORITY.includes(c)).map((code) => ({ code, name: name(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  return [...PRIORITY.map((code) => ({ code, name: name(code) })), ...rest];
}

/** Estado inicial del formulario a partir del perfil guardado (reaceptar términos no obliga a reescribir el perfil). */
export function initialForm(profile: OnboardingProfile | null, fallbackName = ''): OnboardingForm {
  return {
    displayName: profile?.displayName || fallbackName,
    country: profile?.country ?? '',
    taxResidency: profile?.taxResidency === 'US' || profile?.taxResidency === 'OTHER' ? profile.taxResidency : '',
    taxCountry: profile?.taxCountry ?? '',
    favoriteBroker: profile?.favoriteBroker ?? '',
    brokers: profile?.brokers ?? [],
    experience: profile?.experience ?? '',
    instruments: profile?.instruments ?? [],
    optionsExperience: profile?.optionsExperience ?? '',
    riskTolerance: profile?.riskTolerance ?? '',
    horizon: profile?.horizon ?? '',
    acceptedClauses: profile?.marketingOptIn ? ['marketing'] : [],
  };
}

export const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/** Campos que faltan antes de enviar (mismas claves que devuelve el backend en `fields`). */
export function missingFields(f: OnboardingForm, clauses: OnboardingClause[]): string[] {
  const out: string[] = [];
  if (f.displayName.trim().length < 2) out.push('displayName');
  if (!f.country) out.push('country');
  if (!f.taxResidency) out.push('taxResidency');
  if (f.taxResidency === 'OTHER' && !f.taxCountry) out.push('taxCountry');
  if (!f.favoriteBroker) out.push('favoriteBroker');
  if (!f.experience) out.push('experience');
  if (!f.optionsExperience) out.push('optionsExperience');
  if (clauses.some((c) => c.required && !f.acceptedClauses.includes(c.key))) out.push('acceptedClauses');
  return out;
}

export function toPayload(f: OnboardingForm, locale: string) {
  return {
    ...f,
    displayName: f.displayName.trim(),
    taxCountry: f.taxResidency === 'OTHER' ? f.taxCountry : null,
    riskTolerance: f.riskTolerance || null,
    horizon: f.horizon || null,
    locale: locale === 'en' ? 'en' : 'es',
  };
}
