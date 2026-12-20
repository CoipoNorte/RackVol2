import {
  ObjectFootprint,
  RackItem,
  ROOM_OBJECT_LIMITS,
  RoomConfig,
  RoomObject,
} from '../types/rackvol';
import {
  clampRectToRoom,
  computeRectPlacementGuides,
  doRectsCollide,
  GuideRect,
  PlacementGuideResult,
  Rect2D,
  Vec2,
} from './rackLayout';

/** Margen mínimo respecto a las paredes y separación entre huellas (metros). */
export const OBJECT_WALL_MARGIN = 0.04;
export const OBJECT_MIN_GAP = 0.04;

/** Rectángulo local de huella relativo al centro del objeto (metros). */
export interface LocalFootprintRect {
  cx: number;
  cz: number;
  width: number;
  depth: number;
}

/** Volumen de la caja envolvente completa (m³). */
export function computeBoundingBoxVolume(
  obj: Pick<RoomObject, 'width' | 'depth' | 'height'>
): number {
  return Math.max(0, obj.width) * Math.max(0, obj.depth) * Math.max(0, obj.height);
}

/**
 * Volumen efectivo que desplaza un objeto del recinto (m³).
 * - `none`: no resta volumen (p. ej. objetos decorativos o elevados fuera del volumen protegido).
 * - `solid`: caja envolvente completa.
 * - `preset` / `custom`: valor almacenado editable (`volumeM3`).
 */
export function computeObjectDisplacedVolume(
  obj: Pick<RoomObject, 'volumeMode' | 'volumeM3' | 'width' | 'depth' | 'height'>
): number {
  if (obj.volumeMode === 'none') return 0;
  if (obj.volumeMode === 'solid') return computeBoundingBoxVolume(obj);
  const vol = Number.isFinite(obj.volumeM3) ? obj.volumeM3 : 0;
  return Math.max(0, vol);
}

/**
 * Fracción del volumen del objeto que queda dentro de una altura máxima dada
 * (medida desde el piso terminado). Respeta `elevation` para equipos apoyados
 * sobre escritorios o mesones.
 */
export function objectVolumeWithinHeight(
  obj: Pick<RoomObject, 'volumeMode' | 'volumeM3' | 'width' | 'depth' | 'height' | 'elevation'>,
  maxHeight: number
): number {
  const total = computeObjectDisplacedVolume(obj);
  if (total <= 0 || maxHeight <= 0) return 0;
  const elevation = Number.isFinite(obj.elevation) ? Math.max(0, obj.elevation) : 0;
  const height = Math.max(0, obj.height);
  if (height <= 0) return elevation < maxHeight ? total : 0;
  const top = elevation + height;
  const overlap = Math.max(0, Math.min(top, maxHeight) - elevation);
  const fraction = Math.max(0, Math.min(1, overlap / height));
  return total * fraction;
}

/**
 * Huella local del objeto. Para `l-shape` devuelve dos rectángulos que forman
 * la L dentro de la caja envolvente; para `cylinder` devuelve la caja envolvente
 * (la colisión circular exacta se usará en la edición 3D).
 */
export function getObjectFootprintRects(
  obj: Pick<RoomObject, 'width' | 'depth' | 'footprint'>
): LocalFootprintRect[] {
  const width = Math.max(0, obj.width);
  const depth = Math.max(0, obj.depth);
  if (width <= 0 || depth <= 0) return [];

  const footprint: ObjectFootprint = obj.footprint;
  if (footprint === 'l-shape') {
    const armDepth = depth * 0.4;
    const armWidth = width * 0.4;
    return [
      { cx: 0, cz: -(depth - armDepth) / 2, width, depth: armDepth },
      { cx: -(width - armWidth) / 2, cz: armDepth / 2, width: armWidth, depth: depth - armDepth },
    ];
  }
  return [{ cx: 0, cz: 0, width, depth }];
}

function clampValue(value: number, min: number, max: number, fallback: number): number {
  const n = Number.isFinite(value) ? value : fallback;
  return Math.max(min, Math.min(max, n));
}

/** Semiejes del AABB horizontal de un objeto rotado (metros). */
export function getObjectAabbHalfExtents(
  obj: Pick<RoomObject, 'width' | 'depth' | 'rotation'>
): { x: number; z: number } {
  const rad = (obj.rotation * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const hw = Math.max(0, obj.width) / 2;
  const hd = Math.max(0, obj.depth) / 2;
  return { x: hw * c + hd * s, z: hw * s + hd * c };
}

/**
 * Ajusta un objeto para que quede dentro del recinto y respete los límites:
 * dimensiones, elevación, rotación, posición y volumen efectivo (solid/none).
 */
export function fitObjectToRoom(obj: RoomObject, room: RoomConfig): RoomObject {
  const margin = OBJECT_WALL_MARGIN;
  const maxW = Math.min(
    ROOM_OBJECT_LIMITS.maxDim,
    Math.max(ROOM_OBJECT_LIMITS.minDim, room.width - margin * 2)
  );
  const maxD = Math.min(
    ROOM_OBJECT_LIMITS.maxDim,
    Math.max(ROOM_OBJECT_LIMITS.minDim, room.length - margin * 2)
  );
  const maxH = Math.min(
    ROOM_OBJECT_LIMITS.maxHeight,
    Math.max(ROOM_OBJECT_LIMITS.minHeight, room.height)
  );
  const width = clampValue(obj.width, ROOM_OBJECT_LIMITS.minDim, maxW, 0.6);
  const depth = clampValue(obj.depth, ROOM_OBJECT_LIMITS.minDim, maxD, 0.45);
  const height = clampValue(obj.height, ROOM_OBJECT_LIMITS.minHeight, maxH, 0.75);
  const elevation = clampValue(obj.elevation, 0, Math.max(0, room.height - height), 0);
  const rotationRaw = Number.isFinite(obj.rotation) ? obj.rotation : 0;
  const rotation = Math.round((((rotationRaw % 360) + 360) % 360) * 10) / 10;

  const half = getObjectAabbHalfExtents({ width, depth, rotation });
  const minX = margin + half.x;
  const maxX = room.width - margin - half.x;
  const minZ = margin + half.z;
  const maxZ = room.length - margin - half.z;
  const x = minX > maxX ? room.width / 2 : clampValue(obj.x, minX, maxX, room.width / 2);
  const z = minZ > maxZ ? room.length / 2 : clampValue(obj.z, minZ, maxZ, room.length / 2);

  let volumeM3: number;
  if (obj.volumeMode === 'none') {
    volumeM3 = 0;
  } else if (obj.volumeMode === 'solid') {
    volumeM3 = width * depth * height;
  } else {
    const fallback = obj.volumeMode === 'preset' ? Number.isFinite(obj.volumeM3) ? obj.volumeM3 : 0 : 0;
    volumeM3 = clampValue(
      Number.isFinite(obj.volumeM3) ? obj.volumeM3 : fallback,
      0,
      ROOM_OBJECT_LIMITS.maxVolumeM3,
      fallback
    );
  }

  const next: RoomObject = {
    ...obj,
    width,
    depth,
    height,
    x,
    z,
    rotation,
    elevation,
    volumeM3,
  };
  if (obj.notes) {
    next.notes = obj.notes.slice(0, ROOM_OBJECT_LIMITS.maxNotes);
  } else {
    delete next.notes;
  }
  return next;
}

/**
 * Ajusta todos los objetos al tamaño actual del recinto (p. ej. tras redimensionar
 * la sala o importar un proyecto con dimensiones distintas).
 */
export function fitObjectsToRoom(
  objects: RoomObject[],
  room: RoomConfig
): { objects: RoomObject[]; adjustedCount: number } {
  let adjustedCount = 0;
  const fitted = objects.map((obj) => {
    const next = fitObjectToRoom(obj, room);
    const changed =
      Math.abs(next.width - obj.width) > 1e-4 ||
      Math.abs(next.depth - obj.depth) > 1e-4 ||
      Math.abs(next.height - obj.height) > 1e-4 ||
      Math.abs(next.x - obj.x) > 1e-4 ||
      Math.abs(next.z - obj.z) > 1e-4 ||
      Math.abs(next.elevation - obj.elevation) > 1e-4 ||
      Math.abs(next.rotation - obj.rotation) > 1e-4 ||
      Math.abs(next.volumeM3 - obj.volumeM3) > 1e-4;
    if (changed) adjustedCount += 1;
    return changed ? next : obj;
  });
  return { objects: fitted, adjustedCount };
}

/** Huella 2D en coordenadas de mundo: rectángulo orientado (SAT) o círculo exacto. */
export type FootprintShape =
  | { kind: 'rect'; rect: Rect2D }
  | { kind: 'circle'; x: number; z: number; radius: number };

type FootprintSource = Pick<
  RoomObject,
  'x' | 'z' | 'width' | 'depth' | 'rotation' | 'footprint'
>;

/**
 * Obtiene la huella real del objeto en el plano XZ:
 * - `box`: un rectángulo orientado.
 * - `l-shape`: dos rectángulos orientados (brazos de la L).
 * - `cylinder`: un círculo exacto de radio min(ancho, largo) / 2.
 */
export function getObjectWorldFootprint(obj: FootprintSource): FootprintShape[] {
  const width = Math.max(0, obj.width);
  const depth = Math.max(0, obj.depth);
  if (width <= 0 || depth <= 0) return [];

  if (obj.footprint === 'cylinder') {
    return [{ kind: 'circle', x: obj.x, z: obj.z, radius: Math.min(width, depth) / 2 }];
  }

  const rad = (obj.rotation * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const rects = getObjectFootprintRects({
    width,
    depth,
    footprint: obj.footprint === 'l-shape' ? 'l-shape' : 'box',
  });
  return rects.map((rect) => ({
    kind: 'rect' as const,
    rect: {
      x: obj.x + rect.cx * c + rect.cz * s,
      z: obj.z - rect.cx * s + rect.cz * c,
      width: rect.width,
      depth: rect.depth,
      rotation: obj.rotation,
    },
  }));
}

export function getRackWorldFootprint(rack: Pick<RackItem, 'x' | 'z' | 'width' | 'depth' | 'rotation'>): Rect2D {
  return { x: rack.x, z: rack.z, width: rack.width, depth: rack.depth, rotation: rack.rotation };
}

function circleVsRectCollide(
  circle: { x: number; z: number; radius: number },
  rect: Rect2D,
  gap: number
): boolean {
  const eps = 1e-5;
  const radius = Math.max(0, circle.radius) + Math.max(0, gap) * 0.5;
  const hw = Math.max(0, rect.width) * 0.5 + Math.max(0, gap) * 0.5;
  const hd = Math.max(0, rect.depth) * 0.5 + Math.max(0, gap) * 0.5;
  if (radius <= 0 || hw <= 0 || hd <= 0) return false;
  const rad = (rect.rotation * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dx = circle.x - rect.x;
  const dz = circle.z - rect.z;
  // Proyección del centro sobre los ejes locales del rectángulo (convención Three.js).
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const qx = Math.max(-hw, Math.min(hw, lx));
  const qz = Math.max(-hd, Math.min(hd, lz));
  const ddx = lx - qx;
  const ddz = lz - qz;
  return ddx * ddx + ddz * ddz < radius * radius - eps;
}

/** Colisión entre dos huellas (rect SAT, círculo-rect y círculo-círculo) con separación `gap`. */
export function doFootprintShapesCollide(
  a: FootprintShape,
  b: FootprintShape,
  gap = 0
): boolean {
  const eps = 1e-5;
  const halfGap = Math.max(0, gap) * 0.5;
  if (a.kind === 'rect' && b.kind === 'rect') {
    return doRectsCollide(a.rect, b.rect, gap);
  }
  if (a.kind === 'circle' && b.kind === 'rect') {
    return circleVsRectCollide(a, b.rect, gap);
  }
  if (a.kind === 'rect' && b.kind === 'circle') {
    return circleVsRectCollide(b, a.rect, gap);
  }
  if (a.kind === 'circle' && b.kind === 'circle') {
    const dist = Math.hypot(a.x - b.x, a.z - b.z);
    return dist < a.radius + b.radius + halfGap * 2 - eps;
  }
  return false;
}

function verticalRange(obj: { elevation?: number; height?: number }): { bottom: number; top: number } {
  const bottom = Number.isFinite(obj.elevation) ? Math.max(0, obj.elevation as number) : 0;
  const height = Number.isFinite(obj.height) ? Math.max(0, obj.height as number) : 1e6;
  return { bottom, top: bottom + height };
}

function verticalRangesOverlap(
  a: { bottom: number; top: number },
  b: { bottom: number; top: number }
): boolean {
  return a.bottom < b.top - 1e-5 && b.bottom < a.top - 1e-5;
}

/** ¿La huella del objeto candidato colisiona con otro objeto (misma franja vertical)? */
export function objectCollidesWithObjects(
  candidate: RoomObject,
  objects: RoomObject[],
  gap = OBJECT_MIN_GAP
): boolean {
  const candShapes = getObjectWorldFootprint(candidate);
  if (candShapes.length === 0) return false;
  const candRange = verticalRange(candidate);
  for (const other of objects) {
    if (other.id === candidate.id) continue;
    const otherRange = verticalRange(other);
    if (!verticalRangesOverlap(candRange, otherRange)) continue;
    const otherShapes = getObjectWorldFootprint(other);
    for (const a of candShapes) {
      for (const b of otherShapes) {
        if (doFootprintShapesCollide(a, b, gap)) return true;
      }
    }
  }
  return false;
}

/** ¿La huella del objeto candidato colisiona con algún rack (misma franja vertical)? */
export function objectCollidesWithRacks(
  candidate: RoomObject,
  racks: RackItem[],
  gap = OBJECT_MIN_GAP
): boolean {
  const candShapes = getObjectWorldFootprint(candidate);
  if (candShapes.length === 0) return false;
  const candRange = verticalRange(candidate);
  for (const rack of racks) {
    const rackRange = verticalRange(rack);
    if (!verticalRangesOverlap(candRange, rackRange)) continue;
    const rackRect = getRackWorldFootprint(rack);
    for (const shape of candShapes) {
      if (doFootprintShapesCollide(shape, { kind: 'rect', rect: rackRect }, gap)) return true;
    }
  }
  return false;
}

/**
 * Validez completa de una posición para un objeto: dentro del recinto y sin
 * colisionar con racks ni con otros objetos (SAT + huellas L/círculo + altura).
 */
export function isObjectPlacementValid(
  candidate: RoomObject,
  objects: RoomObject[],
  racks: RackItem[],
  room: RoomConfig,
  gap = OBJECT_MIN_GAP,
  margin = OBJECT_WALL_MARGIN
): boolean {
  const half = getObjectAabbHalfExtents(candidate);
  if (
    half.x * 2 > room.width - margin * 2 + 1e-5 ||
    half.z * 2 > room.length - margin * 2 + 1e-5
  ) {
    return false;
  }
  if (
    candidate.x - half.x < margin - 1e-5 ||
    candidate.x + half.x > room.width - margin + 1e-5 ||
    candidate.z - half.z < margin - 1e-5 ||
    candidate.z + half.z > room.length - margin + 1e-5
  ) {
    return false;
  }
  return (
    !objectCollidesWithObjects(candidate, objects, gap) &&
    !objectCollidesWithRacks(candidate, racks, gap)
  );
}

/**
 * Busca la posición válida más cercana para un objeto editado o rotado.
 * Primero prueba en el sitio; si colisiona, explora en espiral alrededor.
 * Devuelve `null` si no hay ningún hueco válido.
 */
export function findNearestValidObjectPlacement(
  candidate: RoomObject,
  objects: RoomObject[],
  racks: RackItem[],
  room: RoomConfig,
  gap = OBJECT_MIN_GAP
): { object: RoomObject; nudged: boolean } | null {
  const fitted = fitObjectToRoom(candidate, room);
  const movedByFit = Math.hypot(fitted.x - candidate.x, fitted.z - candidate.z) > 0.005;
  if (isObjectPlacementValid(fitted, objects, racks, room, gap)) {
    return { object: fitted, nudged: movedByFit };
  }

  const maxRadius = Math.max(room.width, room.length);
  for (let r = 0.06; r <= maxRadius; r += 0.06) {
    const steps = Math.max(12, Math.ceil((2 * Math.PI * r) / 0.12));
    for (let i = 0; i < steps; i++) {
      const angle = (i / steps) * Math.PI * 2;
      const tx = fitted.x + Math.cos(angle) * r;
      const tz = fitted.z + Math.sin(angle) * r;
      const test: RoomObject = {
        ...fitted,
        x: Math.round(tx * 100) / 100,
        z: Math.round(tz * 100) / 100,
      };
      if (isObjectPlacementValid(test, objects, racks, room, gap)) {
        return { object: test, nudged: true };
      }
    }
  }
  return null;
}

/**
 * Resuelve el arrastre (o nudge) de un objeto manteniendo siempre una posición
 * válida: snap opcional, límites de sala, colisiones exactas y deslizamiento por
 * el eje libre cuando choca con un rack u otro objeto.
 */
export function resolveObjectDragPosition(
  object: RoomObject,
  desiredX: number,
  desiredZ: number,
  lastValid: Vec2,
  allObjects: RoomObject[],
  racks: RackItem[],
  room: RoomConfig,
  snap = 0.05
): { pos: Vec2; blocked: boolean } {
  const snappedX = snap > 0 ? Math.round(desiredX / snap) * snap : desiredX;
  const snappedZ = snap > 0 ? Math.round(desiredZ / snap) * snap : desiredZ;
  const clamped = clampRectToRoom(
    { ...object, x: snappedX, z: snappedZ },
    room,
    OBJECT_WALL_MARGIN
  );
  const isValid = (x: number, z: number) =>
    isObjectPlacementValid({ ...object, x, z }, allObjects, racks, room);

  if (isValid(clamped.x, clamped.z)) {
    return { pos: { x: Math.round(clamped.x * 100) / 100, z: Math.round(clamped.z * 100) / 100 }, blocked: false };
  }

  // Deslizamiento independiente en X y en Z
  const tryX = clampRectToRoom({ ...object, x: clamped.x, z: lastValid.z }, room, OBJECT_WALL_MARGIN);
  const okX = isValid(tryX.x, tryX.z);
  const tryZ = clampRectToRoom({ ...object, x: lastValid.x, z: clamped.z }, room, OBJECT_WALL_MARGIN);
  const okZ = isValid(tryZ.x, tryZ.z);
  if (okX && okZ) {
    const dx = Math.abs(tryX.x - lastValid.x);
    const dz = Math.abs(tryZ.z - lastValid.z);
    const pick = dx >= dz ? tryX : tryZ;
    return { pos: { x: Math.round(pick.x * 100) / 100, z: Math.round(pick.z * 100) / 100 }, blocked: true };
  }
  if (okX) {
    return { pos: { x: Math.round(tryX.x * 100) / 100, z: Math.round(tryX.z * 100) / 100 }, blocked: true };
  }
  if (okZ) {
    return { pos: { x: Math.round(tryZ.x * 100) / 100, z: Math.round(tryZ.z * 100) / 100 }, blocked: true };
  }

  // Acercamiento binario al borde del obstáculo sin penetrarlo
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
  return { pos: { x: Math.round(best.x * 100) / 100, z: Math.round(best.z * 100) / 100 }, blocked: true };
}

/**
 * Guías de alineación para un objeto: centro de sala, paredes y bordes de otros
 * objetos/racks. El imán solo se aplica si la posición resultante sigue siendo válida.
 */
export function computeObjectPlacementGuides(
  candidate: RoomObject,
  objects: RoomObject[],
  racks: RackItem[],
  room: RoomConfig,
  tolerance = 0.1,
  magnet = true
): PlacementGuideResult {
  const others: GuideRect[] = [];
  for (const o of objects) {
    if (o.id === candidate.id) continue;
    const h = getObjectAabbHalfExtents(o);
    others.push({ id: `object:${o.id}`, x: o.x, z: o.z, width: h.x * 2, depth: h.z * 2, rotation: 0 });
  }
  for (const r of racks) {
    const h = getObjectAabbHalfExtents(r);
    others.push({ id: `rack:${r.id}`, x: r.x, z: r.z, width: h.x * 2, depth: h.z * 2, rotation: 0 });
  }
  return computeRectPlacementGuides(
    {
      id: `object:${candidate.id}`,
      x: candidate.x,
      z: candidate.z,
      width: candidate.width,
      depth: candidate.depth,
      rotation: candidate.rotation,
    },
    others,
    room,
    tolerance,
    magnet,
    (rect) =>
      isObjectPlacementValid({ ...candidate, x: rect.x, z: rect.z }, objects, racks, room)
  );
}

type FreeSpotCandidate = Pick<RoomObject, 'width' | 'depth' | 'rotation'> &
  Partial<Pick<RoomObject, 'height' | 'elevation' | 'footprint'>>;

/**
 * Busca un hueco libre para un objeto nuevo evitando solapar objetos y racks
 * (huellas exactas L/círculo/rect y franja vertical).
 * Si el recinto está saturado devuelve el centro ajustado con `free: false`.
 */
export function findFreeObjectSpot(
  candidate: FreeSpotCandidate,
  existingObjects: RoomObject[],
  racks: RackItem[],
  room: RoomConfig,
  gap = 0.1
): { x: number; z: number; rotation: number; free: boolean } {
  const rotation = (((candidate.rotation % 360) + 360) % 360) || 0;
  const margin = 0.16;
  const height = candidate.height ?? 1e6;
  const elevation = candidate.elevation ?? 0;
  const footprint = candidate.footprint ?? 'box';
  const half = getObjectAabbHalfExtents({ ...candidate, rotation });
  const minX = margin + half.x;
  const maxX = room.width - margin - half.x;
  const minZ = margin + half.z;
  const maxZ = room.length - margin - half.z;
  const makeCandidate = (x: number, z: number): RoomObject => ({
    id: '__free_object_spot__',
    presetId: 'custom',
    label: 'Objeto',
    category: 'oficina',
    width: candidate.width,
    depth: candidate.depth,
    height,
    x,
    z,
    rotation,
    elevation,
    footprint,
    volumeMode: 'preset',
    volumeM3: 0,
  });

  if (minX <= maxX + 1e-4 && minZ <= maxZ + 1e-4) {
    const step = 0.2;
    for (let z = minZ; z <= maxZ + 1e-4; z += step) {
      const cz = Math.min(z, maxZ);
      for (let x = minX; x <= maxX + 1e-4; x += step) {
        const cx = Math.min(x, maxX);
        const probe = makeCandidate(cx, cz);
        if (objectCollidesWithObjects(probe, existingObjects, gap)) continue;
        if (objectCollidesWithRacks(probe, racks, gap)) continue;
        return {
          x: Math.round(cx * 100) / 100,
          z: Math.round(cz * 100) / 100,
          rotation,
          free: true,
        };
      }
    }
  }
  const fitted = fitObjectToRoom(
    {
      ...makeCandidate(room.width / 2, room.length / 2),
      height: candidate.height ?? 0.5,
      elevation,
      footprint,
    },
    room
  );
  return { x: fitted.x, z: fitted.z, rotation, free: false };
}
