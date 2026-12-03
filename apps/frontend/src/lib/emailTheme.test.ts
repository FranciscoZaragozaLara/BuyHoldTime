import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BHT_BANDS, BHT_CUTS } from '../components/backtesting/bhtBands';
import { TOKENS } from './designTokens';

// Los correos (backend, src/modules/mail/email-theme.ts) usan las mismas bandas y colores que el portal.
const theme = readFileSync(resolve(__dirname, '../../../backend/src/modules/mail/email-theme.ts'), 'utf8');

describe('tema de correos = portal', () => {
  test('mismos cortes de bandas del BHT', () => {
    const cuts = theme.match(/BHT_CUTS = \[([^\]]+)\]/)?.[1].split(',').map((s) => Number(s.trim()));
    expect(cuts).toEqual(BHT_CUTS);
  });

  test('mismos colores de bandas y de lectura del mercado', () => {
    const tok = (k: string) => theme.match(new RegExp(`\\b${k}: '(#[0-9a-f]{6})'`))?.[1];
    expect(tok('accent')).toBe(TOKENS.accent);
    expect(tok('favorable')).toBe(TOKENS.favorable);
    expect(tok('caution')).toBe(TOKENS.caution);
    expect(tok('elevated')).toBe(TOKENS.elevated);
    expect(tok('risk')).toBe(TOKENS.risk);
    const colors = theme.match(/BHT_BAND_COLORS = \[([^\]]+)\]/)?.[1].split(',').map((s) => s.trim().replace(/'/g, ''))
      .map((c) => (c.startsWith('EMAIL.') ? tok(c.slice(6)) : c));
    expect(colors).toEqual(BHT_BANDS.map((b) => b.color));
  });
});
