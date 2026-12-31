# Escena 3D (Three.js) y Motor de Ordenamiento de Racks

## 1. Sistema de coordenadas y convenciones

- **`+X`:** Ancho del recinto (`[0, room.width]`, Oeste `X=0` → Este `X=W`).
- **`+Y`:** Alto vertical (`[0, room.height]`, piso en `Y=0`).
- **`+Z`:** Largo del recinto (`[0, room.length]`, Norte `Z=0` → Sur `Z=L`).
- **Origen visual `(0, 0, 0)`:** esquina Nor-Oeste con ejes `X` (rojo), `Y` (verde), `Z` (azul) y badges CSS2D.
- **Rotación de racks (`rotation` en grados alrededor de `+Y`):**
  - El frente del rack (`+Z` local, indicado con franja cian LED y triángulo en el techo) rota exactamente como `THREE.Object3D.rotation.y = degToRad(rotation)`:
    - Eje local X → `(cos θ, 0, -sin θ)`
    - Eje local Z → `(sin θ, 0, cos θ)`
  - **`getAxes()` en `rackLayout.ts` replica exactamente esta convención** para que el SAT coincida al milímetro con el renderizado 3D.

---

## 2. Componentes de la escena (`src/scene/`)

### `RackVolScene.ts`
- **Renderers:** `WebGLRenderer` (ACESFilmicToneMapping, `PCFShadowMap`, pixelRatio `<= 2`) + `CSS2DRenderer` en capa superpuesta `pointer-events: none`.
- **Entorno e iluminación:** `PMREMGenerator` + `RoomEnvironment`, `HemisphereLight`, `DirectionalLight` principal con sombras (`2048×2048`, frustum dinámico al tamaño del recinto) y `rimLight` trasera.
- **Paredes acristaladas:** opacidad adaptativa (`updateAdaptiveWallOpacity`) según la posición de la cámara (las paredes más cercanas al observador se vuelven más transparentes), multiplicada por `preferences.glassOpacityScale`. Vano real recortado en la pared donde está la puerta.
- **Altura protegida:** shader vertical perimetral esmeralda (`protectedBandMat`), plano horizontal semitransparente y borde discontinuo `LineDashedMaterial` a `y = Hp`, con 4 escuadras en esquinas.
- **Red de descarga:** colector transversal + ramales + bajadas + boquillas de latón (`nozzlesGroup`), conmutables con `preferences.showNozzles`.
- **Optimización:** reconstruye el recinto solo cuando cambia `roomSig` (dimensiones/puerta). Los racks se reconstruyen individualmente solo si cambia `getRackSignature()` (`label|w|d|h|isTallest|isWarning`).
- **Interacción de puntero:**
  - Si entra un segundo dedo (pinch-zoom móvil), se cancela el arrastre y se devuelve el control a `OrbitControls`.
  - Arrastrar rack `>= 6 px` lo mueve sobre el plano `Y=0` usando `resolveRackDragPosition()` con snap `0.05 m` y halo rojo si queda bloqueado.
  - Clic corto `< 6 px` sobre un rack abre `RackEditModal`; sobre la puerta abre `DoorModal`; sobre el fondo deselecciona.

### `textures.ts`
Generación 100 % procedural sin assets externos (esencial para `vite-plugin-singlefile` y funcionamiento offline):
- `createRaisedFloorTextures`: 2×2 baldosas de `0.60 m` (repetición `W/1.2 × L/1.2`) con `map`, `bumpMap` y `roughnessMap`.
- `createRackSharedTextures`: frente con servidores 1U/2U/4U, malla y LEDs (`frontEmissive`), posterior, lateral y techo.
- `createRackBadgeTexture`: placa identificadora en techo (blanca normal, ámbar más alto, roja si supera `Hp`).
- `createBlowerClothTextures`: tela alumínica roja ripstop con pliegues hacia la boca del ventilador, bordes plateados, ventana y emblema `FAN TEST`.
- `createMistPuffTexture` y `createSoftShadowTexture`.

### `builders/blowerDoor.ts`
- Marco exterior, bastidor telescópico de aluminio, travesaño horizontal, tela roja (`ShapeGeometry` con `hole.absarc` real y UVs normalizados `[0,1]`).
- Ventilador amarillo calibrado (`LatheGeometry` acampanada, junta negra, collarín, 7 aspas inclinadas, rejillas concéntricas, manómetro digital y 2 mangueras `TubeGeometry`).
- `+Z` local siempre apunta hacia el **exterior** del recinto; devuelve `fanWorldPos` y `fanOutNormal` para orientar `AirflowSimulation`.
- El rotor gira más rápido (`15.5 rad/s` vs `7.5 rad/s`) e invierte dirección en `depressurize` vs `pressurize`.

### `builders/annotations.ts`
- Ejes `X, Y, Z`, cotas `Ancho X`, `Largo Z`, `Alto Y`, `H. prot.` y `Máx. R-XX`.
- Los puntos cardinales (`N, S, E, O`) se ubican en un anillo exterior bien alejado (`max(halfDiag + 4.6, max(W,L)*0.5 + H*1.55 + 1.0)`) y usan **`THREE.Sprite` con `depthTest: true`** (en vez de `CSS2DObject`) para que jamás obstruyan la manipulación ni floten encima del modelo.

### `builders/inertGasSim.ts`
- 3 fases: descarga desde boquillas (`getDescendEnd() = clamp(dischargeTimeSec / 18, 0.8, 5.0)` s), retención (`4.4 s`) y disipación (`3.4 s`).
- Escala de color por `accentColor` del agente activo y escala de opacidad separada para halocarbonos (`4–16%`, ref `8`) vs inertes (`34–52%`, ref `44`).
- En `holdModel === 'continuous'`, oculta el plano de interfase superior y llena todo el recinto con neblina uniforme; en `sharp`/`wide`, asienta la interfase en `Hp`.

### `builders/airflowSim.ts`
- `pressurize` (`+Pa`): cian/ámbar; pluma hacia el interior (`-fanOut`), partículas y flechas hacia las juntas.
- `depressurize` (`-Pa`): violeta/rojo; pluma de extracción hacia el exterior (`+fanOut`), infiltración entrante hacia el ventilador.
- Intensidad animada proporcional a `targetPressurePa` y `sqrt(elaCm2 / 260)`.
- **Anillos de fuga escalados según `F` (`lowerLeakageFraction`):** diferencia visualmente la proporción inferior vs superior (`isLower = pos.y < H * 0.4`).

---

## 3. Motor de colisiones y 11 modalidades de ordenamiento (`src/utils/rackLayout.ts`)

- **Detección exacta:** Teorema del Eje Separador (**SAT**) en 2D para rectángulos orientados (`doRectsCollide`), con márgenes `WALL_MARGIN = 0.08 m`, `MIN_RACK_GAP = 0.04 m` y `DOOR_WALL_PADDING = 0.2 m`.
- **Degradación elegante en `arrangeRacks()`:**
  - Prueba escalas progresivas `scales = [1, 0.72, 0.48, 0.25, 0.08]`.
  - Prueba profundidades de despeje de puerta `[0.65, 0.35, 0]` (si `respectDoor === true`).
  - Valida siempre el resultado con `verifyNoCollisions(result, room)`.
  - Si una modalidad no cabe ni al mínimo, aplica respaldo de filas compactas y devuelve `relaxed: true` con mensaje explicativo.

| `LayoutMode` | Función | Descripción |
| --- | --- | --- |
| `rows` | `tryArrangeRows` | Filas a lo largo de `X` con rotación alternada `0° / 180°` e intento de centrado. |
| `columns` | `tryArrangeColumns` | Columnas a lo largo de `Z` con rotación `90° / 270°` e intento de centrado. |
| `grid` | `tryArrangeGrid` | Cuadrícula uniforme izquierda→derecha (`+X`) y arriba→abajo (`+Z`) desde `(margin, margin)`. |
| `random` | `tryArrangeRandom` | Ordena por área descendente, hasta 14 reinicios × 220 intentos por rack, ángulos `{0,90,180,270}`. |
| `perimeter` | `tryArrangePerimeter` | Recorrido horario Norte (`0°`) → Este (`270°`) → Sur (`180°`) → Oeste (`90°`), frente al centro. |
| `spine` | `tryArrangeSpine` | Parejas de filas espalda contra espalda (`180°` y `0°`) con pasillos anchos entre pares. |
| `staggered` | `tryArrangeStaggered` | Parte de `tryArrangeRows` y desplaza filas impares `±min(pitch*0.5, 0.42)`. |
| `diagonal` | `tryArrangeDiagonal` | Malla inclinada `diagonalAngleDeg` (`±30°/±45°`), prueba columnas óptimas y 9 desplazamientos de centrado. |
| `islands` | `tryArrangeIslands` | Clústeres de `islandSize` racks (4–9, con fallback automático `[4,5,6,8,9]`) con pasillos perimetrales. |
| `central-aisle` | `tryArrangeCentralAisle` | Dos líneas enfrentadas frente a un pasillo central despejado (reparto alterno por lado); prueba pasillo en eje Z (`90°`/`270°`) y luego en eje X (`0°`/`180°`). |
| `compact` | `tryArrangeCompact` | Compara grilla apretada a `0°` vs `90°` y elige la de menor profundidad ocupada. |

### 3.1 Edición 3D de objetos (`objectGeometry.ts`)

- **Huellas exactas en mundo (`getObjectWorldFootprint`):** `box` → un rectángulo orientado; `l-shape` → dos rectángulos (brazos de la L, `getObjectFootprintRects`); `cylinder` → círculo de radio `min(width, depth) / 2`. La rotación sigue la misma convención que `getAxes()` (`rotation.y = degToRad(rotation)` en Three.js).
- **Colisiones (`doFootprintShapesCollide`):** SAT rect-rect reutilizando `doRectsCollide`, rect-círculo por proyección al eje local del rectángulo y círculo-círculo por distancia entre centros; separación `OBJECT_MIN_GAP = 0.04 m` y margen de pared `OBJECT_WALL_MARGIN = 0.04 m`.
- **Franja vertical:** dos objetos/racks solo colisionan si sus rangos `[elevation, elevation + height]` se solapan; así un monitor con `elevation = 0.75` puede apoyarse sobre un escritorio de `height = 0.75`.
- **Arrastre (`resolveObjectDragPosition`):** snap configurable (`snapStepM`, desactivable con `Alt`), recorte a paredes (`clampRectToRoom`), deslizamiento independiente en X/Z si el destino choca y acercamiento binario al borde del obstáculo para no penetrarlo; devuelve `blocked` para el HUD.
- **Guías (`computeObjectPlacementGuides`):** reutiliza `computeRectPlacementGuides` (centro de sala, paredes y bordes de otros objetos/racks) con imán suave solo si la posición sigue siendo válida.
- **Selección en escena:** clic corto selecciona (sin abrir modal), doble clic o `Enter` abre `ObjectEditModal`; `setHighlight` pinta marco de aristas y huella en azul (seleccionado), celeste (hover) o rojo (bloqueado por colisión). Un segundo dedo en móvil cancela el arrastre y devuelve el control a `OrbitControls`.

## Puerta con piso o cielo falso

`fitDoorToRoom()` (`src/utils/roomFeatures.ts`) deriva la puerta visible: el umbral sube al piso terminado y el alto se acorta para dejar 5 cm bajo el cielo falso o la losa. `state.door.height` conserva el alto configurado, medido desde el piso terminado, y se recupera al quitar las capas. La escena, los reportes y el despeje de ventanas y fugas usan la puerta ajustada; `DoorModal` edita la configurada. Con piso falso, `buildBlowerDoor()` agrega una tarima exterior, y bajo 1,5 m de vano comprime el equipo en altura.
