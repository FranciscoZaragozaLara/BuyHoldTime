// Señales de la escalera del BHT para el resumen diario (funciones puras, digest-signals.spec.ts):
//  - Eventos de compra (T0–T4) y venta (V1–V5) de los últimos 30 días y su resultado hasta hoy.
//  - Compra más cercana al mínimo del último episodio y su rendimiento hasta hoy.
//  - Venta más cercana al máximo del último ciclo: ventaja frente a mantener (vender y recomprar con la siguiente
//    compra, o hasta hoy) y caída del episodio sin y con la señal.
// Cada instrumento usa la escalera de su ruta (igual que la vista de caídas del portal): S&P 500 → ruta 'voo';
// QQQ y TQQQ → ruta 'qqq'. Precios de cierre (ajustados en QQQ/TQQQ); resultados históricos e hipotéticos.
import type { PricePoint } from './digest-data';

export type Route = 'voo' | 'qqq';
export type LadderEvent = { date: string; id: string; kind: 'buy' | 'sell'; route: Route };
export type RouteInstruments = Record<Route, { symbol: string; series: PricePoint[] }[]>;

const DAY = 864e5;
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY;
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const pct = (a: number, b: number) => (a / b - 1) * 100;

/** Cierre del día o, si no hubo sesión, del siguiente; null si no hay. */
export function closeOnOrAfter(s: PricePoint[], d: string): PricePoint | null {
  for (const p of s) if (p.date >= d) return p;
  return null;
}
const last = (s: PricePoint[]) => s[s.length - 1] ?? null;
const between = (s: PricePoint[], a: string, b: string) => s.filter((p) => p.date >= a && p.date <= b);
const minOf = (s: PricePoint[]) => s.reduce<PricePoint | null>((m, p) => (!m || p.close < m.close ? p : m), null);
const maxOf = (s: PricePoint[]) => s.reduce<PricePoint | null>((m, p) => (!m || p.close > m.close ? p : m), null);

/** Agrupa eventos ordenados en episodios: uno nuevo si pasan más de `gapDays` días naturales. */
export function clusters<E extends { date: string }>(events: E[], gapDays = 120): E[][] {
  const out: E[][] = [];
  for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
    const cur = out[out.length - 1];
    if (cur && days(cur[cur.length - 1].date, e.date) <= gapDays) cur.push(e); else out.push([e]);
  }
  return out;
}

export type EventOutcome = { symbol: string; pct: number };

/** Variación de cada instrumento (S&P 500, QQQ, TQQQ) desde el cierre de `date` (o el siguiente) hasta hoy. */
export function changeSince(inst: RouteInstruments, date: string): EventOutcome[] {
  return [...inst.voo, ...inst.qqq].flatMap(({ symbol, series }) => {
    const at = closeOnOrAfter(series, date), now = last(series);
    return at && now && now.date > at.date ? [{ symbol, pct: pct(now.close, at.close) }] : [];
  });
}
/**
 * Protección de vender el día `date`: caída desde el precio de venta hasta el mínimo del siguiente EPISODIO de caída
 * cuyo mínimo quede debajo del precio de venta.
 * Episodio = caída de al menos `minDd` (5%: un retroceso de mercado) desde el máximo acumulado después de la venta;
 * termina cuando el precio supera ese máximo. Así un vaivén de un día no corta el episodio (antes, la venta V5 del
 * 9-nov-2026 se cortaba el 11-nov con −0.7% y no llegaba al mínimo del 20-nov, −10.4%). Se busca hasta `until`
 * (la siguiente compra de la escalera: ahí se vuelve a entrar) o hoy; un episodio en curso cuenta con su mínimo hasta hoy.
 * null si ningún episodio quedó debajo del precio de venta: no hubo protección (todavía no ocurre).
 */
export function dropAfter(series: PricePoint[], date: string, until?: string, minDd = 0.05): { pct: number; lowDate: string; now: number; end: string | null } | null {
  const at = closeOnOrAfter(series, date), now = last(series);
  if (!at || !now) return null;
  let peak = at.close;
  let low: PricePoint | null = null;
  let end: string | null = null; // primer cierre que supera el máximo del episodio (excluido); null = sigue o hasta `until`
  const protects = () => !!low && low.close <= peak * (1 - minDd) && low.close < at.close;
  for (const p of series) {
    if (p.date <= at.date) continue;
    if (until && p.date > until) break;
    if (p.close > peak) {
      if (protects()) { end = p.date; break; } // episodio cerrado con mínimo debajo del precio de venta: es el más próximo
      peak = p.close; low = null; // nuevo máximo: empieza otro episodio
      continue;
    }
    if (!low || p.close < low.close) low = p;
  }
  if (!protects()) return null;
  return { pct: -pct(low!.close, at.close), lowDate: low!.date, now: pct(now.close, at.close), end };
}

/**
 * Protección de vender en `date` para los instrumentos de una ruta, en el MISMO episodio: lo define el primero (S&P 500 o
 * QQQ) y los demás (TQQQ) se miden dentro de esa ventana. Si no, TQQQ —que por el apalancamiento tarda más en recuperar
 * máximos— podía caer en otro episodio (15-may-2026: QQQ al mínimo de julio y TQQQ al de noviembre).
 */
export function routeProtection(list: { symbol: string; series: PricePoint[] }[], date: string, until?: string): RecentOutcome[] {
  const ref = list[0];
  const ep = ref ? dropAfter(ref.series, date, until) : null;
  if (!ep) return [];
  return list.flatMap(({ symbol, series }) => {
    const at = closeOnOrAfter(series, date), now = last(series);
    if (!at || !now) return [];
    const w = series.filter((p) => p.date > at.date && (!ep.end || p.date < ep.end) && (!until || p.date <= until));
    const low = minOf(w);
    return low && low.close < at.close ? [{ symbol, pct: -pct(low.close, at.close), now: pct(now.close, at.close), lowDate: low.date }] : [];
  });
}

/** Protección de vender en `date` para cada instrumento (S&P 500, QQQ, TQQQ); solo los que sí cayeron después. */
export function protectionSince(inst: RouteInstruments, date: string): RecentOutcome[] {
  return [...routeProtection(inst.voo, date), ...routeProtection(inst.qqq, date)];
}

/**
 * Resultado de una señal reciente por instrumento.
 *  - compra: `pct` = subida desde la señal hasta hoy.
 *  - venta: `pct` = caída evitada hasta el MÍNIMO posterior (peor cierre después de vender, hasta la siguiente compra de
 *    la ruta —cuando se vuelve a entrar— o hasta hoy), en `lowDate`. Medir solo contra hoy subestimaba la venta si el
 *    precio ya rebotó (V5 del 9-nov-2026: QQQ −1.9% a hoy, pero −10.4% al mínimo del 20-nov).
 *  - `now` = variación de hoy frente al precio de la señal (con signo).
 */
export type RecentOutcome = { symbol: string; pct: number; now: number; lowDate?: string };
export type RecentEvent = LadderEvent & { bht: number | null; outcomes: RecentOutcome[] };

/** Eventos desde `from` y su resultado por instrumento de su ruta; solo se informan resultados positivos. */
export function recentEvents(events: LadderEvent[], from: string, inst: RouteInstruments, bhtAt: (d: string) => number | null): RecentEvent[] {
  return events.filter((e) => e.date >= from).sort((a, b) => a.date.localeCompare(b.date)).map((e) => {
    const rebuy = e.kind === 'sell'
      ? events.filter((x) => x.kind === 'buy' && x.route === e.route && x.date > e.date).sort((a, b) => a.date.localeCompare(b.date))[0]?.date
      : undefined;
    if (e.kind === 'sell') return { ...e, bht: bhtAt(e.date), outcomes: routeProtection(inst[e.route], e.date, rebuy) };
    return {
      ...e, bht: bhtAt(e.date),
      outcomes: inst[e.route].flatMap(({ symbol, series }) => {
        const at = closeOnOrAfter(series, e.date), now = last(series);
        if (!at || !now || now.date <= at.date) return [];
        const nowPct = pct(now.close, at.close);
        return e.kind === 'buy' && nowPct > 0 ? [{ symbol, pct: nowPct, now: nowPct }] : [];
      }),
    };
  });
}

export type BuyCaseRow = { symbol: string; price: number; today: number; ret: number };
/** Ciclo completo: vender en la señal más cercana al máximo del episodio posterior a la compra (misma ruta). */
export type BuyExit = { date: string; id: string; bht: number | null; rows: { symbol: string; entry: number; exit: number; ret: number }[] };
export type BuyCase = { route: Route; date: string; id: string; bht: number | null; bottomDate: string; fromBottomPct: number; rows: BuyCaseRow[];
  /** null: la escalera de la ruta aún no vende después de esta compra (la posición seguiría abierta). */ exit?: BuyExit | null };

/** Del último episodio de compras de la ruta, la compra con precio más cercano al mínimo del episodio. */
export function bestBuy(events: LadderEvent[], route: Route, inst: RouteInstruments, bhtAt: (d: string) => number | null): BuyCase | null {
  const buys = events.filter((e) => e.kind === 'buy' && e.route === route);
  const ep = clusters(buys).pop();
  const ref = inst[route][0]?.series;
  if (!ep || !ref?.length) return null;
  const today = last(ref)!.date;
  const window = between(ref, shift(ep[0].date, -60), [shift(ep[ep.length - 1].date, 60), today].sort()[0]);
  const bottom = minOf(window);
  if (!bottom) return null;
  let best: { e: LadderEvent; gap: number } | null = null;
  for (const e of ep) {
    const at = closeOnOrAfter(ref, e.date);
    if (!at) continue;
    const gap = Math.abs(pct(at.close, bottom.close));
    if (!best || gap < best.gap) best = { e, gap };
  }
  if (!best) return null;
  const rows = inst[route].flatMap(({ symbol, series }) => {
    const at = closeOnOrAfter(series, best!.e.date), now = last(series);
    return at && now && now.date > at.date ? [{ symbol, price: at.close, today: now.close, ret: pct(now.close, at.close) }] : [];
  });
  const refAt = closeOnOrAfter(ref, best.e.date)!;
  return { route, date: best.e.date, id: best.e.id, bht: bhtAt(best.e.date), bottomDate: bottom.date, fromBottomPct: pct(refAt.close, bottom.close), rows };
}

export type SellCaseRow = {
  symbol: string; price: number; peak: number; trough: number;
  /** Caída del episodio manteniendo (máximo → mínimo) y con la señal (máximo → peor cierre hasta vender). */
  holdDD: number; sellDD: number;
  /** Ventaja de vender y recomprar (o hasta hoy) frente a mantener, en %. */
  gain: number;
};
export type SellCase = {
  route: Route; date: string; id: string; bht: number | null; peakDate: string; fromPeakPct: number;
  rebuy: { date: string; id: string } | null; until: string; rows: SellCaseRow[];
};

/** Del último ciclo de ventas de la ruta, la venta más cercana al máximo, con su ventaja y la caída evitada. */
export function bestSell(events: LadderEvent[], route: Route, inst: RouteInstruments, bhtAt: (d: string) => number | null): SellCase | null {
  const sells = events.filter((e) => e.kind === 'sell' && e.route === route);
  const cyc = clusters(sells).pop();
  const ref = inst[route][0]?.series;
  if (!cyc || !ref?.length) return null;
  const today = last(ref)!.date;
  const peak = maxOf(between(ref, shift(cyc[0].date, -90), [shift(cyc[cyc.length - 1].date, 20), today].sort()[0]));
  if (!peak) return null;
  let best: { e: LadderEvent; gap: number } | null = null;
  for (const e of cyc) {
    const at = closeOnOrAfter(ref, e.date);
    if (!at) continue;
    const gap = Math.abs(pct(at.close, peak.close));
    if (!best || gap < best.gap) best = { e, gap };
  }
  if (!best) return null;
  const sellDate = best.e.date;
  // Recompra: la primera compra de la ruta después del ciclo; si no hay, el resultado va hasta hoy.
  const rebuyEv = events.filter((e) => e.kind === 'buy' && e.route === route && e.date > cyc[cyc.length - 1].date).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
  const until = rebuyEv?.date ?? today;
  const rows = inst[route].flatMap(({ symbol, series }) => {
    const at = closeOnOrAfter(series, sellDate);
    const end = rebuyEv ? closeOnOrAfter(series, until) : last(series);
    const pk = maxOf(between(series, shift(cyc[0].date, -90), sellDate));
    if (!at || !end || !pk) return [];
    // Mínimo del episodio después del máximo: hasta 60 días después de la recompra (o hasta hoy).
    const trough = minOf(between(series, pk.date, rebuyEv ? [shift(until, 60), today].sort()[0] : today));
    const worstBeforeSell = minOf(between(series, pk.date, at.date));
    if (!trough || !worstBeforeSell) return [];
    return [{
      symbol, price: at.close, peak: pk.close, trough: trough.close,
      holdDD: pct(trough.close, pk.close), sellDD: pct(Math.min(worstBeforeSell.close, at.close), pk.close),
      gain: pct(at.close, end.close),
    }];
  });
  const refAt = closeOnOrAfter(ref, sellDate)!;
  return { route, date: sellDate, id: best.e.id, bht: bhtAt(sellDate), peakDate: peak.date, fromPeakPct: pct(refAt.close, peak.close), rebuy: rebuyEv ? { date: rebuyEv.date, id: rebuyEv.id } : null, until, rows };
}

/**
 * Rendimiento de comprar en la compra más cercana al mínimo y vender en la venta más cercana al máximo del episodio
 * siguiente (misma ruta). null si esa venta no es posterior a la compra (p. ej. la escalera del S&P 500 vendió por última
 * vez en 2022 y compró en 2025: todavía no hay salida).
 */
export function roundTrip(buy: BuyCase, sell: SellCase | null | undefined, inst: RouteInstruments): BuyExit | null {
  if (!sell || sell.route !== buy.route || sell.date <= buy.date) return null;
  const rows = inst[buy.route].flatMap(({ symbol, series }) => {
    const a = closeOnOrAfter(series, buy.date), b = closeOnOrAfter(series, sell.date);
    return a && b && b.date > a.date ? [{ symbol, entry: a.close, exit: b.close, ret: pct(b.close, a.close) }] : [];
  });
  return rows.length ? { date: sell.date, id: sell.id, bht: sell.bht, rows } : null;
}
