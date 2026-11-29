// Acciones reales de las escaleras del día (compras T0–T4, ventas V1–V5 y red de seguridad R) para avisarlas por
// Telegram/correo (funciones puras; signal-alerts.service.ts las revisa a diario). Lectura del modelo, no recomendación.
import type { NetEvent } from '../backtesting/reentry';
import type { TrancheId, TrancheRoute, TranchesResult } from '../backtesting/tranches';
import { money, type AlertCard } from './alert-card';
import { trendNote, type CardBase } from './card-context';

export type SellView = { creditCycle?: boolean | null; tranches: Array<{ id: string; weight: number; from3x: number; status: string; date: string | null; price: number | null }> } | null | undefined;
export type NetView = { events?: NetEvent[] } | null | undefined;

export type LadderEvent =
  | { kind: 'buy'; id: TrancheId; date: string; price: number; weight: number; size: number; lev3x: number; backup: boolean }
  | { kind: 'sell'; id: string; date: string; price: number; weight: number; from3x: number; credit: boolean }
  | { kind: 'net'; id: 'Bv' | 'Ds' | 'R1e'; date: string; price: number; pct: number };

/** Acciones que dispararon exactamente el día `date`. */
export function ladderEventsOn(date: string, half: TranchesResult | null | undefined, sell: SellView, net: NetView): LadderEvent[] {
  const out: LadderEvent[] = [];
  for (const t of half?.tranches ?? []) {
    if (t.status === 'today' && t.date === date && t.price != null) out.push({ kind: 'buy', id: t.id as TrancheId, date, price: t.price, weight: t.weight, size: t.size, lev3x: t.lev3x, backup: !!t.backup });
  }
  for (const t of sell?.tranches ?? []) {
    if (t.status === 'today' && t.date === date && t.price != null) out.push({ kind: 'sell', id: t.id, date, price: t.price, weight: t.weight, from3x: t.from3x, credit: !!sell?.creditCycle });
  }
  for (const e of net?.events ?? []) {
    if (e.date === date) out.push({ kind: 'net', id: e.rule as 'Bv' | 'Ds' | 'R1e', date, price: e.price, pct: e.pct });
  }
  return out;
}

const INSTR: Record<TrancheRoute, [string, string]> = { qqq: ['QQQ', 'TQQQ'], voo: ['VOO', 'UPRO'] };
// Reglas en palabras, iguales a las del sitio (RULES de BhtTranchesView y TRANCHE_CFG/SELL_CFG/NET_CFG). La mezcla
// 1×/3× no va aquí: sale del tramo real (puede cambiar con la corrección sectorial o el respaldo).
const BUY: Record<TrancheId, [string, string]> = {
  T0: ['Capitulación', 'Pánico extremo en un desplome rápido, las 4 condiciones el mismo día (una vez por episodio): caída S&P 500 ≤ −15% o QQQ ≤ −20% desde su máximo, caída en 10 sesiones S&P 500 ≥ 10% o QQQ ≥ 13%, VIX/VIX3M > 1.20 y crédito todavía sano (HY < 6%).'],
  T1: ['Pánico terminando', 'Permiso (S&P 500 ≤ −10% o QQQ ≤ −15% desde su máximo de 12 meses), sin veto de crédito y voto de volatilidad: la curva VIX/VIX3M, armada sobre 1.05, regresó debajo de 1, o el VIX está ≥ 25% debajo de su máximo de 20 días con BHT < 50 (< 55 con el CAPE bajo).'],
  T2: ['Desaceleración', '≥ 5 sesiones después de T1, caída del episodio S&P 500 ≤ −15% o QQQ ≤ −22%, sin veto de crédito y dos votos: volatilidad y desaceleración de la caída (curvatura de la EMA 50 o regreso a la banda de Bollinger −2σ).'],
  T3: ['Validación', '≥ 10 sesiones después de T2, sin veto de crédito y confirmación del suelo: retest del mínimo (≤ 3% arriba de él tras rebotar ≥ 8%) con un voto, o 3 cierres arriba de la EMA 50 ascendente.'],
  T4: ['Valuación profunda', 'Caída S&P 500 ≤ −25% o QQQ ≤ −35%, CAPE debajo de su mediana de 20 años, crédito ≥ 15% debajo de su máximo de 12 meses y al menos un voto. Respaldo: si a los 12 meses del episodio no se activó y el precio está arriba de su EMA 200, compra en 1×.'],
};
const SELL: Record<string, [string, (one: string) => string]> = {
  V1: ['Codicia', (o) => `BHT ≥ 70 y primera debilidad de ${o}: ≥ 3% debajo de su máximo de 20 días.`],
  V2: ['Codicia extrema', (o) => `BHT ≥ 75, primera debilidad de ${o} (≥ 3% debajo de su máximo de 20 días) y ≥ 15 sesiones desde la venta por valuación anterior.`],
  V3: ['Euforia', (o) => `BHT ≥ 80, primera debilidad de ${o} (≥ 3% debajo de su máximo de 20 días) y ≥ 15 sesiones desde la venta por valuación anterior.`],
  V4: ['Primera grieta', (o) => `BHT ≥ 70 (o crisis de crédito) y cierre de ${o} debajo de su SMA 50.`],
  V5: ['Tendencia rota', (o) => `Tendencia rota de ${o} después de al menos una venta del ciclo: 3 cierres seguidos debajo de su SMA 200 con BHT ≥ 60, o Death Cross (SMA 50 cruza debajo de la SMA 200) con BHT ≥ 55. En crisis de crédito no exige BHT.`],
};
const NET: Record<string, [string, string]> = {
  Bv: ['Barato con rebote', 'BHT < 50 (recompra 50% del efectivo de la venta; con BHT < 40, el 100%), precio arriba de su SMA 50 ascendente, CAPE ≤ 1.25× su mediana de 20 años y sin crisis de crédito.'],
  Ds: ['Valuación en mínimos', 'Crédito aliviándose (HY ≥ 10% debajo de su máximo de 63 días) y, sin esperar rebote, BHT < 45 recompra 50% del efectivo de la venta, < 40 el 75% y < 35 el 100%; CAPE ≤ 1.25× su mediana de 20 años y sin crisis de crédito.'],
  R1e: ['Regreso a máximos', 'Después de la venta hubo una corrección y el precio regresó a su máximo de 12 meses con la SMA 50 arriba de la SMA 200 y BHT < 70: recompra todo el efectivo pendiente.'],
};

const pc = (v: number) => `${Math.round(v * 100)}%`;

/** Tarjeta de una acción real (compra, venta o red de seguridad) sobre los datos comunes del día. */
export function ladderEventCard(route: TrancheRoute, ev: LadderEvent, b: CardBase): AlertCard {
  const [one, three] = INSTR[route];
  const common = { route: b.route, date: b.date, instruments: b.instruments, matrix: b.matrix, link: b.link, live: b.live,
    bht: { ...b.bht, trendRead: trendNote(b, { kind: ev.kind, id: ev.id }) ?? b.bht.trendRead } };
  if (ev.kind === 'buy') {
    const [title, rule] = BUY[ev.id];
    const size = ev.weight * ev.size;
    const mix = ev.backup ? `100% ${one}` : `${pc(1 - ev.lev3x)} ${one} · ${pc(ev.lev3x)} ${three}`;
    return { ...common, tone: 'buy', badge: `COMPRA ${ev.id}`, title, episode: b.drawdown, rule,
      lead: `La escalera de compra activó ${ev.id} (${title.toLowerCase()}): el modelo destina ${pc(size)} del capital de reentrada${ev.size < 1 ? ' (medio tramo: solo cae el Nasdaq y el S&P 500 no confirma)' : ''}${ev.backup ? ' como respaldo de T4 tras 12 meses sobre la EMA 200' : ''}.`,
      facts: [{ label: 'Tramo', value: pc(size) }, { label: 'Mezcla', value: mix }, { label: `Precio ${one}`, value: money(ev.price) }] };
  }
  if (ev.kind === 'sell') {
    const [title, ruleOf] = SELL[ev.id] ?? [ev.id, () => ''];
    return { ...common, tone: 'sell', badge: `VENTA ${ev.id}`, title, episode: b.sellCycle, rule: ruleOf(one),
      lead: `La escalera de venta activó ${ev.id} (${title.toLowerCase()}): el modelo reduce ${pc(ev.weight)} de la posición${ev.from3x >= 1 ? `, empezando por ${three}` : ''}${ev.credit ? '; el ciclo lo abrió una crisis de crédito' : ''}.`,
      facts: [{ label: 'Vende', value: `${pc(ev.weight)} de la posición` }, { label: 'Primero de', value: ev.from3x >= 1 ? three : one }, { label: `Precio ${one}`, value: money(ev.price) }] };
  }
  const [title, rule] = NET[ev.id] ?? [ev.id, ''];
  return { ...common, tone: 'net', badge: 'RED DE SEGURIDAD', title, episode: b.netState, rule,
    lead: `La red de seguridad recompra hasta ${ev.pct}% del efectivo de la última venta en ${one}.`,
    facts: [{ label: 'Recompra', value: `${ev.pct}% del efectivo` }, { label: 'Instrumento', value: one }, { label: `Precio ${one}`, value: money(ev.price) }] };
}
