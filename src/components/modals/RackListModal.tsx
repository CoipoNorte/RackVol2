import React, { useEffect, useState } from 'react';
import {
  CopyPlus,
  Pencil,
  Plus,
  RotateCw,
  Server,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_RACK_TEMPLATE,
  RACK_LIMITS,
  RACK_PRESETS,
  RackDimensions,
  RackItem,
  RoomConfig,
} from '../../types/rackvol';
import { computeRackVolume, fmtNum, roundTo } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import { Modal } from '../Modal';

interface RackListModalProps {
  open: boolean;
  racks: RackItem[];
  room: RoomConfig;
  nextTemplate: RackDimensions;
  lastCreatedRackId: string | null;
  tallestRackId: string | null;
  onClose: () => void;
  onAddRack: (dims: RackDimensions) => void;
  onEditRack: (rackId: string) => void;
  onRotateRack: (rackId: string, delta: number) => void;
  onDuplicateRack: (rackId: string) => void;
  onDeleteRack: (rackId: string) => void;
  onClearAll: () => void;
}

export const RackListModal: React.FC<RackListModalProps> = ({
  open,
  racks,
  room,
  nextTemplate,
  lastCreatedRackId,
  tallestRackId,
  onClose,
  onAddRack,
  onEditRack,
  onRotateRack,
  onDuplicateRack,
  onDeleteRack,
  onClearAll,
}) => {
  const [newW, setNewW] = useState(fmtNum(nextTemplate.width));
  const [newD, setNewD] = useState(fmtNum(nextTemplate.depth));
  const [newH, setNewH] = useState(fmtNum(nextTemplate.height));
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!open) return;
    const base = racks.length === 0 ? DEFAULT_RACK_TEMPLATE : nextTemplate;
    setNewW(fmtNum(base.width));
    setNewD(fmtNum(base.depth));
    setNewH(fmtNum(Math.min(base.height, room.height)));
    setConfirmClear(false);
  }, [open, nextTemplate, racks.length, room.height]);

  const parseClamp = (s: string, min: number, max: number, fb: number) => {
    const n = Number(s.replace(',', '.'));
    return roundTo(Math.max(min, Math.min(max, Number.isFinite(n) ? n : fb)), 2);
  };

  const handleAdd = (e: React.FormEvent) => {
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

  const totalVol = racks.reduce((acc, r) => acc + computeRackVolume(r), 0);
  const lastRack = racks.find((r) => r.id === lastCreatedRackId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Gestión de Racks (${racks.length})`}
      subtitle={`Volumen total ocupado: ${fmtNum(totalVol)} m³ · Haz clic en un rack en 3D para editarlo`}
      icon={<Server className="w-4.5 h-4.5 text-amber-600" />}
      accentClass="bg-gradient-to-r from-amber-500 to-emerald-500"
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <div>
            {racks.length > 0 &&
              (!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Vaciar todos
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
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
              ))}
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
      <div className="space-y-4">
        {/* Formulario de creación (hereda del último rack creado o estándar si es el primero) */}
        <form
          onSubmit={handleAdd}
          className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="text-xs font-bold text-emerald-950 dark:text-emerald-200">Agregar nuevo rack</span>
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
              <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">Alto (m)</label>
              <input
                type="number"
                step="0.01"
                min={RACK_LIMITS.minHeight}
                max={Math.min(RACK_LIMITS.maxHeight, room.height)}
                value={newH}
                onChange={(e) => setNewH(e.target.value)}
                className="w-full h-8 px-2 rounded-lg border border-emerald-300 bg-white font-mono text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">Ancho (m)</label>
              <input
                type="number"
                step="0.01"
                min={RACK_LIMITS.minWidth}
                max={RACK_LIMITS.maxWidth}
                value={newW}
                onChange={(e) => setNewW(e.target.value)}
                className="w-full h-8 px-2 rounded-lg border border-emerald-300 bg-white font-mono text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">Largo (m)</label>
              <input
                type="number"
                step="0.01"
                min={RACK_LIMITS.minDepth}
                max={RACK_LIMITS.maxDepth}
                value={newD}
                onChange={(e) => setNewD(e.target.value)}
                className="w-full h-8 px-2 rounded-lg border border-emerald-300 bg-white font-mono text-xs font-semibold"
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

        {/* Lista de racks */}
        {racks.length === 0 ? (
          <div className="py-10 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70">
            <Server className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-600">El recinto no tiene racks</p>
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
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">{r.label}</span>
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
                      <strong className="text-slate-800 dark:text-slate-100">{fmtNum(vol, 2)} m³</strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRotateRack(r.id, 90)}
                      title="Rotar +90°"
                      className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-600 hover:bg-slate-200/70"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditRack(r.id)}
                      title="Editar medidas"
                      className="flex items-center justify-center w-7 h-7 rounded-lg text-sky-700 bg-sky-50 hover:bg-sky-100"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateRack(r.id)}
                      title="Duplicar"
                      className="flex items-center justify-center w-7 h-7 rounded-lg text-slate-600 hover:bg-slate-200/70"
                    >
                      <CopyPlus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRack(r.id)}
                      title="Eliminar"
                      className="flex items-center justify-center w-7 h-7 rounded-lg text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};
