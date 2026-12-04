import { describe, expect, test } from 'vitest';
import { execInstrument, execLegs, execPnlTitle, type TqqqExec } from './tqqqExec';

// V1 del 28-oct-2026 (en TQQQ) y V5 del 9-nov-2026 (en QQQ), con los datos reales al 2-dic-2026.
const v1: TqqqExec = { frac: 1, qqq: 725.61, tqqq: 72.36, pnl: -28.2, pnlQqq: -8.2, pnlTqqq: -27.8 };
const v5: TqqqExec = { frac: 0, qqq: 679.35, tqqq: 57.58, pnl: -1.9, pnlQqq: -1.9, pnlTqqq: -9.2 };
const mix: TqqqExec = { frac: 0.5, qqq: 186.34, tqqq: 7.29, pnl: 21.7, pnlQqq: 15.6, pnlTqqq: 19 };

describe('ejecución de la estrategia TQQQ', () => {
  test('instrumento operado', () => {
    expect([execInstrument(1), execInstrument(0), execInstrument(0.5)]).toEqual(['TQQQ', 'QQQ', '½ TQQQ · ½ QQQ']);
  });
  test('primero lo operado con su precio; la otra pata queda de referencia', () => {
    expect(execLegs(v1).map((l) => [l.name, l.price, l.share])).toEqual([['TQQQ', 72.36, 1], ['QQQ', 725.61, 0]]);
    expect(execLegs(v5).map((l) => [l.name, l.share])).toEqual([['QQQ', 1], ['TQQQ', 0]]);
    expect(execLegs(mix).map((l) => [l.name, l.share])).toEqual([['TQQQ', 0.5], ['QQQ', 0.5]]);
  });
  test('el tooltip dice qué se operó y el cambio de precio de cada uno', () => {
    expect(execPnlTitle(v1, 'sell', 'es')).toBe('Vendido en TQQQ. Lo que habría hecho lo vendido hasta esta fecha siguiendo el interruptor (negativo = caída evitada). Cambio de precio: TQQQ -27.8% · QQQ -8.2%');
    expect(execPnlTitle(mix, 'buy', 'en')).toMatch(/^Bought into ½ TQQQ · ½ QQQ\..*TQQQ \+19\.0% · QQQ \+15\.6%$/);
  });
});
