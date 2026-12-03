# Reglas de Extracción, Agrupamiento y Cálculo de EPS (SEC EDGAR)

Documento oficial de referencia técnica y salvaguarda para el backend y frontend de **BuyHoldTime Finance**.

---

## 🛑 REGLA INVIOLABLE (CRITICAL / NON-NEGOTIABLE)

**Cualquier modificación futura a la extracción de datos de la SEC EDGAR o al cálculo de EPS debe preservar de manera obligatoria las siguientes tres invariantes:**

1. **4/4 Trimestres Únicos por Año Fiscal**: Todo año fiscal cerrado **DEBE** tener exactamente $Q1, Q2, Q3$ y $Q4$. Nunca pueden existir dos $Q1$ en el mismo año fiscal ni omitirse $Q4$.
2. **Extracción y Filtrado por Duración de Trimestre (70 a 125 días)**:
   - Los trimestres estándar constan de 12–13 semanas (83–92 días).
   - Algunas compañías (ej. **Costco Wholesale Corp `COST`**) reportan sus trimestres con duraciones atípicas: **Q1, Q2, Q3 de 12 semanas (~84 días)** y **Q4 de 16 semanas (~111-118 días)**.
   - Por ello, el filtro de días para capturar trimestres individuales abarca estrictamente:
     $$70 \le \text{Días} \le 125$$
   - Los reportes anuales $10\text{-K}$ abarcan entre 350 y 375 días.
3. **Clasificación por meses desde el cierre fiscal (`fiscalQuarter`, `closingMonthOf` en `prisma/edgar-duration.ts`)**:
   - `closingMonth` = mes del fin del último 10-K; si cae en los primeros 7 días (años de 52/53 semanas: COST 1-sep, ADI 1-nov) es el mes anterior.
   - Trimestre = meses transcurridos desde el cierre fiscal anterior ÷ 3, redondeado (medio mes de tolerancia): 1 → Q1, 2 → Q2, 3 → Q3, 0 o 4 → Q4. Año fiscal = año calendario en que cierra (NVDA: oct-2026 = Q3 FY2027).
   - Sirve para cualquier mes de cierre. La matriz anterior de bloques fijos (ago/sep/oct como Apple, mar/abr/may/nov como diciembre) etiquetaba mal ADI, ORCL, PAYX, CTAS, TTWO, MCHP, CSCO y los años de 52/53 semanas que cierran a inicios de enero (JNJ, INTC, KO…): faltaban Q2/Q3 y el Q4 del 10-K no se derivaba (corregido 3-dic-2026; tests en `src/__tests__/edgar-duration.spec.ts`).
4. **Ordenamiento Visual Ascendente (`ASC`)**: Tanto el Popover de **EPS TTM Calendar** como el Popover de **EPS Fiscal 10-K** deben ordenarse de forma ascendente por fecha (de la fecha más antigua a la fecha más reciente).

---

## 1. Principios Fundamentales e Invariantes

Para cualquier ticker en la base de datos (ej. AAPL, AMZN, GOOGL, NVDA, MSFT), la serie histórica de trimestres (`historicalEpsQuarterly`) debe cumplir **estrictamente** con:

1. **Cobertura Completa 4/4 por Año Fiscal**:
   - Todo año fiscal finalizado (ej. 2009 hasta 2025) **debe contener exactamente 4 trimestres**: `Q1`, `Q2`, `Q3` y `Q4`.
   - **Prohibición**: No pueden existir dos trimestres del mismo tipo en el mismo año fiscal (ej. dos `Q1`), ni omitirse o saltarse ningún trimestre (ej. omitir `Q4`).

2. **Ordenamiento Cronológico Escalonado Descendente en DB y Ascendente en UI**:
   - En **Base de Datos (PostgreSQL)**: Se almacena en orden descendente por fecha (`date`).
   - En **Componentes UI (Popovers)**: Se ordenan en modo **ASCENDENTE (`ASC`)** por fecha ($Q1 \rightarrow Q2 \rightarrow Q3 \rightarrow Q4$), para una lectura cronológica natural de arriba a abajo.

---

## 2. Reglas de Filtrado y Extracción de Hechos SEC EDGAR

La SEC publica informes financieros en su API XBRL (`https://data.sec.gov/api/xbrl/companyfacts/CIK...json`). Se aplican los siguientes filtros estrictos por **duración en días**:

### A. Extracción de Trimestres de 3 Meses Puros
- **Filtro de Duración**:
  $$\text{Días} = \frac{\text{Fecha\_Fin} - \text{Fecha\_Inicio}}{86.400.000} \quad \Rightarrow \quad 75 \le \text{Días} \le 110$$
- **Sin restricción de Formulario**: Se extraen tanto de formularios `10-Q` como de desgloses de 3 meses dentro de formularios `10-K` o `10-K/A` (necesario para años antiguos como 2020/2019/2018).
- **Desduplicación por Informe Original**:
  - Si existen múltiples publicaciones para la misma fecha de cierre (`end`), se selecciona el reporte presentado con la **fecha de informe original más antigua** (`earliest filed date`), evitando hechos comparativos modificados en años posteriores con `fy` distorsionado.

### C. Fallback para Empresas de Estructura de Capital Multiclase (ej. Visa - V)
- Algunas empresas con múltiples clases de acciones (Clase A, B, C) no publican el concepto genérico `EarningsPerShareDiluted` en `us-gaap` de la SEC EDGAR.
- Para estas empresas, el sistema activa automáticamente un **Fallback de Integración Enriquecida** que consolida la serie histórica trimestral y asigna los periodos ($Q1, Q2, Q3, Q4$) respetando estrictamente su mes de cierre fiscal (`closingMonth === 9` para Visa).

---

### D. EPS estimado cuando el EPS no está etiquetado (`estimatedEpsFacts`)

Algunas empresas etiquetan el EPS con una dimensión (p. ej. por clase de acción) y companyfacts excluye esos hechos: BKR quedó con
EPS solo hasta 2022 aunque utilidad e ingresos seguían al día, y el sync (que arma los trimestres desde el EPS) descartaba lo
posterior. Para trimestres posteriores al último EPS con utilidad neta: EPS = utilidad ÷ acciones diluidas promedio del
trimestre; si no hay, ÷ acciones de la portada (`dei:EntityCommonStockSharesOutstanding`) del primer reporte después del cierre.
El Q4 sin utilidad de 3 meses usa anual − (Q1+Q2+Q3). Se marca `epsEstimated: true`. Los cierres con EPS anual etiquetado
conservan su Q4 real (anual − Q1..Q3).

### E. Trimestre provisional del comunicado de resultados (8-K) — top 20 (`prisma/edgar-8k-provisional.ts`)

Entre el comunicado (8-K, Item 2.02) y el 10-Q pasan días o semanas (NVDA: 17-nov-2026, 10-Q después). Para las 20 empresas de
mayor capitalización se agrega ese trimestre con `provisional: true`, `source: 'EDGAR-8K'` y `form: '8-K'`:
- El anexo EX-99.1 no trae XBRL: se lee el estado de resultados (escala de la propia tabla o el «(In …» más cercano; columna del
  año más reciente; ingresos, utilidad neta y EPS diluido; fecha «quarter ended …» o, si no, último cierre + 91 días).
- **Autovalidación por empresa**: antes se lee el comunicado del trimestre ya guardado y debe reproducir su 10-Q (ingresos ±1%,
  EPS ±max(0.02, 1%)); si no, la empresa espera su 10-Q. Además ingresos 0.4–2.5× y acciones implícitas 0.7–1.3× del trimestre
  anterior. Verificado (3-dic-2026): AAPL, NVDA, GOOGL, MSFT y AMZN exactos; META, TSLA, JPM, V, AMD, XOM, JNJ, BRK.B, WMT no
  pasan y esperan su 10-Q.
- Se reemplaza solo: el chequeo diario compara contra el último trimestre con fuente `EDGAR` (sin provisionales), así que el
  10-Q dispara el sync y la lista se reconstruye desde EDGAR. Un comunicado nuevo del top dispara el sync si es > 75 días
  posterior a lo guardado (incluido el provisional, para no repetirse).
- En el portal, insignia «8-K PROV.» (ámbar) y «EDGAR EST.» para EPS estimados (`src/lib/quarterSource.ts`).

## 3. Asignación de Periodo (Q1..Q4) y Año Fiscal (`fiscalYear`)

El mes de cierre oficial del reporte Form 10-K (`closingMonth`) se detecta automáticamente para cada empresa:

### A. Regla única por meses desde el cierre fiscal

Ver regla 3 de la sección inviolable: `fiscalQuarter(fin_del_trimestre, closingMonthOf(fin_del_último_10-K))`. Ejemplos verificados:
ADI (cierre fines de oct.) ene/may/ago/oct = Q1/Q2/Q3/Q4; ORCL (may.) ago = Q1 del año fiscal siguiente; NVDA (ene.) oct = Q3 FY+1;
COST (trimestres 12/12/12/16 semanas) nov/feb/may/ago = Q1/Q2/Q3/Q4; AAPL, MSFT y año calendario sin cambios.

---

## 4. Algoritmo de Derivación del Trimestre Q4

Debido a que las empresas estadounidenses **no emiten un Formulario 10-Q de 3 meses para el cuarto trimestre (Q4)**, el valor de $Q4$ se deriva formalmente a partir del reporte anual auditado Formulario 10-K:

$$\text{EPS}_{Q4} = \text{EPS}_{\text{Form 10-K FY}} - \left( \text{EPS}_{Q1} + \text{EPS}_{Q2} + \text{EPS}_{Q3} \right)$$

- Se ajustan todos los valores previamente por **split acumulativo de acciones** (`YahooFinance stockSplits`).
- Se registra la entrada $Q4$ con la fecha de cierre oficial del Formulario 10-K (`fyEndDate`) para mantener la continuidad del calendario.

---

## 5. Salvaguardas Automatizadas Contra Regresiones

Para garantizar que ningún agente o desarrollador altere o rompa estas reglas por omisión en el futuro, se han establecido tres capas de protección:

1. **Test Automatizado de Auditoría (`npm run test:eps-rules`)**:
   - Ubicado en `apps/backend/src/__tests__/eps-rules.spec.ts`.
   - Ejecuta validaciones automatizadas sobre los datos procesados de **AAPL**, **NVDA**, **MSFT** y **AMZN**.
   - Verifica:
     - Que todos los años tengan exactamente 4/4 trimestres.
     - Que no existan trimestres duplicados ($Q1, Q1$).
     - Que los periodos de NVDA, MSFT y AAPL coincidan con sus cierres de 10-K auditados.

2. **Comentarios de Bloqueo en Código Fuente (`CRITICAL DO NOT MODIFY`)**:
   - Presentes en `sync-all-stocks-edgar.ts` y `StockHistoryTable.tsx`.

3. **Regla Antigravity Persistente (`.antigravity/rules`)**:
   - Registrada en la configuración del agente AI para ser evaluada antes de cualquier modificación al parser de SEC EDGAR o desgloses de EPS.
   - En la vista Anual o filas históricas, busca los trimestres donde `q.fiscalYear === targetYr`.
   - Si existen los 4 trimestres auditados (`length === 4`), calcula la suma exacta del Form 10-K. Si falta alguno, marca `N/A`.
