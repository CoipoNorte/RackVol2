import React, { useEffect, useMemo, useState } from 'react';
import {
  CopyPlus,
  Layers,
  Package,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Server,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_RACK_TEMPLATE,
  ObjectCategory,
  RACK_LIMITS,
  RACK_PRESETS,
  RackDimensions,
  RackItem,
  ROOM_OBJECT_LIMITS,
  RoomConfig,
  RoomObject,
} from '../../types/rackvol';
import {
  OBJECT_CATEGORIES,
  OBJECT_CATEGORY_META,
  OBJECT_PRESETS,
  getObjectPreset,
} from '../../data/objectCatalog';
import { computeRackVolume, fmtNum, roundTo } from '../../utils/calculations';
import {
  computeObjectDisplacedVolume,
  objectVolumeWithinHeight,
} from '../../utils/objectGeometry';
import { cn } from '../../utils/cn';
import { Modal } from '../Modal';

interface InventoryModalProps {
  open: boolean;
  racks: RackItem[];
  objects: RoomObject[];
  room: RoomConfig;
  protectedHeight: number;
  nextTemplate: RackDimensions;
  lastCreatedRackId: string | null;
  tallestRackId: string | null;
  onClose: () => void;
  onAddRack: (dims: RackDimensions) => void;
  onEditRack: (rackId: string) => void;
  onRotateRack: (rackId: string, delta: number) => void;
  onDuplicateRack: (rackId: string) => void;
  onDeleteRack: (rackId: string) => void;
  onClearAllRacks: () => void;
  onAddObject: (presetId: string) => void;
  onEditObject: (objectId: string) => void;
  onRotateObject: (objectId: string, delta: number) => void;
  onDuplicateObject: (objectId: string) => void;
  onDeleteObject: (objectId: string) => void;
  onClearAllObjects: () => void;
}

type InventoryTab = 'racks' | 'objects';

export const InventoryModal: React.FC<InventoryModalProps> = ({
  open,
  racks,
  objects,
  room,
  protectedHeight,
  nextTemplate,
  lastCreatedRackId,
  tallestRackId,
  onClose,
  onAddRack,
  onEditRack,
  onRotateRack,
  onDuplicateRack,
  onDeleteRack,
  onClearAllRacks,
  onAddObject,
  onEditObject,
  onRotateObject,
  onDuplicateObject,
  onDeleteObject,
  onClearAllObjects,
}) => {
  const [tab, setTab] = useState<InventoryTab>('racks');
  const [newW, setNewW] = useState(fmtNum(nextTemplate.width));
  const [newD, setNewD] = useState(fmtNum(nextTemplate.depth));
  const [newH, setNewH] = useState(fmtNum(nextTemplate.height));
  const [confirmClear, setConfirmClear] = useState(false);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<ObjectCategory | 'todas'>('todas');

  useEffect(() => {
    if (!open) return;
    const base = racks.length === 0 ? DEFAULT_RACK_TEMPLATE : nextTemplate;
    setNewW(fmtNum(base.width));
    setNewD(fmtNum(base.depth));
    setNewH(fmtNum(Math.min(base.height, room.height)));
    setConfirmClear(false);
  }, [open, nextTemplate, racks.length, room.height]);

  useEffect(() => {
    setConfirmClear(false);
  }, [tab]);

  const parseClamp = (s: string, min: number, max: number, fb: number) => {
    const n = Number(s.replace(',', '.'));
    return roundTo(Math.max(min, Math.min(max, Number.isFinite(n) ? n : fb)), 2);
  };

  const handleAddRack = (e: React.FormEvent) => {
    e.preventDefault();
    const dims: RackDimensions = {
      width: parseClamp(newW, RACK_LIMITS.minWidth, RACK_LIMITS.maxWidth, nextTemplate.width),
      depth: parseClamp(newD, RACK_LIMITS.minDepth, RACK_LIMITS.maxDepth, nextTemplate.depth),
      height: parseClamp(
        newH,
        RACK_LIMITS.minHeight,
        Math.min(RACK_LIMITS.maxHeight, room.height),
        Math.min(nextTemplate.height, room.height)
      ),
    };
    onAddRack(dims);
  };

  const totalRackVol = useMemo(
    () => racks.reduce((acc, r) => acc + computeRackVolume(r), 0),
    [racks]
  );
  const lastRack = racks.find((r) => r.id === lastCreatedRackId);

  const totalObjectVol = useMemo(
    () => objects.reduce((acc, o) => acc + computeObjectDisplacedVolume(o), 0),
    [objects]
  );
  const totalProtectedObjectVol = useMemo(
    () =>
      objects.reduce((acc, o) => acc + objectVolumeWithinHeight(o, protectedHeight), 0),
    [objects, protectedHeight]
  );

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return OBJECT_PRESETS.filter((p) => {
      if (category !== 'todas' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        OBJECT_CATEGORY_META[p.category].label.toLowerCase().includes(q)
      );
    });
  }, [search, category]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Inventario del recinto (${racks.length + objects.length})`}
      subtitle={
        tab === 'racks'
          ? `Racks: ${fmtNum(totalRackVol)} m³ · Haz clic en un rack en 3D para editarlo`
          : `Mobiliario: ${fmtNum(totalObjectVol)} m³ desplazados · ${fmtNum(totalProtectedObjectVol)} m³ dentro de la altura protegida`
      }
      icon={<Layers className="w-4.5 h-4.5 text-emerald-600" />}
      accentClass="bg-gradient-to-r from-emerald-500 via-sky-500 to-amber-500"
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <div>
            {tab === 'racks' && racks.length > 0 && (
              !confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Vaciar racks
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllRacks();
                      setConfirmClear(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
                  >
                    Sí, eliminar todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2 py-1.5 rounded-lg text-xs text-slate-600 hover:bg-slate-200/70"
                  >
                    Cancelar
                  </button>
                </div>
              )
            )}
            {tab === 'objects' && objects.length > 0 && (
              !confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Vaciar mobiliario
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllObjects();
                      setConfirmClear(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
                  >
                    Sí, eliminar todo
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2 py-1.5 rounded-lg text-xs text-slate-600 hover:bg-slate-200/70"
                  >
                    Cancelar
                  </button>
                </div>
              )
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800"
          >
            Cerrar
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {/* Pestañas */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('racks')}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all',
              tab === 'racks'
                ? 'bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 shadow-xs ring-1 ring-amber-300/70 dark:ring-amber-700/70'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            )}
          >
            <Server className="w-3.5 h-3.5" />
            Racks
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-amber-100 dark:bg-amber-900/70 text-amber-900 dark:text-amber-100">
              {racks.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('objects')}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition-all',
              tab === 'objects'
                ? 'bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-200 shadow-xs ring-1 ring-emerald-300/70 dark:ring-emerald-700/70'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            )}
          >
            <Package className="w-3.5 h-3.5" />
            Mobiliario y equipos
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-emerald-100 dark:bg-emerald-900/70 text-emerald-900 dark:text-emerald-100">
              {objects.length}
            </span>
          </button>
        </div>

        {tab === 'racks' ? (
          <>
            {/* Crear rack */}
            <form
              onSubmit={handleAddRack}
              className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                  Agregar nuevo rack
                </span>
                <span className="text-[10.5px] font-medium text-emerald-800 dark:text-emerald-300 bg-white/80 dark:bg-slate-900/70 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  {racks.length === 0
                    ? 'Primero: estándar 42U (0.60×1.00×2.00 m)'
                    : lastRack
                      ? `Hereda de ${lastRack.label}`
                      : 'Hereda del último rack creado'}
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 items-end">
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    Alto (m)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={RACK_LIMITS.minHeight}
                    max={Math.min(RACK_LIMITS.maxHeight, room.height)}
                    value={newH}
                    onChange={(e) => setNewH(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    Ancho (m)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={RACK_LIMITS.minWidth}
                    max={RACK_LIMITS.maxWidth}
                    value={newW}
                    onChange={(e) => setNewW(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 mb-0.5">
                    Largo (m)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={RACK_LIMITS.minDepth}
                    max={RACK_LIMITS.maxDepth}
                    value={newD}
                    onChange={(e) => setNewD(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold"
                  />
                </div>
                <button
                  type="submit"
                  className="col-span-3 sm:col-span-1 inline-flex items-center justify-center gap-1 h-8 px-3 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                  Agregar
                </button>
              </div>

              <div className="flex flex-wrap gap-1">
                {RACK_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => {
                      setNewW(fmtNum(p.dims.width));
                      setNewD(fmtNum(p.dims.depth));
                      setNewH(fmtNum(Math.min(p.dims.height, room.height)));
                    }}
                    className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-white/90 hover:bg-white border border-emerald-200 text-slate-700"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </form>

            {racks.length === 0 ? (
              <div className="py-10 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 dark:bg-slate-800/40 dark:border-slate-700">
                <Server className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  El recinto no tiene racks
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  El primer rack que agregues usará las medidas estándar 42U (0.60 × 1.00 × 2.00 m).
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {racks.map((r) => {
                  const isTallest = r.id === tallestRackId;
                  const isOver = r.height > room.protectedHeight + 1e-4;
                  const vol = computeRackVolume(r);
                  return (
                    <div
                      key={r.id}
                      className={cn(
                        'flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-colors',
                        isOver
                          ? 'bg-red-50/70 dark:bg-red-950/40 border-red-200 dark:border-red-800'
                          : isTallest
                            ? 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800'
                            : 'bg-white dark:bg-slate-800/70 border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                            {r.label}
                          </span>
                          {isTallest && (
                            <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-amber-200 dark:bg-amber-800 text-amber-950 dark:text-amber-100">
                              MÁS ALTO
                            </span>
                          )}
                          {isOver && (
                            <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-red-200 dark:bg-red-800 text-red-900 dark:text-red-100">
                              &gt; H. PROT.
                            </span>
                          )}
                          <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                            {Math.round(r.rotation)}°
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
                          An {fmtNum(r.width)} × La {fmtNum(r.depth)} × Al {fmtNum(r.height)} m ·{' '}
                          <strong className="text-slate-800 dark:text-slate-100">
                            {fmtNum(vol, 2)} m³
                          </strong>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onRotateRack(r.id, 90)}
                          title="Rotar +90°"
                          className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditRack(r.id)}
                          title="Editar medidas"
                          className="flex items-center justify-center w-7 h-7 rounded-lg text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateRack(r.id)}
                          title="Duplicar"
                          className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                        >
                          <CopyPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRack(r.id)}
                          title="Eliminar"
                          className="flex items-center justify-center w-7 h-7 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <>
            {/* Catálogo de mobiliario y equipos */}
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200">
                  Agregar desde el catálogo
                </span>
                <span className="text-[10.5px] font-medium text-emerald-800 dark:text-emerald-300 bg-white/80 dark:bg-slate-900/70 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  {objects.length}/{ROOM_OBJECT_LIMITS.maxItems} objetos · se coloca en el primer hueco libre
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar escritorio, monitor, refrigerador, estantería…"
                    className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setCategory('todas')}
                    className={cn(
                      'px-2 py-1 rounded-md text-[10.5px] font-semibold border transition-colors',
                      category === 'todas'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    )}
                  >
                    Todas
                  </button>
                  {OBJECT_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={cn(
                        'px-2 py-1 rounded-md text-[10.5px] font-semibold border transition-colors',
                        category === cat
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      )}
                    >
                      {OBJECT_CATEGORY_META[cat].short}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto rv-scroll grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                {filteredPresets.length === 0 ? (
                  <p className="col-span-full py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No hay presets que coincidan con la búsqueda.
                  </p>
                ) : (
                  filteredPresets.map((preset) => {
                    const meta = OBJECT_CATEGORY_META[preset.category];
                    const tooMany = objects.length >= ROOM_OBJECT_LIMITS.maxItems;
                    return (
                      <div
                        key={preset.id}
                        className="flex items-start justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: preset.color }}
                            />
                            <span className="text-[11.5px] font-bold text-slate-800 dark:text-slate-100 truncate">
                              {preset.name}
                            </span>
                          </div>
                          <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {fmtNum(preset.width)} × {fmtNum(preset.depth)} × {fmtNum(preset.height)} m ·{' '}
                            {fmtNum(preset.displacedVolumeM3, 2)} m³
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5 line-clamp-2">
                            {meta.short} · {preset.description}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={tooMany}
                          onClick={() => onAddObject(preset.id)}
                          title={`Agregar ${preset.name}`}
                          className="shrink-0 inline-flex items-center justify-center gap-1 h-7 px-2 rounded-lg text-[10.5px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Plus className="w-3 h-3" strokeWidth={2.5} />
                          Agregar
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {objects.length === 0 ? (
              <div className="py-10 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
                <Package className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  El recinto no tiene mobiliario ni equipos
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Agrega objetos del catálogo para descontar su volumen del volumen neto y verlos en 3D.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {objects.map((o) => {
                  const preset = getObjectPreset(o.presetId);
                  const meta = OBJECT_CATEGORY_META[o.category];
                  const vol = computeObjectDisplacedVolume(o);
                  const protectedVol = objectVolumeWithinHeight(o, protectedHeight);
                  const beyondProtected = o.elevation + o.height > protectedHeight + 1e-4;
                  return (
                    <div
                      key={o.id}
                      className={cn(
                        'flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-colors',
                        beyondProtected
                          ? 'bg-amber-50/70 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800'
                          : 'bg-white dark:bg-slate-800/70 border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: meta?.color ?? preset?.color ?? '#94a3b8' }}
                          />
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-white truncate">
                            {o.label}
                          </span>
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                            {meta?.short ?? o.category}
                          </span>
                          {o.volumeMode === 'none' && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200">
                              SIN VOLUMEN
                            </span>
                          )}
                          {beyondProtected && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-200 dark:bg-amber-800 text-amber-950 dark:text-amber-100">
                              &gt; H. PROT.
                            </span>
                          )}
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {Math.round(o.rotation)}°
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums mt-0.5">
                          An {fmtNum(o.width)} × La {fmtNum(o.depth)} × Al {fmtNum(o.height)} m ·{' '}
                          <strong className="text-slate-800 dark:text-slate-100">
                            {fmtNum(vol, 3)} m³
                          </strong>
                          {beyondProtected && (
                            <span className="text-amber-800 dark:text-amber-300">
                              {' '}
                              · {fmtNum(protectedVol, 3)} m³ en H. prot.
                            </span>
                          )}
                          {o.elevation > 0.001 && (
                            <span> · base Y {fmtNum(o.elevation)} m</span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          X {fmtNum(o.x)} · Z {fmtNum(o.z)} m
                          {o.notes ? ` · ${o.notes}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onRotateObject(o.id, 90)}
                          title="Rotar +90°"
                          className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditObject(o.id)}
                          title="Editar objeto"
                          className="flex items-center justify-center w-7 h-7 rounded-lg text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 dark:hover:bg-sky-900/60"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateObject(o.id)}
                          title="Duplicar"
                          className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700"
                        >
                          <CopyPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteObject(o.id)}
                          title="Eliminar"
                          className="flex items-center justify-center w-7 h-7 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
};
