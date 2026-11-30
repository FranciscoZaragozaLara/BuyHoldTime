// Avisos de cambio de contexto (funciones puras; signal-alerts.service.ts los revisa a diario): el régimen tendencial
// del S&P 500 (tendencia alcista, corrección, rebote, tendencia bajista) y la banda del BHT del sitio. No compran ni
// venden: cambian el contexto con que se leen las escaleras. Para no avisar cada vez que el precio o el BHT rozan un
// borde, el nuevo estado debe sostenerse varios cierres seguidos (CONFIRM): el régimen 3 (como los 3 cierres de V5 contra la
// SMA 200; 2026: 9 avisos) y la banda 5, porque el BHT oscila mucho alrededor de 62 (2026: 16 avisos con 3 cierres, 8 con 5).
import { fmtDate, money, type AlertCard } from './alert-card';
import { CHEAP_WARNING, type SwitchEvent } from '../backtesting/tqqq-switch';
import { BHT_BAND_NAMES, BHT_BAND_RANGES, trendName, trendRuleOf, type CardBase } from './card-context';

export const CONFIRM = { regime: 3, band: 5 };
export const CONFIRM_DAYS = CONFIRM.regime;
/** since: primer cierre en el nuevo estado; date: cierre en que se confirmó. */
export type StateChange<T> = { date: string; since: string; from: T; to: T };

/**
 * Cambio confirmado exactamente el día `date` (nada si ese día no está en la serie). Recorre desde el inicio para
 * que el estado de partida no dependa de la fecha consultada; los días sin dato no cuentan ni rompen la racha.
 */
export function confirmedChangeOn<T>(dates: string[], states: Array<T | null>, date: string, n = CONFIRM_DAYS): StateChange<T> | null {
  let cur: T | null = null, cand: T | null = null, cnt = 0, since = '';
  for (let i = 0; i < dates.length && dates[i] <= date; i++) {
    const v = states[i];
    if (v == null) continue;
    if (cur == null) { cur = v; continue; }
    if (v === cur) { cand = null; cnt = 0; continue; }
    if (v === cand) cnt++;
    else { cand = v; cnt = 1; since = dates[i]; }
    if (cnt >= n) {
      const ch = { date: dates[i], since, from: cur, to: v };
      cur = v; cand = null; cnt = 0;
      if (dates[i] === date) return ch;
    }
  }
  return null;
}

const MARKET = 'Mercado · S&P 500 y BHT';
const BAND_LO = [0, 40, 50, 62, 70];

/** Qué significa el nuevo régimen para las escaleras (sin contradecir sus reglas). */
function regimeMeaning(from: string, to: string, one: string): string {
  if (to === 'DOWNTREND') {
    return from === 'REBOUND'
      ? `El rebote falló: volvió a perder la SMA 50 sin haber recuperado la SMA 200. Históricamente es el régimen con mayor riesgo de caídas fuertes; la escalera de compra entra por tramos si se cumplen sus condiciones.`
      : `Ya perdió también la SMA 200. Históricamente es el régimen con mayor riesgo de caídas fuertes; la escalera de compra entra por tramos si se cumplen sus condiciones y, si ${one} pierde su propia SMA 200 después de una venta del ciclo, puede activarse V5.`;
  }
  if (to === 'PULLBACK') {
    return from === 'UPTREND'
      ? 'Perdió la SMA 50 pero sigue arriba de la SMA 200: retroceso dentro de una tendencia alcista, que suele recuperarse. Si además pierde la SMA 200, pasa a tendencia bajista.'
      : 'Recuperó la SMA 200 aunque sigue debajo de la SMA 50: la tendencia de fondo vuelve a ser alcista, sin confirmarse todavía en el corto plazo.';
  }
  if (to === 'REBOUND') {
    return from === 'DOWNTREND'
      ? 'Recuperó la SMA 50 pero sigue debajo de la SMA 200: rebote sin confirmar. El riesgo de caídas sigue alto hasta que recupere la SMA 200.'
      : 'Está arriba de su SMA 50 pero debajo de la SMA 200: rebote sin confirmar. El riesgo de caídas sigue alto hasta que recupere la SMA 200.';
  }
  return 'Arriba de sus dos medias: tendencia sana y, históricamente, el menor riesgo de caídas fuertes en los siguientes 12 meses. La escalera de compra solo actúa en caídas; con BHT ≥ 70, la de venta vigila la primera debilidad.';
}

/** Qué significa la nueva banda del BHT para las escaleras (umbrales de SELL_CFG y NET_CFG). */
function bandMeaning(from: number, to: number): string {
  const up = to > from;
  if (to === 4) return 'Con BHT ≥ 70 la escalera de venta queda activa: V1 vende con la primera debilidad (≥ 3% debajo del máximo de 20 días), V4 si el precio cierra debajo de su SMA 50, y V2 y V3 con BHT 75 y 80. Empieza por los apalancados.';
  if (to === 3) {
    return up
      ? 'Mercado caro, pero la escalera de venta todavía no vende por valuación (empieza en BHT 70): es momento de prepararse y no sumar apalancados.'
      : 'Salió de la zona de venta por valuación: V1–V4 no se activan mientras el BHT siga debajo de 70 (V4 sí en crisis de crédito). V5 (tendencia rota) sigue posible si ya hubo ventas en el ciclo.';
  }
  if (to === 2) {
    return up
      ? 'Salió de la zona de miedo: la valuación ya no favorece compras por sí sola. La escalera de compra depende de la caída y del pánico, y la red de seguridad por valuación (Bv, Ds) deja de recomprar.'
      : 'Valuación neutral, sin señal de venta por valuación. V5 (tendencia rota) sigue posible con BHT ≥ 60 (≥ 55 con Death Cross) si ya hubo ventas en el ciclo.';
  }
  if (to === 1) return 'Zona de miedo: históricamente favorable para comprar por tramos. Si hay efectivo de una venta, la red de seguridad puede recomprar (Bv con rebote arriba de la SMA 50 ascendente; Ds con BHT < 45 y el crédito aliviándose).';
  return 'Miedo extremo: históricamente la mejor zona de compra. Con BHT < 40 la red de seguridad recompra más (Bv el 100% del efectivo de la venta; Ds el 75%, y el 100% debajo de 35); la escalera T0–T4 depende de la caída y del pánico.';
}

const common = (b: CardBase) => ({ route: MARKET, date: b.date, instruments: b.instruments, matrix: b.matrix, link: b.link, live: b.live,
  episode: b.drawdown ?? b.sellCycle ?? b.netState });

export function regimeChangeCard(ch: StateChange<string>, b: CardBase): AlertCard {
  const from = trendName(ch.from), to = trendName(ch.to);
  return {
    ...common(b), tone: 'regime', badge: 'CAMBIO DE RÉGIMEN', title: `${from} → ${to}`,
    // La lectura va en el texto principal; la general del régimen la repetiría.
    bht: { ...b.bht, trendRead: null },
    lead: `El S&P 500 lleva ${CONFIRM.regime} cierres seguidos ${trendRuleOf(ch.to) ?? ''}: pasó de ${from.toLowerCase()} a ${to.toLowerCase()}. ${regimeMeaning(ch.from, ch.to, b.ctx.one)} No es una orden de compra ni de venta: cambia el contexto con que se leen las escaleras.`,
    facts: [{ label: 'Antes', value: from }, { label: 'Ahora', value: to }, { label: 'Primer cierre', value: fmtDate(ch.since) }],
    rule: `Régimen del S&P 500 por su cierre contra la SMA 50 y la SMA 200: tendencia alcista arriba de las dos; corrección abajo de la 50 y arriba de la 200; rebote arriba de la 50 y abajo de la 200; tendencia bajista abajo de las dos. Se avisa cuando el nuevo régimen se sostiene ${CONFIRM.regime} cierres seguidos.`,
  };
}

export function bandChangeCard(ch: StateChange<number>, b: CardBase): AlertCard {
  const from = BHT_BAND_NAMES[ch.from], to = BHT_BAND_NAMES[ch.to];
  const v = b.bht.value;
  return {
    ...common(b), tone: 'band', badge: 'CAMBIO DE BANDA BHT', title: `${from.split(' (')[0]} → ${to.split(' (')[0]}`, bht: b.bht,
    lead: `El BHT lleva ${CONFIRM.band} cierres ${ch.to > ch.from ? `en ${BAND_LO[ch.to]} o más` : `debajo de ${BAND_LO[ch.to + 1]}`}${v != null ? ` (hoy ${v.toFixed(1)})` : ''}: pasó de ${from.toLowerCase()} a ${to.toLowerCase()}. ${bandMeaning(ch.from, ch.to)} No es una orden de compra ni de venta.`,
    facts: [{ label: 'Antes', value: `${from.split(' (')[0]} · ${BHT_BAND_RANGES[ch.from]}` }, { label: 'Ahora', value: `${to.split(' (')[0]} · ${BHT_BAND_RANGES[ch.to]}` }, { label: 'Primer cierre', value: fmtDate(ch.since) }],
    rule: `Bandas del BHT del sitio: menos de 40 miedo extremo, 40–49 miedo, 50–61 neutral, 62–69 codicia y 70 o más codicia extrema. Se avisa cuando el BHT se sostiene ${CONFIRM.band} cierres seguidos en la nueva banda.`,
  };
}

/** Cambio del interruptor de volatilidad de la estrategia TQQQ (backtesting/tqqq-switch.ts): a QQQ, de regreso a TQQQ o
 *  mitad y mitad por BHT ultra barato (con la advertencia de 2009). */
export function switchCard(ev: SwitchEvent, cfg: { off: number; on: number; cheapBht: number }, b: CardBase): AlertCard {
  const v = `${(ev.vol * 100).toFixed(1)}%`, off = `${Math.round(cfg.off * 100)}%`, on = `${Math.round(cfg.on * 100)}%`;
  const where = ev.frac >= 1 ? 'TQQQ' : ev.frac <= 0 ? 'QQQ' : '½ TQQQ · ½ QQQ';
  const same = 'Las escaleras de compra y venta siguen igual.';
  const half = ev.frac > 0 && ev.frac < 1;
  return {
    ...common(b), route: 'Estrategia TQQQ (señales de QQQ)', tone: 'switch', badge: 'TQQQ · INTERRUPTOR DE VOLATILIDAD', bht: b.bht,
    title: ev.frac >= 1 ? 'De regreso a TQQQ' : half ? 'Mitad TQQQ / mitad QQQ (BHT ultra barato)' : 'De TQQQ a QQQ',
    lead: ev.frac >= 1
      ? `La volatilidad de 20 días de QQQ bajó a ${v} anual (menos de ${on}): la estrategia TQQQ regresa toda la parte invertida a TQQQ. ${same}`
      : half
        ? `Con la volatilidad de 20 días de QQQ en ${v} (interruptor apagado) el BHT bajó a ${ev.bht != null ? ev.bht.toFixed(1) : '—'}, debajo de ${cfg.cheapBht}: la estrategia TQQQ deja la parte invertida mitad en TQQQ y mitad en QQQ hasta que la volatilidad baje de ${on}. ${same}`
        : `La volatilidad de 20 días de QQQ subió a ${v} anual (más de ${off}): la estrategia TQQQ pasa la parte invertida de TQQQ a QQQ hasta que baje de ${on}. Con volatilidad alta el 3× pierde más por el arrastre diario. ${same}`,
    facts: [{ label: 'Volatilidad 20 días QQQ', value: v }, { label: 'Parte invertida en', value: where }, half ? { label: 'BHT', value: ev.bht != null ? ev.bht.toFixed(1) : '—' } : { label: 'Precio QQQ', value: money(ev.qqq) }],
    rule: `Estrategia TQQQ: escaleras con las señales de QQQ; la parte invertida está en TQQQ salvo cuando la volatilidad de 20 días de QQQ supera ${off} anual (regresa debajo de ${on}); si en ese periodo el BHT baja de ${cfg.cheapBht}, queda mitad TQQQ / mitad QQQ. Backtest 1999–2026 (TQQQ sintético antes de 2010): caída máxima −78% → −68% con más rendimiento; ~1 cambio al año.`,
    ...(half ? { caution: CHEAP_WARNING } : {}),
  };
}
