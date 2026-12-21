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

## Requisitos

- Un navegador moderno con soporte para SVG, Canvas, CSS 3D y JavaScript.
- Conexión a Internet para cargar Tailwind CSS y la fuente Inter desde sus respectivos CDN. Sin conexión, la página puede seguir funcionando, pero esos recursos externos podrían no estar disponibles.

## Uso

Abre `reloj_h_brido_moderno_m_stico_3d_1.html` directamente en un navegador. No se requiere instalación ni servidor local.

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

- HTML, CSS y JavaScript sin proceso de compilación.
- SVG para la esfera y sus componentes.
- Canvas 2D para los efectos de partículas y constelaciones.
- Tailwind CSS y fuente Inter cargados desde CDN.
