# Cambios

Formato de [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/). Antes de la 1.0, una versión menor puede cambiar lo que se ve, y cada entrada dice cómo volver a lo anterior.

## [0.7.2] - 2026-12-15

Versión de arreglos tras una revisión completa de la librería. Algunos son de seguridad y cambian un comportamiento por defecto: cada entrada dice cómo volver al anterior.

### Seguridad

- **Imágenes remotas en las respuestas de la IA:** `AIMarkdown` (y las respuestas de `AIMessage`) ya no carga solas las imágenes que escribe el modelo: muestra «Cargar imagen de ejemplo.com» y la pide al pulsar, sin `Referer`. Una respuesta manipulada podía filtrar datos de la conversación por la URL de una imagen. Las `data:`/`blob:` se siguen pintando. Para volver: `remoteImages="always"` (también en `messageProps` o `ComponentDefaults`).
- **Vista previa de artefactos HTML sin scripts por defecto:** un script podía filtrar lo que ve navegando su propio marco, y eso la CSP no lo impide. Un aviso ofrece «Ejecutar scripts» para ese artefacto; si el marco intenta salir de su documento, se restablece sin scripts. Para volver: `AIArtifactPanel htmlScripts="always"` o `ComponentDefaults value={{ AIArtifactPanel: { htmlScripts: 'always' } }}`.
- **Temas importados:** `validateTheme`, `themeFromJson` y `registerThemePreset` comprueban el tipo de cada campo y rechazan valores que podían salir del CSS o del `<style>` (`}`, `<`, `;`, `@import`…). `url()` solo se admite en `backdrop`/`vars` con `registerThemePreset(preset, { allowUrls: true })`; antes se aceptaba siempre. `themeToCssVars`/`themeToCssText` omiten los valores inseguros aunque el tema no se haya validado, y un tema guardado con `storageKey` admite `url()` (lo escribió la app) pero, si lleva algo peligroso, se ignora con un aviso. `themeToPresetSource` añade `allowUrls: true` cuando el tema lo necesita.
- **`react-router-dom` pasa a ser `peerDependency` (`^7.0.0`)** y deja de instalarse con la librería: la aplicación pone el suyo, que así es el mismo `Router` que usan `Breadcrumbs`, `List` y `NavItem`. La versión que se arrastraba (7.14) tenía vulnerabilidades altas; las herramientas de desarrollo quedan sin avisos de `npm audit`. Si tu app no lo tenía declarado: `npm install react-router-dom`.

### Cambiado

- **Tabla a ras dentro de una tarjeta:** dentro de una `Card noPadding` sin `bodyClassName` (o de cualquier contenedor con `data-k-flush`), `Table` deja su borde y su radio y usa el marco de la tarjeta, también si va envuelta en un `div` sin clases. Antes quedaban dos marcos, uno redondeado dentro del otro, con los bordes de los lados y de abajo dobles. Para conservar el marco propio, envuelve la tabla en un elemento con clase o relleno.
- **`FilterBar`:** el valor «todos» de un filtro `select` se ve atenuado, como el de la fecha o el buscador, y no como un filtro puesto.
- **`ThemeProvider` controlado:** `onThemeChange` solo se llama al pedir un cambio (`setTheme`, `setMode`, `toggleMode`, `applyPreset`) y recibe `(temaResuelto, entrada)`. El modo no controlado no cambia.
- **`DropdownMenu`:** las flechas mueven el foco real por las opciones (el lector de pantalla las anuncia), Tab lo cierra y al cerrar el foco vuelve al disparador.
- **Rayas de `Table` siempre visibles:** las de las filas y la de bajo la cabecera se pintan en las celdas y van más marcadas (`--border-default` en filas, `--border-strong` bajo la cabecera), así que las celdas fijas ya no las tapan. La tabla pasa a `border-collapse: separate`.
- **`Table`: fijar columnas desde la cabecera.** Clic derecho, mantener pulsado o Mayús+F10 sobre una cabecera abre un menú con «Fijar columna» / «Soltar columna» (y «Ocultar columna» con `showColumnToggle`). Las fijadas quedan al inicio al desplazarse en horizontal, en el orden en que se fijaron, con un icono de chincheta. Props nuevas: `pinnedColumns`, `defaultPinnedColumns`, `onPinnedColumnsChange` y `columnMenu` (también en `ComponentDefaults`). Para quitar el menú: `columnMenu={false}`. Las cabeceras pasan a ser una sola parada de Tab y se recorren con ←/→, Inicio y Fin (también los botones de ordenar, que antes eran una parada cada uno).
- **`Table`: la selección olvida las filas borradas** y la barra cuenta solo las que existen (con paginación o filtros en el servidor sigue contando las claves). En desarrollo avisa si las filas no tienen `id` ni `rowKey`.

### Corregido

- **`ThemeProvider` controlado** (`theme` + `onThemeChange={setT}`) ya no entra en un bucle infinito, y sus setters funcionan.
- **`ThemeProvider` vuelve a aplicar el tema cuando un plugin registra o quita tokens**, y `applyTheme` retira las variables que escribió antes y ya no tocan.
- **Un muelle con amortiguación 0 (o casi) ya no anima para siempre:** se sube al mínimo que lo deja quieto en 10 s (`validateTheme` avisa), y `useSpring`/`animate` se plantan en el destino a los 10 s de física, así que `finished` siempre se resuelve y `Presence` siempre desmonta. Nuevos en la entrada principal: `MAX_SETTLE`, `minDamping` y `settleableSpring`.
- **Traducciones mal formadas:** un texto con otra forma que el original (`null`, plural sin `other`, objeto donde había un texto, lista de otra longitud) se descarta con un aviso y sale el texto de respaldo, en vez de romper el componente. `formatMessage` ya no lanza con valores que no son texto. Un texto simple sigue valiendo donde el español tiene un plural (idiomas sin plurales).
- **Bajas de los registros:** la función que devuelven `registerThemePreset`, `registerTokens` y `registerMapStyle` quita solo su propio registro y, si tapaba a otro con el mismo id (incluido un estilo de mapa de serie), lo devuelve. Antes podía llevarse el de otro plugin.
- **`TileMap`:** ya no sigue deslizándose por inercia al volar a un punto (`flyTo`, «+»/«−», búsqueda, `fitBounds`), al usar la rueda o al tocar sus controles, deja de llamar a `onViewChange` tras desmontarse, y no confunde con un cambio de la app la vista que esta devuelve redondeada en `onViewChange`. Arrastrar con dos dedos desplaza el mapa, y al pellizcar el sitio ya no resbala bajo los dedos.
- **`BottomSheet`** (y `Modal`/`Drawer` en móvil) ya no desaparece al arrastrarla hacia abajo si `onClose` decide no cerrar (un «¿descartar cambios?» cancelado): vuelve a su anclaje.
- **`usePopup().closeAll()`** resuelve las promesas pendientes como descartadas (`confirm` → `false`), así que el `await` vuelve y los `finally` se ejecutan.
- **`Tooltip`** ya no se queda abierto tras pasar el ratón y el foco a la vez, y su disparador lo anuncia con `aria-describedby`.
- **`ContextMenu`** no se cierra al desplazar un submenú largo.
- **Seleccionar texto arrastrando desde un diálogo hasta fuera ya no lo cierra** (`Modal`, popups, superposiciones móviles y `CommandPalette`).
- **`CommandPalette`** retiene el foco mientras está abierta y lo devuelve a donde estaba al cerrarse.
- **`Modal` y `Drawer` abiertos ya no fallan al renderizarse en servidor.**
- **Escape cierra siempre la superposición abierta más reciente,** aunque padre e hijo se abran a la vez. Al cerrar un diálogo abierto desde otro que ya se fue, el foco vuelve a quien abrió el primero.
- **`Drawer` abierto desde un `Modal`** aparece encima de él y es quien tiene el foco; en la página mantiene su capa de siempre, así que los menús abiertos desde el panel siguen por encima.
- **Popovers en iPad:** se cierran también con un toque en zonas que no generan `mousedown`, pero no al empezar a desplazar con el dedo: entonces siguen a su disparador.
- **`EditableTable`:** abrir o cerrar un desplegable, un calendario o un buscador con Intro o Escape ya no guarda ni cancela la fila en edición. Con la tabla ordenada o paginada y filas sin `id`, `onSave` recibe la fila original correcta.
- **`SearchableSelect` con opciones agrupadas:** Intro elige la opción resaltada y no otra.
- **`TimePicker`:** Intro confirma la hora escrita aunque no esté en la lista, y al escribir se resalta la opción más cercana.
- **`VirtualList`:** las claves de texto que parecen números («42») recuperan su altura medida, «» ya no se confunde con 0, y las filas recién pintadas ya no se pisan ni dejan huecos un instante con alturas variables.
- **Fechas en `Gantt`, `Calendar` y `Kanban`:** `'2026-07-06'` se lee como ese día en el huso local; en husos con desfase negativo (América) caía el día anterior. En `Calendar`, arrastrar un evento a otro día a través de un cambio de hora ya no lo desplaza una hora.
- **`Table`:** la búsqueda y el filtro de texto encuentran las fechas por su día local, no por el de UTC.
- **`TreeView`:** un padre con una hoja desactivada sin marcar ya se puede desmarcar. Con filtro, ← cierra las ramas que abrió el filtro y luego sube al padre.
- **`DateRangePicker`:** siempre hay un día alcanzable con Tab, también con un `min` posterior a hoy o tras cambiar de mes con las flechas.
- **`DatePicker`:** RePág/AvPág desde el 29–31 ya no pierde el foco, y nunca queda un día desactivado como único alcanzable con Tab.
- **`Tabs`:** si `value` no coincide con ninguna pestaña, la primera activa sigue siendo alcanzable con Tab.
- **`Table`:** el botón ⋯ de la fila se sigue viendo mientras su menú está abierto.
- **`Kanban` en móvil con carriles:** «Subir» y «Bajar» mueven la tarjeta dentro de su carril.

### Interno

- La CI reparte las sondas de navegador en tres trabajos en paralelo (sondas, chat y accesibilidad): en serie pasaban de 45 minutos y se cancelaban. Acciones de GitHub actualizadas.

## [0.7.1] - 2026-11-08

### Añadido

- **Animar cualquier cosa en una línea:** `Motion.<etiqueta>` y `Motion.create` (`initial`, `animate`, `whileHover`, `whileTap`, `whileFocus`, `inView`, `variants`, `stagger`, `drag`, `layout`), `Presence` y `usePresence` para las salidas al desmontar, y `animate()` y `useAnimate` para elementos, variables CSS, colores y números. Usan el muelle del tema por defecto, no dan saltos al interrumpirse y respetan «sin movimiento». Sin dependencias.
- **Valores de movimiento:** `useMotionValue`, `useTransform`, `useSpringValue`, `useScroll`, `usePointerValue`, `motionTemplate` y `useReducedMotion`, enlazados con estilos sin rerenderizar.
- **Efectos con nombre:** `fade`, `fade-up`, `fade-down`, `fade-start`, `fade-end`, `scale`, `pop` y `blur`, en un registro abierto (`registerMotionPreset`, `unregisterMotionSource`, `useMotionPresets`).
- **Menús:** `DropdownMenu` acepta `menuTitle` (nombra la lista y titula la hoja en móvil) y cada opción, `selected` (lleva una marca y `aria-current`).

### Cambiado (lo notarás sin tocar nada)

- **`hover:` solo con puntero de verdad.** El preset de Tailwind activa `hoverOnlyWhenSupported`: en táctil, los estados ya no se quedan pegados tras el toque. Afecta también a las clases `hover:` de la aplicación que use el preset. Para volver: `future: { hoverOnlyWhenSupported: false }` en su `tailwind.config`.
- **Las etiquetas en versalita de 9 px pasan a 10 px** en tarjetas de tabla, `Timeline`, `CommandPalette`, `SearchableSelect` y `SearchInput`.
- **`Tabs` ya no se desliza en escritorio cuando no caben:** las que sobran van a un menú «Más» al final de la fila, y la activa siempre queda a la vista (la elegida en el menú, o con las flechas, entra en la fila con el foco). Pasa con `underline` y `pill`, con o sin `scrollable`, que ya no hace falta. En móvil sigue deslizándose con el dedo, ahora con un degradado en el lado que continúa. La raya inferior y `className` están ahora en un contenedor (`.k-tabs-bar`) que envuelve la lista. Para volver al deslizamiento: `overflow="scroll"`.
- **Temas de cristal: solo los paneles son de cristal.** Tarjetas, diálogos, hojas, cajones y avisos siguen translúcidos; menús y listas desplegables pasan a opacos, con su borde y su sombra, porque sobre un panel claro desaparecían. Dentro del cristal, los pies atenuados son un tinte y no una banda opaca. Para que un control propio conserve su fondo dentro del cristal: `data-k-solid`.
- **Los botones de ordenar, filtrar y seleccionar de la tabla siguen al tema:** radio, letra y densidad, en vez de una píldora fija. Lo mismo la barra de selección, los atajos de `DateRangePicker`, las etiquetas y vencimientos de `Kanban` y la medición de `TileMap`. Puntos, pistas y contadores siguen redondos.

### Corregido

- **`DatePicker` y `DateRangePicker` en móvil:** se desliza para cambiar de mes; el tamaño ya no cambia con las filas del mes (siempre seis semanas), y eso evita que la X de cerrar acabe bajo el dedo al pulsar «siguiente» varias veces, que cerraba la hoja. Deslizar sobre el calendario no arrastra la hoja. Las flechas son cuadradas.
- **Botones de solo icono cuadrados en móvil:** `[data-k-mobile] button` les daba 48 px de alto y dejaba su ancho (hoja inferior, `Carousel`, `Alert`, `ColorInput`, `ToggleGroup`, `Kanban`, `Gantt`).
- **Tabla en móvil:** toda la píldora «Seleccionar página» responde, no solo la casilla y el texto. La hoja de ordenar se titula «Ordenar» y marca el orden vigente. Con `responsive="scroll"`, la casilla y las cabeceras tienen zona de 44 px y la cabecera ordena se toque donde se toque (también con ratón). La tira de opciones ya no depende de un `aria-label` en español para su estilo, y su degradado se invierte en RTL.
- **Acciones que solo aparecían con el puntero:** las de fila de `Table`, `List` y `EditableTable` se ven siempre en pantalla táctil, y el lápiz de `InlineEdit` también.
- **Las X de limpiar de `DatePicker`, `SearchableSelect` y `SearchInput` son botones de verdad:** eran iconos con `role="button"`, sin teclado y de 10 a 14 px. Ahora Intro limpia sin abrir la lista ni el calendario.
- **Zonas de toque de 24 px o más** en móvil: filas de `Checkbox` con etiqueta, plegar de `Kanban` y `Gantt`, paleta de `ColorInput`, `Breadcrumbs`, velocidad de las notas de voz, «Ver más» de `Prose` y baliza de `Coachmark`.
- `AvatarGroup` anima el solape también en RTL.
- El subrayado de `Tabs` se veía a medias (1 de 2 px) cuando la fila se deslizaba.
- **Campos invisibles en los temas de cristal:** dentro de un diálogo o una tarjeta de cristal, `Input`, `Textarea`, `Select`, los selectores de fecha y hora, `TagInput`, `ColorInput`, `SegmentedControl`, `ToggleGroup` y los círculos de `Stepper` perdían su fondo y se confundían con el panel.
- **Anillo de foco recortado** (temas con foco propio): el separador del espacio de trabajo de IA, «Añadir línea» de `EditableTable`, desplegar una columna plegada de `Kanban` y los botones dentro de un campo compuesto (el ojo de `PasswordInput`, prefijos y sufijos de `Input`) lo llevan ahora por dentro. Vale para cualquier `role="separator"`.
- **Menús, selectores y calendarios en portal sin sombra, con cualquier tema:** al heredar el tema del disparador se copiaban también las variables de Tailwind (`--tw-shadow`, `--tw-ring-*`, `--tw-translate-*`…), que en línea anulaban `shadow-*`, `ring-*` y `translate-*` de la propia superficie. También en los paneles del chat.

## [0.7.0] - 2026-11-02

### Añadido

- **Gestos:** `useGestures` y `useSwipeAction`, sobre un reconocedor puro (`createGestureRecognizer`).
- **Personalización común:** `renderOption`, `renderItem`, sus clases y `selectedStyle` en selectores, menús, elecciones y etiquetas. `ComponentDefaults` fija las props de todos los de un tipo desde un solo sitio.
- **Texto y lectura:** `WaveText`, `TextRotate`, `TextMorph`, `ScrollText`, `TextLink`, `Prose`, `SectionIntro`, `ReadingProgress` y `ReadingTime`. `Paragraph` gana `reveal` y `firstLine`; `Quote`, `variant` y `align`.
- **Microinteracciones:** `BurstToggle`, `HoldToConfirm`, `IconSwap`, `CountBadge`, `Magnetic`, `Reveal`, `flyTo`, `pop`, `useFlip` y `useInView`.
- **Avatares:** `color`, `shape`, `fallback`, `decorative`, el tamaño `xl` y `AvatarGroup`.
- **Gantt:** `toolbar`, zoom, grupos plegables con resumen, avance arrastrable (`onProgressChange`) y teclado.
- **Kanban:** `onCardDone`, `highlight` y levantar con el dedo.
- **IA:** vistas por herramienta (`registerToolView`), `AIToolGroup`, preguntas guiadas (`AIQuestion`), mensajes a medida, citas en el texto, `AISelectionAction`, `AIVersionNav`, `allowAlways` y `askRejectReason`.
- **Chat:** bloques propios (`registerChatBlock`), stickers y GIF como bloques, cabecera y detalles por piezas, compositor en línea y gestos.
- **Calidad:** integración continua, comprobación de accesibilidad con axe y guarda de movimiento y escala de texto.

### Cambiado (lo notarás sin tocar nada)

- **Los avatares tienen un color por persona.** Antes eran círculos oscuros iguales. Para volver: `<ComponentDefaults value={{ Avatar: { color: 'ink' } }}>`.
- **`Button` se hunde un poco al pulsar.**
- **El icono de una opción sale también en el control y en los chips** de `Select` y `SearchableSelect`.
- **Dos o más llamadas seguidas a herramientas van juntas** («3 acciones»). Para volver: `groupTools={false}`.
- **El scroll del Gantt arranca en hoy.** Para volver: `initialScroll="start"`.
- **`BottomSheet`:** un lanzamiento normal avanza un solo anclaje. Solo uno muy fuerte (2,5 px/ms o más) va al extremo o cierra la hoja. Afecta a `Modal`, `Drawer` y a los menús y selectores en móvil.
- **Las versiones de una respuesta de IA** se cambian con flechas, no con un desplegable.

### Corregido
- Accesibilidad: nombre en la entrada de archivos, `Progress` y `SearchableSelect`; sin botones anidados en el historial de IA. `Gantt` pasa de `role="table"` a `role="group"`.

- Gantt: `meta` no se pintaba, el clic saltaba después de arrastrar, las barras no respondían al teclado y las cortas perdían el nombre.
- Kanban: `onCardMove` ya se llama al soltar; los títulos de comentarios y adjuntos salen del catálogo.
- Gestos: una opción sin valor pisaba su valor por defecto, y mantener pulsado no saltaba.
- `Avatar`: una imagen nueva se vuelve a intentar aunque la anterior fallara, y las iniciales no parten los emojis.
- Las notas de voz remotas dibujaban una raya plana.
- Mapa: el aviso de un navegador sin ubicación ya sale del catálogo.

## [0.6.1] - 2026-10-29

### Corregido

- Foco: sin rectángulo en los campos compuestos, y anillo por dentro donde se recorta.

## [0.6.0] - 2026-10-29

### Añadido

- API de traducciones y catálogo de todos los textos.
- Calendario, Kanban, tablas e IA renovados; `SelectionBar` y ajustes móviles.
- Movimiento físico, mapa, controles, galería, guías y QR.

## [0.5.1] - 2026-10-29

### Añadido

- Rediseño móvil, chat y ajustes de IA y temas.

## [0.5.0] - 2026-10-27

### Añadido

- Chat: mensajería con temas, reacciones, adjuntos y voz.

[0.7.1]: https://github.com/OpenFactu/ui/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/OpenFactu/ui/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/OpenFactu/ui/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/OpenFactu/ui/compare/v0.5.1...v0.6.0
[0.5.1]: https://github.com/OpenFactu/ui/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/OpenFactu/ui/releases/tag/v0.5.0
