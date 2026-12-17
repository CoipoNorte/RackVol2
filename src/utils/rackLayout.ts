import {
  DoorConfig,
  LayoutMode,
  LayoutOptions,
  RackDimensions,
  RackItem,
  RoomConfig,
} from '../types/rackvol';
import { roundTo } from './calculations';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Rect2D {
  x: number; // center x
  z: number; // center z
  width: number;
  depth: number;
  rotation: number; // degrees around Y
}

export const WALL_MARGIN = 0.08;
export const MIN_RACK_GAP = 0.04;
export const DOOR_WALL_PADDING = 0.2;

export function normalizeAngle(deg: number): number {
  const m = ((deg % 360) + 360) % 360;
  return Math.round(m * 10) / 10;
}

export function getWallLength(wall: DoorConfig['wall'], room: RoomConfig): number {
  return wall === 'north' || wall === 'south' ? room.width : room.length;
}

export function clampDoorToRoom(door: DoorConfig, room: RoomConfig): DoorConfig {
  const wallLen = getWallLength(door.wall, room);
  const maxDoorW = Math.max(0.65, Math.min(1.8, wallLen - DOOR_WALL_PADDING * 2));
  const width = roundTo(Math.max(0.65, Math.min(door.width, maxDoorW)), 2);
  const maxDoorH = Math.max(1.5, Math.min(2.6, room.height - 0.14));
  const height = roundTo(Math.max(1.5, Math.min(door.height, maxDoorH)), 2);
  const maxOffset = Math.max(0, (wallLen - width) / 2 - DOOR_WALL_PADDING);
  const offset = roundTo(Math.max(-maxOffset, Math.min(maxOffset, door.offset)), 2);
  return { ...door, width, height, offset };
}

export function getDoorMaxOffset(door: DoorConfig, room: RoomConfig): number {
  const wallLen = getWallLength(door.wall, room);
  return Math.max(0, roundTo((wallLen - door.width) / 2 - DOOR_WALL_PADDING, 2));
}

/**
 * Devuelve el rectángulo de despeje interior frente a la puerta del Fan Test.
 */
export function getDoorClearanceRect(
  door: DoorConfig,
  room: RoomConfig,
  clearanceDepth = 0.65
): Rect2D {
  const d = clampDoorToRoom(door, room);
  const halfDepth = clearanceDepth / 2;
  const padW = d.width + 0.14;
  switch (d.wall) {
    case 'north':
      return { x: room.width / 2 + d.offset, z: halfDepth, width: padW, depth: clearanceDepth, rotation: 0 };
    case 'south':
      return {
        x: room.width / 2 + d.offset,
        z: room.length - halfDepth,
        width: padW,
        depth: clearanceDepth,
        rotation: 0,
      };
    case 'west':
      return { x: halfDepth, z: room.length / 2 + d.offset, width: clearanceDepth, depth: padW, rotation: 0 };
    case 'east':
      return {
        x: room.width - halfDepth,
        z: room.length / 2 + d.offset,
        width: clearanceDepth,
        depth: padW,
        rotation: 0,
      };
  }
}

/**
 * Ejes locales (X, Z) en el plano horizontal coincidentes con Three.js rotation.y = degToRad(rotation).
 */
function getAxes(rotationDeg: number): [Vec2, Vec2] {
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  // En Three.js, rotar (1,0,0) alrededor de +Y da (cos, 0, -sin); rotar (0,0,1) da (sin, 0, cos)
  return [
    { x: c, z: -s },
    { x: s, z: c },
  ];
}

export function getRectAABBHalfExtents(rect: Pick<Rect2D, 'width' | 'depth' | 'rotation'>): Vec2 {
  const rad = (rect.rotation * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const hw = rect.width / 2;
  const hd = rect.depth / 2;
  return {
    x: hw * c + hd * s,
    z: hw * s + hd * c,
  };
}

export function getRectCorners(rect: Rect2D): Vec2[] {
  const [ax, az] = getAxes(rect.rotation);
  const hw = rect.width / 2;
  const hd = rect.depth / 2;
  return [
    { x: rect.x - ax.x * hw - az.x * hd, z: rect.z - ax.z * hw - az.z * hd },
    { x: rect.x + ax.x * hw - az.x * hd, z: rect.z + ax.z * hw - az.z * hd },
    { x: rect.x + ax.x * hw + az.x * hd, z: rect.z + ax.z * hw + az.z * hd },
    { x: rect.x - ax.x * hw + az.x * hd, z: rect.z - ax.z * hw + az.z * hd },
  ];
}

/**
 * Detección exacta de colisión 2D mediante Teorema del Eje Separador (SAT) con margen `gap`.
 */
export function doRectsCollide(a: Rect2D, b: Rect2D, gap = MIN_RACK_GAP): boolean {
  const halfGap = Math.max(0, gap) * 0.5;
  const aHw = a.width * 0.5 + halfGap;
  const aHd = a.depth * 0.5 + halfGap;
  const bHw = b.width * 0.5 + halfGap;
  const bHd = b.depth * 0.5 + halfGap;

  const [aUx, aUz] = getAxes(a.rotation);
  const [bUx, bUz] = getAxes(b.rotation);
  const dx = b.x - a.x;
  const dz = b.z - a.z;

  const axes = [aUx, aUz, bUx, bUz];
  const eps = 1e-5;

  for (const axis of axes) {
    const dist = Math.abs(dx * axis.x + dz * axis.z);
    const projA =
      aHw * Math.abs(aUx.x * axis.x + aUx.z * axis.z) +
      aHd * Math.abs(aUz.x * axis.x + aUz.z * axis.z);
    const projB =
      bHw * Math.abs(bUx.x * axis.x + bUx.z * axis.z) +
      bHd * Math.abs(bUz.x * axis.x + bUz.z * axis.z);
    if (dist >= projA + projB - eps) {
      return false;
    }
  }
  return true;
}

export function isRectInsideRoom(rect: Rect2D, room: RoomConfig, margin = WALL_MARGIN): boolean {
  const half = getRectAABBHalfExtents(rect);
  const eps = 1e-5;
  return (
    rect.x - half.x >= margin - eps &&
    rect.x + half.x <= room.width - margin + eps &&
    rect.z - half.z >= margin - eps &&
    rect.z + half.z <= room.length - margin + eps
  );
}

export function clampRectToRoom(rect: Rect2D, room: RoomConfig, margin = WALL_MARGIN): Vec2 {
  const half = getRectAABBHalfExtents(rect);
  const minX = margin + half.x;
  const maxX = room.width - margin - half.x;
  const minZ = margin + half.z;
  const maxZ = room.length - margin - half.z;
  return {
    x: minX > maxX ? room.width / 2 : Math.max(minX, Math.min(maxX, rect.x)),
    z: minZ > maxZ ? room.length / 2 : Math.max(minZ, Math.min(maxZ, rect.z)),
  };
}

export function hasAnyCollision(
  candidate: Rect2D,
  others: Rect2D[],
  gap = MIN_RACK_GAP,
  doorRect?: Rect2D | null
): boolean {
  if (doorRect && doRectsCollide(candidate, doorRect, 0)) {
    return true;
  }
  for (const other of others) {
    if (doRectsCollide(candidate, other, gap)) {
      return true;
    }
  }
  return false;
}

/**
 * Resuelve el arrastre interactivo de un rack manteniendo siempre posición válida sin colisiones,
 * deslizando suavemente por el eje libre cuando toca otro rack.
 */
export function resolveRackDragPosition(
  rack: RackItem,
  desiredX: number,
  desiredZ: number,
  lastValid: Vec2,
  allRacks: RackItem[],
  room: RoomConfig,
  snap = 0.05
): { pos: Vec2; blocked: boolean } {
  const others = allRacks.filter((r) => r.id !== rack.id);
  const snappedX = snap > 0 ? Math.round(desiredX / snap) * snap : desiredX;
  const snappedZ = snap > 0 ? Math.round(desiredZ / snap) * snap : desiredZ;

  const clamped = clampRectToRoom({ ...rack, x: snappedX, z: snappedZ }, room, WALL_MARGIN);
  const isValid = (x: number, z: number) => {
    const c = { ...rack, x, z };
    return isRectInsideRoom(c, room, WALL_MARGIN) && !hasAnyCollision(c, others, MIN_RACK_GAP);
  };

  if (isValid(clamped.x, clamped.z)) {
    return { pos: { x: roundTo(clamped.x, 2), z: roundTo(clamped.z, 2) }, blocked: false };
  }

  // Probar deslizamiento independiente en X y en Z
  const tryX = clampRectToRoom({ ...rack, x: clamped.x, z: lastValid.z }, room, WALL_MARGIN);
  const okX = isValid(tryX.x, tryX.z);
  const tryZ = clampRectToRoom({ ...rack, x: lastValid.x, z: clamped.z }, room, WALL_MARGIN);
  const okZ = isValid(tryZ.x, tryZ.z);

  if (okX && okZ) {
    const dx = Math.abs(tryX.x - lastValid.x);
    const dz = Math.abs(tryZ.z - lastValid.z);
    const pick = dx >= dz ? tryX : tryZ;
    return { pos: { x: roundTo(pick.x, 2), z: roundTo(pick.z, 2) }, blocked: true };
  }
  if (okX) return { pos: { x: roundTo(tryX.x, 2), z: roundTo(tryX.z, 2) }, blocked: true };
  if (okZ) return { pos: { x: roundTo(tryZ.x, 2), z: roundTo(tryZ.z, 2) }, blocked: true };

  // Búsqueda binaria corta hacia el punto deseado para acercarse al borde sin solapar
  let best = lastValid;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) * 0.5;
    const mx = lastValid.x + (clamped.x - lastValid.x) * mid;
    const mz = lastValid.z + (clamped.z - lastValid.z) * mid;
    if (isValid(mx, mz)) {
      best = { x: mx, z: mz };
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return { pos: { x: roundTo(best.x, 2), z: roundTo(best.z, 2) }, blocked: true };
}

/**
 * Encuentra una posición libre para un nuevo rack dentro del recinto sin colisiones.
 */
export function findFreeRackSpot(
  dims: RackDimensions,
  existing: RackItem[],
  room: RoomConfig,
  door?: DoorConfig,
  preferredRotation = 0
): { x: number; z: number; rotation: number } | null {
  const rotations = [normalizeAngle(preferredRotation), normalizeAngle(preferredRotation + 90)];
  const passes: Array<{ margin: number; gap: number; doorDepth: number; step: number }> = [
    { margin: 0.45, gap: 0.16, doorDepth: 0.65, step: 0.15 },
    { margin: 0.25, gap: 0.1, doorDepth: 0.45, step: 0.12 },
    { margin: WALL_MARGIN, gap: MIN_RACK_GAP, doorDepth: 0.25, step: 0.1 },
    { margin: WALL_MARGIN, gap: MIN_RACK_GAP, doorDepth: 0, step: 0.08 },
  ];

  for (const pass of passes) {
    const doorRect = door && pass.doorDepth > 0 ? getDoorClearanceRect(door, room, pass.doorDepth) : null;
    for (const rotation of rotations) {
      const half = getRectAABBHalfExtents({ width: dims.width, depth: dims.depth, rotation });
      const minX = pass.margin + half.x;
      const maxX = room.width - pass.margin - half.x;
      const minZ = pass.margin + half.z;
      const maxZ = room.length - pass.margin - half.z;
      if (minX > maxX || minZ > maxZ) continue;

      // Si no hay racks, colocar ordenadamente cerca del centro
      if (existing.length === 0) {
        const cx = roundTo(room.width / 2, 2);
        const cz = roundTo(room.length / 2, 2);
        const centerCand: Rect2D = { x: cx, z: cz, width: dims.width, depth: dims.depth, rotation };
        if (isRectInsideRoom(centerCand, room, pass.margin) && !hasAnyCollision(centerCand, existing, pass.gap, doorRect)) {
          return { x: cx, z: cz, rotation };
        }
      }

      // Escaneo limpio de izquierda a derecha y de arriba abajo
      for (let z = minZ; z <= maxZ + 1e-4; z += pass.step) {
        const cz = Math.min(z, maxZ);
        for (let x = minX; x <= maxX + 1e-4; x += pass.step) {
          const cx = Math.min(x, maxX);
          const cand: Rect2D = { x: cx, z: cz, width: dims.width, depth: dims.depth, rotation };
          if (!hasAnyCollision(cand, existing, pass.gap, doorRect)) {
            return { x: roundTo(cx, 2), z: roundTo(cz, 2), rotation };
          }
        }
      }
    }
  }
  return null;
}

/**
 * Intenta colocar un rack modificado (tamaño, rotación o posición) en su sitio o con un leve ajuste cercano.
 */
export function findNearestValidPlacement(
  candidate: RackItem,
  others: RackItem[],
  room: RoomConfig
): { rack: RackItem; nudged: boolean } | null {
  const half = getRectAABBHalfExtents(candidate);
  if (half.x * 2 > room.width - WALL_MARGIN * 2 || half.z * 2 > room.length - WALL_MARGIN * 2) {
    return null;
  }

  const clamped = clampRectToRoom(candidate, room, WALL_MARGIN);
  const base: RackItem = { ...candidate, x: roundTo(clamped.x, 2), z: roundTo(clamped.z, 2) };
  const movedByClamp = Math.hypot(base.x - candidate.x, base.z - candidate.z) > 0.015;

  if (!hasAnyCollision(base, others, MIN_RACK_GAP)) {
    return { rack: base, nudged: movedByClamp };
  }

  // Búsqueda radial en espiral corta alrededor de la posición objetivo
  const maxRadius = Math.max(room.width, room.length);
  for (let r = 0.08; r <= maxRadius; r += 0.08) {
    const steps = Math.max(12, Math.ceil((2 * Math.PI * r) / 0.14));
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      const tx = base.x + Math.cos(angle) * r;
      const tz = base.z + Math.sin(angle) * r;
      const test: RackItem = { ...base, x: roundTo(tx, 2), z: roundTo(tz, 2) };
      if (isRectInsideRoom(test, room, WALL_MARGIN) && !hasAnyCollision(test, others, MIN_RACK_GAP)) {
        return { rack: test, nudged: true };
      }
    }
  }
  return null;
}

export interface ArrangeResult {
  racks: RackItem[];
  success: boolean;
  relaxed: boolean;
  message: string;
}

function tryArrangeRows(
  racks: RackItem[],
  room: RoomConfig,
  gap: number,
  aisle: number,
  margin: number,
  doorRect: Rect2D | null
): RackItem[] | null {
  const placed: RackItem[] = [];
  const usableW = room.width - margin * 2;
  if (usableW <= 0) return null;

  // Agrupar en filas horizontales (eje X) con rotación 0° / 180° alternada (pasillo frío/caliente)
  let cursorZ = margin;
  let idx = 0;
  let rowIndex = 0;

  while (idx < racks.length) {
    const rowItems: RackItem[] = [];
    let rowW = 0;
    let rowMaxD = 0;
    let cursorX = margin;
    const rotation = rowIndex % 2 === 0 ? 0 : 180;

    // Construir una fila respetando despeje de puerta
    const rowPlaced: RackItem[] = [];
    let tempIdx = idx;
    while (tempIdx < racks.length) {
      const r = racks[tempIdx];
      if (r.width > usableW + 1e-4) return null;
      const nextMaxD = Math.max(rowMaxD, r.depth);
      const testZ = cursorZ + nextMaxD / 2;
      if (cursorZ + nextMaxD > room.length - margin + 1e-4) {
        return null;
      }

      // Avanzar X si choca con la puerta
      let xLeft = cursorX;
      let fitsHere = false;
      while (xLeft + r.width <= room.width - margin + 1e-4) {
        const cand: RackItem = {
          ...r,
          x: xLeft + r.width / 2,
          z: testZ,
          rotation,
        };
        if (!hasAnyCollision(cand, [...placed, ...rowPlaced], Math.min(gap, MIN_RACK_GAP), doorRect)) {
          fitsHere = true;
          break;
        }
        xLeft += 0.08;
      }

      if (!fitsHere) break;

      const item: RackItem = { ...r, x: xLeft + r.width / 2, z: testZ, rotation };
      rowPlaced.push(item);
      rowItems.push(r);
      rowMaxD = nextMaxD;
      cursorX = xLeft + r.width + gap;
      rowW = cursorX - gap - margin;
      tempIdx++;
    }

    if (rowPlaced.length === 0) {
      // Puede que la puerta bloquee esta franja Z; avanzar un poco
      cursorZ += 0.16;
      if (cursorZ > room.length - margin) return null;
      continue;
    }

    // Alinear todos los racks de la fila al mismo centro Z y centrar la fila en X si no choca con la puerta
    const centerZ = cursorZ + rowMaxD / 2;
    const minLeft = Math.min(...rowPlaced.map((p) => p.x - p.width / 2));
    const maxRight = Math.max(...rowPlaced.map((p) => p.x + p.width / 2));
    const span = maxRight - minLeft;
    const shiftX = (room.width - span) / 2 - minLeft;

    const centered = rowPlaced.map((p) => ({
      ...p,
      x: roundTo(p.x + shiftX, 2),
      z: roundTo(centerZ, 2),
    }));
    const canCenter =
      rowW > 0 &&
      centered.every(
        (c) =>
          isRectInsideRoom(c, room, margin) &&
          !hasAnyCollision(c, placed, MIN_RACK_GAP, doorRect)
      );

    const finalRow = canCenter
      ? centered
      : rowPlaced.map((p) => ({ ...p, x: roundTo(p.x, 2), z: roundTo(centerZ, 2) }));

    // Verificar seguridad final de la fila
    for (const c of finalRow) {
      if (!isRectInsideRoom(c, room, WALL_MARGIN) || hasAnyCollision(c, placed, MIN_RACK_GAP, doorRect)) {
        return null;
      }
      placed.push(c);
    }

    idx = tempIdx;
    cursorZ += rowMaxD + aisle;
    rowIndex++;
  }

  // Intentar centrar el bloque completo en Z si cabe sin tocar la puerta
  if (placed.length > 0) {
    const minZ = Math.min(...placed.map((p) => p.z - p.depth / 2));
    const maxZ = Math.max(...placed.map((p) => p.z + p.depth / 2));
    const shiftZ = (room.length - (maxZ - minZ)) / 2 - minZ;
    const shifted = placed.map((p) => ({ ...p, z: roundTo(p.z + shiftZ, 2) }));
    if (
      shifted.every(
        (c) => isRectInsideRoom(c, room, margin) && (!doorRect || !doRectsCollide(c, doorRect, 0))
      )
    ) {
      return shifted;
    }
  }

  return placed;
}

function tryArrangeColumns(
  racks: RackItem[],
  room: RoomConfig,
  gap: number,
  aisle: number,
  margin: number,
  doorRect: Rect2D | null
): RackItem[] | null {
  const placed: RackItem[] = [];
  const usableL = room.length - margin * 2;
  if (usableL <= 0) return null;

  let cursorX = margin;
  let idx = 0;
  let colIndex = 0;

  while (idx < racks.length) {
    // Rotados 90° / 270° para que los frentes miren hacia los pasillos verticales (a lo largo de X)
    const rotation = colIndex % 2 === 0 ? 90 : 270;
    let cursorZ = margin;
    let colMaxX = 0;
    const colPlaced: RackItem[] = [];
    let tempIdx = idx;

    while (tempIdx < racks.length) {
      const r = racks[tempIdx];
      // Con rotación 90°, ancho en X = r.depth, largo en Z = r.width
      const extX = r.depth;
      const extZ = r.width;
      if (extZ > usableL + 1e-4) return null;
      const nextMaxX = Math.max(colMaxX, extX);
      if (cursorX + nextMaxX > room.width - margin + 1e-4) return null;
      const testX = cursorX + nextMaxX / 2;

      let zTop = cursorZ;
      let fitsHere = false;
      while (zTop + extZ <= room.length - margin + 1e-4) {
        const cand: RackItem = {
          ...r,
          x: testX,
          z: zTop + extZ / 2,
          rotation,
        };
        if (!hasAnyCollision(cand, [...placed, ...colPlaced], Math.min(gap, MIN_RACK_GAP), doorRect)) {
          fitsHere = true;
          break;
        }
        zTop += 0.08;
      }

      if (!fitsHere) break;

      colPlaced.push({ ...r, x: testX, z: zTop + extZ / 2, rotation });
      colMaxX = nextMaxX;
      cursorZ = zTop + extZ + gap;
      tempIdx++;
    }

    if (colPlaced.length === 0) {
      cursorX += 0.16;
      if (cursorX > room.width - margin) return null;
      continue;
    }

    const centerX = cursorX + colMaxX / 2;
    const minTop = Math.min(...colPlaced.map((p) => p.z - p.width / 2));
    const maxBot = Math.max(...colPlaced.map((p) => p.z + p.width / 2));
    const shiftZ = (room.length - (maxBot - minTop)) / 2 - minTop;

    const centered = colPlaced.map((p) => ({
      ...p,
      x: roundTo(centerX, 2),
      z: roundTo(p.z + shiftZ, 2),
    }));
    const canCenter = centered.every(
      (c) =>
        isRectInsideRoom(c, room, margin) &&
        !hasAnyCollision(c, placed, MIN_RACK_GAP, doorRect)
    );

    const finalCol = canCenter
      ? centered
      : colPlaced.map((p) => ({ ...p, x: roundTo(centerX, 2), z: roundTo(p.z, 2) }));

    for (const c of finalCol) {
      if (!isRectInsideRoom(c, room, WALL_MARGIN) || hasAnyCollision(c, placed, MIN_RACK_GAP, doorRect)) {
        return null;
      }
      placed.push(c);
    }

    idx = tempIdx;
    cursorX += colMaxX + aisle;
    colIndex++;
  }

  // Centrar bloque en X si es posible
  if (placed.length > 0) {
    const minX = Math.min(...placed.map((p) => p.x - p.depth / 2));
    const maxX = Math.max(...placed.map((p) => p.x + p.depth / 2));
    const shiftX = (room.width - (maxX - minX)) / 2 - minX;
    const shifted = placed.map((p) => ({ ...p, x: roundTo(p.x + shiftX, 2) }));
    if (
      shifted.every(
        (c) => isRectInsideRoom(c, room, margin) && (!doorRect || !doRectsCollide(c, doorRect, 0))
      )
    ) {
      return shifted;
    }
  }

  return placed;
}

/**
 * Cuadrícula estilo escritorio: de izquierda a derecha (+X) y de arriba abajo (+Z),
 * comenzando desde la esquina superior izquierda (Norte-Oeste) con celdas uniformes.
 */
function tryArrangeGrid(
  racks: RackItem[],
  room: RoomConfig,
  gapX: number,
  gapZ: number,
  margin: number,
  doorRect: Rect2D | null
): RackItem[] | null {
  const maxW = Math.max(...racks.map((r) => r.width));
  const maxD = Math.max(...racks.map((r) => r.depth));
  const usableW = room.width - margin * 2;
  const usableL = room.length - margin * 2;
  if (maxW > usableW + 1e-4 || maxD > usableL + 1e-4) return null;

  const cols = Math.max(1, Math.floor((usableW + gapX + 1e-4) / (maxW + gapX)));
  const rows = Math.max(1, Math.floor((usableL + gapZ + 1e-4) / (maxD + gapZ)));

  const placed: RackItem[] = [];
  let idx = 0;

  for (let r = 0; r < rows && idx < racks.length; r++) {
    const cellZ = margin + r * (maxD + gapZ) + maxD / 2;
    for (let c = 0; c < cols && idx < racks.length; c++) {
      const cellX = margin + c * (maxW + gapX) + maxW / 2;
      const rack = racks[idx];
      const cand: RackItem = {
        ...rack,
        x: roundTo(cellX, 2),
        z: roundTo(cellZ, 2),
        rotation: 0,
      };
      if (
        isRectInsideRoom(cand, room, WALL_MARGIN) &&
        !hasAnyCollision(cand, placed, MIN_RACK_GAP, doorRect)
      ) {
        placed.push(cand);
        idx++;
      }
    }
  }

  return idx === racks.length ? placed : null;
}

/**
 * Dispersión aleatoria garantizando estrictamente cero colisiones entre racks.
 */
function tryArrangeRandom(
  racks: RackItem[],
  room: RoomConfig,
  minGap: number,
  margin: number,
  doorRect: Rect2D | null
): RackItem[] | null {
  // Ordenar por área descendente para maximizar tasa de éxito en salas densas
  const ordered = [...racks].sort((a, b) => b.width * b.depth - a.width * a.depth);
  const angles = [0, 90, 180, 270];

  for (let restart = 0; restart < 14; restart++) {
    const placed: RackItem[] = [];
    let allOk = true;

    for (const rack of ordered) {
      let found: RackItem | null = null;
      for (let attempt = 0; attempt < 220; attempt++) {
        const rotation = angles[Math.floor(Math.random() * angles.length)];
        const half = getRectAABBHalfExtents({ width: rack.width, depth: rack.depth, rotation });
        const minX = margin + half.x;
        const maxX = room.width - margin - half.x;
        const minZ = margin + half.z;
        const maxZ = room.length - margin - half.z;
        if (minX > maxX || minZ > maxZ) continue;

        const x = roundTo(minX + Math.random() * (maxX - minX), 2);
        const z = roundTo(minZ + Math.random() * (maxZ - minZ), 2);
        const cand: RackItem = { ...rack, x, z, rotation };
        if (isRectInsideRoom(cand, room, WALL_MARGIN) && !hasAnyCollision(cand, placed, minGap, doorRect)) {
          found = cand;
          break;
        }
      }

      if (!found) {
        allOk = false;
        break;
      }
      placed.push(found);
    }

    if (allOk) {
      // Restaurar el orden original del listado por ID
      const byId = new Map(placed.map((p) => [p.id, p]));
      return racks.map((r) => byId.get(r.id)!);
    }
  }

  return null;
}

export function verifyNoCollisions(racks: RackItem[], room: RoomConfig): boolean {
  for (let i = 0; i < racks.length; i++) {
    if (!isRectInsideRoom(racks[i], room, WALL_MARGIN * 0.5)) return false;
    for (let j = i + 1; j < racks.length; j++) {
      if (doRectsCollide(racks[i], racks[j], 0.01)) return false;
    }
  }
  return true;
}

export function arrangeRacks(
  racks: RackItem[],
  mode: LayoutMode,
  room: RoomConfig,
  door: DoorConfig,
  options: LayoutOptions
): ArrangeResult {
  if (racks.length === 0) {
    return { racks, success: true, relaxed: false, message: 'No hay racks para ordenar.' };
  }

  const baseGap = Math.max(MIN_RACK_GAP, options.gap);
  const baseAisle = Math.max(0.2, options.aisle);
  const scales = [1, 0.72, 0.48, 0.25, 0.08];
  const doorModes = options.respectDoor ? [0.65, 0.35, 0] : [0];

  const modeLabel: Record<LayoutMode, string> = {
    rows: 'en filas',
    columns: 'en columnas',
    grid: 'en cuadrícula',
    random: 'con dispersión aleatoria',
  };

  for (const doorDepth of doorModes) {
    const doorRect = doorDepth > 0 ? getDoorClearanceRect(door, room, doorDepth) : null;
    for (let sIdx = 0; sIdx < scales.length; sIdx++) {
      const s = scales[sIdx];
      const gap = Math.max(MIN_RACK_GAP, roundTo(baseGap * s, 2));
      const aisle = Math.max(MIN_RACK_GAP + 0.02, roundTo(baseAisle * s, 2));
      const margin = Math.max(WALL_MARGIN, roundTo(0.42 * s + WALL_MARGIN * (1 - s), 2));

      let result: RackItem[] | null = null;
      if (mode === 'rows') {
        result = tryArrangeRows(racks, room, gap, aisle, margin, doorRect);
      } else if (mode === 'columns') {
        result = tryArrangeColumns(racks, room, gap, aisle, margin, doorRect);
      } else if (mode === 'grid') {
        const gridGapX = Math.max(MIN_RACK_GAP, roundTo(Math.max(baseGap, 0.35) * s, 2));
        const gridGapZ = Math.max(MIN_RACK_GAP, roundTo(Math.max(baseGap, 0.5) * s, 2));
        result = tryArrangeGrid(racks, room, gridGapX, gridGapZ, margin, doorRect);
      } else {
        const randGap = Math.max(MIN_RACK_GAP, roundTo(Math.max(baseGap, 0.35) * s, 2));
        result = tryArrangeRandom(racks, room, randGap, margin, doorRect);
      }

      if (result && verifyNoCollisions(result, room)) {
        const relaxed = sIdx > 0 || (options.respectDoor && doorDepth < 0.65);
        return {
          racks: result,
          success: true,
          relaxed,
          message: relaxed
            ? `Racks ordenados ${modeLabel[mode]} (separación ajustada para evitar colisiones).`
            : `Racks ordenados ${modeLabel[mode]} sin colisiones.`,
        };
      }
    }
  }

  // Respaldo de empaquetado compacto para cuadrícula con tamaños muy heterogéneos
  if (mode === 'grid') {
    const fallback = tryArrangeRows(racks, room, MIN_RACK_GAP, MIN_RACK_GAP + 0.04, WALL_MARGIN, null);
    if (fallback && verifyNoCollisions(fallback, room)) {
      return {
        racks: fallback.map((r) => ({ ...r, rotation: 0 })),
        success: true,
        relaxed: true,
        message: 'Racks ordenados en cuadrícula compacta para ajustarse al recinto sin colisiones.',
      };
    }
  }

  return {
    racks,
    success: false,
    relaxed: false,
    message: 'No hay espacio suficiente en el recinto para aplicar esta distribución sin colisiones.',
  };
}

/**
 * Reacomoda racks que hayan quedado fuera o colisionando tras redimensionar el recinto.
 */
export function fitRacksToRoom(
  racks: RackItem[],
  room: RoomConfig,
  door: DoorConfig
): { racks: RackItem[]; adjustedCount: number; overflowCount: number } {
  const placed: RackItem[] = [];
  let adjustedCount = 0;
  let overflowCount = 0;

  for (const rack of racks) {
    const alreadyOk =
      isRectInsideRoom(rack, room, WALL_MARGIN) && !hasAnyCollision(rack, placed, MIN_RACK_GAP);
    if (alreadyOk) {
      placed.push(rack);
      continue;
    }

    const nearest = findNearestValidPlacement(rack, placed, room);
    if (nearest) {
      placed.push(nearest.rack);
      adjustedCount++;
      continue;
    }

    const free = findFreeRackSpot(rack, placed, room, door, rack.rotation);
    if (free) {
      placed.push({ ...rack, ...free });
      adjustedCount++;
    } else {
      const clamped = clampRectToRoom(rack, room, 0.02);
      placed.push({ ...rack, x: roundTo(clamped.x, 2), z: roundTo(clamped.z, 2) });
      overflowCount++;
    }
  }

  return { racks: placed, adjustedCount, overflowCount };
}
