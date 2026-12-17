import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CopyPlus,
  RotateCcw,
  RotateCw,
  Server,
  Trash2,
} from 'lucide-react';
import { RACK_LIMITS, RACK_PRESETS, RackItem, RoomConfig } from '../../types/rackvol';
import { computeRackVolume, fmtNum, roundTo } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import { normalizeAngle } from '../../utils/rackLayout';
import { CopyButton } from '../CopyButton';
import { Modal } from '../Modal';

interface RackEditModalProps {
  rack: RackItem | null;
  room: RoomConfig;
  isTallest: boolean;
  isLastCreated: boolean;
  onClose: () => void;
  onSave: (updated: RackItem) => { ok: boolean; error?: string };
  onDuplicate: (rackId: string) => void;
  onDelete: (rackId: string) => void;
  onCopied: (label: string, value: string) => void;
}

export const RackEditModal: React.FC<RackEditModalProps> = ({
  rack,
  room,
  isTallest,
  isLastCreated,
  onClose,
  onSave,
  onDuplicate,
  onDelete,
  onCopied,
}) => {
  const [label, setLabel] = useState('');
  const [width, setWidth] = useState('0.60');
  const [depth, setDepth] = useState('1.00');
  const [height, setHeight] = useState('2.00');
  const [rotation, setRotation] = useState('0');
  const [posX, setPosX] = useState('0');
  const [posZ, setPosZ] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!rack) return;
    setLabel(rack.label);
    setWidth(fmtNum(rack.width));
    setDepth(fmtNum(rack.depth));
    setHeight(fmtNum(rack.height));
    setRotation(String(Math.round(rack.rotation)));
    setPosX(fmtNum(rack.x));
    setPosZ(fmtNum(rack.z));
    setError(null);
    setConfirmDelete(false);
  }, [rack]);

  if (!rack) return null;

  const parse = (s: string, fallback: number) => {
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) ? n : fallback;
  };
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

  const pW = clamp(parse(width, rack.width), RACK_LIMITS.minWidth, RACK_LIMITS.maxWidth);
  const pD = clamp(parse(depth, rack.depth), RACK_LIMITS.minDepth, RACK_LIMITS.maxDepth);
  const pH = clamp(parse(height, rack.height), RACK_LIMITS.minHeight, RACK_LIMITS.maxHeight);
  const pRot = normalizeAngle(parse(rotation, rack.rotation));
  const pX = parse(posX, rack.x);
  const pZ = parse(posZ, rack.z);

  const vol = computeRackVolume({ width: pW, depth: pD, height: pH });
  const exceedsCeiling = pH > room.height + 1e-4;
  const exceedsProtected = pH > room.protectedHeight + 1e-4;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (exceedsCeiling) {
      setError(`El alto del rack (${fmtNum(pH)} m) no puede superar el alto del recinto (${fmtNum(room.height)} m).`);
      return;
    }
    const res = onSave({
      ...rack,
      label: label.trim() || rack.label,
      width: roundTo(pW, 2),
      depth: roundTo(pD, 2),
      height: roundTo(pH, 2),
      rotation: pRot,
      x: roundTo(pX, 2),
      z: roundTo(pZ, 2),
    });
    if (!res.ok) {
      setError(res.error ?? 'No fue posible ubicar el rack con esas medidas sin colisiones.');
      return;
    }
    onClose();
  };

  return (
    <Modal
      open={Boolean(rack)}
      onClose={onClose}
      title={`Editar rack ${rack.label}`}
      subtitle="Ajusta sus medidas individuales, orientación y posición en el terrario"
      icon={<Server className="w-4.5 h-4.5 text-amber-600" />}
      accentClass="bg-gradient-to-r from-amber-500 to-sky-600"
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
                    onDelete(rack.id);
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
                onDuplicate(rack.id);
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
              form="rv-rack-edit-form"
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 shadow-xs"
            >
              Guardar
            </button>
          </div>
        </>
      }
    >
      <form id="rv-rack-edit-form" onSubmit={handleSubmit} className="space-y-4">
        {/* Insignias informativas */}
        {(isTallest || isLastCreated) && (
          <div className="flex flex-wrap gap-1.5">
            {isTallest && (
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-100 text-amber-900 border border-amber-300">
                Rack más alto del recinto
              </span>
            )}
            {isLastCreated && (
              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-100 text-emerald-900 border border-emerald-300">
                Último creado · sus medidas se heredarán
              </span>
            )}
          </div>
        )}

        {/* Etiqueta + Volumen calculado */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="rv-rack-label" className="block text-xs font-semibold text-slate-700 mb-1">
              Identificador
            </label>
            <input
              id="rv-rack-label"
              type="text"
              maxLength={20}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
          </div>
          <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-amber-50/80 border border-amber-200">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                Volumen del rack
              </div>
              <div className="font-mono text-base font-bold text-amber-950 tabular-nums">
                {fmtNum(vol, 3)} <span className="text-xs font-sans font-medium">m³</span>
              </div>
            </div>
            <CopyButton
              value={fmtNum(vol, 3)}
              label={`Volumen ${rack.label} (m³)`}
              onCopied={onCopied}
              className="w-7 h-7"
            />
          </div>
        </div>

        {/* Medidas: Alto, Ancho, Largo */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-700">Medidas (metros)</div>
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <label htmlFor="rv-rack-h" className="block text-[11px] font-semibold text-green-700 dark:text-green-400 mb-1">
                Alto (m)
              </label>
              <input
                id="rv-rack-h"
                type="number"
                step="0.01"
                min={RACK_LIMITS.minHeight}
                max={Math.min(RACK_LIMITS.maxHeight, room.height)}
                value={height}
                onChange={(e) => {
                  setHeight(e.target.value);
                  setError(null);
                }}
                className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-bold tabular-nums"
              />
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <label htmlFor="rv-rack-w" className="block text-[11px] font-semibold text-red-700 dark:text-red-400 mb-1">
                Ancho (m)
              </label>
              <input
                id="rv-rack-w"
                type="number"
                step="0.01"
                min={RACK_LIMITS.minWidth}
                max={RACK_LIMITS.maxWidth}
                value={width}
                onChange={(e) => {
                  setWidth(e.target.value);
                  setError(null);
                }}
                className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-bold tabular-nums"
              />
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <label htmlFor="rv-rack-d" className="block text-[11px] font-semibold text-blue-700 dark:text-blue-400 mb-1">
                Largo (m)
              </label>
              <input
                id="rv-rack-d"
                type="number"
                step="0.01"
                min={RACK_LIMITS.minDepth}
                max={RACK_LIMITS.maxDepth}
                value={depth}
                onChange={(e) => {
                  setDepth(e.target.value);
                  setError(null);
                }}
                className="w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-bold tabular-nums"
              />
            </div>
          </div>

          {/* Presets rápidos */}
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {RACK_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => {
                  setWidth(fmtNum(p.dims.width));
                  setDepth(fmtNum(p.dims.depth));
                  setHeight(fmtNum(p.dims.height));
                  setError(null);
                }}
                className="px-2 py-1 rounded-md text-[10.5px] font-medium bg-slate-100 hover:bg-sky-50 hover:text-sky-800 hover:border-sky-300 border border-slate-200 text-slate-700 transition-colors"
                title={`Ancho × Largo × Alto: ${p.subtitle} m`}
              >
                <span className="font-semibold">{p.name}</span>{' '}
                <span className="font-mono text-[9.5px] text-slate-500">{p.subtitle}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Rotación */}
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

        {/* Posición exacta X / Z */}
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="rv-rack-x" className="block text-[11px] font-semibold text-slate-600 mb-1">
              Centro X (0 – {fmtNum(room.width)} m)
            </label>
            <input
              id="rv-rack-x"
              type="number"
              step="0.05"
              value={posX}
              onChange={(e) => setPosX(e.target.value)}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-xs font-semibold tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="rv-rack-z" className="block text-[11px] font-semibold text-slate-600 mb-1">
              Centro Z (0 – {fmtNum(room.length)} m)
            </label>
            <input
              id="rv-rack-z"
              type="number"
              step="0.05"
              value={posZ}
              onChange={(e) => setPosZ(e.target.value)}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 font-mono text-xs font-semibold tabular-nums"
            />
          </div>
        </div>

        {/* Advertencias */}
        {exceedsProtected && !exceedsCeiling && (
          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Este rack ({fmtNum(pH)} m) supera la altura protegida actual ({fmtNum(room.protectedHeight)} m).
            </span>
          </div>
        )}
        {error && (
          <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-50 border border-red-300 text-red-800 text-xs">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </form>
    </Modal>
  );
};
