import React, { useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  Check,
  Droplets,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  LeakSide,
  LeakSpec,
  LeakSurface,
  ROOM_FEATURE_LIMITS,
  RoomConfig,
  DoorConfig,
  WALL_META,
  WallSide,
  WindowSpec,
} from '../../types/rackvol';
import {
  adjustOpeningsToDoor,
  wallLengthM,
  windowOverlapsDoor,
} from '../../utils/roomFeatures';
import { fmtNum } from '../../utils/calculations';
import { cn } from '../../utils/cn';

interface RoomOpeningsPanelProps {
  room: RoomConfig;
  door: DoorConfig;
  windows: WindowSpec[];
  leaks: LeakSpec[];
  onChangeWindows: (next: WindowSpec[]) => void;
  onChangeLeaks: (next: LeakSpec[]) => void;
  lowerLeakageFraction: number;
  elaCm2: number;
  onApplyLowerFraction: (fraction: number) => void;
}

const WALLS: WallSide[] = ['north', 'south', 'east', 'west'];
const LEAK_SURFACES: Array<{ id: LeakSurface; label: string }> = [
  { id: 'wall', label: 'Pared' },
  { id: 'ceiling', label: 'Techo' },
  { id: 'floor', label: 'Piso' },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function inputNumber(value: string, fallback: number): number {
  const n = Number(value.replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

const fieldClass =
  'w-full h-7 px-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/35';

export const RoomOpeningsPanel: React.FC<RoomOpeningsPanelProps> = ({
  room,
  door,
  windows,
  leaks,
  onChangeWindows,
  onChangeLeaks,
  lowerLeakageFraction,
  elaCm2,
  onApplyLowerFraction,
}) => {
  const [winDraft, setWinDraft] = useState<WindowSpec | null>(null);
  const [winIsNew, setWinIsNew] = useState(false);
  const [leakDraft, setLeakDraft] = useState<LeakSpec | null>(null);
  const [leakIsNew, setLeakIsNew] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmF, setConfirmF] = useState(false);

  const totalWindowArea = windows.reduce((sum, w) => sum + w.width * w.height, 0);
  const lowerArea = leaks
    .filter((l) => l.side === 'lower')
    .reduce((sum, l) => sum + l.areaCm2, 0);
  const upperArea = leaks
    .filter((l) => l.side === 'upper')
    .reduce((sum, l) => sum + l.areaCm2, 0);
  const totalLeakArea = lowerArea + upperArea;
  const proposedF = totalLeakArea > 0 ? lowerArea / totalLeakArea : null;
  const clampedF = proposedF === null ? null : clamp(proposedF, 0.15, 0.5);
  const fOutOfRange =
    proposedF !== null && (proposedF < 0.15 - 1e-6 || proposedF > 0.5 + 1e-6);

  const startNewWindow = () => {
    const wall: WallSide = 'north';
    const maxW = Math.max(
      ROOM_FEATURE_LIMITS.windows.minWidth,
      Math.min(ROOM_FEATURE_LIMITS.windows.maxWidth, wallLengthM(wall, room) - 0.2)
    );
    setWinIsNew(true);
    setNotice(null);
    setWinDraft({
      id: `win-${Date.now().toString(36)}-${windows.length + 1}`,
      label: `Ventana ${windows.length + 1}`,
      wall,
      offset: 0,
      width: Math.min(0.8, maxW),
      height: Math.min(1.2, Math.max(0.2, room.height - 0.2)),
      sillHeight: Math.min(0.9, Math.max(0, room.height - 1.4)),
    });
  };

  const startNewLeak = () => {
    setLeakIsNew(true);
    setNotice(null);
    setLeakDraft({
      id: `leak-${Date.now().toString(36)}-${leaks.length + 1}`,
      label: `Fuga ${leaks.length + 1}`,
      surface: 'wall',
      wall: 'north',
      offset: 0,
      height: 0.3,
      areaCm2: 10,
      side: 'lower',
      notes: '',
    });
  };

  const saveWindow = () => {
    if (!winDraft) return;
    const limits = ROOM_FEATURE_LIMITS.windows;
    const wallLen = wallLengthM(winDraft.wall, room);
    const maxW = Math.min(limits.maxWidth, Math.max(limits.minWidth, wallLen - 0.1));
    const maxH = Math.min(limits.maxHeight, Math.max(limits.minHeight, room.height - 0.1));
    const width = clamp(winDraft.width, limits.minWidth, maxW);
    const height = clamp(winDraft.height, limits.minHeight, maxH);
    const maxSill = Math.max(0, room.height - height);
    const sillHeight = clamp(winDraft.sillHeight, 0, maxSill);
    const offMax = Math.max(0, wallLen / 2 - width / 2 - 0.05);
    const offset = clamp(winDraft.offset, -offMax, offMax);
    let next: WindowSpec = {
      ...winDraft,
      label: winDraft.label.trim().slice(0, 32) || `Ventana ${windows.length + 1}`,
      width,
      height,
      sillHeight,
      offset,
    };
    const adjusted = adjustOpeningsToDoor(
      {
        falseCeiling: { enabled: false, height: 0, includePlenumVolume: false },
        raisedFloor: { enabled: false, plenumHeight: 0, includePlenumVolume: false },
        windows: [next],
        leaks: [],
        hvacUnits: [],
        prvs: [],
      },
      room,
      door
    ).windows[0];
    if (Math.abs(adjusted.offset - next.offset) > 1e-6) {
      next = adjusted;
      setNotice('La ventana se desplazó para no tapar la puerta Fan Test.');
    }
    onChangeWindows(
      winIsNew
        ? [...windows, next]
        : windows.map((w) => (w.id === next.id ? next : w))
    );
    setWinDraft(null);
    setWinIsNew(false);
  };

  const saveLeak = () => {
    if (!leakDraft) return;
    const limits = ROOM_FEATURE_LIMITS.leaks;
    const isWall = leakDraft.surface === 'wall';
    const wall = isWall ? leakDraft.wall ?? 'north' : null;
    const offMax = isWall
      ? Math.max(0, wallLengthM(wall!, room) / 2 - 0.05)
      : Math.max(0, room.width / 2 - 0.05);
    const offset = clamp(leakDraft.offset, -offMax, offMax);
    const height = clamp(leakDraft.height, 0, room.height);
    const areaCm2 = clamp(leakDraft.areaCm2, limits.minAreaCm2, limits.maxAreaCm2);
    let next: LeakSpec = {
      ...leakDraft,
      label: leakDraft.label.trim().slice(0, 32) || `Fuga ${leaks.length + 1}`,
      wall,
      offset,
      height,
      areaCm2,
      notes: leakDraft.notes.trim().slice(0, 160),
    };
    const adjusted = adjustOpeningsToDoor(
      {
        falseCeiling: { enabled: false, height: 0, includePlenumVolume: false },
        raisedFloor: { enabled: false, plenumHeight: 0, includePlenumVolume: false },
        windows: [],
        leaks: [next],
        hvacUnits: [],
        prvs: [],
      },
      room,
      door
    ).leaks[0];
    if (Math.abs(adjusted.offset - next.offset) > 1e-6) {
      next = adjusted;
      setNotice('La fuga se desplazó para no quedar sobre la puerta Fan Test.');
    }
    onChangeLeaks(
      leakIsNew ? [...leaks, next] : leaks.map((l) => (l.id === next.id ? next : l))
    );
    setLeakDraft(null);
    setLeakIsNew(false);
  };

  const winOverlapPreview =
    winDraft !== null && windowOverlapsDoor(winDraft, room, door);
  const winWallLen = winDraft ? wallLengthM(winDraft.wall, room) : room.width;
  const winOffMax = Math.max(0, winWallLen / 2 - 0.05);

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
        {/* VENTANAS */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
              <AppWindow className="w-3.5 h-3.5" />
              Ventanas ({windows.length})
            </h3>
            <button
              type="button"
              onClick={startNewWindow}
              disabled={winDraft !== null || windows.length >= ROOM_FEATURE_LIMITS.windows.maxItems}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-3 h-3" />
              Añadir ventana
            </button>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            Área total: <strong className="font-mono">{fmtNum(totalWindowArea)} m²</strong>. Se
            dibujan sobre la pared sin modificar el volumen del recinto; se ajustan para despejar
            la puerta Fan Test.
          </p>

          {winDraft && (
            <div className="p-2.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-800 space-y-2">
              <div className="text-[11px] font-bold text-sky-900 dark:text-sky-200">
                {winIsNew ? 'Nueva ventana' : `Editar ${winDraft.label}`}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5 col-span-2">
                  <span>Etiqueta</span>
                  <input
                    type="text"
                    maxLength={32}
                    value={winDraft.label}
                    onChange={(e) => setWinDraft({ ...winDraft, label: e.target.value })}
                    className={cn(fieldClass, 'font-sans')}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Pared</span>
                  <select
                    value={winDraft.wall}
                    onChange={(e) =>
                      setWinDraft({
                        ...winDraft,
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
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Posición a lo largo (m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={-winOffMax}
                    max={winOffMax}
                    value={winDraft.offset}
                    onChange={(e) =>
                      setWinDraft({ ...winDraft, offset: inputNumber(e.target.value, 0) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Ancho (m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={ROOM_FEATURE_LIMITS.windows.minWidth}
                    max={winWallLen - 0.1}
                    value={winDraft.width}
                    onChange={(e) =>
                      setWinDraft({ ...winDraft, width: inputNumber(e.target.value, 0.8) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Alto (m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={ROOM_FEATURE_LIMITS.windows.minHeight}
                    max={room.height - 0.1}
                    value={winDraft.height}
                    onChange={(e) =>
                      setWinDraft({ ...winDraft, height: inputNumber(e.target.value, 1.2) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Antepecho (m)</span>
                  <input
                    type="number"
                    step="0.05"
                    min={0}
                    max={Math.max(0, room.height - winDraft.height)}
                    value={winDraft.sillHeight}
                    onChange={(e) =>
                      setWinDraft({ ...winDraft, sillHeight: inputNumber(e.target.value, 0) })
                    }
                    className={fieldClass}
                  />
                </label>
              </div>
              {winOverlapPreview && (
                <p className="text-[10px] text-amber-700 dark:text-amber-300 font-medium">
                  La ventana coincide con la puerta; se desplazará al guardar.
                </p>
              )}
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setWinDraft(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <X className="w-3 h-3" />
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={saveWindow}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold bg-sky-600 text-white hover:bg-sky-700"
                >
                  <Check className="w-3 h-3" />
                  Guardar ventana
                </button>
              </div>
            </div>
          )}

          {windows.length === 0 && !winDraft && (
            <p className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
              Sin ventanas configuradas. Añade una para documentar vanos y verlos en el visor 3D.
            </p>
          )}

          <div className="space-y-1.5 max-h-52 overflow-y-auto rv-scroll pr-0.5">
            {windows.map((win) => (
              <div
                key={win.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {win.label}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                    {WALL_META[win.wall].short} · {fmtNum(win.width)}×{fmtNum(win.height)} m ·
                    antepecho {fmtNum(win.sillHeight)} m · Δ {fmtNum(win.offset)} m
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setWinIsNew(false);
                      setNotice(null);
                      setWinDraft({ ...win });
                    }}
                    className="p-1 rounded-md text-slate-500 hover:text-sky-700 hover:bg-sky-50 dark:hover:bg-sky-950/50"
                    aria-label={`Editar ${win.label}`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeWindows(windows.filter((w) => w.id !== win.id))}
                    className="p-1 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    aria-label={`Eliminar ${win.label}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* FUGAS */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5" />
              Fugas ({leaks.length})
            </h3>
            <button
              type="button"
              onClick={startNewLeak}
              disabled={leakDraft !== null || leaks.length >= ROOM_FEATURE_LIMITS.leaks.maxItems}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-3 h-3" />
              Añadir fuga
            </button>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            Las fugas configuradas son un inventario de apoyo para estimar la fracción inferior
            propuesta; no sustituyen la medición de EqLA₁₀ del ensayo.
          </p>

          {leakDraft && (
            <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 space-y-2">
              <div className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                {leakIsNew ? 'Nueva fuga' : `Editar ${leakDraft.label}`}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5 col-span-2">
                  <span>Nombre / etiqueta</span>
                  <input
                    type="text"
                    maxLength={32}
                    value={leakDraft.label}
                    onChange={(e) => setLeakDraft({ ...leakDraft, label: e.target.value })}
                    className={cn(fieldClass, 'font-sans')}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Ubicación</span>
                  <select
                    value={leakDraft.surface}
                    onChange={(e) => {
                      const surface = e.target.value as LeakSurface;
                      setLeakDraft({
                        ...leakDraft,
                        surface,
                        wall: surface === 'wall' ? leakDraft.wall ?? 'north' : null,
                        offset: 0,
                      });
                    }}
                    className={cn(fieldClass, 'font-sans')}
                  >
                    {LEAK_SURFACES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
                {leakDraft.surface === 'wall' ? (
                  <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                    <span>Pared</span>
                    <select
                      value={leakDraft.wall ?? 'north'}
                      onChange={(e) =>
                        setLeakDraft({
                          ...leakDraft,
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
                  <span>
                    {leakDraft.surface === 'wall'
                      ? 'Posición a lo largo (m)'
                      : 'Desplazamiento X (m)'}
                  </span>
                  <input
                    type="number"
                    step="0.05"
                    value={leakDraft.offset}
                    onChange={(e) =>
                      setLeakDraft({ ...leakDraft, offset: inputNumber(e.target.value, 0) })
                    }
                    className={fieldClass}
                  />
                </label>
                {leakDraft.surface === 'wall' && (
                  <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                    <span>Altura (m)</span>
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      max={room.height}
                      value={leakDraft.height}
                      onChange={(e) =>
                        setLeakDraft({
                          ...leakDraft,
                          height: inputNumber(e.target.value, 0),
                        })
                      }
                      className={fieldClass}
                    />
                  </label>
                )}
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Área (cm²)</span>
                  <input
                    type="number"
                    step="0.5"
                    min={ROOM_FEATURE_LIMITS.leaks.minAreaCm2}
                    max={ROOM_FEATURE_LIMITS.leaks.maxAreaCm2}
                    value={leakDraft.areaCm2}
                    onChange={(e) =>
                      setLeakDraft({ ...leakDraft, areaCm2: inputNumber(e.target.value, 10) })
                    }
                    className={fieldClass}
                  />
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5">
                  <span>Zona</span>
                  <select
                    value={leakDraft.side}
                    onChange={(e) =>
                      setLeakDraft({ ...leakDraft, side: e.target.value as LeakSide })
                    }
                    className={cn(fieldClass, 'font-sans')}
                  >
                    <option value="lower">Inferior (zona baja)</option>
                    <option value="upper">Superior (zona alta)</option>
                  </select>
                </label>
                <label className="text-[10px] text-slate-600 dark:text-slate-300 space-y-0.5 col-span-2">
                  <span>Comentario</span>
                  <input
                    type="text"
                    maxLength={160}
                    value={leakDraft.notes}
                    onChange={(e) => setLeakDraft({ ...leakDraft, notes: e.target.value })}
                    placeholder="Ej. pasacables sin sellar, junta de puerta…"
                    className={cn(fieldClass, 'font-sans')}
                  />
                </label>
              </div>
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setLeakDraft(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                >
                  <X className="w-3 h-3" />
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={saveLeak}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold bg-amber-600 text-white hover:bg-amber-700"
                >
                  <Check className="w-3 h-3" />
                  Guardar fuga
                </button>
              </div>
            </div>
          )}

          {leaks.length === 0 && !leakDraft && (
            <p className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
              Sin fugas inventariadas. Registra aberturas conocidas para obtener una fracción
              inferior propuesta.
            </p>
          )}

          <div className="space-y-1.5 max-h-52 overflow-y-auto rv-scroll pr-0.5">
            {leaks.map((leak) => (
              <div
                key={leak.id}
                className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {leak.label}
                    </span>
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase',
                        leak.side === 'lower'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                          : 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300'
                      )}
                    >
                      {leak.side === 'lower' ? 'Inferior' : 'Superior'}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                    {leak.surface === 'wall'
                      ? `${WALL_META[leak.wall ?? 'north'].short} · Δ ${fmtNum(leak.offset)} m · h ${fmtNum(leak.height)} m`
                      : leak.surface === 'ceiling'
                        ? 'Techo'
                        : 'Piso'}{' '}
                    · {fmtNum(leak.areaCm2, 1)} cm²
                  </div>
                  {leak.notes && (
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {leak.notes}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setLeakIsNew(false);
                      setNotice(null);
                      setLeakDraft({ ...leak });
                    }}
                    className="p-1 rounded-md text-slate-500 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                    aria-label={`Editar ${leak.label}`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeLeaks(leaks.filter((l) => l.id !== leak.id))}
                    className="p-1 rounded-md text-slate-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    aria-label={`Eliminar ${leak.label}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Totales y fracción F propuesta */}
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="grid grid-cols-3 gap-2 text-[10.5px]">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Inferior</div>
                <div className="font-mono font-bold text-amber-700 dark:text-amber-300">
                  {fmtNum(lowerArea, 1)} cm²
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Superior</div>
                <div className="font-mono font-bold text-violet-700 dark:text-violet-300">
                  {fmtNum(upperArea, 1)} cm²
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Total</div>
                <div className="font-mono font-bold text-slate-800 dark:text-slate-100">
                  {fmtNum(totalLeakArea, 1)} cm²
                </div>
              </div>
            </div>
            <div className="text-[10.5px] text-slate-600 dark:text-slate-300 leading-snug">
              F propuesto por inventario:{' '}
              <strong className="font-mono">
                {proposedF === null ? '—' : `${fmtNum(proposedF * 100, 1)}% (${fmtNum(proposedF, 2)})`}
              </strong>
              . F activo en el modelo:{' '}
              <strong className="font-mono">{fmtNum(lowerLeakageFraction, 2)}</strong>.
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
              Comparativa informativa: total inventariado {fmtNum(totalLeakArea, 1)} cm² frente a
              EqLA₁₀ actual del ensayo {fmtNum(elaCm2, 1)} cm². El inventario no reemplaza EqLA₁₀.
            </div>
            {fOutOfRange && (
              <div className="flex items-start gap-1.5 text-[10px] text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  El modelo de retención admite F en 0.15–0.50; se aplicará{' '}
                  {clampedF !== null ? fmtNum(clampedF, 2) : '—'}.
                </span>
              </div>
            )}
            {!confirmF ? (
              <button
                type="button"
                disabled={clampedF === null}
                onClick={() => setConfirmF(true)}
                className="w-full px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Usar fugas configuradas como F
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-amber-100/70 dark:bg-amber-950/45 border border-amber-300 dark:border-amber-800">
                <span className="text-[10.5px] text-amber-900 dark:text-amber-200">
                  ¿Copiar F = {clampedF !== null ? fmtNum(clampedF, 2) : '—'} al modelo de hold?
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (clampedF !== null) onApplyLowerFraction(clampedF);
                      setConfirmF(false);
                    }}
                    className="px-2 py-1 rounded-md text-[10.5px] font-semibold bg-amber-700 text-white hover:bg-amber-800"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmF(false)}
                    className="px-2 py-1 rounded-md text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
