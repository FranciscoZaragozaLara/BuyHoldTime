import {
  capValue, cellNumber, currentColumn, earningsReleaseAfter, exhibitFromIndex, matchesStored, nextFiscalQuarter,
  parseEarningsRelease, plausible, quarterEndFrom, releasesAround,
} from '../../prisma/edgar-8k-provisional';

const row = (...c: string[]) => `<tr>${c.map((x) => `<td>${x}</td>`).join('')}</tr>`;
// Comunicado tipo NVDA: tabla de resumen en miles de millones + estado de resultados (año actual primero).
const nvdaLike = `<p>NVIDIA reported revenue for the third quarter ended October 25, 2026.</p>
<table>${row('($ in billions)', 'Q3 FY27', 'Q2 FY27')}${row('Revenue', '$115.8', '$96.2')}${row('Diluted earnings per share', '$2.70', '$2.46')}</table>
<p>CONDENSED CONSOLIDATED STATEMENTS OF INCOME (In millions, except per share data)</p>
<table>${row('', 'Three Months Ended', '', 'Nine Months Ended')}${row('', 'October 25, 2026', 'October 26, 2025', 'October 25, 2026', 'October 26, 2025')}
${row('Revenue', '$', '115,844', '$', '57,006', '$', '293,681', '$', '147,811')}
${row('Net income', '$', '65,287', '$', '31,910', '$', '183,297', '$', '77,107')}
${row('Net income per share:')}${row('Basic', '$', '2.71', '$', '1.31')}${row('Diluted', '$', '2.70', '$', '1.30')}
${row('Weighted average shares used in per share computation:')}${row('Diluted', '24,186', '24,483')}</table>`;
// Tipo GOOGL/AMZN: el año anterior primero; en miles; utilidad negativa entre paréntesis.
const priorFirst = `<p>(In thousands, except per share amounts)</p><table>${row('', 'Three Months Ended September 30,')}${row('', '2025', '2026')}
${row('Total net sales', '1,000,000', '1,250,000')}${row('Net income (loss)', '(5,000)', '(12,500)')}${row('Diluted', '(0.05)', '(0.12)')}</table>`;

describe('parseEarningsRelease', () => {
  it('usa el estado de resultados exacto (no la tabla de resumen en miles de millones), año actual primero', () => {
    expect(parseEarningsRelease(nvdaLike)).toEqual({ quarterEnd: '2026-10-25', revenue: 115_844e6, netIncome: 65_287e6, epsDiluted: 2.7 });
  });
  it('año anterior primero → segunda columna; escala en miles; negativos entre paréntesis', () => {
    expect(parseEarningsRelease(priorFirst)).toMatchObject({ revenue: 1_250_000e3, netIncome: -12_500e3, epsDiluted: -0.12 });
  });
  it('escala: la primera mención de la tabla («In millions, except … shares in thousands», AAPL)', () => {
    const aaplLike = `<table>${row('(In millions, except number of shares, which are reflected in thousands, and per-share amounts)')}${row('', 'Three Months Ended')}${row('', 'September 26, 2026', 'September 27, 2025')}
${row('Total net sales', '$', '114,477', '$', '102,466')}${row('Net income', '$', '31,000', '$', '27,466')}${row('Diluted', '$', '2.10', '$', '1.85')}</table>`;
    expect(parseEarningsRelease(aaplLike)).toMatchObject({ revenue: 114_477e6, epsDiluted: 2.1 });
    // Igual cuando la frase está antes de la tabla (comunicado real de AAPL)
    const before = aaplLike.replace(row('(In millions, except number of shares, which are reflected in thousands, and per-share amounts)'), '');
    expect(parseEarningsRelease(`<p>(In millions, except number of shares, which are reflected in thousands, and per-share amounts)</p>${before}`)).toMatchObject({ revenue: 114_477e6 });
  });
  it('sin escala o sin filas reconocibles → nulos', () => {
    expect(parseEarningsRelease(`<table>${row('Revenue', '100')}${row('Diluted', '1.00')}</table>`)).toMatchObject({ revenue: null, epsDiluted: null });
  });
  it('auxiliares: número de celda, fecha citada y columna actual', () => {
    expect(cellNumber('$ (1,234.5)')).toBe(-1234.5);
    expect(cellNumber('—')).toBeNull();
    expect(quarterEndFrom('for the quarter ended Sept. 27, 2026')).toBe('2026-09-27');
    expect(currentColumn('Three Months Ended September 30, 2025 2026')).toBe(1);
    expect(currentColumn('Three Months Ended October 25, 2026 October 26, 2025')).toBe(0);
  });
});

describe('validación', () => {
  const f = { quarterEnd: '2026-10-25', revenue: 115_844e6, netIncome: 65_287e6, epsDiluted: 2.7 };
  const prev = { revenue: 96_221e6, netIncome: 59_682e6, eps: 2.46 };
  it('creíble frente al trimestre anterior; rechaza escala o EPS de otra fila', () => {
    expect(plausible(f, prev)).toBe(true);
    expect(plausible({ ...f, revenue: 115.8e9 * 1000 }, prev)).toBe(false); // escala equivocada
    expect(plausible({ ...f, epsDiluted: 24.186 }, prev)).toBe(false); // tomó otra fila (acciones)
  });
  it('autovalidación: reproduce el trimestre oficial (ingresos ±1%, EPS ±0.02)', () => {
    expect(matchesStored({ ...f, revenue: 96_221e6, epsDiluted: 2.46 }, prev)).toBe(true);
    expect(matchesStored({ ...f, revenue: 96_221e6, epsDiluted: 2.10 }, prev)).toBe(false);
    expect(matchesStored({ quarterEnd: null, revenue: null, netIncome: null, epsDiluted: null }, prev)).toBe(false);
  });
});

describe('selección de comunicados y anexo', () => {
  const sub = {
    filings: {
      recent: {
        form: ['8-K', '8-K', '10-Q', '8-K'],
        filingDate: ['2026-11-17', '2026-11-12', '2026-08-26', '2026-08-26'],
        reportDate: ['2026-11-17', '2026-11-11', '2026-07-26', '2026-08-26'],
        accessionNumber: ['A-NEW', 'A-502', 'A-10Q', 'A-PREV'],
        items: ['2.02,9.01', '5.02,9.01', '', '2.02,9.01'],
      },
    },
  };
  it('comunicado del trimestre nuevo y del ya guardado (para validar)', () => {
    expect(releasesAround(sub, '2026-07-26')).toEqual({ current: { accn: 'A-NEW', filed: '2026-11-17' }, previous: { accn: 'A-PREV', filed: '2026-08-26' } });
  });
  it('si ya hay un 10-Q posterior, no hay provisional', () => {
    const withQ = JSON.parse(JSON.stringify(sub));
    withQ.filings.recent.form.push('10-Q'); withQ.filings.recent.filingDate.push('2026-11-20'); withQ.filings.recent.reportDate.push('2026-10-25');
    withQ.filings.recent.accessionNumber.push('A-Q3'); withQ.filings.recent.items.push('');
    expect(earningsReleaseAfter(withQ, '2026-10-09')).toBeNull();
  });
  it('anexo EX-99.1 del índice y trimestre siguiente', () => {
    const idx = `<table><tr><td>1</td><td>Press release</td><td><a href="/Archives/edgar/data/1/2/q3pr.htm">q3pr.htm</a></td><td>EX-99.1</td></tr></table>`;
    expect(exhibitFromIndex(idx)).toBe('/Archives/edgar/data/1/2/q3pr.htm');
    expect(nextFiscalQuarter('Q2', '2027')).toEqual({ period: 'Q3', fiscalYear: '2027' });
    expect(nextFiscalQuarter('Q4', '2027')).toEqual({ period: 'Q1', fiscalYear: '2028' });
    expect(capValue('5.1T')).toBe(5.1e12);
  });
});
