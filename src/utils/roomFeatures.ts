import {
  ROOM_FEATURE_LIMITS,
  RoomConfig,
  RoomFeaturesConfig,
} from '../types/rackvol';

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
