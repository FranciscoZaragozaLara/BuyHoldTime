import { isNewNearStreak, t0NearCard, t1NearCard } from './signal-alerts';
import type { CardBase } from './card-context';

const base = { route: 'Nasdaq-100 (QQQ / TQQQ)', date: '2026-11-24', instruments: [], bht: { value: 53.9, band: 'Neutral', trend: 'Tendencia bajista', trendRead: null }, matrix: null, link: null,
  drawdown: { title: 'Episodio de caída', rows: [] }, sellCycle: null, netState: null, ctx: { regime: 'DOWNTREND', one: 'QQQ', sma: null } } as CardBase;

describe('avisos cercanos', () => {
  test('racha nueva tras más de 5 días naturales sin aviso', () => {
    expect(isNewNearStreak(null, '2026-11-23')).toBe(true);
    expect(isNewNearStreak('2026-11-23', '2026-11-24')).toBe(false);
    expect(isNewNearStreak('2026-11-25', '2026-11-27')).toBe(false); // Thanksgiving en medio
    expect(isNewNearStreak('2026-11-27', '2026-12-04')).toBe(true);
  });

  test('cerca de T1: lo que falta, volatilidad y advertencia', () => {
    const c = t1NearCard({ date: '2026-11-24', price: 638.1, missing: ['noVeto', 'volVote'] }, base, { ratio: 1.035, vix: 26.36, vixMax20: 35.89 });
    expect(c).toMatchObject({ tone: 'near1', badge: 'AVISO · CERCA DE T1', episode: { title: 'Episodio de caída' } });
    expect(c.missing).toEqual(['sin veto de crédito', 'voto de volatilidad']);
    expect(c.facts).toEqual([{ label: 'VIX/VIX3M', value: '1.035' }, { label: 'VIX vs máx. 20 días', value: '-26.6%' }, { label: 'Condiciones', value: 'faltan 2' }]);
    expect(c.lead).toContain('El modelo no compra');
    expect(c.bht.trendRead).toBe('El S&P 500 está debajo de su SMA 200: si se decide una compra parcial, mejor por tramos.');
  });

  test('capitulación cercana: velocidad, pánico, en vivo y texto cauteloso', () => {
    const c = t0NearCard({ date: '2026-11-20', price: 608.45, missing: ['depth', 'speed', 'panic'] }, { ...base, live: true }, { ratio: 1.16, vix: 35.89, vixMax20: 35.89, speed10: -7.26 });
    expect(c).toMatchObject({ tone: 'near0', badge: 'AVISO · CAPITULACIÓN CERCANA', live: true });
    expect(c.lead).toContain('datos en vivo antes del cierre');
    expect(c.facts[0]).toEqual({ label: 'Caída en 10 días', value: '-7.3%' });
    expect(c.missing).toEqual(['profundidad de la caída', 'velocidad de la caída (10 días)', 'pánico (VIX/VIX3M > 1.20)']);
    expect(c.caution).toContain('bajas adicionales de 2–22%');
  });
});
