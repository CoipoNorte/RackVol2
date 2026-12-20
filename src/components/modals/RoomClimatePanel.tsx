import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Gauge,
  Pencil,
  Plus,
  Thermometer,
  Trash2,
  X,
} from 'lucide-react';
import {
  HvacMount,
  HvacUnitKind,
  HvacUnitSpec,
  PrvMount,
  PrvSpec,
  ROOM_FEATURE_LIMITS,
  RoomConfig,
  WALL_META,
  WallSide,
} from '../../types/rackvol';
import {
  clampHvacUnitToRoom,
  hvacHalfExtents,
  wallLengthM,
} from '../../utils/roomFeatures';
import { fmtNum } from '../../utils/calculations';
import { cn } from '../../utils/cn';

interface RoomClimatePanelProps {
  room: RoomConfig;
  hvacUnits: HvacUnitSpec[];
  prvs: PrvSpec[];
  onChangeHvac: (next: HvacUnitSpec[]) => void;
  onChangePrvs: (next: PrvSpec[]) => void;
  eqLa125Cm2: number;
  requiredVentArea125Cm2: number;
  additionalPrvCm2: number;
  enclosureLimitPa: number;
}

const WALLS: WallSide[] = ['north', 'south', 'east', 'west'];
const HVAC_KINDS: Array<{ id: HvacUnitKind; label: string }> = [
  { id: 'split', label: 'Split' },
  { id: 'cassette', label: 'Casete' },
  { id: 'precision', label: 'Precisión' },
  { id: 'in-row', label: 'In-row' },
  { id: 'other', label: 'Otro' },
];
const HVAC_MOUNTS: Array<{ id: HvacMount; label: string }> = [
  { id: 'floor', label: 'Piso' },
  { id: 'ceiling', label: 'Cielo' },
  { id: 'wall', label: 'Pared' },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function inputNumber(value: string, fallback: number): number {
  const n = Number(value.replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

function normalizeAngle(deg: number): number {
  return Math.round((((deg % 360) + 360) % 360) * 10) / 10;
}

const fieldClass =
  'w-full h-7 px-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500/35';

export const RoomClimatePanel: React.FC<RoomClimatePanelProps> = ({
  room,
  hvacUnits,
  prvs,
  onChangeHvac,
  onChangePrvs,
  eqLa125Cm2,
  requiredVentArea125Cm2,
  additionalPrvCm2,
  enclosureLimitPa,
}) => {
  const [hvacDraft, setHvacDraft] = useState<HvacUnitSpec | null>(null);
  const [hvacIsNew, setHvacIsNew] = useState(false);
  const [prvDraft, setPrvDraft] = useState<PrvSpec | null>(null);
  const [prvIsNew, setPrvIsNew] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const installedPrvArea = prvs.reduce(
    (sum, prv) => sum + prv.areaCm2 * Math.max(1, Math.floor(prv.count)),
    0
  );
  const deficit = Math.max(0, requiredVentArea125Cm2 - installedPrvArea);
  const surplus = Math.max(0, installedPrvArea - requiredVentArea125Cm2);
  const occupiedVolume = hvacUnits.reduce(
    (sum, u) =>
      u.subtractVolume ? sum + u.width * u.depth * u.height : sum,
    0
  );

  const startNewHvac = () => {
    const width = Math.min(0.9, Math.max(0.15, room.width - 0.1));
    const depth = Math.min(0.3, Math.max(0.15, room.length - 0.1));
    const height = Math.min(0.3, Math.max(0.15, room.height - 0.1));
    setHvacIsNew(true);
    setNotice(null);
    setHvacDraft({
      id: `hvac-${Date.now().toString(36)}-${hvacUnits.length + 1}`,
      label: `Clima ${hvacUnits.length + 1}`,
      kind: 'split',
      width,
      depth,
      height,
      x: room.width / 2,
      z: room.length / 2,
      rotation: 0,
      mount: 'wall',
      mountHeight: Math.min(1.8, room.height - height / 2),
      subtractVolume: false,
    });
  };

  const saveHvac = () => {
    if (!hvacDraft) return;
    const limits = ROOM_FEATURE_LIMITS.hvac;
    const maxW = Math.min(limits.maxDim, Math.max(limits.minDim, room.width));
    const maxD = Math.min(limits.maxDim, Math.max(limits.minDim, room.length));
    const maxH = Math.min(limits.maxDim, Math.max(limits.minDim, room.height));
    const width = clamp(hvacDraft.width, limits.minDim, maxW);
    const depth = clamp(hvacDraft.depth, limits.minDim, maxD);
    const height = clamp(hvacDraft.height, limits.minDim, maxH);
    const base: HvacUnitSpec = {
      ...hvacDraft,
      label: hvacDraft.label.trim().slice(0, 32) || `Clima ${hvacUnits.length + 1}`,
      width,
      depth,
      height,
      rotation: normalizeAngle(hvacDraft.rotation),
      mountHeight: clamp(hvacDraft.mountHeight, 0, room.height),
      x: clamp(hvacDraft.x, 0, room.width),
      z: clamp(hvacDraft.z, 0, room.length),
    };
    const next = clampHvacUnitToRoom(base, room);
    if (Math.abs(next.x - base.x) > 1e-6 || Math.abs(next.z - base.z) > 1e-6) {
      setNotice('El equipo HVAC se reubicó para quedar dentro del recinto.');
    }
    onChangeHvac(
      hvacIsNew ? [...hvacUnits, next] : hvacUnits.map((u) => (u.id === next.id ? next : u))
    );
    setHvacDraft(null);
    setHvacIsNew(false);
  };

  const startNewPrv = () => {
    setPrvIsNew(true);
    setNotice(null);
    setPrvDraft({
      id: `prv-${Date.now().toString(36)}-${prvs.length + 1}`,
      label: `PRV ${prvs.length + 1}`,
      mount: 'wall',
      wall: 'north',
      offset: 0,
      height: Math.min(2.2, room.height),
      areaCm2: 100,
      count: 1,
      openPressurePa: 500,
    });
  };

  const savePrv = () => {
    if (!prvDraft) return;
    const limits = ROOM_FEATURE_LIMITS.prvs;
    const isWall = prvDraft.mount === 'wall';
    const wall = isWall ? prvDraft.wall ?? 'north' : null;
    const offMax = isWall
      ? Math.max(0, wallLengthM(wall!, room) / 2 - 0.05)
      : Math.max(0, room.width / 2 - 0.05);
    const next: PrvSpec = {
      ...prvDraft,
      label: prvDraft.label.trim().slice(0, 32) || `PRV ${prvs.length + 1}`,
      wall,
      offset: clamp(prvDraft.offset, -offMax, offMax),
      height: clamp(prvDraft.height, 0, room.height),
      areaCm2: clamp(prvDraft.areaCm2, limits.minAreaCm2, limits.maxAreaCm2),
      count: Math.round(clamp(prvDraft.count, limits.minUnits, limits.maxUnits)),
      openPressurePa: clamp(
        prvDraft.openPressurePa,
        limits.minOpenPressurePa,
        limits.maxOpenPressurePa
      ),
    };
    onChangePrvs(
      prvIsNew ? [...prvs, next] : prvs.map((p) => (p.id === next.id ? next : p))
    );
    setPrvDraft(null);
    setPrvIsNew(false);
  };

  return (
    <div className="space-y-3">
      {notice && (
        <div className="flex items-start justify-between gap-2 px-2.5 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="shrink-0 hover:opacity-70"
            aria-label="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* HVAC */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300 flex items-center gap-1.5">
              <Thermometer className="w-3.5 h-3.5" />
              Climatización ({hvacUnits.length})
            </h3>
            <button
              type="button"
              onClick={startNewHvac}
              disabled={hvacDraft !== null || hvacUnits.length >= ROOM_FEATURE_LIMITS.hvac.maxItems}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-3 h-3" />
              Añadir equipo
            </button>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            Volumen HVAC restado del volumen neto: <strong className="font-mono">{fmtNum(occupiedVolume)} m³</strong>.
            Solo se resta el de los equipos con la casilla activa.
          </p>

          {hvacDraft && (
            <div className="p-2.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/35 border border-teal-200 dark:border-teal-800 space-y-2">
              <div className="text-[11px] font-bold text-teal-900 dark:text-teal-200">
                {hvacIsNew ? 'Nuevo equipo HVAC' : `Editar ${hvacDraft.label}`}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5 col-span-2">
                  <span>Etiqueta</span>
                  <input
                    type="text"
                    maxLength={32}
                    value={hvacDraft.label}
                    onChange={(e) => setHvacDraft({ ...hvacDraft, label: e.target.value })}
                    className={cn(fieldClass, 'font-sans')}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Tipo</span>
                  <select
                    value={hvacDraft.kind}
                    onChange={(e) =>
                      setHvacDraft({ ...hvacDraft, kind: e.target.value as HvacUnitKind })
                    }
                    className={cn(fieldClass, 'font-sans')}
                  >
                    {HVAC_KINDS.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Montaje</span>
                  <select
                    value={hvacDraft.mount}
                    onChange={(e) =>
                      setHvacDraft({ ...hvacDraft, mount: e.target.value as HvacMount })
                    }
                    className={cn(fieldClass, 'font-sans')}
                  >
                    {HVAC_MOUNTS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Ancho (m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={ROOM_FEATURE_LIMITS.hvac.minDim}
                    max={room.width}
                    value={hvacDraft.width}
                    onChange={(e) =>
                      setHvacDraft({ ...hvacDraft, width: inputNumber(e.target.value, 0.9) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Fondo (m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={ROOM_FEATURE_LIMITS.hvac.minDim}
                    max={room.length}
                    value={hvacDraft.depth}
                    onChange={(e) =>
                      setHvacDraft({ ...hvacDraft, depth: inputNumber(e.target.value, 0.3) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Alto (m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={ROOM_FEATURE_LIMITS.hvac.minDim}
                    max={room.height}
                    value={hvacDraft.height}
                    onChange={(e) =>
                      setHvacDraft({ ...hvacDraft, height: inputNumber(e.target.value, 0.3) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Centro X (m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    max={room.width}
                    value={hvacDraft.x}
                    onChange={(e) =>
                      setHvacDraft({ ...hvacDraft, x: inputNumber(e.target.value, room.width / 2) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Centro Z (m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    max={room.length}
                    value={hvacDraft.z}
                    onChange={(e) =>
                      setHvacDraft({
                        ...hvacDraft,
                        z: inputNumber(e.target.value, room.length / 2),
                      })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Rotación (°)</span>
                  <input
                    type="number"
                    step="5"
                    value={hvacDraft.rotation}
                    onChange={(e) =>
                      setHvacDraft({ ...hvacDraft, rotation: inputNumber(e.target.value, 0) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Altura centro (m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    max={room.height}
                    value={hvacDraft.mountHeight}
                    onChange={(e) =>
                      setHvacDraft({
                        ...hvacDraft,
                        mountHeight: inputNumber(e.target.value, 1.8),
                      })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="col-span-2 flex items-center gap-2 pt-0.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hvacDraft.subtractVolume}
                    onChange={(e) =>
                      setHvacDraft({ ...hvacDraft, subtractVolume: e.target.checked })
                    }
                    className="w-4 h-4 accent-teal-600 rounded"
                  />
                  <span className="text-[10.5px] text-slate-700 dark:text-slate-200">
                    Restar el volumen ocupado del volumen neto
                  </span>
                </label>
              </div>
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setHvacDraft(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <X className="w-3 h-3" />
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={saveHvac}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold bg-teal-600 text-white hover:bg-teal-700"
                >
                  <Check className="w-3 h-3" />
                  Guardar equipo
                </button>
              </div>
            </div>
          )}

          {hvacUnits.length === 0 && !hvacDraft && (
            <p className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
              Sin climatización configurada.
            </p>
          )}

          <div className="space-y-1.5 max-h-52 overflow-y-auto rv-scroll pr-0.5">
            {hvacUnits.map((unit) => {
              const half = hvacHalfExtents(unit);
              return (
                <div
                  key={unit.id}
                  className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {unit.label}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      {HVAC_KINDS.find((k) => k.id === unit.kind)?.label} ·{' '}
                      {HVAC_MOUNTS.find((m) => m.id === unit.mount)?.label} ·{' '}
                      {fmtNum(unit.width)}×{fmtNum(unit.depth)}×{fmtNum(unit.height)} m
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                      X {fmtNum(unit.x)} · Z {fmtNum(unit.z)} · {Math.round(unit.rotation)}° ·{' '}
                      {unit.subtractVolume ? 'resta volumen' : 'no resta volumen'}
                    </div>
                    <div className="text-[9.5px] text-slate-400 dark:text-slate-500 font-mono">
                      Huella ±{fmtNum(half.x)} / ±{fmtNum(half.z)} m
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setHvacIsNew(false);
                        setNotice(null);
                        setHvacDraft({ ...unit });
                      }}
                      className="p-1 rounded-md text-slate-500 hover:text-teal-700 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                      aria-label={`Editar ${unit.label}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeHvac(hvacUnits.filter((u) => u.id !== unit.id))}
                      className="p-1 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      aria-label={`Eliminar ${unit.label}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* PRV */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5" />
              PRV / alivio ({prvs.length})
            </h3>
            <button
              type="button"
              onClick={startNewPrv}
              disabled={prvDraft !== null || prvs.length >= ROOM_FEATURE_LIMITS.prvs.maxItems}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-3 h-3" />
              Añadir PRV
            </button>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            Área instalada: <strong className="font-mono">{fmtNum(installedPrvArea, 1)} cm²</strong>.
            Comparación educativa contra el área requerida; no es un PASS/FAIL ni sustituye al AHJ.
          </p>

          {prvDraft && (
            <div className="p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800 space-y-2">
              <div className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                {prvIsNew ? 'Nueva PRV' : `Editar ${prvDraft.label}`}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5 col-span-2">
                  <span>Etiqueta</span>
                  <input
                    type="text"
                    maxLength={32}
                    value={prvDraft.label}
                    onChange={(e) => setPrvDraft({ ...prvDraft, label: e.target.value })}
                    className={cn(fieldClass, 'font-sans')}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Montaje</span>
                  <select
                    value={prvDraft.mount}
                    onChange={(e) => {
                      const mount = e.target.value as PrvMount;
                      setPrvDraft({
                        ...prvDraft,
                        mount,
                        wall: mount === 'wall' ? prvDraft.wall ?? 'north' : null,
                        offset: 0,
                      });
                    }}
                    className={cn(fieldClass, 'font-sans')}
                  >
                    <option value="wall">Pared</option>
                    <option value="ceiling">Techo</option>
                  </select>
                </label>
                {prvDraft.mount === 'wall' ? (
                  <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                    <span>Pared</span>
                    <select
                      value={prvDraft.wall ?? 'north'}
                      onChange={(e) =>
                        setPrvDraft({
                          ...prvDraft,
                          wall: e.target.value as WallSide,
                          offset: 0,
                        })
                      }
                      className={cn(fieldClass, 'font-sans')}
                    >
                      {WALLS.map((w) => (
                        <option key={w} value={w}>
                          {WALL_META[w].label} ({WALL_META[w].short})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div />
                )}
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>{prvDraft.mount === 'wall' ? 'Posición (m)' : 'Desplaz. X (m)'}</span>
                  <input
                    type="number"
                    step="0.05"
                    value={prvDraft.offset}
                    onChange={(e) =>
                      setPrvDraft({ ...prvDraft, offset: inputNumber(e.target.value, 0) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Altura (m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    max={room.height}
                    value={prvDraft.height}
                    onChange={(e) =>
                      setPrvDraft({ ...prvDraft, height: inputNumber(e.target.value, 0) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Área unitaria (cm²)</span>
                  <input
                    type="number"
                    step="1"
                    min={ROOM_FEATURE_LIMITS.prvs.minAreaCm2}
                    max={ROOM_FEATURE_LIMITS.prvs.maxAreaCm2}
                    value={prvDraft.areaCm2}
                    onChange={(e) =>
                      setPrvDraft({ ...prvDraft, areaCm2: inputNumber(e.target.value, 100) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Unidades</span>
                  <input
                    type="number"
                    step="1"
                    min={ROOM_FEATURE_LIMITS.prvs.minUnits}
                    max={ROOM_FEATURE_LIMITS.prvs.maxUnits}
                    value={prvDraft.count}
                    onChange={(e) =>
                      setPrvDraft({ ...prvDraft, count: inputNumber(e.target.value, 1) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Apertura (Pa)</span>
                  <input
                    type="number"
                    step="10"
                    min={ROOM_FEATURE_LIMITS.prvs.minOpenPressurePa}
                    max={ROOM_FEATURE_LIMITS.prvs.maxOpenPressurePa}
                    value={prvDraft.openPressurePa}
                    onChange={(e) =>
                      setPrvDraft({
                        ...prvDraft,
                        openPressurePa: inputNumber(e.target.value, 500),
                      })
                    }
                    className={fieldClass}
                  />
                </label>
              </div>
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setPrvDraft(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <X className="w-3 h-3" />
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={savePrv}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  <Check className="w-3 h-3" />
                  Guardar PRV
                </button>
              </div>
            </div>
          )}

          {prvs.length === 0 && !prvDraft && (
            <p className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
              Sin PRV configuradas.
            </p>
          )}

          <div className="space-y-1.5 max-h-40 overflow-y-auto rv-scroll pr-0.5">
            {prvs.map((prv) => (
              <div
                key={prv.id}
                className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {prv.label}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                    {prv.mount === 'wall'
                      ? `Pared ${WALL_META[prv.wall ?? 'north'].short} · Δ ${fmtNum(prv.offset)} m · h ${fmtNum(prv.height)} m`
                      : 'Techo'}{' '}
                    · {prv.count} × {fmtNum(prv.areaCm2, 1)} cm² · {fmtNum(prv.openPressurePa, 0)} Pa
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setPrvIsNew(false);
                      setNotice(null);
                      setPrvDraft({ ...prv });
                    }}
                    className="p-1 rounded-md text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                    aria-label={`Editar ${prv.label}`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangePrvs(prvs.filter((p) => p.id !== prv.id))}
                    className="p-1 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    aria-label={`Eliminar ${prv.label}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              Comparación con el screening de alivio
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[10.5px]">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Área requerida</span>
                <span className="font-mono font-semibold">{fmtNum(requiredVentArea125Cm2, 0)} cm²</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Instalada</span>
                <span className="font-mono font-semibold">{fmtNum(installedPrvArea, 0)} cm²</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">EqLA₁₂₅ recinto</span>
                <span className="font-mono font-semibold">{fmtNum(eqLa125Cm2, 0)} cm²</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">PRV adicional est.</span>
                <span className="font-mono font-semibold">{fmtNum(additionalPrvCm2, 0)} cm²</span>
              </div>
            </div>
            <div className="text-[10.5px] leading-snug">
              {deficit > 0 ? (
                <span className="inline-flex items-start gap-1 text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Déficit de referencia: {fmtNum(deficit, 0)} cm² para el área requerida con
                  límite {fmtNum(enclosureLimitPa, 0)} Pa.
                </span>
              ) : installedPrvArea > 0 ? (
                <span className="inline-flex items-start gap-1 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  Superávit de referencia: {fmtNum(surplus, 0)} cm² frente al área requerida.
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  Configura PRV para comparar la cobertura del área requerida.
                </span>
              )}
            </div>
            <p className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-snug">
              Comparación informativa de pre-diseño. Verifica el fabricante, el área efectiva y la
              aprobación del AHJ; no se emite un resultado PASS/FAIL.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
