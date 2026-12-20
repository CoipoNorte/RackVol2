# Plan de evolución — Recinto avanzado, teclado, ayudas de posicionamiento y Configuración

**Estado:** checklist maestro (S0–S7 completados y desplegados). Extras desplegados: entrega corta de docs/FanTestic, multi-proyecto, deshacer/rehacer global, informe técnico HTML exportable y pulido responsive/accesibilidad. · **Creado:** 2026-12-18
**Política de cierre:** cada segmento se implementa, se verifica con `npx tsc --noEmit` + `npm run build` y se publica con `./deploy.sh "mensaje"` (push forzado a `main` + despliegue forzado a `gh-pages`). No hay pruebas locales del usuario.

Leyenda: `[ ]` pendiente · `[~]` en curso · `[x]` completado y desplegado.

## Análisis breve del estado actual

- `RoomConfig` solo describe `name`, `width`, `length`, `height` y `protectedHeight`. `DoorConfig` está aparte y solo existe la puerta/Fan Test.
- No existen cielo falso, piso falso, ventanas, fugas explícitas, climatización ni PRV (válvula de alivio) como datos del recinto.
- `AppPreferences` solo controla tema, grilla, cotas, boquillas, opacidad de vidrio y colapso del dock. No hay visibilidad por métrica, opciones de ayuda, teclado ni snapping.
- Teclado actual: `R` / `Shift+R` (rotar rack seleccionado), `Esc` (cerrar modal), flechas/`Home`/`Fin` dentro de `TopBar` y `Enter`/`Espacio` en celdas del dock. No hay registro central de atajos ni ayuda visual.
- Ayudas de posicionamiento actuales: arrastre con snap `0.05 m` y edición numérica X/Z; sin nudge por teclado, sin guías de alineación, sin HUD de coordenadas durante arrastre, sin paso de snap configurable.
- `SettingsModal` agrupa apariencia, capas y respaldo JSON. Se ampliará a secciones para panel inferior, ayuda y teclado.
- `WorkspaceState` versión 2 en `src/types/rackvol.ts` + `sanitizeWorkspace()` en `src/db/rackvolDb.ts`; cualquier campo nuevo debe añadirse en ambos y mantener compatibilidad con JSON/IndexedDB viejos.

### Supuestos iniciales (ajustar si no coinciden)

1. **Alturas:** `room.height` sigue siendo la altura total interior (piso estructural → techo estructural). Cielo falso y piso falso definen capas internas: la altura protegida se mide desde el piso terminado y se limita a la cara inferior del cielo falso; el volumen de plenums se informa y puede incluirse o no en volumen neto/protegido mediante opción.
2. **Cielo falso / piso falso:** pleno visual + gajes de plenum; por defecto el volumen protegido cubre solo la sala entre piso terminado y cielo falso.
3. **Fugas:** lista de puntos con área (`cm²`), lado (`inferior`/`superior`) y ubicación; los totales permiten estimar la fracción inferior `F` (editable) y se muestran como referencia, sin reemplazar `EqLA₁₀`/`BCLA` del ensayo Fan Test.
4. **PRV:** cantidad/área instalada; se compara contra el área requerida del screening (`computeVentingEstimate`), **nunca** como `PASS/FAIL` certificado.
5. **Climatización (HVAC/AirCondition):** equipos configurablemente ubicados con volumen ocupado opcional y visualización 3D; no bloquean colocación de racks en esta fase salvo solape visual advertido.
6. **Teclado:** atajos globales solo fuera de inputs/modales; personalización de teclas (mapeo) se entrega al final; primero enable/disable + catálogo + ayuda.
7. **Panel inferior:** se pueden ocultar métricas individuales; los reportes/exportaciones siempre conservan todos los datos. Si todo está oculto se muestra un aviso con acceso a Configuración.

---

## Segmento 0 — Base de modelo, persistencia y contratos

- [x] Definir en `src/types/rackvol.ts`:
  - [x] `RoomFeaturesConfig` (cielo falso, piso falso, ventanas, fugas, climatización, PRV) y `createDefaultRoomFeatures()`.
  - [x] Ampliar `AppPreferences` con `dockMetrics` (visibilidad de las 12 métricas), `help` (tooltips/indicadores/ayuda inicial), `keyboard` (activación y futuros bindings) y `placement` (snap, paso, guías, HUD de coordenadas).
  - [x] IDs tipados de métricas del dock y enums de elementos del recinto.
- [x] Añadir `features: RoomFeaturesConfig` a `WorkspaceState`; subir versión a 3 y documentar migración desde v2 (rellenar defaults sin perder sala/racks/fanTest).
- [x] Extender `sanitizeWorkspace()` en `src/db/rackvolDb.ts` para todos los campos nuevos (rangos, arrays limitados, IDs válidos, compatibilidad con JSON antiguos).
- [x] Crear `src/utils/roomFeatures.ts` con validaciones/geometría/agregados puros (plenums, ocupación, totales de fugas, área PRV instalada) y `src/utils/shortcuts.ts` con el catálogo de acciones/atajos por defecto.
- [x] Añadir pruebas ad hoc de lógica pura (esbuild + node) para sanitización y agregados.
- [x] `./deploy.sh` del segmento. **Criterio:** la app existente funciona igual; JSON viejos importan sin errores.

## Segmento 1 — Panel inferior configurable + estructura de Configuración

- [x] Reorganizar `SettingsModal.tsx` en secciones/pestañas: **Apariencia**, **Panel inferior**, **Ayuda**, **Teclado**, **Datos y respaldo** (shell navegable, responsive y accesible).
- [x] En **Panel inferior**: toggles para las 12 métricas (`Vol. neto`, `Vol. bruto`, `Área`, `Racks`, `H. protegida`, `Rack máx.`, `Elevación`, `T. actual`, `T. mediana`, `H. actual`, `H. mediana`, `HT est.`) + botón "Restablecer visibles".
- [x] `TelemetryDock.tsx`: renderizar solo métricas activas en vista normal y en carrusel de pantallas bajas; respetar estado colapsado y copiado; estado vacío con enlace a Configuración.
- [x] Persistir `dockMetrics` en IndexedDB y respaldo JSON; import/export compatible.
- [x] Aplicar también en `metric` derivados del HUD si aplica (mínimo: no romper layout móvil `280×653` / `390×844`).
- [x] `./deploy.sh` del segmento. **Criterio:** ocultar/mostrar métricas funciona y persiste tras recargar; los reportes siguen completos.

## Segmento 2 — Teclado global y ayuda de atajos

- [x] Crear hook/gestor de teclado en `src/hooks/` o `src/utils/shortcuts.ts` que ignore inputs, `select`, `textarea`, `contentEditable`, modales abiertos y combinaciones con Ctrl/Alt/Meta salvo indicación expresa.
- [x] Atajos propuestos (catálogo inicial):
  - [x] `R` / `Shift+R`: rotar rack seleccionado ±90° (existente, migrar al registro).
  - [x] `Tab` / `Shift+Tab`: seleccionar siguiente/anterior rack.
  - [x] `Enter`: abrir edición del rack seleccionado.
  - [x] `D`: duplicar rack seleccionado.
  - [x] `1` / `2` / `3`: vistas 3D / Planta / alternar cotas.
  - [x] `+` / `-`: zoom de cámara.
  - [x] `G`: iniciar/detener simulación de gas (si no hay modal).
  - [x] `P` / `Shift+P`: presurizar / despresurizar (`+Pa` / `-Pa`).
  - [x] `?` / `F1`: abrir ayuda rápida de atajos.
  - [x] `Esc`: cerrar modal/ayuda (unificar con `Modal.tsx`).
- [x] Teclas de movimiento fino con flechas se implementan en Segmento 3 (ayudas de posicionamiento).
- [x] Añadir modal/overlay **Ayuda de teclado** con tabla de atajos y nota de que `R`/`Shift+R` solo aplican con rack seleccionado.
- [x] Respetar `preferences.keyboard.enabled`.
- [x] `./deploy.sh` del segmento. **Criterio:** atajos funcionan con foco en el visor, no disparan mientras se escribe en inputs, y `?`/`F1` muestra la ayuda.

## Segmento 3 — Ayudas de posicionamiento

- [x] Nudge por teclado con `←` `→` `↑` `↓` para el rack seleccionado usando paso configurable (`0.05 m` por defecto; `Shift` = paso grande `0.25 m`), respetando colisiones y límites del recinto.
- [x] Paso de snap configurable en Configuración: `0.05 / 0.10 / 0.25 m`; aplicarlo al arrastre (`resolveRackDragPosition`) y al nudge.
- [x] Guías visuales durante arrastre/nudge: líneas de centro de sala, bordes de paredes y alineación con otros racks (centro/borde), con imán suave.
- [x] HUD flotante de posición durante arrastre/edición: `X`, `Z`, rotación y aviso de bloqueo por colisión.
- [x] Atajos adicionales: `C` centrar/encajar vista, `Alt` (o botón en HUD) desactivar snap temporalmente.
- [x] Toggles en Configuración: mostrar guías, mostrar HUD de coordenadas, activar snap.
- [x] `./deploy.sh` del segmento. **Criterio:** colocar con flechas no cruza racks/paredes; guías y HUD aparecen solo al interactuar; los ajustes persisten.

## Segmento 4 — Recinto: estructura (cielo falso y piso falso)

- [x] Ampliar `RoomModal.tsx` a pestañas para el alcance de S4: **Dimensiones y Gas**, **Estructura** y **Ambiente (Fan Test)** (selector móvil; en escritorio columnas visibles con la estructura integrada). Las pestañas de **Ventanas y fugas** y **Climatización y PRV** se añadirán junto con su CRUD en S5 y S6.
- [x] **Cielo falso:** activar, altura de cara inferior medida desde el piso terminado (m), opción de incluir plenum en volumen, visualización de losa/retícula suspendida, cota y etiqueta; limitar `protectedHeight ≤ altura útil` con aviso.
- [x] **Piso falso:** activar, altura del plenum (m), volumen de plenum, visualización de tarima técnica con retícula y cota; los racks se apoyan en el piso terminado.
- [x] Nuevo builder `src/scene/builders/roomStructure.ts` con liberación completa de geometrías/materiales/texturas; integrarlo en `RackVolScene` sin recrear la escena completa (solo cuando cambie la firma de features).
- [x] Capas de visibilidad en `AppPreferences`/Configuración para cielo falso y piso falso (las capas de S5–S6 quedan reservadas en el esquema y ocultas en la UI).
- [x] Métricas/reportes: `V_plenum_cielo`, `V_plenum_piso`, `V_sala_util`, advertencias si `protectedHeight` supera la altura útil; actualizar ficha (`calculations.ts`, `SummaryModal.tsx`, `TelemetryDock.tsx`) y `doc/`.
- [x] Integración inicial de traspaso a **FanTestic Integrity** (`src/utils/fantestic.ts`): guía de campos copiable/`.txt`, JSON `rackvol-fantestic-handoff/1` y CSV de lecturas manuales con signo FanTestic (sin DEMO, sin fabricar `.fxml`).
- [x] **Entrega corta:** documentación alineada con RackVol2/`--base=/RackVol2/`/esquema v3, advertencias de estructura visibles en móvil y panel colapsado, metadatos `ProjectMetadata` editables en la ficha y handoff `rackvol-fantestic-handoff/2`, pruebas `npm test` (`tests/logic.test.ts`) y CI (`.github/workflows/ci.yml`).
- [x] `./deploy.sh` del segmento. **Criterio:** activar/desactivar ambas capas no rompe el render ni el arrastre; volúmenes y cotas son coherentes; `tsc` estricto pasa.

## Segmento 5 — Recinto: ventanas y fugas

- [x] CRUD de **ventanas** en la pestaña de Recinto: pared (`N/S/E/O`), posición a lo largo (`offset`), ancho, alto y antepecho; límites de sala y despeje de puerta.
- [x] Render 3D de ventanas en `roomStructure.ts`: marco + vidrio translúcido sobre la pared existente (sin agujeros CSG), etiqueta opcional; selección desde el visor si es viable o edición desde modal.
- [x] CRUD de **fugas**: nombre, ubicación (`pared/techo/piso`), altura/lado, área (`cm²`) y comentario; lista con totales **inferior vs superior** y porcentaje `F` propuesto.
- [x] Botón "Usar fugas configuradas como F" que copie la fracción inferior a `fanTest.lowerLeakageFraction` (con confirmación); mostrar comparativa contra `EqLA₁₀` actual sin sustituirla.
- [x] Marcadores 3D de fugas (puntos/chips discretos por área) con capa conmutable.
- [x] Incluir ventanas y fugas en importación/exportación JSON, reporte de ficha y `doc/DATOS_Y_PERSISTENCIA.md`.
- [x] `./deploy.sh` del segmento. **Criterio:** altas/bajas/ediciones quedan saneadas y persistidas; totales de fugas correctos; nada tapa la puerta.

## Segmento 6 — Recinto: climatización (AirCondition) y PRV

- [x] CRUD de **climatización**: tipo (`split`, `casete`, `precisión`, `in-row`, `otro`), etiqueta, dimensiones, posición X/Z, altura de montaje y rotación; validación dentro de sala; volumen ocupado opcional restado del volumen neto (toggle).
- [x] Render 3D de equipos HVAC (cajas/volúmenes simples con material y etiqueta CSS2D), capa conmutable y liberación en `dispose()`.
- [x] CRUD de **PRV**: cantidad, área unitaria (`cm²`) o total, ubicación (pared/techo, offset), presión de apertura (`Pa`); render de rejilla/compuerta con etiqueta.
- [x] Integración con screening: comparar área PRV instalada contra `requiredVentArea125Cm2` / `additionalPrvCm2` de `computeVentingEstimate` y mostrar déficit/superávit como referencia educativa (sin `PASS/FAIL`).
- [x] Volúmenes y reportes: sumar ocupación HVAC si está activa; añadir PRV y equipos a ficha/JSON; documentar en `doc/MODELOS_Y_FORMULAS.md` y `doc/ARQUITECTURA.md`.
- [x] `./deploy.sh` del segmento. **Criterio:** configuraciones persisten e importan; screening de PRV reacciona a los datos; sin regresiones en simulación de gas/airflow.

## Segmento 7 — Configuración completa, ayuda y pulido final

- [x] Sección **Ayuda** en Configuración: activar tooltips (`showTooltips`), mostrar pistas de atajos en el visor (`showShortcutHints`), mostrar ayuda inicial de atajos (`showWelcomeHelp` con tarjeta de bienvenida) y botón "Ver todos los atajos".
- [x] Sección **Teclado**: lista de atajos con enable/disable por grupo (`disabledGroups`) y editor de teclas (captura de tecla, detectar conflictos con otros atajos activos, restaurar tecla o todos por defecto); bindings persistidos en `AppPreferences.keyboard` y usados por `useGlobalShortcuts`.
- [x] Sección **Apariencia**: capas de cielo falso, piso falso, ventanas, fugas, HVAC y PRV junto a las existentes (cotas, grilla, boquillas) y opacidad de acristalamiento.
- [x] Pulido responsive/accesibilidad: `Modal` enfoca el diálogo, atrapa `Tab`/`Shift+Tab`, cierra con `Esc` y restaura el foco; `aria-label` en controles icónicos; sin overflow horizontal en 280×653, 390×844 y escritorio.
- [x] Actualizar `README.md`, `doc/*` y `AGENTS.md`; checklist marcado con todos los segmentos.
- [x] `./deploy.sh "docs: ..."` final y confirmar URL publicada.

---

## Mapa rápido de archivos a tocar por segmento

| Archivo | Segmentos | Motivo |
| --- | --- | --- |
| `src/types/rackvol.ts` | 0–7 | Tipos, defaults y versionado |
| `src/db/rackvolDb.ts` | 0–7 | Sanitización/migración v4 |
| `src/utils/roomFeatures.ts` (nuevo) | 0, 4–6 | Agregados de plenums, fugas, PRV |
| `src/utils/shortcuts.ts` / hook (nuevo) | 0, 2, 3, 7 | Catálogo y gestión de teclado |
| `src/utils/rackLayout.ts` | 3 | Snap, nudge, validación de colisiones |
| `src/scene/builders/roomStructure.ts` (nuevo) | 4–6 | Cielo falso, piso falso, ventanas, HVAC, PRV, fugas |
| `src/scene/RackVolScene.ts` | 4–6 | Firmas de features + rebuild selectivo |
| `src/components/modals/RoomModal.tsx` | 4–6 | Pestañas y CRUD del recinto |
| `src/components/modals/SettingsModal.tsx` | 1, 3, 7 | Secciones de configuración |
| `src/components/TelemetryDock.tsx` | 1 | Métricas visibles configurables |
| `src/components/Viewport3D.tsx` | 2–3 | Guías/HUD y acciones de cámara |
| `src/App.tsx` | 1–7 | Estado, persistencia, atajos globales, datos derivados |
| `src/utils/calculations.ts` | 4–6 | Reportes y volúmenes ampliados |
| `README.md`, `doc/*`, `AGENTS.md` | 7 | Documentación final |

## Orden recomendado y dependencias

1. **S0** → sin UI, desbloquea todo el esquema.
2. **S1** → quick win visible (panel configurable) y crea el shell de Configuración.
3. **S2** → teclado base y ayuda; base para S3.
4. **S3** → ayudas de posicionamiento sobre el gestor de teclado y preferencias.
5. **S4** → estructura del recinto (mayor impacto visual y de cálculos).
6. **S5** → ventanas y fugas.
7. **S6** → climatización y PRV (cierra dominio).
8. **S7** → personalización completa, ayuda y pulido/documentación.

Cada segmento puede dividirse en entregas más pequeñas si su build/verificación se vuelve riesgoso; siempre se cierra con `./deploy.sh`.
