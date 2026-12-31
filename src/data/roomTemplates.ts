import {
  AppPreferences,
  createDefaultFanTest,
  createDefaultProjectMetadata,
  createDefaultRoomFeatures,
  createDefaultWorkspace,
  DEFAULT_RACK_TEMPLATE,
  DoorConfig,
  EnvironmentConfig,
  GasAgent,
  getGasAgentSpec,
  LeakProfile,
  RackItem,
  RoomConfig,
  RoomFeaturesConfig,
  RoomObject,
  WorkspaceState,
} from '../types/rackvol';
import { getObjectPreset } from './objectCatalog';
import { MINING_TEMPLATES } from './miningTemplates';
import { sanitizeProjectName } from '../utils/projects';
import { computeRoomFeatureSummary } from '../utils/roomFeatures';

export type RoomTemplateId =
  | 'server-room'
  | 'office'
  | 'laboratory'
  | 'library'
  | 'evidence'
  | 'empty'
  | 'mine-ccm'
  | 'mine-ehouse'
  | 'mine-control-room'
  | 'mine-remote-ops'
  | 'mine-site-datacenter'
  | 'mine-underground'
  | 'mine-rectifier'
  | 'mine-port';

export type RoomTemplateGroup = 'general' | 'mineria-cl';

export const ROOM_TEMPLATE_GROUPS: { id: RoomTemplateGroup; label: string }[] = [
  { id: 'general', label: 'Recintos generales' },
  { id: 'mineria-cl', label: 'Minería chilena · práctica (salas ficticias)' },
];

/** Reto didáctico asociado a una plantilla. */
export interface RoomTemplatePractice {
  difficulty: 'Básico' | 'Intermedio' | 'Avanzado';
  goal: string;
  tasks: string[];
}

export interface RoomTemplateRackSeed {
  label: string;
  width: number;
  depth: number;
  height: number;
  x: number;
  z: number;
  rotation: number;
}

export interface RoomTemplateObjectSeed {
  presetId: string;
  label?: string;
  x: number;
  z: number;
  rotation?: number;
  elevation?: number;
  notes?: string;
}

/**
 * Plantilla pura de recinto: solo geometría, estructura y mobiliario de partida.
 * No incluye lecturas de ensayo ni datos FanTestic (siempre se crea con lecturas vacías).
 */
export interface RoomTemplate {
  id: RoomTemplateId;
  group: RoomTemplateGroup;
  name: string;
  subtitle: string;
  description: string;
  room: RoomConfig;
  door: DoorConfig;
  gasAgent: GasAgent;
  racks: RoomTemplateRackSeed[];
  objects: RoomTemplateObjectSeed[];
  /** Advertencia o supuesto de modelado mostrado en la tarjeta. */
  note: string;
  /** Altitud y clima representativos; si faltan se usan los valores por defecto. */
  environment?: EnvironmentConfig;
  /** Estructura del recinto y fugas supuestas por inspeccionar (no son mediciones). */
  features?: RoomFeaturesConfig;
  /** Perfil de fuga supuesto con el que arranca el pre-ensayo. */
  leakProfile?: LeakProfile;
  practice?: RoomTemplatePractice;
}

const RACK_LABEL = (n: number) => `R-${String(n).padStart(2, '0')}`;

export const ROOM_TEMPLATES: RoomTemplate[] = [
  {
    id: 'server-room',
    group: 'general',
    name: 'Sala de servidores',
    subtitle: 'CPD de 6 racks con puesto de trabajo',
    description:
      'Sala técnica con dos filas de racks 42U enfrentadas, UPS, mesa auxiliar y puesto de operación.',
    room: { name: 'Sala de servidores', width: 6.0, length: 7.2, height: 3.2, protectedHeight: 2.35 },
    door: { wall: 'south', offset: 1.55, width: 1.0, height: 2.1, fanActive: true },
    gasAgent: 'IG-541',
    racks: [
      { label: RACK_LABEL(1), width: 0.6, depth: 1.0, height: 2.0, x: 1.55, z: 1.85, rotation: 0 },
      { label: RACK_LABEL(2), width: 0.6, depth: 1.0, height: 2.0, x: 2.35, z: 1.85, rotation: 0 },
      { label: RACK_LABEL(3), width: 0.8, depth: 1.1, height: 2.2, x: 3.25, z: 1.85, rotation: 0 },
      { label: RACK_LABEL(4), width: 0.8, depth: 1.0, height: 2.0, x: 1.65, z: 4.35, rotation: 180 },
      { label: RACK_LABEL(5), width: 0.6, depth: 1.0, height: 2.0, x: 2.55, z: 4.35, rotation: 180 },
      { label: RACK_LABEL(6), width: 0.6, depth: 1.0, height: 2.0, x: 3.35, z: 4.35, rotation: 180 },
    ],
    objects: [
      { presetId: 'ups', label: 'UPS de sala', x: 5.35, z: 1.3, rotation: 0 },
      { presetId: 'mesa-auxiliar', label: 'Mesa de operación', x: 5.35, z: 5.5, rotation: 0 },
      { presetId: 'all-in-one', label: 'Puesto de monitoreo', x: 5.35, z: 5.5, rotation: 0, elevation: 0.55 },
    ],
    note: 'Racks y mobiliario de ejemplo; los volúmenes son estimaciones editables.',
  },
  {
    id: 'office',
    group: 'general',
    name: 'Oficina administrativa',
    subtitle: 'Puestos, reunión y apoyo',
    description:
      'Oficina de 6.4 × 5.4 m con dos escritorios, sillas, archivadores, mesa redonda y dispensador de agua.',
    room: { name: 'Oficina administrativa', width: 6.4, length: 5.4, height: 2.9, protectedHeight: 2.4 },
    door: { wall: 'south', offset: -2.0, width: 1.0, height: 2.1, fanActive: true },
    gasAgent: 'IG-541',
    racks: [],
    objects: [
      { presetId: 'escritorio-largo', label: 'Escritorio norte', x: 2.4, z: 0.55, rotation: 0 },
      { presetId: 'all-in-one', label: 'All-in-one norte', x: 2.0, z: 0.55, rotation: 0, elevation: 0.75 },
      { presetId: 'monitor', label: 'Monitor norte', x: 2.8, z: 0.52, rotation: 0, elevation: 0.75 },
      { presetId: 'silla-oficina', label: 'Silla norte', x: 2.4, z: 1.35, rotation: 0 },
      { presetId: 'escritorio-individual', label: 'Escritorio oeste', x: 0.45, z: 2.6, rotation: 90 },
      { presetId: 'all-in-one', label: 'All-in-one oeste', x: 0.48, z: 2.6, rotation: 90, elevation: 0.75 },
      { presetId: 'archivador', label: 'Archivador este', x: 5.95, z: 1.0, rotation: 0 },
      { presetId: 'estanteria-baja', label: 'Estantería este', x: 5.9, z: 2.4, rotation: 90 },
      { presetId: 'impresora-multifuncional', label: 'Impresora', x: 5.9, z: 2.4, rotation: 90, elevation: 0.75 },
      { presetId: 'mesa-redonda-100', label: 'Mesa de reunión', x: 4.5, z: 3.6, rotation: 0 },
      { presetId: 'dispensador-agua', label: 'Dispensador de agua', x: 5.9, z: 4.6, rotation: 0 },
    ],
    note: 'Recinto sin racks: la envolvente protegida incluye solo mobiliario y equipos.',
  },
  {
    id: 'laboratory',
    group: 'general',
    name: 'Laboratorio de análisis',
    subtitle: 'Mesones, campana y nevera de muestras',
    description:
      'Laboratorio de 7.0 × 6.0 m con mesón lineal, mesón isla, campana extractora, balanza, centrífuga y reactivos.',
    room: { name: 'Laboratorio de análisis', width: 7.0, length: 6.0, height: 3.0, protectedHeight: 2.5 },
    door: { wall: 'south', offset: 0, width: 1.0, height: 2.1, fanActive: true },
    gasAgent: 'IG-541',
    racks: [],
    objects: [
      { presetId: 'meson-lineal', label: 'Mesón lineal', x: 2.0, z: 0.55, rotation: 0 },
      { presetId: 'balanza', label: 'Balanza', x: 1.5, z: 0.55, rotation: 0, elevation: 0.9 },
      { presetId: 'centrifuga', label: 'Centrífuga', x: 2.5, z: 0.55, rotation: 0, elevation: 0.9 },
      { presetId: 'campana-extractor', label: 'Campana extractora', x: 5.8, z: 0.55, rotation: 0 },
      { presetId: 'meson-isla', label: 'Mesón isla', x: 3.5, z: 3.0, rotation: 0 },
      { presetId: 'refrigerador-muestras', label: 'Nevera de muestras', x: 6.5, z: 3.2, rotation: 0 },
      { presetId: 'estanteria-reactivos', label: 'Estantería de reactivos', x: 0.35, z: 3.6, rotation: 90 },
      { presetId: 'silla-laboratorio', label: 'Taburete de isla', x: 3.5, z: 4.4, rotation: 0 },
    ],
    note: 'Los equipos de laboratorio se modelan como volúmenes desplazadores; no simulan vapores.',
  },
  {
    id: 'library',
    group: 'general',
    name: 'Biblioteca y archivo',
    subtitle: 'Estanterías, lectura y depósito',
    description:
      'Archivo de 7.2 × 6.2 m con estanterías dobles en pared, libreros, mesa de lectura y carro de archivo.',
    room: { name: 'Biblioteca y archivo', width: 7.2, length: 6.2, height: 3.1, protectedHeight: 2.5 },
    door: { wall: 'south', offset: 2.4, width: 1.0, height: 2.1, fanActive: true },
    gasAgent: 'IG-541',
    racks: [],
    objects: [
      { presetId: 'estanteria-doble', label: 'Estantería doble 1', x: 1.2, z: 0.35, rotation: 0 },
      { presetId: 'estanteria-doble', label: 'Estantería doble 2', x: 3.1, z: 0.35, rotation: 0 },
      { presetId: 'estanteria-doble', label: 'Estantería doble 3', x: 5.0, z: 0.35, rotation: 0 },
      { presetId: 'librero', label: 'Librero oeste 1', x: 0.35, z: 2.6, rotation: 90 },
      { presetId: 'librero', label: 'Librero oeste 2', x: 0.35, z: 4.2, rotation: 90 },
      { presetId: 'estanteria-simple', label: 'Estantería este', x: 6.85, z: 2.0, rotation: 90 },
      { presetId: 'mesa-lectura', label: 'Mesa de lectura', x: 3.4, z: 3.3, rotation: 0 },
      { presetId: 'silla-oficina', label: 'Silla de lectura', x: 2.2, z: 3.3, rotation: 0 },
      { presetId: 'carro-archivo', label: 'Carro de archivo', x: 5.9, z: 4.6, rotation: 0 },
    ],
    note: 'Material almacenado representado como volumen sólido estimado por mueble.',
  },
  {
    id: 'evidence',
    group: 'general',
    name: 'Bodega de evidencia',
    subtitle: 'Estanterías metálicas y registro',
    description:
      'Bodega de 5.2 × 6.8 m con estanterías metálicas, armario, taquillas, mesa de registro y cajas de evidencia.',
    room: { name: 'Bodega de evidencia', width: 5.2, length: 6.8, height: 2.9, protectedHeight: 2.4 },
    door: { wall: 'south', offset: -1.5, width: 1.0, height: 2.1, fanActive: true },
    gasAgent: 'IG-541',
    racks: [],
    objects: [
      { presetId: 'estanteria-metalica', label: 'Estantería metálica 1', x: 1.0, z: 0.45, rotation: 0 },
      { presetId: 'estanteria-metalica', label: 'Estantería metálica 2', x: 2.6, z: 0.45, rotation: 0 },
      { presetId: 'estanteria-metalica', label: 'Estantería metálica 3', x: 4.2, z: 0.45, rotation: 0 },
      { presetId: 'armario-evidencia', label: 'Armario de evidencia', x: 0.4, z: 2.6, rotation: 90 },
      { presetId: 'taquilla', label: 'Taquilla 1', x: 4.85, z: 2.2, rotation: 0 },
      { presetId: 'taquilla', label: 'Taquilla 2', x: 4.85, z: 3.0, rotation: 0 },
      { presetId: 'mesa-registro', label: 'Mesa de registro', x: 2.6, z: 4.9, rotation: 0 },
      { presetId: 'caja-evidencia', label: 'Caja de evidencia 1', x: 2.3, z: 4.85, rotation: 0, elevation: 0.78 },
      { presetId: 'caja-evidencia', label: 'Caja de evidencia 2', x: 2.9, z: 4.85, rotation: 0, elevation: 0.78 },
    ],
    note: 'Las cajas se apoyan sobre la mesa de registro (elevación 0.78 m).',
  },
  {
    id: 'empty',
    group: 'general',
    name: 'Sala vacía',
    subtitle: 'Recinto en blanco de 5 × 5 m',
    description:
      'Recinto vacío sin racks ni mobiliario, listo para dimensionar y distribuir desde cero.',
    room: { name: 'Sala vacía', width: 5.0, length: 5.0, height: 3.0, protectedHeight: 2.5 },
    door: { wall: 'south', offset: 0, width: 1.0, height: 2.1, fanActive: true },
    gasAgent: 'IG-541',
    racks: [],
    objects: [],
    note: 'Sin elementos interiores: volumen bruto igual al neto inicial.',
  },
  ...MINING_TEMPLATES,
];

export function getRoomTemplate(id: RoomTemplateId): RoomTemplate {
  return ROOM_TEMPLATES.find((t) => t.id === id) ?? ROOM_TEMPLATES.find((t) => t.id === 'empty')!;
}

/**
 * Construye un `WorkspaceState` completo a partir de una plantilla.
 * - Racks y objetos toman dimensiones/volumen del catálogo (`OBJECT_PRESETS`).
 * - El ensayo arranca limpio: `fanTest.readings = []`, sin lecturas manuales ni DEMO.
 * - Respeta las preferencias del usuario (tema, capas, teclado, etc.) si se pasan.
 */
export function createWorkspaceFromTemplate(
  templateId: RoomTemplateId,
  options?: { name?: string; preferences?: AppPreferences }
): WorkspaceState {
  const template = getRoomTemplate(templateId);
  const fresh = createDefaultWorkspace();
  const roomName = sanitizeProjectName(options?.name || template.name, template.name);

  fresh.room = { ...template.room, name: roomName };
  fresh.door = { ...template.door };
  fresh.features = template.features
    ? structuredClone(template.features)
    : createDefaultRoomFeatures();
  fresh.environment = { ...(template.environment ?? fresh.environment) };
  fresh.gasAgent = template.gasAgent;

  const racks: RackItem[] = template.racks.map((seed, idx) => ({
    id: `rack-${idx + 1}`,
    label: seed.label || RACK_LABEL(idx + 1),
    width: seed.width,
    depth: seed.depth,
    height: seed.height,
    x: seed.x,
    z: seed.z,
    rotation: seed.rotation,
  }));
  fresh.racks = racks;

  const objects: RoomObject[] = [];
  template.objects.forEach((seed) => {
    const preset = getObjectPreset(seed.presetId);
    if (!preset) return;
    const idx = objects.length;
    const object: RoomObject = {
      id: `obj-tpl-${idx + 1}`,
      presetId: preset.id,
      label: (seed.label || preset.name).slice(0, 40),
      category: preset.category,
      width: preset.width,
      depth: preset.depth,
      height: preset.height,
      x: seed.x,
      z: seed.z,
      rotation: seed.rotation ?? 0,
      elevation: seed.elevation ?? 0,
      footprint: preset.footprint,
      volumeMode: preset.volumeMode,
      volumeM3: preset.displacedVolumeM3,
    };
    if (seed.notes) object.notes = seed.notes.slice(0, 160);
    objects.push(object);
  });
  fresh.objects = objects;

  const lastRack = racks[racks.length - 1];
  fresh.lastRackTemplate = lastRack
    ? { width: lastRack.width, depth: lastRack.depth, height: lastRack.height }
    : { ...DEFAULT_RACK_TEMPLATE };
  fresh.lastCreatedRackId = lastRack ? lastRack.id : null;
  fresh.nextRackNumber = racks.length + 1;

  // Ensayo y metadatos siempre limpios: una plantilla no fabrica lecturas ni datos de campo.
  fresh.fanTest = createDefaultFanTest();
  if (template.leakProfile) fresh.fanTest.leakProfile = template.leakProfile;
  const lowerFraction = computeRoomFeatureSummary(fresh.room, fresh.features).leakLowerFraction;
  if (lowerFraction !== null) {
    fresh.fanTest.lowerLeakageFraction = Math.round(lowerFraction * 100) / 100;
  }
  // Otro agente implica otras concentraciones: mismo criterio que al cambiarlo en la app.
  if (template.gasAgent !== 'IG-541') {
    const spec = getGasAgentSpec(template.gasAgent);
    fresh.fanTest.designConcPct = spec.typicalConcPct;
    fresh.fanTest.initialConcPct = spec.typicalConcPct;
    fresh.fanTest.minimumHoldConcPct = Math.round(spec.typicalConcPct * 85) / 100;
    fresh.fanTest.dischargeTimeSec = spec.defaultDischargeSec;
  }
  fresh.project = createDefaultProjectMetadata();
  if (options?.preferences) {
    fresh.preferences = { ...options.preferences };
  }
  fresh.updatedAt = new Date().toISOString();
  return fresh;
}
