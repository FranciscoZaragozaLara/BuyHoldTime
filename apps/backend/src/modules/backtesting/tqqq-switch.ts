// Interruptor de volatilidad de la estrategia TQQQ (estudio nov-2026, prisma/tqqq-strategy-study.ts). Las escaleras de
// TQQQ deciden con QQQ (con indicadores propios de TQQQ no mejoran); lo que sí cambia es esto: cuando la volatilidad de
// 20 días de QQQ supera 30% anual, la parte invertida en TQQQ pasa a QQQ, y regresa a TQQQ cuando baja de 25%. El
// costo de mantener un 3× crece con la volatilidad al cuadrado (~3σ² al año). Backtest con TQQQ sintético antes de
// 2010: 1999–2026 CAGR 35.1% → 36.7% y caída máx. −78% → −64%; 2010–2026 51.1% → 51.4% y −70% → −50%; ~1 cambio al año.
// La señal se toma al cierre y se ejecuta en ese cierre (con un día de retraso la caída baja igual, pero en 2020–2026
// el rendimiento fue ~8 puntos menor).
//
// Excepción con BHT ultra barato (decisión del usuario, 29-nov-2026): con el interruptor apagado y BHT < 15, la parte
// invertida queda mitad TQQQ / mitad QQQ hasta que el interruptor se encienda solo. Solo 2 episodios desde 1999 (ene–abr
// 2009 y abr–oct 2020): CAGR 1999–2026 36.7% → 37.9%, 2010–2026 51.4% → 52.3%, caída máx. 1999–2026 −64% → −68%. Con
// cuidado: entró el 20-ene-2009 (BHT 4.2) y hasta el piso del 9-mar TQQQ cayó otro 25.9% (la mezcla 16.9%). El filtro
// de crédito no lo evita (la crisis formal expiró el 30-dic-2008; el alivio se activó el 27-ene-2009 y el crédito volvió
// a estresarse del 12-mar al 23-abr, después del piso) y lo empeora. En la burbuja punto com el BHT nunca bajó de 15.

type Num = number | null;
export const TQQQ_SWITCH_CFG = { window: 20, off: 0.30, on: 0.25, cheapBht: 15, cheapMix: 0.5 };
/** Advertencia de la excepción (sitio y avisos). */
export const CHEAP_WARNING = 'Con cuidado: con el BHT ultra barato el mercado todavía puede caer. En 2009 esta regla habría entrado el 20-ene (BHT 4.2) y hasta el piso del 9-mar TQQQ cayó otro 25.9% (la mezcla mitad y mitad 16.9%) antes de rebotar; la crisis de crédito ya no la habría frenado (el alivio llegó el 27-ene y el crédito volvió a estresarse de mediados de marzo a abril). En la burbuja punto com el BHT nunca bajó de 15; con 20–25 habría comprado TQQQ en oct-2001 y perdido 87–88% más hasta el piso de oct-2002. Solo hay 2 episodios con BHT < 15 desde 1999.';

/** frac: parte invertida en TQQQ (1 = TQQQ, 0.5 = mitad y mitad por BHT ultra barato, 0 = QQQ). */
export type SwitchDay = { vol: Num; on: boolean; frac: number };
export type SwitchEvent = { date: string; on: boolean; frac: number; vol: number; qqq: number; bht: Num };
export type SwitchState = {
  /** Volatilidad anualizada de 20 días de QQQ (fracción). */
  vol: Num;
  /** true = interruptor encendido (TQQQ). */
  on: boolean;
  /** Parte invertida en TQQQ hoy. */
  frac: number;
  bht: Num;
  /** Último cambio (o null si nunca cambió). */
  since: string | null;
  cfg: typeof TQQQ_SWITCH_CFG;
  /** Cambios históricos hasta la fecha (más reciente al final). */
  events: SwitchEvent[];
};

/**
 * Estado del interruptor de cada día con histéresis (sale > off, vuelve < on; sin dato suficiente sigue el anterior) y la
 * excepción: apagado con BHT < cheapBht → mitad y mitad, y se queda así hasta que el interruptor se enciende.
 */
export function volSwitch(px: Num[], bht: Num[] = [], cfg = TQQQ_SWITCH_CFG): SwitchDay[] {
  const w = cfg.window, out: SwitchDay[] = [];
  const lr: Num[] = px.map((p, k) => (k > 0 && p != null && px[k - 1] != null && (px[k - 1] as number) > 0 ? Math.log(p / (px[k - 1] as number)) : null));
  let on = true, latched = false, lastBht: Num = null;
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
    if (bht[k] != null) lastBht = bht[k];
    if (on) latched = false;
    else if (lastBht != null && lastBht < cfg.cheapBht) latched = true;
    out.push({ vol, on, frac: on ? 1 : latched ? cfg.cheapMix : 0 });
  }
  return out;
}

/** Estado al índice D y los cambios hasta ahí. */
export function switchStateAt(dates: string[], px: Num[], days: SwitchDay[], D: number, bht: Num[] = []): SwitchState {
  const events: SwitchEvent[] = [];
  const bAt = (k: number) => { for (let j = k; j >= 0; j--) if (bht[j] != null) return bht[j] as number; return null; };
  for (let k = 1; k <= D; k++) {
    if (days[k].frac !== days[k - 1].frac && days[k].vol != null) events.push({ date: dates[k], on: days[k].on, frac: days[k].frac, vol: days[k].vol as number, qqq: px[k] as number, bht: bAt(k) });
  }
  return { vol: days[D]?.vol ?? null, on: days[D]?.on ?? true, frac: days[D]?.frac ?? 1, bht: bAt(D), since: events.length ? events[events.length - 1].date : null, cfg: TQQQ_SWITCH_CFG, events };
}

/**
 * Ejecución de una operación de la estrategia TQQQ (escaleras con señales de QQQ) en el día k:
 * - frac: parte en TQQQ de lo operado. Venta: lo que se tenía antes del cierre (día k−1); compra: lo que queda tras el
 *   cierre (día k). Si el interruptor cambia ese mismo día, la venta sale de lo que se tenía y el resto cambia.
 * - qqq / tqqq: precios de cierre de ese día (la señal es QQQ; TQQQ sintético antes de 2010).
 * - pnl: % desde k hasta D de la posición siguiendo el interruptor (el día j rinde con la parte de j−1). En una venta es
 *   lo que habría hecho lo vendido (negativo = caída evitada).
 * - pnlQqq / pnlTqqq: cambio de precio de cada instrumento de k a D (referencia).
 */
export type TqqqExec = { frac: number; qqq: Num; tqqq: Num; pnl: Num; pnlQqq: Num; pnlTqqq: Num };
export function tqqqExecAt(qqq: Num[], tqqq: Num[], fracs: number[], k: number, D: number, kind: 'buy' | 'sell'): TqqqExec {
  const frac = (kind === 'sell' ? fracs[k - 1] : fracs[k]) ?? fracs[k] ?? 1;
  const chg = (a: Num, b: Num) => (a != null && b != null && a > 0 ? (b / a - 1) * 100 : null);
  let g: number | null = 1, q = qqq[k], t = tqqq[k];
  for (let j = k + 1; j <= D && g != null; j++) {
    const f = fracs[j - 1] ?? 1, qj = qqq[j] ?? q, tj = tqqq[j] ?? t;
    const rq = q != null && qj != null && q > 0 ? qj / q - 1 : null, rt = t != null && tj != null && t > 0 ? tj / t - 1 : null;
    const r = f >= 1 ? rt : f <= 0 ? rq : rt != null && rq != null ? f * rt + (1 - f) * rq : null;
    g = r == null ? null : g * (1 + r);
    q = qj; t = tj;
  }
  return { frac, qqq: qqq[k] ?? null, tqqq: tqqq[k] ?? null, pnl: g == null ? null : (g - 1) * 100, pnlQqq: chg(qqq[k], qqq[D]), pnlTqqq: chg(tqqq[k], tqqq[D]) };
}
