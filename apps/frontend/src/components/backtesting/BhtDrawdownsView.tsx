'use client';
// Vista "Drawdowns" del popover del BHT. Se carga con next/dynamic (su código se descarga solo al pulsar el botón)
// y pide el cálculo al backend bajo demanda; los resultados quedan en memoria por (fecha, instrumento).
// 1) Caída máxima del instrumento en cada año posterior a la fecha. 2) El sistema BuyHoldTime desde esa fecha (las
// mismas escaleras de la gráfica y de la pestaña Tranches) contra Hold. 3) Desde la compra hasta hoy.
import { useEffect, useState } from 'react';
import { getApiBase } from '@/lib/apiBase';
import { bhtBand, capeScoreColor } from './bhtBands';
import { TOKENS } from '@/lib/designTokens';
import { BUY_STYLE, NET_COLOR, SELL_COLOR } from '@/lib/valuationChart';
import { cagrFromTotal, yearsBetween } from '@/lib/cagr';

type Instrument = 'spx' | 'qqq' | 'tqqq';
type MaxDd = { pct: number; peakDate: string | null; troughDate: string | null };
type PricePoint = { date: string; price: number; bht: number | null };
type Result = {
  date: string; bht: number;
  base: { price: number | null; today: string; todayPrice: number | null };
  episodes: Array<{ peakDate: string; peakPrice: number; peakBht: number | null; peakVsBasePct: number; troughDate: string; troughPrice: number; troughBht: number | null; vsBasePct: number; ddPct: number; recoveryDate: string | null; daysToTrough: number; daysToRecovery: number | null }>;
  minDd: number;
  sinceBuy?: {
    maxDd: { pct: number; nominal: number; vsBasePct: number; peak: PricePoint; trough: PricePoint } | null;
    maxPeak: (PricePoint & { pct: number; nominal: number }) | null;
  };
  hold: { pct: number | null; maxDd: MaxDd | null };
  /** Sistema real desde la fecha (escaleras V1–V5, T0–T4 y red; las mismas de la gráfica y de Tranches). */
  system?: SystemRun | null;
  /** TQQQ: el mismo sistema sin el interruptor de volatilidad, para comparar. */
  systemNoSwitch?: SystemRun | null;
  /** TQQQ con fecha anterior a su inicio real: precios sintéticos hasta realFrom. */
  synthetic?: { realFrom: string } | null;
};
type SystemRun = {
  route: 'voo' | 'qqq'; instrument?: string; from: string; today: string; basePrice?: number; baseBht?: number | null;
  system: { pct: number; maxDd: MaxDd; cashPct: number };
  hold: { pct: number; maxDd: MaxDd };
  /** kind 'switch' = cambio del interruptor de volatilidad de TQQQ; inst = instrumento operado si no es el de la fila (QQQ). */
  trades: Array<{ date: string; kind: 'sell' | 'buy' | 'net' | 'switch'; id: string; price: number; bht?: number | null; vsBasePct: number; pctOfPortfolio: number; cashPctAfter: number; inst?: string }>;
  /** Con interruptor: % del periodo con la parte invertida en QQQ, estado de hoy y número de cambios. */
  switch?: { offPct: number; onToday: boolean; fracToday?: number; changes: number; startOn?: boolean; startFrac?: number };
};
/** Color del interruptor de volatilidad (igual que su aviso). */
const SWITCH_COLOR = '#d946ef';

const cache = new Map<string, Promise<Result | null>>();
function fetchDrawdowns(date: string, inst: Instrument) {
  const key = `${date}:${inst}`;
  if (!cache.has(key)) {
    cache.set(key, fetch(`${getApiBase()}/api/backtesting/bht-drawdowns?date=${date}&instrument=${inst}`)
      .then((r) => (r.ok ? r.json() : null)).then((j) => (j && !j.error ? (j as Result) : null))
      .catch(() => { cache.delete(key); return null; }));
  }
  return cache.get(key)!;
}

const INST: Record<Instrument, string> = { spx: 'S&P 500', qqq: 'QQQ (Nasdaq-100)', tqqq: 'TQQQ' };
const money = (v: number | null) => (v == null ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
// Redondea antes del signo: un residuo como -1e-14 se muestra 0.0% y no -0.0%.
const pctTxt = (v: number | null, d = 1) => {
  if (v == null) return '—';
  const r = Number(v.toFixed(d)) || 0;
  return `${r > 0 ? '+' : ''}${r.toFixed(d)}%`;
};
const pctCls = (v: number | null) => (v == null ? 'text-slate-500' : v >= 0 ? 'text-favorable-300' : 'text-risk-300');

const T = {
  es: {
    sinceTitle: 'Desde la compra hasta hoy', sinceDd: 'Caída máxima', sincePeak: 'Pico máximo', from: 'desde el pico del', noDd: 'Sin caídas: el precio no bajó de su máximo.', noPeak: 'Sin datos posteriores a la compra.',
    entry: 'Entrada', entryNote: 'compra inicial · 100% invertido',
    ddTitleCol: 'Caída del pico al valle', ddTitle: 'Episodios de caída desde la fecha', ddNote: 'Cada caída de {min}% o más desde un pico hasta su valle; termina al recuperar ese pico, así que no se traslapan. «vs compra» = cambio contra el precio de entrada; «Caída» = del pico al valle.', recovered: 'Recuperó', ongoing: 'en curso', months: 'm', noEpisodes: 'Sin caídas de {min}% o más desde esta fecha.', epNum: '#',
    peak: 'Pico', trough: 'Valle', dd: 'Caída', vsBase: 'vs compra', base: 'Compra',
    trTitle: 'Sistema BuyHoldTime desde esta fecha', trRules: 'Parte 100% invertido. Mismas escaleras que la gráfica y la pestaña Tranches: vende con V1–V5 y recompra con T0–T4 y la red de seguridad (R). Sin comisiones ni intereses del efectivo.', trTqqq: 'Estrategia TQQQ: las escaleras deciden con QQQ (mismas fechas y fracciones; con indicadores propios de TQQQ no mejoran) y se agrega un interruptor de volatilidad: cuando la volatilidad de 20 días de QQQ supera 30% anual, la parte invertida pasa de TQQQ a QQQ, y regresa cuando baja de 25% (el 3× pierde más con volatilidad alta). Backtest 1999–2026 (TQQQ sintético antes de 2010): caída máxima −78% → −64% con rendimiento similar; ~1 cambio al año.', sigQqq: 'señales de QQQ + interruptor de volatilidad', switchOp: 'Interruptor', startQqq: 'el interruptor estaba apagado: entra en QQQ', startHalf: 'interruptor apagado con BHT < 15: entra mitad TQQQ / mitad QQQ', cheapNote: 'Excepción: con el interruptor apagado y BHT < 15, mitad TQQQ / mitad QQQ hasta que se encienda (CAGR 1999–2026 36.7% → 37.9%, caída máx. −64% → −68%). Con cuidado: en 2009 habría entrado el 20-ene y TQQQ cayó otro 25.9% (la mezcla 16.9%) hasta el piso del 9-mar.', noSwitch: 'Sistema sin interruptor', inQqq: 'en QQQ', offPct: 'del periodo en QQQ', changes: 'cambios', nowIn: 'hoy en', noTqqq: 'TQQQ cotiza desde el 11-feb-2010: elige una fecha posterior para simular el sistema en TQQQ.', synth: (d: string) => `TQQQ sintético hasta el ${d} (cotiza desde entonces): 3× el rendimiento diario del índice Nasdaq-100 menos el financiamiento (a la tasa de 3 meses) y la comisión de 0.95%; error de seguimiento ~3.5% anual contra el real. Ilustrativo: precios, caídas y el sistema antes de esa fecha son una simulación.`, sysName: 'Sistema', holdName: 'Hold', pctPort: '% cartera', cashAfter: 'Efectivo después', cashToday: 'Efectivo hoy', cagr: 'CAGR', cagrTitle: 'Rendimiento anual compuesto (solo con 1 año o más)', short: '< 1 año', yrs: 'años', pp: 'pp', route: 'ruta',
    op: 'Operación', sell: 'Venta', buy: 'Compra', level: 'Nivel', date: 'Fecha', bht: 'BHT', bhtTitle: 'BHT del día anterior → BHT del día de la operación', price: 'Precio', invested: 'Invertido',
    none: 'Sin operaciones desde esta fecha: sigue 100% invertido.',
    vsHold: 'Sistema vs Hold',
    hold: 'Hold completo', toToday: 'a hoy', maxDd: 'Caída máx.',
    loading: 'Calculando…', error: 'No se pudo calcular.', note: 'Simulación histórica sin comisiones ni impuestos. No es una recomendación de inversión.',
  },
  en: {
    sinceTitle: 'From the purchase until today', sinceDd: 'Maximum drawdown', sincePeak: 'Maximum peak', from: 'from the peak on', noDd: 'No drawdown: the price never fell below its high.', noPeak: 'No data after the purchase.',
    entry: 'Entry', entryNote: 'initial buy · 100% invested',
    ddTitleCol: 'Drop from peak to trough', ddTitle: 'Drawdown episodes since the date', ddNote: 'Every drop of {min}% or more from a peak to its trough; it ends when that peak is regained, so they do not overlap. “vs buy” = change against the entry price; “Drawdown” = peak to trough.', recovered: 'Recovered', ongoing: 'ongoing', months: 'mo', noEpisodes: 'No drops of {min}% or more since this date.', epNum: '#',
    peak: 'Peak', trough: 'Trough', dd: 'Drawdown', vsBase: 'vs buy', base: 'Buy',
    trTitle: 'BuyHoldTime system since this date', trRules: 'Starts 100% invested. Same ladders as the chart and the Tranches tab: sells with V1–V5 and buys back with T0–T4 and the safety net (R). No fees, cash earns nothing.', trTqqq: 'TQQQ strategy: the ladders decide with QQQ (same dates and fractions; TQQQ\'s own indicators do not improve them) plus a volatility switch: when QQQ\'s 20-day volatility rises above 30% a year, the invested part moves from TQQQ to QQQ, and returns when it falls below 25% (the 3× loses more in high volatility). Backtest 1999–2026 (synthetic TQQQ before 2010): max drawdown −78% → −64% with a similar return; ~1 switch a year.', sigQqq: 'QQQ signals + volatility switch', switchOp: 'Switch', startQqq: 'the switch was off: it enters QQQ', startHalf: 'switch off with BHT < 15: it enters half TQQQ / half QQQ', cheapNote: 'Exception: with the switch off and BHT < 15, half TQQQ / half QQQ until it turns on (CAGR 1999–2026 36.7% → 37.9%, max drawdown −64% → −68%). Careful: in 2009 it would have entered on 20-Jan and TQQQ fell another 25.9% (the mix 16.9%) until the 9-Mar low.', noSwitch: 'System without switch', inQqq: 'in QQQ', offPct: 'of the period in QQQ', changes: 'switches', nowIn: 'today in', noTqqq: 'TQQQ trades since 11-Feb-2010: pick a later date to simulate the system on TQQQ.', synth: (d: string) => `Synthetic TQQQ until ${d} (it trades since then): 3× the Nasdaq-100 index daily return minus financing (at the 3-month rate) and the 0.95% fee; ~3.5% annual tracking error against the real fund. Illustrative: prices, drawdowns and the system before that date are a simulation.`, sysName: 'System', holdName: 'Hold', pctPort: '% portfolio', cashAfter: 'Cash after', cashToday: 'Cash today', cagr: 'CAGR', cagrTitle: 'Compound annual return (only with 1 year or more)', short: '< 1 year', yrs: 'years', pp: 'pp', route: 'route',
    op: 'Trade', sell: 'Sell', buy: 'Buy', level: 'Level', date: 'Date', bht: 'BHT', bhtTitle: 'BHT the day before → BHT on the trade day', price: 'Price', invested: 'Invested',
    none: 'No trades since this date: still 100% invested.',
    vsHold: 'System vs Hold',
    hold: 'Full hold', toToday: 'to today', maxDd: 'Max drawdown',
    loading: 'Computing…', error: 'Could not compute.', note: 'Historical simulation without fees or taxes. Not investment advice.',
  },
};

export default function BhtDrawdownsView({ date, locale }: { date: string; locale: string }) {
  const t = T[locale === 'es' ? 'es' : 'en'];
  const [inst, setInst] = useState<Instrument>('spx');
  const [state, setState] = useState<{ key: string; data: Result | null } | null>(null);
  const key = `${date}:${inst}`;
  useEffect(() => {
    let alive = true;
    fetchDrawdowns(date, inst).then((data) => { if (alive) setState({ key, data }); });
    return () => { alive = false; };
  }, [date, inst, key]);
  // Mientras carga otro instrumento se muestra el resultado anterior atenuado (el popup no se encoge).
  const fresh = state?.key === key;
  const r = fresh ? state!.data : state?.data ?? undefined;
  const ddCell = (m: MaxDd | null) => m == null ? '—' : <><span className={`font-bold ${pctCls(m.pct)}`}>{pctTxt(m.pct)}</span>{m.troughDate && <span className="text-slate-500"> ({m.peakDate} → {m.troughDate})</span>}</>;

  // Color de cada operación igual que su marca en la gráfica.
  const tradeColor = (kind: string, id: string) => {
    if (kind === 'sell') return id.endsWith('·C') ? TOKENS.risk : SELL_COLOR[id.slice(0, 2) as keyof typeof SELL_COLOR] ?? TOKENS.elevated;
    if (kind === 'switch') return SWITCH_COLOR;
    if (kind === 'buy') return BUY_STYLE[id.slice(0, 2) as keyof typeof BUY_STYLE]?.color ?? TOKENS.favorable;
    return NET_COLOR[id.split('·')[1] ?? ''] ?? TOKENS.favorable;
  };
  const bhtCell = (b?: number | null) => <td className="text-right font-bold" style={b != null ? { color: capeScoreColor(b) } : undefined}>{b != null ? b.toFixed(1) : '—'}</td>;
  const routeName = (rt: string) => (rt === 'voo' ? 'VOO · S&P 500' : rt === 'tqqq' ? 'TQQQ' : 'QQQ');

  return (
    <div className="mt-2 pt-1.5 border-t border-slate-800 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950/60 p-0.5">
          {(Object.keys(INST) as Instrument[]).map((k) => (
            <button key={k} type="button" onClick={() => setInst(k)}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition ${inst === k ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}>{INST[k]}</button>
          ))}
        </div>
        {r && <span className="font-mono text-[11px] text-slate-400">{t.base} {money(r.base.price)} ({r.date}) · BHT <span className="font-bold" style={{ color: capeScoreColor(r.bht) }}>{r.bht.toFixed(1)}</span></span>}
      </div>

      {r === undefined ? <div className="font-mono text-slate-500">{t.loading}</div> : r === null ? <div className="font-mono text-risk-300">{t.error}</div> : (
        <div className={`space-y-2 transition-opacity ${fresh ? '' : 'opacity-50'}`}>
          {r.synthetic && <div className="rounded-md border border-violet-400/40 bg-violet-400/10 px-2 py-1 text-[10px] leading-snug text-violet-200">◇ {t.synth(r.synthetic.realFrom)}</div>}
          {r.sinceBuy && (
            <div>
              <div className="text-[11px] font-semibold text-slate-100 mb-1">{t.sinceTitle} · {INST[inst]}</div>
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <div className="rounded-lg border border-risk-500/30 bg-risk-500/5 p-2">
                  <div className="text-[9px] uppercase tracking-wide text-slate-500">{t.sinceDd}</div>
                  {r.sinceBuy.maxDd ? (
                    <>
                      <div className="mt-0.5"><span className="text-base font-bold text-risk-300">{pctTxt(r.sinceBuy.maxDd.pct)}</span> <span className="text-risk-300">({money(r.sinceBuy.maxDd.nominal)})</span></div>
                      <div className="text-slate-300">{r.sinceBuy.maxDd.trough.date} · {money(r.sinceBuy.maxDd.trough.price)}{r.sinceBuy.maxDd.trough.bht != null && <> · BHT <span className="font-bold" style={{ color: capeScoreColor(r.sinceBuy.maxDd.trough.bht) }}>{r.sinceBuy.maxDd.trough.bht.toFixed(1)}</span></>}</div>
                      <div className="text-slate-500">{t.from} {r.sinceBuy.maxDd.peak.date} ({money(r.sinceBuy.maxDd.peak.price)}{r.sinceBuy.maxDd.peak.bht != null ? `, BHT ${r.sinceBuy.maxDd.peak.bht.toFixed(1)}` : ''}) · {t.vsBase} <span className={pctCls(r.sinceBuy.maxDd.vsBasePct)}>{pctTxt(r.sinceBuy.maxDd.vsBasePct)}</span></div>
                    </>
                  ) : <div className="mt-0.5 text-slate-400">{t.noDd}</div>}
                </div>
                <div className="rounded-lg border border-favorable-500/30 bg-favorable-500/5 p-2">
                  <div className="text-[9px] uppercase tracking-wide text-slate-500">{t.sincePeak}</div>
                  {r.sinceBuy.maxPeak ? (
                    <>
                      <div className="mt-0.5"><span className={`text-base font-bold ${pctCls(r.sinceBuy.maxPeak.pct)}`}>{pctTxt(r.sinceBuy.maxPeak.pct)}</span> <span className={pctCls(r.sinceBuy.maxPeak.nominal)}>({r.sinceBuy.maxPeak.nominal > 0 ? '+' : ''}{money(r.sinceBuy.maxPeak.nominal)})</span></div>
                      <div className="text-slate-300">{r.sinceBuy.maxPeak.date} · {money(r.sinceBuy.maxPeak.price)}{r.sinceBuy.maxPeak.bht != null && <> · BHT <span className="font-bold" style={{ color: capeScoreColor(r.sinceBuy.maxPeak.bht) }}>{r.sinceBuy.maxPeak.bht.toFixed(1)}</span></>}</div>
                      <div className="text-slate-500">{t.base} {money(r.base.price)} ({r.date})</div>
                    </>
                  ) : <div className="mt-0.5 text-slate-400">{t.noPeak}</div>}
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="text-[11px] font-semibold text-slate-100">{t.ddTitle} · {INST[inst]}</div>
            <div className="text-[10px] text-slate-500 mb-1">{t.ddNote.replace('{min}', String(r.minDd))}</div>
            <div className="max-h-64 overflow-y-auto">
            <table className="w-full font-mono text-[11px]">
              <thead className="text-[9px] uppercase tracking-wide text-slate-500 sticky top-0 bg-slate-900">
                <tr className="border-b border-slate-700/70">
                  <th className="text-left font-normal py-0.5">{t.epNum}</th>
                  <th className="text-right font-normal">{t.peak}</th><th className="text-right font-normal">{t.bht}</th><th className="text-right font-normal">{t.price}</th><th className="text-right font-normal">{t.vsBase}</th>
                  <th className="text-right font-normal">{t.trough}</th><th className="text-right font-normal">{t.bht}</th><th className="text-right font-normal">{t.price}</th><th className="text-right font-normal">{t.vsBase}</th>
                  <th className="text-right font-normal" title={t.ddTitleCol}>{t.dd}</th>
                  <th className="text-right font-normal">{t.recovered}</th>
                </tr>
              </thead>
              <tbody>
                {r.base.price != null && (
                  <tr className="border-b border-slate-800/60 bg-slate-800/30">
                    <td className="py-[1px] font-semibold text-favorable-300">{t.entry}</td>
                    <td className="text-right text-slate-300">{r.date}</td>
                    <td className="text-right font-bold" style={{ color: capeScoreColor(r.bht) }}>{r.bht.toFixed(1)}</td>
                    <td className="text-right text-slate-100">{money(r.base.price)}</td>
                    <td className="text-right text-slate-400">{pctTxt(0)}</td>
                    <td colSpan={6} className="text-right text-slate-500">{t.entryNote}</td>
                  </tr>
                )}
                {r.episodes.length === 0 && r.base.price != null && (
                  <tr><td colSpan={11} className="py-0.5 text-slate-500">{t.noEpisodes.replace('{min}', String(r.minDd))}</td></tr>
                )}
                {r.episodes.map((e, k) => (
                  <tr key={e.peakDate} className="border-b border-slate-800/60" title={`${e.peakDate} → ${e.troughDate}: ${e.daysToTrough} d`}>
                    <td className="py-[1px] text-slate-400">{k + 1}</td>
                    <td className="text-right text-slate-400">{e.peakDate}</td>
                    {bhtCell(e.peakBht)}
                    <td className="text-right text-slate-300">{money(e.peakPrice)}</td>
                    <td className={`text-right ${pctCls(e.peakVsBasePct)}`}>{pctTxt(e.peakVsBasePct)}</td>
                    <td className="text-right text-slate-300">{e.troughDate}</td>
                    {bhtCell(e.troughBht)}
                    <td className="text-right text-slate-100">{money(e.troughPrice)}</td>
                    <td className={`text-right ${pctCls(e.vsBasePct)}`}>{pctTxt(e.vsBasePct)}</td>
                    <td className="text-right font-bold text-risk-300">{pctTxt(e.ddPct)}</td>
                    <td className="text-right text-slate-400">{e.recoveryDate ? <>{e.recoveryDate} <span className="text-slate-600">({Math.round((e.daysToRecovery ?? 0) / 30.44)}{t.months})</span></> : <span className="text-caution-300">{t.ongoing}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>

          {!r.system && inst === 'tqqq' && <div className="text-[11px] text-slate-400">{t.noTqqq}</div>}
          {r.system && (() => {
            const sy = r.system;
            // CAGR del sistema y de Hold en el mismo plazo (fecha consultada → hoy).
            const yrs = yearsBetween(sy.from, sy.today);
            const cS = cagrFromTotal(sy.system.pct, yrs), cH = cagrFromTotal(sy.hold.pct, yrs);
            const cagrCell = (v: number | null) => <td className={`text-right font-bold ${pctCls(v)}`} title={t.cagrTitle}>{v != null ? pctTxt(v) : <span className="font-normal text-slate-500">{t.short}</span>}</td>;
            return (
              <div>
                <div className="text-[11px] font-semibold text-slate-100">{t.trTitle} · {sy.instrument === 'tqqq' ? <>TQQQ · {t.sigQqq}</> : <>{t.route} {routeName(sy.route)}</>}</div>
                <div className="text-[10px] text-slate-500 mb-1">{t.trRules}{sy.instrument === 'tqqq' && <> {t.trTqqq} <span className="text-caution-300">⚠ {t.cheapNote}</span></>}</div>
                {sy.trades.length === 0 && <div className="text-[11px] text-slate-400">{t.none}</div>}
                {(sy.trades.length > 0 || sy.basePrice != null) && (
                  <div className="max-h-48 overflow-y-auto">
                    <table className="w-full font-mono text-[11px]">
                      <thead className="text-[9px] uppercase tracking-wide text-slate-500 sticky top-0 bg-slate-900">
                        <tr className="border-b border-slate-700/70">
                          <th className="text-left font-normal py-0.5">{t.op}</th><th className="text-right font-normal">{t.date}</th>
                          <th className="text-right font-normal">{t.bht}</th><th className="text-right font-normal">{t.price}</th><th className="text-right font-normal">{t.vsBase}</th>
                          <th className="text-right font-normal">{t.pctPort}</th><th className="text-right font-normal">{t.cashAfter}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sy.basePrice != null && (
                          <tr className="border-b border-slate-800/60 bg-slate-800/30">
                            <td className="py-[1px] font-semibold text-favorable-300">{t.entry}</td>
                            <td className="text-right text-slate-300">{sy.from}</td>
                            {bhtCell(sy.baseBht)}
                            <td className="text-right text-slate-100">{money(sy.basePrice)}</td>
                            <td className="text-right text-slate-400">{pctTxt(0)}</td>
                            <td className="text-right text-slate-300">100%{sy.switch?.startOn === false && <span className="text-[10px]" style={{ color: SWITCH_COLOR }}> · {(sy.switch.startFrac ?? 0) > 0 ? t.startHalf : t.startQqq}</span>}</td>
                            <td className="text-right text-slate-400">0%</td>
                          </tr>
                        )}
                        {sy.trades.map((tr, k) => (
                          <tr key={k} className="border-b border-slate-800/60">
                            <td className="py-[1px] font-semibold">{tr.kind === 'switch'
                              ? <><span style={{ color: SWITCH_COLOR }}>{t.switchOp}</span> <b style={{ color: SWITCH_COLOR }}>{tr.id}</b></>
                              : <><span className={tr.kind === 'sell' ? 'text-elevated-300' : 'text-favorable-300'}>{tr.kind === 'sell' ? t.sell : t.buy}</span> <b style={{ color: tradeColor(tr.kind, tr.id) }}>{tr.id.split('·')[0]}{tr.id.endsWith('·C') ? '·C' : tr.id.endsWith('·r') ? '·r' : ''}</b>{tr.inst && <span className="text-slate-500 font-normal"> {t.inQqq}</span>}</>}</td>
                            <td className="text-right text-slate-300">{tr.date}</td>
                            {bhtCell(tr.bht)}
                            <td className="text-right text-slate-100">{money(tr.price)}{tr.inst && <span className="text-slate-500"> {tr.inst}</span>}</td>
                            <td className={`text-right ${pctCls(tr.vsBasePct)}`}>{pctTxt(tr.vsBasePct)}</td>
                            <td className="text-right text-slate-300">{tr.pctOfPortfolio.toFixed(0)}%</td>
                            <td className="text-right text-slate-400">{tr.cashPctAfter.toFixed(0)}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <table className="w-full mt-1.5 font-mono text-[11px]">
                  <thead className="text-[9px] uppercase tracking-wide text-slate-500">
                    <tr className="border-b border-slate-700/70">
                      <th className="text-left font-normal py-0.5" />
                      <th className="text-right font-normal">{t.toToday} ({sy.today} · {yrs.toFixed(1)} {t.yrs})</th>
                      <th className="text-right font-normal" title={t.cagrTitle}>{t.cagr}</th>
                      <th className="text-right font-normal">{t.maxDd}</th>
                      <th className="text-right font-normal">{t.cashToday}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-800/60">
                      <td className="py-[1px] text-slate-300">{t.holdName} {routeName(sy.instrument ?? sy.route)}</td>
                      <td className={`text-right font-bold ${pctCls(sy.hold.pct)}`}>{pctTxt(sy.hold.pct)}</td>
                      {cagrCell(cH)}
                      <td className="text-right">{ddCell(sy.hold.maxDd)}</td>
                      <td className="text-right text-slate-400">0%</td>
                    </tr>
                    {r.systemNoSwitch && (() => {
                      const ns = r.systemNoSwitch;
                      return (
                        <tr className="border-b border-slate-800/60">
                          <td className="py-[1px] text-slate-400">{t.noSwitch}</td>
                          <td className={`text-right ${pctCls(ns.system.pct)}`}>{pctTxt(ns.system.pct)}</td>
                          {cagrCell(cagrFromTotal(ns.system.pct, yrs))}
                          <td className="text-right">{ddCell(ns.system.maxDd)}</td>
                          <td className="text-right text-slate-400">{ns.system.cashPct.toFixed(0)}%</td>
                        </tr>
                      );
                    })()}
                    <tr className="border-b border-slate-800/60">
                      <td className="py-[1px] text-slate-300">{t.sysName}{sy.switch && <span className="text-slate-500"> · {t.nowIn} <b style={{ color: SWITCH_COLOR }}>{(sy.switch.fracToday ?? (sy.switch.onToday ? 1 : 0)) >= 1 ? 'TQQQ' : (sy.switch.fracToday ?? 0) > 0 ? '½ TQQQ · ½ QQQ' : 'QQQ'}</b> · {sy.switch.offPct.toFixed(0)}% {t.offPct} · {sy.switch.changes} {t.changes}</span>}</td>
                      <td className={`text-right font-bold ${pctCls(sy.system.pct)}`}>{pctTxt(sy.system.pct)}</td>
                      {cagrCell(cS)}
                      <td className="text-right">{ddCell(sy.system.maxDd)}</td>
                      <td className="text-right text-slate-400">{sy.system.cashPct.toFixed(0)}%</td>
                    </tr>
                    <tr>
                      <td className="py-[1px] text-slate-400">Δ {t.vsHold}</td>
                      <td className={`text-right font-bold ${pctCls(sy.system.pct - sy.hold.pct)}`}>{pctTxt(sy.system.pct - sy.hold.pct)}</td>
                      <td className={`text-right font-bold ${pctCls(cS != null && cH != null ? cS - cH : null)}`}>{cS != null && cH != null ? `${cS - cH >= 0 ? '+' : ''}${(cS - cH).toFixed(1)} ${t.pp}` : '—'}</td>
                      <td className="text-right"><span className={pctCls(sy.system.maxDd.pct - sy.hold.maxDd.pct)}>{pctTxt(sy.system.maxDd.pct - sy.hold.maxDd.pct)}</span></td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })()}
          <div className="text-[10px] text-slate-500">{t.note}</div>
        </div>
      )}
    </div>
  );
}
