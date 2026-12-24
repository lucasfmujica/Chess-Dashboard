# Diseño de Jaque+

Guía corta para que una pantalla nueva parezca de la misma app. El sistema se llama **«Cuaderno editorial de club de ajedrez»** (lo definió Studio, entró en el PR 55): papel marfil, tinta, verde de paño y latón. Se lee como un cuaderno de torneo, no como un panel de métricas.

Los valores viven en el código, que manda si este archivo queda viejo:

| Qué | Dónde |
|---|---|
| Colores, sombras, escala de texto, tamaño del tablero | `src/index.css` |
| Nombres de Tailwind, radios, fuentes | `tailwind.config.js` |
| Componentes base | `src/components/ui/` |
| Casillas y piezas | `src/components/chess/boardTheme.ts` |

En comentarios del código aparecen los nombres «Planilla» y «Tinta»: son del sistema anterior.

## Reglas

1. **Solo tokens.** `bg-surface`, `text-fg-muted`, `border-hairline`. Nada de hex ni de `gray-500`: un color suelto se rompe en Noche. La excepción son las muestras de `BoardPaletteToggle`, que tienen que mostrar su propia paleta.
2. **Primero `src/components/ui/`.** Si falta una variante, se agrega ahí, no en la pantalla.
3. **Un botón `primary` por zona.** Es la acción que sigue. El resto, `secondary` o `ghost`.
4. **No va una `Card` dentro de otra.** Se separa con una línea (`border-hairline`).
5. **El color nunca va solo.** Un resultado lleva `1`, `½` o `0` (`ResultMark`); una jugada mala, `??`, `?` o `?!`.
6. **Todo se prueba en Día y Noche, a 1600 y 390 px** (skill `/verify`).

## Color

| Token | Día | Noche | Uso |
|---|---|---|---|
| `app` | `#F7F5F0` | `#151412` | Fondo de la página |
| `sidebar` | `#F1EEE8` | `#11100E` | Barra lateral |
| `surface` | `#FFFFFF` | `#1D1C19` | Tarjetas y paneles |
| `surface-2` | `#EFECE4` | `#262420` | Encabezados de tarjeta y de tabla, zonas hundidas |
| `fg` / `fg-muted` / `fg-subtle` | `#1A1916` / `#57534A` / `#666157` | `#ECE9E2` / `#B2ACA0` / `#999387` | Texto principal, secundario y de apoyo |
| `hairline` / `hairline-strong` | `#E6E1D6` / `#C7BFAF` | `#2D2B27` / `#47443D` | Bordes y líneas |
| `accent` | `#1F5E3B` | `#52B77E` | Acción principal, selección, foco |
| `accent-tint` | `#EBF4EE` | `#1B2C22` | Fondo del ítem activo |
| `brass` / `brass-tint` | `#855618` / `#F6EFE2` | `#D9A75A` / `#2B2316` | ELO FIDE, ejercicio en curso, tablero físico, ciclos Woodpecker |
| `win` / `draw` / `loss` | `#1F5E3B` / `#666157` / `#B43427` | `#52B77E` / `#999387` / `#EE8273` | Resultados y aciertos o errores |
| `carbon` / `carbon-pink` | `#F2E8B8` / `#F6DFDC` | `#40391E` / `#442321` | Fondo de `Badge` `today` y `alert`, avisos de error |
| `cat-1` a `cat-6` | | | Series de gráficos, en ese orden |

**Latón no es un segundo acento**: marca lo medido o lo que está en curso. Para acciones va el verde.

**Contraste.** El objetivo es WCAG 2.2 AA. Los pares de texto `fg`, `fg-muted`, `fg-subtle`, `accent`, `brass`, `win`, `draw` y `loss` sobre `app`, `sidebar`, `surface` y `surface-2` dan 5:1 o más en los dos temas. `hairline` y `hairline-strong` no llegan a 3:1: sirven para separar, no como única señal de un control o un estado.

## Tipografía

Fuentes propias en `src/assets/fonts` (la CSP no deja cargar de un CDN).

| Voz | Fuente | Uso |
|---|---|---|
| El libro | Source Serif 4 | Títulos, aperturas, jugadas, planes, preguntas del ejercicio |
| La interfaz | IBM Plex Sans | Botones, navegación, texto corrido |
| El reloj | IBM Plex Mono | ELO, contadores, tiempos, evaluaciones |

Clases: `text-h1` (28 px, una por pantalla, la pone `PageHeader`), `text-h2` (20), `text-h3` (15), `text-label` (11, mayúsculas, para rótulos), `text-notation` (jugadas). Los números que se comparan llevan `tabular-nums` o `nums`.

## Forma

- **Radios:** `rounded-sm` 6 px (badges, tablero), `rounded` 10 px (botones, tarjetas), `rounded-lg` 14 px. `xl` en adelante también da 14.
- **Sombras:** `shadow-card` y `shadow-pop`. La separación la hacen las líneas, no la sombra.
- **Foco:** `focus-visible:outline-2 outline-offset-2 outline-accent`. `Button` y `SegmentedControl` ya lo traen; un control propio lo tiene que sumar.
- **Movimiento:** corto y solo si explica algo. Una animación nueva respeta `prefers-reduced-motion`.

## Componentes

| Componente | Para qué |
|---|---|
| `PageHeader`, `SectionHeading` | Encabezado de pantalla y de sección |
| `Card`, `CardHeader` | La hoja. `flush` saca el padding; `interactive`, si toda la tarjeta se toca |
| `Button` | `primary`, `secondary`, `ghost`, `danger`; `sm` 32 px, `md` 36 px. En un ejercicio las respuestas usan `h-11` (44 px) |
| `SegmentedControl` | Cambiar de vista o filtro en la misma pantalla. Expone `role="tab"` |
| `StatCard`, `ClockBar` | Una métrica, y la tira que las une. Una tira por pantalla, arriba |
| `Badge` | Etiqueta corta. `neutral`, `accent`, `win`, `draw`, `loss`, `today`, `alert` |
| `ResultMark`, `PieceGlyph` | Resultado y color de piezas. Reemplazan a los emojis |
| `Table` | Tablas; scrollea adentro, no estira la página |

## Tablero

- **Constante entre Día y Noche.** Si el tablero cambiara con el tema habría que volver a leerlo. Tres paletas: **Torneo** (`#EFEAD8` / `#7B9A74`, por defecto), **Pizarra** (`#ECEEE9` / `#8B9AA8`) y **Azul** (`#EAE9D2` / `#4B7399`, los colores del Dark Blue de Chess.com). La elección se guarda en `chess-dashboard-board-palette`.
- **Piezas:** **Merida**, las de los libros impresos (por defecto), o **Cristal**, translúcidas. La elección se guarda en `chess-dashboard-piece-set`. Los SVG de Cristal salen de `scripts/build-glass-pieces.mjs`: no se editan a mano.
- Un tablero nuevo usa `boardSquareStyles` y va adentro de `BoardFrame`.
- **Tamaño:** lo decide la columna, no el tablero. La pantalla declara `--board-fit: calc(100dvh - Npx)` y la grilla usa `minmax(0, var(--board-user, var(--board-fit)))`. `N` es el alto de lo que tiene que quedar a la vista. `--board-user` es el tamaño que Lucas arrastró, y vale para todos los tableros.
- La casilla elegida y los destinos usan `--board-highlight`. Azul lo cambia a celeste y, adentro de `.board-frame`, fija los tonos de flechas y marcos (`--win`, `--loss`, `--accent`, `--draw`, `--fg-muted`), porque los del tema se pierden sobre el azul.
- En escritorio, tablero a la izquierda y panel a la derecha; en el teléfono, tablero arriba.

## Texto

Español rioplatense, de vos, corto: «Ver solución», «Tenés un bloque a medias». Mayúscula solo en la primera palabra. Un estado vacío dice qué falta y cómo seguir. Un error dice qué pasó y qué se puede hacer.

## Pendientes conocidos

Medidos el 24/12/2026. No bloquean, pero no hay que copiarlos:

- Los tokens `eval-*` están definidos y ningún componente los usa: `GameViewer` pinta `??` y `?` con `loss` y `?!` con `cat-2`. Si se adoptan, `eval-mistake` en Día no llega a 4,5:1 sobre `surface-2` (4,31) ni sobre `sidebar` (4,40).
- `clock-*` y `text-display` tampoco tienen uso en componentes.
- Las coordenadas del tablero (a-h, 1-8) dan 2,6:1 en Torneo y 4,1:1 en Azul.
- `prefers-reduced-motion` solo frena la animación de carga, no las demás de `src/styles/animations.css`.
- axe corre solo en la pantalla de inicio (`e2e/accessibility.spec.ts`), no en las demás ni en Noche.
