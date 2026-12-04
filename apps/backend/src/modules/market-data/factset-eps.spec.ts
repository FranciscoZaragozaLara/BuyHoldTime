import { deflateSync } from 'node:zlib';
import { factsetReportUrls, fetchFactsetReport, fwdEpsFromFactset, parseEarningsInsight, pdfText } from './factset-eps';
import { fallbackFwdEps } from './fwd-eps-fallback';

describe('respaldo de SPX_FWD_EPS con el cambio relativo de Birinyi', () => {
  const last = { date: '2026-12-18', eps: 424 };
  it('mueve el último de FactSet con el cambio de Birinyi (no escribe su nivel, ~5% menor)', () => {
    expect(fallbackFwdEps(last, { date: '2026-12-18', eps: 400 }, { date: '2027-01-08', eps: 404 })).toEqual({ date: '2027-01-08', eps: 428.24 });
  });
  it('sin dato de Birinyi posterior al último de FactSet, o sin base, no hay respaldo', () => {
    expect(fallbackFwdEps(last, { date: '2026-12-18', eps: 400 }, { date: '2026-12-18', eps: 400 })).toBeNull();
    expect(fallbackFwdEps(last, null, { date: '2027-01-08', eps: 404 })).toBeNull();
    expect(fallbackFwdEps(last, { date: '2026-12-11', eps: 0 }, { date: '2027-01-08', eps: 404 })).toBeNull();
  });
});

// PDF mínimo: streams comprimidos con texto en operadores TJ partidos como en el reporte real («thir d», «17 . 5»),
// uno por página como en el reporte real, con una imagen en medio.
const stream = (body: Buffer) => [Buffer.from('<< /Filter /FlateDecode >>\nstream\n', 'latin1'), body, Buffer.from('\nendstream\nendobj\n', 'latin1')];
const pdfWith = (content: string) => {
  const pages = content.split('\n');
  return Buffer.concat([
    Buffer.from('%PDF-1.7\n', 'latin1'),
    ...stream(deflateSync(Buffer.from(pages[0], 'latin1'))),
    ...stream(Buffer.from('\x89PNG-no-zlib', 'latin1')),
    ...pages.slice(1).flatMap((p) => stream(deflateSync(Buffer.from(p, 'latin1')))),
    Buffer.from('%%EOF', 'latin1'),
  ]);
};
const REPORT = [
  'BT [(Valuation: The forward 12)-20(-month P/E ratio for the S&P 500 is 17 )(. 5)(. This P/E ratio is below)] TJ ET',
  'BT [(It is also below the forward 12-month P/E ratio of 19)(.0 recorded at the end of the thir)(d quarter \\(September 30\\).)] TJ ET',
  'BT [(Since the end of the thir d quarter \\(September 3)(0\\), the price of the index has de)(creased by 3)(.2 % while the forward 12-month EPS estimate has in creased by 4 . 8 %.)] TJ ET',
  'BT (Copyright \\251 2026 FactSet) Tj ET',
].join('\n');

describe('FactSet Earnings Insight → SPX_FWD_EPS', () => {
  it('URLs del reporte: primero la versión corregida «A»', () => {
    expect(factsetReportUrls('2026-12-04').map((u) => u.split('/').pop())).toEqual(['EarningsInsight_120426A.pdf', 'EarningsInsight_120426.pdf']);
  });

  it('extrae el texto de los streams comprimidos e ignora los que no lo son', () => {
    const txt = pdfText(pdfWith(REPORT));
    expect(txt).toContain('P/E ratio for the S&P 500 is 17 . 5');
    expect(txt).toContain('(September 30)');
    expect(txt).toContain('Copyright © 2026');
  });

  it('lee P/E, P/E del cierre del trimestre y cambios desde entonces (texto partido)', () => {
    expect(parseEarningsInsight(pdfText(pdfWith(REPORT)), '2026-12-04')).toEqual({
      forwardPe: 17.5, quarterEnd: '2026-09-30', quarterPe: 19, priceChange: -3.2, epsChange: 4.8,
    });
    // En enero, «fourth quarter» es diciembre del año anterior
    const jan = REPORT.replace(/thir\)\(d/, 'four)(th').replace(/thir d/, 'fourth').replace(/September 3\)\(0/, 'December 3)(1');
    expect(parseEarningsInsight(pdfText(pdfWith(jan)), '2027-01-08')).toMatchObject({ quarterEnd: '2026-12-31', epsChange: 4.8 });
    expect(parseEarningsInsight('sin cifras', '2026-12-04')).toBeNull();
  });

  it('EPS con el ancla del trimestre (datos reales del 4-dic-2026) y control contra cierre ÷ P/E', () => {
    const f = parseEarningsInsight(pdfText(pdfWith(REPORT)), '2026-12-04')!;
    // 30-sep 7651.54 ÷ 19.0 × 1.048 = 422.04; control: jueves 3-dic 7405.98 ÷ 17.5 = 423.20 (0.3%)
    const r = fwdEpsFromFactset(f, 7651.54, 7405.98);
    expect(r.method).toBe('anchor');
    expect(r.eps).toBeCloseTo(422.04, 2);
    expect(Math.abs(r.gap!)).toBeLessThan(0.003);
    // Sin el cierre del trimestre: cierre previo ÷ P/E
    expect(fwdEpsFromFactset(f, null, 7405.98)).toMatchObject({ method: 'direct', eps: 423.1989 });
    // Si los dos métodos no cuadran (texto mal leído), no escribe
    expect(() => fwdEpsFromFactset({ ...f, forwardPe: 15 }, 7651.54, 7405.98)).toThrow(/FactSet/);
    expect(() => fwdEpsFromFactset({ ...f, quarterPe: null }, null, null)).toThrow(/sin precios/);
  });

  it('descarga: salta 404 y respuestas que no son PDF; error con otros códigos', async () => {
    const res = (status: number, type = 'application/pdf') => ({ status, ok: status < 300, headers: new Map([['content-type', type]]), arrayBuffer: async () => new ArrayBuffer(3) }) as any;
    const seen: string[] = [];
    const fake = (codes: Array<[number, string?]>) => (async (url: string) => { seen.push(url.split('_').pop()!); const [s, t] = codes.shift()!; return res(s, t); }) as any;
    expect((await fetchFactsetReport('2026-12-04', fake([[404], [200]])))?.url).toMatch(/120426\.pdf$/);
    expect(seen).toEqual(['120426A.pdf', '120426.pdf']);
    expect(await fetchFactsetReport('2026-11-27', fake([[404], [200, 'text/html']]))).toBeNull();
    await expect(fetchFactsetReport('2026-12-04', fake([[500]]))).rejects.toThrow(/HTTP 500/);
  });
});
