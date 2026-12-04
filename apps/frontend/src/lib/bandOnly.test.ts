import { describe, expect, test } from 'vitest';
import { bandOnlyText } from './bandOnly';
import { formatPartValue } from './homeThermo';
import { groupComponents } from './bhtComponents';

describe('P/E estimado: banda en lugar del número', () => {
  test('bandas', () => {
    expect(bandOnlyText('FWD', 18.76, 'es')).toBe('Justo');
    expect(bandOnlyText('FWD', 20.5, 'en')).toBe('Expensive');
    expect(bandOnlyText('FWD', 14.9, 'es')).toBe('Barato');
    expect(bandOnlyText('CAPE', 38, 'es')).toBeNull();
    expect(bandOnlyText('FWD', null, 'es')).toBeNull();
  });
  test('home: el componente muestra la banda', () => {
    expect(formatPartValue('FWD', 18.76, 'es')).toBe('Justo');
    expect(formatPartValue('CAPE', 39.808, 'es')).toBe('39.81x');
  });
  test('el API manda la banda sin valor: se usa la banda', () => {
    expect(bandOnlyText('FWD', null, 'es', 'Caro')).toBe('Caro');
    expect(bandOnlyText('FWD', null, 'en', 'Justo')).toBe('Fair');
    expect(formatPartValue('FWD', null, 'es', 'Justo')).toBe('Justo');
    expect(formatPartValue('CAPE', null, 'es')).toBe('—');
    const g = groupComponents([{ key: 'FWD', score: 35, weight: 10, value: null, band: 'Justo' }, { key: 'CAPE', score: 64, weight: 20, value: 38.47 }]);
    expect(g[0].rows.map((r) => r.display)).toEqual(['Justo', '38.47x']); // orden de entrada
  });
});
