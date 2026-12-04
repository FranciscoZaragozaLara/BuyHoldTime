import { Injectable, Logger } from '@nestjs/common';
import { marketDate } from './market-date';
import { lastOpenDay } from './market-calendar';
import { BACKTEST_DIR } from '../../config/backtest-dir';
import { PYTHON_BIN } from '../../config/python-bin';
import { PrismaService } from '../../prisma/prisma.service';
import NodeCache from 'node-cache';
import { toShillerApiRow } from './shiller-daily';
import { fwdReturn, monthlyPartsFromDaily } from './bht-forward';
import { computeBhtStrategy, type Instrument as StrategyInstrument, type SampleWindow, type StrategySeries } from './bht-strategy';
import { computeBhtDrawdowns } from './bht-drawdowns';
import { NET_RULE, computeReentry, simulateReentry, systemSince, type SystemSince, type SystemSwitch } from './reentry';
import { CHEAP_WARNING, switchStateAt, tqqqExecAt, volSwitch, type SwitchDay } from './tqqq-switch';
import { bhtBandForward, cagrOf, meanOf, monthlyReturns, windowCagr } from './compound-reference';
import { dayQuote } from './day-quotes';
import { computeSellTranches, computeTranches, loadTrancheSeries, prepareTranches, t1NearStreaks, type PreparedTranches, type SectorRule, type SellEvent, type BuyEvent, type T1NearEvent, type TrancheRoute, type TrancheSeries, type TranchesResult } from './tranches';
import { liveTrend } from './trend-regime';
import { PROVISIONAL_OF, rowsWithProvisional, withProvisional } from './provisional-series';

/** Tickers cuyo precio en vivo se toma de otro símbolo de Yahoo (la serie histórica viene de otra fuente). */
export const YAHOO_LIVE_ALIAS: Record<string, string> = { DCOILWTICO: 'CL=F', VIXCLS: '^VIX' };
import { spliceSeries } from '../market-data/valuation-daily';
import { computeThermoLive, LivePoints, THERMO_LIVE_TICKERS, THERMO_TICKERS, getHyBonus, getHySigma24, getLiqBonus, getOilBonus, lagSeries, lagBusinessDays, releaseKeyedMaps, asOfRelease, CREDIT_BASE, creditFromBaa, PUB_LAG_DAYS, PUB_LAG_BDAYS, PriceMap } from './thermo-history';
import { publicSource } from './public-source';
import { HY_BAA_SCALE } from './thermo-history';
import { HY_MODEL } from './licensed-series';
import { buyHoldScript, equityFileCandidates, equityStartsAt, firstEquityMismatch, isBuyHoldCode, metricsFileCandidates } from './buy-hold';

// Día con mercado (lun–vie). Sáb/dom no operan y el BHT no se calcula.
export function isTradingDayIso(isoDate: string): boolean {
  const dow = new Date(isoDate.slice(0, 10) + 'T12:00:00Z').getUTCDay();
  return dow !== 0 && dow !== 6;
}

// Estrategias cuyo script o archivo de resultados no sigue la convención run_<código>.py / result_<código>*.json
// (BackTesting). Sin esta tabla el refresco no encontraba el script o, peor, tomaba el script o el archivo del
// buy & hold del mismo ticker (VOO_SGOV_V9_2010 corría run_voo_bh.py; las Schiller guardaban el valor final de TQQQ).
export const LEGACY_BACKTESTS: Readonly<Record<string, { script: string; prefix: string; args?: string[] }>> = {
  SCHILLER_TQQQ_5A: { script: 'main_schiller.py', prefix: 'schiller_5a', args: ['--lookback', '60'] },
  SCHILLER_TQQQ_10A: { script: 'main_schiller.py', prefix: 'schiller_10a', args: ['--lookback', '120'] },
  SCHILLER_TQQQ_5A_MAX: { script: 'main_schiller_max.py', prefix: 'schiller_5a_max', args: ['--lookback', '60'] },
  SCHILLER_TQQQ_10A_MAX: { script: 'main_schiller_max.py', prefix: 'schiller_10a_max', args: ['--lookback', '120'] },
  SCHILLER_TQQQ_5A_MAX_CASH: { script: 'main_schiller_max_cash.py', prefix: 'schiller_5a_max_cash', args: ['--lookback', '60'] },
  SCHILLER_TQQQ_10A_MAX_CASH: { script: 'main_schiller_max_cash.py', prefix: 'schiller_10a_max_cash', args: ['--lookback', '120'] },
  SCHILLER_TQQQ_5A_MAX_CASH_SLOW: { script: 'main_schiller_5a_slow.py', prefix: 'schiller_5a_max_cash_slow' },
  SCHILLER_TQQQ_5A_RISK_D: { script: 'run_risk_d_v2.py', prefix: 'schiller_5a_risk_d' },
  SCHILLER_TQQQ_5A_RISK_D_V3: { script: 'run_risk_d_v3.py', prefix: 'schiller_5a_risk_d_v3' },
  SCHILLER_TQQQ_5A_RISK_D_V4: { script: 'run_risk_d_v4.py', prefix: 'schiller_5a_risk_d_v4' },
  SCHILLER_TQQQ_5A_RISK_D_V4_V5: { script: 'run_risk_d_v4_v5.py', prefix: 'schiller_5a_risk_d_v4_v5' },
  SCHILLER_TQQQ_5A_RISK_D_V6: { script: 'run_risk_d_v6.py', prefix: 'schiller_5a_risk_d_v6' },
  SCHILLER_TQQQ_3A_RISK_D_V6: { script: 'run_risk_d_3a_v6.py', prefix: 'schiller_3a_risk_d_v6' },
  SCHILLER_TQQQ_3A_RISK_D_V7: { script: 'run_risk_d_3a_v7.py', prefix: 'schiller_3a_risk_d_v7' },
  SCHILLER_TQQQ_3A_RISK_D_V8: { script: 'run_risk_d_3a_v8.py', prefix: 'schiller_3a_risk_d_v8' },
  SCHILLER_TQQQ_3A_RISK_D_V8_ZILPH: { script: 'run_risk_d_3a_v8_zilph.py', prefix: 'schiller_3a_risk_d_v8_zilph' },
  SPY_SGOV_V8_2010: { script: 'run_spy_sgov_2010.py', prefix: 'spy_sgov_2010' },
  SPY_SGOV_V9_2010: { script: 'run_spy_sgov_v9.py', prefix: 'spy_sgov_v9' },
  VOO_SGOV_V9_2010: { script: 'run_voo_sgov_v9.py', prefix: 'voo_sgov_v9' },
};

@Injectable()
export class BacktestingService {
  private readonly liveCache = new NodeCache({ stdTTL: 0, checkperiod: 60 });
  private readonly logger = new Logger(BacktestingService.name);

  constructor(private prisma: PrismaService) {}

  async upsertMarketData(rows: { ticker: string; date: string; open: number; high: number; low: number; close: number; adjClose: number; volume: bigint | number; isValidated?: boolean }[]) {
    for (const r of rows) {
      await this.prisma.btMarketData.upsert({
        where: { ticker_date: { ticker: r.ticker, date: new Date(r.date) } },
        update: { open: r.open, high: r.high, low: r.low, close: r.close, adjClose: r.adjClose, volume: BigInt(r.volume), isValidated: r.isValidated ?? true },
        create: { ticker: r.ticker, date: new Date(r.date), open: r.open, high: r.high, low: r.low, close: r.close, adjClose: r.adjClose, volume: BigInt(r.volume), isValidated: r.isValidated ?? true },
      });
    }
    return { count: rows.length };
  }

  async getOrCreateStrategy(code: string, name: string, description?: string, paramsSchema?: any) {
    return this.prisma.btStrategy.upsert({
      where: { code },
      update: { name, description, paramsSchema },
      create: { code, name, description, paramsSchema },
    });
  }

  async saveBacktestRun(input: { strategyCode: string; startDate: string; endDate: string; initialCash: number; commission: number; paramsUsed: any; metrics: any; equityCurve: { date: string; portfolioValue: number; drawdown?: number }[]; trades?: any[] }) {
    const strategy = await this.prisma.btStrategy.findUnique({ where: { code: input.strategyCode } });
    if (!strategy) throw new Error(`Strategy ${input.strategyCode} not found. Seed first.`);
    return this.prisma.$transaction(async (tx) => {
      const run = await tx.btBacktestRun.create({
        data: { strategyId: strategy.id, startDate: new Date(input.startDate), endDate: new Date(input.endDate), initialCash: input.initialCash, commission: input.commission, paramsUsed: input.paramsUsed },
      });
      await tx.btBacktestMetrics.create({ data: { runId: run.id, finalValue: input.metrics.final_value ?? input.metrics.finalValue, totalReturn: input.metrics.total_return ?? input.metrics.totalReturn, cagr: input.metrics.cagr, sharpe: input.metrics.sharpe, maxDrawdown: input.metrics.max_drawdown ?? input.metrics.maxDrawdown, maxDdLength: input.metrics.max_dd_length ?? input.metrics.maxDdLength, numTrades: input.metrics.num_trades ?? input.metrics.numTrades, winRate: input.metrics.win_rate ?? input.metrics.winRate, sqn: input.metrics.sqn } });
      if (input.equityCurve?.length) {
        await tx.btEquityCurve.createMany({ data: input.equityCurve.map(e => ({ runId: run.id, date: new Date(e.date), portfolioValue: e.portfolioValue, drawdown: e.drawdown })), skipDuplicates: true });
      }
      if (input.trades?.length) {
        await tx.btTrade.createMany({ data: input.trades.map(t => ({ runId: run.id, ticker: t.ticker, side: t.side, size: t.size, price: t.price, value: t.value, commission: t.commission, datetime: new Date(t.datetime) })) });
      }
      return run;
    });
  }

  async getStrategies() { return this.prisma.btStrategy.findMany({ orderBy: { code: 'asc' } }); }
  async getMarketData(ticker: string, from?: string, to?: string) {
    const range = from || to ? { date: { gte: from ? new Date(from) : undefined, lte: to ? new Date(to) : undefined } } : {};
    // HY_MODEL: serie de crédito del modelo (1.913477 × BAA10Y), la que mueve el BHT; sustituye en tablas y gráficas al
    // HY OAS de ICE (con licencia), que coincide con ella hasta ago-2023 (proxy guardado).
    if (ticker === HY_MODEL) {
      const baa = await this.prisma.btMarketData.findMany({ where: { ticker: CREDIT_BASE, ...range }, orderBy: { date: 'asc' }, take: 20000 });
      return baa.map((r: any) => ({ ...r, ticker: HY_MODEL, open: r.open * HY_BAA_SCALE, high: r.high * HY_BAA_SCALE, low: r.low * HY_BAA_SCALE, close: r.close * HY_BAA_SCALE, adjClose: r.adjClose != null ? r.adjClose * HY_BAA_SCALE : r.adjClose, source: 'model', volume: r.volume.toString() }));
    }
    let rows: any[] = await this.prisma.btMarketData.findMany({ where: { ticker, ...range }, orderBy: { date: 'asc' }, take: 20000 });
    // Serie oficial con retraso (p. ej. WTI de FRED): se completa con el proxy provisional para las fechas aún no publicadas.
    const prov = PROVISIONAL_OF[ticker];
    if (prov) rows = rowsWithProvisional(rows, await this.prisma.btMarketData.findMany({ where: { ticker: prov, ...range }, orderBy: { date: 'asc' } }));
    return rows.map(r => ({ ...r, volume: r.volume.toString() }));
  }
  async getStartDates() {
    return this.prisma.btStartDate.findMany({ orderBy: { startDate: 'asc' } });
  }

  async getRuns(strategyCode?: string, startDate?: string) {
    const where: any = {};
    if (strategyCode) where.strategy = { code: strategyCode };
    if (startDate) where.startDate = new Date(startDate);
    const runs = await this.prisma.btBacktestRun.findMany({ where, include: { metrics: true, strategy: true, _count: { select: { trades: true } } }, orderBy: { startDate: 'desc' }, take: 100 });
    return runs.map(r => ({ ...r, tradesCount: (r as any)._count?.trades ?? 0 }));
  }

  private resolveInception(strategy: { code: string; paramsSchema?: any }): string {
    // 1) explícito en paramsSchema
    const explicit = strategy?.paramsSchema?.inception as string | undefined;
    if (explicit && /^\d{4}-\d{2}-\d{2}$/.test(explicit)) return explicit;
    // 2) ticker en paramsSchema
    const ticker = (strategy?.paramsSchema?.ticker as string | undefined)?.toUpperCase();
    if (ticker) {
      const map: Record<string, string> = { TQQQ: '2010-02-11', QQQ: '1999-03-10', SPY: '1993-01-29', VOO: '2010-09-09', SCHD: '2011-10-20', JEPQ: '2022-05-03', SQQQ: '2010-02-11', SGOV: '2020-06-01', BIL: '2007-05-30', JEPI: '2020-05-20' };
      if (map[ticker]) return map[ticker];
    }
    // 3) inferir ticker del code (prefijo antes de _ o primer token)
    const code = strategy.code.toUpperCase();
    const token = code.split('_')[0];
    const map2: Record<string, string> = { TQQQ: '2010-02-11', QQQ: '1999-03-10', SPY: '1993-01-29', VOO: '2010-09-09', SCHD: '2011-10-20', JEPQ: '2022-05-03', SQQQ: '2010-02-11', SGOV: '2020-06-01', BIL: '2007-05-30', JEPI: '2020-05-20' };
    if (map2[token]) return map2[token];
    if (code.includes('TQQQ')) return '2010-02-11';
    if (code.includes('SCHD')) return '2011-10-20';
    if (code.includes('JEPQ')) return '2022-05-03';
    if (code.includes('SQQQ')) return '2010-02-11';
    if (code.includes('SPY')) return '1993-01-29';
    if (code.includes('VOO')) return '2010-09-09';
    if (code.includes('QQQ')) return '1999-03-10';
    return '1993-01-29';
  }

  async getRunsGroupedByStrategy(startDate?: string) {
    const strategies = await this.prisma.btStrategy.findMany({ orderBy: { code: 'asc' } });
    const runs = await this.prisma.btBacktestRun.findMany({ where: startDate ? { startDate: new Date(startDate) } : {}, include: { metrics: true, strategy: true, _count: { select: { trades: true } } } });
    const runMap = new Map<string, any>();
    for (const r of runs) runMap.set(`${r.strategyId}_${r.startDate.toISOString().slice(0,10)}`, { ...r, tradesCount: (r as any)._count?.trades ?? 0 });
    return strategies.map(s => {
      const key = `${s.id}_${startDate}`;
      const run = startDate ? runMap.get(key) : undefined;
      const inception = this.resolveInception(s as any);
      const isAvailable = !startDate || startDate >= inception;
      return { strategy: s, run: run || null, inception, isAvailable, startDate: startDate || null };
    });
  }

  async runAndSeed(strategyCode: string, startDate: string) {
    const strategyPre = await this.prisma.btStrategy.findUnique({ where: { code: strategyCode } });
    const inception = strategyPre ? this.resolveInception(strategyPre as any) : this.resolveInception({ code: strategyCode } as any);
    if (startDate < inception) throw new Error(`Action not yet available: ${strategyCode} inception ${inception}, requested ${startDate}`);
    const strategy = strategyPre!;
    if (!strategy) throw new Error(`Strategy ${strategyCode} not found`);
    const existing = await this.prisma.btBacktestRun.findFirst({ where: { strategyId: strategy.id, startDate: new Date(startDate) }, include: { metrics: true } });
    if (existing) {
      // REGLA: verificar que equity/allocations/trades estén completos, si falta rellenar
      const [eqC, allocC, tradeC] = await Promise.all([
        this.prisma.btEquityCurve.count({ where: { runId: existing.id } }),
        this.prisma.btAllocation.count({ where: { runId: existing.id } }),
        this.prisma.btTrade.count({ where: { runId: existing.id } }),
      ]);
      if (eqC > 0 && allocC > 0) return existing;
      console.warn(`[runAndSeed] run existente incompleto ${strategyCode} ${startDate} eq=${eqC} alloc=${allocC} trades=${tradeC} — rellenando`);
      // si falta, borrar y regenerar como si fuese nuevo (se hará abajo, borrando existente)
      await this.prisma.btEquityCurve.deleteMany({ where: { runId: existing.id } });
      await this.prisma.btAllocation.deleteMany({ where: { runId: existing.id } });
      await this.prisma.btTrade.deleteMany({ where: { runId: existing.id } });
      await this.prisma.btBacktestMetrics.deleteMany({ where: { runId: existing.id } });
      await this.prisma.btBacktestRun.delete({ where: { id: existing.id } });
    }
    // Spawn python backtest - only V8 supported for now, others use same pipeline with startDate override via env
    const { spawn } = await import('child_process');
    const base = BACKTEST_DIR;
    // inferir ticker desde code si no está en paramsSchema
    const inferTicker = (code: string, strat: any): string | undefined => {
      const explicit = (strat?.paramsSchema?.ticker as string | undefined)?.toUpperCase();
      if (explicit) return explicit;
      const c = code.toUpperCase();
      if (c.includes('SCHD')) return 'SCHD';
      if (c.includes('JEPQ')) return 'JEPQ';
      if (c.includes('SQQQ')) return 'SQQQ';
      if (c.includes('TQQQ')) return 'TQQQ';
      if (c.includes('VOO')) return 'VOO';
      if (c.includes('SPY')) return 'SPY';
      if (c.includes('QQQ')) return 'QQQ';
      return undefined;
    };
    // Resolución dinámica de script: convención run_<code>.py -> genérico bh por ticker
    const resolveScript = (code: string, strat: any): string => {
      const fsSync = require('fs');
      const basePath = BACKTEST_DIR;
      if (LEGACY_BACKTESTS[code]) return LEGACY_BACKTESTS[code].script;
      const bhScript = buyHoldScript(code, inferTicker(code, strat));
      if (bhScript) return bhScript;
      const lower = code.toLowerCase();
      const inferredTicker = inferTicker(code, strat)?.toLowerCase();
      const candidates = [
        `run_${lower}.py`,
        `run_${lower.replace('bh_','')}_bh.py`,
        `run_${inferredTicker}_bh.py`,
        `run_${strat?.paramsSchema?.ticker?.toLowerCase()}_bh.py`,
      ].filter(Boolean) as string[];
      for (const c of candidates) {
        if (fsSync.existsSync(`${basePath}/${c}`)) return c;
      }
      // mapeo explícito legacy
      const legacy: Record<string,string> = {
        'SCHILLER_TQQQ_3A_RISK_D_V8': 'run_risk_d_3a_v8.py',
        'SCHILLER_TQQQ_3A_RISK_D_V8_ZILPH': 'run_risk_d_3a_v8_zilph.py',
      };
      if (legacy[code]) return legacy[code];
      // variantes SCHILLER 5A/10A/3A con run_risk_d_*.py por convención
      if (code.includes('SCHILLER') && code.includes('TQQQ')) {
        const variants: Record<string,string> = {
          'SCHILLER_TQQQ_5A': 'run_risk_d_v4.py',
          'SCHILLER_TQQQ_5A_RISK_D': 'run_risk_d_v2.py',
          'SCHILLER_TQQQ_5A_RISK_D_V3': 'run_risk_d_v3.py',
          'SCHILLER_TQQQ_5A_RISK_D_V4': 'run_risk_d_v4.py',
          'SCHILLER_TQQQ_5A_RISK_D_V4_V5': 'run_risk_d_v4_v5.py',
          'SCHILLER_TQQQ_5A_RISK_D_V6': 'run_risk_d_v6.py',
          'SCHILLER_TQQQ_3A_RISK_D_V6': 'run_risk_d_3a_v6.py',
          'SCHILLER_TQQQ_3A_RISK_D_V7': 'run_risk_d_3a_v7.py',
        };
        if (variants[code] && fsSync.existsSync(`${basePath}/${variants[code]}`)) return variants[code];
      }
      // BH genérico: usar run_generic_bh con TICKER env
      if (code.startsWith('BH_') || code.includes('_BH')) return 'run_generic_bh.py';
      // fallback genérico: si ticker existe, usar run_schd_bh como plantilla bh genérico
      const ticker = (inferredTicker || strat?.paramsSchema?.ticker?.toLowerCase()) as string | undefined;
      if (ticker && fsSync.existsSync(`${basePath}/run_${ticker}_bh.py`)) return `run_${ticker}_bh.py`;
      // Sin script conocido ni ticker: fallar en vez de correr un buy&hold bajo otro nombre
      throw new Error(`No hay script de backtest para la estrategia ${code}`);
    };
    const script = resolveScript(strategyCode, strategy);
    await new Promise<void>((resolve, reject) => {
      const ticker = inferTicker(strategyCode, strategy) || (strategy as any)?.paramsSchema?.ticker as string | undefined;
      const env: any = { ...process.env, START_DATE: startDate };
      if (ticker) env.TICKER = ticker.toUpperCase();
      const proc = spawn(PYTHON_BIN, [script, ...(LEGACY_BACKTESTS[strategyCode]?.args ?? [])], { cwd: base, env });
      let stderr = '';
      proc.stderr.on('data', d => stderr += d.toString());
      proc.on('close', code => code === 0 ? resolve() : reject(new Error(`Backtest failed ${code}: ${stderr.slice(0,500)}`)));
    });
    // Re-read result json - dinámico por convención
    const fs = await import('fs');
    // Solo archivos de ESTA estrategia (o de su ticker si es buy&hold): nunca resultados de otra.
    const isBHStrategy = strategyCode.startsWith('BH_') || strategyCode.includes('_BH');
    const resolveResultFile = (code: string, start: string, ticker?: string): string => {
      const candidates = metricsFileCandidates(code, start, ticker, LEGACY_BACKTESTS[code]?.prefix);
      for (const c of candidates) if (fs.existsSync(`${base}/${c}`)) return c;
      throw new Error(`Backtest ${code}: el script terminó pero no generó archivo de resultados (se buscó: ${candidates.join(', ')})`);
    };
    const tickerForResult = inferTicker(strategyCode, strategy) || (strategy as any)?.paramsSchema?.ticker as string | undefined;
    const resultFile = resolveResultFile(strategyCode, startDate, tickerForResult);
    const met: any = JSON.parse(fs.readFileSync(`${base}/${resultFile}`, 'utf8'));
    // Si el run fue con START_DATE real, el archivo ya trae métricas para ese startDate; si no, parcheamos
    const endDateStr = (met as any).endDate || (met as any).end_date || new Date().toISOString().slice(0, 10);
    // Intentar leer equity/allocs/trades específicos por startDate
    const lowerCode = strategyCode.toLowerCase();
    const bhTicker = isBHStrategy && tickerForResult ? tickerForResult.toLowerCase() : null;
    const ownFiles = (kind: string, undated: string) => [
      `${base}/result_${lowerCode}_${startDate}_${kind}.json`,
      ...(bhTicker ? [`${base}/result_${bhTicker}_bh_${startDate}_${kind}.json`] : []),
      `${base}/result_${lowerCode}_${undated}.json`,
      ...(LEGACY_BACKTESTS[strategyCode] ? [`${base}/result_${LEGACY_BACKTESTS[strategyCode].prefix}_${undated}.json`] : []),
      ...(bhTicker ? [`${base}/result_${bhTicker}_bh_${undated}.json`] : []),
    ];

    const run = await this.prisma.btBacktestRun.create({
      data: { strategyId: strategy.id, startDate: new Date(startDate), endDate: new Date(endDateStr), initialCash: 100000, commission: 0.0005, paramsUsed: { ...met, requestedStartDate: startDate } },
    });
    await this.prisma.btBacktestMetrics.create({ data: { runId: run.id, finalValue: met.final_value ?? met.finalValue, totalReturn: met.total_return ?? met.totalReturn, cagr: met.cagr, sharpe: met.sharpe, maxDrawdown: met.max_drawdown ?? met.maxDrawdown, maxDdLength: met.max_dd_length ?? met.maxDdLength, numTrades: met.num_trades ?? met.numTrades, winRate: met.win_rate ?? met.winRate ?? 0, sqn: met.sqn ?? 0 } });

    // Helper regla: sembrar equity + allocations + trades, verificando que no queden vacíos
    const seedFromFiles = async () => {
      // EQUITY
      let eq: any[] | null = null;
      for (const p of ownFiles('equity', 'equity_full')) {
        if (fs.existsSync(p)) { try { eq = JSON.parse(fs.readFileSync(p, 'utf8')); break; } catch {} }
      }
      if (eq) {
        const filteredEq = eq.filter((e: any) => (e.date || e.Date) >= startDate);
        const normEq = filteredEq.map((e: any) => ({ runId: run.id, date: new Date(e.date || e.Date), portfolioValue: e.portfolioValue ?? e.portfolio_value }));
        for (let i = 0; i < normEq.length; i += 500) {
          await this.prisma.btEquityCurve.createMany({ data: normEq.slice(i, i + 500), skipDuplicates: true });
        }
      }
      // ALLOCATIONS
      let allocs: any[] | null = null;
      for (const p of ownFiles('allocations', 'allocations')) {
        if (fs.existsSync(p)) { try { allocs = JSON.parse(fs.readFileSync(p, 'utf8')); break; } catch {} }
      }
      if (allocs) {
        const filteredAlloc = allocs.filter((a: any) => (a.date || '').slice(0,10) >= startDate);
        if (filteredAlloc.length) {
          const allocData = filteredAlloc.map((a: any) => ({
            runId: run.id,
            date: new Date(a.date),
            tqqqPct: a.tqqq_pct ?? a.tqqqPct ?? (a.schd_value && a.portfolio_value ? a.schd_value / a.portfolio_value : 1),
            cashPct: a.cash_pct ?? a.cashPct ?? (a.cash_value && a.portfolio_value ? a.cash_value / a.portfolio_value : 0),
            tqqqValue: a.tqqq_value ?? a.tqqqValue ?? a.schd_value ?? 0,
            cashValue: a.cash_value ?? a.cashValue ?? 0,
            portfolioValue: a.portfolio_value ?? a.portfolioValue,
            targetPct: a.target_pct ?? a.targetPct ?? null,
            indicators: a.indicators ?? {},
          }));
          // normalizar si tqqqPct viene de schd
          for (let i = 0; i < allocData.length; i += 500) {
            await this.prisma.btAllocation.createMany({ data: allocData.slice(i, i + 500), skipDuplicates: true });
          }
        }
      }
      // TRADES
      let trades: any[] | null = null;
      for (const p of ownFiles('trades', 'trades')) {
        if (fs.existsSync(p)) { try { trades = JSON.parse(fs.readFileSync(p, 'utf8')); break; } catch {} }
      }
      if (trades) {
        const filteredTrades = trades.filter((t: any) => (t.datetime || t.date || '').slice(0,10) >= startDate);
        if (filteredTrades.length) {
          const tradeData = filteredTrades.map((t: any) => ({
            runId: run.id,
            ticker: t.ticker || (strategyCode.includes('SCHD') ? 'SCHD' : 'TQQQ'),
            side: t.side,
            size: t.size,
            price: t.price,
            value: t.value,
            commission: t.commission ?? 0,
            datetime: new Date(t.datetime || t.date),
            targetPct: t.target_pct ?? t.targetPct ?? null,
            indicators: t.indicators ?? (t.gatilho || t.gatillo || t.reason ? { gatilho: t.gatilho ?? t.gatillo ?? t.reason, reason: t.reason ?? t.gatilho ?? t.gatillo } : {}),
          }));
          for (let i = 0; i < tradeData.length; i += 200) {
            await this.prisma.btTrade.createMany({ data: tradeData.slice(i, i + 200), skipDuplicates: true });
          }
        }
      }
    };
    await seedFromFiles();

    // REGLA: verificar que equity/allocations/trades no queden vacíos; si falta alguno, intentar rellenar
    const [eqCount, allocCount, tradeCount] = await Promise.all([
      this.prisma.btEquityCurve.count({ where: { runId: run.id } }),
      this.prisma.btAllocation.count({ where: { runId: run.id } }),
      this.prisma.btTrade.count({ where: { runId: run.id } }),
    ]);
    if (eqCount === 0 || allocCount === 0) {
      console.warn(`[runAndSeed] ${strategyCode} ${startDate} incompleto eq=${eqCount} alloc=${allocCount} trades=${tradeCount} — reintentando desde archivos per-date`);
      // ya se intentó, log para debug
    }

    return this.prisma.btBacktestRun.findUnique({ where: { id: run.id }, include: { metrics: true, strategy: true } });
  }
  async getEquity(runId: string) { return this.prisma.btEquityCurve.findMany({ where: { runId }, orderBy: { date: 'asc' } }); }
  async getTrades(runId: string) { return this.prisma.btTrade.findMany({ where: { runId }, orderBy: { datetime: 'asc' } }); }
  async getAllocations(runId: string) { return this.prisma.btAllocation.findMany({ where: { runId }, orderBy: { date: 'asc' } }); }
  async getComparativa(runIds: string[]) {
    const runs = await this.prisma.btBacktestRun.findMany({ where: { id: { in: runIds } }, include: { metrics: true, strategy: true, equityCurve: { orderBy: { date: 'asc' } } } });
    return runs;
  }

  async getLivePrice(ticker: string): Promise<any> {
    const t = ticker.trim();
    if (t === HY_MODEL) {
      const b: any = await this.getLivePrice(CREDIT_BASE);
      return b?.close != null ? { ...b, ticker: HY_MODEL, close: Number(b.close) * HY_BAA_SCALE } : b;
    }
    // VIX: FRED (VIXCLS) publica al día siguiente; en vivo se toma ^VIX de Yahoo (valor parcial del día).
    const isFred = ['DFEDTARU','DGS2','DGS10','DGS30','BAA10Y','BAMLH0A0HYM2','BAMLH0A0HYM2EY','CPIAUCSL','CPILFESL','GDP','GDPC1','MSACSR'].includes(t);
    const isCnn = t === 'FEAR_GREED';
    const cacheKey = `live:${t}`;
    const cached = this.liveCache.get(cacheKey) as any;
    if (cached) return cached;
    const nowIso = new Date().toISOString().slice(0,10);
    let result: any = null;
    try {
      if (isFred) {
        const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(t)}`;
        const res: any = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } as any, signal: AbortSignal.timeout(12000) } as any);
        if (res.ok) {
          const text = await res.text();
          const lines = text.trim().split('\n');
          // header DATE,VALUE ; last non-dot value (handle observation_date,GDP)
          // Guarda anti-basura: FRED a veces devuelve página HTML de error con 200
          // (se coló date:"<link href",close:400). Exigir header CSV y fecha ISO real.
          const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s).getTime());
          const header0 = (lines[0] || '').trim().toLowerCase();
          const looksCsv = header0.startsWith('observation_date') || header0.startsWith('date');
          if (looksCsv) {
            for (let i = lines.length - 1; i >= 1; i--) {
              const line = lines[i].trim();
              if (!line) continue;
              const parts = line.split(',');
              const d = (parts[0] || '').slice(0, 10);
              const v = parseFloat(parts[1]);
              if (isIsoDate(d) && !isNaN(v)) { result = { ticker: t, close: v, date: d, source: 'FRED' }; break; }
            }
          }
        }
      } else if (isCnn) {
        const url = 'https://production.dataviz.cnn.io/index/fearandgreed/graphdata';
        const res: any = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', 'Accept': 'application/json', 'Referer': 'https://www.cnn.com/markets/fear-and-greed' } as any, signal: AbortSignal.timeout(12000) } as any);
        if (res.ok) {
          const cj: any = await res.json();
          const pts: any[] = cj?.fear_and_greed_historical?.data || [];
          for (let i = pts.length - 1; i >= 0; i--) {
            const v = Number(pts[i]?.y);
            if (isFinite(v)) {
              const d = new Date(Number(pts[i]?.x)).toISOString().slice(0, 10);
              result = { ticker: t, close: v, date: d, source: 'CNN' };
              break;
            }
          }
        }
      } else {
        // Yahoo Finance chart API (no key). WTI: FRED (DCOILWTICO, spot de la EIA) llega con días de retraso; en vivo se
        // usa el futuro del mes cercano (CL=F), que cotiza a diario y sigue de cerca al spot.
        const yTicker = encodeURIComponent(YAHOO_LIVE_ALIAS[t] ?? t);
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${yTicker}?interval=1d&range=5d`;
        const res: any = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } as any, signal: AbortSignal.timeout(8000) } as any);
        if (res.ok) {
          const j: any = await res.json();
          const r = j?.chart?.result?.[0];
          const closes: number[] = r?.indicators?.quote?.[0]?.close || [];
          const timestamps: number[] = r?.timestamp || [];
          for (let i = closes.length - 1; i >= 0; i--) {
            const c = closes[i];
            if (c != null && !isNaN(c)) {
              const ts = timestamps[i] ? new Date(timestamps[i]*1000).toISOString().slice(0,10) : nowIso;
              result = { ticker: t, close: Number(c), date: ts, source: YAHOO_LIVE_ALIAS[t] ? `yahoo ${YAHOO_LIVE_ALIAS[t]}` : 'yahoo' };
              break;
            }
          }
        }
      }
    } catch {}
    if (!result) {
      // fallback DB last close
      const row: any = await this.prisma.btMarketData.findFirst({ where: { ticker: t }, orderBy: { date: 'desc' } });
      if (row) result = { ticker: t, close: Number(row.close), date: row.date.toISOString().slice(0,10), source: 'db-fallback' };
      else result = { ticker: t, close: null, date: nowIso, source: 'none' };
    }
    const ttl = isFred ? 3600 : 300;
    this.liveCache.set(cacheKey, result, ttl);
    return result;
  }

  async streamRefreshRuns(res: any, strategyCodes: string[]) {
    const send = (obj: any) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch {} };
    let clientClosed = false;
    try { res.on('close', () => { clientClosed = true; }); } catch {}
    try {
    const { spawn } = await import('child_process');
    const fsSync = await import('fs');
    const pathMod = await import('path');
    const base = BACKTEST_DIR;
    // Métricas completas del archivo de resultados del script (antes solo se actualizaba finalValue y el CAGR, la
    // caída máxima y el Sharpe quedaban los de la corrida original). Solo si el archivo es de ese mismo inicio.
    const refreshedMetrics = (code: string, start: string, ticker: string | undefined, finalValue: number | null) => {
      const files = metricsFileCandidates(code, start, ticker);
      const out: Record<string, number> = {};
      if (finalValue != null && Number.isFinite(finalValue)) out.finalValue = finalValue;
      for (const f of files) {
        const p = pathMod.join(base, f);
        if (!fsSync.existsSync(p)) continue;
        try {
          const m: any = JSON.parse(fsSync.readFileSync(p, 'utf8'));
          const st = String(m.start_date ?? m.startDate ?? start).slice(0, 10);
          if (st !== start) continue;
          const num = (v: any) => (v == null || !Number.isFinite(Number(v)) ? undefined : Number(v));
          const pick: Record<string, number | undefined> = {
            totalReturn: num(m.total_return ?? m.totalReturn), cagr: num(m.cagr), sharpe: num(m.sharpe),
            maxDrawdown: num(m.max_drawdown ?? m.maxDrawdown), maxDdLength: num(m.max_dd_length ?? m.maxDdLength) != null ? Math.round(num(m.max_dd_length ?? m.maxDdLength)!) : undefined,
            numTrades: num(m.num_trades ?? m.numTrades) != null ? Math.round(num(m.num_trades ?? m.numTrades)!) : undefined, winRate: num(m.win_rate ?? m.winRate), sqn: num(m.sqn),
          };
          for (const [k, v] of Object.entries(pick)) if (v !== undefined) out[k] = v;
          if (out.finalValue == null && num(m.final_value ?? m.finalValue) !== undefined) out.finalValue = num(m.final_value ?? m.finalValue)!;
          break;
        } catch { /* archivo ilegible: solo finalValue */ }
      }
      return out;
    };
    const inferTicker = (code: string, strat: any): string | undefined => {
      const explicit = (strat?.paramsSchema?.ticker as string | undefined)?.toUpperCase();
      if (explicit) return explicit;
      const c = code.toUpperCase();
      if (c.includes('SCHD')) return 'SCHD';
      if (c.includes('JEPQ')) return 'JEPQ';
      if (c.includes('SQQQ')) return 'SQQQ';
      if (c.includes('TQQQ')) return 'TQQQ';
      if (c.includes('VOO')) return 'VOO';
      if (c.includes('SPY')) return 'SPY';
      if (c.includes('QQQ')) return 'QQQ';
      return undefined;
    };
    const resolveScript = (code: string, strat: any): string => {
      if (LEGACY_BACKTESTS[code]) return LEGACY_BACKTESTS[code].script;
      const bhScript = buyHoldScript(code, inferTicker(code, strat));
      if (bhScript) return bhScript;
      const lower = code.toLowerCase();
      const baseLower = lower.replace(/_v\d+$/, '');
      const inferredTicker = inferTicker(code, strat)?.toLowerCase();
      const candidates = [`run_${lower}.py`, `run_${baseLower}.py`, `run_${inferredTicker}_bh.py`].filter(Boolean) as string[];
      for (const c of candidates) if (fsSync.existsSync(`${base}/${c}`)) return c;
      if (code.includes('SCHILLER') && code.includes('TQQQ')) {
        const variants: Record<string, string> = { SCHILLER_TQQQ_5A: 'run_risk_d_v4.py' };
        if (variants[code] && fsSync.existsSync(`${base}/${variants[code]}`)) return variants[code];
      }
      if (code.startsWith('BH_') || code.includes('_BH')) return 'run_generic_bh.py';
      const ticker = (inferredTicker || strat?.paramsSchema?.ticker?.toLowerCase()) as string | undefined;
      if (ticker && fsSync.existsSync(`${base}/run_${ticker}_bh.py`)) return `run_${ticker}_bh.py`;
      throw new Error(`No hay script de backtest para la estrategia ${code}`);
    };
    for (const code of strategyCodes) {
      const startTs = Date.now();
      send({ type: 'start', strategyCode: code, status: 'updating' });
      let totalDays = 0, newDays = 0, beforeDate: string | null = null, beforeValue: number | null = null, afterDate: string | null = null, afterValue: number | null = null, status: 'success' | 'error' = 'success', error: string | null = null;
      try {
        const strat: any = await this.prisma.btStrategy.findUnique({ where: { code } });
        if (!strat) throw new Error(`Strategy ${code} not found`);
        const inception = this.resolveInception(strat as any);
        const runs = await this.prisma.btBacktestRun.findMany({ where: { strategyId: strat.id }, orderBy: { startDate: 'desc' } });
        let target = runs.find((r) => r.startDate.toISOString().slice(0, 10) === inception) || runs[0];
        if (!target) throw new Error(`No run for ${code}`);
        // START_DATE dinámico: usa el startDate del run objetivo, no siempre inception (evita mezclar BH_QQQ 1999 vs 2026-04-01)
        const targetStart = target.startDate.toISOString().slice(0,10);
        if (targetStart !== inception) {
          console.warn(`[streamRefreshRuns] ${code} target ${targetStart} != inception ${inception}, usando targetStart para regenerar`); 
        }
        const beforeCount = await this.prisma.btEquityCurve.count({ where: { runId: target.id } });
        const lastBefore: any = await this.prisma.btEquityCurve.findFirst({ where: { runId: target.id }, orderBy: { date: 'desc' } });
        if (lastBefore) { beforeDate = lastBefore.date.toISOString().slice(0, 10); beforeValue = Number(lastBefore.portfolioValue); totalDays = beforeCount; }
        // Run python to regenerate file up to today
        const script = resolveScript(code, strat);
        const ticker = inferTicker(code, strat);
        await new Promise<void>((resolve, reject) => {
          const env: any = { ...process.env, START_DATE: targetStart, STRATEGY_CODE: code };
          if (ticker) env.TICKER = ticker.toUpperCase();
          const proc = spawn(PYTHON_BIN, [pathMod.join(base, script), ...(LEGACY_BACKTESTS[code]?.args ?? [])], { cwd: base, env });
          let stderr = '';
          proc.stderr.on('data', (d) => (stderr += d.toString()));
          proc.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`${script} exit ${c}: ${stderr.slice(0,500)}`))));
        });
        // Si se usó script base para variante _V*, copiar resultados al nombre esperado (dinámico para cualquier futura estrategia)
        try {
          const lowerBase = LEGACY_BACKTESTS[code]?.prefix ?? code.toLowerCase().replace(/_v\d+$/,'');
          const lowerExpect = code.toLowerCase();
          if (lowerBase !== lowerExpect) {
            const toCopy = ['.json','_trades.json','_allocations.json','_equity_full.json','_events.json',`_${targetStart}.json`,`_${targetStart}_trades.json`,`_${targetStart}_allocations.json`,`_${targetStart}_equity.json`,`_${targetStart}_events.json`];
            for (const suf of toCopy) {
              const src = pathMod.join(base, `result_${lowerBase}${suf}`);
              const dst = pathMod.join(base, `result_${lowerExpect}${suf}`);
              if (fsSync.existsSync(src) && !fsSync.existsSync(dst)) {
                try { fsSync.copyFileSync(src, dst); } catch {}
              } else if (fsSync.existsSync(src) && fsSync.existsSync(dst)) {
                // si ambos existen y el src es más reciente, propagar (evita stale V2)
                try {
                  const sStat = fsSync.statSync(src);
                  const dStat = fsSync.statSync(dst);
                  if (sStat.mtimeMs > dStat.mtimeMs) fsSync.copyFileSync(src, dst);
                } catch {}
              }
            }
          }
        } catch {}
        // Curva: primero las fechadas con el inicio del run; en un buy & hold, una curva sin fecha solo si empieza
        // en ese inicio (la genérica del ticker puede ser de otro: SPY desde 1993 en SPY_BH_2010).
        const lower = code.toLowerCase();
        const isBH = isBuyHoldCode(code);
        const candidates = equityFileCandidates(code, targetStart, ticker);
        let eq: any[] | null = null;
        for (const c of candidates) {
          const p = pathMod.join(base, c);
          if (!fsSync.existsSync(p)) continue;
          try {
            const raw = JSON.parse(fsSync.readFileSync(p, 'utf8'));
            let cand: any[] | null = Array.isArray(raw) ? raw : raw.equity || null;
            if (cand && cand.length && cand[0].portfolioValue == null && cand[0].portfolio_value != null) cand = cand.map((e:any)=>({ date: e.date, portfolioValue: e.portfolio_value }));
            if (isBH && cand && cand.length && !c.includes(targetStart) && !equityStartsAt(cand, targetStart)) continue;
            eq = cand; break;
          } catch {}
        }
        // fallback: archivo genérico de buy & hold, solo para estrategias buy & hold (nunca el de otra estrategia)
        if (!eq && isBH) {
          const alt = pathMod.join(base, `result_${(ticker||'').toLowerCase()}_bh_${targetStart}_equity.json`);
          if (fsSync.existsSync(alt)) eq = JSON.parse(fsSync.readFileSync(alt, 'utf8'));
        }
        if (!eq || !eq.length) throw new Error('Equity file not found after python');
        const totalAfter = eq.length;
        const lastAfter = eq[eq.length - 1];
        afterDate = (lastAfter.date || lastAfter.Date || '').slice(0,10);
        afterValue = Number(lastAfter.portfolioValue ?? lastAfter.portfolio_value);
        totalDays = totalAfter;
        // Detect discontinuity: si la curva regenerada difiere de la DB en maxDate, forzar reseed completo (evita salto 62M->96M por cambio de lógica)
        const maxRow: any = await this.prisma.btEquityCurve.findFirst({ where: { runId: target.id }, orderBy: { date: 'desc' } });
        const maxDate = maxRow ? maxRow.date.toISOString().slice(0,10) : inception;
        // valor de la curva regenerada en maxDate para comparar discontinuidad
        const eqByDate = new Map(eq.map((e:any)=>[(e.date||'').slice(0,10), Number(e.portfolioValue ?? e.portfolio_value)]));
        const regenAtMax = eqByDate.get(maxDate);
        const dbAtMax = maxRow ? Number(maxRow.portfolioValue) : null;
        const todayStr = new Date().toISOString().slice(0,10);
        // Discontinuidad: se compara toda la historia común salvo los últimos 10 días (pueden ser intradía y los
        // plancha el bucle de abajo). Comparar solo en maxDate no detectaba una curva distinta si la regenerada aún
        // no trae ese día (yfinance excluye hoy) ni una que difiere solo en medio.
        const checkDays = 10;
        const recentFrom = (() => { const d = new Date(); d.setDate(d.getDate() - (checkDays - 1)); return d.toISOString().slice(0,10); })();
        const dbCurve = await this.prisma.btEquityCurve.findMany({ where: { runId: target.id }, orderBy: { date: 'asc' }, select: { date: true, portfolioValue: true } });
        const mismatch = firstEquityMismatch(dbCurve.map((r) => ({ date: r.date.toISOString().slice(0,10), value: Number(r.portfolioValue) })), eqByDate as Map<string, number>, recentFrom);
        const needsFullReseed = mismatch != null;
        if (mismatch) console.warn(`[streamRefreshRuns] ${code}: la curva guardada difiere de la regenerada desde ${mismatch}; se resiembra completa`);
        // Verificar 10 días previos por si alguno quedó con corte parcial (intradía) y planchar a cierre final (sin límite 1.5% para intradía)
        let intradayFixed = 0;
        for (let i=0;i<(needsFullReseed ? 0 : checkDays);i++) {
          const d = new Date(); d.setDate(d.getDate()-i);
          const ds = d.toISOString().slice(0,10);
          const dbVal: any = await this.prisma.btEquityCurve.findFirst({ where: { runId: target.id, date: new Date(ds) } });
          if (!dbVal) continue;
          const regenVal = eqByDate.get(ds);
          if (regenVal==null || regenVal===Number(dbVal.portfolioValue)) continue;
          await this.prisma.btEquityCurve.updateMany({ where: { runId: target.id, date: new Date(ds) }, data: { portfolioValue: regenVal } });
          intradayFixed++;
        }
        // Si el dato más reciente es intradía (hoy) y no es final, actualizarlo en próximos días: si regenAtMax difiere y maxDate==today, hacer upsert aunque no haya missing
        const isIntradayUpdate = maxDate === todayStr && regenAtMax!=null && dbAtMax!=null && regenAtMax !== dbAtMax;
        if ((isIntradayUpdate || intradayFixed>0) && !needsFullReseed) {
          if (isIntradayUpdate) {
            await this.prisma.btEquityCurve.updateMany({ where: { runId: target.id, date: new Date(maxDate) }, data: { portfolioValue: regenAtMax! } });
          }
          // also update allocation for that date if exists in file
          const allocForToday = eq.find((e:any)=> (e.date||'').slice(0,10)===maxDate);
          // allocations are per date, update if needed
          try{
            const allocMapToday = new Map(eq.map((e:any)=>[(e.date||'').slice(0,10), e]));
            // no-op, allocations will be handled via full reseed if needed, but at least equity is final
          }catch{}
          if (afterDate) await this.prisma.btBacktestRun.update({ where: { id: target.id }, data: { endDate: new Date(afterDate) } });
          await this.prisma.btBacktestMetrics.updateMany({ where: { runId: target.id }, data: refreshedMetrics(code, targetStart, ticker, afterValue) });
          newDays = 1;
        } else if (needsFullReseed) {
          // cambio de lógica detectado: borrar y reinsertar toda la curva para evitar salto artificial
          await this.prisma.btEquityCurve.deleteMany({ where: { runId: target.id } });
          await this.prisma.btAllocation.deleteMany({ where: { runId: target.id } });
          await this.prisma.btTrade.deleteMany({ where: { runId: target.id } });
          const allocCandidatesFull = [`result_${lower}_${targetStart}_allocations.json`, ...(isBH && ticker ? [`result_${ticker.toLowerCase()}_bh_${targetStart}_allocations.json`] : []), `result_${lower}_allocations.json`];
          let allocsFull: any[] = [];
          for (const c of allocCandidatesFull) { const p = pathMod.join(base,c); if (fsSync.existsSync(p)) { try{ allocsFull = JSON.parse(fsSync.readFileSync(p,'utf8')); break;}catch{}} }
          const tradeCandidatesFull = [`result_${lower}_${targetStart}_trades.json`, ...(isBH && ticker ? [`result_${ticker.toLowerCase()}_bh_${targetStart}_trades.json`] : []), `result_${lower}_trades.json`];
          let tradesFull: any[] = [];
          for (const c of tradeCandidatesFull) { const p = pathMod.join(base,c); if (fsSync.existsSync(p)) { try{ tradesFull = JSON.parse(fsSync.readFileSync(p,'utf8')); break;}catch{}} }
          for (let i=0;i<eq.length;i+=500){
            const chunk = eq.slice(i,i+500);
            await this.prisma.btEquityCurve.createMany({ data: chunk.map((e:any)=>({ runId: target.id, date: new Date((e.date||'').slice(0,10)), portfolioValue: Number(e.portfolioValue ?? e.portfolio_value) })), skipDuplicates: true });
          }
          for (let i=0;i<allocsFull.length;i+=500){
            const ch = allocsFull.slice(i,i+500);
            await this.prisma.btAllocation.createMany({ data: ch.map((a:any)=>({
              runId: target.id, date: new Date(a.date), tqqqPct: a.tqqq_pct ?? a.tqqqPct ?? 1, cashPct: a.cash_pct ?? a.cashPct ?? 0,
              tqqqValue: a.tqqq_value ?? a.tqqqValue ?? a.schd_value ?? 0, cashValue: a.cash_value ?? a.cashValue ?? 0,
              portfolioValue: a.portfolio_value ?? a.portfolioValue, targetPct: a.target_pct ?? a.targetPct ?? null, indicators: a.indicators ?? {},
            })), skipDuplicates: true });
          }
          if (tradesFull.length) {
            for (let i=0;i<tradesFull.length;i+=200){
              const ch = tradesFull.slice(i,i+200);
              await this.prisma.btTrade.createMany({ data: ch.map((t:any)=>({
                runId: target.id, ticker: t.ticker || (code.includes('SCHD') ? 'SCHD' : (code.includes('SPY') ? 'SPY' : 'TQQQ')),
                side: t.side, size: t.size, price: t.price, value: t.value, commission: t.commission ?? 0,
                datetime: new Date(t.datetime || t.date), targetPct: t.target_pct ?? t.targetPct ?? null,
                indicators: t.indicators ?? (t.gatilho || t.gatillo || t.reason ? { gatilho: t.gatilho ?? t.gatillo ?? t.reason, reason: t.reason ?? t.gatilho ?? t.gatillo } : {}),
              })), skipDuplicates: true });
            }
          }
          if (afterDate) await this.prisma.btBacktestRun.update({ where: { id: target.id }, data: { endDate: new Date(afterDate) } });
          await this.prisma.btBacktestMetrics.updateMany({ where: { runId: target.id }, data: refreshedMetrics(code, targetStart, ticker, afterValue) });
          newDays = eq.length;
        } else {
        const missing = eq.filter((e:any) => (e.date||'').slice(0,10) > maxDate);
        newDays = missing.length;
        if (missing.length) {
          // allocations patch
          const allocCandidates = [`result_${lower}_${targetStart}_allocations.json`, `result_${lower}_allocations.json`];
          let allocs: any[] = [];
          for (const c of allocCandidates) { const p = pathMod.join(base,c); if (fsSync.existsSync(p)) { try{ allocs = JSON.parse(fsSync.readFileSync(p,'utf8')); break;}catch{}} }
          const allocByDate = new Map(allocs.map((a:any)=>[(a.date||'').slice(0,10), a]));
          for (let i=0;i<missing.length;i+=500){
            const chunk = missing.slice(i,i+500);
            await this.prisma.btEquityCurve.createMany({ data: chunk.map((e:any)=>({ runId: target.id, date: new Date((e.date||'').slice(0,10)), portfolioValue: Number(e.portfolioValue ?? e.portfolio_value) })), skipDuplicates: true });
          }
          // allocations for missing
          const missingAllocs = missing.map((e:any)=> allocByDate.get((e.date||'').slice(0,10))).filter(Boolean);
          for (let i=0;i<missingAllocs.length;i+=500){
            const ch = missingAllocs.slice(i,i+500);
            await this.prisma.btAllocation.createMany({ data: ch.map((a:any)=>({
              runId: target.id, date: new Date(a.date), tqqqPct: a.tqqq_pct ?? a.tqqqPct ?? 1, cashPct: a.cash_pct ?? a.cashPct ?? 0,
              tqqqValue: a.tqqq_value ?? a.tqqqValue ?? a.schd_value ?? 0, cashValue: a.cash_value ?? a.cashValue ?? 0,
              portfolioValue: a.portfolio_value ?? a.portfolioValue, targetPct: a.target_pct ?? a.targetPct ?? null, indicators: a.indicators ?? {},
            })), skipDuplicates: true });
          }
          if (afterDate) await this.prisma.btBacktestRun.update({ where: { id: target.id }, data: { endDate: new Date(afterDate) } });
          await this.prisma.btBacktestMetrics.updateMany({ where: { runId: target.id }, data: refreshedMetrics(code, targetStart, ticker, afterValue) });
        }
        }
      } catch (e:any) { status='error'; error = e.message?.slice(0,400) || String(e); }
      const nominal = beforeValue!=null && afterValue!=null ? afterValue - beforeValue : null;
      const pct = beforeValue!=null && afterValue!=null && beforeValue!==0 ? (afterValue/beforeValue-1)*100 : null;
      send({ type: 'progress', strategyCode: code, totalDays, newDays, beforeDate, beforeValue, afterDate, afterValue, nominal, pct, status, error, durationMs: Date.now()-startTs });
      if (clientClosed) break;
      await new Promise(r=>setTimeout(r,120));
    }
    } catch(e:any){ try{ send({ type: 'progress', strategyCode: 'SYSTEM', status: 'error', error: String(e?.message||e).slice(0,400)}); }catch{} }
    try{ send({ type: 'done' }); }catch{}
    try{ res.end(); }catch{}
  }

  async getThermoHistory(from?: string, to?: string) {
    const rows = await this.prisma.btThermoHistory.findMany({
      where: { date: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } },
      orderBy: { date: 'asc' },
      select: { date: true, value: true, numerator: true, denominator: true, coverage: true, bonus: true, bonusLabel: true, liqBonus: true, liqBonusLabel: true, oilBonus: true, oilBonusLabel: true, trendRegime: true, spxSma50: true, spxSma200: true },
    });
    return rows.map((r) => ({ date: r.date.toISOString().slice(0, 10), value: r.value, numerator: r.numerator, denominator: r.denominator, coverage: r.coverage, bonus: r.bonus, bonusLabel: r.bonusLabel, liqBonus: (r as any).liqBonus ?? 0, liqBonusLabel: (r as any).liqBonusLabel ?? null, oilBonus: (r as any).oilBonus ?? 0, oilBonusLabel: (r as any).oilBonusLabel ?? null, trendRegime: r.trendRegime ?? null, spxSma50: r.spxSma50 ?? null, spxSma200: r.spxSma200 ?? null }));
  }

  /**
   * Últimos `months` meses del termómetro por componente (valor y puntaje base 100), más el mismo
   * mes de hace 2 y 3 años, con el rendimiento a hoy de S&P 500, Nasdaq y TQQQ desde cada fecha (meses hasta `to`).
   */
  async getThermoPartsMonthly(months = 12, to?: string) {
    const end = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : undefined;
    const n = Math.min(Math.max(Math.trunc(months) || 12, 1), 36);
    const since = end ? new Date(`${end}T00:00:00Z`) : new Date(); since.setUTCMonth(since.getUTCMonth() - 37);
    const [rows, ...latest] = await Promise.all([
      this.prisma.btBhtForward.findMany({ where: { date: { gte: since } }, select: { date: true, parts: true, bhtValue: true, spx: true, ndx: true, tqqq: true }, orderBy: { date: 'asc' } }),
      ...['^GSPC', '^IXIC', 'TQQQ'].map((t) => this.prisma.btMarketData.findFirst({ where: { ticker: t }, orderBy: { date: 'desc' } })),
    ]);
    const close = (r: any) => (r?.close != null ? Number(r.close) : null);
    const day = (r: any) => (r?.date ? new Date(r.date).toISOString().slice(0, 10) : null);
    // TQQQ sintético antes de su inicio real (feb-2010), marcado por fila.
    const ext = await this.tqqqExtendedMap();
    const out = monthlyPartsFromDaily(
      (rows as any[]).map((r) => { const d = r.date.toISOString().slice(0, 10); return { date: d, parts: r.parts, bht: r.bhtValue, spx: r.spx, ndx: r.ndx, tqqq: r.tqqq ?? ext.map.get(d) ?? null }; }),
      n,
      { spx: close(latest[0]), ndx: close(latest[1]), tqqq: close(latest[2]) },
      [2, 3],
      { spx: day(latest[0]), ndx: day(latest[1]), tqqq: day(latest[2]) },
      end,
    );
    return ext.realFrom ? out.map((m) => (m.date < ext.realFrom! ? { ...m, tqqqSynthetic: true } : m)) : out;
  }

  async getBhtForward(from?: string, to?: string) {
    const where = { date: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } };
    const [rows, trendRows] = await Promise.all([
      this.prisma.btBhtForward.findMany({ where, orderBy: { date: 'asc' } }),
      this.prisma.btThermoHistory.findMany({ where, select: { date: true, trendRegime: true } }),
    ]);
    // Régimen tendencial del S&P 500 de cada día (tabla diaria y línea de tiempo).
    const trendBy = new Map(trendRows.map((t) => [t.date.toISOString().slice(0, 10), t.trendRegime]));
    // Últimos cierres para el "a hoy" de horizontes no maduros.
    const latest = await Promise.all(
      ['^GSPC', '^IXIC', 'TQQQ'].map((t) => this.prisma.btMarketData.findFirst({ where: { ticker: t }, orderBy: { date: 'desc' } })),
    );
    const L = {
      spx: latest[0]?.close != null ? Number(latest[0]?.close) : null,
      ndx: latest[1]?.close != null ? Number(latest[1]?.close) : null,
      tqqq: latest[2]?.close != null ? Number(latest[2]?.close) : null,
    };
    const tt = (base: any, now: number | null) => {
      const b = base != null ? Number(base) : null;
      return b != null && b !== 0 && now != null ? (now / b - 1) * 100 : null;
    };
    // TQQQ sintético antes de su inicio real (feb-2010): precio y retornos forward con la serie extendida, marcados.
    const ext = await this.tqqqExtendedMap();
    const tqMax = latest[2]?.date ? new Date(latest[2].date).toISOString().slice(0, 10) : '';
    return rows.map((r) => {
      const d = r.date.toISOString().slice(0, 10);
      const synth = r.tqqq == null && !!ext.realFrom && d < ext.realFrom && ext.map.has(d);
      const tq = synth ? ext.map.get(d)! : r.tqqq;
      const fw = (y: number, v: number | null) => (synth ? fwdReturn(ext.map, d, y, tqMax) : v);
      return {
        date: d, bhtValue: r.bhtValue, spx: r.spx, ndx: r.ndx, tqqq: tq,
        spx1y: r.spx1y, spx2y: r.spx2y, spx3y: r.spx3y, spx5y: r.spx5y,
        ndx1y: r.ndx1y, ndx2y: r.ndx2y, ndx3y: r.ndx3y, ndx5y: r.ndx5y,
        tqqq1y: fw(1, r.tqqq1y), tqqq2y: fw(2, r.tqqq2y), tqqq3y: fw(3, r.tqqq3y), tqqq5y: fw(5, r.tqqq5y),
        spxTt: tt(r.spx, L.spx), ndxTt: tt(r.ndx, L.ndx), tqqqTt: tt(tq, L.tqqq),
        trendRegime: trendBy.get(d) ?? null,
        ...(synth ? { tqqqSynthetic: true } : {}),
      };
    });
  }

  // Termómetro de hoy (BHT en vivo + bonus HY/LIQ/Oil): misma computeThermoDay que el
  // histórico, con los datos en vivo que este backend ya consulta (getLivePrice, en caché).
  async getThermoLive() {
    const cached = this.liveCache.get('thermo-live') as any;
    if (cached) return cached;
    const iso = marketDate(); // día de mercado en Nueva York (la fecha UTC ya es mañana desde las 19:00 ET)
    const from = new Date(); from.setFullYear(from.getFullYear() - 8);
    const provTickers = THERMO_TICKERS.map((t) => PROVISIONAL_OF[t]).filter(Boolean);
    const rows = await this.prisma.btMarketData.findMany({
      where: { ticker: { in: [...THERMO_TICKERS, ...provTickers] }, date: { gte: from, lte: new Date(iso) } },
      select: { ticker: true, date: true, close: true, createdAt: true },
    });
    const s: Record<string, PriceMap> = {};
    for (const t of [...THERMO_TICKERS, ...provTickers]) s[t] = new Map();
    for (const r of rows) s[r.ticker]?.set(r.date.toISOString().slice(0, 10), Number(r.close));
    // Mensuales y trimestrales desde su publicación real, igual que el histórico.
    Object.assign(s, releaseKeyedMaps(rows.map((r) => ({ ticker: r.ticker, d: r.date.toISOString().slice(0, 10), close: Number(r.close), rel: r.createdAt.toISOString().slice(0, 10) }))));
    for (const t of THERMO_TICKERS) if (PROVISIONAL_OF[t]) s[t] = withProvisional(s[t], s[PROVISIONAL_OF[t]]);
    const live: LivePoints = {};
    const liveMeta: Record<string, { date: string; source: string }> = {};
    await Promise.all(THERMO_LIVE_TICKERS.map(async (t) => {
      try {
        const q: any = await this.getLivePrice(t);
        if (q?.close == null || q.source === 'db-fallback' || !Number.isFinite(Number(q.close))) return;
        live[t] = { date: String(q.date).slice(0, 10), value: Number(q.close) };
        liveMeta[t] = { date: String(q.date).slice(0, 10), source: publicSource(q.source) };
      } catch { /* sin dato en vivo: se usa la BD */ }
    }));
    // Sin mercado (fin de semana o feriado): CAPE del último día hábil, igual que el resto del BHT (computeThermoLive).
    const capeDay = lastOpenDay(iso, live['^GSPC'] ? new Map([...s['^GSPC'], [live['^GSPC'].date, live['^GSPC'].value]]) : s['^GSPC']);
    const capeRow = await this.prisma.btShillerDaily.findFirst({ where: { date: { lte: new Date(capeDay) } }, orderBy: { date: 'desc' } });
    const cape = { cape: capeRow?.cape ?? null, ratio: capeRow?.cape != null && capeRow.mean3y ? capeRow.cape / capeRow.mean3y : null };
    const { day, hy, liq, oil } = computeThermoLive(iso, s, cape, live);
    // Régimen tendencial de hoy con el precio en vivo del S&P 500 (o el último cierre si no hay dato en vivo).
    const spxCloses = [...s['^GSPC'].entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, close]) => ({ date, close }));
    const spxNow = live['^GSPC']?.value ?? spxCloses[spxCloses.length - 1]?.close;
    const spxDay = live['^GSPC']?.date ?? spxCloses[spxCloses.length - 1]?.date ?? iso;
    const trend = spxNow != null ? liveTrend(spxCloses, spxDay, spxNow) : null;
    const out = {
      date: iso,
      value: day?.value ?? null,
      numerator: day?.numerator ?? null,
      denominator: day?.denominator ?? null,
      parts: day?.parts ?? [],
      hy: { bonus: hy.bonus, label: hy.label, hy: hy.hy, z: hy.z, d1: hy.d1 },
      liq: { bonus: liq.bonus, label: liq.label, yoy: liq.yoy, m0d3: liq.m0d3, drop: liq.drop },
      oil: { bonus: oil.bonus, label: oil.label, ratio: oil.ratio, price: oil.price },
      trend,
      cape: { date: capeRow?.date.toISOString().slice(0, 10) ?? null, ...cape },
      live: liveMeta,
    };
    this.liveCache.set('thermo-live', out, 60);
    return out;
  }

  // Vista Estrategia del popover del BHT: se calcula solo cuando se pide. La serie (BHT + precios diarios) se arma
  // una vez y se guarda 1 hora en memoria; cada resultado (fecha, instrumento) también. 
  private readonly strategyCache = new NodeCache({ stdTTL: 3600, checkperiod: 600, useClones: false });
  private strategyStamp: string | null = null;
  /** Vacía el caché si bt_bht_forward cambió desde que se armó (refreshThermoTail recalcula los últimos días varias
   *  veces al día: sin esto el popover mostraba el BHT de hoy de hasta 1 h antes, distinto al de la home). */
  private async ensureStrategyFresh(): Promise<void> {
    const [row] = await this.prisma.$queryRawUnsafe<Array<{ m: string | null }>>(`SELECT max(updated_at)::text AS m FROM bt_bht_forward`);
    const stamp = row?.m ?? null;
    if (stamp !== this.strategyStamp) { this.strategyCache.flushAll(); this.strategyStamp = stamp; }
  }
  private async strategySeries(): Promise<StrategySeries> {
    const hit = this.strategyCache.get<StrategySeries>('series');
    if (hit) return hit;
    // Con el régimen tendencial del S&P 500 de cada día (de bt_thermo_history) para la matriz BHT × tendencia.
    const rows = await this.prisma.$queryRawUnsafe<Array<{ d: string; b: number | null; spx: number | null; tqqq: number | null; r: string | null }>>(
      `SELECT f.date::text AS d, f.bht_value AS b, f.spx, f.tqqq, t.trend_regime AS r FROM bt_bht_forward f LEFT JOIN bt_thermo_history t ON t.date = f.date ORDER BY f.date`);
    const toMap = (r: Array<{ d: string; v: unknown }>): PriceMap => new Map(r.filter((x) => x.v != null).map((x) => [x.d, Number(x.v)]));
    // QQQ: listado de tickers desde 1999 unido a bt_market_data (misma serie que la gráfica de /indicators).
    const [qOld, qNew] = await Promise.all([
      this.prisma.$queryRawUnsafe<Array<{ d: string; v: unknown }>>(`SELECT h.date::text AS d, h.close AS v FROM historical_prices h JOIN tickers t ON t.id = h.ticker_id WHERE t.symbol = 'QQQ'`).then(toMap),
      this.prisma.$queryRawUnsafe<Array<{ d: string; v: unknown }>>(`SELECT date::text AS d, close AS v FROM bt_market_data WHERE ticker = 'QQQ'`).then(toMap),
    ]);
    const qqq = spliceSeries(qOld, qNew);
    const num = (v: unknown) => (v == null ? null : Number(v));
    const series: StrategySeries = {
      dates: rows.map((r) => r.d), bht: rows.map((r) => num(r.b)),
      px: { spx: rows.map((r) => num(r.spx)), qqq: rows.map((r) => qqq.get(r.d) ?? null), tqqq: rows.map((r) => num(r.tqqq)) },
      trend: rows.map((r) => r.r ?? null),
    };
    this.strategyCache.set('series', series);
    return series;
  }

  /** BHT y régimen tendencial del S&P 500 de cada día (para los avisos de cambio de régimen y de banda). */
  async getBhtTrendSeries(): Promise<{ dates: string[]; bht: Array<number | null>; trend: Array<string | null> }> {
    await this.ensureStrategyFresh();
    const s = await this.strategySeries();
    return { dates: s.dates, bht: s.bht, trend: s.trend ?? s.dates.map(() => null) };
  }

  async getBhtStrategy(date: string, instrument: string, window?: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return { error: 'date required (YYYY-MM-DD)' };
    const inst = (['spx', 'qqq', 'tqqq'].includes(instrument) ? instrument : 'spx') as StrategyInstrument;
    const win: SampleWindow = window === '5y' ? '5y' : 'all'; // por defecto toda la historia
    const key = `r:${date}:${inst}:${win}`;
    await this.ensureStrategyFresh();
    const hit = this.strategyCache.get(key);
    if (hit) return hit;
    // TQQQ sintético antes de 2010 para «comprar y mantener» / «vender en el pico».
    const ext = await this.tqqqExtended();
    const r = computeBhtStrategy({ ...(await this.strategySeries()), tqqqExt: ext.px, tqqqRealFrom: ext.realFrom }, date, inst, win);
    if (!r) return { error: 'not found' };
    this.strategyCache.set(key, r);
    return r;
  }

  // Vista Tranches (Módulo de Reentrada por Tranches v1.3): serie diaria desde 1990 con S&P 500, QQQ (proxy del
  // Nasdaq-100, también para TQQQ), VIX (+ provisional de Yahoo), VIX3M, HY OAS y CAPE con su mediana de 20 años.
  private async trancheSeries(route: TrancheRoute): Promise<PreparedTranches> {
    const ck = `tr:prep:${route}`;
    const hit = this.strategyCache.get<PreparedTranches>(ck);
    if (hit) return hit;
    const series = await loadTrancheSeries((sql) => this.prisma.$queryRawUnsafe<Array<{ d: string; v: unknown }>>(sql));
    const prepared = prepareTranches(series, route);
    this.strategyCache.set(ck, prepared);
    return prepared;
  }

  /**
   * Escalera de compra de hoy con cotizaciones en vivo (S&P 500, QQQ, VIX, VIX3M de Yahoo) agregadas en memoria como
   * punto provisional del día: para el aviso de «capitulación cercana» antes del cierre (la BD no se toca). Si el día ya
   * está guardado o alguna cotización no es de hoy, usa lo guardado. live = true si usó cotizaciones del día.
   */
  async getTranchesLive(route: TrancheRoute, today: string): Promise<{ live: boolean; result: TranchesResult | null }> {
    const base = await this.trancheSeries(route);
    const s = base.s, lastDate = s.dates[s.dates.length - 1];
    if (today <= lastDate) return { live: false, result: computeTranches(base, today, 'half') };
    const [spx, qqq, vix, vix3m] = await Promise.all(['^GSPC', 'QQQ', '^VIX', '^VIX3M'].map((t) => this.getLivePrice(t)));
    const ok = [spx, qqq, vix, vix3m].every((q: any) => q?.date === today && Number.isFinite(Number(q?.close)));
    if (!ok) return { live: false, result: computeTranches(base, lastDate, 'half') };
    const add = <T,>(a: T[] | undefined, v: T) => [...(a ?? []), v];
    const s2: TrancheSeries = {
      ...s, dates: add(s.dates, today), spx: add(s.spx, Number(spx.close)), qqq: add(s.qqq, Number(qqq.close)), tqqq: s.tqqq ? add(s.tqqq, null) : undefined, tqqqExt: s.tqqqExt ? add(s.tqqqExt, null) : undefined,
      bht: add(s.bht, null), vix: add(s.vix, Number(vix.close)), vix3m: add(s.vix3m, Number(vix3m.close)), oas: add(s.oas, null),
      cape: add(s.cape, null), capeMedian20: add(s.capeMedian20, s.capeMedian20[s.capeMedian20.length - 1] ?? null),
    };
    return { live: true, result: computeTranches(prepareTranches(s2, route), today, 'half') };
  }

  async getBhtTranches(date: string, instrument: string, sector?: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return { error: 'date required (YYYY-MM-DD)' };
    const route: TrancheRoute = instrument === 'voo' || instrument === 'spx' ? 'voo' : 'qqq'; // TQQQ usa QQQ como proxy
    await this.ensureStrategyFresh();
    const P = await this.trancheSeries(route);
    // Las dos variantes de la corrección sectorial (T1 a medio tamaño o con un voto extra).
    const rules: SectorRule[] = sector === 'half' || sector === 'extraVote' ? [sector] : ['half', 'extraVote'];
    const out: Record<string, unknown> = {};
    for (const r of rules) {
      const key = `tr:${route}:${date}:${r}`;
      let res = this.strategyCache.get(key);
      if (!res) { res = computeTranches(P, date, r); if (res) this.strategyCache.set(key, res); }
      out[r] = res ?? null;
    }
    // Escalera de venta (misma ruta y fecha).
    const sk = `tr:sell:${route}:${date}`;
    let sell = this.strategyCache.get(sk);
    if (!sell) { sell = computeSellTranches(P, date); if (sell) this.strategyCache.set(sk, sell); }
    out.sell = sell ?? null;
    // Red de seguridad de reentrada (efectivo de la venta que T0–T4 no recompraron).
    const nk = `tr:net:${route}:${date}`;
    let net = this.strategyCache.get(nk);
    if (!net) { net = computeReentry(P, date); if (net) this.strategyCache.set(nk, net); }
    out.net = net ?? null;
    // Ruta TQQQ: mismas escaleras (señales de QQQ) + estado del interruptor de volatilidad.
    if (instrument === 'tqqq') {
      let D = -1;
      for (let k = P.s.dates.length - 1; k >= 0; k--) if (P.s.dates[k] <= date) { D = k; break; }
      if (D >= 0) {
        const days = this.switchDays(P);
        out.tqqqSwitch = { ...switchStateAt(P.s.dates, P.qqq, days, D, P.s.bht ?? []), warning: CHEAP_WARNING };
        this.withTqqqExec(out, P, days.map((d) => d.frac), D);
      }
    }
    return out.half === null && out.extraVote === null ? { error: 'not found' } : out;
  }

  /**
   * Ruta TQQQ: las escaleras deciden con QQQ, pero lo operado es TQQQ, QQQ o mitad y mitad según el interruptor de ese día.
   * Agrega a cada operación disparada (compras T0–T4, ventas V1–V5, red R%) su `exec` (tqqqExecAt: instrumento, precios de
   * QQQ y TQQQ, rendimiento hasta la fecha siguiendo el interruptor) y a cada escalera `execSummary` (parte en TQQQ hoy,
   * apalancamiento y rendimiento ponderado). Copia los resultados: los originales están en caché.
   */
  private withTqqqExec(out: Record<string, any>, P: PreparedTranches, fracs: number[], D: number) {
    const idx = new Map(P.s.dates.map((d, k) => [d, k] as const));
    const tq = P.s.tqqqExt ?? P.s.tqqq ?? [];
    const exec = (date: string | null, kind: 'buy' | 'sell') => {
      const k = date ? idx.get(date) : undefined;
      return k == null || k > D ? null : tqqqExecAt(P.qqq, tq, fracs, k, D, kind);
    };
    const fracNow = fracs[D] ?? 1, lev = 1 + 2 * fracNow;
    const wavg = (rows: Array<{ w: number; pnl: number | null }>) => {
      let s = 0, n = 0;
      for (const r of rows) if (r.pnl != null && r.w > 0) { s += r.w * r.pnl; n += r.w; }
      return n > 0 ? s / n : null;
    };
    for (const rule of ['half', 'extraVote'] as const) {
      const res = out[rule];
      if (!res) continue;
      const tranches = res.tranches.map((t: any) => (t.status === 'pending' ? t : { ...t, exec: exec(t.date, 'buy') }));
      const pnl = wavg(tranches.filter((t: any) => t.exec).map((t: any) => ({ w: t.weight * t.size, pnl: t.exec.pnl })));
      out[rule] = { ...res, tranches, execSummary: { frac: fracNow, leverage: res.deployed * lev, pnl } };
    }
    if (out.sell) {
      const tranches = out.sell.tranches.map((t: any) => (t.status === 'pending' ? t : { ...t, exec: exec(t.date, 'sell') }));
      const pnl = wavg(tranches.filter((t: any) => t.exec).map((t: any) => ({ w: t.weight, pnl: t.exec.pnl })));
      out.sell = { ...out.sell, tranches, execSummary: { frac: fracNow, leverage: out.sell.sold < 1 ? lev : 0, pnl } };
    }
    if (out.net) {
      const withExec = (e: any) => ({ ...e, exec: exec(e.date, 'buy') });
      out.net = { ...out.net, events: out.net.events.map(withExec), ...(out.net.cycleEvents ? { cycleEvents: out.net.cycleEvents.map(withExec) } : {}) };
    }
  }

  /** TQQQ real y, antes de su inicio, sintético (tqqq-synthetic.ts), alineado a las fechas de la serie de estrategia. */
  private async tqqqExtended(): Promise<{ px: Array<number | null>; realFrom: string | null }> {
    const S = await this.strategySeries();
    const P = await this.trancheSeries('qqq');
    const ck = 'tqqq:ext';
    const hit = this.strategyCache.get<{ S: StrategySeries; P: PreparedTranches; v: { px: Array<number | null>; realFrom: string | null } }>(ck);
    if (hit && hit.S === S && hit.P === P) return hit.v;
    const m = new Map(P.s.dates.map((d, k) => [d, P.s.tqqqExt?.[k] ?? null] as const));
    const v = { px: S.dates.map((d, k) => S.px.tqqq[k] ?? m.get(d) ?? null), realFrom: P.s.tqqqRealFrom ?? null };
    this.strategyCache.set(ck, { S, P, v });
    return v;
  }

  /**
   * Referencias reales para la calculadora de interés compuesto de la home (compound-reference.ts): rendimientos
   * mensuales del S&P 500 con dividendos (SPY ajustado, desde 1993), CAGR del S&P 500 y del Nasdaq-100 (QQQ desde 1999),
   * rendimiento promedio del bono a 10 años y la inflación promedio (CPI) desde 1993. En caché hasta que cambien los datos.
   */
  async getCompoundReference() {
    await this.ensureStrategyFresh();
    const hit = this.strategyCache.get('compound-ref');
    if (hit) return hit;
    const md = (t: string, from = '1993-01-01') => this.prisma.$queryRawUnsafe<Array<{ d: string; v: unknown }>>(
      `SELECT date::text AS d, COALESCE(adj_close, close) AS v FROM bt_market_data WHERE ticker = '${t}' AND date >= '${from}' ORDER BY date`,
    ).then((r) => r.filter((x) => x.v != null).map((x) => ({ d: x.d, v: Number(x.v) })));
    const [spy, dgs10, cpi] = await Promise.all([md('SPY'), md('DGS10'), md('CPIAUCSL')]);
    const S = await this.strategySeries();
    const qqq = S.dates.map((d, k) => ({ d, v: S.px.qqq[k] as number })).filter((p) => p.v != null && p.d >= '1999-03-10');
    const { months, returns } = monthlyReturns(spy);
    // Tabla de referencias por instrumento: CAGR de toda su historia, 10 y 5 años, y el CAGR de los 5 años siguientes
    // según el BHT del día de compra (barato < 50, medio 50–69, caro ≥ 70). TQQQ: sintético antes de 2010.
    const ext = await this.tqqqExtended();
    const spyBy = new Map(spy.map((p) => [p.d, p.v]));
    const inst = (px: Array<number | null>, synthUntil: string | null = null) => {
      const pts = S.dates.map((d, k) => ({ d, v: px[k] as number })).filter((p) => p.v != null);
      return { from: pts[0]?.d ?? null, all: windowCagr(pts, null), y10: windowCagr(pts, 10), y5: windowCagr(pts, 5), bht: bhtBandForward(S.dates, S.bht, px, 5), synthUntil };
    };
    const instruments = {
      spx: inst(S.dates.map((d) => spyBy.get(d) ?? null)),
      ndx: inst(S.px.qqq.map((v, k) => (S.dates[k] >= '1999-03-10' ? v : null))),
      tqqq: inst(ext.px.map((v, k) => (S.dates[k] >= '1999-03-10' ? v : null)), ext.realFrom),
    };
    // Estrategias del sitio (escaleras de venta y compra + red; TQQQ con el interruptor de volatilidad), mismas que
    // Drawdowns: CAGR desde el inicio de cada ruta y desde hace 10 y 5 años (empezando 100% invertido), contra mantener.
    // El S&P 500 aplica las operaciones de la ruta VOO a SPY con dividendos, igual que su fila de la tabla.
    const PV = await this.trancheSeries('voo'), PQ = await this.trancheSeries('qqq');
    const spyV = PV.s.dates.map((d) => spyBy.get(d) ?? null);
    const tq = PQ.s.tqqqExt ?? PQ.s.tqqq;
    const lastD = S.dates[S.dates.length - 1];
    const back = (y: number) => { const t = new Date(`${lastD}T00:00:00Z`); t.setUTCFullYear(t.getUTCFullYear() - y); return t.toISOString().slice(0, 10); };
    const sysStat = (r: SystemSince | null) => {
      if (!r) return null;
      const yrs = (Date.parse(r.today) - Date.parse(r.from)) / (365.25 * 864e5);
      const c = (pct: number) => (yrs > 0 ? ((1 + pct / 100) ** (1 / yrs) - 1) * 100 : null);
      return { from: r.from, cagr: c(r.system.pct), holdCagr: c(r.hold.pct), maxDd: r.system.maxDd.pct, holdMaxDd: r.hold.maxDd.pct };
    };
    const wins = (start: string, run: (d: string) => SystemSince | null) => ({ all: sysStat(run(start)), y10: sysStat(run(back(10))), y5: sysStat(run(back(5))) });
    const strategies = {
      spx: wins('1993-06-01', (d) => systemSince(PV, d, spyV, 'spx')),
      ndx: wins('1999-03-10', (d) => systemSince(PQ, d)),
      tqqq: tq ? wins('1999-03-10', (d) => systemSince(PQ, d, tq, 'tqqq', undefined, this.tqqqSwitch(PQ))) : null,
    };
    const out = {
      instruments, strategies,
      spx: { ...cagrOf(spy), source: 'SPY con dividendos reinvertidos', months, returns: returns.map((r) => Math.round(r * 1e6) / 1e6) },
      ndx: cagrOf(qqq),
      bond10y: { avg: meanOf(dgs10), from: dgs10[0]?.d ?? null },
      inflation: cagrOf(cpi),
    };
    this.strategyCache.set('compound-ref', out);
    return out;
  }

  /** Lo mismo como mapa fecha → precio (para la historia mensual y la tabla forward). */
  private async tqqqExtendedMap(): Promise<{ map: PriceMap; realFrom: string | null }> {
    const S = await this.strategySeries(), ext = await this.tqqqExtended();
    const map: PriceMap = new Map();
    S.dates.forEach((d, k) => { if (ext.px[k] != null) map.set(d, ext.px[k] as number); });
    return { map, realFrom: ext.realFrom };
  }

  /** Interruptor de volatilidad de TQQQ por día (sobre QQQ de la ruta), en caché con la serie preparada. */
  private switchDays(P: PreparedTranches): SwitchDay[] {
    const ck = 'tr:switch:qqq';
    const hit = this.strategyCache.get<{ P: PreparedTranches; days: SwitchDay[] }>(ck);
    if (hit && hit.P === P) return hit.days;
    const days = volSwitch(P.qqq, P.s.bht ?? []);
    this.strategyCache.set(ck, { P, days });
    return days;
  }
  private tqqqSwitch(P: PreparedTranches): SystemSwitch {
    return { frac: this.switchDays(P).map((d) => d.frac), park: P.qqq, parkName: 'QQQ' };
  }

  /** Compras (T0–T4) y ventas (V1–V5) de los tranches en una pasada cada una, para la gráfica de /indicators. */
  async getTrancheLadder(instrument: string) {
    const route: TrancheRoute = instrument === 'voo' || instrument === 'spx' ? 'voo' : 'qqq';
    await this.ensureStrategyFresh();
    const key = `tr:ladder:${route}`;
    const hit = this.strategyCache.get(key);
    if (hit) return hit;
    const P = await this.trancheSeries(route);
    const last = P.s.dates[P.s.dates.length - 1];
    const buys: BuyEvent[] = [], sells: SellEvent[] = [], nearDays: T1NearEvent[] = [], near0Days: T1NearEvent[] = [];
    computeTranches(P, last, 'half', { onFire: (e) => buys.push(e), onNear: (e) => nearDays.push(e), onT0Near: (e) => near0Days.push(e) });
    computeSellTranches(P, last, (e) => sells.push(e));
    // Cambios del interruptor de volatilidad de la estrategia TQQQ (solo ruta QQQ), para marcar sus periodos en QQQ.
    const switches = route === 'qqq' ? switchStateAt(P.s.dates, P.qqq, this.switchDays(P), P.s.dates.length - 1, P.s.bht ?? []).events : [];
    const out = { route, buys, sells, net: simulateReentry(P, NET_RULE).netEvents, near: t1NearStreaks(nearDays, P.s.dates), near0: t1NearStreaks(near0Days, P.s.dates), switches };
    this.strategyCache.set(key, out);
    return out;
  }

  /** Todas las ventas de la escalera (V1–V5) en una pasada, para marcarlas en la gráfica de /indicators. */
  async getSellLadderEvents(instrument: string) {
    const route: TrancheRoute = instrument === 'voo' || instrument === 'spx' ? 'voo' : 'qqq';
    await this.ensureStrategyFresh();
    const key = `tr:sellEvents:${route}`;
    const hit = this.strategyCache.get(key);
    if (hit) return hit;
    const P = await this.trancheSeries(route);
    const events: SellEvent[] = [];
    computeSellTranches(P, P.s.dates[P.s.dates.length - 1], (e) => events.push(e));
    const out = { route, events };
    this.strategyCache.set(key, out);
    return out;
  }

  // Vista Drawdowns: caída máxima por año y tramos de compra/venta con el BHT vs Hold completo.
  async getBhtDrawdowns(date: string, instrument: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return { error: 'date required (YYYY-MM-DD)' };
    const inst = (['spx', 'qqq', 'tqqq'].includes(instrument) ? instrument : 'spx') as StrategyInstrument;
    const key = `dd:${date}:${inst}`;
    await this.ensureStrategyFresh();
    const hit = this.strategyCache.get(key);
    if (hit) return hit;
    // TQQQ: antes de su inicio real (11-feb-2010), precios sintéticos (tqqq-synthetic.ts) para los episodios y el sistema.
    const S = await this.strategySeries();
    const ext = inst === 'tqqq' ? await this.tqqqExtended() : null;
    const series = ext ? { ...S, px: { ...S.px, tqqq: ext.px } } : S;
    const r = computeBhtDrawdowns(series, date, inst);
    if (!r) return { error: 'not found' };
    if (ext?.realFrom && r.date < ext.realFrom) (r as any).synthetic = { realFrom: ext.realFrom };
    // Sistema real desde la fecha (mismas escaleras que la gráfica y Tranches): S&P 500 → VOO; QQQ y TQQQ → señales de QQQ.
    // TQQQ: mismas operaciones (fechas, reglas y fracciones de la ruta QQQ) aplicadas al precio real de TQQQ.
    try {
      const P = await this.trancheSeries(inst === 'spx' ? 'voo' : 'qqq');
      if (inst === 'tqqq') {
        // Estrategia TQQQ: señales de QQQ + interruptor de volatilidad (tqqq-switch.ts); también sin él, para comparar.
        const tq = P.s.tqqqExt ?? P.s.tqqq;
        r.system = tq ? systemSince(P, date, tq, 'tqqq', undefined, this.tqqqSwitch(P)) : null;
        (r as any).systemNoSwitch = tq ? systemSince(P, date, tq, 'tqqq') : null;
      } else r.system = systemSince(P, date);
    } catch { r.system = null; }
    this.strategyCache.set(key, r);
    return r;
  }

  async getBhtForwardDetail(date: string) {
    if (!date) return { error: 'date required' };
    // Feriados: el BHT diario tiene el día (la gráfica lo dibuja) pero el mercado no abrió y no hay fila de detalle;
    // se muestra el detalle del último cierre (hasta 7 días antes), marcado con asOf.
    const req = new Date(date);
    const r = (await this.prisma.btBhtForward.findUnique({ where: { date: req } }))
      ?? (await this.prisma.btBhtForward.findFirst({ where: { date: { lt: req, gte: new Date(req.getTime() - 7 * 86400000) } }, orderBy: { date: 'desc' } }));
    if (!r) return { error: 'not found' };
    const asOf = r.date.toISOString().slice(0, 10) !== date ? r.date.toISOString().slice(0, 10) : null;
    const parts = (r.parts as any[]) ?? [];
    const numerator = parts.reduce((m, p) => m + Number(p.score) * Number(p.weight), 0);
    const denominator = parts.reduce((m, p) => m + Number(p.weight), 0);
    const th = await this.prisma.btThermoHistory.findUnique({ where: { date: r.date }, select: { bonus: true, bonusLabel: true, liqBonus: true, liqBonusLabel: true, oilBonus: true, oilBonusLabel: true, trendRegime: true, spxSma50: true, spxSma200: true } });
    // Insumos del trigger del bonus HY (valor, Δ1M, z y σ24) para transparentar el disparo en el hover.
    let bonusHy: number | null = null, bonusD1: number | null = null, bonusZ: number | null = null, bonusSigma: number | null = null, bonusFed: number | null = null;
    try {
      const iso = r.date.toISOString().slice(0, 10);
      const hyRows = await this.prisma.btMarketData.findMany({ where: { ticker: { in: [CREDIT_BASE, 'DFEDTARU'] }, date: { lte: r.date } }, orderBy: { date: 'desc' }, take: 2200 });
      // Mismo rezago de llegada que el termómetro (PUB_LAG_BDAYS): los insumos mostrados son los que usó el BHT.
      const hyMap: PriceMap = creditFromBaa(lagBusinessDays(new Map(hyRows.filter((x: any) => x.ticker === CREDIT_BASE).map((x: any) => [x.date.toISOString().slice(0, 10), Number(x.close)])), PUB_LAG_BDAYS[CREDIT_BASE]))!;
      const fedMap: PriceMap = new Map(hyRows.filter((x: any) => x.ticker === 'DFEDTARU').map((x: any) => [x.date.toISOString().slice(0, 10), Number(x.close)]));
      const hb = getHyBonus(hyMap, iso, fedMap);
      bonusHy = hb.hy; bonusD1 = hb.d1; bonusZ = hb.z; bonusFed = hb.fed;
      bonusSigma = getHySigma24(hyMap, iso);
    } catch {}
    // Insumos del bonus de liquidez M2/M0 para transparentar el disparo en el hover.
    let liqYoy: number | null = null, liqM0d3: number | null = null, liqDrop: number | null = null;
    try {
      const iso = r.date.toISOString().slice(0, 10);
      const liqRows = await this.prisma.btMarketData.findMany({ where: { ticker: { in: ['M2SL', 'BOGMBASE', 'CPIAUCSL'] }, date: { lte: r.date } }, orderBy: { date: 'desc' }, take: 600 });
      const m2Map: PriceMap = new Map(liqRows.filter((x: any) => x.ticker === 'M2SL').map((x: any) => [x.date.toISOString().slice(0, 10), Number(x.close)]));
      const m0Map: PriceMap = new Map(liqRows.filter((x: any) => x.ticker === 'BOGMBASE').map((x: any) => [x.date.toISOString().slice(0, 10), Number(x.close)]));
      const cpiMap: PriceMap = new Map(liqRows.filter((x: any) => x.ticker === 'CPIAUCSL').map((x: any) => [x.date.toISOString().slice(0, 10), Number(x.close)]));
      // Desde su publicación real (como el termómetro).
      const rk = releaseKeyedMaps(liqRows.map((x: any) => ({ ticker: x.ticker, d: x.date.toISOString().slice(0, 10), close: Number(x.close), rel: x.createdAt?.toISOString().slice(0, 10) ?? null })));
      const lb = getLiqBonus(asOfRelease(rk.M2SL, iso) ?? lagSeries(m2Map, PUB_LAG_DAYS.M2SL), asOfRelease(rk.BOGMBASE, iso) ?? lagSeries(m0Map, PUB_LAG_DAYS.BOGMBASE), iso, asOfRelease(rk.CPIAUCSL, iso) ?? lagSeries(cpiMap, PUB_LAG_DAYS.CPIAUCSL));
      liqYoy = lb.yoy; liqM0d3 = lb.m0d3; liqDrop = lb.drop;
    } catch {}
    // Insumos del bonus de petróleo WTI (precio y ratio vs SMA36M) para el hover.
    let oilPrice: number | null = null, oilRatio: number | null = null;
    try {
      const iso = r.date.toISOString().slice(0, 10);
      const oilRows = await this.prisma.btMarketData.findMany({ where: { ticker: { in: ['DCOILWTICO', PROVISIONAL_OF.DCOILWTICO] }, date: { lte: r.date } }, orderBy: { date: 'desc' }, take: 1400 });
      const oilOf = (t: string): PriceMap => new Map(oilRows.filter((x: any) => x.ticker === t).map((x: any) => [x.date.toISOString().slice(0, 10), Number(x.close)]));
      const oilMap = withProvisional(oilOf('DCOILWTICO'), oilOf(PROVISIONAL_OF.DCOILWTICO));
      const ob = getOilBonus(oilMap, iso);
      oilPrice = ob.price; oilRatio = ob.ratio;
    } catch {}
    const qqqRow = await this.prisma.btMarketData.findFirst({ where: { ticker: 'QQQ', date: { lte: r.date } }, orderBy: { date: 'desc' }, select: { close: true } }).catch(() => null);
    const qqqClose = qqqRow ? Number(qqqRow.close) : null;
    // Tabla de cotizaciones del encabezado: precio, cambio diario y % desde el máximo (regla 5 años) por instrumento.
    let quotes: Record<'spx' | 'qqq' | 'tqqq', ReturnType<typeof dayQuote>> | null = null;
    let tqqqSynth: number | null = null;
    try {
      await this.ensureStrategyFresh();
      const S = await this.strategySeries();
      const D = S.dates.indexOf(r.date.toISOString().slice(0, 10));
      if (D >= 0) {
        const qqq = dayQuote(S.dates, S.px.qqq, D);
        // TQQQ antes de su inicio real: sintético y marcado (desde 2010 sigue con el real, como antes).
        const ext = await this.tqqqExtended();
        const synth = !!ext.realFrom && S.dates[D] < ext.realFrom;
        const tq = dayQuote(S.dates, synth ? ext.px : S.px.tqqq, D, undefined, qqq?.bottomDate ?? null);
        quotes = { spx: dayQuote(S.dates, S.px.spx, D), qqq, tqqq: tq && synth ? { ...tq, synthetic: true } as any : tq };
        if (synth && tq) tqqqSynth = tq.price;
      }
    } catch {}
    return {
      date: r.date.toISOString().slice(0, 10), asOf, value: r.bhtValue, numerator, denominator, coverage: parts.length,
      // Cierres del día para el encabezado del hover: S&P 500, QQQ (Nasdaq-100, misma serie que la gráfica de /indicators) y TQQQ.
      prices: { spx: r.spx ?? null, qqq: qqqClose, tqqq: r.tqqq ?? tqqqSynth, ...(tqqqSynth != null && r.tqqq == null ? { tqqqSynthetic: true } : {}) },
      quotes,
      // Régimen tendencial del S&P 500 ese día (cierre vs SMA 50/200).
      trend: th?.trendRegime ? { regime: th.trendRegime, sma50: th.spxSma50, sma200: th.spxSma200, close: r.spx ?? null } : null,
      bonus: th?.bonus ?? 0, bonusLabel: th?.bonusLabel ?? null, bonusHy, bonusD1, bonusZ, bonusSigma, bonusFed,
      liqBonus: (th as any)?.liqBonus ?? 0, liqBonusLabel: (th as any)?.liqBonusLabel ?? null, liqYoy, liqM0d3, liqDrop,
      oilBonus: (th as any)?.oilBonus ?? 0, oilBonusLabel: (th as any)?.oilBonusLabel ?? null, oilPrice, oilRatio,
      parts: parts.map((p) => ({ key: p.key, value: p.value, score: p.score, weight: p.weight, aporte: denominator ? (p.score * p.weight) / denominator : null })),
    };
  }

  async getShillerDaily(from?: string, to?: string) {
    const date: { gte?: Date; lte?: Date } = {};
    if (from) date.gte = new Date(from);
    if (to) date.lte = new Date(to);
    const rows = await this.prisma.btShillerDaily.findMany({
      where: from || to ? { date } : undefined,
      orderBy: { date: 'asc' },
    });
    if (!rows.length) {
      this.logger.warn('bt_shiller_daily vacía: corre `npx ts-node prisma/sync-shiller-daily.ts` (CSV de BackTesting)');
      return [];
    }
    // Sin fines de semana: el mercado no opera y el BHT no se calcula esos días.
    return rows.map(toShillerApiRow).filter((r) => isTradingDayIso(r.date)).slice(0, 20000);
  }
}
