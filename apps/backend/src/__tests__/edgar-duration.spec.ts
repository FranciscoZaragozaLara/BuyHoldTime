import {
  deriveQ4Amount,
  epsFacts,
  factDays,
  isFiscalYearFact,
  isQuarterFact,
  lastQuarterEnd,
  mergeFactsByPriority,
  mergeIfNewer,
  netIncomeFacts,
  revenueFacts,
  operatingIncomeFacts,
  deriveQ4OrNull,
  fiscalQuarter,
  closingMonthOf,
  estimatedEpsFacts,
} from '../../prisma/edgar-duration';

describe('estimatedEpsFacts (BKR: EPS con dimensión, fuera de companyfacts desde 2022)', () => {
  const net = new Map([['2022-09-30', -17e6], ['2026-06-30', 681e6], ['2026-09-30', 411e6], ['2026-03-31', 930e6]]);
  const cover = [{ end: '2026-04-20', val: 990e6 }, { end: '2026-07-21', val: 985e6 }, { end: '2026-10-20', val: 980e6 }];
  it('solo trimestres posteriores al último EPS, con acciones de la portada del reporte siguiente', () => {
    const r = estimatedEpsFacts(net, ['2022-09-30'], new Map(), cover);
    expect(r.map((x) => x.end)).toEqual(['2026-03-31', '2026-06-30', '2026-09-30']);
    expect(r[1].val).toBeCloseTo(681e6 / 985e6, 4);
    expect(r.every((x) => x.estimated)).toBe(true);
  });
  it('Q4 = utilidad anual − Q1..Q3 cuando la de 3 meses no se reporta', () => {
    const q = new Map([['2025-03-31', 400e6], ['2025-06-30', 700e6], ['2025-09-30', 600e6]]);
    const r = estimatedEpsFacts(q, ['2024-12-31'], new Map(), [{ end: '2026-01-25', val: 1e9 }], new Map([['2025-12-31', 2.5e9]]));
    expect(r.find((x) => x.end === '2025-12-31')?.val).toBeCloseTo(0.8, 4); // (2.5 − 1.7) / 1.0
  });
  it('prefiere las acciones diluidas promedio del trimestre y omite si no hay acciones', () => {
    const r = estimatedEpsFacts(new Map([['2026-09-30', 411e6], ['2027-03-31', 5e8]]), [], new Map([['2026-09-30', 1e9]]), []);
    expect(r).toEqual([{ end: '2026-09-30', val: 0.411, estimated: true }]);
  });
});

describe('fiscalQuarter / closingMonthOf', () => {
  const q = (end: string, fyEnd: string) => {
    const r = fiscalQuarter(end, closingMonthOf(fyEnd));
    return `${r.period} FY${r.fyNum}`;
  };
  it('ADI (cierre fines de octubre, 52/53 semanas): ene/may/ago/oct = Q1/Q2/Q3/Q4 (antes may=Q3, ago=Q4)', () => {
    for (const fyEnd of ['2026-10-31', '2025-11-01']) {
      expect(q('2026-01-31', fyEnd)).toBe('Q1 FY2026');
      expect(q('2026-05-02', fyEnd)).toBe('Q2 FY2026');
      expect(q('2026-08-01', fyEnd)).toBe('Q3 FY2026');
      expect(q('2026-10-31', fyEnd)).toBe('Q4 FY2026');
      expect(q('2025-11-01', fyEnd)).toBe('Q4 FY2025');
    }
  });
  it('NVDA (cierre fines de enero): el trimestre de oct-2026 es Q3 FY2027 y el de ene-2026 es Q4 FY2026', () => {
    expect(q('2026-04-26', '2026-01-25')).toBe('Q1 FY2027');
    expect(q('2026-07-26', '2026-01-25')).toBe('Q2 FY2027');
    expect(q('2026-10-25', '2026-01-25')).toBe('Q3 FY2027');
    expect(q('2026-01-25', '2026-01-25')).toBe('Q4 FY2026');
    expect(q('2027-01-31', '2026-01-25')).toBe('Q4 FY2027'); // WMT-like 31-ene
  });
  it('AAPL (septiembre), MSFT (junio) y año calendario sin cambios', () => {
    expect(q('2025-12-27', '2025-09-27')).toBe('Q1 FY2026');
    expect(q('2026-03-28', '2025-09-27')).toBe('Q2 FY2026');
    expect(q('2026-06-27', '2025-09-27')).toBe('Q3 FY2026');
    expect(q('2026-09-26', '2025-09-27')).toBe('Q4 FY2026');
    expect(q('2025-09-30', '2025-06-30')).toBe('Q1 FY2026');
    expect(q('2026-06-30', '2025-06-30')).toBe('Q4 FY2026');
    expect(q('2026-03-31', '2025-12-31')).toBe('Q1 FY2026');
    expect(q('2026-12-31', '2025-12-31')).toBe('Q4 FY2026');
  });
  it('COST (trimestres de 12/12/12/16 semanas, cierre 31-ago o 1-sep)', () => {
    for (const fyEnd of ['2025-08-31', '2024-09-01']) {
      expect(q('2025-11-23', fyEnd)).toBe('Q1 FY2026');
      expect(q('2026-02-15', fyEnd)).toBe('Q2 FY2026');
      expect(q('2026-05-10', fyEnd)).toBe('Q3 FY2026');
      expect(q('2026-08-30', fyEnd)).toBe('Q4 FY2026');
    }
    expect(closingMonthOf('2024-09-01')).toBe(8);
    expect(closingMonthOf('2026-01-03')).toBe(12);
  });
});

describe('edgar-duration', () => {
  it('acepta trimestres de 12-13 semanas y el Q4 de 16 semanas de COST', () => {
    expect(isQuarterFact({ start: '2026-06-28', end: '2026-09-26' })).toBe(true); // AAPL ~90 d
    expect(isQuarterFact({ start: '2025-05-12', end: '2025-08-31' })).toBe(true); // COST Q4 ~111 d
    expect(isQuarterFact({ start: '2026-01-01', end: '2026-03-12' })).toBe(true); // 70 d: límite inferior incluido
    expect(isQuarterFact({ start: '2026-01-01', end: '2026-03-11' })).toBe(false); // 69 d
    expect(isQuarterFact({ start: '2026-01-01', end: '2026-05-06' })).toBe(true); // 125 d: límite superior incluido
    expect(isQuarterFact({ start: '2026-01-01', end: '2026-05-07' })).toBe(false); // 126 d
  });

  it('rechaza acumulados de 6/9 meses y el año fiscal completo', () => {
    expect(isQuarterFact({ start: '2025-09-28', end: '2026-03-28' })).toBe(false); // 6M
    expect(isQuarterFact({ start: '2025-09-28', end: '2026-06-27' })).toBe(false); // 9M
    expect(isQuarterFact({ start: '2025-09-28', end: '2026-09-26' })).toBe(false); // FY
  });

  it('rechaza hechos sin fechas', () => {
    expect(factDays({ end: '2026-09-26' })).toBeNull();
    expect(isQuarterFact({})).toBe(false);
  });
  it('reconoce el año fiscal completo (350-375 días)', () => {
    expect(isFiscalYearFact({ start: '2025-09-28', end: '2026-09-26' })).toBe(true);
    expect(isFiscalYearFact({ start: '2025-09-28', end: '2026-06-27' })).toBe(false);
    expect(isFiscalYearFact({ start: '2026-06-28', end: '2026-09-26' })).toBe(false);
  });

  describe('deriveQ4Amount', () => {
    it('Q4 = anual - (Q1+Q2+Q3): caso AAPL FY2026 en millones de USD', () => {
      expect(deriveQ4Amount(132_180, [42_100, 29_580, 29_790])).toBe(30_710);
    });
    it('sin dato anual devuelve 0, no el total de los otros trimestres', () => {
      expect(deriveQ4Amount(undefined, [42_100, 29_580, 29_790])).toBe(0);
    });
    it('respeta empresas con pérdida anual (no lo fuerza a 0)', () => {
      expect(deriveQ4Amount(-500, [-100, -150, -120])).toBe(-130);
    });
    it('trata importes ausentes como 0', () => {
      expect(deriveQ4Amount(100, [40, undefined as any, 30])).toBe(30);
    });
  });
  describe('utilidad neta: mezcla de conceptos', () => {
    const f = (start: string, end: string, val: number) => ({ start, end, val });

    it('conserva el concepto prioritario y completa solo los periodos que le faltan', () => {
      const merged = mergeFactsByPriority([
        [f('2025-01-01', '2025-12-31', 100)],
        [f('2025-01-01', '2025-12-31', 999), f('2026-07-01', '2026-09-30', 30)],
      ]);
      expect(merged).toHaveLength(2);
      expect(merged.find((x) => x.end === '2025-12-31')!.val).toBe(100);
      expect(merged.find((x) => x.end === '2026-09-30')!.val).toBe(30);
    });

    it('BKNG: NetIncomeLoss solo anual + trimestre reciente bajo AvailableToCommon', () => {
      const facts = netIncomeFacts({
        NetIncomeLoss: { units: { USD: [f('2025-01-01', '2025-12-31', 5000)] } },
        NetIncomeLossAvailableToCommonStockholdersBasic: {
          units: { USD: [f('2026-07-01', '2026-09-30', 1700)] },
        },
      });
      expect(facts.filter(isQuarterFact).map((x) => x.val)).toEqual([1700]);
      expect(facts.filter(isFiscalYearFact).map((x) => x.val)).toEqual([5000]);
    });

    it('tolera bloques sin ningún concepto', () => {
      expect(netIncomeFacts(undefined)).toEqual([]);
      expect(netIncomeFacts({})).toEqual([]);
    });
  });
  describe('EPS: concepto desactualizado', () => {
    const q = (start: string, end: string, val: number) => ({ start, end, val });
    const usd = (facts: any[]) => ({ units: { 'USD/shares': facts } });

    it('lastQuarterEnd ignora hechos anuales', () => {
      expect(lastQuarterEnd([q('2025-01-01', '2025-12-31', 9), q('2026-07-01', '2026-09-30', 2)])).toBe('2026-09-30');
      expect(lastQuarterEnd([q('2025-01-01', '2025-12-31', 9)])).toBeNull();
    });

    it('mergeIfNewer deja intacto el principal si está al día', () => {
      const primary = [q('2026-07-01', '2026-09-30', 2.11)];
      const secondary = [q('2026-07-01', '2026-09-30', 9.99)];
      expect(mergeIfNewer(primary, secondary)).toBe(primary);
    });

    it('MNST: completa con operaciones continuas cuando el principal se quedó en 2011', () => {
      const old = [q('2011-04-01', '2011-06-30', 0.0375)];
      const recent = [q('2011-04-01', '2011-06-30', 0.04), q('2026-07-01', '2026-09-30', 0.6)];
      const merged = mergeIfNewer(old, recent);
      expect(merged.map((x) => x.end).sort()).toEqual(['2011-06-30', '2026-09-30']);
      expect(merged.find((x) => x.end === '2011-06-30')!.val).toBe(0.0375); // prioridad al principal
    });

    it('epsFacts: diluido al día se respeta; sin diluido cae a básico', () => {
      const diluted = [q('2026-07-01', '2026-09-30', 2.11)];
      expect(
        epsFacts({
          EarningsPerShareDiluted: usd(diluted),
          IncomeLossFromContinuingOperationsPerDilutedShare: usd([q('2026-07-01', '2026-09-30', 1.0)]),
        }),
      ).toEqual(diluted);
      const basic = [q('2026-07-01', '2026-09-30', 1.5)];
      expect(epsFacts({ EarningsPerShareBasic: usd(basic) })).toEqual(basic);
      expect(epsFacts(undefined)).toEqual([]);
    });

    it('epsFacts MNST: diluido viejo + IncomeLoss...PerDilutedShare reciente', () => {
      const facts = epsFacts({
        EarningsPerShareDiluted: usd([q('2011-04-01', '2011-06-30', 0.0375)]),
        IncomeLossFromContinuingOperationsPerDilutedShare: usd([q('2026-07-01', '2026-09-30', 0.6)]),
      });
      expect(facts.map((x) => x.end).sort()).toEqual(['2011-06-30', '2026-09-30']);
    });
  });

  describe('ingresos', () => {
    const q = (start: string, end: string, val: number) => ({ start, end, val });
    it('prioriza RevenueFromContract... y completa con Revenues los periodos faltantes', () => {
      const merged = revenueFacts({
        RevenueFromContractWithCustomerExcludingAssessedTax: { units: { USD: [q('2026-07-01', '2026-09-30', 100)] } },
        Revenues: { units: { USD: [q('2026-07-01', '2026-09-30', 999), q('2026-04-01', '2026-06-30', 90)] } },
      });
      expect(merged.find((x) => x.end === '2026-09-30')!.val).toBe(100);
      expect(merged.find((x) => x.end === '2026-06-30')!.val).toBe(90);
    });
    it('JPM: usa RevenuesNetOfInterestExpense cuando Revenues quedó en 2014', () => {
      const merged = revenueFacts({
        Revenues: { units: { USD: [q('2014-07-01', '2014-09-30', 24246)] } },
        RevenuesNetOfInterestExpense: { units: { USD: [q('2026-07-01', '2026-09-30', 50172)] } },
      });
      expect(merged.map((x) => x.end).sort()).toEqual(['2014-09-30', '2026-09-30']);
    });
    it('tolera bloques sin ingresos', () => {
      expect(revenueFacts(undefined)).toEqual([]);
    });
  });

  describe('utilidad operativa (EBIT)', () => {
    it('lee OperatingIncomeLoss y tolera bloques sin él (bancos)', () => {
      const f = operatingIncomeFacts({ OperatingIncomeLoss: { units: { USD: [{ start: '2026-07-01', end: '2026-09-30', val: -5 }] } } });
      expect(f.map((x) => x.val)).toEqual([-5]);
      expect(operatingIncomeFacts({ NetIncomeLoss: { units: { USD: [] } } })).toEqual([]);
    });
    it('Q4 = anual − (Q1+Q2+Q3); null si falta el anual o un trimestre (no inventa 0)', () => {
      expect(deriveQ4OrNull(100, [20, -10, 30])).toBe(60);
      expect(deriveQ4OrNull(undefined, [1, 2, 3])).toBeNull();
      expect(deriveQ4OrNull(100, [1, null, 3])).toBeNull();
    });
  });
});
