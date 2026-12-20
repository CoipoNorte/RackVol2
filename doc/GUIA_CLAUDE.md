# Guía para Continuar el Desarrollo con Claude

Checklist operativo para que futuras sesiones mantengan consistencia, velocidad y calidad técnica.

---

## 1. Decisiones de producto que deben respetarse

- **Barra superior (`TopBar.tsx`):** **UNA sola fila simple** en formato **carrusel táctil y arrastrable**, **sin nombre del proyecto (`RackVol`)**, sin segunda fila de pestañas, sin flechas laterales y sin botón de `Menú` que duplique opciones. (El usuario rechazó explícitamente complicar la cabecera.)
- **Panel inferior (`TelemetryDock.tsx`):** siempre arrastrable/ocultable y **flotante sobre el visor** (`absolute bottom-0`), para que desplegarlo/ocultarlo no redimensione el canvas WebGL ni parpadee la pantalla. Publica su altura visible en `--rv-dock-h` (contenedor `[data-rv-viewport]`) para que las barras flotantes del visor queden por encima. En estado oculto conserva `Neto`, `Hp` y `HT~` + botón copiar. En pantallas bajas (`< 480px`) se renderiza como carrusel de chips de una sola fila.
- **Idioma:** toda la interfaz, etiquetas, errores, documentación y comentarios técnicos en **español**.
- **Rigor de dominio:** mantener siempre visibles las advertencias de que *Hold Time*, plano neutro, sobrepresión pico y `PRV` son estimaciones educativas/screening (no sustituyen **FanTestic Integrity**, listados UL/FM ni al **AHJ**), y distinguir visualmente datos `DEMO` vs `MANUAL`.

---

## 2. Puntos clave e invariantes técnicos

1. **Coordenadas 2D ↔ 3D:** `getAxes()` en `src/utils/rackLayout.ts` coincide con `rotation.y = degToRad(rotation)` en Three.js. No cambies el signo de `sin` sin actualizar `rackMesh.ts` y `annotations.ts`.
2. **Single-file build:** `vite.config.ts` usa `vite-plugin-singlefile`. No agregues assets binarios/imágenes externas que dependan de rutas relativas en `public/` sin evaluar el impacto; las texturas actuales son procedurales (`CanvasTexture`).
3. **Bundle size:** `dist/index.html` ronda `~1.3 MB` (`~340 kB` gzip) porque incrusta Three.js + React + app. Evita añadir librerías pesadas de gráficos o UI cuando SVG/Tailwind resuelven el caso.
4. **Limpieza WebGL:** todo `BufferGeometry`, `Material` y `CanvasTexture` nuevo debe registrarse y liberarse en `dispose()`.
5. **Reconstrucción de `RackVolScene`:** `Viewport3D` mantiene callbacks en `cbRef.current` para montar la escena una sola vez; no agregues dependencias al `useEffect` de creación de escena.
6. **Sincronización de persistencia:** cuando cambies `WorkspaceState`, actualiza en paralelo `src/types/rackvol.ts` (`createDefault*`) y `src/db/rackvolDb.ts` (`sanitizeWorkspace`).
7. **Rango de concentraciones:** `designConcPct` en `rackvolDb.ts` debe permanecer amplio (`2..70`) para no truncar halocarbonos ni inertes.
8. **Tab de `SimulatorModal`:** conservar la sincronización durante render (`if (open !== prevOpen)`) para evitar el parpadeo de 1 frame al abrir directo en `Ensayo`, `Pre-ensayo`, `Agentes` o `Aprender`.

---

## 3. Deuda técnica y detalles conocidos

- **`tryArrangeSpine` (`src/utils/rackLayout.ts:788`):** adjunta temporalmente `__lx` directamente sobre los objetos `RackItem` de entrada (aunque el array original se copia superficialmente). Conviene refactorizarlo a un `Map<string, number>` local la próxima vez que se edite ese archivo.
- **Modularización pendiente de archivos grandes:** `RackVolScene.ts` (`~1 294` líneas) y `rackLayout.ts` (`~1 304` líneas) son estables y funcionan bien, pero pueden dividirse (p. ej. `roomGeometry.ts` para paredes/tubería, y `layoutModes.ts` para las 6 modalidades avanzadas) si crecen más.
- **Pruebas:** `npm test` ejecuta `tests/logic.test.ts` con `scripts/run-tests.mjs` (esbuild + `node --test`). Las utilidades puras nuevas (p. ej. bindings de atajos o informe técnico) deben añadir su prueba allí; el CI de `.github/workflows/ci.yml` corre tipos, pruebas y build.
- **Base path en despliegue:** `vite.config.ts` no fija `base` para que `vite build` funcione en previews genéricos; `deploy.sh` pasa `--base=/RackVol2/` explícitamente al compilar para GitHub Pages.
- **Alcance físico pendiente (no implementado aún):**
  - Conexión directa USB/Bluetooth/Ethernet con manómetros Retrotec `DM32`/`DM32X`.
  - Curvas reales de *range rings* / *fan pressure* (`PrB`) para calcular `Flow` a partir de presión de ventilador.
  - Modelo completo de cálculo de pico **negativo** por enfriamiento en halocarbonos y catálogo real de `PRV` por fabricante (FSSA/FIA/VdS).
  - Generación de reporte PDF/DOCX formateado estilo informe oficial (con firma, n° de serie de equipo y fecha de calibración); el informe HTML imprimible ya está disponible desde la ficha.
  - Persistencia multi-proyecto y deshacer/rehacer global: **ya implementados** (`src/db/rackvolDb.ts`, `src/hooks/useWorkspaceHistory.ts`, `src/components/modals/ProjectsModal.tsx`).

---

## 4. Recetas rápidas de extensión

### A. Agregar un nuevo agente limpio (inerte o halocarbono)
1. Añade el ID al union `GasAgent` y su ficha `GasAgentSpec` en `GAS_AGENTS` (`src/types/rackvol.ts`).
2. Si es halocarbono, define `vaporK1`, `vaporK2`, `liquidDensityKgM3`, `classAConcPct/B/C`.
3. `rackvolDb.ts` (`VALID_AGENTS`), `RoomModal.tsx`, `AgentsTab.tsx`, `SummaryModal.tsx`, `calculations.ts` y `inertGasSim.ts` (color + opacidad) lo adoptan automáticamente.
4. Verifica con `npx tsc --noEmit` y prueba `computeGasSizing` + `wide <= sharp` en `holdTimeModel`.

### B. Agregar una nueva modalidad de ordenamiento de racks
1. Añade el ID a `LayoutMode` en `src/types/rackvol.ts` (y campos en `LayoutOptions` si requiere parámetros).
2. Implementa `tryArrange<Nombre>` en `src/utils/rackLayout.ts`, añádelo a `modeLabel` y al `if/else` de `arrangeRacks()`.
3. Añade la tarjeta (`ADVANCED_MODES`), el icono SVG en `ModeGlyph` y el mini-plano en `LayoutPreview` (`src/components/modals/LayoutModal.tsx`).
4. Prueba con 1, 6, 14 y 24 racks (tamaños mixtos) verificando `verifyNoCollisions(res.racks, room)`.

### C. Agregar un nuevo caso práctico, pregunta de quiz o término de glosario
1. Edita únicamente `src/data/trainingData.ts` (`TRAINING_SCENARIOS`, `QUIZ_QUESTIONS`, `GLOSSARY_ITEMS`).
2. Si el caso debe abrir una pestaña distinta a `fantest`, revisa `handleLoadScenario` en `src/components/modals/SimulatorModal.tsx`.

### D. Agregar un campo nuevo a `FanTestConfig`
1. Declara el campo y su default en `src/types/rackvol.ts`.
2. Añade saneamiento/rango en `sanitizeWorkspace()` (`src/db/rackvolDb.ts`).
3. Conéctalo a la UI correspondiente y, si es relevante para el técnico, inclúyelo en `buildTextReport`/`buildTsvReport` (`calculations.ts`) y `SummaryModal.tsx`.
4. Si el campo debe pasar a FanTestic Integrity, agrégalo en `buildFanTesticHandoff()` y `buildFanTesticFieldRows()` (`src/utils/fantestic.ts`) y actualiza `doc/MODELOS_Y_FORMULAS.md` §7. Si afecta al pre-ensayo, revisa también `src/utils/preTest.ts` (escenarios, checklist, plan) y la sección 6 de `technicalReport.ts`.

### E. Traspaso a FanTestic Integrity (`src/utils/fantestic.ts`)
1. La integración es un **traspaso honesto de campos y lecturas**: nunca genera `.fxml` ni un informe certificado; el archivo de ensayo y el cálculo final los produce FanTestic Integrity y los valida el AHJ.
2. `buildFanTesticHandoff()` arma el objeto `rackvol-fantestic-handoff/3` usando también `state.project` (`ProjectMetadata`: edificio, dirección, cliente, operador, fecha/hora, ubicación del operador, base del volumen inundado y método de hold) y `preTest` (`src/utils/preTest.ts`: escenarios A/B/C, checklist, riesgos y plan de medición); `buildFanTesticFieldRows()` define las etiquetas de la UI de FanTestic (`Building and Extinguishant details`, `Agent`, `Hold time analysis: Total Enclosure Leakage`, `Pre-ensayo (screening)`); `buildFanTesticFieldGuide()` arma la guía `.txt` (incluye el plan de medición); `buildFanTesticReadingsCsv()` exporta solo lecturas `source: 'manual'` con signo FanTestic (`−` al despresurizar) y excluye `simulated`/DEMO.
3. El formulario de metadatos y los botones viven en `SummaryModal.tsx` (copiar guía, `.txt`, `.json`, CSV de lecturas manuales); `App.tsx` pasa `onChangeProject` para autoguardar. Si agregas un agente en `GAS_AGENTS`, añade su equivalente en `FANTESTIC_AGENT_MAP` y alinea los protocolos de `PROTOCOL_MAP` con `Protocols.xml` de FanTestic.
4. Amplía `tests/logic.test.ts` cuando cambies el handoff, la sanitización de `project` o los cálculos de plenums.

---

## 5. Flujo de verificación recomendado tras cada cambio

1. `npx tsc --noEmit && npm test && npm run build`
2. Las pruebas de lógica pura viven en `tests/logic.test.ts` y se ejecutan con `npm test` (`scripts/run-tests.mjs`: esbuild + `node --test`). CI en `.github/workflows/ci.yml` repite tsc + test + build.
3. Prueba visual/funcional en Chromium headless en escritorio (`1280×720`) y móvil vertical (`390×844` / `280×653`), revisando `0` errores de consola y `0` overflow horizontal.
4. Actualizar `README.md` y el archivo pertinente en `doc/` si cambia un modelo, esquema o comportamiento visible.
5. Cerrar con `./deploy.sh "mensaje"` (push forzado a `main` + publicación forzada en `gh-pages`).
