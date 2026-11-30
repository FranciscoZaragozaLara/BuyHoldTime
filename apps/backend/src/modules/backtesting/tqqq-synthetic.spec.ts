import { synthTqqq, synthTqqqAuto, synthTqqqMap, TQQQ_SYNTH_CFG } from './tqqq-synthetic';

describe('TQQQ sintético', () => {
  const dates = ['2010-02-08', '2010-02-09', '2010-02-10', '2010-02-11', '2010-02-12'];
  test('antes del primer precio real: 3× QQQ diario menos financiamiento y comisión, empatado con el real', () => {
    const qqq = [100, 102, 101, 103, 104];
    const real = [null, null, null, 50, 51.4];
    const rate = [0.1, 0.1, 0.1, 0.1, 0.1];
    const { px, realFrom } = synthTqqq(dates, qqq, rate, real);
    expect(realFrom).toBe('2010-02-11');
    expect(px.slice(3)).toEqual([50, 51.4]); // el real no cambia
    const cost = (2 * (0.001 + TQQQ_SYNTH_CFG.spread) + TQQQ_SYNTH_CFG.fee) / 252; // synthTqqq usa el margen que recibe (por defecto el del índice)
    expect(px[2]).toBeCloseTo(50 / (1 + 3 * (103 / 101 - 1) - cost), 8);
    expect(px[0]).toBeCloseTo((px[1] as number) / (1 + 3 * (102 / 100 - 1) - cost), 8);
  });
  test('sin TQQQ real devuelve la serie tal cual; sin QQQ no extiende', () => {
    expect(synthTqqq(dates, [1, 1, 1, 1, 1], [], [null, null, null, null, null]).realFrom).toBeNull();
    expect(synthTqqq(dates, [null, null, 101, 103, 104], [], [null, null, null, 50, 51]).px.slice(0, 2)).toEqual([null, null]);
  });
  test('usa el índice ^NDX si cubre el tramo; si no, QQQ con su margen', () => {
    const qqq = [100, 102, 101, 103, 104], real = [null, null, null, 50, 51.4];
    const ndx = [4000, 4040, 4080, 4120, null];
    const a = synthTqqqAuto(dates, ndx, qqq, [], real);
    expect(a.base).toBe('ndx');
    expect(a.px[2]).toBeCloseTo(50 / (1 + 3 * (4120 / 4080 - 1) - (2 * TQQQ_SYNTH_CFG.spread + TQQQ_SYNTH_CFG.fee) / 252), 8);
    const b = synthTqqqAuto(dates, [null, null, null, null, null], qqq, [], real);
    expect(b.base).toBe('qqq');
    expect(b.px[2]).toBeCloseTo(50 / (1 + 3 * (103 / 101 - 1) - (2 * TQQQ_SYNTH_CFG.spreadQqq + TQQQ_SYNTH_CFG.fee) / 252), 8);
  });
  test('mapa por fecha', () => {
    const r = synthTqqqMap(new Map([['2010-02-10', 4000], ['2010-02-11', 4120]]), new Map([['2010-02-10', 100], ['2010-02-11', 103]]), new Map(), new Map([['2010-02-11', 50]]));
    expect(r).toMatchObject({ realFrom: '2010-02-11', base: 'ndx' });
    expect(r.map.get('2010-02-10')).toBeCloseTo(50 / (1 + 3 * 0.03 - (2 * TQQQ_SYNTH_CFG.spread + TQQQ_SYNTH_CFG.fee) / 252), 8);
  });
});
