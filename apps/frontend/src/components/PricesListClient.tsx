'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { getApiBase } from '@/lib/apiBase';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { Search, ArrowUpDown, SlidersHorizontal, Star, Activity, Sparkles, Filter, LayoutGrid, List } from 'lucide-react';
import type { FundamentalTtm, Ticker } from '@/services/api';
import { TOKENS } from '@/lib/designTokens';

interface PricesListClientProps {
  initialTickers: Ticker[];
}

type SortOption = 'score-desc' | 'score-asc' | 'symbol-asc' | 'symbol-desc' | 'price-desc' | 'price-asc';

export const PricesListClient: React.FC<PricesListClientProps> = ({ initialTickers }) => {
  // La página llega de la caché ISR (rápida, buena para SEO) y puede traer precios de horas atrás: al abrirse se piden
  // las cotizaciones frescas (?fresh=1 espera el refresco si hay viejas) y se repite cada minuto con la pestaña visible.
  const [tickers, setTickers] = useState<Ticker[]>(initialTickers);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await fetch(`${getApiBase()}/tickers?fresh=1`, { cache: 'no-store' });
        const data = res.ok ? await res.json() : null;
        if (alive && Array.isArray(data) && data.length) setTickers(data);
      } catch { /* sin conexión: se quedan los de la página */ }
    };
    load();
    const id = setInterval(load, 60_000);
    document.addEventListener('visibilitychange', load);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', load); };
  }, []);
  const locale = useLocale();
  const tCommon = useTranslations('Common');
  const tPrices = useTranslations('HistoricalPrices');
  const tHeatmap = useTranslations('Heatmap');
  const tt = useTranslations('Terms');

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSector, setSelectedSector] = useState('All');
  const [sortBy, setSortBy] = useState<SortOption>('score-desc');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('table');

  // Extract unique sectors from tickers
  const sectors = useMemo(() => {
    const rawSectors = tickers.map((t) => t.sector);
    const uniqueSectors = Array.from(new Set(rawSectors)).filter(Boolean);
    // Sort sectors to keep list neat
    return ['All', ...uniqueSectors.sort()];
  }, [tickers]);

  // Translate sector names if translations exist
  const getSectorLabel = (sector: string) => {
    if (sector === 'All') return locale === 'es' ? 'Todos los Sectores' : 'All Sectors';
    
    // Match with translation file Heatmap keys
    const sectorKey = sector.toLowerCase().replace(' ', '');
    try {
      // Re-map common sectors
      if (sectorKey.includes('technology')) return tHeatmap('technology');
      if (sectorKey.includes('financial')) return tHeatmap('financials');
      if (sectorKey.includes('healthcare')) return tHeatmap('healthcare');
      if (sectorKey.includes('energy')) return tHeatmap('energy');
      if (sectorKey.includes('cyclical')) return tHeatmap('consumer');
      if (sectorKey.includes('defensive')) return tHeatmap('defensive');
      if (sectorKey.includes('communication')) return tHeatmap('communication');
      if (sectorKey.includes('industrial')) return locale === 'es' ? 'Industrial' : 'Industrials';
      if (sectorKey.includes('utilit')) return locale === 'es' ? 'Servicios Públicos' : 'Utilities';
    } catch (e) {
      // Fallback
    }
    return sector;
  };

  // Filter & sort logic (split into ETFs and Companies)
  const { filteredEtfs, filteredCompanies } = useMemo(() => {
    const etfList: Ticker[] = [];
    const companyList: Ticker[] = [];

    const isEtf = (ticker: Ticker) => {
      const sector = (ticker.sector || '').toLowerCase();
      const symbol = (ticker.symbol || '').toUpperCase();
      return sector === 'index' || sector === 'etf' || ['SPY', 'VOO', 'QQQ', 'SCHD', 'TQQQ', 'SOXX', 'SMH', 'IBB', 'NLR', 'SOXL'].includes(symbol);
    };

    const parseMarketCap = (capStr: string | null | undefined): number => {
      if (!capStr) return 0;
      const clean = capStr.toUpperCase().replace(/[\s$,]/g, '');
      const val = parseFloat(clean);
      if (isNaN(val)) return 0;
      if (clean.includes('T')) return val * 1e12;
      if (clean.includes('B')) return val * 1e9;
      if (clean.includes('M')) return val * 1e6;
      return val;
    };

    tickers.forEach((ticker) => {
      const matchesSearch =
        ticker.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
        ticker.name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesSector = selectedSector === 'All' || ticker.sector === selectedSector;

      if (matchesSearch && matchesSector) {
        if (isEtf(ticker)) {
          etfList.push(ticker);
        } else {
          companyList.push(ticker);
        }
      }
    });

    // Sort ETFs by MarketCap descending
    etfList.sort((a, b) => parseMarketCap(b.cap) - parseMarketCap(a.cap));

    // Sort Companies by MarketCap descending
    companyList.sort((a, b) => parseMarketCap(b.cap) - parseMarketCap(a.cap));

    return {
      filteredEtfs: etfList,
      filteredCompanies: companyList,
    };
  }, [tickers, searchQuery, selectedSector, sortBy]);

  // Recommendations styling helpers
  const getRecommendationStyle = (rec: string, index: number) => {
    const normRec = rec.toLowerCase();
    if (index >= 85 || normRec.includes('strong buy')) {
      return {
        badge: 'bg-favorable-500/10 text-favorable-400 border-favorable-500/30 shadow-[0_0_15px_rgba(16,185,129,0.1)]',
        text: 'text-favorable-400',
        bar: 'bg-favorable-500',
        ring: 'stroke-favorable-500',
      };
    } else if (index >= 75 || normRec.includes('buy')) {
      return {
        badge: 'bg-accent-500/10 text-accent-400 border-accent-500/20',
        text: 'text-accent-400',
        bar: 'bg-accent-500',
        ring: 'stroke-accent-500',
      };
    } else if (index >= 45 || normRec.includes('hold') || normRec.includes('neutral')) {
      return {
        badge: 'bg-caution-500/10 text-caution-400 border-caution-500/20',
        text: 'text-caution-400',
        bar: 'bg-caution-500',
        ring: 'stroke-caution-500',
      };
    } else if (index >= 30 || normRec.includes('sell')) {
      return {
        badge: 'bg-risk-500/10 text-risk-400 border-risk-500/20',
        text: 'text-risk-400',
        bar: 'bg-risk-500',
        ring: 'stroke-risk-500',
      };
    } else {
      return {
        badge: 'bg-risk-500/10 text-risk-400 border-risk-500/30 shadow-[0_0_15px_rgba(239,68,68,0.1)]',
        text: 'text-risk-400',
        bar: 'bg-risk-500',
        ring: 'stroke-risk-500',
      };
    }
  };

  // Rendimientos, máximo histórico y último piso: los calcula el backend con los cierres diarios y el precio en vivo
  // (antes salían de precalculated_performance.json, congelado en jul-2026).
  const renderPerfCell = (stock: Ticker, key: 'perf1M' | 'perfYTD' | 'perf1Y' | 'perf5Y') => {
    const val = stock.levels?.[key];
    if (val === null || val === undefined) return <td className="p-4 text-right text-slate-500 font-mono">-</td>;
    const color = val >= 0 ? 'text-favorable-400 font-bold' : 'text-risk-400 font-bold';
    return (
      <td className={`p-4 text-right font-mono ${color}`}>
        {val >= 0 ? '+' : ''}{val.toFixed(2)}%
      </td>
    );
  };

  const fmtDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale === 'es' ? 'es-ES' : 'en-US', { day: '2-digit', month: 'short', year: 'numeric' });
  const LV = locale === 'es'
    ? { ath: 'Máximo histórico', bottom: 'Último piso', price: 'Precio actual', date: 'Fecha', from: 'Distancia',
        athNote: 'Cierre más alto de la historia (ajustado por splits).', bottomNote: 'Mínimo de la corrección más reciente (caída de 10% o más desde un máximo; se cierra al marcar un máximo nuevo).',
        atAth: 'En máximo histórico', noBottom: 'Sin correcciones de 10% en la historia disponible' }
    : { ath: 'All-time high', bottom: 'Last bottom', price: 'Current price', date: 'Date', from: 'Distance',
        athNote: 'Highest close on record (split-adjusted).', bottomNote: 'Low of the most recent correction (a 10%+ drop from a high; it ends when a new high is set).',
        atAth: 'At all-time high', noBottom: 'No 10% correction in the available history' };

  // Celda de distancia al máximo histórico o al último piso: % arriba, nivel en $ abajo; al pasar el mouse, la fecha.
  const renderLevelCell = (stock: Ticker, kind: 'ath' | 'bottom', index: number = 0, total: number = 10) => {
    const lv = stock.levels;
    const level = kind === 'ath' ? lv?.ath : lv?.bottom;
    const date = kind === 'ath' ? lv?.athDate : lv?.bottomDate;
    const pct = kind === 'ath' ? lv?.fromAth : lv?.fromBottom;
    if (!lv || level == null || pct == null || !date) {
      return <td className="p-4 text-right text-slate-500 font-mono" title={kind === 'bottom' && lv ? LV.noBottom : undefined}>-</td>;
    }
    const atAth = kind === 'ath' && Math.abs(pct) < 0.01;
    const color = atAth ? 'text-accent-400' : pct >= 0 ? 'text-favorable-400' : 'text-risk-400';
    const isNearBottom = total > 2 && index >= total - 2;
    return (
      <td className="p-4 text-right font-mono relative group/lv hover:z-30 cursor-help">
        <div className={`font-bold ${color}`}>{atAth ? LV.atAth : `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`}</div>
        <div className="text-[10px] text-slate-500">${level.toFixed(2)}</div>
        <div className={`pointer-events-none absolute right-2 ${isNearBottom ? 'bottom-full mb-2' : 'top-full mt-2'} hidden group-hover/lv:flex flex-col gap-1.5 w-60 p-3 rounded-xl bg-slate-950 border border-slate-800 shadow-2xl text-left z-50`}>
          <div className="flex items-center justify-between border-b border-slate-900 pb-1.5 font-extrabold text-accent-400 text-[11px]">
            <span>{kind === 'ath' ? LV.ath : LV.bottom}</span>
            <span className="text-[10px] font-bold text-slate-400 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">{stock.symbol}</span>
          </div>
          <div className="flex justify-between text-[11px]"><span className="text-slate-400">{LV.date}:</span><strong className="text-accent-300">{fmtDate(date)}</strong></div>
          <div className="flex justify-between text-[11px]"><span className="text-slate-400">{kind === 'ath' ? LV.ath : LV.bottom}:</span><strong className="text-slate-100">${level.toFixed(2)}</strong></div>
          <div className="flex justify-between text-[11px]"><span className="text-slate-400">{LV.price}:</span><strong className="text-slate-100">${stock.price.toFixed(2)}</strong></div>
          <div className="flex justify-between text-[11px] pt-1 border-t border-slate-900"><span className="text-slate-400">{LV.from}:</span><strong className={color}>{pct > 0 ? '+' : ''}{pct.toFixed(2)}%</strong></div>
          <div className="text-[10px] text-slate-500 font-sans leading-snug">{kind === 'ath' ? LV.athNote : LV.bottomNote}</div>
        </div>
      </td>
    );
  };

  // Fundamentales TTM (EDGAR): valor arriba, cambio contra los 12 meses previos abajo; al pasar el mouse, el detalle.
  const FT = locale === 'es'
    ? { revenue: 'Ingresos (12 meses)', ebit: 'EBIT (12 meses)', margin: 'Margen operativo', pe: 'P/E', eps: 'EPS (12 meses)',
        now: 'Últimos 12 meses', prev: '12 meses previos', change: 'Cambio', last: 'Último trimestre', peNow: 'P/E hoy', pePrev: 'P/E hace 1 año',
        none: 'Sin 4 trimestres consecutivos recientes en EDGAR', noEbit: 'Sin dato en EDGAR (bancos y aseguradoras no reportan utilidad operativa) o faltan trimestres',
        revenueNote: 'Suma de los 4 trimestres más recientes reportados a la SEC (EDGAR).',
        ebitNote: 'Utilidad operativa (EBIT): ingresos menos costos y gastos de operación, antes de intereses e impuestos. Suma de 4 trimestres (EDGAR).',
        marginNote: 'EBIT ÷ ingresos de los últimos 12 meses; abajo, el cambio en puntos porcentuales contra los 12 meses previos.',
        peNote: 'Precio ÷ EPS diluido de los últimos 12 meses (EDGAR). Hace un año: el cierre de hace 12 meses ÷ el EPS de los 12 meses previos. Si baja, la acción está más barata respecto a sus utilidades.',
        epsNote: 'Utilidad por acción diluida, suma de los 4 trimestres más recientes (EDGAR), ajustada por splits.',
        noBase: 'Sin % (la base de hace un año era ≤ 0)' }
    : { revenue: 'Revenue (TTM)', ebit: 'EBIT (TTM)', margin: 'Operating margin', pe: 'P/E', eps: 'EPS (TTM)',
        now: 'Last 12 months', prev: 'Prior 12 months', change: 'Change', last: 'Latest quarter', peNow: 'P/E today', pePrev: 'P/E 1 year ago',
        none: 'No 4 recent consecutive quarters in EDGAR', noEbit: 'Not in EDGAR (banks and insurers do not report operating income) or missing quarters',
        revenueNote: 'Sum of the 4 most recent quarters reported to the SEC (EDGAR).',
        ebitNote: 'Operating income (EBIT): revenue minus operating costs and expenses, before interest and taxes. Sum of 4 quarters (EDGAR).',
        marginNote: 'EBIT ÷ revenue over the last 12 months; below, the change in percentage points vs the prior 12 months.',
        peNote: 'Price ÷ diluted EPS over the last 12 months (EDGAR). A year ago: the close 12 months ago ÷ EPS of the prior 12 months. A drop means the stock is cheaper relative to its earnings.',
        epsNote: 'Diluted earnings per share, sum of the 4 most recent quarters (EDGAR), split-adjusted.',
        noBase: 'No % (the base a year ago was ≤ 0)' };
  const fmtMoney = (v: number) => {
    const a = Math.abs(v);
    const [d, u] = a >= 1e12 ? [1e12, 'T'] : a >= 1e9 ? [1e9, 'B'] : a >= 1e6 ? [1e6, 'M'] : [1e3, 'K'];
    const x = a / (d as number);
    return `${v < 0 ? '−' : ''}$${x.toFixed(x >= 100 ? 0 : x >= 10 ? 1 : 2)}${u}`;
  };
  const fmtChg = (y: number | null | undefined, unit = '%') => (y == null ? '-' : `${y > 0 ? '+' : y < 0 ? '−' : ''}${Math.abs(y).toFixed(1)}${unit}`);
  const chgCls = (y: number | null | undefined) => (y == null ? 'text-slate-500' : y >= 0 ? 'text-favorable-400' : 'text-risk-400');

  type MetricRow = [label: string, value: string, cls?: string];
  const renderMetricCell = (
    stock: Ticker, index: number, total: number,
    m: { main: string; sub: string; subCls: string; title: string; rows: MetricRow[]; note: string } | null, none: string,
  ) => {
    if (!m) return <td className="p-4 text-right text-slate-500 font-mono" title={none}>-</td>;
    const isNearBottom = total > 2 && index >= total - 2;
    return (
      <td className="p-4 text-right font-mono relative group/ft hover:z-30 cursor-help">
        <div className="font-bold text-slate-200">{m.main}</div>
        <div className={`text-[10px] ${m.subCls}`}>{m.sub}</div>
        <div className={`pointer-events-none absolute right-2 ${isNearBottom ? 'bottom-full mb-2' : 'top-full mt-2'} hidden group-hover/ft:flex flex-col gap-1.5 w-64 p-3 rounded-xl bg-slate-950 border border-slate-800 shadow-2xl text-left z-50`}>
          <div className="flex items-center justify-between border-b border-slate-900 pb-1.5 font-extrabold text-accent-400 text-[11px]">
            <span>{m.title}</span>
            <span className="text-[10px] font-bold text-slate-400 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">{stock.symbol}</span>
          </div>
          {m.rows.map(([label, value, cls]) => (
            <div key={label} className="flex justify-between text-[11px]"><span className="text-slate-400">{label}:</span><strong className={cls ?? 'text-slate-100'}>{value}</strong></div>
          ))}
          <div className="text-[10px] text-slate-500 font-sans leading-snug">{m.note}</div>
        </div>
      </td>
    );
  };

  // Ingresos, EBIT y EPS: misma forma (TTM, 12 meses previos, cambio, último trimestre).
  const ttmMetric = (t: FundamentalTtm | null | undefined, title: string, note: string, fmt: (v: number) => string) => t ? {
    main: fmt(t.ttm), sub: fmtChg(t.yoy), subCls: chgCls(t.yoy), title, note,
    rows: [
      [FT.now, fmt(t.ttm)],
      [FT.prev, t.prev != null ? fmt(t.prev) : '-'],
      [FT.change, t.yoy != null ? fmtChg(t.yoy) : t.prev != null ? FT.noBase : '-', chgCls(t.yoy)],
      [FT.last, fmtDate(t.lastQuarter), 'text-accent-300'],
    ] as MetricRow[],
  } : null;
  const fmtEps = (v: number) => `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(2)}`;
  const renderRevenueCell = (s: Ticker, i: number, n: number) => renderMetricCell(s, i, n, ttmMetric(s.fundamentals?.revenue, FT.revenue, FT.revenueNote, fmtMoney), FT.none);
  const renderEbitCell = (s: Ticker, i: number, n: number) => renderMetricCell(s, i, n, ttmMetric(s.fundamentals?.ebit, FT.ebit, FT.ebitNote, fmtMoney), FT.noEbit);
  const renderMarginCell = (s: Ticker, i: number, n: number) => {
    const mg = s.fundamentals?.margin;
    const pp = mg && mg.prev != null ? mg.now - mg.prev : null;
    return renderMetricCell(s, i, n, mg ? {
      main: `${mg.now.toFixed(1)}%`, sub: fmtChg(pp, ' pp'), subCls: chgCls(pp), title: FT.margin, note: FT.marginNote,
      rows: [[FT.now, `${mg.now.toFixed(1)}%`], [FT.prev, mg.prev != null ? `${mg.prev.toFixed(1)}%` : '-'], [FT.change, fmtChg(pp, ' pp'), chgCls(pp)]],
    } : null, FT.noEbit);
  };
  // P/E y EPS: con EDGAR si hay trimestres suficientes; si no, el dato de Yahoo como antes (sin cambio anual).
  const renderPeCell = (s: Ticker, i: number, n: number) => {
    const pe = s.fundamentals?.pe;
    if (!pe) return <td className="p-4 text-right text-slate-300 font-bold font-mono">{s.pe ? `${s.pe.toFixed(2)}x` : 'N/A'}</td>;
    return renderMetricCell(s, i, n, {
      main: `${pe.now.toFixed(2)}x`, sub: fmtChg(pe.yoy), subCls: 'text-slate-400', title: FT.pe, note: FT.peNote,
      rows: [[FT.peNow, `${pe.now.toFixed(2)}x`], [FT.pePrev, `${pe.prev.toFixed(2)}x`], [FT.change, fmtChg(pe.yoy), 'text-slate-200']],
    }, FT.none);
  };
  const renderEpsCell = (s: Ticker, i: number, n: number) => {
    const m = ttmMetric(s.fundamentals?.eps, FT.eps, FT.epsNote, fmtEps);
    if (!m) return <td className="p-4 text-right text-slate-300 font-mono">{s.eps ? `$${s.eps.toFixed(2)}` : 'N/A'}</td>;
    return renderMetricCell(s, i, n, m, FT.none);
  };

  const getLocalizedRecommendation = (rec: string) => {
    const norm = rec.toLowerCase();
    if (norm.includes('strong buy')) return locale === 'es' ? 'Compra Fuerte' : 'Strong Buy';
    if (norm.includes('strong sell')) return locale === 'es' ? 'Venta Fuerte' : 'Strong Sell';
    if (norm.includes('buy')) return tCommon('buy');
    if (norm.includes('sell')) return tCommon('sell');
    if (norm.includes('hold')) return tCommon('hold');
    if (norm.includes('neutral')) return tCommon('neutral');
    return rec;
  };

  return (
    <div className="flex flex-col gap-8 w-full">
      {/* Controls: Search, Filter & Sort */}
      <div className="flex flex-col gap-4 p-6 rounded-2xl border border-slate-900 bg-slate-950/60 backdrop-blur-xl shadow-2xl">
        <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
          
          {/* Search bar */}
          <div className="relative w-full md:w-96">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
              <Search size={18} />
            </span>
            <input
              type="text"
              id="ticker-search"
              placeholder={tCommon('searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-accent-500/60 focus:ring-1 focus:ring-accent-500/30 transition-all"
            />
          </div>

          {/* Sort selection */}
          <div className="flex items-center gap-3 w-full md:w-auto justify-end">
            <span className="text-slate-400 text-xs font-semibold flex items-center gap-1">
              <ArrowUpDown size={14} />
              {locale === 'es' ? 'Ordenar por:' : 'Sort By:'}
            </span>
            <select
              id="ticker-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-200 rounded-xl px-3 py-2.5 focus:outline-none focus:border-accent-500 cursor-pointer"
            >
              <option value="score-desc">{tCommon('buyHoldIndex')} (↑)</option>
              <option value="score-asc">{tCommon('buyHoldIndex')} (↓)</option>
              <option value="symbol-asc">{tt('tickerAz')}</option>
              <option value="symbol-desc">{tt('tickerZa')}</option>
              <option value="price-desc">{tCommon('price')} (↑)</option>
              <option value="price-asc">{tCommon('price')} (↓)</option>
            </select>

            {/* View toggle */}
            <div className="flex bg-slate-900 border border-slate-800 rounded-xl p-0.5 ml-2 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-2 rounded-lg transition-all cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-slate-800 text-accent-400'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
                title={locale === 'es' ? 'Vista Cuadrícula' : 'Grid View'}
              >
                <LayoutGrid size={15} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-2 rounded-lg transition-all cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-slate-800 text-accent-400'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
                title={locale === 'es' ? 'Vista Tabla' : 'Table View'}
              >
                <List size={15} />
              </button>
            </div>
          </div>

        </div>

        {/* Sector Tabs (Scrollable) */}
        <div className="border-t border-slate-900/80 pt-4 flex flex-col gap-2">
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 flex items-center gap-1.5">
            <Filter size={12} />
            {tPrices('sector')}
          </span>
          <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-thin scrollbar-track-transparent scrollbar-thumb-slate-800">
            {sectors.map((sector) => {
              const isActive = selectedSector === sector;
              return (
                <button
                  key={sector}
                  onClick={() => setSelectedSector(sector)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer border ${
                    isActive
                      ? 'bg-accent-500/10 text-accent-400 border-accent-500/30'
                      : 'bg-slate-900/40 text-slate-400 border-slate-900 hover:bg-slate-900/80 hover:text-slate-200'
                  }`}
                >
                  {getSectorLabel(sector)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Grid count & summary */}
      <div className="flex justify-between items-center px-2">
        <p className="text-xs text-slate-400">
          {locale === 'es' ? 'Mostrando' : 'Showing'} <strong className="text-slate-100">{filteredEtfs.length + filteredCompanies.length}</strong> {locale === 'es' ? 'activos' : 'assets'} ({filteredEtfs.length} ETFs, {filteredCompanies.length} {locale === 'es' ? 'Empresas' : 'Companies'})
        </p>
      </div>

      {/* Results Catalog */}
      {/* Results Catalog */}
      {filteredEtfs.length === 0 && filteredCompanies.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-16 rounded-2xl border border-dashed border-slate-800 bg-slate-950/20 text-center gap-3">
          <Activity size={36} className="text-slate-600 animate-pulse" />
          <p className="text-sm font-semibold text-slate-400">
            {locale === 'es' ? 'No se encontraron activos coincidentes.' : 'No matching assets found.'}
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="flex flex-col gap-12">
          {/* ETFs Grid */}
          {filteredEtfs.length > 0 && (
            <div className="flex flex-col gap-5">
              <h3 className="text-sm font-extrabold uppercase tracking-widest text-accent-400 border-b border-slate-900 pb-2 flex items-center gap-2">
                <Sparkles size={14} className="text-accent-400 animate-pulse" />
                ETFs & Fondos Indexados ({filteredEtfs.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredEtfs.map((stock) => {
                  const styles = getRecommendationStyle(stock.recommendation, stock.buyHoldIndex);
                  const isBuy = stock.buyHoldIndex >= 75;
                  const changeColor = stock.changePercent >= 0 ? 'text-favorable-400' : 'text-risk-400';
                  
                  const radius = 24;
                  const strokeWidth = 4;
                  const circumference = 2 * Math.PI * radius;
                  const strokeDashoffset = circumference - (stock.buyHoldIndex / 100) * circumference;

                  return (
                    <Link
                      key={stock.symbol}
                      href={`/${locale}/prices/${stock.symbol}`}
                      className="group flex flex-col justify-between p-6 rounded-2xl border border-slate-900 bg-slate-950/40 backdrop-blur-sm relative overflow-hidden transition-all duration-300 hover:border-slate-800 hover:bg-slate-900/20 hover:-translate-y-1 shadow-lg hover:shadow-2xl"
                    >
                      <div className={`absolute top-0 left-0 w-full h-1 transition-all duration-300 group-hover:h-1.5 ${isBuy ? 'bg-accent-500' : 'bg-caution-500'}`} />
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-sm font-black tracking-wider uppercase bg-accent-500/15 text-accent-300 border border-accent-500/30 group-hover:bg-accent-500 group-hover:text-slate-950 group-hover:border-accent-400 shadow-[0_0_12px_rgba(20,184,166,0.15)] group-hover:shadow-[0_0_16px_rgba(20,184,166,0.4)] transition-all duration-200">
                              {stock.symbol}
                              <span className="text-xs opacity-70 group-hover:opacity-100 font-normal">→</span>
                            </span>
                            <span className="text-[10px] font-bold text-slate-400 border border-slate-800 rounded bg-slate-900/60 px-2 py-0.5">
                              {stock.sector}
                            </span>
                          </div>
                          <h3 className="text-xs text-slate-400 mt-1 truncate max-w-[160px] md:max-w-[200px]">
                            {stock.name}
                          </h3>
                        </div>
                        <span className={`text-[9px] font-bold border rounded px-2 py-0.5 uppercase tracking-wider ${styles.badge}`}>
                          {getLocalizedRecommendation(stock.recommendation)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between mt-6 pt-4 border-t border-slate-900/60">
                        <div className="flex flex-col gap-1">
                          <span className="text-[9px] uppercase tracking-wider text-slate-500 font-bold">{tCommon('price')}</span>
                          <span className="text-xl font-black text-white">${stock.price.toFixed(2)}</span>
                          <span className={`text-xs font-bold flex items-center gap-1 ${changeColor}`}>
                            {stock.changePercent >= 0 ? '+' : ''}{stock.changePercent.toFixed(2)}%
                          </span>
                        </div>
                        <div className="flex items-center gap-3 bg-slate-900/20 border border-slate-900/80 p-2.5 rounded-2xl">
                          <div className="relative w-14 h-14">
                            <svg className="w-full h-full transform -rotate-90">
                              <circle cx="28" cy="28" r={radius} fill="transparent" stroke="#1e293b" strokeWidth={strokeWidth} />
                              <circle cx="28" cy="28" r={radius} fill="transparent" className="transition-all duration-500 ease-out" stroke={isBuy ? TOKENS.accent : TOKENS.caution} strokeWidth={strokeWidth} strokeDasharray={circumference} strokeDashoffset={strokeDashoffset} strokeLinecap="round" />
                            </svg>
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span className="text-xs font-extrabold text-white">{stock.buyHoldIndex}</span>
                            </div>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[8px] uppercase tracking-wider text-slate-500 font-bold">{tt('buyHold')}</span>
                            <span className="text-[10px] uppercase font-bold text-slate-300">{tt('index')}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-4 items-center text-[10px] text-slate-500 mt-4 pt-3 border-t border-slate-900/40">
                        <span>{tPrices('pe')}: <strong className="text-slate-400">{stock.pe ? `${stock.pe}x` : 'N/A'}</strong></span>
                        <span>•</span>
                        <span>{tPrices('dy')}: <strong className="text-slate-400">{stock.dy ? `${stock.dy}%` : '0.00%'}</strong></span>
                        <span>•</span>
                        <span>{tt('capColon')} <strong className="text-slate-400">{stock.cap}</strong></span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Companies Grid */}
          {filteredCompanies.length > 0 && (
            <div className="flex flex-col gap-5">
              <h3 className="text-sm font-extrabold uppercase tracking-widest text-accent-400 border-b border-slate-900 pb-2 flex items-center gap-2">
                <Sparkles size={14} className="text-accent-400 animate-pulse" />
                {locale === 'es' ? 'Empresas' : 'Companies'} ({filteredCompanies.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredCompanies.map((stock) => {
                  const styles = getRecommendationStyle(stock.recommendation, stock.buyHoldIndex);
                  const isBuy = stock.buyHoldIndex >= 75;
                  const changeColor = stock.changePercent >= 0 ? 'text-favorable-400' : 'text-risk-400';
                  
                  const radius = 24;
                  const strokeWidth = 4;
                  const circumference = 2 * Math.PI * radius;
                  const strokeDashoffset = circumference - (stock.buyHoldIndex / 100) * circumference;

                  return (
                    <Link
                      key={stock.symbol}
                      href={`/${locale}/prices/${stock.symbol}`}
                      className="group flex flex-col justify-between p-6 rounded-2xl border border-slate-900 bg-slate-950/40 backdrop-blur-sm relative overflow-hidden transition-all duration-300 hover:border-slate-800 hover:bg-slate-900/20 hover:-translate-y-1 shadow-lg hover:shadow-2xl"
                    >
                      <div className={`absolute top-0 left-0 w-full h-1 transition-all duration-300 group-hover:h-1.5 ${isBuy ? 'bg-accent-500' : 'bg-caution-500'}`} />
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-sm font-black tracking-wider uppercase bg-accent-500/15 text-accent-300 border border-accent-500/30 group-hover:bg-accent-500 group-hover:text-slate-950 group-hover:border-accent-400 shadow-[0_0_12px_rgba(20,184,166,0.15)] group-hover:shadow-[0_0_16px_rgba(20,184,166,0.4)] transition-all duration-200">
                              {stock.symbol}
                              <span className="text-xs opacity-70 group-hover:opacity-100 font-normal">→</span>
                            </span>
                            <span className="text-[10px] font-bold text-slate-400 border border-slate-800 rounded bg-slate-900/60 px-2 py-0.5">
                              {stock.sector}
                            </span>
                          </div>
                          <h3 className="text-xs text-slate-400 mt-1 truncate max-w-[160px] md:max-w-[200px]">
                            {stock.name}
                          </h3>
                        </div>
                        <span className={`text-[9px] font-bold border rounded px-2 py-0.5 uppercase tracking-wider ${styles.badge}`}>
                          {getLocalizedRecommendation(stock.recommendation)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between mt-6 pt-4 border-t border-slate-900/60">
                        <div className="flex flex-col gap-1">
                          <span className="text-[9px] uppercase tracking-wider text-slate-500 font-bold">{tCommon('price')}</span>
                          <span className="text-xl font-black text-white">${stock.price.toFixed(2)}</span>
                          <span className={`text-xs font-bold flex items-center gap-1 ${changeColor}`}>
                            {stock.changePercent >= 0 ? '+' : ''}{stock.changePercent.toFixed(2)}%
                          </span>
                        </div>
                        <div className="flex items-center gap-3 bg-slate-900/20 border border-slate-900/80 p-2.5 rounded-2xl">
                          <div className="relative w-14 h-14">
                            <svg className="w-full h-full transform -rotate-90">
                              <circle cx="28" cy="28" r={radius} fill="transparent" stroke="#1e293b" strokeWidth={strokeWidth} />
                              <circle cx="28" cy="28" r={radius} fill="transparent" className="transition-all duration-500 ease-out" stroke={isBuy ? TOKENS.accent : TOKENS.caution} strokeWidth={strokeWidth} strokeDasharray={circumference} strokeDashoffset={strokeDashoffset} strokeLinecap="round" />
                            </svg>
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span className="text-xs font-extrabold text-white">{stock.buyHoldIndex}</span>
                            </div>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[8px] uppercase tracking-wider text-slate-500 font-bold">{tt('buyHold')}</span>
                            <span className="text-[10px] uppercase font-bold text-slate-300">{tt('index')}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-4 items-center text-[10px] text-slate-500 mt-4 pt-3 border-t border-slate-900/40">
                        <span>{tPrices('pe')}: <strong className="text-slate-400">{stock.pe ? `${stock.pe}x` : 'N/A'}</strong></span>
                        <span>•</span>
                        <span>{tPrices('dy')}: <strong className="text-slate-400">{stock.dy ? `${stock.dy}%` : '0.00%'}</strong></span>
                        <span>•</span>
                        <span>{tt('capColon')} <strong className="text-slate-400">{stock.cap}</strong></span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-12">
          {/* ETFs Table */}
          {filteredEtfs.length > 0 && (
            <div className="flex flex-col gap-4">
              <h3 className="text-sm font-extrabold uppercase tracking-widest text-accent-400 border-b border-slate-900 pb-2 flex items-center gap-2">
                <Sparkles size={14} className="text-accent-400 animate-pulse" />
                ETFs & Fondos Indexados ({filteredEtfs.length})
              </h3>
              <div className="max-h-[650px] overflow-auto border border-slate-900 rounded-xl bg-slate-950 shadow-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 z-30 bg-slate-950 text-slate-400 font-bold border-b border-slate-900 shadow-md">
                    <tr>
                      <th className="sticky left-0 top-0 z-40 bg-slate-950 p-3.5 px-4 whitespace-nowrap border-r border-slate-800/80 shadow-[4px_0_8px_-2px_rgba(0,0,0,0.5)]">{tCommon('ticker')}</th>
                      <th className="p-3.5 px-4 bg-slate-950 whitespace-nowrap">{tPrices('sector')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tCommon('price')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tCommon('change')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('perf1m')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('perfYtd')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('perf1y')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('perf5y')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap" title={LV.athNote}>{locale === 'es' ? 'Desde ATH' : 'From ATH'}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap" title={LV.bottomNote}>{locale === 'es' ? 'Desde último piso' : 'From Last Bottom'}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tPrices('cap')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tPrices('pe')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('forwardPe')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('epsTtm')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('divRate')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tPrices('dy')}</th>
                      <th className="p-3.5 px-4 text-center bg-slate-950 whitespace-nowrap">{tCommon('buyHoldIndex')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tCommon('recommendation')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900/60 font-mono">
                    {filteredEtfs.map((stock, index) => {
                      const styles = getRecommendationStyle(stock.recommendation, stock.buyHoldIndex);
                      const isBuy = stock.buyHoldIndex >= 75;
                      const changeColor = stock.changePercent >= 0 ? 'text-favorable-400' : 'text-risk-400';
                      
                      return (
                        <tr key={stock.symbol} className="hover:bg-slate-900/20 transition-colors">
                          <td className="sticky left-0 z-20 bg-slate-950 p-4 font-sans font-bold text-white whitespace-nowrap border-r border-slate-900 shadow-[4px_0_8px_-2px_rgba(0,0,0,0.5)]">
                            <Link href={`/${locale}/prices/${stock.symbol}`} className="group/ticker inline-flex flex-col items-start gap-1">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-black tracking-wider uppercase bg-accent-500/15 text-accent-300 border border-accent-500/30 group-hover/ticker:bg-accent-500 group-hover/ticker:text-slate-950 group-hover/ticker:border-accent-400 shadow-[0_0_12px_rgba(20,184,166,0.15)] group-hover/ticker:shadow-[0_0_16px_rgba(20,184,166,0.4)] group-hover/ticker:scale-105 transition-all duration-200 cursor-pointer">
                                {stock.symbol}
                                <span className="text-[10px] opacity-70 group-hover/ticker:opacity-100 font-normal">→</span>
                              </span>
                              <span className="block text-[10px] text-slate-400 font-medium normal-case truncate max-w-[160px] group-hover/ticker:text-slate-200 transition-colors">{stock.name}</span>
                            </Link>
                          </td>
                          <td className="p-4 font-sans whitespace-nowrap">
                            <span className="text-[10px] font-bold text-slate-400 bg-slate-900/40 border border-slate-800 rounded px-2 py-0.5">
                              {getSectorLabel(stock.sector)}
                            </span>
                          </td>
                          <td className="p-4 text-right text-slate-100 font-bold font-mono">${stock.price.toFixed(2)}</td>
                          <td className={`p-4 text-right font-bold font-mono ${changeColor}`}>
                            {stock.changePercent >= 0 ? '+' : ''}
                            {stock.changePercent.toFixed(2)}%
                          </td>
                          {renderPerfCell(stock, 'perf1M')}
                          {renderPerfCell(stock, 'perfYTD')}
                          {renderPerfCell(stock, 'perf1Y')}
                          {renderPerfCell(stock, 'perf5Y')}
                          {renderLevelCell(stock, 'ath', index, filteredEtfs.length)}
                          {renderLevelCell(stock, 'bottom', index, filteredEtfs.length)}
                          <td className="p-4 text-right text-slate-300 font-mono">{stock.cap || 'N/A'}</td>
                          <td className="p-4 text-right text-slate-300 font-bold font-mono">{stock.pe ? `${stock.pe.toFixed(2)}x` : 'N/A'}</td>
                          <td className="p-4 text-right text-slate-400 font-mono">{stock.forwardPe ? `${stock.forwardPe.toFixed(2)}x` : 'N/A'}</td>
                          <td className="p-4 text-right text-slate-300 font-mono">{stock.eps ? `$${stock.eps.toFixed(2)}` : 'N/A'}</td>
                          <td className="p-4 text-right text-slate-400 font-mono">{stock.dividendRate ? `$${stock.dividendRate.toFixed(2)}` : '$0.00'}</td>
                          <td className="p-4 text-right text-favorable-400/90 font-bold font-mono">{stock.dy ? `${stock.dy.toFixed(2)}%` : '0.00%'}</td>
                          <td className="p-4 text-center font-extrabold text-sm">
                            <span className={`${isBuy ? 'text-accent-400' : 'text-caution-400'}`}>
                              {stock.buyHoldIndex}
                            </span>
                          </td>
                          <td className="p-4 text-right font-sans whitespace-nowrap">
                            <Link href={`/${locale}/prices/${stock.symbol}`}>
                              <span className={`text-[9px] font-bold border rounded-md px-2 py-0.5 uppercase tracking-wider ${styles.badge}`}>
                                {getLocalizedRecommendation(stock.recommendation)}
                              </span>
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Companies Table */}
          {filteredCompanies.length > 0 && (
            <div className="flex flex-col gap-4">
              <h3 className="text-sm font-extrabold uppercase tracking-widest text-accent-400 border-b border-slate-900 pb-2 flex items-center gap-2">
                <Sparkles size={14} className="text-accent-400 animate-pulse" />
                {locale === 'es' ? 'Empresas' : 'Companies'} ({filteredCompanies.length})
              </h3>
              <div className="max-h-[650px] overflow-auto border border-slate-900 rounded-xl bg-slate-950 shadow-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 z-30 bg-slate-950 text-slate-400 font-bold border-b border-slate-900 shadow-md">
                    <tr>
                      <th className="sticky left-0 top-0 z-40 bg-slate-950 p-3.5 px-4 whitespace-nowrap border-r border-slate-800/80 shadow-[4px_0_8px_-2px_rgba(0,0,0,0.5)]">{tCommon('ticker')}</th>
                      <th className="p-3.5 px-4 bg-slate-950 whitespace-nowrap">{tPrices('sector')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tCommon('price')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tCommon('change')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('perf1m')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('perfYtd')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('perf1y')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('perf5y')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap" title={LV.athNote}>{locale === 'es' ? 'Desde ATH' : 'From ATH'}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap" title={LV.bottomNote}>{locale === 'es' ? 'Desde último piso' : 'From Last Bottom'}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tPrices('cap')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap" title={FT.revenueNote}>{FT.revenue}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap" title={FT.ebitNote}>{FT.ebit}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap" title={FT.marginNote}>{FT.margin}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tPrices('pe')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('forwardPe')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('epsTtm')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tt('divRate')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tPrices('dy')}</th>
                      <th className="p-3.5 px-4 text-center bg-slate-950 whitespace-nowrap">{tCommon('buyHoldIndex')}</th>
                      <th className="p-3.5 px-4 text-right bg-slate-950 whitespace-nowrap">{tCommon('recommendation')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900/60 font-mono">
                    {filteredCompanies.map((stock, index) => {
                      const styles = getRecommendationStyle(stock.recommendation, stock.buyHoldIndex);
                      const isBuy = stock.buyHoldIndex >= 75;
                      const changeColor = stock.changePercent >= 0 ? 'text-favorable-400' : 'text-risk-400';
                      
                      return (
                        <tr key={stock.symbol} className="hover:bg-slate-900/20 transition-colors">
                          <td className="sticky left-0 z-20 bg-slate-950 p-4 font-sans font-bold text-white whitespace-nowrap border-r border-slate-900 shadow-[4px_0_8px_-2px_rgba(0,0,0,0.5)]">
                            <Link href={`/${locale}/prices/${stock.symbol}`} className="group/ticker inline-flex flex-col items-start gap-1">
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-black tracking-wider uppercase bg-accent-500/15 text-accent-300 border border-accent-500/30 group-hover/ticker:bg-accent-500 group-hover/ticker:text-slate-950 group-hover/ticker:border-accent-400 shadow-[0_0_12px_rgba(20,184,166,0.15)] group-hover/ticker:shadow-[0_0_16px_rgba(20,184,166,0.4)] group-hover/ticker:scale-105 transition-all duration-200 cursor-pointer">
                                {stock.symbol}
                                <span className="text-[10px] opacity-70 group-hover/ticker:opacity-100 font-normal">→</span>
                              </span>
                              <span className="block text-[10px] text-slate-400 font-medium normal-case truncate max-w-[160px] group-hover/ticker:text-slate-200 transition-colors">{stock.name}</span>
                            </Link>
                          </td>
                          <td className="p-4 font-sans whitespace-nowrap">
                            <span className="text-[10px] font-bold text-slate-400 bg-slate-900/40 border border-slate-800 rounded px-2 py-0.5">
                              {getSectorLabel(stock.sector)}
                            </span>
                          </td>
                          <td className="p-4 text-right text-slate-100 font-bold font-mono">${stock.price.toFixed(2)}</td>
                          <td className={`p-4 text-right font-bold font-mono ${changeColor}`}>
                            {stock.changePercent >= 0 ? '+' : ''}
                            {stock.changePercent.toFixed(2)}%
                          </td>
                          {renderPerfCell(stock, 'perf1M')}
                          {renderPerfCell(stock, 'perfYTD')}
                          {renderPerfCell(stock, 'perf1Y')}
                          {renderPerfCell(stock, 'perf5Y')}
                          {renderLevelCell(stock, 'ath', index, filteredCompanies.length)}
                          {renderLevelCell(stock, 'bottom', index, filteredCompanies.length)}
                          <td className="p-4 text-right text-slate-300 font-mono">{stock.cap || 'N/A'}</td>
                          {renderRevenueCell(stock, index, filteredCompanies.length)}
                          {renderEbitCell(stock, index, filteredCompanies.length)}
                          {renderMarginCell(stock, index, filteredCompanies.length)}
                          {renderPeCell(stock, index, filteredCompanies.length)}
                          <td className="p-4 text-right text-slate-400 font-mono">{stock.forwardPe ? `${stock.forwardPe.toFixed(2)}x` : 'N/A'}</td>
                          {renderEpsCell(stock, index, filteredCompanies.length)}
                          <td className="p-4 text-right text-slate-400 font-mono">{stock.dividendRate ? `$${stock.dividendRate.toFixed(2)}` : '$0.00'}</td>
                          <td className="p-4 text-right text-favorable-400/90 font-bold font-mono">{stock.dy ? `${stock.dy.toFixed(2)}%` : '0.00%'}</td>
                          <td className="p-4 text-center font-extrabold text-sm">
                            <span className={`${isBuy ? 'text-accent-400' : 'text-caution-400'}`}>
                              {stock.buyHoldIndex}
                            </span>
                          </td>
                          <td className="p-4 text-right font-sans whitespace-nowrap">
                            <Link href={`/${locale}/prices/${stock.symbol}`}>
                              <span className={`text-[9px] font-bold border rounded-md px-2 py-0.5 uppercase tracking-wider ${styles.badge}`}>
                                {getLocalizedRecommendation(stock.recommendation)}
                              </span>
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
