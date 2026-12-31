export type WallSide = 'north' | 'south' | 'east' | 'west';

export type LayoutMode =
  | 'rows'
  | 'columns'
  | 'grid'
  | 'random'
  | 'perimeter'
  | 'spine'
  | 'staggered'
  | 'diagonal'
  | 'islands'
  | 'central-aisle'
  | 'compact';

export type AgentCategory = 'inert' | 'halocarbon';

export type GasAgent =
  | 'IG-541'
  | 'IG-55'
  | 'IG-100'
  | 'IG-01'
  | 'FK-5-1-12'
  | 'HFC-227ea'
  | 'HFC-125'
  | 'HFC-23'
  | 'HFC-236fa'
  | 'HCFC-Blend-A';

export type GasPhase = 'idle' | 'descending' | 'holding' | 'dissipating';

export type ThemeMode = 'light' | 'dark';

/** Identificadores de las métricas configurables del panel inferior. */
export type DockMetricId =
  | 'netVolume'
  | 'grossVolume'
  | 'floorArea'
  | 'racks'
  | 'protectedHeight'
  | 'tallestRack'
  | 'elevation'
  | 'tempCurrent'
  | 'tempMedian'
  | 'humidityCurrent'
  | 'humidityMedian'
  | 'holdTime';

/** Catálogo ordenado de métricas del panel inferior (para Configuración). */
export const DOCK_METRIC_META: {
  id: DockMetricId;
  label: string;
  group: 'volume' | 'environment';
}[] = [
  { id: 'netVolume', label: 'Vol. neto', group: 'volume' },
  { id: 'grossVolume', label: 'Vol. bruto', group: 'volume' },
  { id: 'floorArea', label: 'Área', group: 'volume' },
  { id: 'racks', label: 'Racks (volumen)', group: 'volume' },
  { id: 'protectedHeight', label: 'H. protegida', group: 'volume' },
  { id: 'tallestRack', label: 'Rack máx.', group: 'volume' },
  { id: 'elevation', label: 'Elevación', group: 'environment' },
  { id: 'tempCurrent', label: 'T. actual', group: 'environment' },
  { id: 'tempMedian', label: 'T. mediana', group: 'environment' },
  { id: 'humidityCurrent', label: 'H. actual', group: 'environment' },
  { id: 'humidityMedian', label: 'H. mediana', group: 'environment' },
  { id: 'holdTime', label: 'HT est.', group: 'environment' },
];

export function createDefaultDockMetrics(): Record<DockMetricId, boolean> {
  return {
    netVolume: true,
    grossVolume: true,
    floorArea: true,
    racks: true,
    protectedHeight: true,
    tallestRack: true,
    elevation: true,
    tempCurrent: true,
    tempMedian: true,
    humidityCurrent: true,
    humidityMedian: true,
    holdTime: true,
  };
}

export interface HelpPreferences {
  /** Mostrar ayudas emergentes (title/tooltips) en controles. */
  showTooltips: boolean;
  /** Mostrar recordatorios breves de atajos en el visor. */
  showShortcutHints: boolean;
  /** Mostrar tarjeta de bienvenida/ayuda inicial. */
  showWelcomeHelp: boolean;
}

export type ShortcutGroupId =
  | 'racks'
  | 'vista'
  | 'simulacion'
  | 'ayuda'
  | 'posicionamiento'
  | 'edicion';

export interface KeyboardPreferences {
  enabled: boolean;
  /** Remapeo de atajos (id de acción → combinación principal, p. ej. `Ctrl+K`). */
  bindings: Record<string, string>;
  /** Grupos de atajos desactivados por el usuario. */
  disabledGroups: ShortcutGroupId[];
}

export interface PlacementPreferences {
  snapEnabled: boolean;
  /** Paso de rejilla/snap en metros (p. ej. 0.05, 0.10, 0.25). */
  snapStepM: number;
  showGuides: boolean;
  showCoordsHud: boolean;
}

export type LeakSurface = 'wall' | 'ceiling' | 'floor';
export type LeakSide = 'lower' | 'upper';
export type HvacUnitKind = 'split' | 'cassette' | 'precision' | 'in-row' | 'other';
export type HvacMount = 'floor' | 'ceiling' | 'wall';
export type PrvMount = 'wall' | 'ceiling';

export interface FalseCeilingConfig {
  enabled: boolean;
  /** Altura de la cara inferior del cielo falso medida desde el piso terminado (m). */
  height: number;
  /** Incluir el volumen del plenum sobre el cielo falso en el volumen protegido. */
  includePlenumVolume: boolean;
}

export interface RaisedFloorConfig {
  enabled: boolean;
  /** Altura del plenum bajo el piso falso (m). */
  plenumHeight: number;
  /** Incluir el volumen del plenum bajo el piso falso en el volumen protegido. */
  includePlenumVolume: boolean;
}

export interface WindowSpec {
  id: string;
  label: string;
  wall: WallSide;
  /** Desplazamiento a lo largo de la pared desde su centro (m). */
  offset: number;
  width: number;
  height: number;
  /** Altura del antepecho desde el piso terminado (m). */
  sillHeight: number;
}

export interface LeakSpec {
  id: string;
  label: string;
  surface: LeakSurface;
  /** Pared asociada; null cuando la fuga está en techo o piso. */
  wall: WallSide | null;
  /** Desplazamiento a lo largo de la pared (m). */
  offset: number;
  height: number;
  areaCm2: number;
  side: LeakSide;
  /** Comentario libre de inspección (máx. 160 caracteres). */
  notes: string;
}

export interface HvacUnitSpec {
  id: string;
  label: string;
  kind: HvacUnitKind;
  width: number;
  depth: number;
  height: number;
  /** Centro X dentro del recinto (m). */
  x: number;
  /** Centro Z dentro del recinto (m). */
  z: number;
  /** Rotación en grados alrededor de Y. */
  rotation: number;
  mount: HvacMount;
  /** Altura del centro del equipo sobre el piso terminado (m); relevante para montaje en pared. */
  mountHeight: number;
  /** Restar el volumen ocupado del volumen neto. */
  subtractVolume: boolean;
}

export interface PrvSpec {
  id: string;
  label: string;
  mount: PrvMount;
  /** Pared asociada cuando mount === 'wall'. */
  wall: WallSide | null;
  offset: number;
  height: number;
  /** Área de alivio por unidad (cm²). */
  areaCm2: number;
  /** Número de unidades instaladas. */
  count: number;
  /** Presión de apertura (Pa). */
  openPressurePa: number;
}

export interface RoomFeaturesConfig {
  falseCeiling: FalseCeilingConfig;
  raisedFloor: RaisedFloorConfig;
  windows: WindowSpec[];
  leaks: LeakSpec[];
  hvacUnits: HvacUnitSpec[];
  prvs: PrvSpec[];
}

export type ObjectCategory =
  | 'oficina'
  | 'computo'
  | 'electrodomestico'
  | 'laboratorio'
  | 'biblioteca'
  | 'bodega'
  | 'mineria';

export type ObjectFootprint = 'box' | 'l-shape' | 'cylinder';

export type ObjectVolumeMode = 'preset' | 'solid' | 'none' | 'custom';

/** Objeto genérico del recinto (mobiliario, equipos, electrodomésticos, etc.). */
export interface RoomObject {
  id: string;
  /** Identificador del preset del catálogo (`escritorio-individual`, `mesa-redonda-120`...). */
  presetId: string;
  label: string;
  category: ObjectCategory;
  /** Dimensiones de la caja envolvente (metros). */
  width: number;
  depth: number;
  height: number;
  /** Centro X dentro de [0, room.width]. */
  x: number;
  /** Centro Z dentro de [0, room.length]. */
  z: number;
  /** Rotación en grados alrededor del eje Y (0..359). */
  rotation: number;
  /** Altura de la base sobre el piso terminado (m); útil para equipos sobre escritorio. */
  elevation: number;
  footprint: ObjectFootprint;
  volumeMode: ObjectVolumeMode;
  /** Volumen desplazado efectivo (m³); en modos `none`/`solid` se recalcula. */
  volumeM3: number;
  notes?: string;
}

export const WORKSPACE_VERSION = 4;

/** Límites de saneamiento/edición de los elementos del recinto. */
export const ROOM_FEATURE_LIMITS = {
  falseCeiling: { minHeight: 1.0 },
  raisedFloor: { minPlenum: 0.05, maxPlenum: 1.5 },
  windows: {
    maxItems: 24,
    minWidth: 0.2,
    maxWidth: 20,
    minHeight: 0.2,
    maxHeight: 12,
    maxOffset: 50,
  },
  leaks: {
    maxItems: 48,
    minAreaCm2: 0.1,
    maxAreaCm2: 50000,
    maxOffset: 50,
  },
  hvac: {
    maxItems: 16,
    minDim: 0.15,
    maxDim: 6,
  },
  prvs: {
    maxItems: 12,
    minAreaCm2: 5,
    maxAreaCm2: 5000,
    minUnits: 1,
    maxUnits: 50,
    minOpenPressurePa: 5,
    maxOpenPressurePa: 5000,
    maxOffset: 50,
  },
} as const;

export function createDefaultRoomFeatures(): RoomFeaturesConfig {
  return {
    falseCeiling: {
      enabled: false,
      height: 2.8,
      includePlenumVolume: false,
    },
    raisedFloor: {
      enabled: false,
      plenumHeight: 0.3,
      includePlenumVolume: false,
    },
    windows: [],
    leaks: [],
    hvacUnits: [],
    prvs: [],
  };
}

export type AirflowMode = 'idle' | 'pressurize' | 'depressurize';

export type LeakProfile = 'hermetic' | 'good' | 'moderate' | 'leaky' | 'custom';

export type IntegrityStandard = 'nfpa2001' | 'iso14520';

export type HoldModel = 'sharp' | 'wide' | 'continuous';

export type FanTestDirection = 'pressurize' | 'depressurize';

export interface FanTestReading {
  id: string;
  direction: FanTestDirection;
  /** Magnitud de presión diferencial inducida, ya corregida con el baseline (Pa). */
  inducedPressurePa: number;
  /** Caudal indicado por el manómetro/fan calibrado (m³/h). */
  flowM3h: number;
  source: 'manual' | 'simulated';
  createdAt: string;
}

export type CylinderSpecId = '80L-200' | '80L-300' | '140L-300';

export interface GasSimStatus {
  phase: GasPhase;
  progress: number; // 0..1 overall
  phaseProgress: number; // 0..1 within current phase
  elapsed: number;
  duration: number;
}

export interface RoomConfig {
  name: string;
  /** Ancho del recinto (eje X, metros) */
  width: number;
  /** Largo del recinto (eje Z, metros) */
  length: number;
  /** Alto del recinto (eje Y, metros) */
  height: number;
  /** Altura objetivo protegida por el sistema de supresión (metros) */
  protectedHeight: number;
}

export interface EnvironmentConfig {
  /** Altura geológica / elevación (msnm) */
  elevationMsnm: number;
  /** Humedad ambiental mediana anual (%) */
  humidityMedian: number;
  /** Humedad ambiental actual (%) */
  humidityCurrent: number;
  /** Temperatura mediana anual (°C) */
  tempMedian: number;
  /** Temperatura actual (°C) */
  tempCurrent: number;
}

export interface DoorConfig {
  wall: WallSide;
  /** Desplazamiento desde el centro de la pared (metros) */
  offset: number;
  /** Ancho de la puerta (metros) */
  width: number;
  /** Alto de la puerta (metros) */
  height: number;
  /** Animación visual de giro del ventilador */
  fanActive: boolean;
}

export interface AppPreferences {
  theme: ThemeMode;
  showGrid: boolean;
  showAnnotations: boolean;
  showNozzles: boolean;
  glassOpacityScale: number; // 0.4..1.8
  dockCollapsed: boolean;
  // Capas de elementos avanzados del recinto
  showFalseCeiling: boolean;
  showRaisedFloor: boolean;
  showWindows: boolean;
  showLeaks: boolean;
  showHvac: boolean;
  showPrv: boolean;
  /** Mostrar mobiliario y equipos modelados (`objects`). */
  showObjects: boolean;
  // Configuración de panel inferior, ayuda, teclado y posicionamiento
  dockMetrics: Record<DockMetricId, boolean>;
  help: HelpPreferences;
  keyboard: KeyboardPreferences;
  placement: PlacementPreferences;
}

export interface FanTestConfig {
  standard: IntegrityStandard;
  targetPressurePa: number; // 25..75 Pa
  leakExponent: number; // 0.50..0.80
  leakProfile: LeakProfile;
  customElaCm2: number; // 15..1200 cm²
  /** Presión bias/background medida con el fan apagado (Pa, magnitud). */
  testBaselinePressurePa: number;
  /** Temperaturas de recinto/exterior registradas durante el ensayo (°C; ISO puede requerir corrección). */
  testInsideTempC: number;
  testOutsideTempC: number;
  /** Curva multipunto de presión y caudal; las dos polaridades se ajustan por separado. */
  readings: FanTestReading[];
  /** Fracción de fuga total que se asume en la zona baja para el modelo de retención. */
  lowerLeakageFraction: number;
  /** Presión bias estimada durante el hold, distinta del baseline del ensayo (Pa). */
  holdBiasPressurePa: number;
  /** Límite estructural de sobrepresión del recinto (Pa), p. ej. 250, 500 o 1000 Pa. */
  enclosurePressureLimitPa: number;
  /** BCLA opcional medido bajo cielo falso (cm²) para derivar F = BCLA / EqLA₁₀. */
  bclaCm2: number | null;
  holdModel: HoldModel;
  initialConcPct: number;
  minimumHoldConcPct: number;
  requiredHoldTimeMin: number;
  dischargeTimeSec: number;
  cylinderSpec: CylinderSpecId;
  designConcPct: number; // 2..70 %
  useProtectedVolume: boolean;
}

export const INTEGRITY_PRESSURE_POINTS: Record<IntegrityStandard, number[]> = {
  nfpa2001: [10, 50],
  iso14520: [10, 22.5, 35, 47.5, 60],
};

export const INTEGRITY_STANDARD_META: Record<
  IntegrityStandard,
  { label: string; baselineLimitPa: number; readingsPerDirection: number; reference: string }
> = {
  nfpa2001: {
    label: 'NFPA 2001',
    baselineLimitPa: 5,
    readingsPerDirection: 2,
    reference: 'Annex C · lecturas objetivo recomendadas 10 y 50 Pa',
  },
  iso14520: {
    label: 'ISO 14520',
    baselineLimitPa: 3,
    readingsPerDirection: 5,
    reference: 'Anexo E · cinco lecturas por dirección, aproximadamente 10–60 Pa',
  },
};

export interface RackDimensions {
  /** Ancho (eje local X, metros) */
  width: number;
  /** Largo / profundidad (eje local Z, metros) */
  depth: number;
  /** Alto (eje Y, metros) */
  height: number;
}

export interface RackItem extends RackDimensions {
  id: string;
  label: string;
  /** Centro X dentro de [0, room.width] */
  x: number;
  /** Centro Z dentro de [0, room.length] */
  z: number;
  /** Rotación en grados alrededor del eje Y (0..359) */
  rotation: number;
}

export type OperatorLocation = '' | 'inside' | 'outside';

export type FloodedVolumeBasis = 'protectedNet' | 'net' | 'gross';

export type FanTesticHoldCalculation =
  | 'auto'
  | 'continuous'
  | 'descending'
  | 'extended';

/** Metadatos del proyecto usados en la ficha y en el traspaso a FanTestic Integrity. */
export interface ProjectMetadata {
  buildingDescription: string;
  buildingAddress: string;
  customerDetails: string;
  operatorName: string;
  /** Fecha/hora local del ensayo en formato `YYYY-MM-DDTHH:mm` (o cadena vacía). */
  testDateTime: string;
  operatorLocation: OperatorLocation;
  /** Base del volumen que se traslada como "Maximum flooded volume". */
  floodedVolumeBasis: FloodedVolumeBasis;
  /** Método de cálculo de hold a indicar en FanTestic (`auto` sigue el modelo de RackVol). */
  fanTesticHoldCalculation: FanTesticHoldCalculation;
}

export interface WorkspaceState {
  version: number;
  room: RoomConfig;
  environment: EnvironmentConfig;
  door: DoorConfig;
  features: RoomFeaturesConfig;
  racks: RackItem[];
  /** Mobiliario y equipos modelados dentro del recinto (independientes de los racks). */
  objects: RoomObject[];
  lastRackTemplate: RackDimensions;
  lastCreatedRackId: string | null;
  nextRackNumber: number;
  gasAgent: GasAgent;
  preferences: AppPreferences;
  fanTest: FanTestConfig;
  project: ProjectMetadata;
  updatedAt: string;
}

export interface RoomMetrics {
  grossVolume: number;
  floorArea: number;
  perimeter: number;
  envelopeArea: number;
  racksVolume: number;
  netVolume: number;
  protectedGrossVolume: number;
  protectedRacksVolume: number;
  protectedNetVolume: number;
  occupancyPct: number;
  tallestRack: RackItem | null;
  tallestTiedCount: number;
  racksAboveProtected: RackItem[];
  racksAboveCeiling: RackItem[];
  // Estructura avanzada del recinto (piso falso / cielo falso)
  finishedFloorY: number;
  ceilingBottomY: number;
  usableHeight: number;
  usableVolume: number;
  effectiveProtectedHeight: number;
  raisedFloorPlenumVolume: number;
  ceilingPlenumVolume: number;
  plenumVolume: number;
  includedPlenumVolume: number;
  /** Volumen de equipos HVAC restado del volumen neto (m³). */
  hvacVolume: number;
  /** Volumen desplazado por mobiliario y equipos (m³). */
  objectsVolume: number;
  /** Volumen de objetos dentro de la altura protegida efectiva (m³). */
  protectedObjectsVolume: number;
  /** Área total instalada de PRV (cm²), suma de área unitaria × unidades. */
  prvInstalledAreaCm2: number;
  featureWarnings: string[];
}

export interface LayoutOptions {
  gap: number;
  aisle: number;
  respectDoor: boolean;
  /** Número máximo de racks por isla (modo 'islands', 4–9). */
  islandSize?: number;
  /** Ángulo de inclinación en grados para el modo 'diagonal' (p. ej. ±30 o ±45). */
  diagonalAngleDeg?: number;
}

export const ROOM_LIMITS = {
  minWidth: 1.8,
  maxWidth: 30,
  minLength: 1.8,
  maxLength: 30,
  minHeight: 2.0,
  maxHeight: 12,
  minProtected: 0.5,
} as const;

export const RACK_LIMITS = {
  minWidth: 0.3,
  maxWidth: 3.0,
  minDepth: 0.3,
  maxDepth: 3.0,
  minHeight: 0.4,
  maxHeight: 6.0,
} as const;

/** Límites de saneamiento/edición de los objetos del recinto. */
export const ROOM_OBJECT_LIMITS = {
  maxItems: 300,
  minDim: 0.05,
  maxDim: 8,
  minHeight: 0.02,
  maxHeight: 12,
  maxVolumeM3: 1000,
  maxLabel: 40,
  maxNotes: 160,
} as const;

/** Medidas estándar de un rack 42U (EIA-310) */
export const DEFAULT_RACK_TEMPLATE: RackDimensions = {
  width: 0.6,
  depth: 1.0,
  height: 2.0,
};

export const RACK_PRESETS: Array<{
  name: string;
  subtitle: string;
  dims: RackDimensions;
}> = [
  { name: '24U', subtitle: '0.60×0.80×1.20', dims: { width: 0.6, depth: 0.8, height: 1.2 } },
  { name: '42U Std', subtitle: '0.60×1.00×2.00', dims: { width: 0.6, depth: 1.0, height: 2.0 } },
  { name: '42U Red', subtitle: '0.80×1.00×2.00', dims: { width: 0.8, depth: 1.0, height: 2.0 } },
  { name: '45U Prof.', subtitle: '0.60×1.20×2.13', dims: { width: 0.6, depth: 1.2, height: 2.13 } },
  { name: '47U Alto', subtitle: '0.80×1.20×2.20', dims: { width: 0.8, depth: 1.2, height: 2.2 } },
];

export const WALL_META: Record<
  WallSide,
  { label: string; short: string; axisHint: string }
> = {
  north: { label: 'Norte', short: 'N', axisHint: 'Z = 0' },
  south: { label: 'Sur', short: 'S', axisHint: 'Z = Largo' },
  east: { label: 'Este', short: 'E', axisHint: 'X = Ancho' },
  west: { label: 'Oeste', short: 'O', axisHint: 'X = 0' },
};

export interface GasAgentSpec {
  id: GasAgent;
  category: AgentCategory;
  composition: string;
  note: string;
  standardRef: string;
  molecularWeight: number;
  defaultDischargeSec: number;
  typicalConcPct: number;
  minConcPct: number;
  maxConcPct: number;
  classAConcPct?: number;
  classBConcPct?: number;
  classCConcPct?: number;
  noaelPct: number;
  loaelPct: number;
  loaelIsGreaterThan?: boolean;
  /** Constantes de volumen específico de vapor S = k1 + k2 * T (m³/kg, T en °C) */
  vaporK1?: number;
  vaporK2?: number;
  /** Densidad del líquido a 20 °C (kg/m³), solo referencia visual para halocarbonos */
  liquidDensityKgM3?: number;
  /** Densidad relativa aproximada frente al aire (1.0 = aire a 20 °C) */
  relativeDensity: number;
  /** CO2 aproximado incluido en la mezcla (%) */
  co2SharePct: number;
  gwp: number;
  odp: number;
  useCase: string;
  summary: string;
  legacyNote?: string;
  accentColor: string;
}

export const AGENT_CATEGORY_META: Record<
  AgentCategory,
  { label: string; short: string; dischargeNote: string; ventingNote: string }
> = {
  inert: {
    label: 'Gases inertes',
    short: 'Inerte',
    dischargeNote: 'Descarga típica: 60 s (hasta 120 s según clase/diseño).',
    ventingNote: 'Alivio típico solo de sobrepresión positiva (+).',
  },
  halocarbon: {
    label: 'Halocarbonos',
    short: 'Halocarbono',
    dischargeNote: 'Descarga típica rápida: ≤ 10 s (vaporización y enfriamiento).',
    ventingNote: 'Considerar pico negativo (enfriamiento) y positivo (expansión).',
  },
};

export const GAS_AGENTS: GasAgentSpec[] = [
  // === GASES INERTES ===
  {
    id: 'IG-541',
    category: 'inert',
    composition: '52% N₂ · 40% Ar · 8% CO₂',
    note: 'Inergen',
    standardRef: 'ISO 14520-15 · NFPA 2001',
    molecularWeight: 34.0,
    defaultDischargeSec: 60,
    typicalConcPct: 40.4,
    minConcPct: 34.2,
    maxConcPct: 52.0,
    noaelPct: 43,
    loaelPct: 52,
    relativeDensity: 1.19,
    co2SharePct: 8,
    gwp: 0,
    odp: 0,
    useCase: 'CPD, salas de control, archivos y zonas ocupables',
    summary: 'El 8% de CO₂ estimula la respiración natural para compensar el descenso de oxígeno durante la evacuación.',
    accentColor: '#0284c7',
  },
  {
    id: 'IG-55',
    category: 'inert',
    composition: '50% N₂ · 50% Ar',
    note: 'Argonite',
    standardRef: 'ISO 14520-14 · NFPA 2001',
    molecularWeight: 33.98,
    defaultDischargeSec: 60,
    typicalConcPct: 37.9,
    minConcPct: 34.2,
    maxConcPct: 52.0,
    noaelPct: 43,
    loaelPct: 52,
    relativeDensity: 1.17,
    co2SharePct: 0,
    gwp: 0,
    odp: 0,
    useCase: 'Salas eléctricas, servidores y telecomunicaciones',
    summary: 'Mezcla balanceada de nitrógeno y argón con densidad cercana al aire, favoreciendo mezcla homogénea sin residuo.',
    accentColor: '#0d9488',
  },
  {
    id: 'IG-100',
    category: 'inert',
    composition: '100% N₂',
    note: 'Nitrógeno',
    standardRef: 'ISO 14520-13 · NFPA 2001',
    molecularWeight: 28.02,
    defaultDischargeSec: 60,
    typicalConcPct: 40.3,
    minConcPct: 34.2,
    maxConcPct: 52.0,
    noaelPct: 43,
    loaelPct: 52,
    relativeDensity: 0.97,
    co2SharePct: 0,
    gwp: 0,
    odp: 0,
    useCase: 'Data centers, galerías y salas técnicas',
    summary: 'Nitrógeno puro de fácil recarga. Al ser levemente más liviano que el aire presenta buen comportamiento frente a fugas bajas.',
    accentColor: '#6366f1',
  },
  {
    id: 'IG-01',
    category: 'inert',
    composition: '100% Ar',
    note: 'Argón',
    standardRef: 'ISO 14520-12 · NFPA 2001',
    molecularWeight: 39.95,
    defaultDischargeSec: 60,
    typicalConcPct: 38.0,
    minConcPct: 34.2,
    maxConcPct: 52.0,
    noaelPct: 43,
    loaelPct: 52,
    relativeDensity: 1.38,
    co2SharePct: 0,
    gwp: 0,
    odp: 0,
    useCase: 'Metales reactivos, museos y equipos sensibles',
    summary: 'Gas noble completamente inerte y más denso que el aire. Exige mayor hermeticidad inferior para sostener el Hold Time.',
    accentColor: '#d97706',
  },

  // === HALOCARBONOS ===
  {
    id: 'FK-5-1-12',
    category: 'halocarbon',
    composition: 'CF₃CF₂C(O)CF(CF₃)₂',
    note: 'Novec 1230',
    standardRef: 'ISO 14520-5 · NFPA 2001',
    molecularWeight: 316.04,
    defaultDischargeSec: 10,
    typicalConcPct: 4.5,
    minConcPct: 4.2,
    maxConcPct: 10.5,
    classAConcPct: 4.5,
    classBConcPct: 5.9,
    classCConcPct: 4.7,
    noaelPct: 10.0,
    loaelPct: 10.0,
    loaelIsGreaterThan: true,
    vaporK1: 0.0664,
    vaporK2: 0.0002741,
    liquidDensityKgM3: 1616,
    relativeDensity: 11.55,
    co2SharePct: 0,
    gwp: 1,
    odp: 0,
    useCase: 'CPD críticos, museos, salas eléctricas y áreas ocupadas',
    summary: 'Fluorocetona de bajo impacto ambiental (GWP=1) y amplio margen de seguridad. Vapor muy denso: el sellado bajo es determinante.',
    accentColor: '#10b981',
  },
  {
    id: 'HFC-227ea',
    category: 'halocarbon',
    composition: 'CF₃CHFCF₃',
    note: 'FM-200',
    standardRef: 'ISO 14520-9 · NFPA 2001',
    molecularWeight: 170.03,
    defaultDischargeSec: 10,
    typicalConcPct: 7.0,
    minConcPct: 6.25,
    maxConcPct: 12.0,
    classAConcPct: 7.0,
    classBConcPct: 8.7,
    classCConcPct: 7.0,
    noaelPct: 9.0,
    loaelPct: 10.5,
    vaporK1: 0.1269,
    vaporK2: 0.000513,
    liquidDensityKgM3: 1410,
    relativeDensity: 6.05,
    co2SharePct: 0,
    gwp: 3220,
    odp: 0,
    useCase: 'Salas de servidores, telecomunicaciones y salas de control',
    summary: 'Halocarbono clásico de descarga rápida (≤10 s) y baja ocupación de cilindros; extingue principalmente por absorción de calor.',
    legacyNote: 'GWP AR4 = 3220: verificar restricciones F-Gas / Kigali según jurisdicción.',
    accentColor: '#0ea5e9',
  },
  {
    id: 'HFC-125',
    category: 'halocarbon',
    composition: 'CHF₂CF₃',
    note: 'FE-25',
    standardRef: 'ISO 14520-8 · NFPA 2001',
    molecularWeight: 120.02,
    defaultDischargeSec: 10,
    typicalConcPct: 8.7,
    minConcPct: 8.0,
    maxConcPct: 13.0,
    classAConcPct: 8.7,
    classBConcPct: 11.3,
    classCConcPct: 9.0,
    noaelPct: 7.5,
    loaelPct: 10.0,
    vaporK1: 0.1825,
    vaporK2: 0.0007,
    liquidDensityKgM3: 1218,
    relativeDensity: 4.23,
    co2SharePct: 0,
    gwp: 3500,
    odp: 0,
    useCase: 'Riesgos clase B, cuartos eléctricos y áreas no ocupadas',
    summary: 'Menor densidad de vapor que FM-200, pero su NOAEL (7.5%) suele quedar por debajo de la concentración de diseño Clase A/B.',
    legacyNote: 'Atención: concentraciones típicas ≥8% superan NOAEL (7.5%). Limitar exposición.',
    accentColor: '#f59e0b',
  },
  {
    id: 'HFC-23',
    category: 'halocarbon',
    composition: 'CHF₃',
    note: 'FE-13',
    standardRef: 'ISO 14520-10 · NFPA 2001',
    molecularWeight: 70.01,
    defaultDischargeSec: 10,
    typicalConcPct: 16.2,
    minConcPct: 14.4,
    maxConcPct: 30.0,
    classAConcPct: 16.2,
    classBConcPct: 16.4,
    classCConcPct: 16.2,
    noaelPct: 30.0,
    loaelPct: 50.0,
    loaelIsGreaterThan: true,
    vaporK1: 0.3164,
    vaporK2: 0.00122,
    liquidDensityKgM3: 807,
    relativeDensity: 2.44,
    co2SharePct: 0,
    gwp: 14800,
    odp: 0,
    useCase: 'Recintos fríos, baja temperatura e inertización',
    summary: 'Excelente margen toxicológico (NOAEL 30%) y alta presión de vapor para ambientes fríos, aunque requiere más volumen y posee muy alto GWP.',
    legacyNote: 'GWP AR4 = 14800: uso altamente restringido en múltiples mercados.',
    accentColor: '#8b5cf6',
  },
  {
    id: 'HFC-236fa',
    category: 'halocarbon',
    composition: 'CF₃CH₂CF₃',
    note: 'FE-36',
    standardRef: 'ISO 14520-11 · NFPA 2001',
    molecularWeight: 152.04,
    defaultDischargeSec: 10,
    typicalConcPct: 8.8,
    minConcPct: 6.4,
    maxConcPct: 15.0,
    classAConcPct: 8.8,
    classBConcPct: 9.8,
    classCConcPct: 8.8,
    noaelPct: 10.0,
    loaelPct: 15.0,
    vaporK1: 0.1413,
    vaporK2: 0.00057,
    liquidDensityKgM3: 1377,
    relativeDensity: 5.44,
    co2SharePct: 0,
    gwp: 9810,
    odp: 0,
    useCase: 'Equipos críticos, telecomunicaciones y aplicaciones especiales',
    summary: 'Halocarbono de baja toxicidad (NOAEL 10%) y alta estabilidad química; su alta densidad de vapor favorece el drenaje por fugas bajas.',
    legacyNote: 'GWP AR4 = 9810: considerar alternativas de menor impacto ambiental.',
    accentColor: '#ec4899',
  },
  {
    id: 'HCFC-Blend-A',
    category: 'halocarbon',
    composition: '82% HCFC-22 · 9.5% -124 · 4.75% -123',
    note: 'NAF S-III',
    standardRef: 'NFPA 2001 (legado)',
    molecularWeight: 92.9,
    defaultDischargeSec: 10,
    typicalConcPct: 8.6,
    minConcPct: 8.6,
    maxConcPct: 14.0,
    classAConcPct: 8.6,
    classBConcPct: 10.2,
    classCConcPct: 8.6,
    noaelPct: 10.0,
    loaelPct: 10.0,
    loaelIsGreaterThan: true,
    vaporK1: 0.2413,
    vaporK2: 0.00088,
    liquidDensityKgM3: 1200,
    relativeDensity: 3.21,
    co2SharePct: 0,
    gwp: 1546,
    odp: 0.048,
    useCase: 'Auditorías de sistemas existentes heredados de Halón 1301',
    summary: 'Mezcla histórica de transición con propiedades próximas al Halón 1301. Incluida para comprensión y auditoría de salas antiguas.',
    legacyNote: 'Agente en eliminación (ODP = 0.048 bajo Protocolo de Montreal); no para instalaciones nuevas.',
    accentColor: '#64748b',
  },
];

export function getGasAgentSpec(id: GasAgent): GasAgentSpec {
  return GAS_AGENTS.find((a) => a.id === id) ?? GAS_AGENTS[0];
}

export const LEAK_PROFILES: Record<
  Exclude<LeakProfile, 'custom'>,
  { label: string; description: string; elaCm2: number; color: string }
> = {
  hermetic: {
    label: 'Hermética',
    description: 'Sellado premium de envolvente, retención prolongada',
    elaCm2: 120,
    color: '#059669',
  },
  good: {
    label: 'Óptima',
    description: 'CPD típico bien sellado que suele superar 10 min',
    elaCm2: 260,
    color: '#0284c7',
  },
  moderate: {
    label: 'Regular',
    description: 'Pasamuros o juntas con fugas moderadas; inspeccionar',
    elaCm2: 440,
    color: '#d97706',
  },
  leaky: {
    label: 'Con fugas',
    description: 'Aberturas sin sellar; el gas drena rápido bajo presión',
    elaCm2: 750,
    color: '#dc2626',
  },
};

export const CYLINDER_SPECS: Record<
  CylinderSpecId,
  { label: string; waterLiters: number; pressureBar: number; approxNm3: number }
> = {
  '80L-200': { label: '80 L · 200 bar', waterLiters: 80, pressureBar: 200, approxNm3: 15.6 },
  '80L-300': { label: '80 L · 300 bar', waterLiters: 80, pressureBar: 300, approxNm3: 22.8 },
  '140L-300': { label: '140 L · 300 bar', waterLiters: 140, pressureBar: 300, approxNm3: 39.8 },
};

export function createDefaultPreferences(): AppPreferences {
  return {
    theme: 'light',
    showGrid: true,
    showAnnotations: true,
    showNozzles: true,
    glassOpacityScale: 1.0,
    dockCollapsed: false,
    showFalseCeiling: true,
    showRaisedFloor: true,
    showWindows: true,
    showLeaks: true,
    showHvac: true,
    showPrv: true,
    showObjects: true,
    dockMetrics: createDefaultDockMetrics(),
    help: {
      showTooltips: true,
      showShortcutHints: true,
      showWelcomeHelp: false,
    },
    keyboard: {
      enabled: true,
      bindings: {},
      disabledGroups: [],
    },
    placement: {
      snapEnabled: true,
      snapStepM: 0.05,
      showGuides: true,
      showCoordsHud: true,
    },
  };
}

export function createDefaultFanTest(): FanTestConfig {
  return {
    standard: 'nfpa2001',
    targetPressurePa: 50,
    leakExponent: 0.65,
    leakProfile: 'good',
    customElaCm2: 260,
    testBaselinePressurePa: 0.6,
    testInsideTempC: 21.2,
    testOutsideTempC: 18.0,
    readings: [],
    lowerLeakageFraction: 0.5,
    holdBiasPressurePa: 0,
    enclosurePressureLimitPa: 500,
    bclaCm2: null,
    holdModel: 'continuous',
    initialConcPct: 44.0,
    minimumHoldConcPct: 34.34,
    requiredHoldTimeMin: 10,
    dischargeTimeSec: 60,
    cylinderSpec: '80L-300',
    designConcPct: 40.4,
    useProtectedVolume: false,
  };
}

export function createDefaultProjectMetadata(): ProjectMetadata {
  return {
    buildingDescription: '',
    buildingAddress: '',
    customerDetails: '',
    operatorName: '',
    testDateTime: '',
    operatorLocation: '',
    floodedVolumeBasis: 'protectedNet',
    fanTesticHoldCalculation: 'auto',
  };
}

export function createDefaultWorkspace(): WorkspaceState {
  return {
    version: WORKSPACE_VERSION,
    room: {
      name: 'Sala CPD-01',
      width: 6.0,
      length: 7.2,
      height: 3.2,
      protectedHeight: 2.35,
    },
    environment: {
      elevationMsnm: 520,
      humidityMedian: 52,
      humidityCurrent: 44,
      tempMedian: 18.5,
      tempCurrent: 21.2,
    },
    door: {
      wall: 'south',
      offset: 1.55,
      width: 1.0,
      height: 2.1,
      fanActive: true,
    },
    features: createDefaultRoomFeatures(),
    racks: [
      { id: 'rack-1', label: 'R-01', width: 0.6, depth: 1.0, height: 2.0, x: 1.55, z: 1.85, rotation: 0 },
      { id: 'rack-2', label: 'R-02', width: 0.6, depth: 1.0, height: 2.0, x: 2.35, z: 1.85, rotation: 0 },
      { id: 'rack-3', label: 'R-03', width: 0.8, depth: 1.1, height: 2.2, x: 3.25, z: 1.85, rotation: 0 },
      { id: 'rack-4', label: 'R-04', width: 0.8, depth: 1.0, height: 2.0, x: 1.65, z: 4.35, rotation: 180 },
      { id: 'rack-5', label: 'R-05', width: 0.6, depth: 1.0, height: 2.0, x: 2.55, z: 4.35, rotation: 180 },
      { id: 'rack-6', label: 'R-06', width: 0.6, depth: 1.0, height: 2.0, x: 3.35, z: 4.35, rotation: 180 },
    ],
    objects: [],
    lastRackTemplate: { ...DEFAULT_RACK_TEMPLATE },
    lastCreatedRackId: 'rack-6',
    nextRackNumber: 7,
    gasAgent: 'IG-541',
    preferences: createDefaultPreferences(),
    fanTest: createDefaultFanTest(),
    project: createDefaultProjectMetadata(),
    updatedAt: new Date().toISOString(),
  };
}
