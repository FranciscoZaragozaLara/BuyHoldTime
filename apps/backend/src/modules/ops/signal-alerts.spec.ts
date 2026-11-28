import { isNewNearStreak, t0NearMessage, t1NearMessage } from './signal-alerts';

describe('aviso «cerca de T1»', () => {
  test('racha nueva tras más de 5 días naturales sin aviso', () => {
    expect(isNewNearStreak(null, '2026-11-23')).toBe(true);
    expect(isNewNearStreak('2026-11-23', '2026-11-24')).toBe(false);
    expect(isNewNearStreak('2026-11-25', '2026-11-27')).toBe(false); // Thanksgiving en medio
    expect(isNewNearStreak('2026-11-27', '2026-12-04')).toBe(true);
  });

  test('mensaje: datos del día, lo que falta y la leyenda de no recomendación', () => {
    const m = t1NearMessage({
      route: 'qqq', near: { date: '2026-11-24', price: 638.1, missing: ['noVeto', 'volVote'] },
      dd: -16.0, bht: 53.9, ratio: 1.035, vix: 26.36, vixMax20: 35.89,
    }, 'BuyHoldTime');
    expect(m.subject).toBe('BuyHoldTime: cerca de T1 en Nasdaq-100 (QQQ / TQQQ)');
    expect(m.text).toContain('cerca de la ventana de compra T1 (2026-11-24)');
    expect(m.text).toContain('Precio 638.10 · caída -16.0% desde su máximo · BHT 53.9');
    expect(m.text).toContain('VIX/VIX3M 1.035 · VIX 26.36 (26.6% debajo de su máximo de 20 días)');
    expect(m.text).toContain('Falta para T1: sin veto de crédito, voto de volatilidad');
    expect(m.text).toContain('Lectura del modelo, no recomendación.');
  });

  test('capitulación cercana: datos, lo que falta, aviso en vivo y texto cauteloso', () => {
    const m = t0NearMessage({
      route: 'qqq', near: { date: '2026-11-20', price: 608.45, missing: ['depth', 'speed', 'panic'] },
      dd: -19.9, bht: 50.3, ratio: 1.16, vix: 35.89, vixMax20: 35.89, speed10: -7.26, live: true,
    }, 'BuyHoldTime');
    expect(m.subject).toBe('BuyHoldTime: capitulación cercana en Nasdaq-100 (QQQ / TQQQ) (antes del cierre)');
    expect(m.text).toContain('datos en vivo antes del cierre');
    expect(m.text).toContain('caída -19.9% desde su máximo · -7.3% en 10 días');
    expect(m.text).toContain('Falta para T0: profundidad de la caída, velocidad de la caída (10 días), pánico (VIX/VIX3M > 1.20)');
    expect(m.text).toContain('bajas adicionales de 2–22%');
    expect(m.text).toContain('Lectura del modelo, no recomendación.');
  });
});
