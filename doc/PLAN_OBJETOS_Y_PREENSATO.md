# Plan de objetos del recinto y pre-ensayo Fan Test

**Objetivo:** evolucionar RackVol2 hacia un laboratorio virtual de pre-ensayo para FanTestic Integrity: recrear recintos reales (oficinas, laboratorios, bibliotecas, bodegas de evidencia, además de salas de servidores) con mobiliario y equipos modelados, y estimar su desempeño antes de la prueba en sitio.

> **Honestidad técnica:** todo sigue siendo apoyo educativo/de screening. Nunca se etiqueta como `PASS/FAIL` certificado ni sustituye FanTestic Integrity, listados UL/FM o la aprobación del AHJ. Las lecturas DEMO y MANUAL permanecen separadas.

---

## Entregas

### Entrega 1 — Base de objetos (completada)
- [x] `RoomObject` (`src/types/rackvol.ts`): id, presetId, etiqueta, categoría, dimensiones, x/z/rotación, elevación, huella (`box` / `l-shape` / `cylinder`), modo de volumen (`preset` / `solid` / `none` / `custom`), `volumeM3` y notas.
- [x] `WorkspaceState` v4 con `objects: RoomObject[]`; `WORKSPACE_VERSION = 4`; `ROOM_OBJECT_LIMITS`.
- [x] Catálogo puro `src/data/objectCatalog.ts` con presets de oficina, cómputo, electrodomésticos, laboratorio, biblioteca y bodega de evidencia (`OBJECT_PRESETS`, `OBJECT_CATEGORY_META`, `getObjectPreset`, `getObjectPresetsByCategory`).
- [x] `src/utils/objectGeometry.ts`: volumen desplazado (`computeObjectDisplacedVolume`), volumen dentro de la altura protegida respetando elevación (`objectVolumeWithinHeight`) y huellas (`getObjectFootprintRects`).
- [x] `computeRoomMetrics(room, racks, features, objects)` expone `objectsVolume` y `protectedObjectsVolume`; ambos se restan del volumen neto/protegido y la ocupación incluye racks + HVAC + objetos.
- [x] Persistencia y saneamiento v4 en `src/db/rackvolDb.ts` (`sanitizeRoomObjects`): defaults de preset, límites, recálculo de `solid`/`none`, `custom` hasta `1000 m³`, deduplicación de ids y migración de estados anteriores sin `objects`.
- [x] Reportes texto/TSV e informe técnico HTML con volumen de mobiliario/equipos, inventario detallado y resumen por categoría.
- [x] Pruebas puras en `tests/logic.test.ts` (catálogo, huellas, volumen, elevación, migración, saneamiento y reportes).
- [x] Documentación actualizada (`README.md`, `AGENTS.md`, `doc/INDEX.md`, `doc/DATOS_Y_PERSISTENCIA.md`, `doc/MODELOS_Y_FORMULAS.md`, `doc/ARQUITECTURA.md`).

### Entrega 2 — Inventario + render 3D (completada)
- [x] Modal **Inventario** (`InventoryModal.tsx`) con pestañas **Racks** y **Mobiliario y equipos**: alta desde catálogo con búsqueda/filtro por categoría, edición numérica (`ObjectEditModal.tsx`), duplicar, eliminar, rotación, volumen desplazado, volumen dentro de la altura protegida y vaciado.
- [x] `src/scene/builders/roomObjects.ts` con render procedural por categoría/huella (caja, L, cilindro y detalles por preset), sin assets externos, etiquetas CSS2D y liberación en `dispose()`.
- [x] Capa `showObjects` en Apariencia y preferencias (`AppPreferences`, defaults, saneamiento, `RackVolScene.setAppearance`, `Viewport3D`).
- [x] Integración en `Viewport3D`/`RackVolScene`: grupo `objectsGroup`, firma por objeto, clic en 3D para editar, selección de posición libre (`findFreeObjectSpot`) al crear/duplicar.
- [x] Ajuste de objetos al cambiar el tamaño del recinto (`fitObjectToRoom`/`fitObjectsToRoom` en alta, edición, cambio de sala, escenarios e importación) y filas de volumen de mobiliario en la ficha (`SummaryModal`).
- [x] Pruebas puras de ajuste, hueco libre y `showObjects` en `tests/logic.test.ts`; documentación actualizada.

### Entrega 3 — Edición 3D avanzada (completada)
- [x] Selección en 3D (clic selecciona, doble clic/`Enter` edita), arrastre con snap, guías de alineación (`computeObjectPlacementGuides`) y HUD de coordenadas/rotación; barra flotante del objeto (rotar ±90°, editar, duplicar, deseleccionar).
- [x] Colisión exacta en `objectGeometry.ts`: huellas mundiales `box`/`l-shape`/`cylinder` (`getObjectWorldFootprint`), SAT rect-rect, rect-círculo y círculo-círculo con margen (`doFootprintShapesCollide`) y franja vertical `elevation`/`height` para permitir equipos apoyados sobre escritorios.
- [x] `isObjectPlacementValid`, `findNearestValidObjectPlacement` (reubica al rotar/editar si hay colisión), `resolveObjectDragPosition` (snap, límites, deslizamiento por eje libre y acercamiento binario sin penetrar) y `findFreeObjectSpot` con huellas exactas.
- [x] Nudge con flechas/`Shift`, rotación `R`/`Shift+R`, duplicar `D`, `Tab`/`Shift+Tab` sobre objetos seleccionados; `objects` incluido en `contentChanged()` del historial global para deshacer/rehacer.
- [x] Resaltado de selección/hover/colisión en `roomObjects.ts` (`setHighlight` y marco de aristas), callbacks `onObjectSelect`/`onObjectMoveEnd`/`onObjectOpen`/`onObjectDrag` en `RackVolScene`/`Viewport3D`.
- [x] Pruebas puras de Entrega 3 en `tests/logic.test.ts` (SAT con rotación, L, círculo, solapamiento vertical, arrastre con snap/bloqueo, giro con reubicación y guías) y documentación actualizada.

### Entrega 4 — Terrarios listos (completada)
- [x] `src/data/roomTemplates.ts` con las 6 plantillas: **Sala de servidores** (6 racks), **Oficina administrativa**, **Laboratorio de análisis**, **Biblioteca y archivo**, **Bodega de evidencia** y **Sala vacía**.
- [x] `createWorkspaceFromTemplate(templateId, { name, preferences })` construye un `WorkspaceState` completo usando dimensiones/volumen de `OBJECT_PRESETS`, respeta las preferencias del usuario y deja el ensayo siempre limpio (`fanTest.readings = []`, metadatos vacíos; sin fabricar lecturas manuales ni datos de campo).
- [x] Tarjetas reutilizables (`src/components/TemplateGallery.tsx`) en **Proyectos** (crea un proyecto nuevo desde la plantilla) y en la **bienvenida** (aplica la plantilla, descarta la bienvenida y abre el proyecto).
- [x] Pruebas en `tests/logic.test.ts`: recinto dentro de límites, racks sin colisiones y con despeje de puerta, objetos válidos con saturación SAT/huella/altura, saneamiento que conserva elementos, ausencia de lecturas y coherencia de volúmenes (incluida sala vacía con neto = bruto).

### Entrega 5 — Pre-ensayo (completada)
- [x] Módulo puro `src/utils/preTest.ts`: escenarios comparables **A · Base actual** (×1,0), **B · Fuga +50 %** (×1,5) y **C · Sellado −35 %** (×0,65) sobre `EqLA₁₀` y `k₁`; hold estimado, `EqLA₁₀` máxima admisible, pico/PRV y viabilidad con etiquetas de screening (`holgura`, `atencion`, `revisar`, `datos-insuficientes`).
- [x] Curva Q–ΔP esperada en log-log (~4–100 Pa) con banda de incertidumbre según el origen de la curva: manual ±12 %, mixta ±20 %, DEMO ±25 % y perfil supuesto ±35 % (referencia educativa, no intervalo estadístico).
- [x] Checklist de preparación, medición y riesgos con estados `ok | warn | fail | pending` y resumen de riesgos; plan de medición exportable (copiar / `.txt`).
- [x] Pestaña **Pre-ensayo** (`src/components/simulator/PreTestTab.tsx`) como 5.ª pestaña de `SimulatorModal` y gráfico SVG `PreTestCurveChart` en `Charts.tsx`.
- [x] Integración en informe HTML (`technicalReport.ts`, sección 6) y en handoff FanTestic `rackvol-fantestic-handoff/3` (`preTest` en JSON, filas «Pre-ensayo (screening)» y plan de medición en la guía), sin fabricar `.fxml`.
- [x] Pruebas puras de Entrega 5 en `tests/logic.test.ts` (escenarios, banda, checklist, plan, informe y handoff) y documentación actualizada.

### Entrega 6 — Pulido final (completada)
- [x] Pestañas del simulador (`SimulatorModal.tsx`) accesibles: `role="tablist"/"tab"/"tabpanel"`, `aria-selected`, `aria-controls`, navegación con flechas/`Inicio`/`Fin` y etiquetas apiladas en móvil para las 5 pestañas.
- [x] Pestaña **Pre-ensayo** pulida: regiones etiquetadas, viabilidad y checklist con iconos decorativos ocultos, tabla numérica accesible de la curva Q–ΔP (`<details>`) y plan en texto desplazable por teclado; tarjetas y textos largos con `break-words`.
- [x] Plantillas (`TemplateGallery.tsx`): indicador «Usar» visible en táctil y con foco de teclado, icono decorativo oculto a lectores de pantalla.
- [x] Prueba pura de cierre en `tests/logic.test.ts`: determinismo/pureza del pre-ensayo, vocabulario de screening sin `PASS/FAIL`, checklist sin duplicados, plan completo y saneado, handoff JSON serializable, informe HTML autocontenido/imprimible y plantillas sin lecturas.

---

## Archivos clave

- `src/types/rackvol.ts`, `src/db/rackvolDb.ts`, `src/utils/objectGeometry.ts`, `src/utils/calculations.ts`, `src/utils/technicalReport.ts`.
- `src/data/objectCatalog.ts` (nuevo en Entrega 1); `src/data/roomTemplates.ts` (Entrega 4); `src/utils/preTest.ts` y `src/components/simulator/PreTestTab.tsx` (Entrega 5).
- `src/scene/builders/roomObjects.ts`, `src/components/modals/*`, `src/components/simulator/*` (Entregas 2–5).
- `tests/logic.test.ts` (pruebas puras acumulativas).
