# Principios de diseño de los correos de BuyHoldTime

Todo correo que envíe la plataforma (bienvenida, resumen diario, alertas, avisos de cuenta propios) se arma con el
sistema común `apps/backend/src/modules/mail/email-theme.ts` y cumple estos principios. Ejemplos de referencia:
`auth/welcome-email.ts` (bienvenida) y `digest/digest-email.ts` (resumen diario).

## 1. Identidad del portal
- **Encabezado oscuro de marca** (`emailLayout`): degradado navy → turquesa, logo «📈 BuyHold**Time**» y una frase
  corta; a la derecha, opcional, la fecha o el contexto (`kicker`).
- **Un solo acento**: turquesa (`EMAIL.accent` / `accentDark` para botones y enlaces).
- **Lectura del mercado con los colores del portal**: favorable (verde), caution (ámbar), elevated (naranja),
  risk (rojo). El BHT usa exactamente las 5 bandas del portal (`BHT_CUTS`, `BHT_BAND_COLORS`); un test del frontend
  (`src/lib/emailTheme.test.ts`) exige que coincidan con `bhtBands.ts` y `designTokens.ts`.
- Mismos nombres que el portal (indicadores = `Home.parts`, tendencia = `trendRegime.ts`, bandas).

## 2. Estructura y lectura
- Cuerpo claro (fondo `#eef2f7`, tarjeta blanca de 600 px, esquinas redondeadas) para leer bien en cualquier cliente.
- Orden: saludo personal → dato principal en una tarjeta destacada → secciones con título e ícono (`ui.h2(t, '📈')`)
  → llamada a la acción → nota de inversión responsable → pie.
- Una sola llamada a la acción principal (`ui.button`), que lleva al portal.
- Gráficas de rango (p. ej. BHT mensual): barra del mínimo al máximo con la línea del cierre y el número del cierre arriba;
  eje ajustado al rango del periodo; íconos 🟢/🔴 para el mejor momento de compra/venta y ★ para el mejor día.
- Tablas con encabezado en versalitas gris, filas con línea fina, números en tipografía monoespaciada y
  variaciones con flecha y color (`ui.pctCell`: ▲ verde / ▼ rojo; lo que redondea a 0 va gris y sin flecha).
- Íconos (emoji) para orientar, nunca como único portador de información.

## 3. Técnica (compatibilidad)
- HTML con **tablas y estilos en línea**; nada de CSS externo, JS, SVG ni fuentes web. Gráficas con celdas de tabla
  (barras horizontales o verticales con `height`), no imágenes.
- Ancho máximo 600 px; en móvil (`@media max-width:620px`) las columnas `.col` se apilan y `.hide-sm` se oculta.
- **Preheader** oculto con el resumen del correo.
- Tamaño < 102 KB (Gmail recorta): el resumen diario pesa ~82 KB (vigilar al agregar secciones). Para ahorrar peso,
  la fuente de marca va una vez en el `<style>` del encabezado con `!important` y en línea solo un respaldo corto
  (`FONT` = Arial); las celdas vacías de las gráficas no llevan estilos.
- Siempre versión de **texto plano** con el mismo contenido.
- Todo texto dinámico pasa por `esc()`.

## 4. Contenido y cumplimiento
- Tono cercano y positivo, centrado en el largo plazo, la paciencia y la disciplina; nunca promesas de rendimiento.
  Ejemplos numéricos marcados como **ilustrativos**.
- **Licencias**: datos con licencia solo como banda (p. ej. P/E estimado → `maskResponse`), igual que el API público.
- Pie con aviso legal («contenido educativo; no es asesoría…») y enlace al portal.
- Correos recurrentes o de marketing: **solo con consentimiento** (casilla `marketing` del alta), enlace de baja
  visible en el pie y encabezados `List-Unsubscribe` + `List-Unsubscribe-Post` (baja con un clic, RFC 8058;
  `mail/unsubscribe.ts`). Los correos de cuenta (verificación, contraseña) no llevan baja.
- Bilingüe (es/en) según el idioma con que el usuario aceptó los términos; `es-MX` usa punto decimal.

## 5. Antes de publicar un correo nuevo
1. Construirlo con `emailLayout` y los componentes `ui.*` (no copiar estilos sueltos).
2. Tests de la función de render (secciones, escape, idioma, baja si aplica).
3. Revisar capturas en escritorio (760 px) y móvil (390 px) — p. ej. con Playwright `page.setContent(html)`.
4. Enviar una prueba a un buzón propio (`POST /mail/digest/test` para el resumen diario).
