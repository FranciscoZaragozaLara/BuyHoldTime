// Estrategia TQQQ de la tabla de tranches: las escaleras deciden con QQQ, pero lo operado es TQQQ, QQQ o mitad y mitad
// según el interruptor de volatilidad de ese día (backend tqqq-switch.ts, tqqqExecAt).
//   frac: parte en TQQQ (1, 0.5 = mitad y mitad por BHT ultra barato, 0 = QQQ). Venta: lo que se tenía; compra: lo que entra.
//   pnl: rendimiento hasta la fecha consultada siguiendo el interruptor; pnlQqq / pnlTqqq: cambio de precio de cada uno.
export type TqqqExec = { frac: number; qqq: number | null; tqqq: number | null; pnl: number | null; pnlQqq: number | null; pnlTqqq: number | null };
export type ExecLeg = { name: 'TQQQ' | 'QQQ'; price: number | null; share: number; change: number | null };

/** Instrumento operado. */
export const execInstrument = (frac: number) => (frac >= 1 ? 'TQQQ' : frac <= 0 ? 'QQQ' : '½ TQQQ · ½ QQQ');

/** Las dos patas, primero lo operado (share > 0) y después la referencia (share 0); con mitad y mitad, TQQQ primero. */
export function execLegs(e: TqqqExec): ExecLeg[] {
  const legs: ExecLeg[] = [
    { name: 'TQQQ', price: e.tqqq, share: Math.min(1, Math.max(0, e.frac)), change: e.pnlTqqq },
    { name: 'QQQ', price: e.qqq, share: Math.min(1, Math.max(0, 1 - e.frac)), change: e.pnlQqq },
  ];
  return legs.sort((a, b) => b.share - a.share);
}

const sg = (v: number | null) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`);

/** Explicación (tooltip) del rendimiento de una operación. */
export function execPnlTitle(e: TqqqExec, kind: 'buy' | 'sell', locale: string): string {
  const es = locale === 'es';
  const head = kind === 'sell'
    ? (es ? `Vendido en ${execInstrument(e.frac)}. Lo que habría hecho lo vendido hasta esta fecha siguiendo el interruptor (negativo = caída evitada).`
          : `Sold from ${execInstrument(e.frac)}. What the sold part would have done to this date following the switch (negative = drawdown avoided).`)
    : (es ? `Comprado en ${execInstrument(e.frac)}. Rendimiento hasta esta fecha siguiendo el interruptor (TQQQ, QQQ o mitad y mitad cada día).`
          : `Bought into ${execInstrument(e.frac)}. Return to this date following the switch (TQQQ, QQQ or half and half each day).`);
  return `${head} ${es ? 'Cambio de precio' : 'Price change'}: TQQQ ${sg(e.pnlTqqq)} · QQQ ${sg(e.pnlQqq)}`;
}
