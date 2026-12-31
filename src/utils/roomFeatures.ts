import {
  DoorConfig,
  HvacUnitSpec,
  LeakSpec,
  ROOM_FEATURE_LIMITS,
  RoomConfig,
  RoomFeaturesConfig,
  WallSide,
  WindowSpec,
} from '../types/rackvol';

function roundTo(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export interface RoomFeatureSummary {
  /** Altura del piso terminado sobre el piso estructural (m). */
  finishedFloorY: number;
  /** Altura de la cara inferior del cielo falso (m). */
  ceilingBottomY: number;
  /** Altura útil entre piso terminado y cielo falso (m). */
  usableHeight: number;
  /** Volumen del plenum bajo el piso falso (m³). */
  raisedFloorPlenumVolume: number;
  /** Volumen del plenum sobre el cielo falso (m³). */
  ceilingPlenumVolume: number;
  /** Suma de plenums (m³). */
  plenumVolume: number;
  /** Altura protegida efectiva, acotada al espacio útil (m). */
  effectiveProtectedHeight: number;
  /** Volumen protegido bruto efectivo sin racks (m³). */
  effectiveProtectedVolume: number;
  windowArea: number;
  leakLowerAreaCm2: number;
  leakUpperAreaCm2: number;
  leakTotalAreaCm2: number;
  /** Fracción inferior de fuga propuesta (0..1) o null si no hay fugas. */
  leakLowerFraction: number | null;
  hvacOccupiedVolume: number;
  prvInstalledAreaCm2: number;
  warnings: string[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Resumen geométrico y agregados puros de los elementos avanzados del recinto.
 * No reemplaza los cálculos oficiales de Fan Test; son apoyos de configuración.
 */
export function computeRoomFeatureSummary(
  room: RoomConfig,
  features: RoomFeaturesConfig
): RoomFeatureSummary {
  const floorArea = Math.max(0, room.width * room.length);
  const warnings: string[] = [];

  const raisedEnabled = features.raisedFloor.enabled;
  const raisedPlenum = raisedEnabled
    ? clamp(features.raisedFloor.plenumHeight, 0, Math.max(0, room.height - 0.5))
    : 0;

  // La altura del cielo falso se mide desde el piso terminado (sobre el plenum del piso falso).
  const ceilingEnabled = features.falseCeiling.enabled;
  const maxCeilingRel = Math.max(0.1, room.height - raisedPlenum);
  const ceilingRel = ceilingEnabled
    ? clamp(
        features.falseCeiling.height,
        Math.min(ROOM_FEATURE_LIMITS.falseCeiling.minHeight, maxCeilingRel),
        maxCeilingRel
      )
    : maxCeilingRel;
  const ceilingBottom = raisedPlenum + ceilingRel;

  const usableHeight = Math.max(0, ceilingBottom - raisedPlenum);
  const effectiveProtectedHeight = clamp(room.protectedHeight, 0, usableHeight);

  if ((ceilingEnabled || raisedEnabled) && room.protectedHeight > usableHeight + 1e-6) {
    const limiting = ceilingEnabled
      ? 'la cara inferior del cielo falso'
      : 'el piso terminado';
    warnings.push(
      `La altura protegida (${room.protectedHeight.toFixed(2)} m) supera la altura útil hasta ${limiting} (${usableHeight.toFixed(2)} m).`
    );
  }
  if (raisedEnabled && features.raisedFloor.plenumHeight >= room.height - 0.5) {
    warnings.push('El plenum del piso falso es demasiado alto para la altura del recinto.');
  }

  const raisedFloorPlenumVolume = raisedEnabled ? floorArea * raisedPlenum : 0;
  const ceilingPlenumVolume = ceilingEnabled
    ? floorArea * Math.max(0, room.height - ceilingBottom)
    : 0;
  const plenumVolume = raisedFloorPlenumVolume + ceilingPlenumVolume;

  const windowArea = features.windows.reduce(
    (sum, w) => sum + Math.max(0, w.width) * Math.max(0, w.height),
    0
  );

  let leakLowerAreaCm2 = 0;
  let leakUpperAreaCm2 = 0;
  for (const leak of features.leaks) {
    const area = Math.max(0, leak.areaCm2);
    if (leak.side === 'lower') leakLowerAreaCm2 += area;
    else leakUpperAreaCm2 += area;
  }
  const leakTotalAreaCm2 = leakLowerAreaCm2 + leakUpperAreaCm2;
  const leakLowerFraction =
    leakTotalAreaCm2 > 0 ? leakLowerAreaCm2 / leakTotalAreaCm2 : null;

  const hvacOccupiedVolume = features.hvacUnits.reduce(
    (sum, unit) =>
      unit.subtractVolume
        ? sum + Math.max(0, unit.width) * Math.max(0, unit.depth) * Math.max(0, unit.height)
        : sum,
    0
  );

  const prvInstalledAreaCm2 = features.prvs.reduce(
    (sum, prv) => sum + Math.max(0, prv.areaCm2) * Math.max(0, Math.floor(prv.count)),
    0
  );

  return {
    finishedFloorY: raisedPlenum,
    ceilingBottomY: ceilingBottom,
    usableHeight,
    // `ceilingBottomY` es absoluto desde el piso estructural; la altura relativa al
    // piso terminado es `usableHeight`.
    raisedFloorPlenumVolume,
    ceilingPlenumVolume,
    plenumVolume,
    effectiveProtectedHeight,
    effectiveProtectedVolume: floorArea * effectiveProtectedHeight,
    windowArea,
    leakLowerAreaCm2,
    leakUpperAreaCm2,
    leakTotalAreaCm2,
    leakLowerFraction,
    hvacOccupiedVolume,
    prvInstalledAreaCm2,
    warnings,
  };
}

/** Firma estable de la configuración de elementos del recinto para detectar cambios. */
export function roomFeaturesSignature(features: RoomFeaturesConfig): string {
  return JSON.stringify(features);
}

export function wallLengthM(wall: WallSide, room: RoomConfig): number {
  return wall === 'north' || wall === 'south' ? room.width : room.length;
}

export interface LeakAnchor {
  x: number;
  y: number;
  z: number;
  /** Normal unitaria hacia el interior del recinto. */
  inward: { x: number; y: number; z: number };
}

/** Punto 3D de una fuga sobre la cara interior de la envolvente. */
export function getLeakAnchor(
  leak: Pick<LeakSpec, 'surface' | 'wall' | 'offset' | 'height'>,
  room: RoomConfig,
  summary: Pick<RoomFeatureSummary, 'finishedFloorY' | 'ceilingBottomY' | 'usableHeight'>
): LeakAnchor {
  const W = room.width;
  const L = room.length;
  if (leak.surface === 'wall' && leak.wall) {
    const wallLen = wallLengthM(leak.wall, room);
    const offMax = Math.max(0, wallLen / 2 - 0.05);
    const u = wallLen / 2 + clamp(leak.offset, -offMax, offMax);
    const y = summary.finishedFloorY + clamp(leak.height, 0.08, Math.max(0.08, summary.usableHeight - 0.08));
    const inset = 0.075;
    switch (leak.wall) {
      case 'north':
        return { x: u, y, z: inset, inward: { x: 0, y: 0, z: 1 } };
      case 'south':
        return { x: u, y, z: L - inset, inward: { x: 0, y: 0, z: -1 } };
      case 'west':
        return { x: inset, y, z: u, inward: { x: 1, y: 0, z: 0 } };
      case 'east':
        return { x: W - inset, y, z: u, inward: { x: -1, y: 0, z: 0 } };
    }
  }
  const x = W / 2 + clamp(leak.offset, -(W / 2 - 0.08), W / 2 - 0.08);
  return leak.surface === 'ceiling'
    ? { x, y: summary.ceilingBottomY - 0.09, z: L / 2, inward: { x: 0, y: -1, z: 0 } }
    : { x, y: summary.finishedFloorY + 0.09, z: L / 2, inward: { x: 0, y: 1, z: 0 } };
}

/** Semiancho AABB de un equipo HVAC considerando su rotación alrededor de Y. */
export function hvacHalfExtents(unit: Pick<HvacUnitSpec, 'width' | 'depth' | 'rotation'>): {
  x: number;
  z: number;
} {
  const rad = (unit.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  return {
    x: (unit.width / 2) * cos + (unit.depth / 2) * sin,
    z: (unit.width / 2) * sin + (unit.depth / 2) * cos,
  };
}

/** Mantiene el centro del equipo dentro del recinto según su huella girada. */
export function clampHvacUnitToRoom(unit: HvacUnitSpec, room: RoomConfig): HvacUnitSpec {
  const half = hvacHalfExtents(unit);
  const W = Math.max(0.01, room.width);
  const L = Math.max(0.01, room.length);
  const minX = half.x <= W / 2 ? half.x : W / 2;
  const maxX = half.x <= W / 2 ? W - half.x : W / 2;
  const minZ = half.z <= L / 2 ? half.z : L / 2;
  const maxZ = half.z <= L / 2 ? L - half.z : L / 2;
  return {
    ...unit,
    x: roundTo(Math.min(maxX, Math.max(minX, unit.x)), 3),
    z: roundTo(Math.min(maxZ, Math.max(minZ, unit.z)), 3),
  };
}

/** Holgura entre el dintel de la puerta y la losa o el cielo falso (m). */
const DOOR_TOP_GAP = 0.05;

export interface FittedDoor {
  /** Puerta con el alto que realmente cabe; `height` se mide desde el piso terminado. */
  door: DoorConfig;
  /** Altura del umbral sobre la losa (m): sube con el piso falso. */
  floorY: number;
  /** El alto configurado no cabe y se acortó. */
  shortened: boolean;
}

/**
 * Ajusta la puerta al espacio entre piso terminado y cielo falso. Es un valor derivado: no se
 * guarda, así que al quitar el piso o el cielo la puerta recupera el alto configurado.
 */
export function fitDoorToRoom(
  door: DoorConfig,
  room: RoomConfig,
  features: RoomFeaturesConfig
): FittedDoor {
  const summary = computeRoomFeatureSummary(room, features);
  const available = Math.max(0.4, Math.floor((summary.usableHeight - DOOR_TOP_GAP) * 100 + 1e-6) / 100);
  const shortened = door.height > available + 1e-6;
  return {
    door: shortened ? { ...door, height: available } : door,
    floorY: summary.finishedFloorY,
    shortened,
  };
}

/**
 * Indica si una ventana pisa el vano de la puerta (misma pared, solape horizontal
 * y vertical). `margin` añade un despeje mínimo en metros.
 */
export function windowOverlapsDoor(
  win: Pick<WindowSpec, 'wall' | 'offset' | 'width' | 'height' | 'sillHeight'>,
  room: RoomConfig,
  door: DoorConfig,
  margin = 0.08
): boolean {
  if (win.wall !== door.wall) return false;
  if (win.sillHeight >= door.height + margin) return false;
  const wallLen = wallLengthM(win.wall, room);
  const winCenter = wallLen / 2 + win.offset;
  const doorCenter = wallLen / 2 + door.offset;
  return (
    winCenter + win.width / 2 > doorCenter - door.width / 2 - margin + 1e-6 &&
    winCenter - win.width / 2 < doorCenter + door.width / 2 + margin - 1e-6
  );
}

function resolveOffsetAvoidingDoor(
  offset: number,
  halfWidth: number,
  wallLen: number,
  doorCenter: number,
  doorHalf: number,
  margin: number
): number {
  const edgePad = 0.05;
  const minC = halfWidth + edgePad;
  const maxC = Math.max(minC, wallLen - halfWidth - edgePad);
  let center = wallLen / 2 + offset;
  const blockedMin = doorCenter - doorHalf - margin - halfWidth;
  const blockedMax = doorCenter + doorHalf + margin + halfWidth;
  if (center > blockedMin && center < blockedMax) {
    const canLeft = blockedMin >= minC - 1e-6;
    const canRight = blockedMax <= maxC + 1e-6;
    if (canLeft && canRight) {
      center = center - blockedMin <= blockedMax - center ? blockedMin : blockedMax;
    } else if (canLeft) {
      center = blockedMin;
    } else if (canRight) {
      center = blockedMax;
    } else {
      center = center < doorCenter ? minC : maxC;
    }
  }
  center = Math.min(maxC, Math.max(minC, center));
  return roundTo(center - wallLen / 2, 3);
}

/**
 * Desplaza ventanas y fugas de pared que invaden el vano de la puerta.
 * No altera las que ya están despejadas; devuelve una copia nueva.
 */
export function adjustOpeningsToDoor(
  features: RoomFeaturesConfig,
  room: RoomConfig,
  door: DoorConfig,
  margin = 0.08
): RoomFeaturesConfig {
  let changed = false;
  const windows = features.windows.map((win) => {
    if (!windowOverlapsDoor(win, room, door, margin)) return win;
    const wallLen = wallLengthM(win.wall, room);
    const offset = resolveOffsetAvoidingDoor(
      win.offset,
      win.width / 2,
      wallLen,
      wallLen / 2 + door.offset,
      door.width / 2,
      margin
    );
    changed = true;
    return { ...win, offset };
  });
  const leaks = features.leaks.map((leak) => {
    if (leak.surface !== 'wall' || leak.wall !== door.wall) return leak;
    if (leak.height >= door.height + margin) return leak;
    const wallLen = wallLengthM(door.wall, room);
    const center = wallLen / 2 + leak.offset;
    const doorCenter = wallLen / 2 + door.offset;
    const blockedMin = doorCenter - door.width / 2 - margin;
    const blockedMax = doorCenter + door.width / 2 + margin;
    if (center <= blockedMin || center >= blockedMax) return leak;
    const offset = resolveOffsetAvoidingDoor(
      leak.offset,
      0,
      wallLen,
      doorCenter,
      door.width / 2,
      margin
    );
    changed = true;
    return { ...leak, offset };
  });
  const hvacUnits = features.hvacUnits.map((unit) => {
    const fitted = clampHvacUnitToRoom(unit, room);
    const mountHeight = Math.min(Math.max(0, unit.mountHeight), room.height);
    if (
      Math.abs(fitted.x - unit.x) > 1e-6 ||
      Math.abs(fitted.z - unit.z) > 1e-6 ||
      Math.abs(mountHeight - unit.mountHeight) > 1e-6
    ) {
      changed = true;
    }
    return { ...fitted, mountHeight };
  });
  return changed ? { ...features, windows, leaks, hvacUnits } : features;
}
