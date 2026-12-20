import {
  AppPreferences,
  createDefaultFanTest,
  createDefaultPreferences,
  createDefaultProjectMetadata,
  createDefaultRoomFeatures,
  createDefaultWorkspace,
  CylinderSpecId,
  DEFAULT_RACK_TEMPLATE,
  DockMetricId,
  FanTestDirection,
  FanTestReading,
  FanTesticHoldCalculation,
  FloodedVolumeBasis,
  GAS_AGENTS,
  GasAgent,
  HoldModel,
  HvacMount,
  HvacUnitKind,
  IntegrityStandard,
  LeakProfile,
  LeakSide,
  LeakSurface,
  ObjectCategory,
  ObjectFootprint,
  ObjectVolumeMode,
  OperatorLocation,
  ProjectMetadata,
  PrvMount,
  RACK_LIMITS,
  RackItem,
  ROOM_FEATURE_LIMITS,
  ROOM_LIMITS,
  ROOM_OBJECT_LIMITS,
  RoomConfig,
  RoomFeaturesConfig,
  RoomObject,
  ThemeMode,
  WallSide,
  WORKSPACE_VERSION,
  WorkspaceState,
} from '../types/rackvol';
import { getObjectPreset, OBJECT_CATEGORIES } from '../data/objectCatalog';
import { clampDoorToRoom, normalizeAngle } from '../utils/rackLayout';
import { clampHvacUnitToRoom } from '../utils/roomFeatures';
import { fitObjectToRoom } from '../utils/objectGeometry';
import {
  ProjectSummary,
  sanitizeProjectName,
  summarizeProject,
} from '../utils/projects';

const DB_NAME = 'rackvol_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const ACTIVE_KEY = 'active_project';
const CURRENT_PROJECT_KEY = 'current_project_id';
const PROJECTS_INDEX_KEY = 'projects_index';
const PROJECT_PREFIX = 'project:';
const FALLBACK_KEY = 'rackvol_workspace_fallback_v1';
const LOCAL_PROJECTS_KEY = 'rackvol_projects_index_v1';
const LOCAL_PROJECT_PREFIX = 'rackvol_project_v1:';
const LOCAL_ACTIVE_ID_KEY = 'rackvol_active_project_id_v1';

export type StorageBackend = 'indexeddb' | 'localstorage' | 'memory';

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

const VALID_WALLS: WallSide[] = ['north', 'south', 'east', 'west'];
const VALID_AGENTS: GasAgent[] = GAS_AGENTS.map((a) => a.id);
const VALID_THEMES: ThemeMode[] = ['light', 'dark'];
const VALID_LEAKS: LeakProfile[] = ['hermetic', 'good', 'moderate', 'leaky', 'custom'];
const VALID_CYLS: CylinderSpecId[] = ['80L-200', '80L-300', '140L-300'];
const VALID_INTEGRITY_STANDARDS: IntegrityStandard[] = ['nfpa2001', 'iso14520'];
const VALID_HOLD_MODELS: HoldModel[] = ['sharp', 'wide', 'continuous'];
const VALID_FAN_DIRECTIONS: FanTestDirection[] = ['pressurize', 'depressurize'];
const VALID_HVAC_KINDS: HvacUnitKind[] = ['split', 'cassette', 'precision', 'in-row', 'other'];
const VALID_HVAC_MOUNTS: HvacMount[] = ['floor', 'ceiling', 'wall'];
const VALID_LEAK_SURFACES: LeakSurface[] = ['wall', 'ceiling', 'floor'];
const VALID_LEAK_SIDES: LeakSide[] = ['lower', 'upper'];
const VALID_PRV_MOUNTS: PrvMount[] = ['wall', 'ceiling'];
const VALID_OBJECT_CATEGORIES: ObjectCategory[] = OBJECT_CATEGORIES;
const VALID_OBJECT_FOOTPRINTS: ObjectFootprint[] = ['box', 'l-shape', 'cylinder'];
const VALID_OBJECT_VOLUME_MODES: ObjectVolumeMode[] = ['preset', 'solid', 'none', 'custom'];
const VALID_OPERATOR_LOCATIONS: OperatorLocation[] = ['', 'inside', 'outside'];
const VALID_FLOODED_VOLUME_BASES: FloodedVolumeBasis[] = ['protectedNet', 'net', 'gross'];
const VALID_FANTESTIC_HOLD_CALCS: FanTesticHoldCalculation[] = [
  'auto',
  'continuous',
  'descending',
  'extended',
];

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function uniqueId(base: string, used: Set<string>): string {
  let candidate = base.slice(0, 64);
  let n = 2;
  while (used.has(candidate)) {
    candidate = `${base.slice(0, 58)}-${n}`;
    n += 1;
  }
  used.add(candidate);
  return candidate;
}

function sanitizeRoomFeatures(
  raw: unknown,
  room: RoomConfig,
  def: RoomFeaturesConfig
): RoomFeaturesConfig {
  const f = (raw && typeof raw === 'object' ? raw : {}) as Partial<RoomFeaturesConfig>;
  const wallLength = (wall: WallSide) =>
    wall === 'north' || wall === 'south' ? room.width : room.length;
  const wallHalf = (wall: WallSide) => Math.max(0, wallLength(wall) / 2);

  const rfRaw = (f.raisedFloor && typeof f.raisedFloor === 'object'
    ? f.raisedFloor
    : {}) as Partial<RoomFeaturesConfig['raisedFloor']>;
  const maxPlenum = Math.min(
    ROOM_FEATURE_LIMITS.raisedFloor.maxPlenum,
    Math.max(ROOM_FEATURE_LIMITS.raisedFloor.minPlenum, room.height - 0.5)
  );
  const raisedFloor = {
    enabled: boolOr(rfRaw.enabled, def.raisedFloor.enabled),
    plenumHeight: clampNum(
      rfRaw.plenumHeight,
      ROOM_FEATURE_LIMITS.raisedFloor.minPlenum,
      maxPlenum,
      def.raisedFloor.plenumHeight
    ),
    includePlenumVolume: boolOr(
      rfRaw.includePlenumVolume,
      def.raisedFloor.includePlenumVolume
    ),
  };

  const fcRaw = (f.falseCeiling && typeof f.falseCeiling === 'object'
    ? f.falseCeiling
    : {}) as Partial<RoomFeaturesConfig['falseCeiling']>;
  // La altura del cielo falso se mide desde el piso terminado.
  const maxCeilingRel = Math.max(0.1, room.height - (raisedFloor.enabled ? raisedFloor.plenumHeight : 0));
  const ceilingMin = Math.min(ROOM_FEATURE_LIMITS.falseCeiling.minHeight, maxCeilingRel);
  const falseCeiling = {
    enabled: boolOr(fcRaw.enabled, def.falseCeiling.enabled),
    height: clampNum(
      fcRaw.height,
      ceilingMin,
      maxCeilingRel,
      Math.min(def.falseCeiling.height, maxCeilingRel)
    ),
    includePlenumVolume: boolOr(
      fcRaw.includePlenumVolume,
      def.falseCeiling.includePlenumVolume
    ),
  };

  const windowUsed = new Set<string>();
  const rawWindows: unknown[] = Array.isArray(f.windows) ? (f.windows as unknown[]) : [];
  const windows = rawWindows
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, ROOM_FEATURE_LIMITS.windows.maxItems)
    .map((item, idx) => {
      const wall: WallSide = VALID_WALLS.includes(item.wall as WallSide)
        ? (item.wall as WallSide)
        : 'north';
      const maxWidth = Math.min(
        ROOM_FEATURE_LIMITS.windows.maxWidth,
        Math.max(ROOM_FEATURE_LIMITS.windows.minWidth, wallLength(wall) - 0.1)
      );
      const width = clampNum(
        item.width,
        ROOM_FEATURE_LIMITS.windows.minWidth,
        maxWidth,
        Math.min(0.8, maxWidth)
      );
      const maxHeight = Math.min(
        ROOM_FEATURE_LIMITS.windows.maxHeight,
        Math.max(ROOM_FEATURE_LIMITS.windows.minHeight, room.height - 0.1)
      );
      const height = clampNum(
        item.height,
        ROOM_FEATURE_LIMITS.windows.minHeight,
        maxHeight,
        Math.min(1.2, maxHeight)
      );
      const maxSill = Math.max(0, room.height - height);
      const sillHeight = clampNum(item.sillHeight, 0, maxSill, Math.min(0.9, maxSill));
      const offMax = Math.max(0, wallHalf(wall) - 0.05);
      const offset = clampNum(item.offset, -offMax, offMax, 0);
      const rawId = typeof item.id === 'string' ? item.id.trim() : '';
      return {
        id: uniqueId(rawId || `win-${idx + 1}`, windowUsed),
        label:
          typeof item.label === 'string' && item.label.trim()
            ? item.label.trim().slice(0, 32)
            : `Ventana ${idx + 1}`,
        wall,
        offset,
        width,
        height,
        sillHeight,
      };
    });

  const leakUsed = new Set<string>();
  const rawLeaks: unknown[] = Array.isArray(f.leaks) ? (f.leaks as unknown[]) : [];
  const leaks = rawLeaks
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, ROOM_FEATURE_LIMITS.leaks.maxItems)
    .map((item, idx) => {
      const surface: LeakSurface = VALID_LEAK_SURFACES.includes(item.surface as LeakSurface)
        ? (item.surface as LeakSurface)
        : 'wall';
      const wall: WallSide | null =
        surface === 'wall'
          ? VALID_WALLS.includes(item.wall as WallSide)
            ? (item.wall as WallSide)
            : 'north'
          : null;
      const offMax = wall
        ? Math.max(0, wallHalf(wall) - 0.05)
        : Math.max(0, room.width / 2 - 0.05);
      const offset = clampNum(item.offset, -offMax, offMax, 0);
      const height = clampNum(item.height, 0, room.height, Math.min(0.3, room.height));
      const side: LeakSide = VALID_LEAK_SIDES.includes(item.side as LeakSide)
        ? (item.side as LeakSide)
        : 'lower';
      const rawId = typeof item.id === 'string' ? item.id.trim() : '';
      return {
        id: uniqueId(rawId || `leak-${idx + 1}`, leakUsed),
        label:
          typeof item.label === 'string' && item.label.trim()
            ? item.label.trim().slice(0, 32)
            : `Fuga ${idx + 1}`,
        surface,
        wall,
        offset,
        height,
        areaCm2: clampNum(
          item.areaCm2,
          ROOM_FEATURE_LIMITS.leaks.minAreaCm2,
          ROOM_FEATURE_LIMITS.leaks.maxAreaCm2,
          10
        ),
        side,
        notes:
          typeof item.notes === 'string' ? item.notes.trim().slice(0, 160) : '',
      };
    });

  const hvacUsed = new Set<string>();
  const rawHvac: unknown[] = Array.isArray(f.hvacUnits) ? (f.hvacUnits as unknown[]) : [];
  const hvacUnits = rawHvac
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, ROOM_FEATURE_LIMITS.hvac.maxItems)
    .map((item, idx) => {
      const kind: HvacUnitKind = VALID_HVAC_KINDS.includes(item.kind as HvacUnitKind)
        ? (item.kind as HvacUnitKind)
        : 'split';
      const mount: HvacMount = VALID_HVAC_MOUNTS.includes(item.mount as HvacMount)
        ? (item.mount as HvacMount)
        : 'floor';
      const maxW = Math.min(ROOM_FEATURE_LIMITS.hvac.maxDim, Math.max(ROOM_FEATURE_LIMITS.hvac.minDim, room.width));
      const maxD = Math.min(ROOM_FEATURE_LIMITS.hvac.maxDim, Math.max(ROOM_FEATURE_LIMITS.hvac.minDim, room.length));
      const maxH = Math.min(ROOM_FEATURE_LIMITS.hvac.maxDim, Math.max(ROOM_FEATURE_LIMITS.hvac.minDim, room.height));
      const rawId = typeof item.id === 'string' ? item.id.trim() : '';
      return {
        id: uniqueId(rawId || `hvac-${idx + 1}`, hvacUsed),
        label:
          typeof item.label === 'string' && item.label.trim()
            ? item.label.trim().slice(0, 32)
            : `Clima ${idx + 1}`,
        kind,
        width: clampNum(item.width, ROOM_FEATURE_LIMITS.hvac.minDim, maxW, Math.min(0.9, maxW)),
        depth: clampNum(item.depth, ROOM_FEATURE_LIMITS.hvac.minDim, maxD, Math.min(0.3, maxD)),
        height: clampNum(item.height, ROOM_FEATURE_LIMITS.hvac.minDim, maxH, Math.min(0.3, maxH)),
        x: clampNum(item.x, 0, room.width, room.width / 2),
        z: clampNum(item.z, 0, room.length, room.length / 2),
        rotation: normalizeAngle(clampNum(item.rotation, -3600, 3600, 0)),
        mount,
        mountHeight: clampNum(item.mountHeight, 0, room.height, Math.min(1.8, room.height)),
        subtractVolume: boolOr(item.subtractVolume, false),
      };
    })
    .map((unit) => clampHvacUnitToRoom(unit, room));

  const prvUsed = new Set<string>();
  const rawPrvs: unknown[] = Array.isArray(f.prvs) ? (f.prvs as unknown[]) : [];
  const prvs = rawPrvs
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, ROOM_FEATURE_LIMITS.prvs.maxItems)
    .map((item, idx) => {
      const mount: PrvMount = VALID_PRV_MOUNTS.includes(item.mount as PrvMount)
        ? (item.mount as PrvMount)
        : 'wall';
      const wall: WallSide | null =
        mount === 'wall'
          ? VALID_WALLS.includes(item.wall as WallSide)
            ? (item.wall as WallSide)
            : 'north'
          : null;
      const offMax = wall ? Math.max(0, wallHalf(wall) - 0.05) : 0;
      const rawId = typeof item.id === 'string' ? item.id.trim() : '';
      return {
        id: uniqueId(rawId || `prv-${idx + 1}`, prvUsed),
        label:
          typeof item.label === 'string' && item.label.trim()
            ? item.label.trim().slice(0, 32)
            : `PRV ${idx + 1}`,
        mount,
        wall,
        offset: clampNum(item.offset, -offMax, offMax, 0),
        height: clampNum(item.height, 0, room.height, Math.min(2.2, room.height)),
        areaCm2: clampNum(
          item.areaCm2,
          ROOM_FEATURE_LIMITS.prvs.minAreaCm2,
          ROOM_FEATURE_LIMITS.prvs.maxAreaCm2,
          100
        ),
        count: Math.round(
          clampNum(
            item.count,
            ROOM_FEATURE_LIMITS.prvs.minUnits,
            ROOM_FEATURE_LIMITS.prvs.maxUnits,
            1
          )
        ),
        openPressurePa: clampNum(
          item.openPressurePa,
          ROOM_FEATURE_LIMITS.prvs.minOpenPressurePa,
          ROOM_FEATURE_LIMITS.prvs.maxOpenPressurePa,
          500
        ),
      };
    });

  return { falseCeiling, raisedFloor, windows, leaks, hvacUnits, prvs };
}

function sanitizeRoomObjects(raw: unknown, room: RoomConfig): RoomObject[] {
  if (!Array.isArray(raw)) return [];
  const used = new Set<string>();
  const maxW = Math.min(
    ROOM_OBJECT_LIMITS.maxDim,
    Math.max(ROOM_OBJECT_LIMITS.minDim, room.width)
  );
  const maxD = Math.min(
    ROOM_OBJECT_LIMITS.maxDim,
    Math.max(ROOM_OBJECT_LIMITS.minDim, room.length)
  );
  const maxH = Math.min(
    ROOM_OBJECT_LIMITS.maxHeight,
    Math.max(ROOM_OBJECT_LIMITS.minHeight, room.height)
  );

  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, ROOM_OBJECT_LIMITS.maxItems)
    .map((item, idx) => {
      const rawPresetId = typeof item.presetId === 'string' ? item.presetId.trim().slice(0, 64) : '';
      const preset = rawPresetId ? getObjectPreset(rawPresetId) : undefined;
      const presetId = rawPresetId || preset?.id || 'custom';

      const category: ObjectCategory = VALID_OBJECT_CATEGORIES.includes(
        item.category as ObjectCategory
      )
        ? (item.category as ObjectCategory)
        : (preset?.category ?? 'oficina');
      const footprint: ObjectFootprint = VALID_OBJECT_FOOTPRINTS.includes(
        item.footprint as ObjectFootprint
      )
        ? (item.footprint as ObjectFootprint)
        : (preset?.footprint ?? 'box');
      const volumeMode: ObjectVolumeMode = VALID_OBJECT_VOLUME_MODES.includes(
        item.volumeMode as ObjectVolumeMode
      )
        ? (item.volumeMode as ObjectVolumeMode)
        : (preset?.volumeMode ?? 'solid');

      const width = clampNum(
        item.width,
        ROOM_OBJECT_LIMITS.minDim,
        maxW,
        Math.min(preset?.width ?? 0.6, maxW)
      );
      const depth = clampNum(
        item.depth,
        ROOM_OBJECT_LIMITS.minDim,
        maxD,
        Math.min(preset?.depth ?? 0.45, maxD)
      );
      const height = clampNum(
        item.height,
        ROOM_OBJECT_LIMITS.minHeight,
        maxH,
        Math.min(preset?.height ?? 0.75, maxH)
      );
      const bboxVolume = width * depth * height;
      let volumeM3: number;
      if (volumeMode === 'none') {
        volumeM3 = 0;
      } else if (volumeMode === 'solid') {
        volumeM3 = bboxVolume;
      } else {
        const fallback = preset
          ? Math.min(preset.displacedVolumeM3, ROOM_OBJECT_LIMITS.maxVolumeM3)
          : Math.min(bboxVolume, ROOM_OBJECT_LIMITS.maxVolumeM3);
        volumeM3 = clampNum(item.volumeM3, 0, ROOM_OBJECT_LIMITS.maxVolumeM3, fallback);
      }

      const rawLabel =
        typeof item.label === 'string' && item.label.trim()
          ? item.label.trim()
          : preset?.name || `Objeto ${idx + 1}`;
      const rawId = typeof item.id === 'string' ? item.id.trim() : '';
      const rawNotes = typeof item.notes === 'string' ? item.notes.trim() : '';

      const object: RoomObject = {
        id: uniqueId(rawId || `obj-${idx + 1}`, used),
        presetId,
        label: rawLabel.slice(0, ROOM_OBJECT_LIMITS.maxLabel),
        category,
        width,
        depth,
        height,
        x: clampNum(item.x, 0, room.width, room.width / 2),
        z: clampNum(item.z, 0, room.length, room.length / 2),
        rotation: normalizeAngle(clampNum(item.rotation, -3600, 3600, 0)),
        elevation: clampNum(item.elevation, 0, room.height, 0),
        footprint,
        volumeMode,
        volumeM3,
      };
      if (rawNotes) {
        object.notes = rawNotes.slice(0, ROOM_OBJECT_LIMITS.maxNotes);
      }
      return fitObjectToRoom(object, room);
    });
}

export function sanitizeWorkspace(raw: unknown): WorkspaceState {
  const def = createDefaultWorkspace();
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Partial<WorkspaceState>;

  const r = obj.room ?? def.room;
  const width = clampNum(r.width, ROOM_LIMITS.minWidth, ROOM_LIMITS.maxWidth, def.room.width);
  const length = clampNum(r.length, ROOM_LIMITS.minLength, ROOM_LIMITS.maxLength, def.room.length);
  const height = clampNum(r.height, ROOM_LIMITS.minHeight, ROOM_LIMITS.maxHeight, def.room.height);
  const protectedHeight = clampNum(
    r.protectedHeight,
    ROOM_LIMITS.minProtected,
    height,
    Math.min(def.room.protectedHeight, height)
  );
  const room = {
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 60) : def.room.name,
    width,
    length,
    height,
    protectedHeight,
  };

  const e = obj.environment ?? def.environment;
  const environment = {
    elevationMsnm: clampNum(e.elevationMsnm, -500, 9000, def.environment.elevationMsnm),
    humidityMedian: clampNum(e.humidityMedian, 0, 100, def.environment.humidityMedian),
    humidityCurrent: clampNum(e.humidityCurrent, 0, 100, def.environment.humidityCurrent),
    tempMedian: clampNum(e.tempMedian, -50, 70, def.environment.tempMedian),
    tempCurrent: clampNum(e.tempCurrent, -50, 70, def.environment.tempCurrent),
  };

  const features = sanitizeRoomFeatures(obj.features, room, createDefaultRoomFeatures());

  const d = obj.door ?? def.door;
  const wall: WallSide = VALID_WALLS.includes(d.wall as WallSide) ? (d.wall as WallSide) : def.door.wall;
  const door = clampDoorToRoom(
    {
      wall,
      offset: clampNum(d.offset, -20, 20, def.door.offset),
      width: clampNum(d.width, 0.65, 1.8, def.door.width),
      height: clampNum(d.height, 1.5, 2.6, def.door.height),
      fanActive: typeof d.fanActive === 'boolean' ? d.fanActive : true,
    },
    room
  );

  const racks: RackItem[] = Array.isArray(obj.racks)
    ? obj.racks
        .filter((item): item is RackItem => Boolean(item && typeof item === 'object'))
        .map((item, idx) => ({
          id: typeof item.id === 'string' && item.id ? item.id : `rack-${idx + 1}`,
          label:
            typeof item.label === 'string' && item.label.trim()
              ? item.label.trim().slice(0, 24)
              : `R-${String(idx + 1).padStart(2, '0')}`,
          width: clampNum(item.width, RACK_LIMITS.minWidth, RACK_LIMITS.maxWidth, DEFAULT_RACK_TEMPLATE.width),
          depth: clampNum(item.depth, RACK_LIMITS.minDepth, RACK_LIMITS.maxDepth, DEFAULT_RACK_TEMPLATE.depth),
          height: clampNum(item.height, RACK_LIMITS.minHeight, RACK_LIMITS.maxHeight, DEFAULT_RACK_TEMPLATE.height),
          x: clampNum(item.x, 0, room.width, room.width / 2),
          z: clampNum(item.z, 0, room.length, room.length / 2),
          rotation: normalizeAngle(clampNum(item.rotation, -3600, 3600, 0)),
        }))
    : def.racks;

  const objects = sanitizeRoomObjects(obj.objects, room);

  const tpl = obj.lastRackTemplate ?? DEFAULT_RACK_TEMPLATE;
  const lastRackTemplate = {
    width: clampNum(tpl.width, RACK_LIMITS.minWidth, RACK_LIMITS.maxWidth, DEFAULT_RACK_TEMPLATE.width),
    depth: clampNum(tpl.depth, RACK_LIMITS.minDepth, RACK_LIMITS.maxDepth, DEFAULT_RACK_TEMPLATE.depth),
    height: clampNum(tpl.height, RACK_LIMITS.minHeight, RACK_LIMITS.maxHeight, DEFAULT_RACK_TEMPLATE.height),
  };

  const gasAgent: GasAgent = VALID_AGENTS.includes(obj.gasAgent as GasAgent)
    ? (obj.gasAgent as GasAgent)
    : def.gasAgent;

  const nextRackNumber = Math.max(
    racks.length + 1,
    Math.floor(clampNum(obj.nextRackNumber, 1, 99999, racks.length + 1))
  );

  const defPref = createDefaultPreferences();
  const pRaw = (obj.preferences && typeof obj.preferences === 'object'
    ? obj.preferences
    : {}) as Partial<AppPreferences>;
  const rawDock = (pRaw.dockMetrics && typeof pRaw.dockMetrics === 'object'
    ? pRaw.dockMetrics
    : {}) as Partial<Record<DockMetricId, boolean>>;
  const dockMetrics = { ...defPref.dockMetrics };
  for (const key of Object.keys(defPref.dockMetrics) as DockMetricId[]) {
    if (typeof rawDock[key] === 'boolean') dockMetrics[key] = rawDock[key] as boolean;
  }

  const helpRaw = (pRaw.help && typeof pRaw.help === 'object'
    ? pRaw.help
    : {}) as Partial<typeof defPref.help>;
  const keyboardRaw = (pRaw.keyboard && typeof pRaw.keyboard === 'object'
    ? pRaw.keyboard
    : {}) as Partial<typeof defPref.keyboard>;
  const placementRaw = (pRaw.placement && typeof pRaw.placement === 'object'
    ? pRaw.placement
    : {}) as Partial<typeof defPref.placement>;

  const bindings: Record<string, string> = {};
  if (
    keyboardRaw.bindings &&
    typeof keyboardRaw.bindings === 'object' &&
    !Array.isArray(keyboardRaw.bindings)
  ) {
    let count = 0;
    for (const [rawKey, rawVal] of Object.entries(
      keyboardRaw.bindings as Record<string, unknown>
    )) {
      if (count >= 48) break;
      const key = rawKey.trim().slice(0, 48);
      if (!key || ['__proto__', 'constructor', 'prototype'].includes(key)) continue;
      if (typeof rawVal !== 'string') continue;
      const val = rawVal.trim().slice(0, 32);
      if (!val) continue;
      bindings[key] = val;
      count += 1;
    }
  }

  const VALID_SHORTCUT_GROUPS: string[] = [
    'racks',
    'vista',
    'simulacion',
    'ayuda',
    'posicionamiento',
    'edicion',
  ];
  const disabledGroups = Array.isArray((keyboardRaw as { disabledGroups?: unknown }).disabledGroups)
    ? Array.from(
        new Set(
          ((keyboardRaw as { disabledGroups?: unknown[] }).disabledGroups ?? []).filter(
            (g): g is AppPreferences['keyboard']['disabledGroups'][number] =>
              typeof g === 'string' && VALID_SHORTCUT_GROUPS.includes(g)
          )
        )
      )
    : [];

  const preferences: AppPreferences = {
    theme: VALID_THEMES.includes(pRaw.theme as ThemeMode) ? (pRaw.theme as ThemeMode) : defPref.theme,
    showGrid: boolOr(pRaw.showGrid, defPref.showGrid),
    showAnnotations: boolOr(pRaw.showAnnotations, defPref.showAnnotations),
    showNozzles: boolOr(pRaw.showNozzles, defPref.showNozzles),
    glassOpacityScale: clampNum(pRaw.glassOpacityScale, 0.35, 2.0, defPref.glassOpacityScale),
    dockCollapsed: boolOr(pRaw.dockCollapsed, defPref.dockCollapsed),
    showFalseCeiling: boolOr(pRaw.showFalseCeiling, defPref.showFalseCeiling),
    showRaisedFloor: boolOr(pRaw.showRaisedFloor, defPref.showRaisedFloor),
    showWindows: boolOr(pRaw.showWindows, defPref.showWindows),
    showLeaks: boolOr(pRaw.showLeaks, defPref.showLeaks),
    showHvac: boolOr(pRaw.showHvac, defPref.showHvac),
    showPrv: boolOr(pRaw.showPrv, defPref.showPrv),
    showObjects: boolOr(pRaw.showObjects, defPref.showObjects),
    dockMetrics,
    help: {
      showTooltips: boolOr(helpRaw.showTooltips, defPref.help.showTooltips),
      showShortcutHints: boolOr(helpRaw.showShortcutHints, defPref.help.showShortcutHints),
      showWelcomeHelp: boolOr(helpRaw.showWelcomeHelp, defPref.help.showWelcomeHelp),
    },
    keyboard: {
      enabled: boolOr(keyboardRaw.enabled, defPref.keyboard.enabled),
      bindings,
      disabledGroups,
    },
    placement: {
      snapEnabled: boolOr(placementRaw.snapEnabled, defPref.placement.snapEnabled),
      snapStepM: clampNum(placementRaw.snapStepM, 0.01, 1, defPref.placement.snapStepM),
      showGuides: boolOr(placementRaw.showGuides, defPref.placement.showGuides),
      showCoordsHud: boolOr(placementRaw.showCoordsHud, defPref.placement.showCoordsHud),
    },
  };

  const defFt = createDefaultFanTest();
  const fRaw = obj.fanTest ?? defFt;
  const readings: FanTestReading[] = Array.isArray(fRaw.readings)
    ? fRaw.readings
        .filter((item): item is FanTestReading => Boolean(item && typeof item === 'object'))
        .slice(-40)
        .map((item, idx) => ({
          id: typeof item.id === 'string' && item.id ? item.id.slice(0, 80) : `reading-${idx + 1}`,
          direction: VALID_FAN_DIRECTIONS.includes(item.direction as FanTestDirection)
            ? (item.direction as FanTestDirection)
            : 'pressurize',
          inducedPressurePa: clampNum(item.inducedPressurePa, 0, 1000, 0),
          flowM3h: clampNum(item.flowM3h, 0, 1_000_000, 0),
          source: item.source === 'simulated' ? 'simulated' : 'manual',
          createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        }))
    : [];
  const fanTest = {
    standard: VALID_INTEGRITY_STANDARDS.includes(fRaw.standard as IntegrityStandard)
      ? (fRaw.standard as IntegrityStandard)
      : defFt.standard,
    targetPressurePa: clampNum(fRaw.targetPressurePa, 10, 75, defFt.targetPressurePa),
    leakExponent: clampNum(fRaw.leakExponent, 0.45, 1.1, defFt.leakExponent),
    leakProfile: VALID_LEAKS.includes(fRaw.leakProfile as LeakProfile)
      ? (fRaw.leakProfile as LeakProfile)
      : defFt.leakProfile,
    customElaCm2: clampNum(fRaw.customElaCm2, 10, 2000, defFt.customElaCm2),
    testBaselinePressurePa: clampNum(fRaw.testBaselinePressurePa, 0, 100, defFt.testBaselinePressurePa),
    testInsideTempC: clampNum(fRaw.testInsideTempC, -50, 70, defFt.testInsideTempC),
    testOutsideTempC: clampNum(fRaw.testOutsideTempC, -50, 70, defFt.testOutsideTempC),
    readings,
    lowerLeakageFraction: clampNum(fRaw.lowerLeakageFraction, 0.15, 0.5, defFt.lowerLeakageFraction),
    holdBiasPressurePa: clampNum(fRaw.holdBiasPressurePa, -100, 100, defFt.holdBiasPressurePa),
    enclosurePressureLimitPa: clampNum(
      fRaw.enclosurePressureLimitPa,
      100,
      2000,
      defFt.enclosurePressureLimitPa
    ),
    bclaCm2:
      typeof fRaw.bclaCm2 === 'number' && Number.isFinite(fRaw.bclaCm2)
        ? Math.max(0, Math.min(5000, fRaw.bclaCm2))
        : null,
    holdModel: VALID_HOLD_MODELS.includes(fRaw.holdModel as HoldModel)
      ? (fRaw.holdModel as HoldModel)
      : defFt.holdModel,
    initialConcPct: clampNum(fRaw.initialConcPct, 0.1, 90, defFt.initialConcPct),
    minimumHoldConcPct: clampNum(fRaw.minimumHoldConcPct, 0.1, 90, defFt.minimumHoldConcPct),
    requiredHoldTimeMin: clampNum(fRaw.requiredHoldTimeMin, 0.5, 240, defFt.requiredHoldTimeMin),
    dischargeTimeSec: clampNum(fRaw.dischargeTimeSec, 1, 600, defFt.dischargeTimeSec),
    cylinderSpec: VALID_CYLS.includes(fRaw.cylinderSpec as CylinderSpecId)
      ? (fRaw.cylinderSpec as CylinderSpecId)
      : defFt.cylinderSpec,
    designConcPct: clampNum(fRaw.designConcPct, 2, 70, defFt.designConcPct),
    useProtectedVolume:
      typeof fRaw.useProtectedVolume === 'boolean'
        ? fRaw.useProtectedVolume
        : defFt.useProtectedVolume,
  };

  const defProject = createDefaultProjectMetadata();
  const prRaw = (obj.project && typeof obj.project === 'object'
    ? obj.project
    : {}) as Partial<ProjectMetadata>;
  const cleanText = (value: unknown, maxLen: number): string =>
    typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
  const rawDateTime = cleanText(prRaw.testDateTime, 40);
  const testDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawDateTime)
    ? rawDateTime
    : '';
  const project: ProjectMetadata = {
    buildingDescription: cleanText(prRaw.buildingDescription, 160),
    buildingAddress: cleanText(prRaw.buildingAddress, 200),
    customerDetails: cleanText(prRaw.customerDetails, 160),
    operatorName: cleanText(prRaw.operatorName, 120),
    testDateTime,
    operatorLocation: VALID_OPERATOR_LOCATIONS.includes(
      prRaw.operatorLocation as OperatorLocation
    )
      ? (prRaw.operatorLocation as OperatorLocation)
      : defProject.operatorLocation,
    floodedVolumeBasis: VALID_FLOODED_VOLUME_BASES.includes(
      prRaw.floodedVolumeBasis as FloodedVolumeBasis
    )
      ? (prRaw.floodedVolumeBasis as FloodedVolumeBasis)
      : defProject.floodedVolumeBasis,
    fanTesticHoldCalculation: VALID_FANTESTIC_HOLD_CALCS.includes(
      prRaw.fanTesticHoldCalculation as FanTesticHoldCalculation
    )
      ? (prRaw.fanTesticHoldCalculation as FanTesticHoldCalculation)
      : defProject.fanTesticHoldCalculation,
  };

  return {
    version: WORKSPACE_VERSION,
    room,
    environment,
    door,
    features,
    racks,
    objects,
    lastRackTemplate,
    lastCreatedRackId: typeof obj.lastCreatedRackId === 'string' ? obj.lastCreatedRackId : null,
    nextRackNumber,
    gasAgent,
    preferences,
    fanTest,
    project,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
  };
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Error al abrir IndexedDB'));
    };
  });
  return dbPromise;
}

function normalizeProjectIndex(raw: unknown): ProjectSummary[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ProjectSummary[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 80) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: sanitizeProjectName(obj.name, 'Proyecto'),
      updatedAt:
        typeof obj.updatedAt === 'string' && obj.updatedAt
          ? obj.updatedAt
          : new Date().toISOString(),
      rackCount:
        typeof obj.rackCount === 'number' && Number.isFinite(obj.rackCount)
          ? Math.max(0, Math.floor(obj.rackCount))
          : 0,
    });
  }
  return out;
}

function upsertProjectSummary(
  projects: ProjectSummary[],
  summary: ProjectSummary
): ProjectSummary[] {
  const idx = projects.findIndex((p) => p.id === summary.id);
  if (idx < 0) return [...projects, summary];
  const next = projects.slice();
  next[idx] = summary;
  return next;
}

function idbGet<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(db: IDBDatabase, entries: Array<[string, unknown]>): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const [key, value] of entries) {
      store.put(value, key);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function readLocalIndex(): ProjectSummary[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_PROJECTS_KEY);
    return raw ? normalizeProjectIndex(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export interface LoadedWorkspace {
  state: WorkspaceState;
  backend: StorageBackend;
  isNew: boolean;
  projectId: string;
  projects: ProjectSummary[];
}

export async function loadWorkspace(): Promise<LoadedWorkspace> {
  try {
    const db = await openDb();
    const [record, currentIdRaw, indexRaw] = await Promise.all([
      idbGet<unknown>(db, ACTIVE_KEY),
      idbGet<unknown>(db, CURRENT_PROJECT_KEY),
      idbGet<unknown>(db, PROJECTS_INDEX_KEY),
    ]);

    if (record) {
      const state = sanitizeWorkspace(record);
      const projectId =
        typeof currentIdRaw === 'string' && currentIdRaw.trim()
          ? currentIdRaw.trim().slice(0, 80)
          : 'default';
      let projects = normalizeProjectIndex(indexRaw);
      const existing = await idbGet<unknown>(db, `${PROJECT_PREFIX}${projectId}`);
      if (!projects.some((p) => p.id === projectId)) {
        projects = upsertProjectSummary(projects, summarizeProject(projectId, state));
      }
      if (!existing || projects.length !== (Array.isArray(indexRaw) ? indexRaw.length : 0)) {
        await idbPut(db, [
          [PROJECTS_INDEX_KEY, projects],
          [PROJECT_PREFIX + projectId, state],
          [CURRENT_PROJECT_KEY, projectId],
        ]);
      }
      return { state, backend: 'indexeddb', isNew: false, projectId, projects };
    }

    const initial = createDefaultWorkspace();
    const projectId = 'default';
    await saveWorkspace(initial, projectId);
    return {
      state: initial,
      backend: 'indexeddb',
      isNew: true,
      projectId,
      projects: [summarizeProject(projectId, initial)],
    };
  } catch {
    try {
      const raw = window.localStorage.getItem(FALLBACK_KEY);
      if (raw) {
        const state = sanitizeWorkspace(JSON.parse(raw));
        const idRaw = window.localStorage.getItem(LOCAL_ACTIVE_ID_KEY);
        const projectId = idRaw && idRaw.trim() ? idRaw.trim().slice(0, 80) : 'default';
        let projects = readLocalIndex();
        const snapshotRaw = window.localStorage.getItem(
          `${LOCAL_PROJECT_PREFIX}${projectId}`
        );
        if (!projects.some((p) => p.id === projectId)) {
          projects = upsertProjectSummary(projects, summarizeProject(projectId, state));
          window.localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(projects));
        }
        if (!snapshotRaw) {
          window.localStorage.setItem(
            `${LOCAL_PROJECT_PREFIX}${projectId}`,
            JSON.stringify(state)
          );
        }
        window.localStorage.setItem(LOCAL_ACTIVE_ID_KEY, projectId);
        return { state, backend: 'localstorage', isNew: false, projectId, projects };
      }
      const initial = createDefaultWorkspace();
      const projectId = 'default';
      window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(initial));
      window.localStorage.setItem(LOCAL_ACTIVE_ID_KEY, projectId);
      window.localStorage.setItem(
        `${LOCAL_PROJECT_PREFIX}${projectId}`,
        JSON.stringify(initial)
      );
      const projects = [summarizeProject(projectId, initial)];
      window.localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(projects));
      return { state: initial, backend: 'localstorage', isNew: true, projectId, projects };
    } catch {
      const initial = createDefaultWorkspace();
      return {
        state: initial,
        backend: 'memory',
        isNew: true,
        projectId: 'default',
        projects: [summarizeProject('default', initial)],
      };
    }
  }
}

async function persistProject(
  state: WorkspaceState,
  projectId: string,
  activate: boolean
): Promise<StorageBackend> {
  const safeId = projectId.trim().slice(0, 80) || 'default';
  const payload: WorkspaceState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };
  const summary = summarizeProject(safeId, payload);
  try {
    const db = await openDb();
    const rawIndex = await idbGet<unknown>(db, PROJECTS_INDEX_KEY);
    const nextIndex = upsertProjectSummary(normalizeProjectIndex(rawIndex), summary);
    const entries: Array<[string, unknown]> = [
      [PROJECT_PREFIX + safeId, payload],
      [PROJECTS_INDEX_KEY, nextIndex],
    ];
    if (activate) {
      entries.push([ACTIVE_KEY, payload], [CURRENT_PROJECT_KEY, safeId]);
    }
    await idbPut(db, entries);
    return 'indexeddb';
  } catch {
    try {
      const nextIndex = upsertProjectSummary(readLocalIndex(), summary);
      window.localStorage.setItem(
        `${LOCAL_PROJECT_PREFIX}${safeId}`,
        JSON.stringify(payload)
      );
      window.localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(nextIndex));
      if (activate) {
        window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(payload));
        window.localStorage.setItem(LOCAL_ACTIVE_ID_KEY, safeId);
      }
      return 'localstorage';
    } catch {
      return 'memory';
    }
  }
}

/** Guarda el proyecto activo (payload de compatibilidad + snapshot por proyecto). */
export async function saveWorkspace(
  state: WorkspaceState,
  projectId = 'default'
): Promise<StorageBackend> {
  return persistProject(state, projectId, true);
}

/** Guarda un proyecto sin cambiar el proyecto activo (p. ej. duplicados o renombres). */
export async function saveProjectSnapshot(
  state: WorkspaceState,
  projectId: string
): Promise<StorageBackend> {
  return persistProject(state, projectId, false);
}

export async function listProjects(): Promise<ProjectSummary[]> {
  try {
    const db = await openDb();
    const raw = await idbGet<unknown>(db, PROJECTS_INDEX_KEY);
    return normalizeProjectIndex(raw);
  } catch {
    return readLocalIndex();
  }
}

export async function loadProjectState(id: string): Promise<WorkspaceState | null> {
  const safeId = id.trim().slice(0, 80);
  if (!safeId) return null;
  try {
    const db = await openDb();
    const record = await idbGet<unknown>(db, `${PROJECT_PREFIX}${safeId}`);
    return record ? sanitizeWorkspace(record) : null;
  } catch {
    try {
      const raw = window.localStorage.getItem(`${LOCAL_PROJECT_PREFIX}${safeId}`);
      return raw ? sanitizeWorkspace(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }
}

export async function deleteProjectState(id: string): Promise<void> {
  const safeId = id.trim().slice(0, 80);
  if (!safeId) return;
  try {
    const db = await openDb();
    const rawIndex = await idbGet<unknown>(db, PROJECTS_INDEX_KEY);
    const nextIndex = normalizeProjectIndex(rawIndex).filter((p) => p.id !== safeId);
    await idbPut(db, [[PROJECTS_INDEX_KEY, nextIndex]]);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(`${PROJECT_PREFIX}${safeId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return;
  } catch {
    try {
      const nextIndex = readLocalIndex().filter((p) => p.id !== safeId);
      window.localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(nextIndex));
      window.localStorage.removeItem(`${LOCAL_PROJECT_PREFIX}${safeId}`);
    } catch {
      // Sin persistencia disponible.
    }
  }
}
