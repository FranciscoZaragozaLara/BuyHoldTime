import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BacktestingService } from '../backtesting/backtesting.service';
import type { TrancheRoute, TranchesResult } from '../backtesting/tranches';
import { alertChannels } from './notifier';
import { isNewNearStreak, t0NearCard, t1NearCard } from './signal-alerts';
import { ladderEventCard, ladderEventsOn, type NetView, type SellView } from './ladder-events';
import { cardBase, type CardBase, type NetSummary, type SellSummary, type SmaView, type StrategyView } from './card-context';
import { renderEmailHtml, renderTelegram, renderText, subjectOf, type AlertCard } from './alert-card';

type Kind = 't0' | 't1';
const ROUTES: TrancheRoute[] = ['qqq', 'voo'];
const nyToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
type DayResult = { half?: TranchesResult | null; sell?: SellView & SellSummary & { today?: SmaView }; net?: NetView & NetSummary };

/**
 * Avisos de las escaleras por Telegram y/o correo (mismos canales que las alertas de operación), con tarjeta completa
 * (alert-card.ts): instrumentos y su caída desde el máximo, BHT con banda y tendencia, la matriz BHT × tendencia a 12
 * meses y el episodio o ciclo de venta.
 *   · acciones reales del día: compras T0–T4, ventas V1–V5 y red de seguridad R (23:30 ET, con los cierres), un mensaje
 *     por acción y ruta;
 *   · «capitulación cercana» (TRANCHE_CFG.t0Near): 15:45 ET con cotizaciones en vivo y 23:30 ET con los cierres;
 *   · «cerca de T1» (TRANCHE_CFG.t1Near): 23:30 ET.
 * Los avisos cercanos no compran: un mensaje por racha y ruta. SIGNAL_ALERTS=off los apaga. Lo ya avisado vive en
 * memoria: tras reiniciar a mitad de una racha se avisa una vez más.
 */
@Injectable()
export class SignalAlertsService {
  private readonly logger = new Logger(SignalAlertsService.name);
  private lastNear: Partial<Record<`${Kind}:${TrancheRoute}`, string>> = {};
  /** Acciones reales ya avisadas (ruta:acción:fecha). */
  private sentEvents = new Set<string>();

  constructor(private readonly bt: BacktestingService) {}

  private get on() { return (process.env.SIGNAL_ALERTS ?? 'on').trim().toLowerCase() !== 'off'; }
  private get label() { return process.env.ALERT_LABEL?.trim() || 'BuyHoldTime'; }
  private get link() { return process.env.DOMAIN ? `https://${process.env.DOMAIN}/es/indicators` : null; }

  @Cron('45 15 * * 1-5', { timeZone: 'America/New_York' })
  async beforeClose() { if (this.on) await this.checkLive(); }

  @Cron('30 23 * * 1-5', { timeZone: 'America/New_York' })
  async daily() { if (this.on) await this.check(); }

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

  /** Con los cierres guardados a `date` (hoy en Nueva York por defecto): acciones reales y avisos cercanos. */
  async check(date = nyToday()) {
    const sent: string[] = [];
    for (const route of ROUTES) {
      try {
        const r = (await this.bt.getBhtTranches(date, route, 'half')) as DayResult;
        if (!r?.half) continue;
        const events = ladderEventsOn(date, r.half, r.sell, r.net);
        if (!events.length && !r.half.today.t0Near && !r.half.today.t1Near) continue;
        const b = await this.base(route, date, r.half, r, false);
        for (const ev of events) {
          const key = `${route}:${ev.id}:${ev.date}`;
          if (this.sentEvents.has(key)) continue;
          sent.push(...(await this.deliver(ladderEventCard(route, ev, b), `${ev.id}:${route}`)));
          this.sentEvents.add(key);
          this.logger.log(`${ev.kind} ${ev.id} en ${route} (${ev.date})`);
        }
        sent.push(...(await this.notifyNear('t0', route, r.half, b)), ...(await this.notifyNear('t1', route, r.half, b)));
      } catch (e: any) { this.logger.error(`aviso de escalera ${route} falló: ${e?.message ?? e}`); }
    }
    return { sent };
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
    const isNew = isNewNearStreak(this.lastNear[key] ?? null, near.date);
    this.lastNear[key] = near.date;
    if (!isNew) return [];
    const vol = { ratio: t.ratio, vix: t.vix, vixMax20: t.vixMax20 };
    const speed10 = (r.tranches.find((x) => x.id === 'T0')?.checks.find((c) => c.key === 'speed')?.value as number | null | undefined) ?? null;
    const card = kind === 't0' ? t0NearCard(near, b, { ...vol, speed10 }) : t1NearCard(near, b, vol);
    const sent = await this.deliver(card, `${kind}:${route}`);
    this.logger.log(`${kind === 't0' ? 'capitulación cercana' : 'cerca de T1'} en ${route} (${near.date}${b.live ? ', en vivo' : ''}) → ${sent.join(', ') || 'sin canales'}`);
    return sent;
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
