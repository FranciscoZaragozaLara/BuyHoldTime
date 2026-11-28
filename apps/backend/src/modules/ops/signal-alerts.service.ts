import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BacktestingService } from '../backtesting/backtesting.service';
import type { TrancheRoute, TranchesResult } from '../backtesting/tranches';
import { alertChannels } from './notifier';
import { isNewNearStreak, t0NearMessage, t1NearMessage } from './signal-alerts';
import { ladderEventMessage, ladderEventsOn, type NetView, type SellView } from './ladder-events';

type Kind = 't0' | 't1';
const ROUTES: TrancheRoute[] = ['qqq', 'voo'];
const nyToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

/**
 * Avisos de las escaleras por Telegram y/o correo (mismos canales que las alertas de operación):
 *   · acciones reales del día: compras T0–T4, ventas V1–V5 y red de seguridad R (23:30 ET, con los cierres), un mensaje
 *     por acción y ruta;
 * y avisos informativos que no compran ni cambian la escalera:
 *   · «capitulación cercana» (TRANCHE_CFG.t0Near): 15:45 ET con cotizaciones en vivo (la ventana dura 1–3 días y se
 *     revierte rápido) y 23:30 ET con los cierres;
 *   · «cerca de T1» (TRANCHE_CFG.t1Near): 23:30 ET con los cierres (después del sync de las 22:05 y los precios de las 23:00).
 * Un mensaje por racha y ruta (el primer día). SIGNAL_ALERTS=off los apaga. El último día avisado vive en memoria: tras
 * reiniciar a mitad de una racha se avisa una vez más.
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
        if (result?.date === date) sent.push(...(await this.notify('t0', route, result, live)));
      } catch (e: any) { this.logger.error(`aviso T0 en vivo ${route} falló: ${e?.message ?? e}`); }
    }
    return { sent };
  }

  /** Con los cierres guardados a `date` (hoy en Nueva York por defecto): acciones reales, «capitulación cercana» y «cerca de T1». */
  async check(date = nyToday()) {
    const sent: string[] = [];
    for (const route of ROUTES) {
      try {
        const r = (await this.bt.getBhtTranches(date, route, 'half')) as { half?: TranchesResult | null; sell?: SellView; net?: NetView };
        if (!r?.half) continue;
        sent.push(...(await this.notifyEvents(route, date, r)));
        sent.push(...(await this.notify('t0', route, r.half, false)), ...(await this.notify('t1', route, r.half, false)));
      } catch (e: any) { this.logger.error(`aviso de escalera ${route} falló: ${e?.message ?? e}`); }
    }
    return { sent };
  }

  /** Compras, ventas y red de seguridad que dispararon el día `date`. */
  private async notifyEvents(route: TrancheRoute, date: string, r: { half?: TranchesResult | null; sell?: SellView; net?: NetView }): Promise<string[]> {
    const sent: string[] = [];
    const t = r.half?.today;
    for (const ev of ladderEventsOn(date, r.half, r.sell, r.net)) {
      const key = `${route}:${ev.id}:${ev.date}`;
      if (this.sentEvents.has(key)) continue;
      const msg = ladderEventMessage(route, ev, { bht: t?.bht ?? null, dd: (route === 'qqq' ? t?.ndxDd : t?.spDd) ?? null }, this.label);
      sent.push(...(await this.deliver(msg, `${ev.id}:${route}`)));
      this.sentEvents.add(key);
      this.logger.log(`${ev.kind} ${ev.id} en ${route} (${ev.date})`);
    }
    return sent;
  }

  private async deliver(msg: { subject: string; text: string }, tag: string): Promise<string[]> {
    const sent: string[] = [];
    for (const ch of alertChannels()) {
      try { await ch.send(msg.subject, msg.text); sent.push(`${tag}:${ch.name}`); } catch (e: any) { this.logger.warn(`${ch.name}: ${e?.message ?? e}`); }
    }
    return sent;
  }

  private async notify(kind: Kind, route: TrancheRoute, r: TranchesResult, live: boolean): Promise<string[]> {
    const t = r.today, near = kind === 't0' ? t.t0Near : t.t1Near;
    if (!near) return [];
    const key = `${kind}:${route}` as const;
    const isNew = isNewNearStreak(this.lastNear[key] ?? null, near.date);
    this.lastNear[key] = near.date;
    if (!isNew) return [];
    const dd = route === 'qqq' ? t.ndxDd : t.spDd;
    const ctx = { route, near, dd, bht: t.bht, ratio: t.ratio, vix: t.vix, vixMax20: t.vixMax20 };
    const speed10 = (r.tranches.find((x) => x.id === 'T0')?.checks.find((c) => c.key === 'speed')?.value as number | null | undefined) ?? null;
    const msg = kind === 't0' ? t0NearMessage({ ...ctx, speed10, live }, this.label) : t1NearMessage(ctx, this.label);
    const sent = await this.deliver(msg, `${kind}:${route}`);
    this.logger.log(`${kind === 't0' ? 'capitulación cercana' : 'cerca de T1'} en ${route} (${near.date}${live ? ', en vivo' : ''}) → ${sent.join(', ') || 'sin canales'}`);
    return sent;
  }
}
