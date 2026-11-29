// Acciones reales de las escaleras del día (compras T0–T4, ventas V1–V5 y red de seguridad R) para avisarlas por
// Telegram/correo (funciones puras; signal-alerts.service.ts las revisa a diario). Lectura del modelo, no recomendación.
import type { NetEvent } from '../backtesting/reentry';
import type { TrancheId, TrancheRoute, TranchesResult } from '../backtesting/tranches';
import { money, type AlertCard } from './alert-card';
import type { CardBase } from './card-context';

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
const BUY: Record<TrancheId, [string, string]> = {
  T0: ['Capitulación', 'Pánico extremo en un desplome rápido: caída profunda, caída fuerte en 10 días, VIX/VIX3M > 1.20 y crédito todavía sano (HY < 6%).'],
  T1: ['Pánico terminando', 'Caída suficiente (permiso), sin veto de crédito y voto de volatilidad: la estructura VIX/VIX3M regresó bajo 1 o el VIX cayó ≥ 25% desde su máximo.'],
  T2: ['Desaceleración', '≥ 5 sesiones después de T1, caída alcanzada en el episodio, sin veto de crédito y dos votos: volatilidad y desaceleración de la caída (EMA 50 o Bollinger).'],
  T3: ['Validación', '≥ 10 sesiones después de T2 y confirmación: retest del mínimo o 3 cierres sobre la EMA 50 con la EMA subiendo.'],
  T4: ['Valuación profunda', 'Caída profunda, CAPE debajo de su mediana de 20 años, crédito ≥ 15% bajo su máximo de 12 meses y al menos un voto.'],
};
const SELL: Record<string, [string, string]> = {
  V1: ['Codicia', 'BHT ≥ 70 y primera debilidad del precio (≥ 3% bajo su máximo de 20 días).'],
  V2: ['Codicia extrema', 'BHT ≥ 75 y primera debilidad del precio, 15 sesiones después de la venta anterior.'],
  V3: ['Euforia', 'BHT ≥ 80 y primera debilidad del precio, 15 sesiones después de la venta anterior.'],
  V4: ['Primera grieta', 'BHT ≥ 70 y cierre debajo de la SMA 50.'],
  V5: ['Tendencia rota', '3 cierres debajo de la SMA 200 con BHT ≥ 60, o Death Cross con BHT ≥ 55.'],
};
const NET: Record<string, [string, string]> = {
  Bv: ['Barato con rebote', 'BHT bajo, el precio ya rebota sobre su SMA 50 y el crédito está tranquilo: recompra parte del efectivo que T0–T4 no recompraron.'],
  Ds: ['Valuación en mínimos', 'BHT muy bajo y el crédito empieza a aliviarse: recompra parte del efectivo de la venta.'],
  R1e: ['Regreso a máximos', 'El precio regresó a su máximo de 12 meses después de la venta: recompra el efectivo pendiente para no quedarse fuera.'],
};

const pc = (v: number) => `${Math.round(v * 100)}%`;

/** Tarjeta de una acción real (compra, venta o red de seguridad) sobre los datos comunes del día. */
export function ladderEventCard(route: TrancheRoute, ev: LadderEvent, b: CardBase): AlertCard {
  const [one, three] = INSTR[route];
  const common = { route: b.route, date: b.date, instruments: b.instruments, bht: b.bht, matrix: b.matrix, link: b.link, live: b.live };
  if (ev.kind === 'buy') {
    const [title, rule] = BUY[ev.id];
    const size = ev.weight * ev.size;
    const mix = ev.backup ? `100% ${one}` : `${pc(1 - ev.lev3x)} ${one} · ${pc(ev.lev3x)} ${three}`;
    return { ...common, tone: 'buy', badge: `COMPRA ${ev.id}`, title, episode: b.drawdown, rule,
      lead: `La escalera de compra activó ${ev.id} (${title.toLowerCase()}): el modelo destina ${pc(size)} del capital de reentrada${ev.size < 1 ? ' (medio tramo: solo cae el Nasdaq y el S&P 500 no confirma)' : ''}${ev.backup ? ' como respaldo de T4 tras 12 meses sobre la EMA 200' : ''}.`,
      facts: [{ label: 'Tramo', value: pc(size) }, { label: 'Mezcla', value: mix }, { label: `Precio ${one}`, value: money(ev.price) }] };
  }
  if (ev.kind === 'sell') {
    const [title, rule] = SELL[ev.id] ?? [ev.id, ''];
    return { ...common, tone: 'sell', badge: `VENTA ${ev.id}`, title, episode: b.sellCycle, rule,
      lead: `La escalera de venta activó ${ev.id} (${title.toLowerCase()}): el modelo reduce ${pc(ev.weight)} de la posición${ev.from3x >= 1 ? `, empezando por ${three}` : ''}${ev.credit ? '; el ciclo lo abrió una crisis de crédito' : ''}.`,
      facts: [{ label: 'Vende', value: `${pc(ev.weight)} de la posición` }, { label: 'Primero de', value: ev.from3x >= 1 ? three : one }, { label: `Precio ${one}`, value: money(ev.price) }] };
  }
  const [title, rule] = NET[ev.id] ?? [ev.id, ''];
  return { ...common, tone: 'net', badge: 'RED DE SEGURIDAD', title, episode: b.netState, rule,
    lead: `La red de seguridad recompra hasta ${ev.pct}% del efectivo de la última venta en ${one}.`,
    facts: [{ label: 'Recompra', value: `${ev.pct}% del efectivo` }, { label: 'Instrumento', value: one }, { label: `Precio ${one}`, value: money(ev.price) }] };
}
