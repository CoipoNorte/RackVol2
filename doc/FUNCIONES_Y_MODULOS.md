# Referencia de Funciones y Módulos

Guía rápida de firmas y responsabilidades exportadas en `src/` para evitar duplicar utilidades.

---

## `src/utils/calculations.ts`
- `roundTo(value, decimals = 2): number` — Redondeo con corrección `Number.EPSILON`.
- `fmtNum(value, decimals = 2): string` — Formato fijo seguro (`'0'` si no es finito).
- `computeRackVolume(rack): number` — `width * depth * height`.
- `computeRoomMetrics(room, racks): RoomMetrics` — Calcula `floorArea`, `perimeter`, `envelopeArea`, `grossVolume`, `racksVolume`, `netVolume`, `protectedGrossVolume`, `protectedRacksVolume`, `protectedNetVolume`, `occupancyPct`, `tallestRack`, `tallestTiedCount`, `racksAboveProtected`, `racksAboveCeiling`.
- `buildTextReport(state, metrics): string` — Reporte en texto plano (incluye agente, `GWP/ODP`, protocolo, baseline, `k₁/n`, `EqLA₁₀/₁₂₅`, `Hold Time est.`, `máx. EqLA₁₀`, `PRV`, `BCLA`, lecturas `Q-P` y racks).
- `buildTsvReport(state, metrics): string` — Tabla `Parámetro\tValor\tUnidad` lista para pegar en Excel/Sheets (una fila por `ΔP` y `Flow` de cada lectura).

## `src/utils/physics.ts`
- `computeAirProperties(env): AirProperties` — Calcula `barometricKpa` (ISA), `vaporPressureKpa` (Tetens), `airDensityKgM3` (aire húmedo), `altitudeFactor` (`P / 101.325`) y `tempFactor` (`293.15 / T_K`).
- `computeFanTestResults(room, metrics, env, fanTest, gasAgent): FanTestResults` — Orquesta `analyzeFanTestReadings()`, determina `dataSource` (`'manual-curve' | 'simulated-curve' | 'mixed-curve' | 'assumed-leak-profile'`), selecciona `k₁`, `n`, `EqLA₁₀`, calcula `airflowM3h`, `airflow50M3h`, `ach50`, `specificLeakageM3hM2` y delega el *Hold Time* a `computeHoldTimeEstimate()`.
- `computeGasSizing(metrics, env, fanTest, gasAgent): GasSizingResults` — Calcula `Nm³`/cilindros/`O₂`/`CO₂` para inertes o `kg`/`kg/m³`/`S(T)`/`L` para halocarbonos, además de `safetyBand` (`'ok' | 'caution' | 'critical'`).
- Reexporta `getEffectiveElaCm2` desde `fanTestAnalysis.ts`.

## `src/utils/fanTestAnalysis.ts`
- `analyzeFanTestReadings(fanTest): FanTestAnalysis` — Regresión log-log independiente para `'pressurize'` y `'depressurize'`; devuelve `n`, `k₁`, `R²`, correlación, `EqLA₁₀`, `EqLA₁₂₅`, `EfLA₄`, `pressureRatio`, `exponentDelta`, `directionalDifferencePct`, `protocolComplete`, `usableCurve`, conteos `manual`/`simulated`, `qaChecks` (6 ítems) y `flags`.
- `simulateFanTestReadings(fanTest): FanTestReading[]` — Genera un set sintético etiquetado `source: 'simulated'` alineado con el estándar (`nfpa2001`: 2+2 puntos; `iso14520`: 5+5 puntos).
- `createManualFanReading(direction, inducedPressurePa, flowM3h): FanTestReading` — Crea una lectura manual con ID único y timestamp ISO.
- `parseReadingsText(raw, defaultDirection = 'pressurize'): { readings, skipped }` — Parsea texto CSV/TSV/punto y coma de 2, 3 o 4 columnas (detecta encabezados, dirección por texto o signo negativo de presión, y decimales con coma).
- `getEffectiveElaCm2(fanTest, analysis?): number` — Usa `averageEla10Cm2` si `analysis.usableCurve` es true; si no, el perfil/valor manual supuesto.

## `src/utils/holdTimeModel.ts`
- `computeHoldTimeEstimate(room, metrics, env, fanTest, gasAgent, flowCoefficientM3hPerPaN, exponent, inputSource): HoldTimeEstimate` — Resuelve los modelos `'sharp'`, `'wide'` y `'continuous'`. Retorna `{ minutes: number | null, model, modelLabel, inputSource, status, assumptions }`.

## `src/utils/ventingModel.ts`
- `ela10ToK1(ela10Cm2, n): number` — Convierte `EqLA₁₀` (`cm²`) a `k₁` en `(m³/h)/Paⁿ` usando `Cd=0.61`, `ρ=1.2 kg/m³`.
- `computeNeutralPlane(room, env, fanTest, gasAgent, exponent): NeutralPlaneInfo` — Estima `heightM`, `ratio`, `isHeavy`, `columnPressurePa`, `lowerDeltaPPa` y `upperDeltaPPa` para el corte vertical.
- `solveMaxAllowableEla10(room, metrics, env, fanTest, gasAgent, exponent, model): number | null` — Bisección de 24 iteraciones entre `5` y `15 000 cm²` para hallar la `EqLA₁₀` máxima que cumple `requiredHoldTimeMin`.
- `compareHoldModels(...): HoldModelComparisonEntry[]` — Ejecuta simultáneamente `sharp`, `wide` y `continuous` con sus respectivos `maxAllowableEla10Cm2`.
- `buildHoldDecaySeries(comparison, room, fanTest): { maxMin, points }` — 41 puntos temporales normalizados para `HoldTimeComparisonChart`.
- `computeVentingEstimate(metrics, env, fanTest, gasAgent, k1M3hPerPaN, exponent): VentingEstimate` — Estima `dischargeFlowM3s`, `eqLa125Cm2`, `efLa4Cm2`, `leakToVolumeRatioCm2M3`, `peakPressurePa`, `requiredVentArea125Cm2`, `additionalPrvCm2`, `passesWithoutPrv` y `negativePeakWarning`.

## `src/utils/rackLayout.ts`
- Constantes: `WALL_MARGIN = 0.08`, `MIN_RACK_GAP = 0.04`, `DOOR_WALL_PADDING = 0.2`.
- Geometría y colisión: `normalizeAngle`, `getWallLength`, `clampDoorToRoom`, `getDoorMaxOffset`, `getDoorClearanceRect`, `getRectAABBHalfExtents`, `getRectCorners`, `doRectsCollide` (SAT exacto), `isRectInsideRoom`, `clampRectToRoom`, `hasAnyCollision`, `verifyNoCollisions`.
- Interacción: `resolveRackDragPosition` (deslizamiento por eje libre + búsqueda binaria corta), `findFreeRackSpot` (múltiples pasadas de márgenes), `findNearestValidPlacement` (búsqueda radial en espiral corta), `fitRacksToRoom` (reacomodo al redimensionar la sala).
- Ordenamiento: `arrangeRacks(racks, mode, room, door, options): ArrangeResult` — Soporta `'rows' | 'columns' | 'grid' | 'random' | 'perimeter' | 'spine' | 'staggered' | 'diagonal' | 'islands' | 'central-aisle' | 'compact'`.

## `src/db/rackvolDb.ts`
- `StorageBackend = 'indexeddb' | 'localstorage' | 'memory'`
- `sanitizeWorkspace(raw: unknown): WorkspaceState` — Reutilizada tanto al cargar de `IndexedDB` como al importar un `.json` en `SettingsModal`.
- `loadWorkspace(): Promise<{ state, backend, isNew }>`
- `saveWorkspace(state): Promise<StorageBackend>`

## `src/types/rackvol.ts`
- Helper `getGasAgentSpec(id: GasAgent): GasAgentSpec`
- Fábricas: `createDefaultPreferences()`, `createDefaultFanTest()`, `createDefaultWorkspace()`.
- Catálogos: `GAS_AGENTS` (10), `AGENT_CATEGORY_META`, `LEAK_PROFILES` (4), `CYLINDER_SPECS` (3), `INTEGRITY_PRESSURE_POINTS`, `INTEGRITY_STANDARD_META`, `RACK_PRESETS` (5), `WALL_META`, `ROOM_LIMITS`, `RACK_LIMITS`, `DEFAULT_RACK_TEMPLATE`.

## `src/scene/RackVolScene.ts` (API pública)
- `syncState(room, door, racks, selectedRackId, tallestRack, tallestTiedCount)`
- `setAnnotationsVisible(visible)`
- `setAppearance({ theme, showGrid, showNozzles, glassOpacityScale })`
- `setAirflowMode(mode)` / `setAirflowIntensity(targetPressurePa, elaCm2, lowerLeakageFraction = 0.5)`
- `startGasSimulation()` / `stopGasSimulation()` / `setGasSimulationScenario({ dischargeTimeSec, initialConcPct, minimumConcPct, holdModel, accentColor? })`
- `setCameraPreset('iso' | 'top', animate = true)`
- `dispose()`

## `src/scene/builders/*` y `src/scene/textures.ts`
- `rackMesh.ts`: `createRackMaterialPool(tex)`, `getRackSignature(rack, isTallest, isWarning)`, `buildRackVisual(rack, pool, isTallest, isWarning)`.
- `blowerDoor.ts`: `buildBlowerDoor(rawDoor, room, clothTextures)` → `{ group, rotor, tagAnchor, fanWorldPos, fanOutNormal, dispose }`.
- `annotations.ts`: `buildRoomAnnotations(room, doorTagAnchor, isDark = false)`, `buildTallestRackAnnotation(rack, protectedHeight, tiedCount)`.
- `inertGasSim.ts`: clase `InertGasSimulation` (`configure`, `setScenario`, `getScenario`, `start`, `stop`, `isActive`, `getStatus`, `update`, `dispose`).
- `airflowSim.ts`: clase `AirflowSimulation` (`setMode`, `setIntensity`, `getMode`, `configure`, `update`, `dispose`).
- `textures.ts`: `createRaisedFloorTextures`, `createRackSharedTextures`, `createRackBadgeTexture`, `createBlowerClothTextures`, `createMistPuffTexture`, `createSoftShadowTexture`.

## Utilidades UI y Hooks
- `src/utils/clipboard.ts`: `copyToClipboard(text): Promise<boolean>`
- `src/utils/cn.ts`: `cn(...inputs): string`
- `src/hooks/useMediaQuery.ts`: `useMediaQuery(query): boolean`
