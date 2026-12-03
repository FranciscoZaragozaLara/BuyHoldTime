// Resumen diario por correo a los usuarios que aceptaron alertas de mercado (casilla `marketing` del alta).
//   DAILY_DIGEST_CRON=off      apaga el envío programado (como los demás crons: un solo backend con crons).
//   DAILY_DIGEST_AUDIENCE=all  envía a todos los usuarios con alta completa (por defecto: solo con opt-in).
//   PUBLIC_API_URL             base pública del backend para el enlace de baja (por defecto SITE_URL + /backend).
// Martes a sábado 07:00 ET: reporta la sesión anterior, cuando ya corrieron market-sync (22:05) y precios (23:00).
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { BacktestingService } from '../backtesting/backtesting.service';
import { maskResponse } from '../backtesting/band-only';
import { marketDate } from '../backtesting/market-date';
import { lastOpenDay, shiftDays } from '../backtesting/market-calendar';
import { mailerFromEnv, type Mailer } from '../mail/mailer';
import { unsubscribeHeaders, unsubscribeSecret, unsubscribeUrl } from '../mail/unsubscribe';
import type { EmailLocale } from '../mail/email-theme';
import {
  bhtExtremes, monthBefore, monthlyBht, parseCap, perfFromSeries, topByCap, topGainers, valueOnOrBefore, type BhtMoment, type SellMoment,
  type DigestData, type DigestInstrument, type DigestStock, type PricePoint,
} from './digest-data';
import { digestEmail } from './digest-email';
import { bestBuy, bestSell, changeSince, clusters, protectionSince, recentEvents, roundTrip, type BuyCase, type LadderEvent, type Route, type RouteInstruments, type SellCase } from './digest-signals';

const INDICES: { symbol: string; name: string; source: 'bt' | 'hp' }[] = [
  { symbol: '^GSPC', name: 'S&P 500', source: 'bt' },
  { symbol: 'QQQ', name: 'Nasdaq-100', source: 'hp' },
  { symbol: 'TQQQ', name: 'Nasdaq-100 3×', source: 'hp' },
];

export type DigestRecipientRow = { id: string; email: string; name: string; locale: EmailLocale; ucits: boolean };
export type DigestRunResult = { session: string | null; status: 'sent' | 'stale' | 'no_mailer' | 'no_recipients' | 'disabled'; sent: number; failed: number; skipped: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

@Injectable()
export class DigestService {
  private readonly logger = new Logger(DigestService.name);
  constructor(private readonly prisma: PrismaService, private readonly bt: BacktestingService) {}

  private get cronOn() { return (process.env.DAILY_DIGEST_CRON ?? 'on').trim().toLowerCase() !== 'off'; }
  private get audienceAll() { return (process.env.DAILY_DIGEST_AUDIENCE ?? '').trim().toLowerCase() === 'all'; }
  get siteUrl() { return (process.env.SITE_URL || 'https://buyholdtime.com').replace(/\/$/, ''); }
  private get apiBase() { return (process.env.PUBLIC_API_URL || `${this.siteUrl}/backend`).replace(/\/$/, ''); }

  @Cron('0 7 * * 2-6', { timeZone: 'America/New_York' })
  async scheduled() {
    if (!this.cronOn) return;
    const r = await this.run();
    this.logger.log(`Resumen diario ${r.session ?? '—'}: ${r.status}, ${r.sent} enviados, ${r.failed} fallidos, ${r.skipped} omitidos`);
  }

  /** Sesión que debe reportar el correo de hoy (07:00 ET): el último día hábil antes de hoy en Nueva York. */
  expectedSession(now = new Date()): string {
    return lastOpenDay(shiftDays(marketDate(now), -1));
  }

  private q<T>(sql: string, ...params: unknown[]) { return this.prisma.$queryRawUnsafe<T[]>(sql, ...params); }

  /** Junta los datos del resumen. La sesión es la última fecha con precios de las acciones. */
  async buildData(): Promise<DigestData> {
    const [{ d: session }] = await this.q<{ d: string }>(`SELECT max(date)::text AS d FROM historical_prices`);
    const year = Number(session.slice(0, 4));
    const since = [`${year - 1}-12-01`, shiftDays(session, -45)].sort()[0];

    // BHT en vivo (mismas reglas de licencia que el API público) + historial de 13 meses.
    const live: any = maskResponse(await this.bt.getThermoLive());
    const hist = (await this.q<{ date: string; value: number }>(
      `SELECT date::text AS date, value FROM bt_thermo_history WHERE date >= $1::date ORDER BY date`, shiftDays(session, -400),
    )).map((r) => ({ date: r.date, value: Number(r.value) }));
    const spxDate: string = live?.live?.['^GSPC']?.date ?? session;

    // Índices: ^GSPC de bt_market_data; QQQ/TQQQ de historical_prices (ajustado por dividendos).
    const btRows = await this.q<{ date: string; close: number }>(
      `SELECT date::text AS date, close FROM bt_market_data WHERE ticker = '^GSPC' AND date >= $1::date ORDER BY date`, since,
    );
    const hp = await this.q<{ symbol: string; name: string; sector: string; cap: string; date: string; close: number }>(
      `SELECT t.symbol, t.name, t.sector, t.cap, h.date::text AS date, h.adj_close AS close
         FROM historical_prices h JOIN tickers t ON t.id = h.ticker_id
        WHERE h.date >= $1::date ORDER BY t.symbol, h.date`, since,
    );
    const bySymbol = new Map<string, { name: string; sector: string; cap: string; series: PricePoint[] }>();
    for (const r of hp) {
      const e = bySymbol.get(r.symbol) ?? { name: r.name, sector: r.sector, cap: r.cap, series: [] };
      e.series.push({ date: r.date, close: Number(r.close) });
      bySymbol.set(r.symbol, e);
    }

    const indices: DigestInstrument[] = INDICES.flatMap((ix) => {
      const series = ix.source === 'bt' ? btRows.map((r) => ({ date: r.date, close: Number(r.close) })) : bySymbol.get(ix.symbol)?.series ?? [];
      const perf = perfFromSeries(series);
      return perf ? [{ symbol: ix.symbol, name: ix.name, ...perf }] : [];
    });

    const stocks: DigestStock[] = [...bySymbol.entries()]
      .filter(([, e]) => e.sector !== 'Index') // ETFs e índices
      .flatMap(([symbol, e]) => {
        const perf = perfFromSeries(e.series);
        return perf ? [{ symbol, name: e.name, cap: parseCap(e.cap), ...perf }] : [];
      });

    // Señales de la escalera (compras T0–T4, ventas V1–V5) por ruta: S&P 500 → 'voo'; QQQ y TQQQ → 'qqq'.
    const ladders = await Promise.all((['voo', 'qqq'] as Route[]).map(async (route) => {
      const l: any = await this.bt.getTrancheLadder(route);
      return [
        ...(l?.buys ?? []).map((e: any) => ({ date: e.date, id: e.id, kind: 'buy' as const, route })),
        ...(l?.sells ?? []).map((e: any) => ({ date: e.date, id: e.id, kind: 'sell' as const, route })),
      ] as LadderEvent[];
    }));
    const events = ladders.flat();
    // Historia de precios desde un año antes del episodio más antiguo que se va a contar (último de compra y de venta).
    const lastStarts = (['buy', 'sell'] as const).flatMap((k) => (['voo', 'qqq'] as Route[]).map((r) => clusters(events.filter((e) => e.kind === k && e.route === r)).pop()?.[0]?.date)).filter(Boolean) as string[];
    const longSince = shiftDays([...lastStarts, since].sort()[0], -365);
    const longSeries = async (symbol: string) => symbol === '^GSPC'
      ? (await this.q<{ date: string; close: number }>(`SELECT date::text AS date, close FROM bt_market_data WHERE ticker = '^GSPC' AND date >= $1::date AND date <= $2::date ORDER BY date`, longSince, session))
      : (await this.q<{ date: string; close: number }>(`SELECT h.date::text AS date, h.adj_close AS close FROM historical_prices h JOIN tickers t ON t.id = h.ticker_id WHERE t.symbol = $1 AND h.date >= $2::date AND h.date <= $3::date ORDER BY h.date`, symbol, longSince, session));
    const toPts = (rows: { date: string; close: number }[]) => rows.map((r) => ({ date: r.date, close: Number(r.close) }));
    const inst: RouteInstruments = {
      voo: [{ symbol: '^GSPC', series: toPts(await longSeries('^GSPC')) }],
      qqq: [{ symbol: 'QQQ', series: toPts(await longSeries('QQQ')) }, { symbol: 'TQQQ', series: toPts(await longSeries('TQQQ')) }],
    };
    const allBht = (await this.q<{ date: string; value: number }>(`SELECT date::text AS date, value FROM bt_thermo_history WHERE date >= $1::date ORDER BY date`, longSince))
      .map((r) => ({ date: r.date, value: Number(r.value) }));
    const bhtAt = (d: string) => valueOnOrBefore(allBht, d);
    const from30 = shiftDays(session, -30);
    const bht30 = hist.filter((r) => r.date > from30);
    const bhtMonthly = monthlyBht(hist, 12);
    const moment = (p: { date: string; value: number }): BhtMoment => ({ ...p, since: changeSince(inst, p.date) });
    // Venta: protección contra el mínimo del siguiente episodio de caída; sin caída posterior no se muestra (aún no ocurre).
    const sellMoment = (p: { date: string; value: number }): SellMoment | null => {
      const protection = protectionSince(inst, p.date);
      return protection.length ? { ...p, protection } : null;
    };
    const ext30 = bhtExtremes(bht30);
    const extYear = bhtMonthly.length ? bhtExtremes(hist, `${bhtMonthly[0].month}-01`) : null;

    return {
      date: session,
      bht30,
      best30: ext30 ? moment(ext30.low) : null,
      year: extYear ? { buy: moment(extYear.low), sell: sellMoment(extYear.high) } : null,
      signals: (() => {
        const sell = (['voo', 'qqq'] as Route[]).map((r) => bestSell(events, r, inst, bhtAt)).filter((x): x is SellCase => !!x);
        // Ciclo completo: la compra más cercana al mínimo y, si ya ocurrió después, la venta más cercana al máximo.
        const buy = (['voo', 'qqq'] as Route[]).map((r) => bestBuy(events, r, inst, bhtAt)).filter((x): x is BuyCase => !!x)
          .map((b) => ({ ...b, exit: roundTrip(b, sell.find((s) => s.route === b.route), inst) }));
        return { recent: recentEvents(events, shiftDays(session, -29), inst, bhtAt), buy, sell };
      })(),
      bht: {
        value: Number(live?.value ?? hist[hist.length - 1]?.value ?? 0),
        prev: valueOnOrBefore(hist, shiftDays(spxDate, -1)),
        monthAgo: valueOnOrBefore(hist, monthBefore(spxDate)),
        trend: live?.trend?.regime ?? null,
        parts: (live?.parts ?? []).map((p: any) => ({ key: p.key, score: Number(p.score), weight: Number(p.weight), value: p.value == null ? null : Number(p.value), band: p.band ?? null })),
        hyBonus: Number(live?.hy?.bonus ?? 0), liqBonus: Number(live?.liq?.bonus ?? 0), oilBonus: Number(live?.oil?.bonus ?? 0),
      },
      bhtMonthly,
      indices,
      topCap: topByCap(stocks, 5),
      gainers: topGainers(stocks, session, 5),
    };
  }

  /** Destinatarios pendientes para la sesión: alta completa, opt-in (salvo audiencia «all») y sin envío de esa sesión. */
  async recipients(session: string): Promise<DigestRecipientRow[]> {
    const rows = await this.q<{ id: string; email: string; display_name: string | null; first_name: string | null; tax_residency: string | null; locale: string | null }>(
      `SELECT u.id, u.email, u.display_name, u.first_name, u.tax_residency,
              (SELECT t.locale FROM terms_acceptances t WHERE t.user_id = u.id ORDER BY t.accepted_at DESC LIMIT 1) AS locale
         FROM users u
        WHERE u.onboarded_at IS NOT NULL
          ${this.audienceAll ? '' : 'AND u.marketing_opt_in = true'}
          AND (u.last_digest_date IS NULL OR u.last_digest_date < $1::date)
        ORDER BY u.created_at`, session,
    );
    return rows.map((r) => ({
      id: r.id, email: r.email,
      name: (r.display_name || r.first_name || r.email.split('@')[0]).split(' ')[0],
      locale: r.locale === 'en' ? 'en' : 'es',
      ucits: r.tax_residency === 'OTHER',
    }));
  }

  /** Correo para un destinatario (también lo usa la vista previa). */
  render(data: DigestData, who: Pick<DigestRecipientRow, 'id' | 'name' | 'locale' | 'ucits'>) {
    const secret = unsubscribeSecret();
    const unsub = secret ? unsubscribeUrl(this.apiBase, who.id, secret, who.locale) : undefined;
    return { ...digestEmail(data, who, who.locale, { siteUrl: this.siteUrl, unsubscribeUrl: unsub }), unsub };
  }

  /** Envía el resumen de la sesión a los pendientes. `force` ignora la verificación de datos al día. */
  async run(opts: { force?: boolean; mailer?: Mailer | null; delayMs?: number } = {}): Promise<DigestRunResult> {
    const mailer = opts.mailer === undefined ? mailerFromEnv() : opts.mailer;
    if (!mailer) return { session: null, status: 'no_mailer', sent: 0, failed: 0, skipped: 0 };
    const data = await this.buildData();
    const expected = this.expectedSession();
    if (!opts.force && data.date < expected) {
      this.logger.warn(`Resumen diario omitido: precios al ${data.date}, se esperaba ${expected} (¿corrió el sync de las 23:00 ET?)`);
      return { session: data.date, status: 'stale', sent: 0, failed: 0, skipped: 0 };
    }
    const list = await this.recipients(data.date);
    if (!list.length) return { session: data.date, status: 'no_recipients', sent: 0, failed: 0, skipped: 0 };
    let sent = 0, failed = 0;
    for (const who of list) {
      const msg = this.render(data, who);
      try {
        await mailer.send({ to: who.email, subject: msg.subject, text: msg.text, html: msg.html, headers: msg.unsub ? unsubscribeHeaders(msg.unsub) : undefined });
        await this.prisma.user.update({ where: { id: who.id }, data: { lastDigestDate: new Date(`${data.date}T00:00:00Z`) } });
        sent++;
      } catch (e: any) {
        failed++;
        this.logger.error(`Resumen diario a ${who.id}: ${e.message}`);
      }
      await sleep(opts.delayMs ?? 600); // límites de envío de los proveedores (p. ej. Resend 2/s)
    }
    return { session: data.date, status: 'sent', sent, failed, skipped: 0 };
  }

  /** Baja: deja de recibir el resumen (y demás correos de marketing). */
  async unsubscribe(userId: string): Promise<boolean> {
    const r = await this.prisma.user.updateMany({ where: { id: userId }, data: { marketingOptIn: false } });
    return r.count > 0;
  }
}
