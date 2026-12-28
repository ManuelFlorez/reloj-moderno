# Rendimiento de canvas y filtros SVG

Este documento recoge las mediciones del bloque de rendimiento de la rama `perf/movimiento-reducido-rendimiento`: optimización de dibujo en canvas (#18) y ajuste de las regiones de los filtros SVG (#16), junto con los cambios de movimiento reducido (#15) y pausa en pestaña oculta (#17).

## Entorno y metodología

Las mediciones se hicieron con `scripts/measure-performance.mjs` sobre `file:///.../index.html`, sin servidor ni red:

- Windows 11 Pro, Intel Core i5-12500H, Node.js 26.13.0, Playwright 1.66.1 y Chromium headless 161.0.8219.4 (`HeadlessChrome/161.0.8219.4`).
- Viewport 390×844 con `deviceScaleFactor: 2` (390×844 CSS px, 780×1688 píxeles reales).
- Limitación de CPU 4× mediante `Emulation.setCPUThrottlingRate` de CDP.
- Preferencia `prefers-reduced-motion: no-preference`, para medir el modo con todas las animaciones activas.
- Tres ejecuciones secuenciales por variante para reducir el efecto de calentamiento y de carga de fondo. Las tablas muestran la mediana de las tres.

El script inyecta un observador antes de cargar la página y mide dos fases:

1. **Ensamblaje**: desde que termina la carga hasta que el reloj queda montado (se quitan las clases `exploded` y `assembling`). Incluye la animación 3D de entrada y el bucle de dibujo del reloj.
2. **Inclinación**: 2,5 s de eventos `pointermove` sostenidos sobre el escenario, con el reloj ya montado y el bucle completo activo.

Se registran las marcas de tiempo de `requestAnimationFrame` y las tareas largas con `PerformanceObserver` (`longtask`). A partir de ellas:

- **FPS**: intervalos entre frames divididos por el tiempo total medido.
- **p95**: percentil 95 del intervalo entre frames.
- **Frame medio**: duración total dividida entre el número de intervalos.
- **Tareas largas**: número, duración total y duración máxima de las entradas de más de 50 ms.

Para ejecutar el mismo banco de pruebas:

```bash
npm run perf
node scripts/measure-performance.mjs --json resultados.json
node scripts/measure-performance.mjs --file otra-copia.html
```

La variante `--file` debe apuntar a un HTML que tenga `styles.css` y la carpeta `js/` junto a él, porque la página carga esos recursos con rutas relativas.

## Comparativa

Variantes comparadas:

- **Base (`d10ed3a`)**: `main` antes de este bloque, con filtros SVG originales y creación de gradientes/cadenas de color en cada frame.
- **Canvas (#18)**: versión final con los filtros SVG originales, para aislar el cambio de canvas.
- **Final (#16 + #18)**: versión final de esta rama, con regiones de filtro ajustadas y sprites de canvas.

### Ensamblaje

| Variante | FPS (3 ejecuciones) | FPS mediana | p95 mediana | Frame medio mediano | Tareas largas (mediana) |
| --- | --- | ---: | ---: | ---: | --- |
| Base (`d10ed3a`) | 43,13 / 40,46 / 44,66 | 43,13 | 33,40 ms | 23,19 ms | 0 |
| Canvas (#18) | 42,93 / 40,00 / 37,39 | 40,00 | 33,40 ms | 25,00 ms | 0 |
| Final (#16 + #18) | 55,42 / 55,85 / 54,89 | **55,42** | 33,30 ms | **18,04 ms** | 0 |

### Inclinación sostenida

| Variante | FPS (3 ejecuciones) | FPS mediana | p95 mediana | Frame medio mediano | Tareas largas (mediana) |
| --- | --- | ---: | ---: | ---: | --- |
| Base (`d10ed3a`) | 31,97 / 31,17 / 28,82 | 31,17 | 50,00 ms | 32,08 ms | 0 (una ejecución: 7 tareas, 423 ms) |
| Canvas (#18) | 33,55 / 31,97 / 34,12 | 33,55 | 33,40 ms | 29,80 ms | 0 |
| Final (#16 + #18) | 36,32 / 35,30 / 37,26 | **36,32** | 33,40 ms | **27,53 ms** | 0 (una ejecución: 6 tareas, 360 ms) |

### Lectura de los resultados

- **Filtros SVG (#16)**: es la mejora más clara en las mediciones. Comparando la variante Canvas (mismos cambios de canvas y JavaScript, filtros antiguos) con la Final, el ensamblaje pasa de 40,00 a 55,42 FPS de mediana (+38,6 %) y el frame medio baja de 25,00 a 18,04 ms (−27,8 %). En inclinación sostenida sube de 33,55 a 36,32 FPS (+8,3 %) y el frame medio baja de 29,80 a 27,53 ms (−7,6 %).
- **Canvas (#18)**: en inclinación sostenida la mediana sube de 31,17 a 33,55 FPS respecto a la base y el frame medio baja de 32,08 a 29,80 ms. En ensamblaje la diferencia queda dentro del ruido entre ejecuciones (40,00 frente a 43,13 FPS, con solapamiento de rangos). El objetivo principal de #18 es evitar asignaciones y creación de gradientes/cadenas de color en cada frame, no solo aumentar FPS en este escenario.
- **Respecto a la base**: la versión final mejora el ensamblaje de 43,13 a 55,42 FPS de mediana (+28,5 %) y la inclinación de 31,17 a 36,32 FPS (+16,5 %). El frame medio baja un 22,2 % en ensamblaje y un 14,2 % en inclinación.
- **Variabilidad**: hay ruido de planificación y recolección de basura en un entorno headless. La base tuvo una ejecución de inclinación con 7 tareas largas (423 ms en total) y la final otra con 6 tareas largas (360 ms en total); las medianas de FPS y frame medio son más representativas que una ejecución aislada. El p95 de la base en inclinación (50,00 ms) también refleja esa cola.

## Qué cambió

### #18: canvas con sprites y estilos precalculados

- Las partículas de éter precalculan su `fillStyle` al crearse, en lugar de construir una cadena `rgba(...)` en cada frame.
- Los asteroides usan tres paletas con sprites reutilizables: halo radial de 128×128 y estela lineal de 256×32, generados una vez al cargar la página.
- El núcleo y los escombros usan colores precalculados; los escombros aplican su desvanecimiento con `globalAlpha` dentro de un `save()/restore()` en lugar de reconstruir un `rgba(...)` por partícula.
- Se conservan la apariencia, la duración aproximada de 7 s de la lluvia y la limpieza de temporizadores/canvas al detenerla.

### #16: regiones de filtro ajustadas al contenido

Los filtros `feDropShadow` se aplicaban a cada `<svg>` de capa con regiones porcentuales muy amplias. Ahora cada filtro tiene una región ajustada al contenido real de su capa más 3σ de desenfoque y el desplazamiento de la sombra, expresada en porcentaje del viewport SVG de 800×800:

| Filtro | Región anterior | Región nueva | Uso |
| --- | --- | --- | --- |
| `shadowDeep` | x −20 %, y −20 %, 140 % × 140 % | x −2 %, y −2 %, 104 % × 106 % | Placa base y corona |
| `shadowLayer` (antes) | x −25 %, y −25 %, 150 % × 150 % | Separado en tres filtros por capa | Engranajes, puentes y bisel |
| `shadowGears` | — | x 17 %, y 17 %, 66,5 % × 67 % | Tren de engranajes y fase lunar |
| `shadowBridges` | — | x 17,5 %, y 23 %, 65,5 % × 32,5 % | Puentes y volante |
| `shadowBezel` | — | x 5 %, y 5 %, 90,5 % × 91 % | Bisel, tornillos e índices |
| `shadowHands` | x −30 %, y −30 %, 160 % × 160 % | x 18,5 %, y 18,5 %, 63,75 % × 64,5 % | Manecillas |
| `softGlow` | x −40 %, y −40 %, 180 % × 180 % | Sin cambios | Destellos pequeños de luna y segundero |

La reducción evita rasterizar márgenes invisibles del filtro en cada repintado. `softGlow` se mantiene porque se aplica a elementos pequeños y su región ya es reducida.

### Alternativas descartadas

- Se probó aplicar `filter: drop-shadow(...)` por CSS sobre `.watch-layer` con unidades relativas al tamaño del reloj. El resultado visual cambiaba de forma apreciable y las mediciones no fueron consistentes (incluyendo ejecuciones con más tareas largas), así que se descartó.
- Se probó mover el filtro a un `<g>` interno en lugar de aplicarlo al `<svg>` de la capa; tampoco se conservó porque complicaba las regiones y no aportaba una ventaja estable frente a la versión final.

## Verificación visual

Se compararon capturas con el reloj en movimiento reducido y la hora congelada a las 12:34:57 mediante el reloj de Playwright, en escritorio (1280×720), móvil (390×844) y modo Lume, entre la variante con filtros antiguos y la final:

- Las diferencias quedaron localizadas dentro del reloj (sin recortes en los bordes de las sombras ni cambios en el fondo o los controles).
- El porcentaje de píxeles con alguna diferencia fue 5,84 % en escritorio, 9,49 % en móvil y 0,68 % en Lume; la diferencia media por canal en esos píxeles fue 2,53, 2,40 y 1,26 sobre 255, respectivamente. Corresponden a variaciones finas de rasterizado/antialias de las sombras, no a sombras ausentes o cortadas.

## Optimización de la inclinación 3D sostenida (#42)

Durante la inclinación sostenida (puntero en movimiento) el reloj rendía por debajo de lo esperable. Un perfil con trazas de Chromium (CDP) sobre 36 frames de la fase de inclinación mostró tres costes dominantes: recálculo de estilos (72 pasadas sobre ~13 550 elementos), rasterizado de capas y producción de recursos de canvas en cada frame.

### Qué cambió

- **`--tilt-x` y `--tilt-y` registradas con `@property`** (`<angle>`, `inherits: false`, valor inicial `0deg`). Antes eran propiedades personalizadas heredables: cambiarlas en cada `pointermove` invalidaba el estilo de todo el subárbol SVG. Ahora solo se invalida `.watch-3d-root`, que es quien las consume en su `transform`.
- **Canvas de asteroides con marca de «sucio»** (`js/canvas-scene.js`). `updateAsteroids` hacía `clearRect` del canvas completo en cada frame aunque no hubiera partículas, lo que invalidaba el canvas y obligaba a recomponerlo. Ahora solo limpia cuando hay partículas o queda un último frame por borrar.

No se modificó ninguna animación ni el aspecto del reloj.

### Resultados (tres ejecuciones, fase de inclinación)

Entorno de medición: Chromium headless en Linux con renderizado por software, 390×844 @2x, CPU limitada 4×. **No es el equipo de las mediciones anteriores** de este documento, por lo que los valores absolutos no son comparables con las tablas previas; solo lo son las variantes entre sí.

| Variante | FPS (3 ejecuciones) | FPS mediana | p95 mediana (ms) | Tareas largas (3 ejecuciones) |
| --- | --- | --- | --- | --- |
| Antes (main) | 16.6 / 22.0 / 18.3 | 18.3 | 83.4 | 23 / 10 / 23 |
| Después (@property + canvas sucio) | 32.4 / 33.3 / 34.1 | 33.3 | 50.0 | 1 / 0 / 0 |

Cada optimización por separado (tres ejecuciones cada una, mismo entorno):

| Variante | FPS (3 ejecuciones) | Tareas largas |
| --- | --- | --- |
| Solo canvas sucio (sin `@property`) | 19,5 / 20,7 / 19,3 | 17 / 5 / 15 |
| Solo `@property` (sin canvas sucio) | 23,8 / 25,5 / 32,3 | 1 / 1 / 2 |

El mayor beneficio viene de `@property`; el canvas sucio aporta una mejora adicional y reduce la variabilidad.

### Alternativas descartadas

- **Reducir la frecuencia de actualización de engranajes, volante y luna** (un frame de cada dos con `dt` acumulado) cuando el frame time sube. Tras las dos mejoras anteriores las tareas largas casi desaparecieron, así que no se justificaba una degradación visible del movimiento.
- **`will-change` permanente en las capas** (`.watch-layer`). Aumenta el consumo de memoria de GPU en todo momento y la traza no mostró que la promoción de capas fuera el cuello de botella.

### Verificación visual

Capturas en escritorio (1280×720) y móvil (390×844), reloj en movimiento reducido con la hora congelada a las 12:34:57 y el reloj inclinado, antes y después: en móvil son idénticas píxel a píxel. En escritorio la zona que difiere es la misma que varía entre dos ejecuciones idénticas de la versión nueva (la versión anterior coincidió exactamente con una de ellas), es decir, variación de temporización y no un cambio de aspecto.

## Tema «Cinco elementos»: coste del flujo de color

El tema `elementos` hace fluir los colores madera → fuego → tierra → metal → agua. La primera implementación reescribía los tokens CSS de acento (`--accent-*`) unas ocho veces por segundo desde JavaScript. Como esos tokens se heredan por todo el documento y los usa el SVG, cada cambio invalidaba el estilo de toda la página y la inclinación sostenida cayó a ~12 FPS (p95 ≈ 133 ms, 19 tareas largas) frente a ~30 FPS del tema Cian, medido en el mismo entorno que la sección anterior (Chromium headless con renderizado por software, CPU 4×, tres ejecuciones, `npm run perf -- --theme elementos`).

La versión final **no toca tokens CSS**: el flujo visible es un anillo y un resplandor con `conic-gradient` que solo animan `transform` (compositor), y el color de los canvas (éter, asteroides, constelación) se mueve por el mismo ciclo desde JavaScript cada 500 ms, recoloreando las partículas sin reiniciarlas. Con movimiento reducido o con la pestaña oculta el flujo se detiene.

| Tema | FPS en inclinación (3 ejecuciones) | Mediana | p95 mediana (ms) |
| --- | --- | --- | --- |
| Cian (referencia) | 29,8 / 29,8 / 29,6 | 29,8 | 50,1 |
| Cinco elementos, tokens CSS animados (descartado) | 12,7 / 11,4 / 25,6 | 12,7 | 133,3 |
| Cinco elementos, anillo por `transform` + canvas (final) | 19,0 / 25,4 / 25,0 | 25,0 | 66,7 |

Con la animación de «respiración» del anillo (escala 0,93–1,07 en 9 s, también solo `transform`) la mediana de tres ejecuciones fue ≈ 22 FPS (p95 66,7 ms, sin tareas largas), es decir, alrededor de un 25 % menos que Cian en este entorno. Antes de añadirla el coste era de alrededor de un 15 % de FPS frente a Cian en este entorno (sin tareas largas relevantes). Al añadir el remolino neón (dos capas con arcos que giran en sentidos opuestos) y ampliar la respiración (escala 1–1,2, de modo que el anillo toca la caja en el mínimo y se separa de la esfera en el máximo) la mediana de tres ejecuciones bajó a ≈ 18,5 FPS (p95 ≈ 83 ms, sin tareas largas), un ~38 % menos que Cian en este entorno de renderizado por software; con GPU real el coste de componer capas translúcidas suele ser mucho menor. La secuencia elemento a elemento (cada elemento solo y después la combinación) añade capas de un solo color que se funden con `opacity` y un único `@property --solo` animado dentro de `.elements-flow` (≈ 8 elementos); la mediana de tres ejecuciones quedó en ≈ 19 FPS, sin cambio apreciable frente al remolino sin secuencia, con p95 algo mayor (≈ 117–133 ms) y ruido de tareas largas en una de las ejecuciones. Quitar el `filter: blur()` del resplandor o del remolino no dio una mejora distinguible, así que se mantuvo por su aspecto. Como en el resto del documento, los valores absolutos dependen del entorno; sirven para comparar variantes entre sí.

## Animaciones de energía de bajo costo (#56–#59)

Se añadieron cuatro animaciones activables desde Ajustes (`js/energy.js`): destello al cambiar el minuto o la hora, latido del segundero, ondas desde el centro y cometa orbital. Todas animan solo `transform` y `opacity`; el destello y el latido usan la API de animaciones (una animación corta por evento) y las ondas son CSS puro. El cometa es una animación de 60 s alineada con el segundo actual. Con movimiento reducido o con la pestaña oculta no se ejecutan, y una prueba E2E comprueba que las animaciones solo usan esas dos propiedades.

Medición de la inclinación sostenida (tres ejecuciones, tema Cian, mismo entorno y misma sesión; este entorno resultó más rápido que el de las secciones anteriores, así que solo es comparable el antes y el después):

| Variante | FPS (3 ejecuciones) | Mediana | p95 mediana (ms) | Tareas largas |
| --- | --- | --- | --- | --- |
| Sin las animaciones (`main`) | 58,8 / 56,4 / 53,7 | 56,4 | 33,2 | 0 / 0 / 0 |
| Con las cuatro activas | 52,5 / 56,5 / 52,5 | 52,5 | 33,3 | 0 / 0 / 0 |

El coste medido es de un ~5 % de FPS en la mediana, dentro del ruido de este tipo de medición, sin tareas largas.

## Animaciones de costo medio (#60–#63)

Se añadieron cuatro animaciones más, con interruptor en Ajustes:

- **Reflejo de cristal (#60):** `tilt.js` escribe solo el `transform` del destello (no usa variables CSS), así que la inclinación no vuelve a invalidar estilos como ocurría antes de #42.
- **Constelaciones progresivas (#61):** un bucle `requestAnimationFrame` propio redibuja el canvas pequeño (190×150) durante 1,8 s y se detiene solo; fuera de ese tiempo no hay trabajo.
- **Marea de éter (#62):** durante 4,5 s cada hora se rota la posición de las partículas existentes alrededor del centro; no se crean partículas ni se reinicia el éter.
- **Eclipse (#63):** dos capas (`transform` de la luna y `opacity` de la sombra) durante 12 s a las :30, sin `filter` ni `backdrop-filter`.

Inclinación sostenida, tema Cian, tres ejecuciones por variante en el mismo entorno y sesión:

| Variante | FPS (3 ejecuciones) | Mediana | p95 mediana (ms) |
| --- | --- | --- | --- |
| Sin las cuatro (`main`) | 28,2 / 27,8 / 32,7 | 28,2 | 50,0 |
| Con las cuatro activas | 25,3 / 32,4 / 29,4 | 29,4 | 50,1 |

No hay diferencia medible (la variación entre ejecuciones es mayor que la diferencia entre variantes). La medición cubre el estado estacionario: la marea y el eclipse solo ocurren cada hora y cada media hora y no entran en la ventana de 2,5 s del script, así que su coste se estudió con pruebas funcionales (`tests/animations.spec.js`) y no con `npm run perf`.

## Animaciones de alto costo (#64–#66)

Tres animaciones más, cada una con interruptor en Ajustes y atajo de vista previa (`D`, `T`, `O`). Cómo se mantiene su coste acotado:

- **Despliegue de capas (#64):** reutiliza la clase `assembling` (las capas solo se promueven mientras dura) y el estado «ensamblando», por lo que la inclinación se ignora y no se suman dos fuentes de movimiento 3D. Solo mueve las capas en `translateZ`: sin opacidad, escala ni giro, a diferencia del reensamblaje. Dura ~2,5 s.
- **Tormenta de asteroides (#65):** el número de asteroides crece con el área de la ventana (18–44 en 4 s), con tope de 24 asteroides y 260 restos a la vez. La probabilidad de soltar restos baja con la cantidad de asteroides, con el número de restos y con frames lentos (con pocos asteroides es la de siempre). Los asteroides y restos se quitan en su sitio (sin `splice`). En ventanas grandes (≥ 900 000 px de canvas) el canvas de asteroides baja a la mitad de resolución por eje mientras dura la tormenta y se restaura al terminar, porque el coste dominante es rellenar y recomponer un canvas a pantalla completa.
- **Onda expansiva (#66):** un anillo de CSS animado con la Web Animations API (`transform` y `opacity`, en el compositor). El contenedor es `display: none` fuera de la onda, así que no hay capa de GPU reservada el resto del tiempo. Un degradado radial sustituye a `border` + `box-shadow`. El empuje a las partículas del éter usa el progreso real de la animación (`getComputedTiming`), de modo que anillo y partículas no se desfasan, y se aplica solo mientras la onda está activa. Parte apagada en dispositivos táctiles (`pointer: coarse`).

Medición con `npm run perf -- --scenario <nombre> [--viewport 1920x1080]` (tres ejecuciones por variante, mediana; «sin optimizar» son copias del mismo código con las optimizaciones retiradas). Las cifras de distintas sesiones no son comparables entre sí (el entorno varió de ~20 a ~11 FPS en reposo), solo las de una misma tabla.

Ventana 1920×1080, misma sesión:

| Escenario | Optimizada | Sin optimizar | Reposo |
| --- | --- | --- | --- |
| Onda expansiva (FPS) | 17,1 | 12,4 | 19,7 |
| Tormenta (FPS, sesión posterior más lenta, intercalada) | 10,6 | 8,9 | 11,1 |
| Tormenta (tareas largas por ejecución) | 8–13 | 34–41 | 0–8 |

Móvil 390×844 a 2x: tormenta 34,3 frente a 34,0 FPS y onda 44,7 frente a 45,0 FPS (sin diferencia: con 18 asteroides los topes casi no se alcanzan). El despliegue de capas rinde igual que el reensamblaje (41,2 frente a 41,3 FPS; reposo 49,0). El peor caso, una hora en punto con destello, marea, tormenta y onda a la vez, quedó en 31,6 FPS (móvil) y 13,1 (1920×1080) frente a 32,6 y 12,7 sin optimizar: es la suma de efectos simultáneos y en este entorno no mejora de forma medible; la ganancia está en la onda y en la tormenta por separado.

## Limitaciones

- Las cifras son de Chromium headless con CPU limitada 4× en un equipo concreto; no sustituyen mediciones en GPU real, Safari/Firefox o dispositivos móviles físicos. Sirven para comparar variantes en el mismo entorno.
- El banco de pruebas usa tres ejecuciones por variante; diferencias pequeñas deben interpretarse con cautela por la variabilidad de las tareas largas y del planificador.
- La fase de ensamblaje incluye trabajo de JavaScript y repintados SVG; la de inclinación es una carga sostenida de transformaciones 3D y canvas. Los filtros afectan sobre todo a la primera y de forma más moderada a la segunda.
