import { Inject, Injectable, Logger } from '@nestjs/common';
import { ITickerRepositorySymbol } from '../ports/ticker-repository.interface';
import type { ITickerRepository } from '../ports/ticker-repository.interface';
import { Ticker } from '../../domain/ticker.entity';
import YahooFinance from 'yahoo-finance2';
import { notifyFrontendRevalidate } from '../../../market-data/frontend-revalidate';

/** Cotizaciones guardadas con más de 15 minutos se refrescan al pedir la lista o un detalle. */
export const LIVE_QUOTE_MAX_AGE_MS = 15 * 60 * 1000;
/** Métricas que se guardan a partir de una cotización de Yahoo (si falta un dato, se conserva el guardado). */
export function metricsFromQuote(quote: any, existing: Pick<Ticker, 'cap' | 'pe' | 'forwardPe' | 'avgVolume' | 'fiftyTwoWeekHigh' | 'fiftyTwoWeekLow'>) {
  const capNum = quote.marketCap || 0;
  const cap = capNum >= 1e12 ? `${(capNum / 1e12).toFixed(1)}T` : capNum >= 1e9 ? `${(capNum / 1e9).toFixed(1)}B` : capNum >= 1e6 ? `${(capNum / 1e6).toFixed(1)}M` : existing.cap;
  return {
    price: quote.regularMarketPrice as number,
    changePercent: (quote.regularMarketChangePercent || 0) as number,
    pe: quote.trailingPE || existing.pe,
    cap,
    forwardPe: quote.forwardPE || existing.forwardPe,
    avgVolume: quote.averageDailyVolume3Month || existing.avgVolume,
    fiftyTwoWeekHigh: quote.fiftyTwoWeekHigh || existing.fiftyTwoWeekHigh,
    fiftyTwoWeekLow: quote.fiftyTwoWeekLow || existing.fiftyTwoWeekLow,
  };
}

/** Símbolos por consulta en lote a Yahoo. */
export const QUOTE_BATCH = 50;

/** Mínimo entre dos refrescos completos de cotizaciones. */
export const REFRESH_MIN_INTERVAL_MS = 5 * 60 * 1000;

@Injectable()
export class FastSyncTickersUseCase {
  private readonly logger = new Logger(FastSyncTickersUseCase.name);
  private readonly yahooFinance: any;
  private refreshing: Promise<unknown> | null = null;
  private lastRefreshAt = 0;

  constructor(
    @Inject(ITickerRepositorySymbol)
    private readonly tickerRepository: ITickerRepository,
  ) {
    this.yahooFinance = new YahooFinance({
      suppressNotices: ['ripHistorical', 'yahooSurvey'],
    });
  }

  /**
   * Fast sync live price quote for a single ticker (takes ~150ms)
   */
  async executeSingle(symbol: string): Promise<Ticker | null> {
    const cleanSymbol = symbol.toUpperCase();
    const yahooSymbol = cleanSymbol.replace('.', '-'); // e.g. BRK.B -> BRK-B

    const existingTicker = await this.tickerRepository.findBySymbol(cleanSymbol);
    if (!existingTicker) {
      this.logger.warn(`Cannot fast sync ${cleanSymbol}: ticker not found in DB`);
      return null;
    }

    try {
      this.logger.log(`Fast syncing live quote for ${cleanSymbol}...`);
      const quote = (await this.yahooFinance.quote(yahooSymbol)) as any;
      if (!quote || quote.regularMarketPrice == null) {
        this.logger.warn(`No live quote price returned from Yahoo Finance for ${cleanSymbol}`);
        return existingTicker;
      }

      await this.tickerRepository.updateValuationMetrics(existingTicker.id, metricsFromQuote(quote, existingTicker));
      const price = quote.regularMarketPrice, changePercent = quote.regularMarketChangePercent || 0;

      this.logger.log(`Fast sync completed for ${cleanSymbol}: $${price} (${changePercent.toFixed(2)}%)`);

      // Return updated ticker
      return await this.tickerRepository.findBySymbol(cleanSymbol);
    } catch (err: any) {
      this.logger.error(`Error fast syncing ${cleanSymbol}: ${err.message}`);
      return existingTicker;
    }
  }

  /**
   * Fast sync live price quotes for multiple or all tickers (~2-3 seconds total)
   */
  async executeAll(symbols?: string[]): Promise<{ updatedCount: number; errors: string[] }> {
    let targetTickers: Ticker[] = [];
    if (symbols && symbols.length > 0) {
      for (const sym of symbols) {
        const t = await this.tickerRepository.findBySymbol(sym.toUpperCase());
        if (t) targetTickers.push(t);
      }
    } else {
      // Todas: en lote (una consulta a Yahoo por cada QUOTE_BATCH símbolos, sin releer cada ticker con sus series JSON).
      // Antes, de 5 en 5 con dos lecturas completas por ticker: ~10 s para 141; así el listado puede esperar el refresco.
      return this.executeAllBatched(await this.tickerRepository.findAllSummary());
    }

    this.logger.log(`Starting fast live sync for ${targetTickers.length} tickers...`);

    let updatedCount = 0;
    const errors: string[] = [];

    // Process in small parallel chunks of 5 for optimal performance
    const chunkSize = 5;
    for (let i = 0; i < targetTickers.length; i += chunkSize) {
      const chunk = targetTickers.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (t) => {
          try {
            const updated = await this.executeSingle(t.symbol);
            if (updated) updatedCount++;
          } catch (err: any) {
            errors.push(`${t.symbol}: ${err.message}`);
          }
        })
      );
    }

    this.logger.log(`Fast live sync completed: ${updatedCount} tickers updated`);
    return { updatedCount, errors };
  }

  /** Refresco en lote; si una consulta en lote falla, ese lote se hace uno por uno. */
  private async executeAllBatched(tickers: Ticker[]): Promise<{ updatedCount: number; errors: string[] }> {
    this.logger.log(`Starting batched live sync for ${tickers.length} tickers...`);
    let updatedCount = 0;
    const errors: string[] = [];
    for (let i = 0; i < tickers.length; i += QUOTE_BATCH) {
      const batch = tickers.slice(i, i + QUOTE_BATCH);
      let quotes: any[] | null = null;
      try {
        const r = await this.yahooFinance.quote(batch.map((t) => t.symbol.toUpperCase().replace('.', '-')));
        quotes = Array.isArray(r) ? r : [r];
      } catch (err: any) {
        this.logger.warn(`Consulta en lote falló (${String(err?.message ?? err).slice(0, 120)}): uno por uno`);
      }
      if (!quotes) {
        for (let j = 0; j < batch.length; j += 5) {
          await Promise.all(batch.slice(j, j + 5).map(async (t) => {
            try { if (await this.executeSingle(t.symbol)) updatedCount++; } catch (e: any) { errors.push(`${t.symbol}: ${e.message}`); }
          }));
        }
        continue;
      }
      const bySym = new Map(quotes.filter(Boolean).map((q) => [String(q.symbol).toUpperCase(), q]));
      await Promise.all(batch.map(async (t) => {
        const q = bySym.get(t.symbol.toUpperCase().replace('.', '-'));
        if (!q || q.regularMarketPrice == null) { errors.push(`${t.symbol}: sin cotización`); return; }
        try { await this.tickerRepository.updateValuationMetrics(t.id, metricsFromQuote(q, t)); updatedCount++; }
        catch (e: any) { errors.push(`${t.symbol}: ${e.message}`); }
      }));
    }
    this.logger.log(`Batched live sync completed: ${updatedCount} tickers updated${errors.length ? `, ${errors.length} errors` : ''}`);
    return { updatedCount, errors };
  }

  /**
   * Refresca todas las cotizaciones en segundo plano (una sola corrida a la vez) y al terminar invalida la caché de
   * datos de mercado del frontend, para que la siguiente visita a la lista de precios ya vea el dato nuevo.
   * Devuelve false si ya había una corrida en curso.
   */
  refreshAllInBackground(now = Date.now()): boolean {
    if (this.refreshing || now - this.lastRefreshAt < REFRESH_MIN_INTERVAL_MS) return false;
    void this.refreshAll(now);
    return true;
  }

  /**
   * Refresca todas las cotizaciones (una corrida a la vez; si ya hay una en curso, devuelve esa). Como máximo una cada
   * REFRESH_MIN_INTERVAL_MS: si un ticker falla siempre en Yahoo, su cotización vieja no dispara una corrida por visita.
   */
  refreshAll(now = Date.now()): Promise<unknown> {
    if (this.refreshing) return this.refreshing;
    if (now - this.lastRefreshAt < REFRESH_MIN_INTERVAL_MS) return Promise.resolve();
    this.lastRefreshAt = now;
    this.refreshing = this.executeAll()
      .then(() => notifyFrontendRevalidate())
      .catch((e) => this.logger.warn(`Refresh de cotizaciones falló: ${String(e?.message ?? e).slice(0, 200)}`))
      .finally(() => { this.refreshing = null; });
    return this.refreshing;
  }
}
