import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Box,
  Compass,
  CopyPlus,
  Eye,
  EyeOff,
  HelpCircle,
  Pencil,
  RotateCcw,
  RotateCw,
  Square,
  Wind,
  X,
} from 'lucide-react';
import {
  CameraPreset,
  RackVolScene,
  RackDragInfo,
  ObjectDragInfo,
} from '../scene/RackVolScene';
import {
  AirflowMode,
  AppPreferences,
  DoorConfig,
  GasAgent,
  GasSimStatus,
  getGasAgentSpec,
  HoldModel,
  RackItem,
  RoomConfig,
  RoomFeaturesConfig,
  RoomObject,
} from '../types/rackvol';
import { fmtNum } from '../utils/calculations';
import { cn } from '../utils/cn';
import { LAB_MAX_PRESSURE_PA, PressureLabResult } from '../utils/pressureLab';
import { FanTestResults } from '../utils/physics';

export interface Viewport3DHandle {
  startGas: () => GasSimStatus | null;
  stopGas: () => GasSimStatus | null;
  setCamera: (preset: CameraPreset) => void;
  centerView: () => void;
  zoom: (distanceFactor: number) => void;
}

interface Viewport3DProps {
  room: RoomConfig;
  door: DoorConfig;
  racks: RackItem[];
  objects: RoomObject[];
  selectedRack: RackItem | null;
  selectedObject: RoomObject | null;
  tallestRack: RackItem | null;
  tallestTiedCount: number;
  gasAgent: GasAgent;
  gasStatus: GasSimStatus;
  airflowMode: AirflowMode;
  targetPressurePa: number;
  fanTestResults: FanTestResults;
  gasHoldModel: HoldModel;
  gasDischargeTimeSec: number;
  gasInitialConcPct: number;
  gasMinimumConcPct: number;
  lowerLeakageFraction: number;
  preferences: AppPreferences;
  features: RoomFeaturesConfig;
  onToggleAnnotations: () => void;
  onStopAirflow: () => void;
  onOpenSimulator: () => void;
  /** Resultado del laboratorio de presiones cuando es él quien mueve el aire en 3D. */
  lab: PressureLabResult | null;
  /** Reparto del caudal entre fugas; null = sin inventario. */
  airflowLeaks: { shares: { id: string; share: number }[]; diffuseShare: number } | null;
  onChangeLabPressure: (pressurePa: number) => void;
  onOpenHelp: () => void;
  onRackClick: (rackId: string) => void;
  onRackSelect: (rackId: string | null) => void;
  onRackMoveEnd: (rackId: string, x: number, z: number) => void;
  onRotateSelected: (deltaDeg: number) => void;
  onEditSelected: () => void;
  onDuplicateSelected: () => void;
  onDoorClick: () => void;
  onObjectSelect: (objectId: string | null) => void;
  onObjectMoveEnd: (objectId: string, x: number, z: number) => void;
  onObjectOpen: (objectId: string) => void;
  onRotateSelectedObject: (deltaDeg: number) => void;
  onEditSelectedObject: () => void;
  onDuplicateSelectedObject: () => void;
  onGasStatus: (status: GasSimStatus) => void;
}

export const Viewport3D = React.forwardRef<Viewport3DHandle, Viewport3DProps>(
  (
    {
      room,
      door,
      racks,
      objects,
      selectedRack,
      selectedObject,
      tallestRack,
      tallestTiedCount,
      gasAgent,
      gasStatus,
      airflowMode,
      targetPressurePa,
      fanTestResults,
      gasHoldModel,
      gasDischargeTimeSec,
      gasInitialConcPct,
      gasMinimumConcPct,
      lowerLeakageFraction,
      preferences,
      features,
      onToggleAnnotations,
      onStopAirflow,
      onOpenSimulator,
      lab,
      airflowLeaks,
      onChangeLabPressure,
      onOpenHelp,
      onRackClick,
      onRackSelect,
      onRackMoveEnd,
      onRotateSelected,
      onEditSelected,
      onDuplicateSelected,
      onDoorClick,
      onObjectSelect,
      onObjectMoveEnd,
      onObjectOpen,
      onRotateSelectedObject,
      onEditSelectedObject,
      onDuplicateSelectedObject,
      onGasStatus,
    },
    ref
  ) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const sceneRef = useRef<RackVolScene | null>(null);
    const [activeView, setActiveView] = useState<CameraPreset>('iso');
    const [dragInfo, setDragInfo] = useState<RackDragInfo | null>(null);
    const [objectDragInfo, setObjectDragInfo] = useState<ObjectDragInfo | null>(null);

    const cbRef = useRef({
      onRackClick,
      onRackSelect,
      onRackMoveEnd,
      onDoorClick,
      onObjectSelect,
      onObjectMoveEnd,
      onObjectOpen,
      onRotateSelectedObject,
      onEditSelectedObject,
      onDuplicateSelectedObject,
      onGasStatus,
    });
    cbRef.current = {
      onRackClick,
      onRackSelect,
      onRackMoveEnd,
      onDoorClick,
      onObjectSelect,
      onObjectMoveEnd,
      onObjectOpen,
      onRotateSelectedObject,
      onEditSelectedObject,
      onDuplicateSelectedObject,
      onGasStatus,
    };

    useEffect(() => {
      const el = mountRef.current;
      if (!el) return;
      const scene = new RackVolScene(el, room, door, racks, {
        onRackClick: (id) => cbRef.current.onRackClick(id),
        onRackSelect: (id) => cbRef.current.onRackSelect(id),
        onRackMoveEnd: (id, x, z) => cbRef.current.onRackMoveEnd(id, x, z),
        onRackDrag: (info) => setDragInfo(info),
        onDoorClick: () => cbRef.current.onDoorClick(),
        onObjectSelect: (id) => cbRef.current.onObjectSelect(id),
        onObjectMoveEnd: (id, x, z) => cbRef.current.onObjectMoveEnd(id, x, z),
        onObjectOpen: (id) => cbRef.current.onObjectOpen(id),
        onObjectDrag: (info) => setObjectDragInfo(info),
        onGasStatus: (s) => cbRef.current.onGasStatus(s),
      });
      sceneRef.current = scene;
      return () => {
        scene.dispose();
        sceneRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      sceneRef.current?.syncState(
        room,
        door,
        racks,
        selectedRack?.id ?? null,
        tallestRack,
        tallestTiedCount,
        features,
        objects,
        selectedObject?.id ?? null
      );
    }, [
      room,
      door,
      racks,
      objects,
      selectedRack?.id,
      selectedObject?.id,
      tallestRack,
      tallestTiedCount,
      features,
    ]);

    useEffect(() => {
      sceneRef.current?.setAnnotationsVisible(preferences.showAnnotations);
    }, [preferences.showAnnotations]);

    useEffect(() => {
      sceneRef.current?.setPlacementPreferences({
        snapEnabled: preferences.placement.snapEnabled,
        snapStepM: preferences.placement.snapStepM,
        showGuides: preferences.placement.showGuides,
      });
    }, [
      preferences.placement.snapEnabled,
      preferences.placement.snapStepM,
      preferences.placement.showGuides,
    ]);

    useEffect(() => {
      sceneRef.current?.setAppearance({
        theme: preferences.theme,
        showGrid: preferences.showGrid,
        showNozzles: preferences.showNozzles,
        glassOpacityScale: preferences.glassOpacityScale,
        showFalseCeiling: preferences.showFalseCeiling,
        showRaisedFloor: preferences.showRaisedFloor,
        showWindows: preferences.showWindows,
        showLeaks: preferences.showLeaks,
        showHvac: preferences.showHvac,
        showPrv: preferences.showPrv,
        showObjects: preferences.showObjects,
      });
    }, [
      preferences.theme,
      preferences.showGrid,
      preferences.showNozzles,
      preferences.glassOpacityScale,
      preferences.showFalseCeiling,
      preferences.showRaisedFloor,
      preferences.showWindows,
      preferences.showLeaks,
      preferences.showHvac,
      preferences.showPrv,
      preferences.showObjects,
    ]);

    const shownPressurePa = lab ? lab.pressurePa : targetPressurePa;
    const shownElaCm2 = lab ? lab.openAreaCm2 : fanTestResults.elaCm2;
    const sealedCount = lab ? lab.leaks.filter((l) => l.sealed).length : 0;

    useEffect(() => {
      sceneRef.current?.setAirflowIntensity(
        shownPressurePa,
        shownElaCm2,
        lowerLeakageFraction
      );
      sceneRef.current?.setAirflowMode(airflowMode);
    }, [airflowMode, shownPressurePa, shownElaCm2, lowerLeakageFraction]);

    // Va después de `syncState`: la escena ya conoce las fugas del proyecto actual.
    useEffect(() => {
      sceneRef.current?.setAirflowLeaks(airflowLeaks);
    }, [airflowLeaks]);

    useEffect(() => {
      const spec = getGasAgentSpec(gasAgent);
      sceneRef.current?.setGasSimulationScenario({
        dischargeTimeSec: gasDischargeTimeSec,
        initialConcPct: gasInitialConcPct,
        minimumConcPct: gasMinimumConcPct,
        holdModel: gasHoldModel,
        accentColor: spec.accentColor,
      });
    }, [gasAgent, gasDischargeTimeSec, gasInitialConcPct, gasMinimumConcPct, gasHoldModel]);

    useImperativeHandle(ref, () => ({
      startGas: () => sceneRef.current?.startGasSimulation() ?? null,
      stopGas: () => sceneRef.current?.stopGasSimulation() ?? null,
      setCamera: (preset: CameraPreset) => {
        setActiveView(preset);
        sceneRef.current?.setCameraPreset(preset, true);
      },
      centerView: () => {
        sceneRef.current?.setCameraPreset(activeView, true);
      },
      zoom: (distanceFactor: number) => {
        sceneRef.current?.zoomBy(distanceFactor);
      },
    }));

    const handlePreset = (preset: CameraPreset) => {
      setActiveView(preset);
      sceneRef.current?.setCameraPreset(preset, true);
    };

    const tip = (text: string) =>
      preferences.help.showTooltips ? text : undefined;

    const gasSpec = getGasAgentSpec(gasAgent);
    const gasPhaseText =
      gasStatus.phase === 'descending'
        ? `1/3 · Descarga (${Math.round(gasDischargeTimeSec)} s de diseño)`
        : gasStatus.phase === 'holding'
          ? `2/3 · ${gasHoldModel === 'continuous' ? 'Mezcla continua' : gasHoldModel === 'wide' ? 'Interfase difusa' : 'Interfase afilada'}`
          : gasStatus.phase === 'dissipating'
            ? '3/3 · Decaimiento / disipación'
            : '';

    // Telemetría ilustrativa sincronizada con la fase actual de la animación
    const holdEst = fanTestResults.estimatedHoldTimeMin;
    const simConcPct =
      gasStatus.phase === 'descending'
        ? gasInitialConcPct * Math.min(1, gasStatus.phaseProgress * 1.15)
        : gasStatus.phase === 'holding'
          ? gasHoldModel === 'continuous'
            ? gasInitialConcPct - (gasInitialConcPct - gasMinimumConcPct) * gasStatus.phaseProgress * 0.65
            : gasInitialConcPct
          : gasMinimumConcPct * (1 - gasStatus.phaseProgress * 0.55);

    const simInterfaceH =
      gasStatus.phase === 'descending'
        ? room.height - (room.height - room.protectedHeight) * gasStatus.phaseProgress
        : gasStatus.phase === 'holding'
          ? room.protectedHeight
          : Math.max(0.2, room.protectedHeight * (1 - gasStatus.phaseProgress * 0.65));

    const isPressurizing = airflowMode === 'pressurize';
    const isDepressurizing = airflowMode === 'depressurize';

    return (
      <main className="relative flex-1 min-h-[200px] [@media(max-height:479px)]:min-h-[140px] w-full overflow-hidden select-none">
        {/* Contenedor WebGL + capa CSS2D */}
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />

        {/* Leyenda compacta de colores y guía breve */}
        <div
          className={cn(
            'pointer-events-none absolute z-10 flex flex-col gap-1',
            'bottom-[calc(var(--rv-dock-h,3rem)+0.625rem)] left-1/2 -translate-x-1/2 sm:bottom-auto sm:top-2.5 sm:left-2.5 sm:translate-x-0',
            selectedRack && 'hidden sm:flex'
          )}
        >
          <div className="inline-flex items-center gap-x-2.5 px-2.5 py-1 rounded-lg bg-white/82 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-700/80 shadow-xs text-[10px] sm:text-[10.5px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-emerald-500" />
              H. protegida
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-xs bg-amber-500" />
              Rack máx.
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-600 ring-1 ring-yellow-400" />
              Fan Test
            </span>
          </div>
          {preferences.help.showShortcutHints && (
            <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-white/62 dark:bg-slate-900/60 backdrop-blur-xs text-[10px] text-slate-600 dark:text-slate-300 w-fit">
              Clic: seleccionar · Arrastrar: mover · R: rotar 90° · doble clic: editar · ?: ayuda
            </span>
          )}
        </div>

        {/* Controles compactos de cámara y cotas (arriba-derecha) */}
        <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1 p-1 rounded-xl bg-white/84 dark:bg-slate-900/82 backdrop-blur-md border border-slate-200/85 dark:border-slate-700/80 shadow-xs">
          <button
            type="button"
            onClick={() => handlePreset('iso')}
            title={tip('Vista 3D isométrica')}
            className={cn(
              'inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-semibold transition-colors',
              activeView === 'iso'
                ? 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <Box className="w-3.5 h-3.5" />
            <span>3D</span>
          </button>
          <button
            type="button"
            onClick={() => handlePreset('top')}
            title={tip('Vista en planta (superior)')}
            className={cn(
              'inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-semibold transition-colors',
              activeView === 'top'
                ? 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Planta</span>
          </button>
          <span className="w-px h-4 bg-slate-200 dark:bg-slate-700" />
          <button
            type="button"
            onClick={onToggleAnnotations}
            title={tip(preferences.showAnnotations ? 'Ocultar cotas y ejes' : 'Mostrar cotas y ejes')}
            aria-pressed={preferences.showAnnotations}
            className={cn(
              'inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-semibold transition-colors',
              preferences.showAnnotations
                ? 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            )}
          >
            {preferences.showAnnotations ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">Cotas</span>
          </button>
          <span className="w-px h-4 bg-slate-200 dark:bg-slate-700" />
          <button
            type="button"
            onClick={onOpenHelp}
            title={tip('Ayuda de atajos de teclado (?)')}
            aria-label="Abrir ayuda de atajos de teclado"
            className="inline-flex items-center justify-center h-7 w-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
        </div>

        {/* Manómetro HUD flotante para Presurización / Despresurización */}
        {(isPressurizing || isDepressurizing) && (
          <div className="absolute top-12 sm:top-2.5 left-1/2 -translate-x-1/2 z-10 w-[min(94%,410px)]">
            <div
              className={cn(
                'px-3 py-2 rounded-xl backdrop-blur-md border shadow-lg text-white',
                isPressurizing
                  ? 'bg-slate-900/90 border-cyan-400/60'
                  : 'bg-slate-900/90 border-purple-400/60'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  {isPressurizing ? (
                    <ArrowDownToLine className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  ) : (
                    <ArrowUpFromLine className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                  )}
                  <span className={isPressurizing ? 'text-cyan-300' : 'text-purple-300'}>
                    {isPressurizing ? 'PRESURIZACIÓN' : 'DESPRESURIZACIÓN'}
                  </span>
                  <span className="font-mono text-[11px] px-1.5 py-0.2 rounded bg-white/10">
                    {isPressurizing ? '+' : '-'}
                    {Math.round(shownPressurePa)} Pa
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onOpenSimulator}
                    className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white/10 hover:bg-white/20 text-slate-100"
                  >
                    Ajustar
                  </button>
                  <button
                    type="button"
                    onClick={onStopAirflow}
                    aria-label="Detener simulación de presión"
                    className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/10 hover:bg-rose-500/80 text-white transition-colors"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" />
                  </button>
                </div>
              </div>
              {lab ? (
                <>
                  <input
                    type="range"
                    className="rv-range mt-2"
                    aria-label="Presión del laboratorio (Pa)"
                    min={0}
                    max={LAB_MAX_PRESSURE_PA}
                    step={1}
                    value={lab.pressurePa}
                    onChange={(e) => onChangeLabPressure(Number(e.target.value))}
                  />
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] font-mono tabular-nums text-slate-200">
                    <span>Q: {fmtNum(lab.totalFlowM3h, 0)} m³/h</span>
                    <span>Fuga abierta: {fmtNum(lab.openAreaCm2, 0)} cm²</span>
                    {sealedCount > 0 && <span className="text-emerald-300">Selladas: {sealedCount}</span>}
                  </div>
                  <p className="mt-1 text-[10px] text-slate-300 leading-snug hidden min-[380px]:block">
                    Mueve la presión y mira cómo cambia el aire. Pulsa «Ajustar» para sellar o abrir fugas.
                  </p>
                </>
              ) : (
                <>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] font-mono tabular-nums text-slate-200">
                    <span>Q: {fmtNum(fanTestResults.airflowM3h, 0)} m³/h</span>
                    <span>ACH₅₀: {fmtNum(fanTestResults.ach50, 1)}</span>
                    <span>ELA: {fmtNum(fanTestResults.elaCm2, 0)} cm²</span>
                    <span
                      className={
                        fanTestResults.holdTimeStatus !== 'estimated'
                          ? 'text-amber-300 font-bold'
                          : fanTestResults.aboveReferenceTime
                            ? 'text-emerald-300 font-bold'
                            : 'text-rose-300 font-bold'
                      }
                    >
                      HT~: {fanTestResults.estimatedHoldTimeMin === null ? '—' : fmtNum(fanTestResults.estimatedHoldTimeMin, 1)} min
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] max-[419px]:text-[9px] text-slate-300 leading-snug hidden min-[380px]:block">
                    {isPressurizing
                      ? 'El ventilador inyecta aire: los anillos ámbar indican dónde el aire escapa hacia afuera por juntas o pasamuros.'
                      : 'El ventilador extrae aire: las flechas muestran el aire exterior infiltrándose por las fugas de la envolvente.'}
                  </p>
                </>
              )}
            </div>
          </div>
        )}

        {/* Indicador flotante de simulación de gas inerte */}
        {gasStatus.phase !== 'idle' && (
          <div className="pointer-events-none absolute top-12 sm:top-2.5 left-1/2 -translate-x-1/2 z-10 w-[min(92%,340px)]">
            <div className="px-3 py-2 rounded-xl bg-slate-900/90 text-white backdrop-blur-md border border-sky-400/40 shadow-lg">
              <div className="flex items-center justify-between gap-2 text-[11.5px] font-semibold">
                <span className="inline-flex items-center gap-1.5 text-sky-300">
                  <Wind className="w-3.5 h-3.5 animate-pulse" />
                  <span>{gasAgent}</span>
                </span>
                <span className="text-slate-100 truncate">{gasPhaseText}</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-700 overflow-hidden">
                <div
                  data-gas-progress={Math.round(gasStatus.progress * 100)}
                  className={cn(
                    'h-full rounded-full transition-[width] duration-100',
                    gasStatus.phase === 'holding'
                      ? 'bg-emerald-400'
                      : gasStatus.phase === 'dissipating'
                        ? 'bg-slate-300'
                        : 'bg-sky-400'
                  )}
                  style={{ width: `${Math.round(gasStatus.progress * 100)}%` }}
                />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-0.5 text-[10px] font-mono tabular-nums text-slate-200">
                <span>
                  <i
                    className="inline-block w-1.5 h-1.5 rounded-full mr-1 align-middle"
                    style={{ backgroundColor: gasSpec.accentColor }}
                  />
                  C~: {fmtNum(simConcPct, 1)}%
                </span>
                {gasHoldModel === 'continuous' ? (
                  <span>Mezcla uniforme</span>
                ) : (
                  <span>Hᵢ~: {fmtNum(simInterfaceH, 2)} m</span>
                )}
                <span className="text-emerald-300">
                  HT~: {holdEst === null ? '—' : `${fmtNum(holdEst, 1)} min`}
                </span>
              </div>
              <p className="mt-1 text-[9px] leading-snug text-slate-300/85 hidden min-[380px]:block">
                Demo temporal comprimida · ci {fmtNum(gasInitialConcPct, 1)}% → mín. {fmtNum(gasMinimumConcPct, 1)}% · no es CFD ni ensayo real.
              </p>
            </div>
          </div>
        )}

        {/* HUD de coordenadas del rack seleccionado / durante arrastre */}
        {preferences.placement.showCoordsHud &&
          selectedRack &&
          (() => {
            const isDragged = dragInfo && dragInfo.rackId === selectedRack.id;
            const hudX = isDragged ? dragInfo.x : selectedRack.x;
            const hudZ = isDragged ? dragInfo.z : selectedRack.z;
            const hudRot = isDragged ? dragInfo.rotation : selectedRack.rotation;
            return (
              <div className="pointer-events-none absolute bottom-[calc(var(--rv-dock-h,3rem)+4rem)] left-2.5 z-10">
                <div
                  className={cn(
                    'px-2.5 py-1.5 rounded-xl backdrop-blur-md border shadow-md text-[10px] font-mono tabular-nums',
                    isDragged && dragInfo.blocked
                      ? 'bg-amber-950/92 border-amber-400/70 text-amber-100'
                      : 'bg-slate-900/88 border-white/15 text-slate-100'
                  )}
                >
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <span className="font-bold text-sky-300">{selectedRack.label}</span>
                    <span>X {fmtNum(hudX)} m</span>
                    <span>Z {fmtNum(hudZ)} m</span>
                    <span>θ {Math.round(hudRot)}°</span>
                  </div>
                  {isDragged && dragInfo.blocked && (
                    <div className="mt-0.5 text-[9.5px] font-sans font-semibold text-amber-300">
                      Bloqueado por colisión o límite del recinto
                    </div>
                  )}
                  {isDragged && !dragInfo.snapping && (
                    <div className="mt-0.5 text-[9px] font-sans text-slate-300">
                      Snap desactivado (Alt)
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

        {/* HUD de coordenadas del objeto seleccionado / durante arrastre */}
        {preferences.placement.showCoordsHud &&
          selectedObject &&
          (() => {
            const isDragged =
              objectDragInfo && objectDragInfo.objectId === selectedObject.id;
            const hudX = isDragged ? objectDragInfo.x : selectedObject.x;
            const hudZ = isDragged ? objectDragInfo.z : selectedObject.z;
            const hudRot = isDragged ? objectDragInfo.rotation : selectedObject.rotation;
            return (
              <div className="pointer-events-none absolute bottom-[calc(var(--rv-dock-h,3rem)+4rem)] left-2.5 z-10">
                <div
                  className={cn(
                    'px-2.5 py-1.5 rounded-xl backdrop-blur-md border shadow-md text-[10px] font-mono tabular-nums',
                    isDragged && objectDragInfo.blocked
                      ? 'bg-amber-950/92 border-amber-400/70 text-amber-100'
                      : 'bg-slate-900/88 border-white/15 text-slate-100'
                  )}
                >
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <span className="font-bold text-emerald-300">{selectedObject.label}</span>
                    <span>X {fmtNum(hudX)} m</span>
                    <span>Z {fmtNum(hudZ)} m</span>
                    <span>θ {Math.round(hudRot)}°</span>
                    <span className="text-slate-400">Y {fmtNum(selectedObject.elevation)} m</span>
                  </div>
                  {isDragged && objectDragInfo.blocked && (
                    <div className="mt-0.5 text-[9.5px] font-sans font-semibold text-amber-300">
                      Bloqueado por colisión (SAT / huella) o límite del recinto
                    </div>
                  )}
                  {isDragged && !objectDragInfo.snapping && (
                    <div className="mt-0.5 text-[9px] font-sans text-slate-300">
                      Snap desactivado (Alt)
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

        {/* Barra flotante rápida para el rack seleccionado */}
        {selectedRack && (
          <div className="absolute bottom-[calc(var(--rv-dock-h,3rem)+0.625rem)] left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 px-2 py-1.5 rounded-xl bg-slate-900/92 text-white backdrop-blur-md border border-white/15 shadow-lg max-w-[95%]">
            <div className="flex items-center gap-1.5 px-1.5 text-xs">
              <span className="font-mono font-bold text-sky-300">{selectedRack.label}</span>
              <span className="hidden sm:inline font-mono text-[10.5px] text-slate-300">
                {fmtNum(selectedRack.width)}×{fmtNum(selectedRack.depth)}×{fmtNum(selectedRack.height)} m ·{' '}
                {Math.round(selectedRack.rotation)}°
              </span>
            </div>
            <span className="w-px h-4 bg-white/15" />
            <button
              type="button"
              onClick={() => onRotateSelected(-90)}
              title={tip('Rotar -90°')}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">-90°</span>
            </button>
            <button
              type="button"
              onClick={() => onRotateSelected(90)}
              title={tip('Rotar +90° (tecla R)')}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">+90°</span>
            </button>
            <button
              type="button"
              onClick={onEditSelected}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors"
            >
              <Pencil className="w-3 h-3" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              onClick={onDuplicateSelected}
              title={tip('Duplicar rack')}
              className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
            >
              <CopyPlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onRackSelect(null)}
              aria-label="Deseleccionar rack"
              className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-300 hover:text-white hover:bg-white/15 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Barra flotante rápida para el objeto seleccionado */}
        {selectedObject && (
          <div className="absolute bottom-[calc(var(--rv-dock-h,3rem)+0.625rem)] left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 px-2 py-1.5 rounded-xl bg-slate-900/92 text-white backdrop-blur-md border border-emerald-400/35 shadow-lg max-w-[95%]">
            <div className="flex items-center gap-1.5 px-1.5 text-xs min-w-0">
              <span className="font-mono font-bold text-emerald-300 truncate max-w-[8rem]">
                {selectedObject.label}
              </span>
              <span className="hidden sm:inline font-mono text-[10.5px] text-slate-300 whitespace-nowrap">
                {fmtNum(selectedObject.width)}×{fmtNum(selectedObject.depth)}×{fmtNum(selectedObject.height)} m ·{' '}
                {Math.round(selectedObject.rotation)}°
              </span>
            </div>
            <span className="w-px h-4 bg-white/15" />
            <button
              type="button"
              onClick={() => onRotateSelectedObject(-90)}
              title={tip('Rotar objeto -90° (Shift+R)')}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">-90°</span>
            </button>
            <button
              type="button"
              onClick={() => onRotateSelectedObject(90)}
              title={tip('Rotar objeto +90° (R)')}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">+90°</span>
            </button>
            <button
              type="button"
              onClick={onEditSelectedObject}
              title={tip('Editar objeto (Enter)')}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[11px] font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors"
            >
              <Pencil className="w-3 h-3" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              onClick={onDuplicateSelectedObject}
              title={tip('Duplicar objeto (D)')}
              className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
            >
              <CopyPlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onObjectSelect(null)}
              aria-label="Deseleccionar objeto"
              className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-300 hover:text-white hover:bg-white/15 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </main>
    );
  }
);

Viewport3D.displayName = 'Viewport3D';
