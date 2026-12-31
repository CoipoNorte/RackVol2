# Arquitectura de RackVol

## 1. Mapa de archivos (`src/`)

| Ruta | Líneas aprox. | Responsabilidad |
| --- | ---: | --- |
| `src/main.tsx` | 10 | Punto de entrada React (`StrictMode`, monta `App`). |
| `src/utils/bootSplash.ts` | ~35 | Retira con fundido la pantalla de carga de `index.html` cuando el proyecto guardado ya está aplicado (`hydrated`). `vite.config.ts` mueve JS/CSS al final de `<body>` para que se pinte primero. |
| `src/index.css` | 372 | Tailwind v4, `@custom-variant dark`, fuentes (`Inter`, `Space Grotesk`, `JetBrains Mono`), sliders `.rv-range`, scrollbars `.rv-scroll`, utilidades `.rv-no-scrollbar`, estilos CSS2D (`.rv-dim-*`, `.rv-axis-*`, `.rv-door-tag`) y animaciones de modales/toasts. |
| `src/App.tsx` | ~1150 | Orquestador central de estado (`useWorkspaceHistory` con deshacer/rehacer global), multi-proyecto (`projects`, `currentProjectId`), carga/guardado debounced en `IndexedDB`, coordinación de modales (`ActiveModal`), simulación activa (`airflowMode`, `gasStatus`), `toasts` y manejo de escenarios/JSON. |
| `src/types/rackvol.ts` | ~780 | Todos los tipos del dominio (`RoomObject`, `WorkspaceState` v4), límites (`ROOM_LIMITS`, `RACK_LIMITS`, `ROOM_OBJECT_LIMITS`), presets de racks, catálogo `GAS_AGENTS` (10 agentes), `LEAK_PROFILES`, `CYLINDER_SPECS`, `INTEGRITY_STANDARD_META`, `createDefault*()`. |
| `src/data/objectCatalog.ts` | 749 | Catálogo puro de 50+ presets de mobiliario/equipos (`OBJECT_PRESETS`, categorías, dimensiones, volumen realista, huella y color), `OBJECT_CATEGORY_META`, `getObjectPreset()` y `getObjectPresetsByCategory()`. |
| `src/utils/objectGeometry.ts` | ~560 | Geometría/volumen y edición de objetos: `computeObjectDisplacedVolume`, `objectVolumeWithinHeight`, `getObjectFootprintRects`, `getObjectWorldFootprint` (box/L/círculo), colisión SAT y franja vertical (`doFootprintShapesCollide`, `objectCollidesWithObjects`/`Racks`, `isObjectPlacementValid`), `findFreeObjectSpot` con huellas exactas, `findNearestValidObjectPlacement`, `resolveObjectDragPosition` y `computeObjectPlacementGuides`. |
| `src/db/rackvolDb.ts` | ~860 | Persistencia `IndexedDB` (`rackvol_db`) multi-proyecto (`projects_index`, `project:<id>`), respaldo `localStorage`, respaldo en memoria y `sanitizeWorkspace()` (incluye `sanitizeRoomObjects`). |
| `src/hooks/useMediaQuery.ts` | 23 | Hook reactivo sobre `window.matchMedia`. |
| `src/hooks/useWorkspaceHistory.ts` | ~115 | Historial global de hasta 50 instantáneas para deshacer/rehacer (incluye racks, objetos y features; excluye cambios solo de preferencias). |
| `src/hooks/useGlobalShortcuts.ts` | ~260 | Gestor central de atajos para rack u objeto seleccionado: resuelve eventos contra `SHORTCUTS` + `bindings` del usuario, respeta `disabledGroups` y soporta `Ctrl/Cmd+Z`/`Ctrl/Cmd+Shift+Z`/`Ctrl+Y`. |
| `src/utils/shortcuts.ts` | ~430 | Catálogo `SHORTCUTS` (6 grupos), `normalizeShortcutCombo`, `comboFromKeyboardEvent`, `getShortcutKeys`, `findShortcutConflict`, `setShortcutBinding` y `resolveShortcutIdFromCombo`. |
| `src/utils/projects.ts` | ~85 | Helpers puros de multi-proyecto: `ProjectSummary`, `createProjectWorkspace()`, `duplicateProjectWorkspace()`, `sanitizeProjectName()`, `summarizeProject()`. |
| `src/utils/technicalReport.ts` | ~480 | Generador de informe técnico HTML autocontenido e imprimible con aviso de screening, tablas de recinto/estructura/racks/mobiliario/lecturas, resumen de objetos por categoría, sección de pre-ensayo (escenarios A/B/C, checklist y plan de medición) y anexo textual. |
| `src/data/trainingData.ts` | 531 | 8 casos prácticos (`TRAINING_SCENARIOS`), 15 preguntas (`QUIZ_QUESTIONS`) y 19 términos (`GLOSSARY_ITEMS`). |
| `src/utils/cn.ts` | 6 | Helper `clsx` + `tailwind-merge`. |
| `src/utils/clipboard.ts` | 32 | Copia segura con `navigator.clipboard` y respaldo `textarea` + `execCommand('copy')`. |
| `src/utils/calculations.ts` | ~460 | Volúmenes/áreas (`computeRoomMetrics` con features, HVAC, objetos y área PRV), redondeo/formato y generadores de reporte texto/TSV con detalle de ventanas, fugas, HVAC, PRV y mobiliario/equipos. |
| `src/utils/roomFeatures.ts` | ~290 | Agregados, validaciones y geometría de cielo/piso falso, ventanas, fugas, HVAC y PRV (`computeRoomFeatureSummary`, `clampHvacUnitToRoom`, `adjustOpeningsToDoor`). |
| `src/utils/fantestic.ts` | ~660 | Traspaso a FanTestic Integrity: guía de campos, JSON `rackvol-fantestic-handoff/3` (metadatos `project` + resumen `preTest`), filas de pre-ensayo y CSV de lecturas manuales con signo. |
| `src/utils/preTest.ts` | ~540 | Pre-ensayo puro: escenarios comparables A/B/C, banda de incertidumbre por origen de curva, curva Q–ΔP, checklist de preparación/riesgos, viabilidad de screening y plan de medición exportable. |
| `src/utils/fanTestAnalysis.ts` | 494 | Regresión log-log por polaridad, `EqLA₁₀`, `EqLA₁₂₅`, `EfLA₄`, matriz QA, generador de curvas sintéticas y parser CSV/TSV. |
| `src/utils/holdTimeModel.ts` | 198 | Estimación educativa de *Hold Time* (`sharp`, `wide`, `continuous`). |
| `src/utils/ventingModel.ts` | 366 | Plano neutro (`H_np`), solver por bisección de `EqLA₁₀` máxima admisible, comparativa de 3 modelos, series de decaimiento y screening de sobrepresión/PRV. |
| `src/utils/physics.ts` | 275 | Propiedades de aire húmedo ISA, fachada `computeFanTestResults()` y dimensionamiento `computeGasSizing()`. |
| `src/utils/rackLayout.ts` | ~1 360 | Motor geométrico 2D con SAT exacto, despeje de puerta, guías geométricas reutilizables (`computeRectPlacementGuides`), arrastre deslizante y 10 algoritmos de ordenamiento sin colisiones. |
| `src/scene/textures.ts` | 561 | Texturas procedurales `CanvasTexture` (piso técnico, racks, placas de techo, tela alumínica roja, niebla, sombra suave). |
| `src/scene/RackVolScene.ts` | ~1 750 | Escena Three.js principal, `OrbitControls`, `RoomEnvironment`, `CSS2DRenderer`, iluminación adaptativa claro/oscuro, raycasting, arrastre con snap/guías de racks y objetos (`ObjectDragInfo`, doble clic para editar) y ciclo `requestAnimationFrame`. |
| `src/scene/builders/rackMesh.ts` | 337 | Pool compartido de materiales y construcción por rack (cuerpo, patas, placa, flecha frontal, corona más alto, halo). |
| `src/scene/builders/blowerDoor.ts` | 400 | Puerta *Fan Test* (marco, bastidor de aluminio, tela roja con orificio circular real, ventilador amarillo giratorio, mangueras, manómetro y zona de despeje). |
| `src/scene/builders/annotations.ts` | 443 | Ejes `X/Y/Z`, cotas 3D/CSS2D de recinto (desde piso terminado) y rack más alto, etiqueta `Fan Test`, anillo exterior y medallones cardinales (`Sprite` con `depthTest`). |
| `src/data/roomTemplates.ts` | ~300 | Plantillas puras de recinto (6 generales + 8 de minería, agrupadas por `group`) y `createWorkspaceFromTemplate` / `getRoomTemplate`; no generan lecturas de ensayo. |
| `src/data/miningTemplates.ts` | ~440 | Ocho salas ficticias de práctica de minería chilena: `environment`, `features` (fugas rotuladas «Supuesto de práctica:»), `leakProfile` y `practice` (reto, dificultad y tareas). |
| `src/utils/pressureLab.ts` | ~310 | Laboratorio de presiones (puro): reparte `Q = k·ΔPⁿ` entre fugas inventariadas y difusa, sellado, retención, magnitudes cotidianas y predicciones. |
| `src/components/simulator/PressureLabTab.tsx` | ~560 | Pestaña **Presiones**: control de ΔP, sellado por fuga, planta con flechas, curva Q–ΔP y preguntas de predicción. |
| `src/utils/miningChallenges.ts` | ~600 | Retos mineros (puro): 24 ejercicios calculados desde las plantillas, corrección con pistas y avance. |
| `src/components/simulator/ChallengesTab.tsx` | ~320 | **Aprender → Retos mineros**: lista de salas, ejercicios y avance. |
| `src/utils/guidedTest.ts` | ~330 | Ensayo guiado (puro): sesión por semilla, siete situaciones, lecturas simuladas, revisiones y avance. |
| `src/components/simulator/GuidedTestTab.tsx` | ~400 | **Aprender → Ensayo guiado**: línea base, lecturas, revisión, diagnóstico y comparación al corregir. La sesión vive en `SimulatorModal`. |
| `src/utils/dischargeSim.ts` | ~390 | «Después de la descarga» (puro): equilibrio gas/aire fuga por fuga según altura, modos por capas y mezcla, línea de tiempo y predicciones. |
| `src/components/simulator/DischargeTab.tsx` | ~560 | Pestaña **Descarga**: corte de la sala, perfil Δp(z), reproducción, altura/sellado de prueba y evolución. |
| `src/components/simulator/PredictionCard.tsx` | ~80 | Tarjeta de predicción compartida por **Presiones** y **Descarga**. |
| `src/components/TemplateGallery.tsx` | ~115 | Tarjetas de plantillas reutilizadas en **Proyectos** y en la bienvenida. |
| `src/scene/builders/roomObjects.ts` | ~410 | Render procedural de `RoomObject` (caja, L, cilindro y detalles por preset), huella en piso, marco de selección/colisión (`setHighlight`), etiqueta CSS2D, firma visual y `dispose()`. |
| `src/scene/builders/roomStructure.ts` | ~760 | Estructura del recinto: piso/cielo falso, ventanas, fugas, equipos HVAC, rejillas PRV, etiquetas CSS2D, marcadores de cota y `updateRoomStructureVisibility` (grupos `windowsGroup`, `leaksGroup`, `hvacGroup`, `prvGroup`). |
| `src/scene/builders/inertGasSim.ts` | 667 | Simulación volumétrica en 3 fases (boquillas, envolvente GLSL con FBM, interfase, estratos y partículas). |
| `src/scene/builders/airflowSim.ts` | 467 | Simulación de presurización (`+Pa`) y despresurización (`-Pa`) con pluma GLSL, curvas, flechas, partículas y anillos de fuga escalados por `F`. |
| `src/components/TopBar.tsx` | 766 | Carrusel superior de una sola fila (sin título), táctil y arrastrable con ratón + inercia + rueda horizontal inmediata. |
| `src/components/Viewport3D.tsx` | ~620 | Wrapper React de `RackVolScene` (`forwardRef`), botones `3D/Planta/Cotas`, leyenda, HUDs flotantes de presión/gas, coordenadas de arrastre y barras rápidas de rack u objeto seleccionado. |
| `src/components/TelemetryDock.tsx` | 699 | Panel inferior arrastrable/ocultable con 12 métricas y chips `X/Z/Y` con copiado rápido; cambia a chips en 1 fila cuando `height < 480px`. |
| `src/components/Modal.tsx` | 101 | Contenedor modal accesible (`role="dialog"`, cierra con `Esc` y clic en backdrop, estilo *bottom sheet* en móvil). |
| `src/components/CopyButton.tsx` | 60 | Botón reutilizable con feedback de check verde por 1.4 s. |
| `src/components/modals/RoomModal.tsx` | ~1020 | Edición del recinto (dimensiones, altura protegida), estructura, ventanas/fugas, clima y PRV, parámetros ambientales y selector de agente; pestañas móviles. |
| `src/components/modals/RoomOpeningsPanel.tsx` | ~600 | CRUD de ventanas y fugas, totales inferior/superior, `F` propuesto y comparativa con `EqLA₁₀`. |
| `src/components/modals/RoomClimatePanel.tsx` | ~500 | CRUD de climatización (HVAC) y PRV con validación en sala y comparativa educativa de área PRV instalada vs. requerida. |
| `src/components/modals/DoorModal.tsx` | 286 | Mini-plano para ubicar puerta en 4 paredes, desplazamiento, tamaño y giro del ventilador (cambios en vivo). |
| `src/components/modals/RackEditModal.tsx` | 409 | Edición individual de rack (id, medidas, presets, rotación, X/Z, duplicar, eliminar). |
| `src/components/modals/InventoryModal.tsx` | ~560 | Modal **Inventario** con pestañas Racks y Mobiliario y equipos: alta de racks heredando el último creado, catálogo de objetos con búsqueda/filtro por categoría, totales de volumen desplazado/protegido, acciones y vaciado. Sustituye a `RackListModal`. |
| `src/components/modals/ObjectEditModal.tsx` | ~430 | Edición numérica de un `RoomObject`: etiqueta, dimensiones, X/Z, base Y, rotación, modo/volumen, notas, duplicar/eliminar y aviso de altura protegida. |
| `src/components/modals/LayoutModal.tsx` | 547 | 11 modalidades de ordenamiento (4 clásicas + 7 avanzadas) con mini-planos SVG, controles y botón **Deshacer**. |
| `src/components/modals/SummaryModal.tsx` | ~460 | Ficha Fan Test completa con métricas de plenums/HVAC/PRV/advertencias, traspaso FanTestic (guía/JSON/CSV) y exportación masiva (Texto, TSV Excel, JSON, Informe técnico HTML). |
| `src/components/modals/ProjectsModal.tsx` | ~330 | Gestión de proyectos guardados: crear, abrir, renombrar, duplicar y eliminar (con confirmación). |
| `src/components/modals/SettingsModal.tsx` | ~1000 | Secciones de Configuración: Apariencia (tema, 10 capas, opacidad), Panel inferior, Posicionamiento, Ayuda (tooltips, pistas, bienvenida), Teclado (grupos activables, captura de teclas con detección de conflictos, restaurar) y Datos (respaldo/importación `.json`). |
| `src/components/modals/KeyboardHelpModal.tsx` | ~135 | Ayuda rápida de atajos con bindings efectivos y marca de grupos desactivados. |
| `src/components/modals/WelcomeHelpModal.tsx` | ~115 | Tarjeta de bienvenida con atajos seleccionados; se descarta al pulsar "Empezar" (actualiza `help.showWelcomeHelp`). |
| `src/components/Modal.tsx` | ~125 | Contenedor modal accesible: foco inicial en el diálogo, trampa de `Tab`, cierre con `Esc`/fondo y restauración del foco previo. |
| `src/components/modals/SimulatorModal.tsx` | 230 | Contenedor modal con 7 pestañas (`Presiones`, `Descarga`, `Aire y PRV`, `Ensayo Q-P`, `Pre-ensayo`, `Agentes`, `Aprender`). |
| `src/components/simulator/PreTestTab.tsx` | ~410 | Pestaña **Pre-ensayo**: viabilidad base, tarjetas A/B/C, curva con banda, checklist, riesgos y plan de medición (copiar / `.txt`). |
| `src/components/simulator/FlowAndHoldTab.tsx` | 534 | Controles `+Pa/-Pa/gas`, perfiles `EqLA₁₀`, sliders, comparativa de 3 modelos, gráficos y screening `PRV`. |
| `src/components/simulator/ReadingsTab.tsx` | 652 | Protocolo `NFPA 2001`/`ISO 14520`, baseline, matriz QA, checklist, importador CSV/TSV, gráfico log-log, asistente `BCLA → F` y predictor `Q = k₁·ΔPⁿ`. |
| `src/components/simulator/AgentsTab.tsx` | 488 | Filtro de familia, tarjetas o tabla comparativa de los 10 agentes, concentración `Clase A/B/C`, `S(T)`, cilindros y alertas `NOAEL/LOAEL`. |
| `src/components/simulator/LearnTab.tsx` | 351 | 8 casos prácticos cargables en 1 clic, quiz diagnóstico de 15 preguntas y glosario buscable (19 términos). |
| `src/components/simulator/Charts.tsx` | ~740 | SVGs sin librerías externas: `LeakCurveChart`, `HoldTimeComparisonChart`, `RoomProfileDiagram` y `PreTestCurveChart` (curva Q–ΔP con banda y escenarios A/B/C). |

---

## 2. Flujo de estado y ciclo de vida

1. **Fuente única de verdad:** `App.tsx` mantiene `workspace: WorkspaceState` (incluye `features` para cielo/piso falso).
2. **Referencia fresca:** `latestWorkspaceRef` permite que callbacks memorizados (`useCallback`) lean el estado más reciente sin reconstruir handlers ni desincronizar eventos del visor 3D.
3. **Hidratación y guardado automático:**
   - Al montar, `loadWorkspace()` lee de `IndexedDB` (o `localStorage` / defaults).
   - Cada cambio en `workspace` (si `hydrated === true`) dispara un guardado debounced de **180 ms**.
   - Un listener `beforeunload` ejecuta un guardado inmediato del último estado.
4. **Derivaciones memoizadas (`useMemo`):**
   - `metrics` ← `computeRoomMetrics(workspace.room, workspace.racks, workspace.features)`
   - `fanTestResults` ← `computeFanTestResults(...)`
   - `selectedRack`, `editingRack`, `effectiveNextTemplate` (si no hay racks usa `DEFAULT_RACK_TEMPLATE`; si hay racks usa `workspace.lastRackTemplate`).
5. **Puente React ↔ Three.js (`Viewport3D.tsx`):**
   - `RackVolScene` se instancia una sola vez al montar `Viewport3D`.
   - Los callbacks se guardan en `cbRef.current` para evitar recrear el contexto WebGL.
   - Cambios de `room`, `door`, `racks`, `objects`, `selectedRackId`, `tallestRack`, `preferences`, `airflowMode` y escenario de gas se sincronizan por `useEffect` dedicados. El clic en un objeto del visor abre `ObjectEditModal` (`onObjectClick`).
   - Métodos imperativos expuestos vía `forwardRef` (`Viewport3DHandle`): `startGas()`, `stopGas()`, `setCamera(preset)`.
6. **Exclusividad entre simulaciones:** iniciar **Simular gas** desactiva `airflowMode` y viceversa (gestionado tanto en `App.tsx` como en `RackVolScene.ts`).

---

## 3. Sistema de modales y UX

- `ActiveModal` es una unión discriminada:
  `null | { type: 'room'; tab: 'room' | 'env' | 'features' | 'structure' | 'climate' } | { type: 'door' } | { type: 'racks' } | { type: 'layout' } | { type: 'simulator'; tab: SimulatorTab } | { type: 'summary' } | { type: 'settings' } | { type: 'projects' } | { type: 'help' } | { type: 'editRack'; rackId: string }` (con `SimulatorTab = 'fantest' | 'readings' | 'pretest' | 'agents' | 'learn'`).
- `TopBar` incluye los botones **Proyectos**, **Deshacer/Rehacer** (habilitados según el historial) además de las herramientas existentes; no muestra el título "RackVol" ni menú hamburguesa.
- Todas las ventanas de configuración y edición usan `Modal.tsx` (cierre con `Esc`, clic en el fondo, *bottom sheet* en `< 640px` y tarjeta centrada en escritorio).
- `SimulatorModal.tsx` sincroniza `tab` con `initialTab` durante el render (`if (open !== prevOpen)`) para evitar parpadeos de título al cambiar entre `Ensayo`, `Agentes` y `Aprender`.

---

## 4. Tema oscuro y sistema responsive

- **Modo oscuro:** `App.tsx` alterna la clase `.dark` en `<html>` y actualiza `<meta name="theme-color">` (`#0f172a` oscuro / `#f1f5f9` claro). En `src/index.css` se define `@custom-variant dark (&:where(.dark, .dark *));`.
- **Sincronización 3D:** `RackVolScene.setAppearance()` ajusta fondo (`#0b1220` / `#e4ebf2`), niebla, piso de estudio, grilla, exposición (`1.18` / `1.04`), intensidad de entorno e iluminación, tinte de vidrio y recrea las anotaciones cardinales.
- **Breakpoints y estrategias responsive:**
  - `h-dvh` + `overflow: hidden` + `touch-action: manipulation` + `overscroll-behavior: none` en `html, body, #root`.
  - `safe-area-inset-*` en `TopBar` y `TelemetryDock`.
  - **`isShort` (`max-height: 479.5px`):** `TelemetryDock` sustituye las cuadrículas por un carrusel horizontal de chips (`MetricChip`) de una sola fila; el visor usa `min-h-[140px]`.
  - **`md` (`768px`):** `TelemetryDock` pasa de cuadrícula 3×4 (móvil) a 2 paneles lado a lado (`Volumen y Terrario` | `Ambiente · Fan Test Integrity`).
  - **`2xl` (`1536px`):** cada panel de `TelemetryDock` pasa de 3×2 a 6×1.
  - **Ultra-estrecho (`< 355px` / `< 340px`):** `TelemetryDock` pasa a 2 columnas, reduce fuentes/padding y vuelve desplazable la fila de chips `X/Z/Y`.
  - **Cámara adaptativa (`setCameraPreset`):** en retrato (`aspect < 0.95`) incrementa radio y factor horizontal (`1.28` si `aspect < 0.72`) para encuadrar todo el recinto.
