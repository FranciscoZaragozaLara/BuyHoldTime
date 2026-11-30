import { bandChangeCard, confirmedChangeOn, regimeChangeCard, switchCard } from './market-changes';
import { renderTelegram, subjectOf } from './alert-card';
import { prevWeekday, SignalAlertsService } from './signal-alerts.service';
import type { CardBase } from './card-context';

const D = ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20'];

describe('cambio confirmado (3 cierres)', () => {
  const S = ['P', 'P', 'D', 'P', 'D', 'D', 'D', 'D', 'P'];
  test('solo el día en que se cumplen 3 cierres seguidos en el nuevo estado', () => {
    expect(confirmedChangeOn(D, S, '2026-11-17')).toBeNull(); // 2 cierres
    expect(confirmedChangeOn(D, S, '2026-11-18')).toEqual({ date: '2026-11-18', since: '2026-11-16', from: 'P', to: 'D' });
    expect(confirmedChangeOn(D, S, '2026-11-19')).toBeNull(); // ya confirmado
    expect(confirmedChangeOn(D, S, '2026-11-12')).toBeNull(); // un solo cierre (rozó el borde)
    expect(confirmedChangeOn(D, S, '2026-11-14')).toBeNull(); // sin datos ese día
  });
  test('los días sin dato no rompen la racha', () => {
    expect(confirmedChangeOn(D, [0, 0, 1, null, 1, 1, 1, 1, 1], '2026-11-17')).toMatchObject({ from: 0, to: 1, since: '2026-11-12' });
  });
});

const base = { route: 'Nasdaq-100 (QQQ / TQQQ)', date: '2026-11-19', instruments: [], link: null, matrix: null,
  bht: { value: 59.3, band: 'Neutral', trend: 'Tendencia bajista', trendRead: 'Lectura general' },
  drawdown: { title: 'Episodio de caída', rows: [] }, sellCycle: null, netState: null, ctx: { regime: 'DOWNTREND', one: 'QQQ', sma: null } } as CardBase;

describe('tarjetas de cambio', () => {
  test('régimen: de corrección a tendencia bajista, sin orden de compra ni venta', () => {
    const c = regimeChangeCard({ date: '2026-11-19', since: '2026-11-17', from: 'PULLBACK', to: 'DOWNTREND' }, base);
    expect(c).toMatchObject({ tone: 'regime', badge: 'CAMBIO DE RÉGIMEN', title: 'Corrección → Tendencia bajista', route: 'Mercado · S&P 500 y BHT', episode: { title: 'Episodio de caída' } });
    expect(c.lead).toContain('El S&P 500 lleva 3 cierres seguidos abajo de su SMA 50 y de su SMA 200');
    expect(c.lead).toContain('si QQQ pierde su propia SMA 200 después de una venta del ciclo, puede activarse V5');
    expect(c.lead).toContain('No es una orden');
    expect(c.bht.trendRead).toBeNull();
    expect(c.facts[2]).toEqual({ label: 'Primer cierre', value: '17 nov 2026' });
    expect(subjectOf(c, 'BuyHoldTime')).toBe('🧭 BuyHoldTime: CAMBIO DE RÉGIMEN · Corrección → Tendencia bajista — Mercado · S&P 500 y BHT · 19 nov 2026');
    expect(renderTelegram(c, 'BuyHoldTime')).not.toMatch(/&(?!amp;|lt;|gt;|quot;)/);
  });
  test('banda: subir a 70+ activa la escalera de venta; bajar de 70 la desactiva por valuación', () => {
    const up = bandChangeCard({ date: '2026-05-18', since: '2026-05-14', from: 3, to: 4 }, { ...base, bht: { ...base.bht, value: 71.2 } });
    expect(up).toMatchObject({ tone: 'band', badge: 'CAMBIO DE BANDA BHT', title: 'Codicia → Codicia extrema' });
    expect(up.lead).toMatch(/^El BHT lleva 5 cierres en 70 o más \(hoy 71\.2\)/);
    expect(up.lead).toContain('la escalera de venta queda activa');
    const down = bandChangeCard({ date: '2026-06-05', since: '2026-06-03', from: 4, to: 3 }, { ...base, bht: { ...base.bht, value: 68 } });
    expect(down.lead).toMatch(/^El BHT lleva 5 cierres debajo de 70/);
    expect(down.lead).toContain('V1–V4 no se activan');
    expect(down.facts[1]).toEqual({ label: 'Ahora', value: 'Codicia · 62–69' });
    expect(bandChangeCard({ date: '2026-11-18', since: '2026-11-16', from: 3, to: 2 }, base).lead).toContain('V5 (tendencia rota) sigue posible con BHT ≥ 60');
    expect(bandChangeCard({ date: '2022-09-26', since: '2022-09-22', from: 2, to: 1 }, base).lead).toContain('Ds con BHT < 45');
  });
});

describe('interruptor de TQQQ', () => {
  test('tarjeta de salida a QQQ y de regreso a TQQQ', () => {
    const off = switchCard({ date: '2026-11-05', on: false, frac: 0, vol: 0.3128, qqq: 647.05, bht: 60 }, { off: 0.3, on: 0.25, cheapBht: 15 }, base);
    expect(off).toMatchObject({ tone: 'switch', badge: 'TQQQ · INTERRUPTOR DE VOLATILIDAD', title: 'De TQQQ a QQQ', route: 'Estrategia TQQQ (señales de QQQ)' });
    expect(off.lead).toContain('subió a 31.3% anual (más de 30%)');
    expect(off.facts).toEqual([{ label: 'Volatilidad 20 días QQQ', value: '31.3%' }, { label: 'Parte invertida en', value: 'QQQ' }, { label: 'Precio QQQ', value: '$647.05' }]);
    const on = switchCard({ date: '2026-07-20', on: true, frac: 1, vol: 0.238, qqq: 696.06, bht: 66 }, { off: 0.3, on: 0.25, cheapBht: 15 }, base);
    expect(on.title).toBe('De regreso a TQQQ');
    expect(on.lead).toContain('bajó a 23.8% anual (menos de 25%)');
    expect(off.caution).toBeUndefined();
  });
  test('mitad y mitad con BHT ultra barato, con la advertencia de 2009', () => {
    const h = switchCard({ date: '2009-01-20', on: false, frac: 0.5, vol: 0.52, qqq: 24.24, bht: 4.2 }, { off: 0.3, on: 0.25, cheapBht: 15 }, base);
    expect(h.title).toBe('Mitad TQQQ / mitad QQQ (BHT ultra barato)');
    expect(h.lead).toContain('el BHT bajó a 4.2, debajo de 15');
    expect(h.facts[1]).toEqual({ label: 'Parte invertida en', value: '½ TQQQ · ½ QQQ' });
    expect(h.caution).toContain('TQQQ cayó otro 25.9%');
  });
});

describe('servicio de avisos', () => {
  // Un canal configurado (valores ficticios; deliver está simulado y no envía nada).
  const env = { ...process.env };
  beforeAll(() => { process.env.TELEGRAM_BOT_TOKEN = 'test'; process.env.TELEGRAM_CHAT_ID = '1'; });
  afterAll(() => { process.env = env; });
  test('día hábil anterior', () => {
    expect(prevWeekday('2026-11-24')).toBe('2026-11-23');
    expect(prevWeekday('2026-11-28')).toBe('2026-11-27'); // sábado → viernes
    expect(prevWeekday('2026-11-30')).toBe('2026-11-27'); // lunes → viernes
  });

  test('cada acción se envía una vez; si ningún canal entrega se registra el error y se reintenta', async () => {
    const runs: any[] = [];
    const prisma: any = { dataSourceRun: {
      findFirst: jest.fn(async ({ where }: any) => runs.find((r) => r.source === where.source && r.process === where.process && r.status === where.status) ?? null),
      create: jest.fn(async ({ data }: any) => runs.push(data)),
    } };
    const svc = new SignalAlertsService({} as any, prisma);
    const card = () => regimeChangeCard({ date: '2026-11-19', since: '2026-11-17', from: 'PULLBACK', to: 'DOWNTREND' }, base);
    const ok = jest.spyOn(svc, 'deliver').mockResolvedValueOnce([]).mockResolvedValue(['k:telegram']);
    expect(await (svc as any).once('regime:P>D:2026-11-19', card)).toEqual([]);
    expect(runs.at(-1)).toMatchObject({ source: 'signal_alerts', status: 'error' });
    expect(await (svc as any).once('regime:P>D:2026-11-19', card)).toEqual(['k:telegram']);
    expect(runs.at(-1)).toMatchObject({ status: 'ok', process: 'regime:P>D:2026-11-19' });
    // Otra instancia (reinicio): lo encuentra en data_source_runs y no lo repite.
    const again = new SignalAlertsService({} as any, prisma);
    const d2 = jest.spyOn(again, 'deliver');
    expect(await (again as any).once('regime:P>D:2026-11-19', card)).toEqual([]);
    expect(d2).not.toHaveBeenCalled();
    expect(ok).toHaveBeenCalledTimes(2);
  });
});
