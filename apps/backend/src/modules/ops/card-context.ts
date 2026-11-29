// Datos comunes de las tarjetas de aviso (funciones puras): instrumentos con su caída desde el máximo, BHT con su banda
// y tendencia, la celda de la matriz BHT × tendencia (12 meses) y las secciones de episodio, ciclo de venta y red de
// seguridad. Mismas etiquetas que el sitio (bhtBands.ts y trendRegime.ts del frontend).
import { matrixBandOf, MATRIX_BAND_LO, type MatrixCell } from '../backtesting/bht-strategy';
import type { TrancheRoute, TranchesResult } from '../backtesting/tranches';
import { fmtDate, money, pct, type AlertCard, type InstrumentRow, type MatrixRow, type MatrixStat } from './alert-card';

const BHT_BANDS: Array<[number, string]> = [[40, 'Miedo extremo (alta oportunidad)'], [50, 'Miedo (oportunidad)'], [62, 'Neutral'], [70, 'Codicia (riesgo)'], [101, 'Codicia extrema (alto riesgo)']];
export const bhtBandLabel = (v: number | null) => (v == null ? '—' : BHT_BANDS.find(([hi]) => v < hi)![1]);
/** Índice de la banda del sitio (0 = miedo extremo … 4 = codicia extrema). */
export const bhtBandIndex = (v: number | null) => (v == null ? null : BHT_BANDS.findIndex(([hi]) => v < hi));
export const BHT_BAND_NAMES = BHT_BANDS.map(([, label]) => label);
export const BHT_BAND_RANGES = ['menos de 40', '40–49', '50–61', '62–69', '70 o más'];
/** Régimen del S&P 500: nombre, regla y lectura general (la tarjeta la reemplaza por la de su acción, trendNote). */
const TREND: Record<string, [string, string, string]> = {
  UPTREND: ['Tendencia alcista', 'arriba de su SMA 50 y de su SMA 200', 'Tendencia sana: históricamente, el menor riesgo de caídas fuertes en los siguientes 12 meses.'],
  PULLBACK: ['Corrección', 'abajo de su SMA 50 y arriba de su SMA 200', 'Retroceso dentro de una tendencia alcista: suele recuperarse; si pierde la SMA 200 pasa a tendencia bajista.'],
  REBOUND: ['Rebote', 'arriba de su SMA 50 y abajo de su SMA 200', 'Recuperación aún sin confirmar: el riesgo de caídas sigue alto hasta recuperar la SMA 200.'],
  DOWNTREND: ['Tendencia bajista', 'abajo de su SMA 50 y de su SMA 200', 'Tendencia bajista: históricamente, el mayor riesgo de caídas fuertes; por eso las compras se hacen por tramos.'],
};
/** Nombre del régimen («Tendencia bajista») y su regla contra la SMA 50 / SMA 200. */
export const trendName = (r: string) => TREND[r]?.[0] ?? r;
export const trendRuleOf = (r: string) => TREND[r]?.[1] ?? null;
const ABOVE_200 = ['UPTREND', 'PULLBACK'];
const MATRIX_RANGE = (k: number) => `${MATRIX_BAND_LO[k]}–${k + 1 < MATRIX_BAND_LO.length ? MATRIX_BAND_LO[k + 1] - 1 : 100}`;

export type AthAt = { pct: number; date: string; price: number } | null | undefined;
export type StrategyView = { bht: number | null; trend: string | null; date: string; matrix?: { cells: MatrixCell[]; from?: string | null; to?: string | null } } | null | undefined;
/** Instrumento de la ruta contra sus medias (SellResult.today). */
export type SmaView = { price: number | null; sma50: number | null; sma200: number | null; below200days: number; deathCross: boolean } | null | undefined;
export type SellSummary = { sold?: number; avgPrice?: number | null; cycle?: { start: string; days: number; peak: number; peakDate: string; fromPeak: number } | null; creditCycle?: boolean } | null | undefined;
export type NetSummary = { lastSale?: string | null; cashPct?: number; netBoughtPct?: number } | null | undefined;

export type CardInput = {
  route: TrancheRoute; date: string; half: TranchesResult | null | undefined;
  /** Caída desde el máximo (precio = máximo) de los tres instrumentos, de las dos rutas. */
  ath: { spx: AthAt; qqq: AthAt; tqqq: AthAt };
  strategies: { spx: StrategyView; qqq: StrategyView; tqqq: StrategyView };
  /** Las mismas matrices con solo los últimos 5 años. */
  strategies5y?: { spx: StrategyView; qqq: StrategyView; tqqq: StrategyView };
  /** Precio del instrumento de la ruta (QQQ o VOO) contra su SMA 50 y SMA 200. */
  sma?: SmaView;
  sell?: SellSummary; net?: NetSummary; link?: string | null; live?: boolean;
};
export type CardBase = Pick<AlertCard, 'route' | 'date' | 'instruments' | 'bht' | 'matrix' | 'link' | 'live'> & {
  drawdown: AlertCard['episode']; sellCycle: AlertCard['episode']; netState: AlertCard['episode'];
  /** Para trendNote: régimen del S&P 500, instrumento de la ruta y sus medias. */
  ctx: { regime: string | null; one: string; sma: SmaView };
};

const ROUTE_NAME: Record<TrancheRoute, string> = { qqq: 'Nasdaq-100 (QQQ / TQQQ)', voo: 'S&P 500 (VOO / UPRO)' };
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const monthYear = (d: string | null | undefined) => (d ? `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : null);
const gap = (p: number | null, m: number | null) => (p != null && m ? (p / m - 1) * 100 : null);

/** «QQQ: −5.6% vs su SMA 50 · −0.2% vs su SMA 200 (3 cierres seguidos debajo)». */
export function smaLine(one: string, v: SmaView): string | null {
  if (!v) return null;
  const g50 = gap(v.price, v.sma50), g200 = gap(v.price, v.sma200);
  if (g50 == null && g200 == null) return null;
  const n = v.below200days;
  return `${one}: ${pct(g50)} vs su SMA 50 · ${pct(g200)} vs su SMA 200${n > 0 ? ` (${n} ${n === 1 ? 'cierre' : 'cierres seguidos'} debajo)` : ''}${v.deathCross ? ' · SMA 50 bajo la SMA 200' : ''}`;
}

export type NoteFor = { kind: 'buy' | 'sell' | 'net'; id: string } | { kind: 'near0' | 'near1' };
/**
 * Lectura de la tendencia para la acción de la tarjeta, para que no contradiga la regla que la activó: p. ej. V5 se
 * activa porque el instrumento de la ruta perdió su SMA 200, aunque el S&P 500 siga en corrección arriba de la suya.
 */
export function trendNote(b: CardBase, f: NoteFor): string | null {
  const { regime, one, sma } = b.ctx;
  if (!regime) return null;
  const up = ABOVE_200.includes(regime);
  const spUp = 'El S&P 500 sigue arriba de su SMA 200';
  const spDown = 'El S&P 500 está debajo de su SMA 200';
  if (f.kind === 'buy') {
    return up
      ? `${spUp}: la tendencia de fondo sigue a favor y, históricamente, las caídas posteriores han sido menores.`
      : `${spDown}. Comprar con la tendencia en contra es parte del diseño: la escalera entra por tramos porque el camino suele traer más caídas (ver la caída máxima promedio abajo).`;
  }
  if (f.kind === 'sell') {
    const sp = up ? ` ${spUp} (${TREND[regime][0].toLowerCase()})${one === 'QQQ' ? ': por ahora la ruptura es del Nasdaq-100' : ''}.` : ` ${spDown} también.`;
    if (f.id === 'V5') {
      const why = sma && sma.below200days >= 3 ? `${one} lleva ${sma.below200days} cierres seguidos debajo de su SMA 200` : `${one} hizo Death Cross (su SMA 50 cruzó debajo de la SMA 200)`;
      return `${why}: es la ruptura de tendencia que activa V5.${sp}`;
    }
    if (f.id === 'V4') return `${one} cerró debajo de su SMA 50 con el mercado caro: es la primera grieta de la tendencia.${sp}`;
    return 'Venta por valuación: el mercado está caro y el precio muestra la primera debilidad. La tendencia todavía puede seguir a favor; por eso el modelo vende por tramos y empieza por el apalancado.';
  }
  if (f.kind === 'net') {
    if (f.id === 'Bv') return `El precio ya rebota arriba de su SMA 50 ascendente: la red recompra con el mercado barato aunque la tendencia de fondo ${up ? 'siga a favor' : 'todavía no se confirma (S&P 500 debajo de su SMA 200)'}.`;
    if (f.id === 'Ds') return `La red recompra sin esperar rebote porque la valuación está en mínimos y el crédito se alivia; ${up ? 'el S&P 500 sigue arriba de su SMA 200' : 'la tendencia puede seguir en contra un tiempo'}.`;
    return 'El precio regresó a su máximo de 12 meses con la SMA 50 arriba de la SMA 200: la tendencia se recuperó y la red recompra para no quedarse fuera.';
  }
  if (f.kind === 'near0') return 'En una capitulación la tendencia casi siempre está en contra: si se considera comprar, que sea poco y por tramos.';
  return up
    ? `${spUp}: la caída es una corrección dentro de una tendencia alcista.`
    : `${spDown}: si se decide una compra parcial, mejor por tramos.`;
}
const inst = (name: string, a: AthAt): InstrumentRow => ({ name, price: a ? a.price * (1 + a.pct / 100) : null, dd: a?.pct ?? null, ath: a?.price ?? null, athDate: a?.date ?? null });

export function cardBase(i: CardInput): CardBase {
  const s0 = i.strategies.spx ?? i.strategies.qqq ?? null;
  const bht = s0?.bht ?? i.half?.today.bht ?? null;
  const trend = s0?.trend ?? null;
  let matrix: CardBase['matrix'] = null;
  if (bht != null && trend) {
    const band = matrixBandOf(bht);
    const cell = (st: StrategyView): MatrixStat | null => {
      const c = st?.matrix?.cells.find((x) => x.band === band && x.regime === trend);
      return c ? { avg12m: c.avg12m, pos12m: c.pos12m, avgMdd: c.avgMdd, n: c.n } : null;
    };
    const y5 = i.strategies5y ?? { spx: null, qqq: null, tqqq: null };
    const rows: MatrixRow[] = (['spx', 'qqq', 'tqqq'] as const).flatMap((k) => {
      const st = i.strategies[k], all = cell(st);
      return all && all.n > 0 ? [{ name: k === 'spx' ? 'S&P 500' : k.toUpperCase(), since: st?.matrix?.from?.slice(0, 4) ?? null, all, y5: cell(y5[k]) }] : [];
    });
    const m5 = y5.spx?.matrix;
    // La matriz clasifica los días por la tendencia del S&P 500; si QQQ está del otro lado de su SMA 200, avisarlo.
    const g200 = gap(i.sma?.price ?? null, i.sma?.sma200 ?? null);
    const spUp = ABOVE_200.includes(trend);
    const note = i.route === 'qqq' && g200 != null && (g200 >= 0) !== spUp
      ? (spUp
        ? 'La matriz usa la tendencia del S&P 500, que sigue arriba de su SMA 200; QQQ ya está debajo de la suya, así que estos promedios pueden ser optimistas para el Nasdaq-100.'
        : 'La matriz usa la tendencia del S&P 500, que está debajo de su SMA 200; QQQ sigue arriba de la suya, así que estos promedios pueden ser pesimistas para el Nasdaq-100.')
      : null;
    if (rows.length) matrix = {
      header: `BHT ${MATRIX_RANGE(band)} con el S&P 500 en ${(TREND[trend]?.[0] ?? trend).toLowerCase()}`, rows,
      y5Range: m5?.from && m5.to ? `${monthYear(m5.from)} a ${monthYear(m5.to)}` : null, note,
    };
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
    bht: {
      value: bht, band: bhtBandLabel(bht), trend: trend ? TREND[trend]?.[0] ?? trend : null, trendRule: trend ? TREND[trend]?.[1] ?? null : null,
      routeSma: smaLine(one === 'S&P 500' ? 'VOO' : one, i.sma), trendRead: trend ? TREND[trend]?.[2] ?? null : null, asOf: s0?.date && s0.date !== i.date ? s0.date : null,
    },
    matrix, link: i.link ?? null, live: i.live,
    drawdown, sellCycle, netState, ctx: { regime: trend, one: one === 'S&P 500' ? 'VOO' : one, sma: i.sma },
  };
}
