import { fwdBand, maskIndicator, maskIndicatorDetails, maskResponse } from './band-only';

describe('P/E estimado solo como banda en el API', () => {
  test('bandas iguales a las del frontend (límite superior exclusivo)', () => {
    expect([15.99, 16, 20.49, 20.5, 23.5, 25.49, 25.5, 40].map(fwdBand)).toEqual(['Barato', 'Justo', 'Justo', 'Caro', 'Elevado', 'Elevado', 'Extremo', 'Extremo']);
    expect(fwdBand(null)).toBeNull();
    expect(fwdBand(Number.NaN)).toBeNull();
  });
  test('thermo-live / detalle: partes en arreglo; FWD sin valor y con banda, el resto igual', () => {
    const r = maskResponse({ value: 59.3, parts: [{ key: 'FWD', value: 17.78, score: 34.9, weight: 10 }, { key: 'CAPE', value: 38.47, score: 63.9, weight: 20 }] });
    expect(r.parts).toEqual([{ key: 'FWD', value: null, band: 'Justo', score: 34.9, weight: 10 }, { key: 'CAPE', value: 38.47, score: 63.9, weight: 20 }]);
    expect(r.value).toBe(59.3);
  });
  test('thermo-parts-monthly: lista de meses con partes por clave', () => {
    const r = maskResponse([{ month: '2026-11', parts: { FWD: { value: 21, score: 55, weight: 10 }, CPI: { value: 3.9, score: 69, weight: 10 } } }]);
    expect(r[0].parts).toEqual({ FWD: { value: null, band: 'Caro', score: 55, weight: 10 }, CPI: { value: 3.9, score: 69, weight: 10 } });
  });
  test('respuestas sin partes o de error no cambian', () => {
    expect(maskResponse({ error: 'not found' })).toEqual({ error: 'not found' });
    expect(maskResponse(null)).toBeNull();
  });
  test('/indicators: fwd_pe_ratio sin valor ni historia, con banda; los demás igual', () => {
    expect(maskIndicator({ key: 'fwd_pe_ratio', currentValue: 17.78, status: 'Normal' })).toEqual({ key: 'fwd_pe_ratio', currentValue: null, band: 'Justo', status: 'Normal' });
    expect(maskIndicator({ key: 'pe_ratio', currentValue: 24.7 })).toEqual({ key: 'pe_ratio', currentValue: 24.7 });
    expect(maskIndicatorDetails({ indicator: { key: 'fwd_pe_ratio', currentValue: 26 }, history: [{ v: 1 }] })).toEqual({ indicator: { key: 'fwd_pe_ratio', currentValue: null, band: 'Extremo' }, history: [] });
  });
});
