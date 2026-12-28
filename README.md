# Reloj Híbrido Moderno Místico 3D

Una experiencia visual interactiva de reloj con una estética futurista, mecánica y espacial. La interfaz combina un reloj analógico y digital con una esfera mecánica animada y efectos visuales.

**Demo:** [https://manuelflorez.github.io/reloj-moderno/](https://manuelflorez.github.io/reloj-moderno/)

## Características

- Reloj analógico y digital sincronizados con la hora local del dispositivo, con fecha local visible en formato configurable (DD/MM/AAAA, AAAA-MM-DD o DD-MM-AAAA) y hora en 24 o 12 horas.
- Esfera SVG compuesta por capas con profundidad 3D, engranajes, volante, índices, tornillos y fase lunar.
- Inclinación interactiva con mouse y pantalla táctil, limitada al escenario del reloj.
- Animación de ensamblaje del reloj, reproducible desde los controles o con el atajo `R`.
- Atajos globales de teclado para reconstruir, Lume, pantalla completa e inclinación 3D, teclas `1`–`9` y `D`, `T`, `O` para ver cada animación al instante.
- Cuatro paletas de tema (Cian por defecto, Oro, Esmeralda y Cinco elementos), aplicables en caliente sin recargar también en los canvas; los materiales metálicos del SVG acompañan al tema. **Cinco elementos** recorre los colores de Wu Xing uno por uno (madera, fuego, tierra, metal y agua, 4 s cada uno) y termina con la combinación de los cinco (10 s), en un ciclo de 30 s, con un anillo giratorio y un remolino neón de arcos de colores que se agrandan y se achican alrededor de la caja (tocan el borde en el mínimo y se separan de la esfera en el máximo) y el color de las partículas, y queda en una paleta estática con movimiento reducido.
- Modo Lume, partículas de éter y lluvia de asteroides con constelaciones zodiacales.
- Panel de ajustes plegable y accesible para los controles secundarios.
- Metadatos Open Graph y Twitter Card con imagen de vista previa social.
- Segundero con movimiento fluido o por saltos.
- Lluvia automática de asteroides cada minuto, desactivable desde ajustes.
- Preferencias de los controles persistidas en `localStorage` (incluidos tema, formato horario y formato de fecha).
- PWA instalable con manifiesto, iconos locales y service worker con precaché versionado para funcionar sin conexión tras la primera visita.
- Modo de pantalla completa.
- Diseño adaptable a pantallas pequeñas.
- Respeta la preferencia del sistema para reducir movimiento y expone el estado de los controles a tecnologías de asistencia.
- Con movimiento reducido, los engranajes, el volante, la fase lunar y las animaciones CSS ambientales permanecen pausados; los toggles manuales de 3D, éter y segundero siguen disponibles y la lluvia automática se deshabilita sin borrar la preferencia guardada.
- Al ocultar la pestaña pausa las animaciones CSS, cancela frames y temporizadores, asienta el ensamblaje, detiene la lluvia de asteroides y reinicia la inclinación; al volver, reanuda el reloj.
- Canvas adaptados a pantallas de alta densidad (HiDPI), con sprites reutilizables para halo, estela y escombros, sin dependencias externas de JavaScript ni peticiones de red.

## Requisitos

- Un navegador moderno con soporte para SVG, Canvas, CSS 3D y JavaScript.
- Funciona completamente sin conexión: la fuente Inter va incrustada en `styles.css` y la aplicación solo carga archivos estáticos locales (sin peticiones externas ni dependencias de ejecución).
- Para instalar la PWA y usar el service worker se necesita abrir la aplicación por `https://` o en un origen local seguro como `http://localhost` (el service worker no se registra en `file://`).

## Uso

Abre `index.html` directamente en un navegador. No se requiere instalación ni servidor local; en `file://` la aplicación funciona igualmente, pero sin registro de service worker.

### PWA y uso sin conexión

En la [demo publicada en GitHub Pages](https://manuelflorez.github.io/reloj-moderno/) (HTTPS) o al servir la carpeta por `http://localhost`, el navegador ofrece instalar la aplicación como PWA independiente. Tras la primera carga, `sw.js` guarda en caché `index.html`, `styles.css`, los scripts de `js/`, el manifiesto y los iconos con rutas relativas, y responde desde esa caché; si se recarga sin conexión, la navegación vuelve a `index.html` y el reloj sigue funcionando. Al activarse una versión nueva del service worker se eliminan las cachés antiguas con el prefijo `reloj-moderno-`.

#### Ciclo de actualización

- **Versión automática:** el despliegue sustituye `CACHE_VERSION` de `sw.js` por `sha-<commit>` (paso «Sellar la versión de caché» del workflow), así que cada publicación cambia `sw.js` y el navegador la detecta sin depender de acordarse de subir la versión a mano. En el repositorio `CACHE_VERSION` queda como valor de desarrollo (`v3`); `npm run check:assets` comprueba que la línea exista para que el sellado funcione.
- **Aviso y activación controlada:** la versión nueva se instala en su propia caché y queda en espera. `js/pwa.js` muestra «Nueva versión disponible» con **Actualizar** y **Más tarde**; la acción también queda en Ajustes («Actualizar aplicación»). Al aceptar se envía `SKIP_WAITING`, el worker nuevo se activa y la página se recarga una sola vez. La primera instalación no muestra aviso ni recarga. Al volver a la pestaña se busca una versión nueva (como máximo cada 15 minutos).
- **Sin mezclar versiones:** cada service worker responde solo desde su propia caché y el precaché se descarga saltándose la caché HTTP; las cachés antiguas con prefijo `reloj-moderno-` se borran al activarse (las de otras apps se respetan).
- **Offline:** cache-first; una navegación sin conexión a una ruta no cacheada del mismo alcance vuelve a `index.html`.
- **Desarrollo local:** con `python -m http.server` la versión sigue siendo `v3`, por lo que para ver cambios en `sw.js` o en los assets usa «Update on reload» en las DevTools o sube `CACHE_VERSION` mientras pruebas.

#### Instalación y modo standalone

- Cuando el navegador lo permite (`beforeinstallprompt`), Ajustes muestra **Instalar aplicación**. En iOS/Safari, donde no existe ese evento, el mismo botón despliega las instrucciones «Compartir → Añadir a pantalla de inicio».
- Con la app instalada (`display-mode: standalone`, o `navigator.standalone` en iOS) se oculta la instalación y el botón de pantalla completa, y el atajo `F` y su texto de ayuda dejan de aplicarse.

Para probar la PWA en local sin dependencias:

```bash
python -m http.server 8000
# Abre http://localhost:8000/ en el navegador
```

El manifiesto (`manifest.webmanifest`) declara `start_url` y `scope` relativos (`./`), modo `standalone` e iconos de 192×192, 512×512 y 512×512 `maskable` en `icons/`, además del favicon SVG y el icono táctil de Apple. Estos iconos, el color del manifiesto y la imagen social se mantienen con la paleta Cian a propósito: son recursos estáticos y la app solo cambia en caliente `data-theme` y `meta[name="theme-color"]`.

### Controles

La barra inferior muestra la hora digital, la fecha local y las acciones principales. El resto de controles están en el panel **Ajustes** (botón ⚙), un diálogo modal con botón **Cerrar** que también se cierra con `Escape` o pulsando fuera; al cerrarse devuelve el foco al botón Ajustes.

| Control | Función |
| --- | --- |
| Repetir animación | Vuelve a ejecutar el ensamblaje 3D del reloj. |
| Asteroides | Inicia una lluvia de asteroides y muestra una constelación zodiacal. |
| Ajustes | Abre o cierra el panel de controles secundarios. |
| Inclinación 3D | Activa o pausa la inclinación interactiva. |
| Partículas de éter | Muestra u oculta las partículas flotantes. |
| Segundero fluido | Alterna entre movimiento fluido (pulsado) y por saltos. |
| Lume | Alterna el modo luminoso de la esfera. |
| Lluvia automática | Activa o desactiva la lluvia de asteroides al inicio de cada minuto (deshabilitada con movimiento reducido). |
| Pantalla completa | Activa o sale del modo de pantalla completa. |
| Formato 12 h | Alterna la hora digital entre formato de 24 h (por defecto) y 12 h con a. m./p. m. El atributo `datetime` sigue en ISO de 24 h. |
| Tema | Selector con las paletas Cian (por defecto), Oro, Esmeralda y Cinco elementos. También actualiza `meta[name="theme-color"]`. |
| Formato de fecha | Selector de fecha visible: DD/MM/AAAA (por defecto), AAAA-MM-DD o DD-MM-AAAA. El atributo `datetime` sigue siendo ISO independientemente del formato elegido. |

### Atajos de teclado

Los atajos globales se ignoran si el panel de ajustes está abierto, si el foco está en un botón, enlace o campo interactivo, o si se pulsa con `Ctrl`, `Alt` o `Meta` (también se ignoran las repeticiones automáticas).

| Atajo | Acción |
| --- | --- |
| `R` | Repite el ensamblaje 3D del reloj. |
| `L` | Activa o desactiva el modo Lume. |
| `F` | Entra o sale de pantalla completa. |
| `Espacio` | Activa o pausa la inclinación 3D. |
| `1` | Vista previa: destello de minuto. |
| `2` | Vista previa: destello de hora (más grande). |
| `3` | Vista previa: latido del segundero (tres latidos). |
| `4` | Vista previa: ondas desde el centro (7 s). |
| `5` | Vista previa: cometa orbital (una vuelta rápida de 4 s). |
| `6` | Vista previa: reflejo de cristal (barrido de 1,6 s). |
| `7` | Vista previa: constelación que se dibuja poco a poco (con lluvia de asteroides). |
| `8` | Vista previa: marea de éter en espiral (requiere partículas de éter activas). |
| `9` | Vista previa: eclipse (12 s). |
| `D` | Vista previa: despliegue de capas en cascada (también se activa tocando el reloj). |
| `T` | Vista previa: tormenta de asteroides. |
| `O` | Vista previa: onda expansiva. |

Las teclas `1`–`9` lanzan la animación una vez aunque su interruptor de Ajustes esté apagado y sin cambiar las preferencias; con movimiento reducido no hacen nada y lo avisan en una región `role="status"`.

Las preferencias de estos controles (incluidos tema, formato horario y formato de fecha) se guardan en `localStorage` cuando el navegador lo permite. Si el sistema tiene activado reducir movimiento, los controles manuales de inclinación 3D, partículas de éter y segundero fluido pueden activarse igualmente; al desactivar la preferencia del sistema se recuperan las preferencias guardadas. Si no hay ninguna guardada, los toggles parten desactivados en movimiento reducido y activados en modo normal.

El botón **Restablecer preferencias** del panel de ajustes pide una segunda pulsación para confirmar (se cancela al perder el foco, cerrar el panel o tras unos segundos), borra las preferencias guardadas y vuelve a los valores por defecto sin recargar. Los cambios de tema, formato horario, formato de fecha y toggles hechos en otra pestaña se aplican automáticamente mediante el evento `storage`. Los datos corruptos o desconocidos se ignoran y las preferencias antiguas siguen siendo válidas.

## Desarrollo y pruebas

Las herramientas de desarrollo (ESLint, html-validate, Playwright y axe-core) solo se necesitan para validar el proyecto; la página sigue siendo estática y sin build ni dependencias en tiempo de ejecución. El código se reparte en archivos clásicos para conservar la compatibilidad con `file://`:

- `index.html`: estructura y marcado.
- `styles.css`: estilos y fuente Inter incrustada.
- `js/clock-core.js`: datos y funciones puras expuestas en `window.ClockCore`; incluye los registros `THEMES` (con `themeColor` para el metadato) y `DATE_FORMATS`, que alimentan los selectores y la lógica de fecha.
- `js/preferences.js`: lectura, validación y escritura centralizadas de las preferencias (`window.ClockPreferences`, clave `reloj-preferencias-v1`), compartidas por `bootstrap.js` y `app.js`.
- `js/bootstrap.js`: aplicación temprana del tema y las preferencias visuales antes del primer pintado para evitar parpadeos.
- `js/pwa.js`: avisos de actualización del service worker, botón de instalación y adaptación al modo standalone (`window.ClockPWA`).
- `js/theme.js`: aplicación de `data-theme` y `theme-color` y lectura de los tokens CSS que usan los canvas (`window.ClockTheme`).
- `js/dial.js`: construcción procedural del SVG (campo estelar, tornillos, marcas, índices y engranajes; `window.ClockDial`).
- `js/canvas-scene.js`: partículas de éter, lluvia de asteroides y constelaciones zodiacales (`window.ClockScene`).
- `js/assembly.js`: secuencia de auto-ensamblaje 3D (`window.ClockAssembly`).
- `js/tilt.js`: inclinación 3D con ratón y táctil (`window.ClockTilt`).
- `js/energy.js`: animaciones con sus interruptores de Ajustes (destello por minuto/hora, latido del segundero, ondas desde el centro, cometa orbital, reflejo de cristal, marea de éter cada hora, eclipse cada media hora, despliegue de capas al tocar, tormenta de asteroides y onda expansiva cada hora), solo con `transform`/`opacity` (`window.ClockEnergy`). Las constelaciones progresivas viven en `canvas-scene.js` y el movimiento del reflejo en `tilt.js`.
- `js/settings.js`: panel de ajustes accesible (foco atrapado, Escape, clic fuera) y atajos de teclado (`window.ClockSettings`).
- `js/app.js`: punto de composición y arranque: crea el estado compartido, conecta los módulos y mantiene el bucle del reloj, los controles, el restablecimiento y la sincronización de preferencias.
- `manifest.webmanifest`: metadatos de la PWA e iconos instalables.
- `scripts/check-assets.mjs`: comprobación de coherencia de assets (referencias, precaché y publicación).
- `sw.js`: service worker clásico con precaché versionado, estrategia cache-first, respaldo de navegación a `index.html` y limpieza de cachés antiguas.
- `icons/`: iconos locales (`favicon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` y `apple-touch-icon.png`).

### Arquitectura y orden de scripts

Todo son scripts clásicos (sin build, módulos ES ni dependencias en ejecución), por lo que la página sigue funcionando desde `file://`. Cada script expone un único namespace en `window` y los módulos con estado se crean con `create(...)` recibiendo sus dependencias; el estado compartido (toggles, formatos horario y de fecha, y tema) vive en un objeto de `app.js` que se pasa por referencia. Añadir un tema o un formato de fecha nuevo solo requiere ampliar el registro de `clock-core.js` y, en el caso del tema, sus tokens en `styles.css`. `npm run check:assets` valida que todos los scripts estén referenciados, precacheados y publicados.

Orden de carga en `index.html` (cada script solo usa los anteriores):

1. `<head>`: `clock-core.js` → `preferences.js` → `bootstrap.js` (tema antes del primer pintado).
2. Final de `<body>`: `pwa.js` → `theme.js` → `dial.js` → `canvas-scene.js` → `assembly.js` → `tilt.js` → `energy.js` → `settings.js` → `app.js`.

Al añadir un módulo nuevo hay que cargarlo antes de `app.js`, añadirlo a `APP_SHELL` en `sw.js` y documentarlo aquí.

Requisitos: Node.js 20 o superior y npm.

```bash
npm ci
npx playwright install chromium
npm run check
```

Para ejecutar el smoke test en los otros motores:

```bash
npx playwright install firefox webkit
npm run test:e2e:firefox
npm run test:e2e:webkit
```

| Comando | Descripción |
| --- | --- |
| `npm run lint` | ESLint sobre la configuración, los tests y los scripts de `js/`. |
| `npm run validate` | Valida `index.html` con `html-validate` (preset recomendado). |
| `npm run check:assets` | Verifica que los assets de `index.html`, `styles.css`, `manifest.webmanifest`, `APP_SHELL` de `sw.js` y el `cp ... _site/` del workflow existan y sean coherentes. Forma parte de `npm run check` y se ejecuta también en CI. |
| `npm run test:unit` | Ejecuta los tests unitarios de `js/clock-core.js`, `js/preferences.js`, `js/pwa.js`, `js/theme.js` y `scripts/check-assets.mjs` con `node:test`. |
| `npm test` | Ejecuta los tests unitarios y después los E2E de Chromium. |
| `npm run test:e2e` | Ejecuta solo los tests E2E del proyecto `chromium` (áreas, PWA, accesibilidad y smoke). |
| `npm run test:e2e:all` | Ejecuta todos los proyectos configurados (Chromium, Firefox y WebKit). |
| `npm run test:e2e:firefox` | Ejecuta solo el smoke test en Firefox. |
| `npm run test:e2e:webkit` | Ejecuta solo el smoke test en WebKit. |
| `npm run test:a11y` | Ejecuta solo la auditoría de accesibilidad con `axe-core` en Chromium. |
| `npm run og-image` | Regenera `og-image.png` (1200×630) capturando el reloj con Playwright. |
| `npm run perf` | Mide FPS, frame p95 y tareas largas en ensamblaje e inclinación con CPU limitada 4×. Admite `--json <archivo>`, `--file <copia.html>`, `--scenario <idle|rebuild|unfold|shower|storm|shockwave|hour>` y `--viewport 1920x1080`. |
| `npm run check` | Ejecuta lint, validación HTML y tests (unitarios + E2E de Chromium) en ese orden. |

### Estrategia de pruebas

La suite E2E está dividida por área para localizar rápido qué funcionalidad falla. Todas las specs de área abren `index.html` mediante `file://` y comprueban que la página no realiza peticiones externas:

| Archivo | Qué cubre |
| --- | --- |
| `tests/page.spec.js` | Carga inicial, capas del reloj, fuente local, licencia, metadatos sociales, imagen 1200×630, orden de scripts y opciones de los selectores generadas desde `ClockCore`. |
| `tests/digital-clock.spec.js` | Formato HH:MM:SS, `datetime` ISO, fecha local, alternancia 12/24 h y formatos de fecha configurables. |
| `tests/settings.spec.js` | Fondo/blur de barra y panel, toggles con `aria-pressed`, diálogo con foco atrapado (incluidos los selectores), cierre, persistencia, restablecimiento con confirmación, sincronización entre pestañas y normalización de preferencias. |
| `tests/themes.spec.js` | Cambio entre Cian, Oro y Esmeralda en caliente (SVG, materiales, canvas y `theme-color`), persistencia y compatibilidad con preferencias antiguas. |
| `tests/animation-shortcuts.spec.js` | Atajos 1–9 de vista previa: lanzan cada animación aunque su interruptor esté apagado, respetan modificadores, foco, panel abierto y movimiento reducido, y avisan por una región `role=status`. |
| `tests/high-cost-animations.spec.js` | Despliegue de capas al tocar, tormenta de asteroides (topes y disparo a la hora), onda expansiva (anillo, empuje del éter), atajos `D`/`T`/`O`, movimiento reducido y valores por defecto en táctil. |
| `tests/energy.spec.js` / `tests/animations.spec.js` | Animaciones: latido, ondas, cometa, destello, reflejo de cristal, constelaciones progresivas, marea de éter y eclipse (con reloj simulado), interruptores, persistencia y movimiento reducido. |
| `tests/elements-theme.spec.js` | Tema Cinco elementos: anillo giratorio, secuencia elemento a elemento y combinación final, flujo de color en canvas, retirada al cambiar de tema, persistencia y paleta estática con movimiento reducido. |
| `tests/shortcuts.spec.js` | Atajos globales R, L, F y Espacio, modificadores, foco y panel abierto. |
| `tests/constellations.spec.js` | Región `role=status` solo en disparos manuales, disparo automático por minuto y píxeles de canvas. |
| `tests/visibility.spec.js` | Pausa al ocultar la pestaña (animaciones, bucles, inclinación y anuncios) y ensamblaje interrumpido. |
| `tests/tilt.spec.js` | Inclinación 3D solo dentro del escenario, reinicio al salir y gesto táctil. |
| `tests/reduced-motion.spec.js` | Arranque y toggles con `prefers-reduced-motion: reduce` y salida de ese modo. |
| `tests/assembly.spec.js` | Reconstrucción completa con DPR 2 y dimensiones de canvas. |
| `tests/accessibility.spec.js` | Auditoría con `axe-core` (reglas WCAG A/AA) de la vista principal y el panel abierto, en los cuatro temas. |
| `tests/smoke.spec.js` | Prueba mínima multiplataforma (carga, reloj digital, tema y panel) para Chromium, Firefox y WebKit. |
| `tests/pwa.spec.js` | Solo Chromium: manifiesto, iconos, service worker, recarga sin conexión y ausencia de registro en `file://`. |

`playwright.config.js` define tres proyectos: `chromium` ejecuta toda la suite; `firefox` y `webkit` ejecutan únicamente `smoke.spec.js` para ampliar la compatibilidad sin multiplicar el tiempo de CI. El navegador se elige con `--project=<nombre>`, por ejemplo `npx playwright test tests/shortcuts.spec.js --project=chromium`. Las pruebas que usan CDP (`Emulation.setEmulatedMedia`) o el reloj simulado de Playwright se mantienen en Chromium.

La metodología y los resultados de las optimizaciones de canvas y filtros SVG están en [`docs/rendimiento.md`](docs/rendimiento.md).

Si no se puede descargar Chromium de Playwright, se puede verificar localmente con un navegador del sistema sin cambiar la configuración de CI:

```bash
# Bash
PLAYWRIGHT_CHANNEL=msedge npm test

# PowerShell
$env:PLAYWRIGHT_CHANNEL="msedge"; npm test
```

En CI se usa siempre el Chromium instalado por Playwright.

## CI y despliegue

El workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) se ejecuta en cada `push` y `pull_request`:

1. Job `check`: instala las dependencias con `npm ci`, ejecuta `npm run check:assets` para fallar rápido si los assets están desincronizados, instala Chromium con `npx playwright install --with-deps chromium` y ejecuta `npm run check` (lint + validación HTML + coherencia de assets + tests unitarios + E2E de Chromium, incluida la auditoría `axe-core`). Si falla, publica el reporte de Playwright como artefacto.
2. Job `cross-browser` (matriz `firefox` y `webkit`, en paralelo): instala cada navegador con `npx playwright install --with-deps <navegador>` y ejecuta solo `smoke.spec.js` mediante `npm run test:e2e:<navegador>`.
3. Job `deploy`: solo en `push` a `main` y tras superar `check` y `cross-browser`, publica el sitio en GitHub Pages.

**Flujo al añadir un asset nuevo** (script, icono, imagen, fuente…): referenciarlo desde `index.html`, `styles.css` o el manifiesto; añadirlo a `APP_SHELL` en `sw.js` (la versión de caché la sella el despliegue); y añadirlo al `cp ... _site/` del paso «Preparar el sitio estático» del workflow. `npm run check:assets` falla si algún asset referenciado no existe, no está precacheado o no se publica, y si un archivo de `js/` o `icons/` falta en el precaché.

En los `push` a `main` (y solo después de que pasen las comprobaciones) se publican `index.html`, `styles.css`, `js/`, `icons/`, `manifest.webmanifest`, `sw.js` y `og-image.png` en GitHub Pages con las acciones oficiales. La demo queda disponible en [https://manuelflorez.github.io/reloj-moderno/](https://manuelflorez.github.io/reloj-moderno/) y se puede instalar como PWA o usar sin conexión tras la primera visita.

> **Primer despliegue:** en el repositorio hay que activar **Settings → Pages → Source: GitHub Actions**. Después de eso, cada `push` a `main` que pase el CI actualizará la demo automáticamente.

## Tecnologías

- HTML, CSS y JavaScript sin proceso de compilación ni dependencias externas de JavaScript.
- SVG para la esfera y sus componentes.
- Canvas 2D para los efectos de partículas y constelaciones.
- Service worker clásico y web manifest para la PWA (sin build ni dependencias).
- Fuente Inter variable autoalojada e incrustada en `styles.css` como data URI (subconjunto latin, licencia SIL OFL 1.1 en `fonts/LICENSE.txt`).
- ESLint, html-validate, Playwright y axe-core como herramientas de desarrollo (no forman parte del sitio publicado).

## Licencia

El código de este proyecto se distribuye bajo la licencia [MIT](LICENSE).

La fuente Inter incluida en `styles.css` se rige por su propia licencia SIL Open Font License 1.1, disponible en [`fonts/LICENSE.txt`](fonts/LICENSE.txt).
