import { buyHoldScript, equityFileCandidates, equityStartsAt, firstEquityMismatch, isBuyHoldCode, metricsFileCandidates } from './buy-hold';

describe('firstEquityMismatch', () => {
  const regen = new Map([['2026-08-14', 928_000], ['2026-08-17', 930_000], ['2026-11-20', 866_000], ['2026-12-01', 886_000]]);
  it('detecta una diferencia en medio aunque el inicio y el final coincidan', () => {
    const db = [{ date: '2026-08-14', value: 928_000 }, { date: '2026-08-17', value: 3_202_718 }, { date: '2026-12-01', value: 886_000 }];
    expect(firstEquityMismatch(db, regen, '2026-11-22')).toBe('2026-08-17');
  });
  it('ignora los días recientes (intradía) y los que la regenerada no tiene', () => {
    const db = [{ date: '2026-08-14', value: 928_500 }, { date: '2026-09-01', value: 1 }, { date: '2026-12-01', value: 950_000 }];
    expect(firstEquityMismatch(db, regen, '2026-11-22')).toBeNull();
  });
});

describe('buy & hold: scripts y archivos de resultados', () => {
  it('reconoce los códigos buy & hold', () => {
    expect(isBuyHoldCode('SPY_BH_2010')).toBe(true);
    expect(isBuyHoldCode('BH_QQQ')).toBe(true);
    expect(isBuyHoldCode('VOO_SGOV_V9_2010')).toBe(false);
  });

  it('usa el script genérico (con curva y fecha) salvo SCHD, que tiene su pipeline', () => {
    expect(buyHoldScript('SPY_BH_2010', 'SPY')).toBe('run_generic_bh.py');
    expect(buyHoldScript('VOO_BH_2010', 'VOO')).toBe('run_generic_bh.py');
    expect(buyHoldScript('SCHD_BH', 'SCHD')).toBe('run_schd_bh.py');
    expect(buyHoldScript('SPY_REGIMEN1', 'SPY')).toBeNull();
  });

  it('métricas: los archivos fechados van antes que los sin fecha (un script viejo deja result_spy_bh_2010.json)', () => {
    const files = metricsFileCandidates('SPY_BH_2010', '2010-09-09', 'SPY');
    expect(files.slice(0, 2)).toEqual(['result_spy_bh_2010_2010-09-09.json', 'result_spy_bh_2010-09-09.json']);
    expect(files.indexOf('result_spy_bh_2010.json')).toBeGreaterThan(files.indexOf('result_spy_bh_2010-09-09.json'));
    expect(metricsFileCandidates('SPY_SGOV_V9_2010', '2010-09-09', 'SPY', 'spy_sgov_v9')).toEqual([
      'result_spy_sgov_v9_2010_2010-09-09.json', 'result_spy_sgov_v9_2010.json', 'result_spy_sgov_v9.json',
    ]);
  });

  it('curva: la genérica del ticker sin fecha queda al final', () => {
    const files = equityFileCandidates('SPY_BH_2010', '2010-09-09', 'SPY');
    expect(files[1]).toBe('result_spy_bh_2010-09-09_equity.json');
    expect(files[files.length - 1]).toBe('result_spy_bh_equity_full.json');
    expect(equityFileCandidates('TQQQ_REGIMEN1', '2010-02-11', 'TQQQ')).not.toContain('result_tqqq_bh_equity_full.json');
  });

  it('una curva sin fecha solo vale si empieza en el inicio de la estrategia', () => {
    expect(equityStartsAt([{ date: '1993-01-29' }], '2010-09-09')).toBe(false);
    expect(equityStartsAt([{ date: '2010-09-09' }], '2010-09-09')).toBe(true);
    expect(equityStartsAt([{ date: '2010-09-13' }], '2010-09-09')).toBe(true); // fin de semana / feriado
    expect(equityStartsAt([], '2010-09-09')).toBe(false);
  });
});
