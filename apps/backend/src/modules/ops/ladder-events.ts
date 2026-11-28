// Acciones reales de las escaleras del día (compras T0–T4, ventas V1–V5 y red de seguridad R) para avisarlas por
// Telegram/correo (funciones puras; signal-alerts.service.ts las revisa a diario). Lectura del modelo, no recomendación.
import type { NetEvent } from '../backtesting/reentry';
import type { TrancheId, TrancheRoute, TranchesResult } from '../backtesting/tranches';
import { ROUTE_NAME } from './signal-alerts';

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
  T0: ['Capitulación', 'pánico extremo en un desplome rápido (caída, velocidad, VIX/VIX3M > 1.20 y crédito < 6%)'],
  T1: ['Pánico terminando', 'permiso de caída + sin veto de crédito + voto de volatilidad'],
  T2: ['Desaceleración', '≥ 5 sesiones tras T1 + caída alcanzada + sin veto + votos de volatilidad y desaceleración'],
  T3: ['Validación', '≥ 10 sesiones tras T2 + retest del mínimo o 3 cierres sobre la EMA50'],
  T4: ['Valuación profunda', 'caída profunda + CAPE bajo su mediana de 20 años + crédito ≥ 15% bajo su máximo + 1 voto'],
};
const SELL: Record<string, [string, string]> = {
  V1: ['Codicia', 'BHT ≥ 70 en la primera debilidad (≥ 3% bajo el máximo de 20 días)'],
  V2: ['Codicia extrema', 'BHT ≥ 75 en la primera debilidad'],
  V3: ['Euforia', 'BHT ≥ 80 en la primera debilidad'],
  V4: ['Primera grieta', 'BHT ≥ 70 y cierre bajo la SMA 50'],
  V5: ['Tendencia rota', '3 cierres bajo la SMA 200 con BHT ≥ 60, o Death Cross con BHT ≥ 55'],
};
const NET: Record<string, [string, string]> = {
  Bv: ['Barato con rebote', 'BHT bajo con rebote del precio y crédito tranquilo'],
  Ds: ['Valuación en mínimos', 'BHT muy bajo con alivio del crédito'],
  R1e: ['Regreso a máximos', 'el precio volvió a su máximo de 12 meses después de la venta'],
};

export type EventContext = { bht: number | null; dd: number | null };
const f = (v: number | null | undefined, d = 2) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(d));
const pc = (v: number) => `${Math.round(v * 100)}%`;
const DISCLAIMER = 'Lectura del modelo, no recomendación.';

export function ladderEventMessage(route: TrancheRoute, ev: LadderEvent, ctx: EventContext, label: string): { subject: string; text: string } {
  const name = ROUTE_NAME[route];
  const [one, three] = INSTR[route];
  const head = (what: string) => `${label} · ${name}: ${what} (${ev.date})`;
  const market = `Precio ${one} ${f(ev.price)} · caída ${f(ctx.dd, 1)}% desde su máximo · BHT ${f(ctx.bht, 1)}`;
  if (ev.kind === 'buy') {
    const [title, rule] = BUY[ev.id];
    const mix = ev.backup ? `100% ${one} (respaldo de T4)` : `${pc(1 - ev.lev3x)} ${one} / ${pc(ev.lev3x)} ${three}`;
    return {
      subject: `${label}: COMPRA ${ev.id} · ${title} en ${name}`,
      text: [head(`COMPRA ${ev.id} · ${title}`), '', `Tramo: ${pc(ev.weight * ev.size)} del capital de reentrada${ev.size < 1 ? ' (medio tamaño: solo cae el Nasdaq)' : ''} · mezcla ${mix}`, market, `Regla: ${rule}.`, '', DISCLAIMER].join('\n'),
    };
  }
  if (ev.kind === 'sell') {
    const [title, rule] = SELL[ev.id] ?? [ev.id, ''];
    return {
      subject: `${label}: VENTA ${ev.id} · ${title} en ${name}`,
      text: [head(`VENTA ${ev.id} · ${title}`), '', `Vende ${pc(ev.weight)} de la posición${ev.from3x >= 1 ? ` (primero del ${three})` : ''}${ev.credit ? ' · ciclo abierto por crisis de crédito' : ''}`, market, `Regla: ${rule}.`, '', DISCLAIMER].join('\n'),
    };
  }
  const [title, rule] = NET[ev.id] ?? [ev.id, ''];
  return {
    subject: `${label}: RED DE SEGURIDAD · ${title} en ${name}`,
    text: [head(`RED DE SEGURIDAD · ${title}`), '', `Recompra hasta ${ev.pct}% del efectivo de la última venta (en ${one})`, market, `Regla: ${rule}.`, '', DISCLAIMER].join('\n'),
  };
}
