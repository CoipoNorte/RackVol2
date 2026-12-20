import { ObjectFootprint, RoomObject } from '../types/rackvol';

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
