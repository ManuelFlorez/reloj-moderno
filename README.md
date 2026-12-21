# Reloj Híbrido Moderno Místico 3D

Una experiencia visual interactiva de reloj con una estética futurista, mecánica y espacial. La interfaz combina un reloj analógico y digital con una esfera mecánica animada y efectos visuales.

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

## Tecnologías

- HTML, CSS y JavaScript sin proceso de compilación ni dependencias externas de JavaScript.
- SVG para la esfera y sus componentes.
- Canvas 2D para los efectos de partículas y constelaciones.
- Fuente Inter cargada desde Google Fonts (con fallback del sistema).
