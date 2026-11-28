import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BacktestingService } from '../backtesting/backtesting.service';
import type { TrancheRoute, TranchesResult } from '../backtesting/tranches';
import { alertChannels } from './notifier';
import { isNewNearStreak, t0NearMessage, t1NearMessage } from './signal-alerts';

type Kind = 't0' | 't1';
const ROUTES: TrancheRoute[] = ['qqq', 'voo'];
const nyToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

/**
 * Avisos informativos de la escalera de compra por Telegram y/o correo (mismos canales que las alertas de operación);
 * no compran ni cambian la escalera:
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

  /** Con los cierres guardados: «capitulación cercana» y «cerca de T1» a `date` (hoy en Nueva York por defecto). */
  async check(date = nyToday()) {
    const sent: string[] = [];
    for (const route of ROUTES) {
      try {
        const r = (await this.bt.getBhtTranches(date, route, 'half')) as { half?: TranchesResult | null };
        if (!r?.half) continue;
        sent.push(...(await this.notify('t0', route, r.half, false)), ...(await this.notify('t1', route, r.half, false)));
      } catch (e: any) { this.logger.error(`aviso de escalera ${route} falló: ${e?.message ?? e}`); }
    }
    return { sent };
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
    const sent: string[] = [];
    for (const ch of alertChannels()) {
      try { await ch.send(msg.subject, msg.text); sent.push(`${kind}:${route}:${ch.name}`); } catch (e: any) { this.logger.warn(`${ch.name}: ${e?.message ?? e}`); }
    }
    this.logger.log(`${kind === 't0' ? 'capitulación cercana' : 'cerca de T1'} en ${route} (${near.date}${live ? ', en vivo' : ''}) → ${sent.join(', ') || 'sin canales'}`);
    return sent;
  }
}
