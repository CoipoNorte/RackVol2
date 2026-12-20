import {
  ObjectFootprint,
  RackItem,
  ROOM_OBJECT_LIMITS,
  RoomConfig,
  RoomObject,
} from '../types/rackvol';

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
  const margin = 0.04;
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

interface PlanRect {
  x: number;
  z: number;
  width: number;
  depth: number;
  rotation: number;
}

function planRectsOverlap(a: PlanRect, b: PlanRect, gap: number): boolean {
  const ha = getObjectAabbHalfExtents(a);
  const hb = getObjectAabbHalfExtents(b);
  const pad = Math.max(0, gap) * 0.5;
  return (
    Math.abs(a.x - b.x) < ha.x + hb.x + pad * 2 - 1e-5 &&
    Math.abs(a.z - b.z) < ha.z + hb.z + pad * 2 - 1e-5
  );
}

/**
 * Busca un hueco libre para un objeto nuevo evitando solapar objetos y racks.
 * Si el recinto está saturado devuelve el centro ajustado con `free: false`.
 */
export function findFreeObjectSpot(
  candidate: Pick<RoomObject, 'width' | 'depth' | 'rotation'>,
  existingObjects: RoomObject[],
  racks: RackItem[],
  room: RoomConfig,
  gap = 0.1
): { x: number; z: number; rotation: number; free: boolean } {
  const rotation = (((candidate.rotation % 360) + 360) % 360) || 0;
  const margin = 0.16;
  const half = getObjectAabbHalfExtents({ ...candidate, rotation });
  const minX = margin + half.x;
  const maxX = room.width - margin - half.x;
  const minZ = margin + half.z;
  const maxZ = room.length - margin - half.z;
  if (minX <= maxX + 1e-4 && minZ <= maxZ + 1e-4) {
    const step = 0.2;
    for (let z = minZ; z <= maxZ + 1e-4; z += step) {
      const cz = Math.min(z, maxZ);
      for (let x = minX; x <= maxX + 1e-4; x += step) {
        const cx = Math.min(x, maxX);
        const rect: PlanRect = {
          x: cx,
          z: cz,
          width: candidate.width,
          depth: candidate.depth,
          rotation,
        };
        const hitsObject = existingObjects.some((o) =>
          planRectsOverlap(rect, o, gap)
        );
        if (hitsObject) continue;
        const hitsRack = racks.some((r) => planRectsOverlap(rect, r, gap));
        if (hitsRack) continue;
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
      id: 'candidate',
      presetId: 'custom',
      label: 'Objeto',
      category: 'oficina',
      width: candidate.width,
      depth: candidate.depth,
      height: 0.5,
      x: room.width / 2,
      z: room.length / 2,
      rotation,
      elevation: 0,
      footprint: 'box',
      volumeMode: 'preset',
      volumeM3: 0,
    },
    room
  );
  return { x: fitted.x, z: fitted.z, rotation, free: false };
}
