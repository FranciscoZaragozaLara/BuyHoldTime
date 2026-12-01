'use client';
// Calculadora de interés compuesto (home y simulador de admin). Resultado en una frase, cuánto aportaste y cuánto generó
// el interés compuesto, botones de rendimiento con datos reales del sitio (/api/backtesting/compound-reference), valor
// en dinero de hoy, escenarios pesimista/optimista, hitos, el rango que dio la historia real del S&P 500 por mes de
// inicio y el desglose año por año. Cálculos en src/lib/compound.ts.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useLocale } from 'next-intl';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { getApiBase } from '@/lib/apiBase';
import { TOKENS } from '@/lib/designTokens';
import { fmtCompactMoney, fmtMoney, futureValue, growthByYear, historicalRange, milestones, realValue } from '@/lib/compound';

type Cagr = { cagr: number | null; from: string | null; to?: string | null };
type BandStat = { cagr: number | null; median: number | null; n: number };
type InstrumentRef = { from: string | null; all: Cagr; y10: Cagr; y5: Cagr; bht: { cheap: BandStat; mid: BandStat; expensive: BandStat }; synthUntil: string | null };
type SysStat = { from: string; cagr: number | null; holdCagr: number | null; maxDd: number; holdMaxDd: number } | null;
type StrategyRef = { all: SysStat; y10: SysStat; y5: SysStat } | null;
type Reference = {
  instruments?: { spx: InstrumentRef; ndx: InstrumentRef; tqqq: InstrumentRef };
  strategies?: { spx: StrategyRef; ndx: StrategyRef; tqqq: StrategyRef };
  spx: { cagr: number | null; from: string | null; months: string[]; returns: number[] };
  ndx: { cagr: number | null; from: string | null };
  bond10y: { avg: number | null; from: string | null };
  inflation: { cagr: number | null; from: string | null };
};
let refPromise: Promise<Reference | null> | null = null;
// Un fallo (backend reiniciando, error momentáneo) no se guarda: la siguiente llamada vuelve a pedir.
const loadReference = () => (refPromise ??= fetch(`${getApiBase()}/api/backtesting/compound-reference`)
  .then((r) => (r.ok ? r.json() : null)).catch(() => null)
  .then((v: Reference | null) => { if (!v) refPromise = null; return v; }));

const SCENARIO = 3; // puntos arriba y abajo para los escenarios
const C = { invested: '#64748b', gain: TOKENS.favorable, low: TOKENS.caution, high: TOKENS.accent, real: '#a78bfa' };

const T = {
  es: {
    title: 'Calculadora de interés compuesto', subtitle: 'Estima cuánto puede crecer tu inversión con aportes constantes y crecimiento compuesto.',
    presets: 'Rendimiento de referencia', spx: 'S&P 500', ndx: 'Nasdaq-100', bonds: 'Bono a 10 años', conservative: 'Conservador',
    since: (y: string) => `desde ${y}`, presetNote: 'Promedios históricos anuales: en el camino hubo años con caídas de 30–50%.',
    refError: 'No se pudieron cargar los rendimientos de referencia (S&P 500, Nasdaq-100, TQQQ y la historia real).', retry: 'Reintentar',
    tableTitle: 'Rendimiento anual (CAGR) que tuvieron · toca uno para usarlo', colHist: 'Historia', col10: '10 años', col5: '5 años',
    bhtCheap: 'BHT barato', bhtMid: 'BHT medio', bhtExp: 'BHT caro', bhtGroup: 'Si compraste con el BHT…', others: 'Otros:',
    stratRow: 'con estrategia BHT', stratRowTqqq: 'estrategia con interruptor', vsHold: (d: string) => `${d} pts vs mantener`,
    stratDd: (a: string, b: string) => `Caída máx. ${a} vs ${b} manteniendo · vende con el BHT alto y recompra en las caídas`,
    stratNote: 'Estrategia BHT: las escaleras de venta (V1–V5) y compra (T0–T4) del sitio con la red de seguridad, empezando 100% invertido en cada periodo; TQQQ además con el interruptor de volatilidad. Lectura histórica sin comisiones, impuestos ni intereses del efectivo: no garantiza resultados futuros.',
    tableNote: 'Historia, 10 y 5 años: CAGR hasta hoy. BHT: CAGR promedio de los 5 años siguientes a comprar con el BHT barato (< 50), medio (50–69) o caro (≥ 70). S&P 500 con dividendos (SPY); Nasdaq-100 con QQQ desde 1999; TQQQ sintético antes de 2010 (◇).',
    bhtLong: (y: number) => `Ojo: los rendimientos por BHT son los de los 5 años siguientes a la compra. A ${y} años el BHT pasa por otras bandas y el rendimiento suele acercarse al promedio de toda la historia; proyectarlo ${y} años lo exagera.`,
    tqqqWarn: 'TQQQ es apalancado 3×: un rendimiento constante oculta caídas de −80% o más (2000–02, 2008, 2022) que pueden borrar años de ganancias. El resultado real depende mucho de cuándo entras y sales.',
    initial: 'Monto inicial', monthly: 'Aporte mensual', years: 'Plazo', yearsUnit: 'años', rate: 'Rendimiento anual esperado',
    sentence: (p: string, m: string, y: number, r: string, v: string, inv: string, g: string) =>
      <>Si inviertes <b>{p}</b>{m ? <> y aportas <b>{m}</b> al mes</> : null} durante <b>{y} años</b> al <b>{r}</b> anual, tendrías alrededor de <b className="text-accent-300">{v}</b>: <b>{inv}</b> los pusiste tú y <b className="text-favorable-300">{g}</b> los generó el interés compuesto.</>,
    sentenceLoss: (v: string, inv: string) => <>Con ese rendimiento terminarías con <b className="text-risk-300">{v}</b>, menos de los <b>{inv}</b> que aportaste.</>,
    final: 'Valor final', invested: 'Lo que aportaste', gain: 'Ganancia por interés compuesto', multiple: (x: string) => `Tu dinero se multiplica ×${x}`,
    totalReturn: 'Rendimiento total', realToggle: 'Ver en dinero de hoy', inflation: 'inflación anual', realValue: 'En dinero de hoy',
    realNote: (i: string) => `Descontando una inflación de ${i} al año: lo que podrías comprar con ese monto a precios de hoy.`,
    chart: 'Cómo crece tu inversión', investedSeries: 'Aportado', gainSeries: 'Ganancia', low: (r: string) => `Pesimista (${r})`, high: (r: string) => `Optimista (${r})`, yearAxis: 'Año',
    double: (y: number) => `Año ${y}: tu dinero ya duplica lo aportado`, tipping: (y: number) => `Año ${y}: el mercado suma más que tus aportes del año`,
    histTitle: 'Lo que habría pasado con la historia real del S&P 500',
    hist: (y: number, n: number, a: string, b: string) => `Invirtiendo así durante ${y} años en el S&P 500 (con dividendos reinvertidos), cada mes de inicio posible entre ${a} y ${b} (${n} casos):`,
    worst: 'Peor caso', p10: '1 de cada 10 peor que', median: 'Caso típico (mediana)', best: 'Mejor caso', startedIn: (m: string) => `empezando en ${m}`,
    aboveInvested: (p: string) => `En ${p} de los casos terminaste con más de lo que aportaste.`,
    histShort: (max: number) => `La historia disponible (S&P 500 con dividendos desde 1993) alcanza para plazos de hasta ${max} años.`,
    howTitle: '¿Cómo se calcula?',
    how: 'El monto inicial crece cada año al rendimiento elegido; los aportes se hacen al final de cada mes y crecen a la tasa mensual equivalente ((1 + r)^(1/12) − 1). Valor final = P·(1 + r)^n + A·[((1 + r_m)^(12n) − 1) / r_m]. El rango histórico usa los rendimientos mensuales reales de SPY. No incluye comisiones ni impuestos.',
    table: 'Desglose año por año', year: 'Año', colInvested: 'Aportado', colGain: 'Ganancia', colValue: 'Valor', colReal: 'En dinero de hoy',
    noRows: 'Elige un plazo de al menos 1 año.',
  },
  en: {
    title: 'Compound interest calculator', subtitle: 'Estimate how much your investment can grow with steady contributions and compounding.',
    presets: 'Reference return', spx: 'S&P 500', ndx: 'Nasdaq-100', bonds: '10-year bond', conservative: 'Conservative',
    since: (y: string) => `since ${y}`, presetNote: 'Historical annual averages: along the way there were years with 30–50% drops.',
    refError: 'Could not load the reference returns (S&P 500, Nasdaq-100, TQQQ and the real history).', retry: 'Retry',
    tableTitle: 'Annual return (CAGR) they had · tap one to use it', colHist: 'History', col10: '10 years', col5: '5 years',
    bhtCheap: 'BHT cheap', bhtMid: 'BHT mid', bhtExp: 'BHT expensive', bhtGroup: 'If you bought with the BHT…', others: 'Others:',
    stratRow: 'with BHT strategy', stratRowTqqq: 'strategy with switch', vsHold: (d: string) => `${d} pts vs holding`,
    stratDd: (a: string, b: string) => `Max drawdown ${a} vs ${b} holding · sells with a high BHT and buys back in the drops`,
    stratNote: 'BHT strategy: the site\'s sell (V1–V5) and buy (T0–T4) ladders with the safety net, starting 100% invested in each period; TQQQ also with the volatility switch. Historical reading without fees, taxes or interest on cash: no guarantee of future results.',
    tableNote: 'History, 10 and 5 years: CAGR to today. BHT: average CAGR over the 5 years after buying with the BHT cheap (< 50), mid (50–69) or expensive (≥ 70). S&P 500 with dividends (SPY); Nasdaq-100 via QQQ since 1999; TQQQ synthetic before 2010 (◇).',
    bhtLong: (y: number) => `Note: the BHT returns are those of the 5 years after buying. Over ${y} years the BHT moves through other bands and the return tends toward the full-history average; projecting it for ${y} years overstates it.`,
    tqqqWarn: 'TQQQ is 3× leveraged: a constant return hides drops of −80% or more (2000–02, 2008, 2022) that can wipe out years of gains. The real outcome depends heavily on when you get in and out.',
    initial: 'Initial amount', monthly: 'Monthly contribution', years: 'Horizon', yearsUnit: 'years', rate: 'Expected annual return',
    sentence: (p: string, m: string, y: number, r: string, v: string, inv: string, g: string) =>
      <>If you invest <b>{p}</b>{m ? <> and add <b>{m}</b> a month</> : null} for <b>{y} years</b> at <b>{r}</b> a year, you would have about <b className="text-accent-300">{v}</b>: you put in <b>{inv}</b> and compounding generated <b className="text-favorable-300">{g}</b>.</>,
    sentenceLoss: (v: string, inv: string) => <>At that return you would end with <b className="text-risk-300">{v}</b>, less than the <b>{inv}</b> you put in.</>,
    final: 'Final value', invested: 'What you put in', gain: 'Gain from compounding', multiple: (x: string) => `Your money multiplies ×${x}`,
    totalReturn: 'Total return', realToggle: 'Show in today\'s money', inflation: 'annual inflation', realValue: 'In today\'s money',
    realNote: (i: string) => `Discounting ${i} inflation a year: what that amount would buy at today's prices.`,
    chart: 'How your investment grows', investedSeries: 'Put in', gainSeries: 'Gain', low: (r: string) => `Pessimistic (${r})`, high: (r: string) => `Optimistic (${r})`, yearAxis: 'Year',
    double: (y: number) => `Year ${y}: your money doubles what you put in`, tipping: (y: number) => `Year ${y}: the market adds more than your contributions that year`,
    histTitle: 'What would have happened with the real S&P 500 history',
    hist: (y: number, n: number, a: string, b: string) => `Investing this way for ${y} years in the S&P 500 (dividends reinvested), every possible start month between ${a} and ${b} (${n} cases):`,
    worst: 'Worst case', p10: '1 in 10 worse than', median: 'Typical case (median)', best: 'Best case', startedIn: (m: string) => `starting in ${m}`,
    aboveInvested: (p: string) => `In ${p} of the cases you ended with more than you put in.`,
    histShort: (max: number) => `The available history (S&P 500 with dividends since 1993) covers horizons of up to ${max} years.`,
    howTitle: 'How is it calculated?',
    how: 'The initial amount grows each year at the chosen return; contributions are made at the end of each month and grow at the equivalent monthly rate ((1 + r)^(1/12) − 1). Final value = P·(1 + r)^n + A·[((1 + r_m)^(12n) − 1) / r_m]. The historical range uses SPY\'s real monthly returns. No fees or taxes.',
    table: 'Year-by-year breakdown', year: 'Year', colInvested: 'Put in', colGain: 'Gain', colValue: 'Value', colReal: 'In today\'s money',
    noRows: 'Pick a horizon of at least 1 year.',
  },
};

const pctTxt = (v: number, d = 1) => `${Number(v.toFixed(d))}%`;
const monthTxt = (m: string, es: boolean) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString(es ? 'es-MX' : 'en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Campo con deslizador y entrada numérica (montos con separador de miles). */
function Field({ label, value, onChange, min, max, step, money, suffix }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number; money?: boolean; suffix?: string }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (money ? Math.round(value).toLocaleString('en-US') : String(value));
  const commit = (s: string) => {
    const v = parseFloat(s.replace(/[^0-9.\-]/g, ''));
    if (Number.isFinite(v)) onChange(Math.min(money ? 1e9 : max, Math.max(min, v)));
    setText(null);
  };
  return (
    <label className="block">
      <span className="text-xs text-slate-400">{label}</span>
      <div className="mt-1 flex items-center gap-2 rounded-lg bg-slate-800 border border-slate-700 focus-within:border-accent-500 px-3">
        {money && <span className="text-slate-500 text-sm">$</span>}
        <input inputMode="decimal" value={shown} onChange={(e) => setText(e.target.value)} onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') commit((e.target as HTMLInputElement).value); }}
          className="w-full py-2 bg-transparent text-slate-100 text-sm font-mono focus:outline-none" />
        {suffix && <span className="text-slate-500 text-xs whitespace-nowrap">{suffix}</span>}
      </div>
      <input type="range" min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))} onChange={(e) => { setText(null); onChange(Number(e.target.value)); }}
        className="mt-2 w-full accent-teal-500" aria-label={label} />
    </label>
  );
}

/** compact (home): sin encabezado propio (lo pone la sección) y con el desglose año por año plegado. */
export function CalculatorPanel({ compact = false }: { compact?: boolean } = {}) {
  const es = useLocale() === 'es';
  const t = es ? T.es : T.en;
  const [initial, setInitial] = useState(10000);
  const [monthly, setMonthly] = useState(500);
  const [years, setYears] = useState(20);
  const [rate, setRate] = useState(10);
  const [showReal, setShowReal] = useState(false);
  const [infl, setInfl] = useState(3);
  const [showTable, setShowTable] = useState(!compact);
  const [ref, setRef] = useState<Reference | null>(null);
  /** Celda de la tabla de referencias elegida (se borra al mover el rendimiento a mano). */
  const [pick, setPick] = useState<string | null>(null);
  const choose = (key: string, r: number) => { setPick(key); setRate(Math.round(r * 10) / 10); };
  // Datos de referencia: si fallan, reintenta a los 5 y 15 s y deja un botón para volver a intentar.
  const [refFailed, setRefFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const tryLoad = (n: number) => loadReference().then((r) => {
      if (!alive) return;
      if (r) { setRef(r); setRefFailed(false); if (r.inflation.cagr != null) setInfl(Math.round(r.inflation.cagr * 10) / 10); return; }
      setRefFailed(true);
      if (n < 2) timers.push(setTimeout(() => tryLoad(n + 1), n === 0 ? 5000 : 15000));
    });
    tryLoad(0);
    return () => { alive = false; timers.forEach(clearTimeout); };
  }, [attempt]);

  const presets = useMemo(() => {
    const y = (d: string | null) => (d ? d.slice(0, 4) : '');
    const list: Array<{ key: string; label: string; rate: number; note?: string }> = [];
    // Sin la tabla por instrumento (API anterior): los botones simples del S&P 500 y el Nasdaq-100.
    if (!ref?.instruments && ref?.spx.cagr != null) list.push({ key: 'spx', label: t.spx, rate: Math.round(ref.spx.cagr * 10) / 10, note: t.since(y(ref.spx.from)) });
    if (!ref?.instruments && ref?.ndx.cagr != null) list.push({ key: 'ndx', label: t.ndx, rate: Math.round(ref.ndx.cagr * 10) / 10, note: t.since(y(ref.ndx.from)) });
    list.push({ key: 'cons', label: t.conservative, rate: 5 });
    if (ref?.bond10y.avg != null) list.push({ key: 'bond', label: t.bonds, rate: Math.round(ref.bond10y.avg * 10) / 10, note: t.since(y(ref.bond10y.from)) });
    return list;
  }, [ref, t]);

  const fv = useMemo(() => futureValue(initial, years, rate, monthly), [initial, years, rate, monthly]);
  const gain = fv.value - fv.invested, multiple = fv.invested > 0 ? fv.value / fv.invested : 0;
  const real = realValue(fv.value, infl, years);
  const rows = useMemo(() => growthByYear(initial, years, rate, monthly).map((g) => ({
    ...g, low: futureValue(initial, g.year, rate - SCENARIO, monthly).value, high: futureValue(initial, g.year, rate + SCENARIO, monthly).value,
    real: realValue(g.value, infl, g.year), gainPos: Math.max(0, g.gain), investedShown: Math.min(g.invested, g.value),
  })), [initial, years, rate, monthly, infl]);
  const ms = useMemo(() => milestones(rows, monthly), [rows, monthly]);
  const hist = useMemo(() => (ref ? historicalRange(ref.spx.months, ref.spx.returns, initial, monthly, years) : null), [ref, initial, monthly, years]);
  const histMaxYears = ref ? Math.floor(ref.spx.returns.length / 12) : null;

  return (
    <div className="flex flex-col gap-5">
      {!compact && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
          <h3 className="font-semibold text-slate-100 text-lg">{t.title}</h3>
          <p className="text-xs text-slate-500 mt-1">{t.subtitle}</p>
        </div>
      )}

      {!ref && refFailed && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-caution-500/40 bg-caution-500/10 px-3 py-2 text-xs text-slate-200">
          <span>⚠ {t.refError}</span>
          <button type="button" onClick={() => setAttempt((a) => a + 1)} className="px-2 py-0.5 rounded-md border border-slate-600 bg-slate-800 hover:bg-slate-700 font-semibold">{t.retry}</button>
        </div>
      )}
      {/* Tabla de referencias: CAGR por instrumento, periodo y BHT al comprar (cada celda fija el rendimiento) */}
      {ref?.instruments && (() => {
        const I = ref.instruments;
        const cols: Array<[string, (x: InstrumentRef) => number | null]> = [
          ['hist', (x) => x.all.cagr], ['y10', (x) => x.y10.cagr], ['y5', (x) => x.y5.cagr],
          ['cheap', (x) => x.bht.cheap.cagr], ['mid', (x) => x.bht.mid.cagr], ['exp', (x) => x.bht.expensive.cagr],
        ];
        const rowsI: Array<[string, string, InstrumentRef]> = [['spx', t.spx, I.spx], ['ndx', t.ndx, I.ndx], ['tqqq', 'TQQQ', I.tqqq]];
        const head = (k: string) => ({ hist: t.colHist, y10: t.col10, y5: t.col5, cheap: t.bhtCheap, mid: t.bhtMid, exp: t.bhtExp } as Record<string, string>)[k];
        return (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-300 font-semibold mb-2">{t.tableTitle}</div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="text-slate-500">
                    <th />
                    <th colSpan={3} className="font-normal text-center pb-1 border-b border-slate-800">CAGR</th>
                    <th colSpan={3} className="font-normal text-center pb-1 pl-3 border-b border-slate-800">{t.bhtGroup}</th>
                  </tr>
                  <tr className="text-slate-400">
                    <th className="text-left font-normal py-1 pr-2" />
                    {cols.map(([k], i) => <th key={k} className={`font-normal py-1 px-1 text-center ${i === 3 ? 'pl-3' : ''}`}>{head(k)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rowsI.map(([rk, label, x]) => {
                    const st = ref.strategies?.[rk as 'spx' | 'ndx' | 'tqqq'] ?? null;
                    const sw: Array<[string, SysStat]> = st ? [['hist', st.all], ['y10', st.y10], ['y5', st.y5]] : [];
                    return (<Fragment key={rk}>
                    <tr>
                      <td className="py-1 pr-2 font-semibold text-slate-200 whitespace-nowrap">{label}{x.synthUntil && <span className="text-violet-300" title={t.tableNote}> ◇</span>}
                        {x.from && <span className="block font-normal text-[10px] text-slate-500">{t.since(x.from.slice(0, 4))}</span>}</td>
                      {cols.map(([ck, get], i) => {
                        const v = get(x), key = `${rk}:${ck}`;
                        return (
                          <td key={ck} className={`py-1 px-1 text-center ${i === 3 ? 'pl-3' : ''}`}>
                            {v == null ? <span className="text-slate-600">—</span> : (
                              <button type="button" onClick={() => choose(key, v)}
                                className={`w-full min-w-[56px] px-1.5 py-1 rounded-md border font-mono font-semibold transition ${pick === key ? 'bg-accent-500/20 border-accent-500/60 text-accent-100' : 'bg-slate-800/60 border-slate-700 hover:border-slate-500'} ${v < 0 ? 'text-risk-300' : v >= 15 ? 'text-favorable-300' : 'text-slate-200'}`}>
                                {v > 0 ? '+' : ''}{pctTxt(v)}
                              </button>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                    {/* Misma fila con la estrategia del sitio (escaleras de venta y compra; TQQQ con el interruptor). */}
                    {st && (
                      <tr className="border-b border-slate-800/70">
                        <td className="pb-1.5 pr-2 pl-3 text-[10px] text-accent-300 whitespace-nowrap">↳ {rk === 'tqqq' ? t.stratRowTqqq : t.stratRow}</td>
                        {sw.map(([ck, v]) => {
                          const key = `${rk}s:${ck}`, c = v?.cagr ?? null;
                          const diff = c != null && v?.holdCagr != null ? c - v.holdCagr : null;
                          return (
                            <td key={ck} className="pb-1.5 px-1 text-center">
                              {c == null ? <span className="text-slate-600">—</span> : (
                                <button type="button" onClick={() => choose(key, c)} title={diff != null ? t.vsHold(`${diff >= 0 ? '+' : ''}${diff.toFixed(1)}`) : undefined}
                                  className={`w-full min-w-[56px] px-1.5 py-1 rounded-md border font-mono font-semibold transition ${pick === key ? 'bg-accent-500/20 border-accent-500/60 text-accent-100' : 'bg-accent-500/5 border-accent-500/30 hover:border-accent-400 text-accent-200'}`}>
                                  {c > 0 ? '+' : ''}{pctTxt(c)}
                                  {diff != null && <span className={`block text-[9px] font-normal ${diff >= 0 ? 'text-favorable-300' : 'text-risk-300'}`}>{diff >= 0 ? '+' : ''}{diff.toFixed(1)} pts</span>}
                                </button>
                              )}
                            </td>
                          );
                        })}
                        <td colSpan={3} className="pb-1.5 pl-3 text-[10px] text-slate-400 leading-snug">
                          {st.all && t.stratDd(pctTxt(st.all.maxDd, 0), pctTxt(st.all.holdMaxDd, 0))}
                        </td>
                      </tr>
                    )}
                    </Fragment>);
                  })}
                </tbody>
              </table>
            </div>
            <div className="text-[10px] text-slate-500 mt-2 leading-snug">{t.tableNote} {ref.strategies && t.stratNote} {t.presetNote}</div>
            {pick && /:(cheap|mid|exp)$/.test(pick) && years > 5 && <div className="mt-2 rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-1.5 text-[11px] text-slate-200">ⓘ {t.bhtLong(years)}</div>}
            {pick?.startsWith('tqqq') && <div className="mt-2 rounded-md border border-caution-500/40 bg-caution-500/10 px-2 py-1.5 text-[11px] text-slate-200">⚠ {t.tqqqWarn}</div>}
          </div>
        );
      })()}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-5">
        {/* Entradas */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <div className="text-xs text-slate-400 mb-1.5">{ref?.instruments ? t.others : t.presets}</div>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <button key={p.key} type="button" onClick={() => choose(p.key, p.rate)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${pick === p.key ? 'bg-accent-500/15 border-accent-500/50 text-accent-200' : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:text-white'}`}>
                  {p.label} <span className="font-mono">{pctTxt(p.rate)}</span>{p.note && <span className="font-normal text-slate-500"> · {p.note}</span>}
                </button>
              ))}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">{t.presetNote}</div>
          </div>
          <Field label={t.initial} value={initial} onChange={setInitial} min={0} max={500000} step={1000} money />
          <Field label={t.monthly} value={monthly} onChange={setMonthly} min={0} max={10000} step={50} money />
          <div className="grid grid-cols-2 gap-4">
            <Field label={t.years} value={years} onChange={(v) => setYears(Math.round(v))} min={1} max={50} step={1} suffix={t.yearsUnit} />
            <Field label={t.rate} value={rate} onChange={(v) => { setPick(null); setRate(v); }} min={-40} max={40} step={0.5} suffix="%" />
          </div>
        </div>

        {/* Resultado */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col gap-4">
          <p className="text-[15px] leading-relaxed text-slate-200">
            {gain >= 0
              ? t.sentence(fmtMoney(initial), monthly > 0 ? fmtMoney(monthly) : '', years, pctTxt(rate), fmtMoney(fv.value), fmtMoney(fv.invested), fmtMoney(gain))
              : t.sentenceLoss(fmtMoney(fv.value), fmtMoney(fv.invested))}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 rounded-lg border border-accent-500/30 bg-accent-500/10 p-4">
              <div className="text-xs text-accent-300">{t.final}</div>
              <div className="text-3xl font-black font-mono text-accent-200">{fmtMoney(fv.value)}</div>
              <div className="text-xs text-slate-400 mt-0.5">{t.multiple(multiple.toFixed(1))} · {t.totalReturn} {fv.invested > 0 ? `${gain >= 0 ? '+' : ''}${pctTxt((multiple - 1) * 100, 0)}` : '—'}</div>
            </div>
            <div className="rounded-lg border border-slate-700 bg-slate-800/50 p-3">
              <div className="text-xs text-slate-400 flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: C.invested }} />{t.invested}</div>
              <div className="text-lg font-bold font-mono text-slate-100">{fmtMoney(fv.invested)}</div>
            </div>
            <div className={`rounded-lg border p-3 ${gain >= 0 ? 'border-favorable-500/30 bg-favorable-500/10' : 'border-risk-500/30 bg-risk-500/10'}`}>
              <div className="text-xs text-slate-400 flex items-center gap-1.5"><span className="w-2 h-2 rounded-sm" style={{ background: C.gain }} />{t.gain}</div>
              <div className={`text-lg font-bold font-mono ${gain >= 0 ? 'text-favorable-300' : 'text-risk-300'}`}>{gain >= 0 ? '+' : ''}{fmtMoney(gain)}</div>
            </div>
          </div>
          {/* Valor en dinero de hoy */}
          <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
            <label className="flex flex-wrap items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input type="checkbox" checked={showReal} onChange={(e) => setShowReal(e.target.checked)} className="accent-violet-400" />
              {t.realToggle}
              {showReal && (
                <span className="inline-flex items-center gap-1 text-slate-400">
                  · <input inputMode="decimal" value={infl} onChange={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) setInfl(Math.min(15, Math.max(0, v))); }}
                    className="w-12 px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-slate-100 text-xs" />% {t.inflation}
                </span>
              )}
            </label>
            {showReal && (
              <div className="mt-2">
                <div className="text-xs" style={{ color: C.real }}>{t.realValue}</div>
                <div className="text-xl font-bold font-mono" style={{ color: C.real }}>{fmtMoney(real)}</div>
                <div className="text-[10px] text-slate-500">{t.realNote(pctTxt(infl))}</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Gráfica: áreas apiladas (aportado + ganancia) y escenarios */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <h4 className="font-semibold text-slate-100 mb-1">{t.chart}</h4>
        <div className="flex flex-wrap gap-x-4 text-[11px] text-slate-400 mb-2">
          {ms.doubleYear != null && <span>×2 · {t.double(ms.doubleYear)}</span>}
          {ms.tippingYear != null && <span>◆ · {t.tipping(ms.tippingYear)}</span>}
        </div>
        <div className="w-full h-[320px]">
          {rows.length === 0 ? <div className="h-full flex items-center justify-center text-xs text-slate-500">{t.noRows}</div> : (
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 1, height: 320 }}>
              <ComposedChart data={rows} margin={{ top: 16, right: 16, left: 4, bottom: 8 }}>
                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
                <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#94a3b8' }} label={{ value: t.yearAxis, position: 'insideBottom', offset: -2, fill: '#64748b', fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={(v: number) => fmtCompactMoney(v)} width={56} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }} labelFormatter={(l) => `${t.yearAxis} ${l}`}
                  formatter={(v: unknown, name: unknown) => [fmtMoney(Number(v)), String(name)]} />
                <Legend wrapperStyle={{ fontSize: 12, color: '#cbd5e1' }} />
                <Area type="monotone" dataKey="investedShown" stackId="v" name={t.investedSeries} stroke={C.invested} fill={C.invested} fillOpacity={0.35} />
                <Area type="monotone" dataKey="gainPos" stackId="v" name={t.gainSeries} stroke={C.gain} fill={C.gain} fillOpacity={0.35} />
                <Line type="monotone" dataKey="low" name={t.low(pctTxt(rate - SCENARIO))} stroke={C.low} strokeDasharray="5 4" dot={false} strokeWidth={1.5} />
                <Line type="monotone" dataKey="high" name={t.high(pctTxt(rate + SCENARIO))} stroke={C.high} strokeDasharray="5 4" dot={false} strokeWidth={1.5} />
                {showReal && <Line type="monotone" dataKey="real" name={t.realValue} stroke={C.real} dot={false} strokeWidth={2} />}
                {ms.doubleYear != null && <ReferenceLine x={ms.doubleYear} stroke="#94a3b8" strokeDasharray="2 3" label={{ value: '×2', fill: '#94a3b8', fontSize: 10, position: 'top' }} />}
                {ms.tippingYear != null && <ReferenceLine x={ms.tippingYear} stroke="#94a3b8" strokeDasharray="2 3" label={{ value: '◆', fill: '#94a3b8', fontSize: 10, position: 'top' }} />}
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Rango histórico real del S&P 500 */}
      {ref && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <h4 className="font-semibold text-slate-100">{t.histTitle}</h4>
          {hist ? (
            <>
              <p className="text-xs text-slate-400 mt-1">{t.hist(years, hist.windows, monthTxt(hist.firstStart, es), monthTxt(hist.lastStart, es))}</p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3 font-mono">
                {([[t.worst, hist.min, TOKENS.risk, t.startedIn(monthTxt(hist.worstStart, es))], [t.p10, hist.p10, TOKENS.caution, null], [t.median, hist.median, TOKENS.accent, null], [t.best, hist.max, TOKENS.favorable, t.startedIn(monthTxt(hist.bestStart, es))]] as const).map(([k, v, c, sub]) => (
                  <div key={k} className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
                    <div className="text-[11px] text-slate-400 font-sans">{k}</div>
                    <div className="text-lg font-bold" style={{ color: c }}>{fmtMoney(v)}</div>
                    {sub && <div className="text-[10px] text-slate-500 font-sans">{sub}</div>}
                  </div>
                ))}
              </div>
              <p className="text-xs text-slate-300 mt-2">{t.aboveInvested(pctTxt(hist.pctAboveInvested, 0))}</p>
            </>
          ) : histMaxYears != null && <p className="text-xs text-slate-400 mt-1">{t.histShort(histMaxYears)}</p>}
        </div>
      )}

      <details className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-xs text-slate-400">
        <summary className="cursor-pointer font-semibold text-slate-300">{t.howTitle}</summary>
        <p className="mt-2 leading-relaxed">{t.how}</p>
      </details>

      {/* Desglose año por año (plegado en la home) */}
      {!showTable && rows.length > 0 && (
        <button type="button" onClick={() => setShowTable(true)} className="w-full py-2 rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-semibold text-slate-300 transition">{t.table} ▾</button>
      )}
      {showTable && rows.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <h4 className="font-semibold text-slate-100 mb-2">{t.table}</h4>
          <div className="overflow-auto max-h-[420px]">
            <table className="w-full text-xs font-mono">
              <thead className="sticky top-0 bg-slate-900 text-slate-400">
                <tr className="border-b border-slate-800">
                  <th className="p-2 text-left font-sans">{t.year}</th><th className="p-2 text-right font-sans">{t.colInvested}</th>
                  <th className="p-2 text-right font-sans">{t.colGain}</th><th className="p-2 text-right font-sans">{t.colValue}</th>
                  {showReal && <th className="p-2 text-right font-sans">{t.colReal}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {rows.map((r) => (
                  <tr key={r.year} className={r.year === ms.doubleYear || r.year === ms.tippingYear ? 'bg-slate-800/40' : ''}>
                    <td className="p-2 text-slate-200">{r.year}</td>
                    <td className="p-2 text-right text-slate-300">{fmtMoney(r.invested)}</td>
                    <td className={`p-2 text-right ${r.gain >= 0 ? 'text-favorable-300' : 'text-risk-300'}`}>{r.gain >= 0 ? '+' : ''}{fmtMoney(r.gain)}</td>
                    <td className="p-2 text-right font-bold text-accent-200">{fmtMoney(r.value)}</td>
                    {showReal && <td className="p-2 text-right" style={{ color: C.real }}>{fmtMoney(r.real)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
