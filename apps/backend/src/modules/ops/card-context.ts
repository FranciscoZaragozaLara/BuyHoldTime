// Datos comunes de las tarjetas de aviso (funciones puras): instrumentos con su caída desde el máximo, BHT con su banda
// y tendencia, la celda de la matriz BHT × tendencia (12 meses) y las secciones de episodio, ciclo de venta y red de
// seguridad. Mismas etiquetas que el sitio (bhtBands.ts y trendRegime.ts del frontend).
import { matrixBandOf, MATRIX_BAND_LO, type MatrixCell } from '../backtesting/bht-strategy';
import type { TrancheRoute, TranchesResult } from '../backtesting/tranches';
import { fmtDate, money, pct, type AlertCard, type InstrumentRow, type MatrixRow } from './alert-card';

const BHT_BANDS: Array<[number, string]> = [[40, 'Miedo extremo (alta oportunidad)'], [50, 'Miedo (oportunidad)'], [62, 'Neutral'], [70, 'Codicia (riesgo)'], [101, 'Codicia extrema (alto riesgo)']];
export const bhtBandLabel = (v: number | null) => (v == null ? '—' : BHT_BANDS.find(([hi]) => v < hi)![1]);
const TREND: Record<string, [string, string]> = {
  UPTREND: ['Tendencia alcista', 'Tendencia sana: históricamente, el menor riesgo de caídas fuertes en los siguientes 12 meses.'],
  PULLBACK: ['Corrección', 'Retroceso dentro de una tendencia alcista: suele recuperarse; vigilar que no pierda la SMA 200.'],
  REBOUND: ['Rebote', 'Recuperación aún sin confirmar: el riesgo de caídas sigue alto hasta recuperar la SMA 200.'],
  DOWNTREND: ['Tendencia bajista', 'Tendencia bajista: históricamente, el mayor riesgo de caídas fuertes; conviene esperar confirmación.'],
};
const MATRIX_RANGE = (k: number) => `${MATRIX_BAND_LO[k]}–${k + 1 < MATRIX_BAND_LO.length ? MATRIX_BAND_LO[k + 1] - 1 : 100}`;

export type AthAt = { pct: number; date: string; price: number } | null | undefined;
export type StrategyView = { bht: number | null; trend: string | null; date: string; matrix?: { cells: MatrixCell[] } } | null | undefined;
export type SellSummary = { sold?: number; avgPrice?: number | null; cycle?: { start: string; days: number; peak: number; peakDate: string; fromPeak: number } | null; creditCycle?: boolean } | null | undefined;
export type NetSummary = { lastSale?: string | null; cashPct?: number; netBoughtPct?: number } | null | undefined;

export type CardInput = {
  route: TrancheRoute; date: string; half: TranchesResult | null | undefined;
  /** Caída desde el máximo (precio = máximo) de los tres instrumentos, de las dos rutas. */
  ath: { spx: AthAt; qqq: AthAt; tqqq: AthAt };
  strategies: { spx: StrategyView; qqq: StrategyView; tqqq: StrategyView };
  sell?: SellSummary; net?: NetSummary; link?: string | null; live?: boolean;
};
export type CardBase = Pick<AlertCard, 'route' | 'date' | 'instruments' | 'bht' | 'matrix' | 'link' | 'live'> & {
  drawdown: AlertCard['episode']; sellCycle: AlertCard['episode']; netState: AlertCard['episode'];
};

const ROUTE_NAME: Record<TrancheRoute, string> = { qqq: 'Nasdaq-100 (QQQ / TQQQ)', voo: 'S&P 500 (VOO / UPRO)' };
const inst = (name: string, a: AthAt): InstrumentRow => ({ name, price: a ? a.price * (1 + a.pct / 100) : null, dd: a?.pct ?? null, ath: a?.price ?? null, athDate: a?.date ?? null });

export function cardBase(i: CardInput): CardBase {
  const s0 = i.strategies.spx ?? i.strategies.qqq ?? null;
  const bht = s0?.bht ?? i.half?.today.bht ?? null;
  const trend = s0?.trend ?? null;
  let matrix: CardBase['matrix'] = null;
  if (bht != null && trend) {
    const band = matrixBandOf(bht);
    const rows: MatrixRow[] = ([['S&P 500', i.strategies.spx], ['QQQ', i.strategies.qqq], ['TQQQ', i.strategies.tqqq]] as const).flatMap(([name, st]) => {
      const c = st?.matrix?.cells.find((x) => x.band === band && x.regime === trend);
      return c && c.n > 0 ? [{ name, avg12m: c.avg12m, pos12m: c.pos12m, avgMdd: c.avgMdd, n: c.n }] : [];
    });
    if (rows.length) matrix = { header: `BHT ${MATRIX_RANGE(band)} × ${TREND[trend]?.[0] ?? trend}`, rows };
  }
  const e = i.half?.episode;
  const one = i.route === 'qqq' ? 'QQQ' : 'S&P 500';
  const drawdown: CardBase['drawdown'] = e ? {
    title: 'Episodio de caída',
    rows: [
      { label: 'Inicio del episodio', value: fmtDate(e.start) },
      { label: `Máximo previo (${one})`, value: `${money(e.peak)} · ${fmtDate(e.peakDate)}` },
      { label: 'Sesiones desde el máximo', value: String(e.peakDays ?? e.days) },
      { label: 'Caída máxima del episodio', value: `${pct(e.ddMax)} (mínimo ${money(e.min)} el ${fmtDate(e.minDate)})` },
      { label: 'Desplegado de la escalera', value: `${Math.round((i.half?.deployed ?? 0) * 100)}%${i.half?.avgPrice ? ` · precio promedio ${money(i.half.avgPrice)}` : ''}` },
    ],
  } : null;
  const c = i.sell?.cycle;
  const sellCycle: CardBase['sellCycle'] = c ? {
    title: 'Ciclo de venta',
    rows: [
      { label: 'Inicio del ciclo', value: `${fmtDate(c.start)} (${c.days} sesiones)` },
      { label: `Máximo del ciclo (${one})`, value: `${money(c.peak)} · ${fmtDate(c.peakDate)}` },
      { label: 'Caída desde ese máximo', value: pct(c.fromPeak) },
      { label: 'Vendido en el ciclo', value: `${Math.round((i.sell?.sold ?? 0) * 100)}%${i.sell?.avgPrice ? ` · precio promedio ${money(i.sell.avgPrice)}` : ''}` },
      ...(i.sell?.creditCycle ? [{ label: 'Origen', value: 'crisis de crédito' }] : []),
    ],
  } : null;
  const n = i.net;
  const netState: CardBase['netState'] = n?.lastSale ? {
    title: 'Efectivo de la venta',
    rows: [
      { label: 'Última venta', value: fmtDate(n.lastSale) },
      { label: 'Efectivo pendiente de recomprar', value: `${Math.round((n.cashPct ?? 0) * 100)}% del portafolio` },
      { label: 'Ya recomprado por la red', value: `${Math.round((n.netBoughtPct ?? 0) * 100)}%` },
    ],
  } : null;
  return {
    route: ROUTE_NAME[i.route], date: i.date,
    instruments: [{ ...inst('S&P 500', i.ath.spx), index: true }, inst('QQQ', i.ath.qqq), inst('TQQQ', i.ath.tqqq)],
    bht: { value: bht, band: bhtBandLabel(bht), trend: trend ? TREND[trend]?.[0] ?? trend : null, trendRead: trend ? TREND[trend]?.[1] ?? null : null, asOf: s0?.date && s0.date !== i.date ? s0.date : null },
    matrix, link: i.link ?? null, live: i.live,
    drawdown, sellCycle, netState,
  };
}
