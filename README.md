# Reloj Híbrido Moderno Místico 3D

Una experiencia visual interactiva de reloj con una estética futurista, mecánica y espacial. La interfaz combina un reloj analógico y digital con una esfera mecánica animada y efectos visuales.

**Demo:** [https://manuelflorez.github.io/reloj-moderno/](https://manuelflorez.github.io/reloj-moderno/)

## Características

- Reloj analógico y digital sincronizados con la hora local del dispositivo.
- Esfera SVG compuesta por capas con profundidad 3D, engranajes, volante, índices, tornillos y fase lunar.
- Inclinación interactiva con mouse y pantalla táctil.
- Animación de ensamblaje del reloj, reproducible desde los controles.
- Modo Lume, partículas de éter y lluvia de asteroides con constelaciones zodiacales.
- Segundero con movimiento fluido o por saltos.
- Modo de pantalla completa.
- Diseño adaptable a pantallas pequeñas.
- Respeta la preferencia del sistema para reducir movimiento y expone el estado de los controles a tecnologías de asistencia.
- Reduce trabajo de animación cuando la pestaña está oculta y baja la frecuencia de actualización en modo de movimiento reducido.
- Canvas adaptados a pantallas de alta densidad (HiDPI), sin dependencias externas de JavaScript.

## Requisitos

- Un navegador moderno con soporte para SVG, Canvas, CSS 3D y JavaScript.
- Funciona sin conexión. La fuente Inter se carga desde Google Fonts cuando hay Internet; sin conexión se usa la fuente del sistema como alternativa.

## Uso

Abre `index.html` directamente en un navegador. No se requiere instalación ni servidor local.

### Controles

| Control | Función |
| --- | --- |
| Repetir animación | Vuelve a ejecutar el ensamblaje 3D del reloj. |
| 3D | Activa o pausa la inclinación interactiva. |
| Éter | Muestra u oculta las partículas flotantes. |
| Asteroides | Inicia una lluvia de asteroides y muestra una constelación zodiacal. |
| Lume | Alterna el modo luminoso de la esfera. |
| Segundero | Alterna entre movimiento fluido y por saltos. |
| Pantalla completa | Activa o sale del modo de pantalla completa. |

La lluvia de asteroides también se activa automáticamente al inicio de cada minuto.

## Desarrollo y pruebas

Las herramientas de desarrollo (ESLint, html-validate y Playwright) solo se necesitan para validar el proyecto; la página sigue funcionando como un único `index.html` estático, sin build ni dependencias en tiempo de ejecución.

Requisitos: Node.js 20 o superior y npm.

```bash
npm ci
npx playwright install chromium
npm run check
```

| Comando | Descripción |
| --- | --- |
| `npm run lint` | ESLint sobre la configuración, los tests y el JavaScript incrustado en `index.html`. |
| `npm run validate` | Valida `index.html` con `html-validate` (preset recomendado). |
| `npm test` / `npm run test:e2e` | Ejecuta los tests E2E de Playwright. |
| `npm run check` | Ejecuta lint, validación HTML y tests E2E en ese orden. |

Los tests abren `index.html` mediante `file://` (no necesitan servidor) y neutralizan la petición a Google Fonts para no depender de la red.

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

1. Instala las dependencias con `npm ci`.
2. Instala Chromium con `npx playwright install --with-deps chromium`.
3. Ejecuta `npm run check` (lint + validación HTML + tests).
4. Si falla, publica el reporte de Playwright como artefacto.

En los `push` a `main` (y solo después de que pasen las comprobaciones) se publica `index.html` en GitHub Pages con las acciones oficiales. La demo queda disponible en [https://manuelflorez.github.io/reloj-moderno/](https://manuelflorez.github.io/reloj-moderno/).

> **Primer despliegue:** en el repositorio hay que activar **Settings → Pages → Source: GitHub Actions**. Después de eso, cada `push` a `main` que pase el CI actualizará la demo automáticamente.

## Tecnologías

- HTML, CSS y JavaScript sin proceso de compilación ni dependencias externas de JavaScript.
- SVG para la esfera y sus componentes.
- Canvas 2D para los efectos de partículas y constelaciones.
- Fuente Inter cargada desde Google Fonts (con fallback del sistema).
- ESLint, html-validate y Playwright como herramientas de desarrollo (no forman parte del sitio publicado).
