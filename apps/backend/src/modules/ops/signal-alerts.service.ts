import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BacktestingService } from '../backtesting/backtesting.service';
import type { TrancheRoute, TranchesResult } from '../backtesting/tranches';
import { alertChannels } from './notifier';
import { isNewNearStreak, t1NearMessage } from './signal-alerts';

/**
 * Aviso informativo «cerca de T1» por Telegram y/o correo (mismos canales que las alertas de operación): a las 23:30 ET
 * entre semana, después del sync del mercado (22:05) y de los precios (23:00), revisa la escalera de compra de las dos
 * rutas y avisa el primer día de cada racha (TRANCHE_CFG.t1Near). No compra ni cambia la escalera.
 *   SIGNAL_ALERTS=off apaga la revisión (por defecto activa; sin canales configurados no envía nada).
 * El último día con aviso por ruta vive en memoria: tras reiniciar a mitad de una racha se avisa una vez más.
 */
@Injectable()
export class SignalAlertsService {
  private readonly logger = new Logger(SignalAlertsService.name);
  private lastNear: Partial<Record<TrancheRoute, string>> = {};

  constructor(private readonly bt: BacktestingService) {}

  private get on() { return (process.env.SIGNAL_ALERTS ?? 'on').trim().toLowerCase() !== 'off'; }
  private get label() { return process.env.ALERT_LABEL?.trim() || 'BuyHoldTime'; }

  @Cron('30 23 * * 1-5', { timeZone: 'America/New_York' })
  async daily() { if (this.on) await this.check(); }

  /** Revisa las dos rutas a `date` (hoy en Nueva York por defecto) y envía lo que corresponda. */
  async check(date = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })) {
    const sent: string[] = [];
    for (const route of ['qqq', 'voo'] as TrancheRoute[]) {
      try {
        const r = (await this.bt.getBhtTranches(date, route, 'half')) as { half?: TranchesResult | null };
        const t = r?.half?.today, near = t?.t1Near;
        if (!t || !near) continue;
        const isNew = isNewNearStreak(this.lastNear[route] ?? null, near.date);
        this.lastNear[route] = near.date;
        if (!isNew) continue;
        const msg = t1NearMessage({ route, near, dd: route === 'qqq' ? t.ndxDd : t.spDd, bht: t.bht, ratio: t.ratio, vix: t.vix, vixMax20: t.vixMax20 }, this.label);
        for (const ch of alertChannels()) {
          try { await ch.send(msg.subject, msg.text); sent.push(`${route}:${ch.name}`); } catch (e: any) { this.logger.warn(`${ch.name}: ${e?.message ?? e}`); }
        }
        this.logger.log(`cerca de T1 en ${route} (${near.date}) → ${sent.filter((x) => x.startsWith(route)).join(', ') || 'sin canales'}`);
      } catch (e: any) {
        this.logger.error(`aviso T1 ${route} falló: ${e?.message ?? e}`);
      }
    }
    return { sent };
  }
}
