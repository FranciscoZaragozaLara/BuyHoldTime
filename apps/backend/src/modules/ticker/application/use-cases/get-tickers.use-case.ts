import { Inject, Injectable, Logger } from '@nestjs/common';
import { ITickerRepositorySymbol } from '../ports/ticker-repository.interface';
import type { ITickerRepository } from '../ports/ticker-repository.interface';
import { Ticker } from '../../domain/ticker.entity';
import { perfRefs, priceLevels, walk, type PriceLevels, type WalkState } from '../../domain/price-levels';
import { fundamentals, type Fundamentals, type QuarterFundamentals } from '../../domain/fundamentals-ttm';
import { FastSyncTickersUseCase, LIVE_QUOTE_MAX_AGE_MS } from './fast-sync-tickers.use-case';

export type TickerWithLevels = Ticker & { levels: PriceLevels | null; fundamentals: Fundamentals | null };
type Base = { walk: WalkState; refs: ReturnType<typeof perfRefs>; lastDate: string };

/** Fecha de mercado (Nueva York) de un instante: la cotización de las 20:34 ET del 25-nov es del 25, no del 26. */
const nyDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);

@Injectable()
export class GetTickersUseCase {
  private readonly logger = new Logger(GetTickersUseCase.name);
  // Recorrido de los cierres por símbolo; se recalcula cuando llega un cierre nuevo o cambia el día (rendimientos).
  private cache: { key: string; bases: Map<string, Base> } | null = null;
  // Trimestres de EDGAR por símbolo; misma clave: el chequeo diario de reportes nuevos corre antes del cierre siguiente.
  private quartersCache: { key: string; bySymbol: Map<string, QuarterFundamentals[]> } | null = null;

  constructor(
    @Inject(ITickerRepositorySymbol)
    private readonly tickerRepository: ITickerRepository,
    private readonly fastSync?: FastSyncTickersUseCase,
  ) {}

  // Listado público (home, precios, sitemap): resumen sin series históricas, con los niveles de precio (máximo
  // histórico, último piso, rendimientos) calculados con los cierres y el precio en vivo. Si la cotización más reciente
  // tiene más de 15 minutos, responde con lo guardado y refresca todas en segundo plano (antes solo se refrescaban al
  // abrir un detalle, así que la lista podía mostrar el cambio del día de horas atrás aunque se recargara).
  //
  // Se decide con la cotización MÁS ANTIGUA: antes se usaba la más reciente, así que abrir un detalle (que refresca ese
  // ticker) hacía que la lista no refrescara los demás y el listado de precios seguía con datos viejos.
  // `fresh` (GET /tickers?fresh=1, lo usa el listado en el navegador): si hay cotizaciones viejas, espera el refresco
  // (hasta `waitMs`) y responde con lo nuevo en lugar de lo guardado.
  async execute(now = Date.now(), opts: { fresh?: boolean; waitMs?: number } = {}): Promise<TickerWithLevels[]> {
    let list = await this.tickerRepository.findAllSummary();
    const oldest = list.reduce((m, t) => Math.min(m, t.updatedAt ? new Date(t.updatedAt).getTime() : 0), Infinity);
    const stale = list.length > 0 && now - oldest > LIVE_QUOTE_MAX_AGE_MS;
    if (this.fastSync && stale) {
      if (opts.fresh && this.fastSync.refreshAll) {
        const wait = new Promise((r) => setTimeout(r, opts.waitMs ?? 6000));
        await Promise.race([this.fastSync.refreshAll(now), wait]);
        list = await this.tickerRepository.findAllSummary();
      } else {
        this.fastSync.refreshAllInBackground(now);
      }
    }
    const today = nyDate(new Date(now));
    const bases = await this.bases(today).catch((e) => {
      this.logger.warn(`Niveles de precio no disponibles: ${String(e?.message ?? e).slice(0, 200)}`);
      return new Map<string, Base>();
    });
    const quarters = await this.quarters(today).catch((e) => {
      this.logger.warn(`Fundamentales TTM no disponibles: ${String(e?.message ?? e).slice(0, 200)}`);
      return new Map<string, QuarterFundamentals[]>();
    });
    return list.map((t) => {
      const b = bases.get(t.symbol);
      const live = t.price > 0 && t.updatedAt ? { price: t.price, date: nyDate(new Date(t.updatedAt)) } : null;
      const qs = quarters.get(t.symbol);
      const f = qs ? fundamentals(qs, today, t.price > 0 ? t.price : null, b?.refs.y1 ?? null) : null;
      return Object.assign(t, { levels: b ? priceLevels(b.walk, b.refs, live, b.lastDate) : null, fundamentals: f });
    });
  }

  private async bases(today: string): Promise<Map<string, Base>> {
    const last = await this.tickerRepository.latestCloseDate();
    const key = `${last}|${today}`;
    if (this.cache?.key === key) return this.cache.bases;
    const closes = await this.tickerRepository.findAllCloses();
    const bases = new Map<string, Base>();
    for (const [sym, rows] of closes) {
      if (rows.length === 0) continue;
      bases.set(sym, { walk: walk(rows), refs: perfRefs(rows, today), lastDate: rows[rows.length - 1].date });
    }
    this.cache = { key, bases };
    return bases;
  }

  private async quarters(today: string): Promise<Map<string, QuarterFundamentals[]>> {
    const key = `${await this.tickerRepository.latestCloseDate()}|${today}`;
    if (this.quartersCache?.key === key) return this.quartersCache.bySymbol;
    const bySymbol = await this.tickerRepository.findAllQuarterlyFundamentals();
    this.quartersCache = { key, bySymbol };
    return bySymbol;
  }
}
