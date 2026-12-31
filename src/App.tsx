import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { DoorModal } from './components/modals/DoorModal';
import { KeyboardHelpModal } from './components/modals/KeyboardHelpModal';
import { WelcomeHelpModal } from './components/modals/WelcomeHelpModal';
import { LayoutModal } from './components/modals/LayoutModal';
import { ProjectsModal } from './components/modals/ProjectsModal';
import { InventoryModal } from './components/modals/InventoryModal';
import { ObjectEditModal } from './components/modals/ObjectEditModal';
import { RackEditModal } from './components/modals/RackEditModal';
import { RoomModal } from './components/modals/RoomModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { SimulatorModal, SimulatorTab } from './components/modals/SimulatorModal';
import { SummaryModal } from './components/modals/SummaryModal';
import { TelemetryDock } from './components/TelemetryDock';
import { ActiveToolId, SaveStatus, TopBar } from './components/TopBar';
import { Viewport3D, Viewport3DHandle } from './components/Viewport3D';
import {
  deleteProjectState,
  listProjects,
  loadProjectState,
  loadWorkspace,
  sanitizeWorkspace,
  saveProjectSnapshot,
  saveWorkspace,
  StorageBackend,
} from './db/rackvolDb';
import {
  AirflowMode,
  AppPreferences,
  createDefaultWorkspace,
  DEFAULT_RACK_TEMPLATE,
  DoorConfig,
  EnvironmentConfig,
  FanTestConfig,
  GasAgent,
  GasSimStatus,
  getGasAgentSpec,
  LayoutMode,
  LayoutOptions,
  ProjectMetadata,
  RackDimensions,
  RackItem,
  ROOM_OBJECT_LIMITS,
  RoomConfig,
  RoomFeaturesConfig,
  RoomObject,
} from './types/rackvol';
import { getObjectPreset } from './data/objectCatalog';
import {
  createWorkspaceFromTemplate,
  getRoomTemplate,
  RoomTemplateId,
} from './data/roomTemplates';
import { TrainingScenario } from './data/trainingData';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
import { useWorkspaceHistory } from './hooks/useWorkspaceHistory';
import { computeRoomMetrics, fmtNum, roundTo } from './utils/calculations';
import { finishBootSplash, rememberThemeHint } from './utils/bootSplash';
import { cn } from './utils/cn';
import { simulateFanTestReadings } from './utils/fanTestAnalysis';
import { computeVentingEstimate } from './utils/ventingModel';
import {
  createProjectWorkspace,
  duplicateProjectWorkspace,
  ProjectSummary,
  sanitizeProjectName,
  summarizeProject,
} from './utils/projects';
import { computeFanTestResults } from './utils/physics';
import {
  computePressureLab,
  createPressureLabState,
  PressureLabState,
} from './utils/pressureLab';
import { adjustOpeningsToDoor, fitDoorToRoom } from './utils/roomFeatures';
import {
  findFreeObjectSpot,
  findNearestValidObjectPlacement,
  fitObjectToRoom,
  fitObjectsToRoom,
  isObjectPlacementValid,
  resolveObjectDragPosition,
} from './utils/objectGeometry';
import {
  arrangeRacks,
  clampDoorToRoom,
  findFreeRackSpot,
  findNearestValidPlacement,
  fitRacksToRoom,
  normalizeAngle,
  resolveRackDragPosition,
} from './utils/rackLayout';

type ActiveModal =
  | null
  | { type: 'room'; tab: 'room' | 'env' | 'features' | 'structure' | 'climate' }
  | { type: 'door' }
  | { type: 'racks' }
  | { type: 'layout' }
  | { type: 'simulator'; tab: SimulatorTab }
  | { type: 'summary' }
  | { type: 'settings' }
  | { type: 'projects' }
  | { type: 'help' }
  | { type: 'editRack'; rackId: string }
  | { type: 'editObject'; objectId: string };

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'warning';
}

const IDLE_GAS: GasSimStatus = {
  phase: 'idle',
  progress: 0,
  phaseProgress: 0,
  elapsed: 0,
  duration: 11.2,
};

export function App() {
  const {
    workspace,
    setWorkspace,
    replaceWorkspace,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useWorkspaceHistory();
  const [hydrated, setHydrated] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('loading');
  const [storageBackend, setStorageBackend] = useState<StorageBackend>('indexeddb');
  const [projects, setProjects] = useState<ProjectSummary[]>(() => [
    summarizeProject('default', createDefaultWorkspace()),
  ]);
  const [currentProjectId, setCurrentProjectId] = useState('default');

  const [selectedRackId, setSelectedRackId] = useState<string | null>(null);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [gasStatus, setGasStatus] = useState<GasSimStatus>(IDLE_GAS);
  const [airflowMode, setAirflowMode] = useState<AirflowMode>('idle');
  // Efímero: sellar en el laboratorio no modifica el proyecto.
  const [pressureLab, setPressureLab] = useState<PressureLabState>(createPressureLabState);
  const [toast, setToast] = useState<ToastState | null>(null);

  const viewportRef = useRef<Viewport3DHandle | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const latestWorkspaceRef = useRef(workspace);
  latestWorkspaceRef.current = workspace;
  const currentProjectIdRef = useRef(currentProjectId);
  currentProjectIdRef.current = currentProjectId;

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'info') => {
    setToast({ id: Date.now() + Math.random(), message, tone });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  // Sincronizar clase .dark en <html> para Tailwind v4, CSS2D y meta theme-color
  useEffect(() => {
    // Antes de leer lo guardado el tema es el de fábrica: aplicarlo provocaría un destello.
    if (!hydrated) return;
    const isDark = workspace.preferences.theme === 'dark';
    rememberThemeHint(workspace.preferences.theme);
    document.documentElement.classList.toggle('dark', isDark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#0f172a' : '#f1f5f9');
  }, [workspace.preferences.theme, hydrated]);

  // Mostrar la app recién cuando lo guardado ya está aplicado
  useEffect(() => {
    if (hydrated) finishBootSplash();
  }, [hydrated]);

  // Cargar datos persistentes desde IndexedDB al iniciar
  useEffect(() => {
    let cancelled = false;
    loadWorkspace().then(({ state, backend, projectId, projects: loadedProjects }) => {
      if (cancelled) return;
      replaceWorkspace(state);
      setCurrentProjectId(projectId);
      setProjects(
        loadedProjects.length > 0 ? loadedProjects : [summarizeProject(projectId, state)]
      );
      setStorageBackend(backend);
      setSaveStatus('saved');
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [replaceWorkspace]);

  // Guardado automático con debounce en IndexedDB
  useEffect(() => {
    if (!hydrated) return;
    setSaveStatus('saving');
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    const projectId = currentProjectId;
    saveTimerRef.current = window.setTimeout(() => {
      saveWorkspace(workspace, projectId).then((backend) => {
        setStorageBackend(backend);
        setSaveStatus('saved');
        const nowIso = new Date().toISOString();
        setProjects((prev) =>
          prev.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  name: sanitizeProjectName(workspace.room.name, 'Proyecto'),
                  rackCount: workspace.racks.length,
                  updatedAt: nowIso,
                }
              : p
          )
        );
      });
    }, 180);

    return () => {
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    };
  }, [workspace, hydrated, currentProjectId]);

  // Vaciar guardado pendiente al cerrar pestaña
  useEffect(() => {
    const flush = () => {
      if (hydrated) {
        void saveWorkspace(latestWorkspaceRef.current, currentProjectIdRef.current);
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, [hydrated]);

  const metrics = useMemo(
    () => computeRoomMetrics(workspace.room, workspace.racks, workspace.features, workspace.objects),
    [workspace.room, workspace.racks, workspace.features, workspace.objects]
  );

  const fanTestResults = useMemo(
    () =>
      computeFanTestResults(
        metrics,
        workspace.environment,
        workspace.fanTest,
        workspace.gasAgent
      ),
    [workspace.room, metrics, workspace.environment, workspace.fanTest, workspace.gasAgent]
  );

  const labResult = useMemo(
    () =>
      computePressureLab(
        workspace.features.leaks,
        fanTestResults,
        pressureLab.pressurePa,
        pressureLab.active ? pressureLab.sealedIds : [],
        workspace.fanTest.lowerLeakageFraction
      ),
    [workspace.features.leaks, workspace.fanTest.lowerLeakageFraction, fanTestResults, pressureLab]
  );
  // El reparto entre fugas no depende de la presión: evita reconstruir la escena al mover el control.
  const airflowLeaksKey =
    workspace.features.leaks.length === 0
      ? ''
      : JSON.stringify({
          shares: labResult.leaks.map((l) => ({ id: l.id, share: Number(l.share.toFixed(4)) })),
          diffuseShare: Number(labResult.diffuseShare.toFixed(4)),
        });
  const airflowLeaks = useMemo<{
    shares: { id: string; share: number }[];
    diffuseShare: number;
  } | null>(
    () => (airflowLeaksKey ? JSON.parse(airflowLeaksKey) : null),
    // Mover una fuga cambia su posición aunque no cambie su parte del caudal.
    [airflowLeaksKey, workspace.features]
  );

  const venting = useMemo(
    () =>
      computeVentingEstimate(
        metrics,
        workspace.environment,
        workspace.fanTest,
        workspace.gasAgent,
        fanTestResults.flowCoefficientM3hPerPaN,
        fanTestResults.leakExponent
      ),
    [metrics, workspace.environment, workspace.fanTest, workspace.gasAgent, fanTestResults]
  );

  const selectedRack = useMemo(
    () => workspace.racks.find((r) => r.id === selectedRackId) ?? null,
    [workspace.racks, selectedRackId]
  );

  const selectedObject = useMemo(
    () => workspace.objects.find((o) => o.id === selectedObjectId) ?? null,
    [workspace.objects, selectedObjectId]
  );

  const handleSelectRack = useCallback((rackId: string | null) => {
    setSelectedRackId(rackId);
    if (rackId) setSelectedObjectId(null);
  }, []);

  const handleSelectObject = useCallback((objectId: string | null) => {
    setSelectedObjectId(objectId);
    if (objectId) setSelectedRackId(null);
  }, []);

  const editingRack = useMemo(() => {
    if (activeModal?.type !== 'editRack') return null;
    return workspace.racks.find((r) => r.id === activeModal.rackId) ?? null;
  }, [activeModal, workspace.racks]);

  const editingObject = useMemo(() => {
    if (activeModal?.type !== 'editObject') return null;
    return workspace.objects.find((o) => o.id === activeModal.objectId) ?? null;
  }, [activeModal, workspace.objects]);

  const effectiveNextTemplate = useMemo<RackDimensions>(() => {
    if (workspace.racks.length === 0) return { ...DEFAULT_RACK_TEMPLATE };
    return { ...workspace.lastRackTemplate };
  }, [workspace.racks.length, workspace.lastRackTemplate]);

  const handleCopied = useCallback(
    (label: string, value: string) => {
      if (value === 'portapapeles') {
        showToast(`${label} copiado al portapapeles`, 'success');
      } else {
        showToast(`Copiado: ${value} · ${label}`, 'success');
      }
    },
    [showToast]
  );

  const handleSaveRoom = useCallback(
    (nextRoom: RoomConfig, nextEnv: EnvironmentConfig, nextAgent: GasAgent, nextFeatures: RoomFeaturesConfig) => {
      setWorkspace((prev) => {
        const nextDoor = clampDoorToRoom(prev.door, nextRoom);
        const fitted = fitRacksToRoom(prev.racks, nextRoom, nextDoor);
        const fittedObjects = fitObjectsToRoom(prev.objects, nextRoom);
        const before = fitDoorToRoom(prev.door, prev.room, prev.features);
        const fittedDoor = fitDoorToRoom(nextDoor, nextRoom, nextFeatures);
        const safeFeatures = adjustOpeningsToDoor(nextFeatures, nextRoom, fittedDoor.door);
        const doorMoved =
          Math.abs(before.floorY - fittedDoor.floorY) > 0.005 ||
          Math.abs(before.door.height - fittedDoor.door.height) > 0.005;
        if (fitted.overflowCount > 0) {
          showToast(
            `Recinto guardado. ${fitted.overflowCount} rack(s) requieren revisar espacio o medidas.`,
            'warning'
          );
        } else if (fitted.adjustedCount > 0 || fittedObjects.adjustedCount > 0) {
          const parts: string[] = [];
          if (fitted.adjustedCount > 0) parts.push(`${fitted.adjustedCount} rack(s)`);
          if (fittedObjects.adjustedCount > 0) parts.push(`${fittedObjects.adjustedCount} objeto(s)`);
          showToast(
            `Recinto guardado y ${parts.join(' + ')} reacomodados al nuevo tamaño.`,
            'info'
          );
        } else if (doorMoved) {
          showToast(
            `Recinto guardado. Puerta ajustada: ${fmtNum(fittedDoor.door.height)} m de alto${
              fittedDoor.floorY > 0 ? `, a ${fmtNum(fittedDoor.floorY)} m sobre la losa` : ''
            }.`,
            'info'
          );
        } else {
          showToast('Datos del recinto y ambiente guardados en IndexedDB.', 'success');
        }
        const agentChanged = nextAgent !== prev.gasAgent;
        const spec = agentChanged ? getGasAgentSpec(nextAgent) : null;
        return {
          ...prev,
          room: nextRoom,
          environment: nextEnv,
          door: nextDoor,
          racks: fitted.racks,
          objects: fittedObjects.objects,
          features: safeFeatures,
          gasAgent: nextAgent,
          fanTest: spec
            ? {
                ...prev.fanTest,
                designConcPct: spec.typicalConcPct,
                initialConcPct: roundTo(spec.typicalConcPct, 1),
                minimumHoldConcPct: roundTo(spec.typicalConcPct * 0.85, 2),
                dischargeTimeSec: spec.defaultDischargeSec,
              }
            : prev.fanTest,
        };
      });
    },
    [showToast]
  );

  const handleResetDefault = useCallback(() => {
    const fresh = createDefaultWorkspace();
    // Mantener la preferencia de tema actual al restablecer la sala
    fresh.preferences.theme = latestWorkspaceRef.current.preferences.theme;
    setWorkspace(fresh);
    setPressureLab(createPressureLabState());
    setSelectedRackId(null);
    setSelectedObjectId(null);
    setAirflowMode('idle');
    viewportRef.current?.stopGas();
    setGasStatus(IDLE_GAS);
    window.setTimeout(() => viewportRef.current?.setCamera('iso'), 60);
    showToast('Se restableció la sala de ejemplo.', 'info');
  }, [showToast]);

  const handleDoorChange = useCallback((nextDoor: DoorConfig) => {
    setWorkspace((prev) => {
      const door = clampDoorToRoom(nextDoor, prev.room);
      const features = adjustOpeningsToDoor(
        prev.features,
        prev.room,
        fitDoorToRoom(door, prev.room, prev.features).door
      );
      if (features !== prev.features) {
        showToast('Se despejaron ventanas o fugas que coincidían con la puerta.', 'info');
      }
      return { ...prev, door, features };
    });
  }, [showToast]);

  const handleChangePreferences = useCallback((next: AppPreferences) => {
    setWorkspace((prev) => ({ ...prev, preferences: next }));
  }, []);

  const handleToggleTheme = useCallback(() => {
    setWorkspace((prev) => {
      const nextTheme = prev.preferences.theme === 'dark' ? 'light' : 'dark';
      return {
        ...prev,
        preferences: { ...prev.preferences, theme: nextTheme },
      };
    });
  }, []);

  const handleChangeFanTest = useCallback((next: FanTestConfig) => {
    setWorkspace((prev) => ({ ...prev, fanTest: next }));
  }, []);

  const handleApplyLowerLeakageFraction = useCallback(
    (fraction: number) => {
      const clamped = Math.max(0.15, Math.min(0.5, Math.round(fraction * 100) / 100));
      setWorkspace((prev) => ({
        ...prev,
        fanTest: { ...prev.fanTest, lowerLeakageFraction: clamped },
      }));
      showToast(`Fracción inferior F actualizada a ${clamped.toFixed(2)}.`, 'success');
    },
    [showToast]
  );

  const handleChangeAgent = useCallback((agent: GasAgent) => {
    setWorkspace((prev) => ({ ...prev, gasAgent: agent }));
  }, []);

  const handleChangeProject = useCallback((next: ProjectMetadata) => {
    setWorkspace((prev) => ({ ...prev, project: next }));
  }, []);

  const handleLoadScenario = useCallback(
    (scenario: TrainingScenario) => {
      setWorkspace((prev) => {
        const nextRoom = scenario.apply.roomPatch
          ? { ...prev.room, ...scenario.apply.roomPatch }
          : prev.room;
        const nextObjects = scenario.apply.roomPatch
          ? fitObjectsToRoom(prev.objects, nextRoom).objects
          : prev.objects;
        const nextEnv = scenario.apply.envPatch
          ? { ...prev.environment, ...scenario.apply.envPatch }
          : prev.environment;
        const baseFt: FanTestConfig = {
          ...prev.fanTest,
          ...scenario.apply.fanTestPatch,
        };
        const readings = scenario.apply.customReadings
          ? scenario.apply.customReadings
          : scenario.apply.generateReadings
            ? simulateFanTestReadings(baseFt)
            : [];
        return {
          ...prev,
          room: nextRoom,
          objects: nextObjects,
          environment: nextEnv,
          gasAgent: scenario.apply.gasAgent,
          fanTest: { ...baseFt, readings },
        };
      });
      showToast(`Caso cargado: ${scenario.title}`, 'success');
    },
    [showToast]
  );

  const handleAddRack = useCallback(
    (customDims?: RackDimensions) => {
      const prev = latestWorkspaceRef.current;
      const base =
        customDims ??
        (prev.racks.length === 0 ? { ...DEFAULT_RACK_TEMPLATE } : { ...prev.lastRackTemplate });
      const dims: RackDimensions = {
        width: base.width,
        depth: base.depth,
        height: Math.min(base.height, prev.room.height),
      };

      const spot = findFreeRackSpot(dims, prev.racks, prev.room, prev.door, 0);
      if (!spot) {
        showToast('No hay espacio libre en el recinto para agregar otro rack con esas medidas.', 'warning');
        return;
      }

      const num = prev.nextRackNumber;
      const id = `rack-${Date.now()}-${num}`;
      const label = `R-${String(num).padStart(2, '0')}`;
      const newRack: RackItem = {
        id,
        label,
        ...dims,
        x: spot.x,
        z: spot.z,
        rotation: spot.rotation,
      };

      setWorkspace({
        ...prev,
        racks: [...prev.racks, newRack],
        lastRackTemplate: { ...dims },
        lastCreatedRackId: id,
        nextRackNumber: num + 1,
      });
      setSelectedRackId(id);
      setSelectedObjectId(null);
      const originNote = prev.racks.length === 0 ? 'estándar' : 'heredado';
      showToast(
        `${label} agregado (${fmtNum(dims.width)}×${fmtNum(dims.depth)}×${fmtNum(dims.height)} m · ${originNote})`,
        'success'
      );
    },
    [showToast]
  );

  const handleSaveRack = useCallback(
    (updated: RackItem): { ok: boolean; error?: string } => {
      const prev = latestWorkspaceRef.current;
      const others = prev.racks.filter((r) => r.id !== updated.id);
      const placed = findNearestValidPlacement(updated, others, prev.room);
      if (!placed) {
        return {
          ok: false,
          error: 'No cabe dentro del recinto sin colisionar con otros racks. Reduce sus medidas o amplía la sala.',
        };
      }

      const isLast = prev.lastCreatedRackId === updated.id;
      setWorkspace({
        ...prev,
        racks: prev.racks.map((r) => (r.id === updated.id ? placed.rack : r)),
        lastRackTemplate: isLast
          ? { width: placed.rack.width, depth: placed.rack.depth, height: placed.rack.height }
          : prev.lastRackTemplate,
      });
      showToast(
        placed.nudged
          ? `${placed.rack.label} actualizado (posición ajustada para evitar colisión).`
          : `${placed.rack.label} actualizado.`,
        'success'
      );
      return { ok: true };
    },
    [showToast]
  );

  const handleRackMoveEnd = useCallback((rackId: string, x: number, z: number) => {
    setWorkspace((prev) => ({
      ...prev,
      racks: prev.racks.map((r) => (r.id === rackId ? { ...r, x, z } : r)),
    }));
  }, []);

  const handleObjectMoveEnd = useCallback(
    (objectId: string, x: number, z: number) => {
      const prev = latestWorkspaceRef.current;
      const target = prev.objects.find((o) => o.id === objectId);
      if (!target) return;
      if (Math.abs(target.x - x) < 1e-4 && Math.abs(target.z - z) < 1e-4) return;
      const candidate = fitObjectToRoom({ ...target, x, z }, prev.room);
      if (!isObjectPlacementValid(candidate, prev.objects, prev.racks, prev.room)) {
        showToast(
          `${target.label}: movimiento rechazado por colisión o límite del recinto.`,
          'warning'
        );
        return;
      }
      setWorkspace({
        ...prev,
        objects: prev.objects.map((o) => (o.id === objectId ? candidate : o)),
      });
    },
    [showToast]
  );

  const handleRotateRack = useCallback(
    (rackId: string, deltaDeg: number) => {
      const prev = latestWorkspaceRef.current;
      const target = prev.racks.find((r) => r.id === rackId);
      if (!target) return;
      const others = prev.racks.filter((r) => r.id !== rackId);
      const candidate: RackItem = {
        ...target,
        rotation: normalizeAngle(target.rotation + deltaDeg),
      };
      const placed = findNearestValidPlacement(candidate, others, prev.room);
      if (!placed) {
        showToast(`No hay espacio suficiente para rotar ${target.label}.`, 'warning');
        return;
      }
      setWorkspace({
        ...prev,
        racks: prev.racks.map((r) => (r.id === rackId ? placed.rack : r)),
      });
      if (placed.nudged) {
        showToast(`${target.label} rotado a ${Math.round(placed.rack.rotation)}° (ajustado sin colisión).`, 'info');
      }
    },
    [showToast]
  );

  const handleDuplicateRack = useCallback(
    (rackId: string) => {
      const prev = latestWorkspaceRef.current;
      const source = prev.racks.find((r) => r.id === rackId);
      if (!source) return;
      handleAddRack({ width: source.width, depth: source.depth, height: source.height });
    },
    [handleAddRack]
  );

  const handleDeleteRack = useCallback(
    (rackId: string) => {
      setWorkspace((prev) => {
        const removed = prev.racks.find((r) => r.id === rackId);
        const remaining = prev.racks.filter((r) => r.id !== rackId);
        if (removed) showToast(`${removed.label} eliminado.`, 'info');
        const nextLast =
          remaining.length === 0
            ? null
            : prev.lastCreatedRackId === rackId
              ? remaining[remaining.length - 1].id
              : prev.lastCreatedRackId;
        const nextTpl =
          remaining.length === 0 ? { ...DEFAULT_RACK_TEMPLATE } : prev.lastRackTemplate;
        return {
          ...prev,
          racks: remaining,
          lastCreatedRackId: nextLast,
          lastRackTemplate: nextTpl,
          nextRackNumber: remaining.length === 0 ? 1 : prev.nextRackNumber,
        };
      });
      setSelectedRackId((cur) => (cur === rackId ? null : cur));
    },
    [showToast]
  );

  const handleClearAllRacks = useCallback(() => {
    setWorkspace((prev) => ({
      ...prev,
      racks: [],
      lastRackTemplate: { ...DEFAULT_RACK_TEMPLATE },
      lastCreatedRackId: null,
      nextRackNumber: 1,
    }));
    setSelectedRackId(null);
    showToast('Todos los racks fueron eliminados. El próximo usará medidas estándar 42U.', 'info');
  }, [showToast]);

  const handleAddObject = useCallback(
    (presetId: string) => {
      const prev = latestWorkspaceRef.current;
      const preset = getObjectPreset(presetId);
      if (!preset) {
        showToast('El preset seleccionado no existe en el catálogo.', 'warning');
        return;
      }
      if (prev.objects.length >= ROOM_OBJECT_LIMITS.maxItems) {
        showToast(
          `Se alcanzó el máximo de ${ROOM_OBJECT_LIMITS.maxItems} objetos en el recinto.`,
          'warning'
        );
        return;
      }
      const samePresetCount = prev.objects.filter((o) => o.presetId === presetId).length;
      const suffix = samePresetCount > 0 ? ` ${samePresetCount + 1}` : '';
      const label = `${preset.name}${suffix}`.slice(0, ROOM_OBJECT_LIMITS.maxLabel);
      const id = `obj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const base = fitObjectToRoom(
        {
          id,
          presetId: preset.id,
          label,
          category: preset.category,
          width: preset.width,
          depth: preset.depth,
          height: preset.height,
          x: prev.room.width / 2,
          z: prev.room.length / 2,
          rotation: 0,
          elevation: 0,
          footprint: preset.footprint,
          volumeMode: preset.volumeMode,
          volumeM3: preset.displacedVolumeM3,
        },
        prev.room
      );
      const spot = findFreeObjectSpot(base, prev.objects, prev.racks, prev.room);
      if (!spot.free) {
        showToast(
          `No hay hueco libre en el recinto para colocar ${preset.name}. Amplía la sala o libera espacio.`,
          'warning'
        );
        return;
      }
      const newObject: RoomObject = fitObjectToRoom(
        { ...base, x: spot.x, z: spot.z, rotation: spot.rotation },
        prev.room
      );
      setWorkspace({
        ...prev,
        objects: [...prev.objects, newObject],
      });
      setSelectedObjectId(newObject.id);
      setSelectedRackId(null);
      showToast(
        `${newObject.label} agregado (${fmtNum(newObject.width)}×${fmtNum(newObject.depth)}×${fmtNum(newObject.height)} m · ${fmtNum(preset.displacedVolumeM3, 2)} m³)`,
        'success'
      );
    },
    [showToast]
  );

  const handleSaveObject = useCallback(
    (updated: RoomObject): { ok: boolean; error?: string } => {
      const prev = latestWorkspaceRef.current;
      const placed = findNearestValidObjectPlacement(
        updated,
        prev.objects,
        prev.racks,
        prev.room
      );
      if (!placed) {
        return {
          ok: false,
          error:
            'El objeto no cabe en el recinto sin colisionar con racks u otros objetos (huella real L/círculo/rect). Reduce sus medidas, cambia su posición o amplía la sala.',
        };
      }
      setWorkspace({
        ...prev,
        objects: prev.objects.map((o) => (o.id === updated.id ? placed.object : o)),
      });
      showToast(
        placed.nudged
          ? `${placed.object.label} actualizado (posición ajustada para evitar colisión).`
          : `${placed.object.label} actualizado.`,
        'success'
      );
      return { ok: true };
    },
    [showToast]
  );

  const handleRotateObject = useCallback(
    (objectId: string, deltaDeg: number) => {
      const prev = latestWorkspaceRef.current;
      const target = prev.objects.find((o) => o.id === objectId);
      if (!target) return;
      const candidate: RoomObject = {
        ...target,
        rotation: normalizeAngle(target.rotation + deltaDeg),
      };
      const placed = findNearestValidObjectPlacement(
        candidate,
        prev.objects,
        prev.racks,
        prev.room
      );
      if (!placed) {
        showToast(
          `No hay espacio suficiente para rotar ${target.label} sin colisionar.`,
          'warning'
        );
        return;
      }
      setWorkspace({
        ...prev,
        objects: prev.objects.map((o) => (o.id === objectId ? placed.object : o)),
      });
      if (placed.nudged) {
        showToast(
          `${target.label} rotado a ${Math.round(placed.object.rotation)}° (posición ajustada sin colisión).`,
          'info'
        );
      }
    },
    [showToast]
  );

  const handleDuplicateObject = useCallback(
    (objectId: string) => {
      const prev = latestWorkspaceRef.current;
      const source = prev.objects.find((o) => o.id === objectId);
      if (!source) return;
      if (prev.objects.length >= ROOM_OBJECT_LIMITS.maxItems) {
        showToast(
          `Se alcanzó el máximo de ${ROOM_OBJECT_LIMITS.maxItems} objetos en el recinto.`,
          'warning'
        );
        return;
      }
      const spot = findFreeObjectSpot(source, prev.objects, prev.racks, prev.room);
      if (!spot.free) {
        showToast(
          `No hay hueco libre para duplicar ${source.label}. Amplía la sala o libera espacio.`,
          'warning'
        );
        return;
      }
      const id = `obj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const copy: RoomObject = fitObjectToRoom(
        {
          ...source,
          id,
          label: `${source.label} (copia)`.slice(0, ROOM_OBJECT_LIMITS.maxLabel),
          x: spot.x,
          z: spot.z,
          rotation: spot.rotation,
        },
        prev.room
      );
      setWorkspace({
        ...prev,
        objects: [...prev.objects, copy],
      });
      setSelectedObjectId(copy.id);
      setSelectedRackId(null);
      showToast(`${copy.label} agregado.`, 'success');
    },
    [showToast]
  );

  const handleDeleteObject = useCallback(
    (objectId: string) => {
      setWorkspace((prev) => {
        const removed = prev.objects.find((o) => o.id === objectId);
        if (removed) showToast(`${removed.label} eliminado.`, 'info');
        return {
          ...prev,
          objects: prev.objects.filter((o) => o.id !== objectId),
        };
      });
      setSelectedObjectId((cur) => (cur === objectId ? null : cur));
    },
    [showToast]
  );

  const handleClearAllObjects = useCallback(() => {
    setWorkspace((prev) => ({ ...prev, objects: [] }));
    setSelectedObjectId(null);
    showToast('Todo el mobiliario y los equipos fueron eliminados.', 'info');
  }, [showToast]);

  const handleApplyLayout = useCallback(
    (mode: LayoutMode, options: LayoutOptions) => {
      const prev = latestWorkspaceRef.current;
      const res = arrangeRacks(prev.racks, mode, prev.room, prev.door, options);
      if (!res.success) {
        showToast(res.message, 'warning');
        return;
      }
      setWorkspace({ ...prev, racks: res.racks });
      showToast(res.message, res.relaxed ? 'info' : 'success');
    },
    [showToast]
  );

  const handleRestoreRacks = useCallback(
    (snapshot: RackItem[]) => {
      setWorkspace((prev) => ({
        ...prev,
        racks: snapshot.map((r) => ({ ...r })),
      }));
      showToast('Distribución anterior restaurada.', 'info');
    },
    [showToast]
  );

  const handleImportWorkspace = useCallback(
    (raw: unknown) => {
      const next = sanitizeWorkspace(raw);
      setWorkspace(next);
      setSelectedRackId(null);
      setSelectedObjectId(null);
      setAirflowMode('idle');
      viewportRef.current?.stopGas();
      setGasStatus(IDLE_GAS);
      setPressureLab(createPressureLabState());
      showToast('Proyecto importado desde JSON y guardado en IndexedDB.', 'success');
    },
    [showToast]
  );

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    undo();
    setSelectedRackId(null);
    setSelectedObjectId(null);
    setAirflowMode('idle');
    viewportRef.current?.stopGas();
    setGasStatus(IDLE_GAS);
    showToast('Cambio deshecho.', 'info');
  }, [canUndo, undo, showToast]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    redo();
    setSelectedRackId(null);
    setSelectedObjectId(null);
    setAirflowMode('idle');
    viewportRef.current?.stopGas();
    setGasStatus(IDLE_GAS);
    showToast('Cambio rehecho.', 'info');
  }, [canRedo, redo, showToast]);

  const clearPendingSave = () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  };

  const resetSimulationState = () => {
    setSelectedRackId(null);
    setSelectedObjectId(null);
    setAirflowMode('idle');
    viewportRef.current?.stopGas();
    setGasStatus(IDLE_GAS);
    setPressureLab(createPressureLabState());
  };

  const handleCreateProject = useCallback(
    async (name: string) => {
      clearPendingSave();
      await saveWorkspace(latestWorkspaceRef.current, currentProjectIdRef.current);
      const id = `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const next = createProjectWorkspace(
        sanitizeProjectName(name, `Proyecto ${projects.length + 1}`),
        latestWorkspaceRef.current.preferences
      );
      await saveWorkspace(next, id);
      replaceWorkspace(next);
      setCurrentProjectId(id);
      resetSimulationState();
      setActiveModal(null);
      setProjects(await listProjects());
      showToast(`Proyecto «${next.room.name}» creado.`, 'success');
    },
    [projects.length, replaceWorkspace, showToast]
  );

  const handleCreateProjectFromTemplate = useCallback(
    async (templateId: RoomTemplateId, dismissWelcome = false) => {
      clearPendingSave();
      await saveWorkspace(latestWorkspaceRef.current, currentProjectIdRef.current);
      const id = `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const template = getRoomTemplate(templateId);
      const basePreferences = latestWorkspaceRef.current.preferences;
      const preferences = dismissWelcome
        ? {
            ...basePreferences,
            help: { ...basePreferences.help, showWelcomeHelp: false },
          }
        : basePreferences;
      const next = createWorkspaceFromTemplate(templateId, {
        name: template.name,
        preferences,
      });
      await saveWorkspace(next, id);
      replaceWorkspace(next);
      setCurrentProjectId(id);
      resetSimulationState();
      setActiveModal(null);
      setProjects(await listProjects());
      showToast(
        `Proyecto «${next.room.name}» creado desde la plantilla «${template.name}» (sin lecturas de ensayo).`,
        'success'
      );
    },
    [replaceWorkspace, showToast]
  );

  const handleSwitchProject = useCallback(
    async (id: string) => {
      if (id === currentProjectIdRef.current) return;
      clearPendingSave();
      await saveWorkspace(latestWorkspaceRef.current, currentProjectIdRef.current);
      const loaded = await loadProjectState(id);
      if (!loaded) {
        showToast('No se pudo cargar el proyecto seleccionado.', 'warning');
        return;
      }
      replaceWorkspace(loaded);
      setCurrentProjectId(id);
      resetSimulationState();
      setActiveModal(null);
      setProjects(await listProjects());
      showToast(`Proyecto «${loaded.room.name}» abierto.`, 'info');
    },
    [replaceWorkspace, showToast]
  );

  const handleDuplicateProject = useCallback(
    async (id: string) => {
      const source =
        id === currentProjectIdRef.current
          ? latestWorkspaceRef.current
          : await loadProjectState(id);
      if (!source) {
        showToast('No se pudo leer el proyecto a duplicar.', 'warning');
        return;
      }
      const newId = `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const copy = duplicateProjectWorkspace(source, `${source.room.name} (copia)`);
      await saveProjectSnapshot(copy, newId);
      setProjects(await listProjects());
      showToast(`Proyecto duplicado: «${copy.room.name}».`, 'success');
    },
    [showToast]
  );

  const handleRenameProject = useCallback(
    async (id: string, name: string) => {
      const safeName = sanitizeProjectName(name, 'Proyecto');
      if (id === currentProjectIdRef.current) {
        setWorkspace((prev) => ({
          ...prev,
          room: { ...prev.room, name: safeName },
        }));
        setProjects((prev) =>
          prev.map((p) => (p.id === id ? { ...p, name: safeName } : p))
        );
      } else {
        const state = await loadProjectState(id);
        if (!state) {
          showToast('No se pudo renombrar el proyecto.', 'warning');
          return;
        }
        const next = { ...state, room: { ...state.room, name: safeName } };
        await saveProjectSnapshot(next, id);
        setProjects(await listProjects());
      }
      showToast(`Proyecto renombrado a «${safeName}».`, 'success');
    },
    [setWorkspace, showToast]
  );

  const handleDeleteProject = useCallback(
    async (id: string) => {
      const freshProjects = await listProjects();
      if (freshProjects.length <= 1) {
        showToast('Debe existir al menos un proyecto.', 'warning');
        return;
      }
      if (id === currentProjectIdRef.current) {
        const fallback = freshProjects.find((p) => p.id !== id);
        if (!fallback) {
          showToast('No se encontró otro proyecto para abrir.', 'warning');
          return;
        }
        const loaded = await loadProjectState(fallback.id);
        if (!loaded) {
          showToast('No se pudo abrir el proyecto alternativo.', 'warning');
          return;
        }
        clearPendingSave();
        await deleteProjectState(id);
        replaceWorkspace(loaded);
        setCurrentProjectId(fallback.id);
        resetSimulationState();
        setActiveModal(null);
        setProjects(await listProjects());
        showToast(`Proyecto eliminado. Se abrió «${loaded.room.name}».`, 'info');
      } else {
        await deleteProjectState(id);
        setProjects(await listProjects());
        showToast('Proyecto eliminado.', 'info');
      }
    },
    [replaceWorkspace, showToast]
  );

  const handleToggleAirflow = useCallback(
    (mode: Exclude<AirflowMode, 'idle'>) => {
      setPressureLab((cur) => (cur.active ? { ...cur, active: false } : cur));
      setAirflowMode((cur) => {
        const next = cur === mode ? 'idle' : mode;
        if (next !== 'idle') {
          setGasStatus(IDLE_GAS);
        }
        return next;
      });
    },
    []
  );

  const handleToggleGas = useCallback(() => {
    if (gasStatus.phase !== 'idle') {
      const next = viewportRef.current?.stopGas();
      setGasStatus(next ?? IDLE_GAS);
    } else {
      setAirflowMode('idle');
      const next = viewportRef.current?.startGas();
      if (next) setGasStatus(next);
    }
  }, [gasStatus.phase]);

  const handleOpenHelp = useCallback(() => {
    setActiveModal((cur) => {
      if (cur === null) return { type: 'help' };
      if (cur.type === 'help') return null;
      return cur;
    });
  }, []);

  const handleNudgeRack = useCallback(
    (rackId: string, dirX: number, dirZ: number, large: boolean) => {
      const prev = latestWorkspaceRef.current;
      const rack = prev.racks.find((r) => r.id === rackId);
      if (!rack) return;
      const placement = prev.preferences.placement;
      const step = large ? 0.25 : placement.snapStepM;
      const desiredX = rack.x + dirX * step;
      const desiredZ = rack.z + dirZ * step;
      const res = resolveRackDragPosition(
        rack,
        desiredX,
        desiredZ,
        { x: rack.x, z: rack.z },
        prev.racks,
        prev.room,
        0
      );
      const moved =
        Math.abs(res.pos.x - rack.x) > 1e-4 || Math.abs(res.pos.z - rack.z) > 1e-4;
      if (!moved || res.blocked) {
        showToast(
          `${rack.label}: movimiento bloqueado por colisión o límite del recinto.`,
          'warning'
        );
        return;
      }
      setWorkspace({
        ...prev,
        racks: prev.racks.map((r) =>
          r.id === rackId ? { ...r, x: res.pos.x, z: res.pos.z } : r
        ),
      });
    },
    [showToast]
  );

  const handleNudgeObject = useCallback(
    (objectId: string, dirX: number, dirZ: number, large: boolean) => {
      const prev = latestWorkspaceRef.current;
      const target = prev.objects.find((o) => o.id === objectId);
      if (!target) return;
      const placement = prev.preferences.placement;
      const step = large ? 0.25 : placement.snapStepM;
      const desiredX = target.x + dirX * step;
      const desiredZ = target.z + dirZ * step;
      const res = resolveObjectDragPosition(
        target,
        desiredX,
        desiredZ,
        { x: target.x, z: target.z },
        prev.objects,
        prev.racks,
        prev.room,
        0
      );
      const moved =
        Math.abs(res.pos.x - target.x) > 1e-4 || Math.abs(res.pos.z - target.z) > 1e-4;
      if (!moved || res.blocked) {
        showToast(
          `${target.label}: movimiento bloqueado por colisión (huella real) o límite del recinto.`,
          'warning'
        );
        return;
      }
      setWorkspace({
        ...prev,
        objects: prev.objects.map((o) =>
          o.id === objectId ? { ...o, x: res.pos.x, z: res.pos.z } : o
        ),
      });
    },
    [showToast]
  );

  const handleToggleAnnotationsShortcut = useCallback(() => {
    const cur = latestWorkspaceRef.current;
    handleChangePreferences({
      ...cur.preferences,
      showAnnotations: !cur.preferences.showAnnotations,
    });
  }, [handleChangePreferences]);

  useGlobalShortcuts({
    enabled: workspace.preferences.keyboard.enabled,
    modalOpen: activeModal !== null,
    helpOpen: activeModal?.type === 'help',
    bindings: workspace.preferences.keyboard.bindings,
    disabledGroups: workspace.preferences.keyboard.disabledGroups,
    selectedRackId,
    selectedObjectId,
    rackIds: workspace.racks.map((rack) => rack.id),
    objectIds: workspace.objects.map((obj) => obj.id),
    onRotate: (deltaDeg) => {
      if (selectedRackId) handleRotateRack(selectedRackId, deltaDeg);
      else if (selectedObjectId) handleRotateObject(selectedObjectId, deltaDeg);
    },
    onSelectRack: handleSelectRack,
    onSelectObject: handleSelectObject,
    onEditSelected: () => {
      if (selectedRackId) {
        setActiveModal({ type: 'editRack', rackId: selectedRackId });
      } else if (selectedObjectId) {
        setActiveModal({ type: 'editObject', objectId: selectedObjectId });
      }
    },
    onDuplicateSelected: () => {
      if (selectedRackId) handleDuplicateRack(selectedRackId);
      else if (selectedObjectId) handleDuplicateObject(selectedObjectId);
    },
    onNudge: (dx, dz, large) => {
      if (selectedRackId) handleNudgeRack(selectedRackId, dx, dz, large);
      else if (selectedObjectId) handleNudgeObject(selectedObjectId, dx, dz, large);
    },
    onCenterView: () => viewportRef.current?.centerView(),
    onView: (preset) => viewportRef.current?.setCamera(preset),
    onToggleAnnotations: handleToggleAnnotationsShortcut,
    onZoom: (distanceFactor) => viewportRef.current?.zoom(distanceFactor),
    onToggleGas: handleToggleGas,
    onAirflow: (mode) => handleToggleAirflow(mode),
    onUndo: handleUndo,
    onRedo: handleRedo,
    onToggleHelp: handleOpenHelp,
  });

  const activeTool: ActiveToolId =
    activeModal === null ||
    activeModal.type === 'editRack' ||
    activeModal.type === 'editObject' ||
    activeModal.type === 'help'
      ? null
      : activeModal.type === 'simulator'
        ? activeModal.tab === 'pretest'
          ? 'readings'
          : activeModal.tab
        : activeModal.type;

  return (
    <div
      inert={!hydrated}
      className="flex flex-col w-full h-dvh overflow-hidden bg-[#e4ebf2] dark:bg-[#0b1220] text-slate-900 dark:text-slate-100 transition-colors duration-200"
    >
      {/* Barra superior en carrusel: solo funcionalidades (sin nombre del proyecto) */}
      <TopBar
        rackCount={workspace.racks.length}
        objectCount={workspace.objects.length}
        nextTemplate={effectiveNextTemplate}
        gasAgent={workspace.gasAgent}
        gasPhase={gasStatus.phase}
        airflowMode={airflowMode}
        targetPressurePa={workspace.fanTest.targetPressurePa}
        theme={workspace.preferences.theme}
        saveStatus={saveStatus}
        activeTool={activeTool}
        showTooltips={workspace.preferences.help.showTooltips}
        projectName={workspace.room.name}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenProjects={() => setActiveModal({ type: 'projects' })}
        onOpenRoom={() => setActiveModal({ type: 'room', tab: 'room' })}
        onOpenDoor={() => setActiveModal({ type: 'door' })}
        onOpenRacks={() => setActiveModal({ type: 'racks' })}
        onQuickAddRack={() => handleAddRack()}
        onOpenLayout={() => setActiveModal({ type: 'layout' })}
        onToggleAirflow={handleToggleAirflow}
        onToggleGas={handleToggleGas}
        onOpenSimulator={(tab) => setActiveModal({ type: 'simulator', tab })}
        onOpenSummary={() => setActiveModal({ type: 'summary' })}
        onToggleTheme={handleToggleTheme}
        onOpenSettings={() => setActiveModal({ type: 'settings' })}
      />

      {/* Visor 3D + panel inferior flotante: el canvas conserva su tamaño y no parpadea al desplegar/ocultar el panel */}
      <div
        data-rv-viewport
        className="relative flex-1 min-h-0 flex flex-col overflow-hidden"
      >
      {/* Visor 3D principal (Three.js) */}
      <Viewport3D
        ref={viewportRef}
        room={workspace.room}
        door={workspace.door}
        racks={workspace.racks}
        objects={workspace.objects}
        selectedRack={selectedRack}
        selectedObject={selectedObject}
        tallestRack={metrics.tallestRack}
        tallestTiedCount={metrics.tallestTiedCount}
        gasAgent={workspace.gasAgent}
        gasStatus={gasStatus}
        airflowMode={airflowMode}
        targetPressurePa={workspace.fanTest.targetPressurePa}
        fanTestResults={fanTestResults}
        gasHoldModel={workspace.fanTest.holdModel}
        gasDischargeTimeSec={workspace.fanTest.dischargeTimeSec}
        gasInitialConcPct={workspace.fanTest.initialConcPct}
        gasMinimumConcPct={workspace.fanTest.minimumHoldConcPct}
        lowerLeakageFraction={workspace.fanTest.lowerLeakageFraction}
        preferences={workspace.preferences}
        features={workspace.features}
        onToggleAnnotations={() =>
          handleChangePreferences({
            ...workspace.preferences,
            showAnnotations: !workspace.preferences.showAnnotations,
          })
        }
        onStopAirflow={() => setAirflowMode('idle')}
        onOpenSimulator={() =>
          setActiveModal({ type: 'simulator', tab: pressureLab.active ? 'pressure' : 'fantest' })
        }
        lab={pressureLab.active ? labResult : null}
        airflowLeaks={airflowLeaks}
        onChangeLabPressure={(pressurePa) => setPressureLab((cur) => ({ ...cur, pressurePa }))}
        onOpenHelp={handleOpenHelp}
        onRackClick={(rackId) => {
          handleSelectRack(rackId);
          setActiveModal({ type: 'editRack', rackId });
        }}
        onRackSelect={handleSelectRack}
        onRackMoveEnd={handleRackMoveEnd}
        onRotateSelected={(delta) => {
          if (selectedRackId) handleRotateRack(selectedRackId, delta);
        }}
        onEditSelected={() => {
          if (selectedRackId) setActiveModal({ type: 'editRack', rackId: selectedRackId });
        }}
        onDuplicateSelected={() => {
          if (selectedRackId) handleDuplicateRack(selectedRackId);
        }}
        onDoorClick={() => setActiveModal({ type: 'door' })}
        onObjectSelect={handleSelectObject}
        onObjectMoveEnd={handleObjectMoveEnd}
        onObjectOpen={(objectId) => {
          handleSelectObject(objectId);
          setActiveModal({ type: 'editObject', objectId });
        }}
        onRotateSelectedObject={(delta) => {
          if (selectedObjectId) handleRotateObject(selectedObjectId, delta);
        }}
        onEditSelectedObject={() => {
          if (selectedObjectId) setActiveModal({ type: 'editObject', objectId: selectedObjectId });
        }}
        onDuplicateSelectedObject={() => {
          if (selectedObjectId) handleDuplicateObject(selectedObjectId);
        }}
        onGasStatus={setGasStatus}
      />

      {/* Panel inferior arrastrable / ocultable con copiado rápido por dato */}
      <TelemetryDock
        room={workspace.room}
        environment={workspace.environment}
        metrics={metrics}
        fanTestResults={fanTestResults}
        rackCount={workspace.racks.length}
        collapsed={workspace.preferences.dockCollapsed}
        showTooltips={workspace.preferences.help.showTooltips}
        dockMetrics={workspace.preferences.dockMetrics}
        onCollapsedChange={(dockCollapsed) =>
          handleChangePreferences({ ...workspace.preferences, dockCollapsed })
        }
        onCopied={handleCopied}
        onOpenRoom={() => setActiveModal({ type: 'room', tab: 'room' })}
        onOpenEnvironment={() => setActiveModal({ type: 'room', tab: 'env' })}
        onOpenSimulator={() => setActiveModal({ type: 'simulator', tab: 'fantest' })}
        onOpenSettings={() => setActiveModal({ type: 'settings' })}
      />
      </div>

      {/* Ventanas modales */}
      <RoomModal
        open={activeModal?.type === 'room'}
        initialTab={activeModal?.type === 'room' ? activeModal.tab : 'room'}
        room={workspace.room}
        door={workspace.door}
        environment={workspace.environment}
        features={workspace.features}
        gasAgent={workspace.gasAgent}
        racksVolume={metrics.racksVolume}
        tallestHeight={metrics.tallestRack?.height ?? 0}
        elaCm2={fanTestResults.elaCm2}
        lowerLeakageFraction={workspace.fanTest.lowerLeakageFraction}
        eqLa125Cm2={venting.eqLa125Cm2}
        requiredVentArea125Cm2={venting.requiredVentArea125Cm2}
        additionalPrvCm2={venting.additionalPrvCm2}
        enclosureLimitPa={venting.enclosureLimitPa}
        onClose={() => setActiveModal(null)}
        onSave={handleSaveRoom}
        onResetDefault={handleResetDefault}
        onCopied={handleCopied}
        onApplyLowerLeakageFraction={handleApplyLowerLeakageFraction}
      />

      <DoorModal
        open={activeModal?.type === 'door'}
        door={workspace.door}
        room={workspace.room}
        features={workspace.features}
        onClose={() => setActiveModal(null)}
        onChange={handleDoorChange}
      />

      <RackEditModal
        rack={editingRack}
        room={workspace.room}
        isTallest={Boolean(editingRack && metrics.tallestRack?.id === editingRack.id)}
        isLastCreated={Boolean(editingRack && workspace.lastCreatedRackId === editingRack.id)}
        onClose={() => setActiveModal(null)}
        onSave={handleSaveRack}
        onDuplicate={handleDuplicateRack}
        onDelete={handleDeleteRack}
        onCopied={handleCopied}
      />

      <ObjectEditModal
        object={editingObject}
        room={workspace.room}
        onClose={() => setActiveModal(null)}
        onSave={handleSaveObject}
        onDuplicate={handleDuplicateObject}
        onDelete={handleDeleteObject}
        onCopied={handleCopied}
      />

      <InventoryModal
        open={activeModal?.type === 'racks'}
        racks={workspace.racks}
        objects={workspace.objects}
        room={workspace.room}
        protectedHeight={metrics.effectiveProtectedHeight}
        nextTemplate={effectiveNextTemplate}
        lastCreatedRackId={workspace.lastCreatedRackId}
        tallestRackId={metrics.tallestRack?.id ?? null}
        onClose={() => setActiveModal(null)}
        onAddRack={(dims) => handleAddRack(dims)}
        onEditRack={(rackId) => {
          handleSelectRack(rackId);
          setActiveModal({ type: 'editRack', rackId });
        }}
        onRotateRack={handleRotateRack}
        onDuplicateRack={handleDuplicateRack}
        onDeleteRack={handleDeleteRack}
        onClearAllRacks={handleClearAllRacks}
        onAddObject={handleAddObject}
        onEditObject={(objectId) => {
          handleSelectObject(objectId);
          setActiveModal({ type: 'editObject', objectId });
        }}
        onRotateObject={handleRotateObject}
        onDuplicateObject={handleDuplicateObject}
        onDeleteObject={handleDeleteObject}
        onClearAllObjects={handleClearAllObjects}
      />

      <LayoutModal
        open={activeModal?.type === 'layout'}
        rackCount={workspace.racks.length}
        racks={workspace.racks}
        onClose={() => setActiveModal(null)}
        onApply={handleApplyLayout}
        onRestoreRacks={handleRestoreRacks}
      />

      <SimulatorModal
        open={activeModal?.type === 'simulator'}
        initialTab={activeModal?.type === 'simulator' ? activeModal.tab : 'fantest'}
        room={workspace.room}
        environment={workspace.environment}
        metrics={metrics}
        features={workspace.features}
        gasAgent={workspace.gasAgent}
        fanTest={workspace.fanTest}
        airflowMode={airflowMode}
        door={fitDoorToRoom(workspace.door, workspace.room, workspace.features).door}
        racks={workspace.racks}
        objects={workspace.objects}
        lab={pressureLab}
        onChangeLab={(patch) => setPressureLab((cur) => ({ ...cur, ...patch }))}
        onShowLab3D={(direction) => {
          setGasStatus(IDLE_GAS);
          setPressureLab((cur) => ({ ...cur, active: true }));
          setAirflowMode(direction);
          setActiveModal(null);
        }}
        onClose={() => setActiveModal(null)}
        onChangeFanTest={handleChangeFanTest}
        onChangeAgent={handleChangeAgent}
        onLoadScenario={handleLoadScenario}
        onOpenTemplate={(templateId) => void handleCreateProjectFromTemplate(templateId)}
        onSetAirflowMode={(m) => {
          if (m !== 'idle') setGasStatus(IDLE_GAS);
          setPressureLab((cur) => ({ ...cur, active: false }));
          setAirflowMode(m);
        }}
        onStartGas={() => {
          setAirflowMode('idle');
          const next = viewportRef.current?.startGas();
          if (next) setGasStatus(next);
        }}
        onCopied={handleCopied}
      />

      <SummaryModal
        open={activeModal?.type === 'summary'}
        state={workspace}
        metrics={metrics}
        onClose={() => setActiveModal(null)}
        onCopied={handleCopied}
        onChangeProject={handleChangeProject}
        onNotify={(message) => showToast(message, 'success')}
      />

      <SettingsModal
        open={activeModal?.type === 'settings'}
        preferences={workspace.preferences}
        storageBackend={storageBackend}
        state={workspace}
        metrics={metrics}
        onClose={() => setActiveModal(null)}
        onChangePreferences={handleChangePreferences}
        onResetWorkspace={handleResetDefault}
        onImportWorkspace={handleImportWorkspace}
        onCopied={handleCopied}
      />

      <ProjectsModal
        open={activeModal?.type === 'projects'}
        projects={projects}
        currentProjectId={currentProjectId}
        onClose={() => setActiveModal(null)}
        onCreate={(name) => void handleCreateProject(name)}
        onSwitch={(id) => void handleSwitchProject(id)}
        onDuplicate={(id) => void handleDuplicateProject(id)}
        onRename={(id, name) => void handleRenameProject(id, name)}
        onDelete={(id) => void handleDeleteProject(id)}
        onApplyTemplate={(templateId) => void handleCreateProjectFromTemplate(templateId)}
      />

      <KeyboardHelpModal
        open={activeModal?.type === 'help'}
        bindings={workspace.preferences.keyboard.bindings}
        disabledGroups={workspace.preferences.keyboard.disabledGroups}
        onClose={() => setActiveModal(null)}
      />

      <WelcomeHelpModal
        open={
          hydrated &&
          activeModal === null &&
          workspace.preferences.help.showWelcomeHelp
        }
        bindings={workspace.preferences.keyboard.bindings}
        onDismiss={() =>
          handleChangePreferences({
            ...workspace.preferences,
            help: { ...workspace.preferences.help, showWelcomeHelp: false },
          })
        }
        onOpenShortcuts={() => {
          handleChangePreferences({
            ...workspace.preferences,
            help: { ...workspace.preferences.help, showWelcomeHelp: false },
          });
          setActiveModal({ type: 'help' });
        }}
        onApplyTemplate={(templateId) =>
          void handleCreateProjectFromTemplate(templateId, true)
        }
      />

      {/* Notificación flotante (toast) */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={cn(
            'fixed left-1/2 z-[60] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-semibold shadow-lg border backdrop-blur-md max-w-[92vw] rv-toast-in',
            airflowMode !== 'idle' || gasStatus.phase !== 'idle'
              ? 'top-[12.5rem] sm:top-32'
              : 'top-[3.4rem] sm:top-14',
            toast.tone === 'success' && 'bg-slate-900/92 text-white border-emerald-400/50',
            toast.tone === 'info' && 'bg-slate-900/92 text-white border-sky-400/40',
            toast.tone === 'warning' && 'bg-amber-950/95 text-amber-100 border-amber-400/60'
          )}
        >
          {toast.tone === 'success' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
          {toast.tone === 'info' && <Info className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
          {toast.tone === 'warning' && <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
          <span className="leading-snug">{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default App;
