import { Controller, Get, Post, Body, Query, Param, Res, UseGuards, Req, ForbiddenException } from '@nestjs/common';
import { maskResponse } from './band-only';
import { canServeSeries } from './licensed-series';
import { AdminOrApiKeyGuard } from '../auth/guards/admin-or-api-key.guard';
import { BacktestingService } from './backtesting.service';
import { ExternalThrottle, HeavyThrottle } from '../../config/rate-limit';
import { publicSource } from './public-source';

@Controller('api/backtesting')
export class BacktestingController {
  constructor(private svc: BacktestingService) {}

  @Get('strategies')
  getStrategies() { return this.svc.getStrategies(); }

  @Get('market-data')
  getMarketData(@Req() req: any, @Query('ticker') ticker: string, @Query('from') from?: string, @Query('to') to?: string) {
    if (!canServeSeries(ticker, req)) throw new ForbiddenException('Serie no disponible públicamente');
    return this.svc.getMarketData(ticker, from, to);
  }

  @Post('market-data/bulk')
  @UseGuards(AdminOrApiKeyGuard)
  upsertMarketData(@Body() body: { rows: any[] }) { return this.svc.upsertMarketData(body.rows); }

  @Post('strategies')
  @UseGuards(AdminOrApiKeyGuard)
  createStrategy(@Body() body: { code: string; name: string; description?: string; paramsSchema?: any }) {
    return this.svc.getOrCreateStrategy(body.code, body.name, body.description, body.paramsSchema);
  }

  @Get('start-dates')
  getStartDates() { return this.svc.getStartDates(); }

  @Get('runs')
  getRuns(@Query('strategyCode') strategyCode?: string, @Query('startDate') startDate?: string) { return this.svc.getRuns(strategyCode, startDate); }

  @Get('runs/grouped')
  getGrouped(@Query('startDate') startDate?: string) { return this.svc.getRunsGroupedByStrategy(startDate); }

  @Post('runs/run-and-seed')
  @UseGuards(AdminOrApiKeyGuard)
  runAndSeed(@Body() body: { strategyCode: string; startDate: string }) { return this.svc.runAndSeed(body.strategyCode, body.startDate); }

  @Post('runs/refresh-stream')
  @UseGuards(AdminOrApiKeyGuard)
  async refreshRunsStream(@Body() body: { strategyCodes: string[] }, @Res() res: any) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Content-Encoding', 'identity');
    res.flushHeaders?.();
    const codes = Array.isArray(body.strategyCodes) ? body.strategyCodes.filter(Boolean) : [];
    await this.svc.streamRefreshRuns(res, codes);
  }

  @Get('runs/:id/equity')
  getEquity(@Param('id') id: string) { return this.svc.getEquity(id); }

  @Get('runs/:id/trades')
  getTrades(@Param('id') id: string) { return this.svc.getTrades(id); }

  @Get('runs/:id/allocations')
  getAllocations(@Param('id') id: string) { return this.svc.getAllocations(id); }

  @Get('comparativa')
  getComparativa(@Query('runIds') runIds: string) { return this.svc.getComparativa(runIds.split(',')); }

  @Get('shiller-daily')
  @HeavyThrottle()
  getShillerDaily(@Query('from') from?: string, @Query('to') to?: string) { return this.svc.getShillerDaily(from, to); }

  @Get('thermo-history')
  @HeavyThrottle()
  getThermoHistory(@Query('from') from?: string, @Query('to') to?: string) { return this.svc.getThermoHistory(from, to); }

  // Historia mensual por componente del termómetro (cards de indicadores y popover del BHT; `to` = fecha final).
  @Get('thermo-parts-monthly')
  async getThermoPartsMonthly(@Query('months') months?: string, @Query('to') to?: string) { return maskResponse(await this.svc.getThermoPartsMonthly(months ? Number(months) : 12, to)); }

  @Get('bht-forward')
  @HeavyThrottle()
  getBhtForward(@Query('from') from?: string, @Query('to') to?: string) { return this.svc.getBhtForward(from, to); }

  // Termómetro de hoy con datos en vivo (BHT + bonus HY/LIQ/Oil). Fuente única para el frontend;
  // usa computeThermoDay, la misma función que guarda bt_thermo_history.
  @Get('thermo-live')
  async getThermoLive() { return maskResponse(await this.svc.getThermoLive()); }

  // Vista Estrategia del popover del BHT (window=all|5y: días del rango en los promedios).
  // Calculadora de interés compuesto (home): rendimientos mensuales reales del S&P 500 y referencias para los botones.
  @Get('compound-reference')
  getCompoundReference() { return this.svc.getCompoundReference(); }

  @Get('bht-strategy')
  getBhtStrategy(@Query('date') date: string, @Query('instrument') instrument: string, @Query('window') window: string) { return this.svc.getBhtStrategy(date, instrument, window); }

  // Vista Drawdowns del popover del BHT: caída máxima por año y tramos de compra y venta contra Hold completo.
  @Get('bht-drawdowns')
  getBhtDrawdowns(@Query('date') date: string, @Query('instrument') instrument: string) { return this.svc.getBhtDrawdowns(date, instrument); }

  // Módulo de Reentrada por Tranches: estado de los 5 tranches en esa fecha (instrument = voo | qqq | tqqq; TQQQ → QQQ).
  // Compras (T0–T4) y ventas (V1–V5) históricas de los tranches para la gráfica de /indicators.
  @Get('tranche-ladder')
  getTrancheLadder(@Query('instrument') instrument: string) { return this.svc.getTrancheLadder(instrument); }

  // Ventas históricas de la escalera (V1–V5) para la gráfica de /indicators.
  @Get('sell-ladder')
  getSellLadder(@Query('instrument') instrument: string) { return this.svc.getSellLadderEvents(instrument); }

  @Get('bht-tranches')
  getBhtTranches(@Query('date') date: string, @Query('instrument') instrument: string, @Query('sector') sector?: string) { return this.svc.getBhtTranches(date, instrument, sector); }

  @Get('bht-forward/detail')
  async getBhtForwardDetail(@Query('date') date: string) { return maskResponse(await this.svc.getBhtForwardDetail(date)); }

  @Get('market-data/live')
  @ExternalThrottle()
  async getLive(@Req() req: any, @Query('ticker') ticker: string) {
    if (!ticker) return { error: 'ticker required' };
    if (!canServeSeries(ticker, req)) throw new ForbiddenException('Serie no disponible públicamente');
    const r: any = await this.svc.getLivePrice(ticker);
    return r ? { ...r, source: publicSource(r.source) } : r;
  }

  @Post('runs')
  @UseGuards(AdminOrApiKeyGuard)
  saveRun(@Body() body: any) { return this.svc.saveBacktestRun(body); }
}
