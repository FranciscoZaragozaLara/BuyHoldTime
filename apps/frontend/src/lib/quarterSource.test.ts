import { describe, expect, test } from 'vitest';
import { quarterSourceBadge } from './quarterSource';

describe('quarterSourceBadge', () => {
  test('provisional del 8-K, EPS estimado, oficial y otras fuentes', () => {
    expect(quarterSourceBadge({ source: 'EDGAR-8K', provisional: true }, 'es')).toMatchObject({ label: '8-K PROV.', tone: 'provisional' });
    expect(quarterSourceBadge({ source: 'EDGAR', epsEstimated: true }, 'en')).toMatchObject({ label: 'EDGAR EST.', tone: 'estimated' });
    expect(quarterSourceBadge({ source: 'EDGAR' }, 'es')).toMatchObject({ label: 'EDGAR', tone: 'official' });
    expect(quarterSourceBadge({}, 'es')).toMatchObject({ label: 'EDGAR', tone: 'official' });
    expect(quarterSourceBadge({ source: 'FMP' }, 'es')).toMatchObject({ label: 'FMP', tone: 'other' });
    expect(quarterSourceBadge({ provisional: true }, 'es').title).toMatch(/10-Q/);
  });
});
