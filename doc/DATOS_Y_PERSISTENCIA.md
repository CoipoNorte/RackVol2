# Datos, Esquema y Persistencia

## 1. Almacenamiento local

| Almacén | Nombre / Clave | Uso |
| --- | --- | --- |
| `IndexedDB` (primario) | DB `rackvol_db` · v`1` · store `workspace` · key `active_project` | Proyecto activo completo `WorkspaceState` (compatibilidad). |
| `IndexedDB` (multi-proyecto) | mismas DB/store · keys `current_project_id`, `projects_index` y `project:<id>` | ID del proyecto activo, índice `ProjectSummary[]` y snapshot de cada proyecto. |
| `localStorage` (respaldo) | `rackvol_workspace_fallback_v1`, `rackvol_active_project_id_v1`, `rackvol_projects_index_v1`, `rackvol_project_v1:<id>` | Fallback automático si `IndexedDB` falla o está bloqueado. |

### Multi-proyecto e historial
- `src/utils/projects.ts` define `ProjectSummary { id, name, updatedAt, rackCount }`, `createProjectWorkspace()` (recinto por defecto sin racks ni ensayos previos, conservando preferencias UI), `duplicateProjectWorkspace()` y `sanitizeProjectName()`.
- `rackvolDb.ts` expone `loadWorkspace()` (devuelve `{ state, backend, isNew, projectId, projects }`), `saveWorkspace(state, projectId)`, `saveProjectSnapshot(state, projectId)`, `listProjects()`, `loadProjectState(id)` y `deleteProjectState(id)`. Los datos legacy de `active_project` se migran automáticamente al proyecto `default`.
- El proyecto activo se autoguarda con debounce de 180 ms; al cambiar/crear/eliminar proyecto se vacía el guardado pendiente y se guarda primero el proyecto actual. El borrado exige al menos un proyecto restante.
- `src/hooks/useWorkspaceHistory.ts` mantiene hasta 50 instantáneas de contenido (los cambios solo de `preferences` no entran al historial). `Ctrl/Cmd+Z` deshace y `Ctrl/Cmd+Shift+Z` o `Ctrl/Cmd+Y` rehace; cambiar de proyecto limpia el historial.
| `localStorage` (quiz) | `rackvol_quiz_best_v1` | Mejor puntuación del quiz diagnóstico (`0..10`). |
| Memoria (último recurso) | Estado React | Si ambos almacenes fallan (p. ej. iframe restringido). |

---

## 2. Esquema `WorkspaceState` (`version: 4`)

```ts
interface WorkspaceState {
  version: number;               // 4 (WORKSPACE_VERSION)
  room: RoomConfig;              // name, width, length, height, protectedHeight (m)
  environment: EnvironmentConfig;// elevationMsnm, humidityMedian/Current, tempMedian/Current
  door: DoorConfig;              // wall, offset, width, height, fanActive
  features: RoomFeaturesConfig;  // falseCeiling, raisedFloor, windows, leaks, hvacUnits, prvs
  racks: RackItem[];             // id, label, width, depth, height, x, z, rotation
  objects: RoomObject[];         // mobiliario y equipos modelados (nuevo en v4)
  lastRackTemplate: RackDimensions;
  lastCreatedRackId: string | null;
  nextRackNumber: number;
  gasAgent: GasAgent;            // uno de los 10 IDs en GAS_AGENTS
  preferences: AppPreferences;   // tema, capas, dockMetrics, help, keyboard, placement
  fanTest: FanTestConfig;
  project: ProjectMetadata;      // edificio, dirección, cliente, operador, fecha/hora, ubicación, base de volumen y método de hold
  updatedAt: string;             // ISO timestamp
}
```

### Migración v2/v3 → v4
- `sanitizeWorkspace()` completa los campos ausentes con `createDefaultRoomFeatures()`, `createDefaultPreferences()`, `createDefaultProjectMetadata()` y `objects: []`, por lo que los respaldos `.json` y datos de IndexedDB de versiones anteriores se cargan sin perder sala, racks, puerta, gas, preferencias existentes ni `fanTest`.
- Restricciones de arrays: hasta `24` ventanas, `48` fugas, `16` equipos HVAC, `12` PRV y `300` objetos (`ROOM_FEATURE_LIMITS` y `ROOM_OBJECT_LIMITS` en `src/types/rackvol.ts`); los IDs duplicados se renombran automáticamente.

### `RoomObject` (v4) — mobiliario y equipos
```ts
interface RoomObject {
  id: string;
  presetId: string;              // id de OBJECT_PRESETS (o 'custom')
  label: string;                 // máx. 40
  category: 'oficina' | 'computo' | 'electrodomestico' | 'laboratorio' | 'biblioteca' | 'bodega' | 'mineria';
  width: number; depth: number; height: number; // caja envolvente (m)
  x: number; z: number; rotation: number;       // posición y giro (grados)
  elevation: number;             // altura de la base sobre piso terminado (m)
  footprint: 'box' | 'l-shape' | 'cylinder';
  volumeMode: 'preset' | 'solid' | 'none' | 'custom';
  volumeM3: number;              // volumen desplazado efectivo
  notes?: string;                // máx. 160
}
```
- Catálogo puro en `src/data/objectCatalog.ts` (`OBJECT_PRESETS`, `OBJECT_CATEGORY_META`, `getObjectPreset`): escritorios, mesas redondas/en L, cómputo, electrodomésticos, laboratorio, biblioteca, bodega de evidencia y minería/instalaciones eléctricas.
- `src/utils/objectGeometry.ts`: `computeObjectDisplacedVolume()` (`none` → 0, `solid` → caja envolvente, `preset`/`custom` → `volumeM3`), `objectVolumeWithinHeight()` (fracción vertical dentro de la altura protegida respetando `elevation`) y `getObjectFootprintRects()` (huella `box`, dos rectángulos para `l-shape`, envolvente para `cylinder`).
- Saneamiento (`sanitizeRoomObjects` en `rackvolDb.ts`): dimensiones acotadas a `ROOM_OBJECT_LIMITS` y al recinto, posición dentro de la sala, rotación normalizada, defaults tomados del preset cuando faltan, `solid`/`none` recalculan su volumen y `custom` se acota a `0..1000 m³`. Si un campo válido difiere del preset (p. ej. `volumeMode: 'custom'`), se respeta.
- Volumen: `computeRoomMetrics(room, racks, features, objects)` expone `objectsVolume` y `protectedObjectsVolume`, que se restan de `netVolume` y `protectedNetVolume`; la ocupación incluye racks + HVAC + objetos. Las métricas de reportes texto/TSV y el informe HTML incluyen inventario y resumen por categoría.
- **Inventario y render 3D (Entrega 2):** la UI crea y edita `objects` desde **Inventario → Mobiliario y equipos** (`InventoryModal` y `ObjectEditModal`), con catálogo filtrable, ajuste automático a la sala y render procedural en `src/scene/builders/roomObjects.ts`. Las plantillas de terrario y la edición 3D avanzada quedan para entregas posteriores.

### `ProjectMetadata` (v3)
| Campo | Saneado (`rackvolDb.ts`) | Default | Uso |
| --- | --- | --- | --- |
| `buildingDescription` | texto `trim`, máx. `160` | `''` | `Building description` en FanTestic. |
| `buildingAddress` | texto `trim`, máx. `200` | `''` | `Building Address`. |
| `customerDetails` | texto `trim`, máx. `160` | `''` | `Customer details`. |
| `operatorName` | texto `trim`, máx. `120` | `''` | Operador del ensayo. |
| `testDateTime` | `YYYY-MM-DDTHH:mm` o `''` | `''` | Fecha/hora local del ensayo. |
| `operatorLocation` | `'' \| 'inside' \| 'outside'` | `''` | Ubicación del operador en el ensayo (afecta la interpretación del signo de presión). |
| `floodedVolumeBasis` | `'protectedNet' \| 'net' \| 'gross'` | `'protectedNet'` | Base de `Maximum flooded volume`. |
| `fanTesticHoldCalculation` | `'auto' \| 'continuous' \| 'descending' \| 'extended'` | `'auto'` | Método de hold en FanTestic; `auto` deriva de `fanTest.holdModel`. |

### `RoomFeaturesConfig` (v3)
- `falseCeiling`: `{ enabled, height, includePlenumVolume }` — cara inferior sobre piso terminado.
- `raisedFloor`: `{ enabled, plenumHeight, includePlenumVolume }`.
- `windows[]`: `{ id, label, wall, offset, width, height, sillHeight }`.
- `leaks[]`: `{ id, label, surface: 'wall'|'ceiling'|'floor', wall, offset, height, areaCm2, side: 'lower'|'upper', notes }` (`notes` es comentario libre de hasta 160 caracteres; en techo/piso `offset` es el desplazamiento X desde el centro y `wall` queda `null`).
- `hvacUnits[]`: `{ id, label, kind, width, depth, height, x, z, rotation, mount, mountHeight, subtractVolume }` (`mountHeight` es la altura del centro sobre el piso terminado, acotada a `room.height`; `x`/`z` se reubican dentro del recinto según la huella girada).
- `prvs[]`: `{ id, label, mount: 'wall'|'ceiling', wall, offset, height, areaCm2, count, openPressurePa }`.
- Agregados derivados en `src/utils/roomFeatures.ts` (`computeRoomFeatureSummary`): alturas de piso/cielo, volúmenes de plenums, área de ventanas, totales de fugas y fracción inferior propuesta, volumen HVAC y área PRV instalada.
- El cielo falso se mide desde el piso terminado; `sanitizeRoomFeatures` acota el plenum del piso y luego el cielo falso a la altura disponible, reubica ventanas/fugas y equipos HVAC dentro del recinto, y `RoomMetrics` expone `finishedFloorY`, `ceilingBottomY`, `usableHeight`, `usableVolume`, `effectiveProtectedHeight`, volúmenes de plenums e `includedPlenumVolume`, además de `hvacVolume` (restado del neto) y `prvInstalledAreaCm2`.

### `AppPreferences` (v3)
- Capas: `showAnnotations`, `showGrid`, `showNozzles`, `glassOpacityScale`, `showFalseCeiling`, `showRaisedFloor`, `showWindows`, `showLeaks`, `showHvac`, `showPrv`, `showObjects`. La UI de Configuración muestra todas las capas implementadas: cotas, grilla, boquillas, cielo falso, piso falso, ventanas, fugas, HVAC, PRV y mobiliario/equipos. Ocultar una capa solo cambia la visibilidad en el visor, no los cálculos.
- `dockMetrics`: `Record<DockMetricId, boolean>` con las 12 métricas del panel inferior; por defecto todas visibles. Si todas están ocultas, el dock muestra un aviso con acceso a Configuración.
- `help`: `{ showTooltips, showShortcutHints, showWelcomeHelp }`.
- `keyboard`: `{ enabled, bindings, disabledGroups }` (`bindings` acotado a 48 entradas; se descartan claves peligrosas como `__proto__`; `disabledGroups` solo admite los ids de grupo válidos y se deduplica). Los bindings guardan la combinación principal canónica por id de atajo (`Ctrl+Alt+Shift+Tecla`).
- `placement`: `{ snapEnabled, snapStepM (0.01..1), showGuides, showCoordsHud }`.
- `dockCollapsed` sigue persistiendo el estado del panel.

### `FanTestConfig`
| Campo | Rango saneado (`rackvolDb.ts`) | Default | Notas |
| --- | --- | --- | --- |
| `standard` | `'nfpa2001' \| 'iso14520'` | `'nfpa2001'` | Define objetivos `ΔP` y límite `P_bt`. |
| `targetPressurePa` | `10..75` | `50` | Presión de simulación 3D y caudal mostrado. |
| `leakExponent` | `0.45..1.1` | `0.65` | Usado si no hay curva medida utilizable. |
| `leakProfile` | `'hermetic' \| 'good' \| 'moderate' \| 'leaky' \| 'custom'` | `'good'` | `120 / 260 / 440 / 750 cm²` o manual. |
| `customElaCm2` | `10..2000` | `260` | Solo activo en `leakProfile === 'custom'`. |
| `testBaselinePressurePa` | `0..100` | `0.6` | Bias con fan apagado (`P_bt`). |
| `testInsideTempC` / `testOutsideTempC` | `-50..70` | `21.2` / `18.0` | Registro de ensayo (visible en `ISO 14520`). |
| `readings` | máx. `40` ítems | `[]` | `{ id, direction, inducedPressurePa, flowM3h, source: 'manual' \| 'simulated', createdAt }`. |
| `lowerLeakageFraction` | `0.15..0.5` | `0.5` | Fracción baja `F` (`0.5` conservadora). |
| `holdBiasPressurePa` | `-100..100` | `0` | Bias esperado durante hold (`P_bh`). |
| `enclosurePressureLimitPa` | `100..2000` | `500` | Límite estructural para screening `PRV`. |
| `bclaCm2` | `0..5000 \| null` | `null` | Fuga medida bajo cielo falso para `F = BCLA / EqLA₁₀`. |
| `holdModel` | `'sharp' \| 'wide' \| 'continuous'` | `'continuous'` | Modelo activo en HUD y animación 3D. |
| `initialConcPct` | `0.1..90` | `44.0` | Concentración inicial post-descarga. |
| `minimumHoldConcPct` | `0.1..90` | `34.34` | Umbral mínimo al final del hold. |
| `requiredHoldTimeMin` | `0.5..240` | `10` | Meta de retención para comparación y solver `EqLA₁₀`. |
| `dischargeTimeSec` | `1..600` | `60` | `60` típico inerte, `10` típico halocarbono. |
| `cylinderSpec` | `'80L-200' \| '80L-300' \| '140L-300'` | `'80L-300'` | Solo usado en dimensionamiento de gases inertes. |
| `designConcPct` | `2..70` | `40.4` | Ampliado de `25..60` para soportar halocarbonos (`4.2–16.4%`). |
| `useProtectedVolume` | `boolean` | `false` | Usa `protectedNetVolume` en vez de `netVolume`. |

### `sanitizeWorkspace(raw)`
- Valida y recorta **todos** los campos numéricos, strings, enums y `door` (`clampDoorToRoom`).
- **Importante:** `VALID_AGENTS` se deriva dinámicamente de `GAS_AGENTS.map((a) => a.id)`, así cualquier agente nuevo añadido en `src/types/rackvol.ts` queda soportado automáticamente.
- También sanea el estado al importar un respaldo `.json` desde `SettingsModal.tsx`.

---

## 3. Formatos de exportación e importación

1. **Proyecto completo `.json` (`SettingsModal.tsx`):**
   - Descarga `{ ...workspace }` (sin `metrics` derivadas) como `rackvol-<nombre>-<YYYY-MM-DD>.json`.
   - Al importar: valida `file.size <= 4 MB`, `room` objeto y `racks` array; pasa por `sanitizeWorkspace()` y guarda en `IndexedDB`.
   - *Copiar JSON* incluye `{ ...state, metrics }` para inspección externa.
2. **Lecturas `Q-P` CSV/TSV (`ReadingsTab.tsx`):**
   - Columnas exportadas: `standard, direction, induced_pressure_Pa, fan_flow_m3h, source, baseline_Pa, inside_temp_C, outside_temp_C`.
   - El parser de importación (`parseReadingsText`) acepta separador `,`, `;` o `\t`, omite encabezados textuales, detecta `pressurize`/`depressurize` (o `+`/`-`), interpreta presión negativa como despresurización y convierte decimales con coma. Las filas importadas siempre se marcan `source: 'manual'`.
3. **Ficha técnica (`SummaryModal.tsx` / `calculations.ts`):**
   - Texto plano, TSV para Excel/Sheets y JSON completo; incluye métricas de plenums, altura útil/protegida efectiva, advertencias de estructura, ventanas (pared, offset, dimensiones y antepecho), fugas (ubicación, área, zona inferior/superior, comentario, totales y F propuesto), equipos HVAC (tipo, montaje, dimensiones, posición, resta de volumen), PRV (ubicación, cantidad, área unitaria/total y presión de apertura) y mobiliario/equipos `objects` (categoría, preset, dimensiones, volumen desplazado, elevación, posición y notas). El inventario de fugas y el volumen de mobiliario son informativos/estimados y no sustituyen EqLA₁₀ ni una medición en sitio.
   - **Informe técnico HTML** (`src/utils/technicalReport.ts`, botón **Informe HTML** en la ficha): documento autocontenido sin recursos externos, con aviso de honestidad técnica, resumen de métricas, estructura/elementos del recinto, racks, inventario de mobiliario/equipos y resumen por categoría, lecturas manual/DEMO etiquetadas, sección 6 de pre-ensayo (escenarios A/B/C, checklist, riesgos y plan de medición), metadatos (sección 7), anexo textual y botón de imprimir/guardar PDF (`@media print`). El nombre de archivo se sanea (`technicalReportFileName`).
   - Las ventanas y fugas se editan en la pestaña **Ventanas y fugas** de `RoomModal.tsx` (`RoomOpeningsPanel.tsx`). Al guardar el recinto o cambiar la puerta, `adjustOpeningsToDoor()` desplaza las aberturas que invaden el vano de la puerta. El botón **Usar fugas configuradas como F** copia la fracción inferior propuesta a `fanTest.lowerLeakageFraction`, acotada al rango del modelo (`0.15..0.50`) y con confirmación.
4. **Traspaso FanTestic Integrity (`src/utils/fantestic.ts` / `SummaryModal.tsx`):**
   - Guía de campos en texto plano (copiar/`.txt`), JSON estructurado `rackvol-fantestic-handoff/3` (`.json`, incluye `preTest` con escenarios, checklist, riesgos y plan) y CSV de lecturas Q-P `direction, induced_pressure_Pa, flow_m3h` con signo FanTestic (solo `source: 'manual'`; las DEMO se excluyen).
   - El handoff incluye los metadatos de `state.project` y el resumen `preTest`: edificio/dirección/cliente, operador, fecha/hora, ubicación del operador, base de `Maximum flooded volume` y método de hold (`holdCalculationMethod`/`holdCalculationSource`).
   - **No** genera `.fxml`; el archivo de ensayo debe crearlo y guardarlo FanTestic Integrity.
