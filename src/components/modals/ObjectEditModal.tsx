import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CopyPlus,
  Package,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import {
  ObjectVolumeMode,
  ROOM_OBJECT_LIMITS,
  RoomConfig,
  RoomObject,
} from '../../types/rackvol';
import { OBJECT_CATEGORY_META, getObjectPreset } from '../../data/objectCatalog';
import { fmtNum, roundTo } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import { normalizeAngle } from '../../utils/rackLayout';
import { computeObjectDisplacedVolume, fitObjectToRoom } from '../../utils/objectGeometry';
import { CopyButton } from '../CopyButton';
import { Modal } from '../Modal';

interface ObjectEditModalProps {
  object: RoomObject | null;
  room: RoomConfig;
  onClose: () => void;
  onSave: (updated: RoomObject) => { ok: boolean; error?: string };
  onDuplicate: (objectId: string) => void;
  onDelete: (objectId: string) => void;
  onCopied: (label: string, value: string) => void;
}

const VOLUME_MODE_LABELS: Record<ObjectVolumeMode, string> = {
  preset: 'Volumen del catálogo / editable',
  solid: 'Caja sólida (An × La × Al)',
  custom: 'Volumen personalizado',
  none: 'No resta volumen (decorativo)',
};

export const ObjectEditModal: React.FC<ObjectEditModalProps> = ({
  object,
  room,
  onClose,
  onSave,
  onDuplicate,
  onDelete,
  onCopied,
}) => {
  const [label, setLabel] = useState('');
  const [width, setWidth] = useState('0.6');
  const [depth, setDepth] = useState('0.45');
  const [height, setHeight] = useState('0.75');
  const [rotation, setRotation] = useState('0');
  const [elevation, setElevation] = useState('0');
  const [posX, setPosX] = useState('0');
  const [posZ, setPosZ] = useState('0');
  const [volumeMode, setVolumeMode] = useState<ObjectVolumeMode>('preset');
  const [volumeM3, setVolumeM3] = useState('0');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!object) return;
    setLabel(object.label);
    setWidth(fmtNum(object.width));
    setDepth(fmtNum(object.depth));
    setHeight(fmtNum(object.height));
    setRotation(String(Math.round(object.rotation * 10) / 10));
    setElevation(fmtNum(object.elevation));
    setPosX(fmtNum(object.x));
    setPosZ(fmtNum(object.z));
    setVolumeMode(object.volumeMode);
    setVolumeM3(fmtNum(object.volumeM3, 3));
    setNotes(object.notes ?? '');
    setError(null);
    setConfirmDelete(false);
  }, [object]);

  if (!object) return null;

  const preset = getObjectPreset(object.presetId);
  const meta = OBJECT_CATEGORY_META[object.category];

  const parse = (s: string, fallback: number) => {
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) ? n : fallback;
  };
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

  const pW = clamp(parse(width, object.width), ROOM_OBJECT_LIMITS.minDim, ROOM_OBJECT_LIMITS.maxDim);
  const pD = clamp(parse(depth, object.depth), ROOM_OBJECT_LIMITS.minDim, ROOM_OBJECT_LIMITS.maxDim);
  const pH = clamp(parse(height, object.height), ROOM_OBJECT_LIMITS.minHeight, ROOM_OBJECT_LIMITS.maxHeight);
  const pRot = normalizeAngle(parse(rotation, object.rotation));
  const pElev = clamp(parse(elevation, object.elevation), 0, Math.max(0, room.height - pH));
  const pX = parse(posX, object.x);
  const pZ = parse(posZ, object.z);
  const pVol = clamp(parse(volumeM3, object.volumeM3), 0, ROOM_OBJECT_LIMITS.maxVolumeM3);

  const displaced = computeObjectDisplacedVolume({
    width: pW,
    depth: pD,
    height: pH,
    volumeMode,
    volumeM3: pVol,
  });
  const beyondProtected = pElev + pH > room.protectedHeight + 1e-4;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const candidate: RoomObject = {
      ...object,
      label: label.trim().slice(0, ROOM_OBJECT_LIMITS.maxLabel) || object.label,
      width: roundTo(pW, 2),
      depth: roundTo(pD, 2),
      height: roundTo(pH, 2),
      rotation: pRot,
      elevation: roundTo(pElev, 2),
      x: roundTo(pX, 2),
      z: roundTo(pZ, 2),
      volumeMode,
      volumeM3: roundTo(pVol, 3),
      notes: notes.trim() ? notes.trim().slice(0, ROOM_OBJECT_LIMITS.maxNotes) : undefined,
    };
    if (!candidate.notes) delete candidate.notes;
    const fitted = fitObjectToRoom(candidate, room);
    const res = onSave(fitted);
    if (!res.ok) {
      setError(res.error ?? 'No fue posible guardar el objeto.');
      return;
    }
    onClose();
  };

  return (
    <Modal
      open={Boolean(object)}
      onClose={onClose}
      title={`Editar ${object.label}`}
      subtitle={`${preset?.name ?? 'Objeto personalizado'} · ${meta?.label ?? object.category}`}
      icon={<Package className="w-4.5 h-4.5 text-emerald-600" />}
      accentClass="bg-gradient-to-r from-emerald-500 to-sky-600"
      maxWidthClass="max-w-lg"
      footer={
        <>
          <div className="flex items-center gap-1.5">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar</span>
              </button>
            ) : (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onDelete(object.id);
                    onClose();
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2 py-1.5 rounded-lg text-xs text-slate-600 hover:bg-slate-200/70"
                >
                  No
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                onDuplicate(object.id);
                onClose();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-200/70 transition-colors"
            >
              <CopyPlus className="w-3.5 h-3.5" />
              <span>Duplicar</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="rv-object-edit-form"
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 shadow-xs"
            >
              Guardar
            </button>
          </div>
        </>
      }
    >
      <form id="rv-object-edit-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="rv-object-label" className="block text-xs font-semibold text-slate-700 mb-1">
              Etiqueta
            </label>
            <input
              id="rv-object-label"
              type="text"
              maxLength={ROOM_OBJECT_LIMITS.maxLabel}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
          </div>
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-50/80 border border-emerald-200">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                Volumen desplazado
              </div>
              <div className="font-mono text-base font-bold text-emerald-950 tabular-nums">
                {fmtNum(displaced, 3)} <span className="text-xs font-sans font-medium">m³</span>
              </div>
            </div>
            <CopyButton
              value={fmtNum(displaced, 3)}
              label={`Volumen ${object.label} (m³)`}
              onCopied={onCopied}
              className="w-7 h-7"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-700">Medidas de la caja envolvente (metros)</div>
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <label htmlFor="rv-object-h" className="block text-[11px] font-semibold text-green-700 dark:text-green-400 mb-1">
                Alto (m)
              </label>
              <input
                id="rv-object-h"
                type="number"
                step="0.01"
                min={ROOM_OBJECT_LIMITS.minHeight}
                max={Math.min(ROOM_OBJECT_LIMITS.maxHeight, room.height)}
                value={height}
                onChange={(e) => {
                  setHeight(e.target.value);
                  setError(null);
                }}
                className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-bold tabular-nums"
              />
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <label htmlFor="rv-object-w" className="block text-[11px] font-semibold text-red-700 dark:text-red-400 mb-1">
                Ancho (m)
              </label>
              <input
                id="rv-object-w"
                type="number"
                step="0.01"
                min={ROOM_OBJECT_LIMITS.minDim}
                max={ROOM_OBJECT_LIMITS.maxDim}
                value={width}
                onChange={(e) => {
                  setWidth(e.target.value);
                  setError(null);
                }}
                className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-bold tabular-nums"
              />
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <label htmlFor="rv-object-d" className="block text-[11px] font-semibold text-blue-700 dark:text-blue-400 mb-1">
                Largo (m)
              </label>
              <input
                id="rv-object-d"
                type="number"
                step="0.01"
                min={ROOM_OBJECT_LIMITS.minDim}
                max={ROOM_OBJECT_LIMITS.maxDim}
                value={depth}
                onChange={(e) => {
                  setDepth(e.target.value);
                  setError(null);
                }}
                className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-bold tabular-nums"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <label htmlFor="rv-object-x" className="block text-[11px] font-semibold text-red-700 dark:text-red-400 mb-1">
              Posición X (m)
            </label>
            <input
              id="rv-object-x"
              type="number"
              step="0.05"
              value={posX}
              onChange={(e) => setPosX(e.target.value)}
              className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-bold tabular-nums"
            />
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <label htmlFor="rv-object-z" className="block text-[11px] font-semibold text-blue-700 dark:text-blue-400 mb-1">
              Posición Z (m)
            </label>
            <input
              id="rv-object-z"
              type="number"
              step="0.05"
              value={posZ}
              onChange={(e) => setPosZ(e.target.value)}
              className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-bold tabular-nums"
            />
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <label htmlFor="rv-object-elev" className="block text-[11px] font-semibold text-green-700 dark:text-green-400 mb-1">
              Base Y (m)
            </label>
            <input
              id="rv-object-elev"
              type="number"
              step="0.01"
              min={0}
              max={Math.max(0, room.height - pH)}
              value={elevation}
              onChange={(e) => setElevation(e.target.value)}
              className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-bold tabular-nums"
            />
          </div>
        </div>
        <p className="-mt-2 text-[10px] text-slate-500 dark:text-slate-400">
          La base Y se mide sobre el piso terminado; súbela para equipos apoyados sobre escritorios o mesones.
        </p>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Rotación (eje Y)</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                step="15"
                value={rotation}
                onChange={(e) => setRotation(e.target.value)}
                aria-label="Ángulo de rotación en grados"
                className="w-16 h-7 px-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold text-right"
              />
              <span className="text-xs text-slate-500 dark:text-slate-400">°</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRotation(String(normalizeAngle(pRot - 90)))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" /> -90°
            </button>
            <button
              type="button"
              onClick={() => setRotation(String(normalizeAngle(pRot + 90)))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RotateCw className="w-3.5 h-3.5" /> +90°
            </button>
            <div className="flex items-center gap-1 ml-auto">
              {[0, 90, 180, 270].map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => setRotation(String(deg))}
                  className={cn(
                    'px-2 py-1 rounded-md font-mono text-[11px] font-semibold border transition-colors',
                    Math.round(pRot) === deg
                      ? 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 border-slate-900 dark:border-sky-400'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  {deg}°
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="rv-object-volume-mode" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Modo de volumen
            </label>
            <select
              id="rv-object-volume-mode"
              value={volumeMode}
              onChange={(e) => setVolumeMode(e.target.value as ObjectVolumeMode)}
              className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white text-xs font-semibold"
            >
              {(Object.keys(VOLUME_MODE_LABELS) as ObjectVolumeMode[]).map((mode) => (
                <option key={mode} value={mode}>
                  {VOLUME_MODE_LABELS[mode]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="rv-object-volume" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Volumen almacenado (m³)
            </label>
            <input
              id="rv-object-volume"
              type="number"
              step="0.005"
              min={0}
              max={ROOM_OBJECT_LIMITS.maxVolumeM3}
              disabled={volumeMode === 'solid' || volumeMode === 'none'}
              value={volumeMode === 'solid' ? fmtNum(pW * pD * pH, 3) : volumeMode === 'none' ? '0' : volumeM3}
              onChange={(e) => setVolumeM3(e.target.value)}
              className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-bold tabular-nums disabled:opacity-50"
            />
          </div>
        </div>

        <div>
          <label htmlFor="rv-object-notes" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Notas (opcional)
          </label>
          <textarea
            id="rv-object-notes"
            rows={2}
            maxLength={ROOM_OBJECT_LIMITS.maxNotes}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ubicación, número de inventario, observaciones…"
            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white text-xs resize-none"
          />
        </div>

        {beyondProtected && (
          <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              La parte superior del objeto queda por encima de la altura protegida. Solo la fracción
              dentro de esa altura se descuenta del volumen neto protegido.
            </span>
          </div>
        )}

        {error && (
          <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">{error}</p>
        )}
      </form>
    </Modal>
  );
};
