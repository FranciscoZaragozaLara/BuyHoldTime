'use client';
import { TrendBadge } from './TrendBadge';
import { TREND_ORDER } from '@/lib/trendRegime';
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { peakGainPct, peakSinceMap, type Peak } from '@/lib/peakSince';
import { shortDate } from '@/lib/orbHistory';
import { useLocale, useTranslations } from 'next-intl';
import { capeScoreColor } from './bhtBands';
import { bhtLeaveGuard, BhtDetailPopover } from './BhtDetail';
import { useBhtTablePin } from './useBhtTablePin';
import { fetchBhtForwardAll } from '@/lib/bhtForwardData';

// Tabla BHT Forward: BHT Index + precios y retornos forward maduros 1/2/3/5Y.
// Solo pinta horizontes con fecha objetivo ya cumplida (el resto es '—').
export function BhtForwardTable({ live }: { live: { current: { v: number | null; d: string | null; trend?: { regime: string; close: number | null; sma50: number | null; sma200: number | null } | null } } }) {
  const ti = useTranslations('Backtesting.indicators');
  const loc = useLocale();
  const liveBht = live.current.v;
  const [rows, setRows] = useState<any[]>([]);
  // Mensual por defecto: ~400 filas legibles (la diaria son ~8,500 casi iguales y arranca con retornos sin madurar).
  const [view, setView] = useState<'daily' | 'monthly' | 'yearly'>('monthly');
  // Al abrir, la vista mensual se coloca en el último mes con retorno a 1 año ya maduro (arriba quedan los recientes, con «—»).
  const autoScrolled = useRef(false);
  const [sortCol, setSortCol] = useState('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  // Estándar de tablas: scroll infinito (ver tabla CAPE). Sin botón "Ver más".
  const [visibleCount, setVisibleCount] = useState(60);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLTableRowElement | null>(null) as any;
  // Hover con el detalle; clic, ← → o el calendario lo fijan con navegación por fecha (igual que la gráfica).
  const bhtPinT = useBhtTablePin();
  const bhtDet = bhtPinT.det;
  // Descarga compartida con el resumen por bandas (una sola por sesión; `force` tras una actualización).
  const loadRows = useCallback(async (force = false) => {
    const j = await fetchBhtForwardAll(force);
    if (j.length) setRows(j);
  }, []);
  useEffect(() => {
    loadRows();
    const onSync = () => loadRows(true);
    window.addEventListener('bht:synced', onSync);
    return () => window.removeEventListener('bht:synced', onSync);
  }, [loadRows]);
  useEffect(() => { setVisibleCount(60); setSortCol('date'); setSortDir('desc'); }, [view]);
  // Scroll infinito: al acercarse al fondo (+60 filas). Sentinela como fallback.
  useEffect(() => {
    if (visibleCount >= 10000) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) setVisibleCount((prev: number) => Math.min(prev + 60, 10000));
    }, { threshold: 0.1 });
    if (sentinelRef.current) observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [visibleCount, view, rows.length, sortCol, sortDir]);
  // Pico hasta hoy de cada índice (máximo desde la fecha de la fila), de la serie diaria completa.
  const peaks = useMemo(() => ({ spx: peakSinceMap(rows, 'spx'), ndx: peakSinceMap(rows, 'ndx'), tqqq: peakSinceMap(rows, 'tqqq') }), [rows]);
  useEffect(() => {
    if (autoScrolled.current || view !== 'monthly' || sortCol !== 'date' || sortDir !== 'desc' || !rows.length) return;
    const el = scrollRef.current;
    if (!el) return;
    // Último cierre de cada mes (igual que la vista mensual) y, de ellos, el más reciente con retorno a 1 año.
    const lastOfMonth = new Map<string, { date: string; spx1y?: number | null }>();
    for (const r of rows) lastOfMonth.set(String(r.date).slice(0, 7), r);
    const target = Array.from(lastOfMonth.values()).reverse().find((r) => r.spx1y != null);
    if (!target) return;
    const row = el.querySelector<HTMLTableRowElement>(`tr[data-date="${String(target.date).slice(0, 10)}"]`);
    if (!row) return;
    autoScrolled.current = true;
    const head = el.querySelector('thead')?.getBoundingClientRect().height ?? 0;
    el.scrollTop = Math.max(0, row.offsetTop - head);
  });
  // Mientras carga (~10 s: retornos maduros desde 1993) se muestra un aviso en vez de dejar el hueco vacío.
  if (!rows.length) return <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-sm text-slate-500 animate-pulse">{loc === 'es' ? 'Cargando retornos históricos…' : 'Loading historical returns…'}</div>;
  let list = rows;
  if (view === 'monthly') { const m = new Map<string, any>(); for (const r of rows) m.set((r.date || '').slice(0, 7), r); list = Array.from(m.values()); }
  if (view === 'yearly') { const m = new Map<string, any>(); for (const r of rows) m.set((r.date || '').slice(0, 4), r); list = Array.from(m.values()); }
  list = list.map((r: any) => {
    const d0 = (r.date || '').slice(0, 10);
    const o: any = { ...r };
    for (const k of ['spx', 'ndx', 'tqqq'] as const) o[`${k}PeakPct`] = peakGainPct(r[k], peaks[k].get(d0));
    // Régimen tendencial: rango 1 (alcista) … 4 (bajista) para poder ordenar la columna.
    const ti0 = TREND_ORDER.indexOf(r.trendRegime);
    o.trendRank = ti0 >= 0 ? ti0 + 1 : null;
    return o;
  });
  const maxDate = list.reduce((mm: any, r: any) => r.date > mm ? r.date : mm, list[0].date);
  const sorted = [...list].sort((a: any, b: any) => {
    if (sortCol === 'date') return sortDir === 'desc' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date);
    const av = a[sortCol] ?? -Infinity, bv = b[sortCol] ?? -Infinity;
    if (av === bv) return b.date.localeCompare(a.date);
    return sortDir === 'desc' ? bv - av : av - bv;
  });
  const cols: { k: string; label: string; cls: string }[] = [
    { k: 'date', label: view === 'monthly' ? 'Mes' : view === 'yearly' ? 'Año' : 'Fecha', cls: 'text-left w-[92px] min-w-[92px] max-w-[92px] sticky left-0 bg-slate-900 z-20 shadow-[2px_0_4px_rgba(0,0,0,0.3)]' },
    { k: 'bhtValue', label: 'BHT', cls: 'text-right' },
    { k: 'trendRank', label: 'Tendencia', cls: 'text-left' },
    { k: 'spx', label: 'SP500', cls: 'text-right text-sky-300' },
    { k: 'spxPeakPct', label: ti('fwdPeak', { name: 'SP500' }), cls: 'text-right text-violet-300' },
    { k: 'ndx', label: 'Nasdaq', cls: 'text-right text-sky-300' },
    { k: 'ndxPeakPct', label: ti('fwdPeak', { name: 'Nasdaq' }), cls: 'text-right text-violet-300' },
    { k: 'tqqq', label: 'TQQQ', cls: 'text-right text-sky-300' },
    { k: 'tqqqPeakPct', label: ti('fwdPeak', { name: 'TQQQ' }), cls: 'text-right text-violet-300' },
    ...['spx', 'ndx', 'tqqq'].flatMap((p) => [1, 2, 3, 5].map((y) => ({ k: `${p}${y}y`, label: `${p.toUpperCase()} ${y}Y`, cls: 'text-right' }))),
  ];
  const retTd = (v: number | null, key: string) => v == null
    ? <td key={key} className="p-2 text-right font-mono text-slate-600 whitespace-nowrap">—</td>
    : <td key={key} className={`p-2 text-right font-mono font-semibold whitespace-nowrap rounded ${v >= 0 ? 'text-favorable-400 bg-favorable-500/10' : 'text-risk-400 bg-risk-500/10'}`}>{v >= 0 ? '▲ ' : '▼ '}{Math.abs(v).toFixed(1)}%</td>;
  // Celda de pico: valor nominal, % desde el cierre de la fila y fecha.
  const peakTd = (r: any, k: 'spx' | 'ndx' | 'tqqq') => {
    const pk: Peak | undefined = peaks[k].get((r.date || '').slice(0, 10));
    const pct = r[`${k}PeakPct`] as number | null;
    if (!pk || pct == null) return <td key={`${k}pk`} className="p-2 text-right font-mono text-slate-600 whitespace-nowrap">—</td>;
    return (
      <td key={`${k}pk`} className="p-2 text-right font-mono whitespace-nowrap align-top" title={ti('fwdPeakTitle', { value: pk.value.toFixed(2), date: pk.date })}>
        <div className="text-violet-200">${pk.value.toFixed(2)}</div>
        <div className="text-[10px] leading-tight"><span className={pct > 0 ? 'text-favorable-400' : 'text-slate-500'}>+{pct.toFixed(1)}%</span> <span className="text-slate-500">{shortDate(pk.date, loc)}</span></div>
      </td>
    );
  };
  const toggle = (k: string) => {
    if (sortCol === k) setSortDir((d) => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(k); setSortDir('desc'); }
  };
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="font-semibold text-slate-100">{ti('fwdTitle')}</h3>
        <div className="flex items-center gap-1">
          {(['daily', 'monthly', 'yearly'] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`px-3 py-1 text-xs rounded-md capitalize ${view === v ? 'bg-slate-700 text-accent-300 border border-slate-600' : 'text-slate-400 hover:text-slate-200'}`}>{v === 'daily' ? 'Daily' : v === 'monthly' ? 'Monthly' : 'Yearly'}</button>
          ))}
        </div>
      </div>
      <div ref={scrollRef} onScroll={(e) => {
            const el = e.currentTarget as HTMLDivElement;
            if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
              setVisibleCount((prev) => Math.min(prev + 60, 10000));
            }
          }} className="overflow-x-auto overflow-y-auto max-h-[484px] border border-slate-900 rounded-xl custom-scrollbar">
        <table className="w-full text-xs relative">
          <thead className="bg-slate-900 text-slate-400 font-bold border-b border-slate-900 sticky top-0 z-10 shadow-[0_1px_0_0_rgba(15,23,42,0.6)]">
            <tr>
              {cols.map((col) => (
                <th key={col.k} onClick={() => toggle(col.k)} className={`p-2 ${col.cls} cursor-pointer select-none hover:text-accent-300 ${sortCol === col.k ? 'text-accent-300' : ''}`}>
                  {col.label} <span className="text-[10px]">{sortCol === col.k ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-900/60 bg-slate-950/20 font-mono">
            {sorted.slice(0, visibleCount).map((r: any, idx: number) => {
              const d = (r.date || '').slice(0, 10);
              const isCurrent = sortCol === 'date' && sortDir === 'desc' && r.date === maxDate;
              const isLast = idx === Math.min(visibleCount, sorted.length) - 1 && visibleCount < sorted.length;
              return (
                <tr key={r.date} data-date={d} ref={isLast ? sentinelRef : null} className={`${isCurrent ? 'bg-accent-500/[0.08] border-l-2 border-l-accent-500 ring-1 ring-accent-500/15' : 'hover:bg-slate-900/40'} transition-colors`}>
                  <td className={`p-1.5 px-2 font-mono whitespace-nowrap w-[92px] min-w-[92px] max-w-[92px] align-top sticky left-0 z-10 shadow-[2px_0_4px_rgba(0,0,0,0.25)] ${isCurrent ? 'bg-slate-900' : 'bg-slate-950 group-hover:bg-slate-900'}`}><div className="flex flex-col items-start leading-none gap-0.5"><span className={`${isCurrent ? 'text-accent-300 font-bold' : 'text-slate-200'} text-xs`}>{view === 'yearly' ? d.slice(0, 4) : view === 'monthly' ? d.slice(0, 7) : d}</span>{isCurrent && <span className="text-[9px] px-1 py-0.5 rounded bg-accent-500 text-white font-bold leading-none">Actual</span>}</div></td>
                  {(() => { const isLive = isCurrent && liveBht != null; const v = isLive ? liveBht : r.bhtValue; if (v == null) return <td className="p-2 text-right font-mono text-slate-600 whitespace-nowrap">—</td>; return <td className="p-2 text-right font-mono font-semibold whitespace-nowrap cursor-help" style={{ color: capeScoreColor(v) }} onMouseEnter={(e) => { bhtDet.setHover({ d, x: e.clientX, y: e.clientY }); bhtDet.load(d); }} onMouseMove={(e) => bhtDet.setHover((s) => s && s.d === d ? { ...s, x: e.clientX, y: e.clientY } : s)} onMouseLeave={(e) => bhtLeaveGuard(e, bhtDet)} onClick={(e) => bhtPinT.pinAt(d, e.clientX, e.clientY)}><span className="border-b border-dotted border-slate-400/40" title={isLive ? 'En vivo (igual que el semáforo)' : undefined}>{Number(v).toFixed(1)}{isLive && <span className="text-accent-300"> •</span>}</span></td>; })()}
                  {(() => { const tr = (isCurrent && live.current.trend) || (r.trendRegime ? { regime: r.trendRegime } : null); return <td className="p-2 whitespace-nowrap">{tr ? <TrendBadge trend={tr} size="xs" /> : <span className="font-mono text-slate-600">—</span>}</td>; })()}
                  <td className="p-2 text-right font-mono text-sky-300 whitespace-nowrap">{r.spx != null ? `$${Number(r.spx).toFixed(2)}` : '—'}</td>
                  {peakTd(r, 'spx')}
                  <td className="p-2 text-right font-mono text-sky-300 whitespace-nowrap">{r.ndx != null ? `$${Number(r.ndx).toFixed(2)}` : '—'}</td>
                  {peakTd(r, 'ndx')}
                  <td className={`p-2 text-right font-mono whitespace-nowrap ${r.tqqqSynthetic ? 'text-violet-300' : 'text-sky-300'}`}
                    title={r.tqqqSynthetic ? (loc === 'es' ? 'TQQQ sintético antes del 11-feb-2010 (3× el índice Nasdaq-100 diario menos financiamiento y comisión; ilustrativo)' : 'Synthetic TQQQ before 11-Feb-2010 (3× the Nasdaq-100 index daily minus financing and fees; illustrative)') : undefined}>
                    {r.tqqq != null ? `$${Number(r.tqqq).toFixed(2)}` : '—'}{r.tqqqSynthetic && r.tqqq != null ? '◇' : ''}</td>
                  {peakTd(r, 'tqqq')}
                  {['spx', 'ndx', 'tqqq'].flatMap((p) => [1, 2, 3, 5].map((y) => retTd(r[`${p}${y}y`], `${p}${y}`)))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500 mt-2">{ti('fwdFoot', { shown: Math.min(visibleCount, sorted.length), total: sorted.length, days: rows.length })}{visibleCount < sorted.length ? ti('fwdMore') : ''}</p>
      {bhtPinT.showHover && bhtDet.hover && <BhtDetailPopover hover={bhtDet.hover} detail={bhtDet.cache[bhtDet.hover.d]} onLeave={() => bhtDet.scheduleClear()} onHold={() => bhtDet.cancelClear()} nav={bhtPinT.hoverNav} liveValue={(bhtDet.hover.d === maxDate && liveBht != null) ? liveBht : null} />}
      {bhtPinT.pin && <BhtDetailPopover hover={bhtPinT.pin} detail={bhtDet.cache[bhtPinT.pin.d]} onClose={bhtPinT.close} nav={bhtPinT.pinnedNav} liveValue={(bhtPinT.pin.d === maxDate && liveBht != null) ? liveBht : null} />}
    </div>
  );
}
