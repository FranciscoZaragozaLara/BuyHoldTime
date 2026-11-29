import { TOKENS } from '@/lib/designTokens';
// Fuente única de las bandas del semáforo BHT Index.
// Si cambian los cortes, colores, etiquetas o consejos, editar SOLO este archivo:
// gauge, leyenda, hover, Timeline, Stats y tablas toman todo de aquí.
export interface BhtBand {
  lo: number;
  hi: number;
  color: string;
  textClass: string;
  label: string;
  range: string;
  advice: string;
}

export const BHT_BANDS: BhtBand[] = [
  { lo: 0, hi: 40, color: '#22c55e', textClass: 'text-favorable-400', label: 'Miedo Extremo (Alta Oportunidad)', range: '0–39', advice: 'Miedo extremo suele ser la mejor oportunidad: es donde la escalera de compra despliega más (T0–T4), con más apalancado (TQQQ) en los últimos tramos. Entra por tramos y no todo de golpe: el piso solo se confirma después. El margen solo tiene sentido si toleras alta volatilidad.' },
  { lo: 40, hi: 50, color: '#84cc36', textClass: 'text-lime-400', label: 'Miedo (Oportunidad)', range: '40–49', advice: 'Zona favorable: aquí suele activarse la escalera de compra. Con tendencia alcista puedes sumar exposición; con tendencia bajista conviene entrar por tramos y dejar los apalancados (TQQQ) para cuando la caída se desacelera o se confirma el suelo. Evita el margen extremo.' },
  { lo: 50, hi: 62, color: '#eab308', textClass: 'text-caution-300', label: 'Neutral', range: '50–61', advice: 'Sin señal clara: sugerimos no aumentar apalancados ni margen (TQQQ, SOXL), salvo los tramos de una escalera de compra activa. Mantener posiciones y acumular liquidez y defensivas suele ser la estrategia base.' },
  { lo: 62, hi: 70, color: TOKENS.elevated, textClass: 'text-elevated-400', label: 'Codicia (Riesgo)', range: '62–69', advice: 'Riesgo en aumento: la escalera de venta aún no vende por valuación (empieza en BHT 70). Es momento de prepararse: bajar el margen, no sumar apalancados y mantener al menos un 10% en efectivo o SGOV para aprovechar oportunidades.' },
  { lo: 70, hi: 100, color: TOKENS.risk, textClass: 'text-risk-400', label: 'Codicia Extrema (Alto Riesgo)', range: '70–100', advice: 'Riesgo alto: la escalera de venta reduce por tramos al primer signo de debilidad (V1–V3 con BHT 70/75/80), empezando por los apalancados. Sugerimos eliminar el margen, dejar los apalancados por debajo del 20%, mover un 20–40% a defensivas (SGOV/IB01 o SCHD según tu perfil) y acumular efectivo para las caídas.' },
];

// Cortes interiores (bordes entre bandas), para degradados y geometría del gauge.
export const BHT_CUTS = [40, 50, 62, 70];

export const bhtBand = (v: number): BhtBand =>
  BHT_BANDS.find((b) => v >= b.lo && (v < b.hi || b.hi === 100)) ??
  (v < 0 ? BHT_BANDS[0] : BHT_BANDS[BHT_BANDS.length - 1]);

export const bhtBandColor = (v: number): string => bhtBand(v).color;
export const bhtBandLabel = (v: number): string => bhtBand(v).label;

// Color de semaforización de cualquier puntaje 0-100 (mismas bandas del BHT).
export const capeScoreColor = bhtBandColor;
