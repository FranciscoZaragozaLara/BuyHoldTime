import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BacktestingService } from '../backtesting/backtesting.service';
import type { TrancheRoute, TranchesResult } from '../backtesting/tranches';
import { alertChannels } from './notifier';
import { isNewNearStreak, t0NearCard, t1NearCard } from './signal-alerts';
import { ladderEventCard, ladderEventsOn, type NetView, type SellView } from './ladder-events';
import { cardBase, type CardBase, type NetSummary, type SellSummary, type SmaView, type StrategyView } from './card-context';
import { renderEmailHtml, renderTelegram, renderText, subjectOf, type AlertCard } from './alert-card';
import { bandChangeCard, CONFIRM, confirmedChangeOn, regimeChangeCard, switchCard } from './market-changes';
import type { SwitchState } from '../backtesting/tqqq-switch';
import { bhtBandIndex } from './card-context';
import { PrismaService } from '../../prisma/prisma.service';
import { logSourceRun } from '../admin/data-source-runs';

type Kind = 't0' | 't1';
const ROUTES: TrancheRoute[] = ['qqq', 'voo'];
const nyToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
/** Día hábil (lunes a viernes) anterior a `d`. */
export const prevWeekday = (d: string) => {
  const t = new Date(`${d}T12:00:00Z`);
  do t.setUTCDate(t.getUTCDate() - 1); while (t.getUTCDay() === 0 || t.getUTCDay() === 6);
  return t.toISOString().slice(0, 10);
};
/** Fuente en data_source_runs: una fila por aviso entregado (process = clave), para no repetirlo tras reiniciar y
 *  para que las alertas de operación avisen si ningún canal entregó (status error). */
const RUN_SOURCE = 'signal_alerts';
type DayResult = { half?: TranchesResult | null; sell?: SellView & SellSummary & { today?: SmaView }; net?: NetView & NetSummary };

/**
 * Avisos de las escaleras por Telegram y/o correo (mismos canales que las alertas de operación), con tarjeta completa
 * (alert-card.ts): instrumentos y su caída desde el máximo, BHT con banda y tendencia, la matriz BHT × tendencia a 12
 * meses y el episodio o ciclo de venta.
 *   · acciones reales del día: compras T0–T4, ventas V1–V5 y red de seguridad R (23:30 ET, con los cierres), un mensaje
 *     por acción y ruta;
 *   · «capitulación cercana» (TRANCHE_CFG.t0Near): 15:45 ET con cotizaciones en vivo y 23:30 ET con los cierres;
 *   · «cerca de T1» (TRANCHE_CFG.t1Near): 23:30 ET;
 *   · cambio de régimen del S&P 500 (sostenido 3 cierres) y de banda del BHT (5 cierres) (market-changes.ts), y del interruptor de
 *     volatilidad de la estrategia TQQQ (tqqq-switch.ts): 23:30 ET, un mensaje por cambio (no por ruta).
 * A las 08:00 ET (martes a sábado) se revisa otra vez el día hábil anterior por si sus datos llegaron después de las
 * 23:30. Los avisos cercanos no compran: un mensaje por racha y ruta. SIGNAL_ALERTS=off los apaga. Lo ya avisado se
 * registra en data_source_runs (fuente signal_alerts), así que no se repite tras reiniciar.
 */
@Injectable()
export class SignalAlertsService {
  private readonly logger = new Logger(SignalAlertsService.name);
  private lastNear: Partial<Record<`${Kind}:${TrancheRoute}`, string | null>> = {};
  /** Acciones reales ya avisadas (ruta:acción:fecha). */
  private sentEvents = new Set<string>();

  constructor(private readonly bt: BacktestingService, private readonly prisma: PrismaService) {}

  private get on() { return (process.env.SIGNAL_ALERTS ?? 'on').trim().toLowerCase() !== 'off'; }
  private get label() { return process.env.ALERT_LABEL?.trim() || 'BuyHoldTime'; }
  private get link() { return process.env.DOMAIN ? `https://${process.env.DOMAIN}/es/indicators` : null; }

  @Cron('45 15 * * 1-5', { timeZone: 'America/New_York' })
  async beforeClose() { if (this.on) await this.checkLive(); }

  @Cron('30 23 * * 1-5', { timeZone: 'America/New_York' })
  async daily() { if (this.on) await this.check(); }

  /** Respaldo: el día hábil anterior, por si sus datos se guardaron después de las 23:30. */
  @Cron('0 8 * * 2-6', { timeZone: 'America/New_York' })
  async catchUp() { if (this.on) await this.check(prevWeekday(nyToday())); }

  /** Antes del cierre: «capitulación cercana» con cotizaciones en vivo. */
  async checkLive(date = nyToday()) {
    const sent: string[] = [];
    for (const route of ROUTES) {
      try {
        const { live, result } = await this.bt.getTranchesLive(route, date);
        if (result?.date !== date || !result.today.t0Near) continue;
        const stored = (await this.bt.getBhtTranches(date, route, 'half')) as DayResult;
        sent.push(...(await this.notifyNear('t0', route, result, await this.base(route, date, result, stored, live))));
      } catch (e: any) { this.logger.error(`aviso T0 en vivo ${route} falló: ${e?.message ?? e}`); }
    }
    return { sent };
  }

  /** Con los cierres guardados a `date` (hoy en Nueva York por defecto): acciones reales, avisos cercanos y cambios
   *  de régimen o de banda. Solo si `date` ya tiene datos guardados. */
  async check(date = nyToday()) {
    const sent: string[] = [];
    for (const route of ROUTES) {
      try {
        const r = (await this.bt.getBhtTranches(date, route, 'half')) as DayResult;
        if (!r?.half || r.half.date !== date) continue;
        const events = ladderEventsOn(date, r.half, r.sell, r.net);
        if (!events.length && !r.half.today.t0Near && !r.half.today.t1Near) continue;
        const b = await this.base(route, date, r.half, r, false);
        for (const ev of events) {
          sent.push(...(await this.once(`${route}:${ev.id}:${ev.date}`, () => ladderEventCard(route, ev, b))));
          this.logger.log(`${ev.kind} ${ev.id} en ${route} (${ev.date})`);
        }
        sent.push(...(await this.notifyNear('t0', route, r.half, b)), ...(await this.notifyNear('t1', route, r.half, b)));
      } catch (e: any) { this.logger.error(`aviso de escalera ${route} falló: ${e?.message ?? e}`); }
    }
    try { sent.push(...(await this.marketChanges(date))); } catch (e: any) { this.logger.error(`aviso de cambio de régimen/banda falló: ${e?.message ?? e}`); }
    return { sent };
  }

  /** Cambio de régimen del S&P 500 y de banda del BHT confirmados ese día, y cambio del interruptor de volatilidad de
   *  la estrategia TQQQ (un mensaje cada uno, con la tarjeta de QQQ). */
  async marketChanges(date: string): Promise<string[]> {
    const s = await this.bt.getBhtTrendSeries();
    const regime = confirmedChangeOn(s.dates, s.trend, date, CONFIRM.regime);
    const band = confirmedChangeOn(s.dates, s.bht.map(bhtBandIndex), date, CONFIRM.band);
    // Interruptor de volatilidad de la estrategia TQQQ: cambio ese día.
    const swState = ((await this.bt.getBhtTranches(date, 'tqqq', 'half')) as { tqqqSwitch?: SwitchState }).tqqqSwitch;
    const sw = swState?.since === date ? swState.events[swState.events.length - 1] : null;
    if (!regime && !band && !sw) return [];
    const r = (await this.bt.getBhtTranches(date, 'qqq', 'half')) as DayResult;
    if (!r?.half) return [];
    const b = await this.base('qqq', date, r.half, r, false);
    const sent: string[] = [];
    if (regime) {
      sent.push(...(await this.once(`regime:${regime.from}>${regime.to}:${date}`, () => regimeChangeCard(regime, b))));
      this.logger.log(`cambio de régimen ${regime.from} → ${regime.to} (${date})`);
    }
    if (band) {
      sent.push(...(await this.once(`band:${band.from}>${band.to}:${date}`, () => bandChangeCard(band, b))));
      this.logger.log(`cambio de banda BHT ${band.from} → ${band.to} (${date})`);
    }
    if (sw) {
      sent.push(...(await this.once(`switch:${sw.frac}:${date}`, () => switchCard(sw, swState!.cfg, b))));
      this.logger.log(`interruptor TQQQ → ${sw.frac >= 1 ? 'TQQQ' : sw.frac <= 0 ? 'QQQ' : '½ TQQQ · ½ QQQ'} (${date})`);
    }
    return sent;
  }

  /** ¿Ya se entregó este aviso? En memoria y, tras reiniciar, en data_source_runs. */
  private async wasSent(key: string): Promise<boolean> {
    if (this.sentEvents.has(key)) return true;
    const row = await this.prisma.dataSourceRun.findFirst({ where: { source: RUN_SOURCE, process: key, status: 'ok' }, select: { id: true } }).catch(() => null);
    if (row) this.sentEvents.add(key);
    return !!row;
  }

  /** Entrega una tarjeta una sola vez por clave. Si ningún canal entregó, se registra el error y se reintenta en la
   *  siguiente revisión (las alertas de operación avisan de corridas con error). */
  private async once(key: string, card: () => AlertCard): Promise<string[]> {
    if (await this.wasSent(key)) return [];
    const startedAt = new Date();
    const sent = await this.deliver(card(), key);
    if (sent.length) {
      this.sentEvents.add(key);
      await logSourceRun(this.prisma, { source: RUN_SOURCE, process: key, startedAt, status: 'ok', rows: sent.length, message: sent.join(', ') });
    } else if (alertChannels().length) {
      await logSourceRun(this.prisma, { source: RUN_SOURCE, process: key, startedAt, status: 'error', message: 'ningún canal entregó el aviso' });
    } else {
      this.sentEvents.add(key); // sin canales configurados (desarrollo): no hay nada que reintentar
    }
    return sent;
  }

  /** Datos comunes de la tarjeta: caída de los tres instrumentos (de las dos rutas), BHT, matriz y secciones. */
  async base(route: TrancheRoute, date: string, half: TranchesResult, stored: DayResult, live: boolean): Promise<CardBase> {
    const other = route === 'qqq' ? null : ((await this.bt.getBhtTranches(date, 'qqq', 'half')) as DayResult).half;
    const qHalf = route === 'qqq' ? half : other;
    // La matriz y el BHT salen del último cierre guardado (en vivo todavía no hay BHT del día).
    const stDate = live ? stored.half?.date ?? date : date;
    const strat = async (inst: 'spx' | 'qqq' | 'tqqq', win?: '5y'): Promise<StrategyView> => {
      const s = (await this.bt.getBhtStrategy(stDate, inst, win)) as any;
      return s && !s.error ? { bht: s.bht ?? null, trend: s.trend ?? null, date: s.date, matrix: s.matrix } : null;
    };
    const [spx, qqq, tqqq, spx5, qqq5, tqqq5] = await Promise.all([strat('spx'), strat('qqq'), strat('tqqq'), strat('spx', '5y'), strat('qqq', '5y'), strat('tqqq', '5y')]);
    return cardBase({
      route, date, half,
      ath: { spx: half.ath.spx, qqq: qHalf?.ath.qqq, tqqq: qHalf?.ath.tqqq },
      strategies: { spx, qqq, tqqq }, strategies5y: { spx: spx5, qqq: qqq5, tqqq: tqqq5 },
      sma: stored.sell?.today, sell: stored.sell, net: stored.net, link: this.link, live,
    });
  }

  private async notifyNear(kind: Kind, route: TrancheRoute, r: TranchesResult, b: CardBase): Promise<string[]> {
    const t = r.today, near = kind === 't0' ? t.t0Near : t.t1Near;
    if (!near) return [];
    const key = `${kind}:${route}` as const;
    // Tras reiniciar: el último día avisado de esta racha sale de data_source_runs (process «near:t1:qqq:fecha»).
    if (!(key in this.lastNear)) this.lastNear[key] = await this.lastNearSent(kind, route);
    const isNew = isNewNearStreak(this.lastNear[key] ?? null, near.date);
    if (!isNew) { if (near.date > (this.lastNear[key] ?? '')) this.lastNear[key] = near.date; return []; }
    const vol = { ratio: t.ratio, vix: t.vix, vixMax20: t.vixMax20 };
    const speed10 = (r.tranches.find((x) => x.id === 'T0')?.checks.find((c) => c.key === 'speed')?.value as number | null | undefined) ?? null;
    const sent = await this.once(`near:${kind}:${route}:${near.date}`, () => (kind === 't0' ? t0NearCard(near, b, { ...vol, speed10 }) : t1NearCard(near, b, vol)));
    if (sent.length || !alertChannels().length) this.lastNear[key] = near.date;
    this.logger.log(`${kind === 't0' ? 'capitulación cercana' : 'cerca de T1'} en ${route} (${near.date}${b.live ? ', en vivo' : ''}) → ${sent.join(', ') || 'sin canales'}`);
    return sent;
  }

  private async lastNearSent(kind: Kind, route: TrancheRoute): Promise<string | null> {
    const row = await this.prisma.dataSourceRun.findFirst({ where: { source: RUN_SOURCE, status: 'ok', process: { startsWith: `near:${kind}:${route}:` } }, orderBy: { finishedAt: 'desc' }, select: { process: true } }).catch(() => null);
    return row?.process.slice(-10) ?? null;
  }

  /** Envía una tarjeta por todos los canales (correo HTML con texto; Telegram con HTML). */
  async deliver(card: AlertCard, tag: string, label = this.label): Promise<string[]> {
    const sent: string[] = [];
    const subject = subjectOf(card, label);
    const text = renderText(card, label);
    const rich = { html: renderEmailHtml(card, label), telegramHtml: renderTelegram(card, label) };
    for (const ch of alertChannels()) {
      try { await ch.send(subject, text, rich); sent.push(`${tag}:${ch.name}`); } catch (e: any) { this.logger.warn(`${ch.name}: ${e?.message ?? e}`); }
    }
    return sent;
  }
}
