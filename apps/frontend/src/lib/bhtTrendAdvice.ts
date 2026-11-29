// Consejo combinado BHT × tendencia (vista Estrategia). Se apoya en el estudio 1993–2026: la tendencia casi no cambia
// el rendimiento esperado dentro de cada banda del BHT, pero sí el camino (caídas). La banda Neutral con el S&P 500
// abajo de su SMA 200 fue la combinación más peligrosa. Alineado con las escaleras de Tranches: con la tendencia en contra
// se compra por tramos (T1 en 1×, el apalancamiento en T2–T4) y la venta por valuación empieza en BHT 70 (V1–V3; V5 si
// se rompe la tendencia). Lectura estadística del modelo, no una recomendación.
import type { TrendRegime } from './trendRegime';

export type AdviceTone = 'good' | 'ok' | 'warn' | 'bad';
const ABOVE_200: TrendRegime[] = ['UPTREND', 'PULLBACK'];

/** band: 0 (<40) · 1 (40–49) · 2 (50–61) · 3 (62–69) · 4 (70+). */
export function trendAdvice(band: number, regime: TrendRegime | null, locale: string): { tone: AdviceTone; title: string; text: string } | null {
  if (!regime) return null;
  const es = locale === 'es';
  const up = ABOVE_200.includes(regime);
  const pick = (tone: AdviceTone, esT: [string, string], enT: [string, string]) => ({ tone, title: (es ? esT : enT)[0], text: (es ? esT : enT)[1] });
  switch (band) {
    case 0:
      return up
        ? pick('good', ['Miedo con tendencia a favor', 'Históricamente el mejor escenario: rendimiento alto a 12 meses y caídas pequeñas en el camino.'],
            ['Fear with the trend in favor', 'Historically the best setup: strong 12-month returns with small drawdowns along the way.'])
        : pick('ok', ['Miedo con tendencia bajista', 'El rendimiento a 12 meses suele ser igual de alto, pero el camino trae caídas fuertes. Escalonar las compras, como la escalera T0–T4, reduce el dolor sin perder mucho rendimiento: el apalancamiento entra cuando la caída se desacelera o se confirma el suelo.'],
            ['Fear in a downtrend', '12-month returns are usually just as high, but the path brings deep drawdowns. Staggering buys, like the T0–T4 ladder, cuts the pain without giving up much return: leverage comes in once the drop slows or the bottom is confirmed.']);
    case 1:
      return up
        ? pick('good', ['Zona favorable con tendencia sana', 'Rendimiento razonable con caídas acotadas.'], ['Favorable zone, healthy trend', 'Reasonable returns with contained drawdowns.'])
        : pick('warn', ['Zona favorable con tendencia bajista', 'Menor rendimiento y caídas más frecuentes: entrar por tramos. La escalera de compra empieza pequeño y en 1× (T1) y deja el apalancamiento para cuando la caída se desacelera (T2) o se confirma el suelo (T3).'],
            ['Favorable zone in a downtrend', 'Lower returns and more frequent drawdowns: buy in tranches. The buy ladder starts small and at 1× (T1) and leaves leverage for when the drop slows (T2) or the bottom is confirmed (T3).']);
    case 2:
      return up
        ? pick('good', ['Neutral con tendencia sana', 'Históricamente buen rendimiento a 12 meses y caídas acotadas: mantener posiciones.'], ['Neutral with a healthy trend', 'Historically good 12-month returns with contained drawdowns: hold positions.'])
        : pick('bad', ['Alerta: Neutral con tendencia bajista', 'Históricamente una de las combinaciones más peligrosas (2000–02, 2008): con BHT 56–61 el rendimiento a 12 meses fue negativo y la caída promedio cercana a −25%. No sumar apalancamiento fuera de los tramos de la escalera de compra; con BHT ≥ 60 y la tendencia rota, la escalera de venta puede activar V5.'],
            ['Alert: Neutral in a downtrend', 'Historically one of the most dangerous combinations (2000–02, 2008): with BHT 56–61, 12-month returns were negative and the average drawdown near −25%. Add no leverage outside the buy-ladder tranches; with BHT ≥ 60 and a broken trend, the sell ladder can fire V5.']);
    case 3:
      return up
        ? pick('ok', ['Codicia con tendencia a favor', 'El mercado suele seguir subiendo a pesar de estar caro: la escalera de venta todavía no vende por valuación (empieza en BHT 70); conviene no sumar apalancamiento.'], ['Greed with the trend in favor', 'The market usually keeps rising despite being expensive: the sell ladder does not sell on valuation yet (it starts at BHT 70); avoid adding leverage.'])
        : pick('bad', ['Codicia con tendencia rota', 'Caro y perdiendo la tendencia: riesgo alto de caídas. Si ya hubo ventas en este ciclo de codicia, la ruptura de la SMA 200 activa V5 (tendencia rota).'], ['Greed with a broken trend', 'Expensive and losing the trend: high drawdown risk. If this greed cycle already had sales, losing the 200-day SMA fires V5 (broken trend).']);
    default:
      return pick('bad', ['Riesgo alto sin importar la tendencia', 'Con el BHT en codicia extrema, el rendimiento esperado a 12 meses es cercano a cero o negativo y las caídas son frecuentes. La escalera de venta reduce por tramos al primer signo de debilidad (V1–V3), empezando por el apalancado.'],
        ['High risk regardless of trend', 'With the BHT in extreme greed, expected 12-month returns are near zero or negative and drawdowns are frequent. The sell ladder trims in tranches at the first sign of weakness (V1–V3), leveraged first.']);
  }
}
