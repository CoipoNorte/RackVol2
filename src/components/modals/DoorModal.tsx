import React, { useEffect, useState } from 'react';
import { DoorOpen, Fan } from 'lucide-react';
import { DoorConfig, RoomConfig, RoomFeaturesConfig, WALL_META, WallSide } from '../../types/rackvol';
import { fmtNum, roundTo } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import { clampDoorToRoom, getDoorMaxOffset, getWallLength } from '../../utils/rackLayout';
import { fitDoorToRoom } from '../../utils/roomFeatures';
import { Modal } from '../Modal';

interface DoorModalProps {
  open: boolean;
  door: DoorConfig;
  room: RoomConfig;
  features: RoomFeaturesConfig;
  onClose: () => void;
  onChange: (door: DoorConfig) => void;
}

const WALL_ORDER: WallSide[] = ['north', 'south', 'east', 'west'];

export const DoorModal: React.FC<DoorModalProps> = ({ open, door, room, features, onClose, onChange }) => {
  const [draft, setDraft] = useState<DoorConfig>(door);

  useEffect(() => {
    if (open) {
      setDraft(clampDoorToRoom(door, room));
    }
  }, [open, door, room]);

  const update = (patch: Partial<DoorConfig>) => {
    const next = clampDoorToRoom({ ...draft, ...patch }, room);
    setDraft(next);
    onChange(next);
  };

  const fitted = fitDoorToRoom(draft, room, features);
  const wallLen = getWallLength(draft.wall, room);
  const maxOffset = getDoorMaxOffset(draft, room);
  const maxDoorW = Math.max(0.65, Math.min(1.8, roundTo(wallLen - 0.4, 2)));
  const maxDoorH = Math.max(1.5, Math.min(2.6, roundTo(room.height - 0.14, 2)));
  const distFromStart = roundTo(wallLen / 2 + draft.offset - draft.width / 2, 2);

  // Porcentaje visual de la puerta dentro del mini plano
  const doorPosPct = ((wallLen / 2 + draft.offset) / Math.max(0.1, wallLen)) * 100;
  const doorSizePct = Math.min(72, Math.max(16, (draft.width / Math.max(0.1, wallLen)) * 100));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Puerta y Equipo Fan Test"
      subtitle="Ubica la tela alumínica roja con ventilador amarillo en cualquiera de las cuatro paredes"
      icon={<DoorOpen className="w-4.5 h-4.5 text-rose-600" />}
      accentClass="bg-gradient-to-r from-rose-600 via-red-600 to-yellow-400"
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-between w-full">
          <span className="text-[11px] text-slate-500">Los cambios se reflejan en vivo en el visor 3D.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 transition-colors"
          >
            Listo
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Selector visual en planta de las 4 paredes */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3 text-center">
            Selecciona la pared del recinto
          </div>
          <div className="relative mx-auto w-56 h-40 flex items-center justify-center">
            {/* Botón Norte */}
            <button
              type="button"
              onClick={() => update({ wall: 'north' })}
              className={cn(
                'absolute -top-1 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-xs font-bold border transition-all z-10',
                draft.wall === 'north'
                  ? 'bg-rose-600 text-white border-rose-700 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-300 hover:border-rose-400'
              )}
            >
              Norte (N)
            </button>
            {/* Botón Sur */}
            <button
              type="button"
              onClick={() => update({ wall: 'south' })}
              className={cn(
                'absolute -bottom-1 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-xs font-bold border transition-all z-10',
                draft.wall === 'south'
                  ? 'bg-rose-600 text-white border-rose-700 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-300 hover:border-rose-400'
              )}
            >
              Sur (S)
            </button>
            {/* Botón Oeste */}
            <button
              type="button"
              onClick={() => update({ wall: 'west' })}
              className={cn(
                'absolute left-0 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-full text-xs font-bold border transition-all z-10',
                draft.wall === 'west'
                  ? 'bg-rose-600 text-white border-rose-700 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-300 hover:border-rose-400'
              )}
            >
              Oeste
            </button>
            {/* Botón Este */}
            <button
              type="button"
              onClick={() => update({ wall: 'east' })}
              className={cn(
                'absolute right-0 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-full text-xs font-bold border transition-all z-10',
                draft.wall === 'east'
                  ? 'bg-rose-600 text-white border-rose-700 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-300 hover:border-rose-400'
              )}
            >
              Este
            </button>

            {/* Rectángulo del recinto en planta */}
            <div className="relative w-28 h-24 rounded-md bg-slate-200/80 dark:bg-slate-700/70 border-2 border-slate-500 dark:border-slate-400 flex items-center justify-center">
              <span className="text-[10px] font-mono text-slate-600 dark:text-slate-200 text-center leading-tight">
                {fmtNum(room.width, 1)}×{fmtNum(room.length, 1)} m
              </span>

              {/* Indicador rojo + punto amarillo de la puerta */}
              {(draft.wall === 'north' || draft.wall === 'south') && (
                <div
                  className={cn(
                    'absolute h-2.5 rounded-xs bg-rose-600 border border-white flex items-center justify-center shadow-xs -translate-x-1/2',
                    draft.wall === 'north' ? '-top-1.5' : '-bottom-1.5'
                  )}
                  style={{ left: `${doorPosPct}%`, width: `${doorSizePct}%` }}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-yellow-300" />
                </div>
              )}
              {(draft.wall === 'west' || draft.wall === 'east') && (
                <div
                  className={cn(
                    'absolute w-2.5 rounded-xs bg-rose-600 border border-white flex items-center justify-center shadow-xs -translate-y-1/2',
                    draft.wall === 'west' ? '-left-1.5' : '-right-1.5'
                  )}
                  style={{ top: `${doorPosPct}%`, height: `${doorSizePct}%` }}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-yellow-300" />
                </div>
              )}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {WALL_ORDER.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => update({ wall: w })}
                className={cn(
                  'py-1 rounded-lg text-[11px] max-[379px]:text-[10px] font-medium border transition-colors',
                  draft.wall === w
                    ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-400 text-rose-900 dark:text-rose-200 font-semibold'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                {WALL_META[w].label}
                <span className="hidden min-[400px]:inline">
                  {' '}· <span className="font-mono text-[10px]">{WALL_META[w].axisHint}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Posición a lo largo de la pared */}
        <div className="p-3 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Posición en pared {WALL_META[draft.wall].label}</span>
            <span className="font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
              a {fmtNum(distFromStart)} m del origen ({draft.offset >= 0 ? '+' : ''}
              {fmtNum(draft.offset)} m)
            </span>
          </div>
          <input
            type="range"
            className="rv-range"
            min={-maxOffset}
            max={maxOffset}
            step={0.05}
            disabled={maxOffset <= 0.01}
            value={draft.offset}
            onChange={(e) => update({ offset: Number(e.target.value) })}
            aria-label="Posición de la puerta a lo largo de la pared"
          />
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => update({ offset: -maxOffset })}
              className="py-1 rounded-md text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
            >
              Inicio
            </button>
            <button
              type="button"
              onClick={() => update({ offset: 0 })}
              className="py-1 rounded-md text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
            >
              Centro
            </button>
            <button
              type="button"
              onClick={() => update({ offset: maxOffset })}
              className="py-1 rounded-md text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700"
            >
              Final
            </button>
          </div>
        </div>

        {/* Dimensiones de la puerta */}
        <div className="grid grid-cols-2 gap-3">
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
            <label htmlFor="rv-door-w" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Ancho de puerta (m)
            </label>
            <input
              id="rv-door-w"
              type="number"
              step="0.05"
              min={0.65}
              max={maxDoorW}
              value={draft.width}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) update({ width: v });
              }}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold tabular-nums"
            />
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
            <label htmlFor="rv-door-h" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
              Alto de puerta (m)
            </label>
            <input
              id="rv-door-h"
              type="number"
              step="0.05"
              min={1.5}
              max={maxDoorH}
              value={draft.height}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v)) update({ height: v });
              }}
              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold tabular-nums"
            />
          </div>
        </div>

        {(fitted.shortened || fitted.floorY > 0) && (
          <p role="status" className="text-[11.5px] leading-snug text-slate-700 dark:text-slate-200">
            {fitted.floorY > 0 && `Con el piso falso, la puerta parte a ${fmtNum(fitted.floorY)} m sobre la losa. `}
            {fitted.shortened &&
              `Entre piso y cielo caben ${fmtNum(fitted.door.height)} m de alto, así que se muestra con esa medida. Si quitas el piso o el cielo falso, vuelve a ${fmtNum(draft.height)} m.`}
          </p>
        )}

        {/* Giro del ventilador */}
        <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/35 border border-amber-200/90 dark:border-amber-800/80 cursor-pointer">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-yellow-400 text-slate-900">
              <Fan className={cn('w-4 h-4', draft.fanActive && 'animate-spin')} style={{ animationDuration: '3s' }} />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white">Ventilador amarillo en marcha</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300">Animación visual de prueba de presurización</div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={draft.fanActive}
            onChange={(e) => update({ fanActive: e.target.checked })}
            className="w-4 h-4 accent-rose-600 rounded"
          />
        </label>
      </div>
    </Modal>
  );
};
