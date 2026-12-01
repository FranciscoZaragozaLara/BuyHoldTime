import { lagBusinessDays, lagSeries, withPubLag, PUB_LAG_BDAYS, PUB_LAG_DAYS, getMarginGdpRatio, computeThermoDay, releaseKeyedSeries, releaseKeyedMaps, computeThermoLive, asOfRelease } from './thermo-history';

describe('rezago de publicación', () => {
  it('corre las fechas y no corre dos veces', () => {
    const m = new Map([['2026-10-01', 1]]);
    const l = lagSeries(m, 50);
    expect([...l.keys()]).toEqual(['2026-11-20']);
    expect(lagSeries(l, 50)).toBe(l);
    expect(lagSeries(m, 50)).toBe(l); // memorizado
  });
  it('solo toca las series con rezago', () => {
    const s = { FINRA_DEBIT: new Map([['2026-10-01', 1]]), VIXCLS: new Map([['2026-10-01', 20]]) };
    const L = withPubLag(s);
    expect(L.VIXCLS).toBe(s.VIXCLS);
    expect(L.FINRA_DEBIT.has('2026-10-01')).toBe(false);
    expect(PUB_LAG_DAYS.GDP).toBe(120);
  });
  it('el dato FINRA de octubre no se ve antes de su publicación', () => {
    const s = withPubLag({
      FINRA_DEBIT: new Map([['2026-09-01', 1000], ['2026-10-01', 2000]]),
      GDP: new Map([['2026-04-01', 100]]),
    });
    expect(getMarginGdpRatio(s, '2026-11-10')).toBeCloseTo(1); // aún septiembre
    expect(getMarginGdpRatio(s, '2026-11-21')).toBeCloseTo(2); // ya octubre
  });
  it('computeThermoDay acepta series ya corridas sin correrlas otra vez', () => {
    const s = { VIXCLS: new Map([['2026-11-20', 20]]), MSACSR: new Map([['2026-09-01', 9]]) };
    const a = computeThermoDay('2026-11-20', s, { cape: null, ratio: null });
    const b = computeThermoDay('2026-11-20', withPubLag(s), { cape: null, ratio: null });
    expect(b).toEqual(a);
    expect(a!.parts.find((p) => p.key === 'MS')?.value).toBe(9);
  });
});

import { creditFromBaa, HY_BAA_SCALE } from './thermo-history';
describe('serie de crédito del modelo', () => {
  it('es 1.913477 × BAA10Y (la misma escala del histórico) y se memoriza por mapa', () => {
    const baa = new Map([['2008-12-15', 6.1]]);
    const c = creditFromBaa(baa)!;
    expect(c.get('2008-12-15')).toBeCloseTo(11.6722, 3);
    expect(creditFromBaa(baa)).toBe(c);
    expect(HY_BAA_SCALE).toBe(1.913477);
  });
});

describe('rezago en días hábiles de las series diarias de FRED', () => {
  test('BAA10Y y tasas llegan 2 días hábiles después (el fin de semana no cuenta)', () => {
    expect(PUB_LAG_BDAYS).toMatchObject({ BAA10Y: 2, DGS2: 2, DGS30: 2 });
    const m = new Map([['2026-11-24', 1.61], ['2026-11-27', 1.56]]); // martes y viernes
    const l = lagBusinessDays(m, 2);
    expect([...l.entries()]).toEqual([['2026-11-26', 1.61], ['2026-12-01', 1.56]]); // jueves; viernes → martes
    expect(lagBusinessDays(l, 2)).toBe(l); // no se encadena
    expect(lagBusinessDays(m, 2)).toBe(l); // memorizado
  });
  test('withPubLag corre BAA10Y y deja igual la tasa de la Fed', () => {
    const fed = new Map([['2026-11-24', 4.5]]);
    const L = withPubLag({ BAA10Y: new Map([['2026-11-24', 1.61]]), DFEDTARU: fed } as any);
    expect([...L.BAA10Y.keys()]).toEqual(['2026-11-26']);
    expect(L.DFEDTARU).toBe(fed);
  });
});

describe('series mensuales por fecha real de publicación', () => {
  test('claves con el rezago fijo; un dato que llegó tarde se oculta hasta su llegada', () => {
    const m = releaseKeyedSeries([
      { d: '2026-10-01', v: 337.476, rel: '2026-11-10' },  // octubre: salió el 10-nov, antes de su clave (13-nov)
      { d: '2026-09-01', v: 336.0, rel: '2026-10-24' },    // septiembre: 53 días (clave 14-oct) → oculto hasta el 24
      { d: '2001-05-01', v: 177.5, rel: '2026-08-21' },    // carga masiva: no creíble → solo el rezago fijo
      { d: '2026-08-01', v: 335.0, rel: null },
    ], 43);
    expect([...m.keys()]).toEqual(['2001-06-13', '2026-09-13', '2026-10-14', '2026-11-13']);
    expect(withPubLag({ CPIAUCSL: m } as any).CPIAUCSL).toBe(m); // no se vuelve a correr
    expect(asOfRelease(m, '2026-10-13')).toBe(m);
    const oct20 = asOfRelease(m, '2026-10-20')!;
    expect(oct20.has('2026-10-14')).toBe(false);               // aún no llegaba: cuenta agosto
    expect(asOfRelease(m, '2026-10-21')).toBe(oct20);           // memorizado
    expect(asOfRelease(m, '2026-10-24')).toBe(m);               // ya llegó
    expect(withPubLag({ CPIAUCSL: oct20 } as any).CPIAUCSL).toBe(oct20);
  });
  test('el crecimiento anual compara el mismo trimestre aunque el del año anterior haya salido tarde', () => {
    // PIB: 3T-2025 salió el 23-dic-2025 (cierre de gobierno); 3T-2026 a tiempo. Clave fija = fecha + 120.
    const g = releaseKeyedSeries([
      { d: '2025-04-01', v: 100, rel: '2025-07-30' }, { d: '2025-07-01', v: 101, rel: '2025-12-23' },
      { d: '2026-04-01', v: 103, rel: '2026-07-30' }, { d: '2026-07-01', v: 104, rel: '2026-10-29' },
    ], 120);
    const at = asOfRelease(g, '2026-11-24')!;
    expect(at.get('2026-10-29')).toBe(104);
    expect(at.get('2025-10-29')).toBe(101); // un año antes cae en el 3T-2025, no en el 2T
    expect(asOfRelease(g, '2025-11-15')!.has('2025-10-29')).toBe(false); // en nov-2025 el 3T aún no se conocía
  });
  test('releaseKeyedMaps solo toca las series con rezago de publicación', () => {
    const r = releaseKeyedMaps([{ ticker: 'CPIAUCSL', d: '2026-10-01', close: 337.476, rel: '2026-11-10' }, { ticker: 'DGS2', d: '2026-11-27', close: 3.5, rel: '2026-12-01' }]);
    expect(Object.keys(r)).toEqual(['CPIAUCSL']);
    expect([...r.CPIAUCSL.keys()]).toEqual(['2026-11-13']);
  });
  test('en vivo, un dato mensual de una serie por publicación se fecha hoy y no se rezaga otra vez', () => {
    // 19 meses de CPI (abr-2025 → oct-2026), cada uno publicado 40 días después; +0.25% mensual.
    const rows = Array.from({ length: 19 }, (_, i) => {
      const d = new Date(Date.UTC(2025, 3 + i, 1)), rel = new Date(d.getTime() + 40 * 864e5);
      return { d: d.toISOString().slice(0, 10), v: 320 * 1.0025 ** i, rel: rel.toISOString().slice(0, 10) };
    });
    const cpi = releaseKeyedSeries(rows, 43);
    const s: any = { '^GSPC': new Map([['2026-12-01', 6800]]), CPIAUCSL: cpi };
    const r = computeThermoLive('2026-12-01', s, { cape: null, ratio: null }, { CPIAUCSL: { date: '2026-10-01', value: rows[18].v } });
    const cpiPart = r.day?.parts.find((p: any) => p.key === 'CPI');
    // oct-2026 (publicado 10-nov) contra oct-2025 (publicado 10-nov-2025): no corrida 43 días más
    expect(cpiPart?.value).toBeCloseTo((rows[18].v / rows[6].v - 1) * 100, 6);
  });
});
