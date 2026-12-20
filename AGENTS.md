# AGENTS.md — RackVol2 (RackVol)

App web 3D (React 19 + TypeScript + Vite 7 + Three.js + Tailwind v4) para calcular volumen neto de salas de servidores, ordenar racks sin colisiones y simular Fan Test / agentes limpios. **Toda la UI, comentarios, documentación y mensajes van en español.**

## Comandos (verificados)

```bash
npm run dev            # Vite dev server
npx tsc --noEmit       # Typecheck estricto
npm test               # Pruebas de lógica pura (tests/logic.test.ts → esbuild + node --test)
npm run build          # vite build → dist/index.html (bundle único)
npm run preview        # Sirve el build
./deploy.sh "msg"      # tsc + vite build --base=/RackVol2/ + commit + push forzado + gh-pages forzado
./deploy.sh --deploy-only
```

- **REGLA OBLIGATORIA:** todo cambio debe cerrarse ejecutando `./deploy.sh "mensaje"` (o `--deploy-only` si no hay cambios de código). El usuario trabaja sin pruebas locales: el push forzado a `origin/<rama>` y el despliegue forzado a `gh-pages` son la vía de verificación y publicación. No des una tarea por terminada sin desplegar.

- **No hay lint ni formatter configurados.** Verificación mínima: `npx tsc --noEmit && npm test && npm run build` + prueba manual en navegador (`doc/GUIA_CLAUDE.md` §5). Las pruebas puras viven en `tests/logic.test.ts` y se ejecutan con `esbuild` + `node --test`; CI en `.github/workflows/ci.yml`.
- `tsconfig.json` es estricto con `noUnusedLocals` y `noUnusedParameters`; `@/*` → `src/*` (definido en `tsconfig.json` y `vite.config.ts`); incluye `src`, `tests` y `vite.config.ts`.
- `deploy.sh` es la fuente de verdad del despliegue: repo `CoipoNorte/RackVol2.git`, `--base=/RackVol2/`, bitácora `gh-pages`. Fuerza el push de la rama fuente con `git push --force -u origin <rama>` y fuerza la publicación con `gh-pages --no-history` (push forzado de un commit huérfano). `README.md`, `doc/INDEX.md` y `doc/GUIA_CLAUDE.md` ya reflejan `RackVol2` y `--base=/RackVol2/`. `deploy.sh` hace `git add -A` sobre el árbol de trabajo actual.
- Ramas: `main` (código) y `gh-pages` (build publicado).

## Documentación interna (`doc/`)

Antes de tocar dominio/3D/UI, lee `doc/INDEX.md` y el doc relevante:
- `doc/GUIA_CLAUDE.md`: invariantes de producto y recetas de extensión (agentes, layout modes, training data, FanTestConfig).
- `doc/ARQUITECTURA.md`: mapa de módulos (~11k líneas TS/TSX), flujo de estado, modales, responsive.
- `doc/MODELOS_Y_FORMULAS.md`: ecuaciones exactas de cálculos, agentes y Fan Test.
- `doc/ESCENA_3D_Y_LAYOUT.md`: convenciones Three.js/SAT/layouts.
- `doc/DATOS_Y_PERSISTENCIA.md`: `WorkspaceState` v4 (`features`, `objects`, `project`, `preferences`), IndexedDB y formatos JSON/CSV/TSV + traspaso FanTestic.
- `src/data/objectCatalog.ts` (catálogo puro de presets `ObjectPreset`) y `src/utils/objectGeometry.ts` (huellas, volumen, ajuste a sala y hueco libre) sostienen la capa de mobiliario/equipos (`objects: RoomObject[]`). El inventario (`InventoryModal`/`ObjectEditModal`), el render 3D (`src/scene/builders/roomObjects.ts`), la capa `showObjects`, la edición 3D avanzada (selección, arrastre con snap/guías/HUD, colisión SAT con huellas L/círculo y franja vertical, rotación/nudge/duplicado y deshacer global de `objects`) ya están implementados (Entregas 2 y 3). Las plantillas de terrario (`src/data/roomTemplates.ts` + `TemplateGallery.tsx`, Entrega 4) ya están implementadas y solo definen geometría/mobiliario sin lecturas de ensayo. El pre-ensayo (Entrega 5) está implementado en `src/utils/preTest.ts` + `src/components/simulator/PreTestTab.tsx` (escenarios A/B/C, curva con banda, checklist y plan exportable, integrado en informe HTML y handoff).

## Quirks de arquitectura que no son obvios

- **Single-file build:** `vite-plugin-singlefile` incrusta todo en `dist/index.html` (~1.3 MB). No añadas assets externos/imágenes en `public/` ni paquetes pesados: las texturas son procedurales (`CanvasTexture` en `src/scene/textures.ts`), los gráficos son SVG propio (`src/components/simulator/Charts.tsx`).
- **Puente React ↔ Three.js:** `Viewport3D.tsx` instancia `RackVolScene` una sola vez; los callbacks viven en `cbRef`. No agregues dependencias al `useEffect` de creación de escena. Cualquier `BufferGeometry`/`Material`/`CanvasTexture` nuevo debe liberarse en `dispose()`.
- **Convención de rotación:** `getAxes()` en `src/utils/rackLayout.ts` debe coincidir con `rotation.y = degToRad(rotation)` de Three.js; si cambias el signo de `sin`, actualiza también `src/scene/builders/rackMesh.ts` y `annotations.ts`.
- **Persistencia:** al cambiar `WorkspaceState` actualiza en paralelo `src/types/rackvol.ts` (`createDefault*`) y `src/db/rackvolDb.ts` (`sanitizeWorkspace`). Almacén: IndexedDB `rackvol_db` / store `workspace` / key `active_project`, con fallback a `localStorage` (`rackvol_workspace_fallback_v1`). `designConcPct` debe seguir admitiendo `2..70`. Los metadatos del proyecto viven en `state.project` (`ProjectMetadata`) y alimentan el traspaso a FanTestic.
- **Traspaso FanTestic:** `src/utils/fantestic.ts` genera guía/JSON `rackvol-fantestic-handoff/3` (con `preTest`)/CSV solo con lecturas `manual`; nunca fabrica `.fxml` ni sustituye FanTestic/AHJ. Si cambias campos de proyecto o `FanTestConfig` relevantes, actualiza el handoff y sus pruebas en `tests/logic.test.ts`.
- **Agentes de gas:** el catálogo vive en `GAS_AGENTS` (`src/types/rackvol.ts`); `VALID_AGENTS` en `rackvolDb.ts` se deriva automáticamente. Pasos completos en `doc/GUIA_CLAUDE.md` §4A.
- **Layouts de racks (10 modalidades):** al añadir una, toca `LayoutMode`/`LayoutOptions` (`src/types/rackvol.ts`), `tryArrange*` + `modeLabel` + `arrangeRacks()` (`src/utils/rackLayout.ts`) y tarjeta/icono/mini-plano en `LayoutModal.tsx`; valida con `verifyNoCollisions(racks, room)`.
- **Deuda conocida:** `tryArrangeSpine` en `src/utils/rackLayout.ts` escribe temporalmente `__lx` sobre los objetos de entrada; si lo tocas, refactoriza a un `Map` local. `RackVolScene.ts` y `rackLayout.ts` (~1300 líneas cada uno) son candidatos a dividir si crecen.

## Reglas de producto y dominio (no romper)

- **Honestidad técnica:** Hold Time, plano neutro, sobrepresión pico y PRV son estimaciones educativas/screening. Nunca etiquetar resultados como `PASS/FAIL` certificado ni sugerir que sustituyen FanTestic Integrity / AHJ.
- **Datos DEMO vs MANUAL:** las lecturas simuladas (`source: 'simulated'`) y las ingresadas (`manual`) deben permanecer etiquetadas y diferenciadas visualmente.
- **TopBar:** una sola fila, carrusel táctil arrastrable, **sin título "RackVol"**, sin flechas laterales ni menú hamburguesa (decisión explícita del usuario).
- **TelemetryDock:** panel inferior arrastrable/ocultable; colapsado conserva Neto, `Hp` y `HT~` + copiar; con `max-height < 480px` cambia a carrusel horizontal de chips de una fila. No romper `safe-area-inset` ni `100dvh`.
- **Tema oscuro:** clase `.dark` en `<html>` y `RackVolScene.setAppearance()` sincronizan UI y escena; variedad `@custom-variant dark` en `src/index.css`.
- **Simulaciones exclusivas:** iniciar `Simular gas` desactiva `airflowMode` y viceversa.
- **Recetario de extensiones** (agentes, layouts, escenarios/quiz/glosario, campos `FanTestConfig`) en `doc/GUIA_CLAUDE.md` §4.
