// Interruptor de volatilidad de la estrategia TQQQ (estudio nov-2026, prisma/tqqq-strategy-study.ts). Las escaleras de
// TQQQ deciden con QQQ (con indicadores propios de TQQQ no mejoran); lo que sí cambia es esto: cuando la volatilidad de
// 20 días de QQQ supera 30% anual, la parte invertida en TQQQ pasa a QQQ, y regresa a TQQQ cuando baja de 25%. El
// costo de mantener un 3× crece con la volatilidad al cuadrado (~3σ² al año). Backtest con TQQQ sintético antes de
// 2010: 1999–2026 CAGR 35.1% → 36.7% y caída máx. −78% → −64%; 2010–2026 51.1% → 51.4% y −70% → −50%; ~1 cambio al año.
// La señal se toma al cierre y se ejecuta en ese cierre (con un día de retraso la caída baja igual, pero en 2020–2026
// el rendimiento fue ~8 puntos menor).

type Num = number | null;
export const TQQQ_SWITCH_CFG = { window: 20, off: 0.30, on: 0.25 };

export type SwitchDay = { vol: Num; on: boolean };
export type SwitchEvent = { date: string; on: boolean; vol: number; qqq: number };
export type SwitchState = {
  /** Volatilidad anualizada de 20 días de QQQ (fracción). */
  vol: Num;
  /** true = invertido en TQQQ; false = estacionado en QQQ. */
  on: boolean;
  /** Último cambio (o null si nunca cambió). */
  since: string | null;
  cfg: typeof TQQQ_SWITCH_CFG;
  /** Cambios históricos hasta la fecha (más reciente al final). */
  events: SwitchEvent[];
};

/** Estado del interruptor de cada día con histéresis (sale > off, vuelve < on). Sin dato suficiente sigue el anterior. */
export function volSwitch(px: Num[], cfg = TQQQ_SWITCH_CFG): SwitchDay[] {
  const w = cfg.window, out: SwitchDay[] = [];
  const lr: Num[] = px.map((p, k) => (k > 0 && p != null && px[k - 1] != null && (px[k - 1] as number) > 0 ? Math.log(p / (px[k - 1] as number)) : null));
  let on = true;
  for (let k = 0; k < px.length; k++) {
    let vol: Num = null;
    if (k >= w) {
      const win = lr.slice(k - w + 1, k + 1);
      if (win.every((x) => x != null)) {
        const m = (win as number[]).reduce((a, b) => a + b, 0) / w;
        vol = Math.sqrt((win as number[]).reduce((a, b) => a + (b - m) ** 2, 0) / w) * Math.sqrt(252);
        if (on && vol > cfg.off) on = false;
        else if (!on && vol < cfg.on) on = true;
      }
    }
    out.push({ vol, on });
  }
  return out;
}

/** Estado al índice D y los cambios hasta ahí. */
export function switchStateAt(dates: string[], px: Num[], days: SwitchDay[], D: number): SwitchState {
  const events: SwitchEvent[] = [];
  for (let k = 1; k <= D; k++) if (days[k].on !== days[k - 1].on && days[k].vol != null) events.push({ date: dates[k], on: days[k].on, vol: days[k].vol as number, qqq: px[k] as number });
  return { vol: days[D]?.vol ?? null, on: days[D]?.on ?? true, since: events.length ? events[events.length - 1].date : null, cfg: TQQQ_SWITCH_CFG, events };
}
