import React, { useEffect, useState } from 'react';
import {
  Box,
  Building2,
  Database,
  Droplets,
  Mountain,
  RotateCcw,
  ShieldCheck,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  AGENT_CATEGORY_META,
  DoorConfig,
  EnvironmentConfig,
  FalseCeilingConfig,
  GAS_AGENTS,
  GasAgent,
  HvacUnitSpec,
  PrvSpec,
  RaisedFloorConfig,
  ROOM_LIMITS,
  LeakSpec,
  RoomConfig,
  RoomFeaturesConfig,
  WindowSpec,
} from '../../types/rackvol';
import { fmtNum, roundTo } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import { fitDoorToRoom } from '../../utils/roomFeatures';
import { CopyButton } from '../CopyButton';
import { Modal } from '../Modal';
import { RoomOpeningsPanel } from './RoomOpeningsPanel';
import { RoomClimatePanel } from './RoomClimatePanel';

interface RoomModalProps {
  open: boolean;
  initialTab?: 'room' | 'env' | 'structure' | 'features' | 'climate';
  room: RoomConfig;
  door: DoorConfig;
  environment: EnvironmentConfig;
  features: RoomFeaturesConfig;
  gasAgent: GasAgent;
  racksVolume: number;
  tallestHeight: number;
  elaCm2: number;
  lowerLeakageFraction: number;
  eqLa125Cm2: number;
  requiredVentArea125Cm2: number;
  additionalPrvCm2: number;
  enclosureLimitPa: number;
  onClose: () => void;
  onSave: (room: RoomConfig, environment: EnvironmentConfig, gasAgent: GasAgent, features: RoomFeaturesConfig) => void;
  onResetDefault: () => void;
  onCopied: (label: string, value: string) => void;
  onApplyLowerLeakageFraction: (fraction: number) => void;
}

export const RoomModal: React.FC<RoomModalProps> = ({
  open,
  initialTab = 'room',
  room,
  door,
  environment,
  features,
  gasAgent,
  racksVolume,
  tallestHeight,
  elaCm2,
  lowerLeakageFraction,
  eqLa125Cm2,
  requiredVentArea125Cm2,
  additionalPrvCm2,
  enclosureLimitPa,
  onClose,
  onSave,
  onResetDefault,
  onCopied,
  onApplyLowerLeakageFraction,
}) => {
  const [name, setName] = useState(room.name);
  const [width, setWidth] = useState(String(room.width));
  const [length, setLength] = useState(String(room.length));
  const [height, setHeight] = useState(String(room.height));
  const [protectedHeight, setProtectedHeight] = useState(String(room.protectedHeight));

  const [elevation, setElevation] = useState(String(environment.elevationMsnm));
  const [tempCurrent, setTempCurrent] = useState(String(environment.tempCurrent));
  const [tempMedian, setTempMedian] = useState(String(environment.tempMedian));
  const [humCurrent, setHumCurrent] = useState(String(environment.humidityCurrent));
  const [humMedian, setHumMedian] = useState(String(environment.humidityMedian));
  const [agent, setAgent] = useState<GasAgent>(gasAgent);
  const [confirmReset, setConfirmReset] = useState(false);
  const [mobileTab, setMobileTab] = useState<
    'room' | 'env' | 'structure' | 'features' | 'climate'
  >('room');

  // Estructura: cielo falso y piso falso
  const [falseCeiling, setFalseCeiling] = useState<FalseCeilingConfig>(features.falseCeiling);
  const [raisedFloor, setRaisedFloor] = useState<RaisedFloorConfig>(features.raisedFloor);
  const [windows, setWindows] = useState<WindowSpec[]>(features.windows);
  const [leaks, setLeaks] = useState<LeakSpec[]>(features.leaks);
  const [hvacUnits, setHvacUnits] = useState<HvacUnitSpec[]>(features.hvacUnits);
  const [prvs, setPrvs] = useState<PrvSpec[]>(features.prvs);

  useEffect(() => {
    if (!open) return;
    setName(room.name);
    setWidth(fmtNum(room.width));
    setLength(fmtNum(room.length));
    setHeight(fmtNum(room.height));
    setProtectedHeight(fmtNum(room.protectedHeight));
    setElevation(String(Math.round(environment.elevationMsnm)));
    setTempCurrent(String(environment.tempCurrent));
    setTempMedian(String(environment.tempMedian));
    setHumCurrent(String(environment.humidityCurrent));
    setHumMedian(String(environment.humidityMedian));
    setAgent(gasAgent);
    setFalseCeiling(features.falseCeiling);
    setRaisedFloor(features.raisedFloor);
    setWindows(features.windows);
    setLeaks(features.leaks);
    setHvacUnits(features.hvacUnits);
    setPrvs(features.prvs);
    setConfirmReset(false);
    if (initialTab === 'env') setMobileTab('env');
    else if (initialTab === 'structure') setMobileTab('structure');
    else if (initialTab === 'features') setMobileTab('features');
    else if (initialTab === 'climate') setMobileTab('climate');
    else setMobileTab('room');
  }, [open, room, environment, gasAgent, features, initialTab]);

  const parse = (s: string, fallback: number) => {
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) ? n : fallback;
  };

  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

  const pW = clamp(parse(width, room.width), ROOM_LIMITS.minWidth, ROOM_LIMITS.maxWidth);
  const pL = clamp(parse(length, room.length), ROOM_LIMITS.minLength, ROOM_LIMITS.maxLength);
  const pH = clamp(parse(height, room.height), ROOM_LIMITS.minHeight, ROOM_LIMITS.maxHeight);
  const pHp = clamp(parse(protectedHeight, room.protectedHeight), ROOM_LIMITS.minProtected, pH);

  const pFloorY = raisedFloor.enabled
    ? clamp(raisedFloor.plenumHeight, 0.05, Math.max(0.05, pH - 0.5))
    : 0;
  const pMaxCeiling = Math.max(0.1, pH - pFloorY);
  const pFcMin = Math.min(1.0, pMaxCeiling);
  const pFcHeight = falseCeiling.enabled
    ? clamp(falseCeiling.height, pFcMin, pMaxCeiling)
    : pMaxCeiling;
  const pCeilingBottomY = pFloorY + pFcHeight;
  const pUsableHeight = Math.max(0, pCeilingBottomY - pFloorY);
  const pEffHp = Math.min(pHp, pUsableHeight);

  const previewArea = pW * pL;
  const previewRaisedPlenumVol = previewArea * pFloorY;
  const previewCeilingPlenumVol = previewArea * Math.max(0, pH - pCeilingBottomY);
  const previewIncludedPlenum =
    (raisedFloor.enabled && raisedFloor.includePlenumVolume ? previewRaisedPlenumVol : 0) +
    (falseCeiling.enabled && falseCeiling.includePlenumVolume ? previewCeilingPlenumVol : 0);
  const previewGross = previewArea * pUsableHeight + previewIncludedPlenum;
  const previewNet = Math.max(0, previewGross - racksVolume);
  const previewProtectedGross = previewArea * pEffHp + previewIncludedPlenum;
  const previewProtectedNet = Math.max(0, previewProtectedGross - racksVolume);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextRoom: RoomConfig = {
      name: name.trim() || 'Sala CPD-01',
      width: roundTo(pW, 2),
      length: roundTo(pL, 2),
      height: roundTo(pH, 2),
      protectedHeight: roundTo(pEffHp, 2),
    };
    const nextEnv: EnvironmentConfig = {
      elevationMsnm: roundTo(clamp(parse(elevation, environment.elevationMsnm), -500, 9000), 0),
      tempCurrent: roundTo(clamp(parse(tempCurrent, environment.tempCurrent), -50, 70), 1),
      tempMedian: roundTo(clamp(parse(tempMedian, environment.tempMedian), -50, 70), 1),
      humidityCurrent: roundTo(clamp(parse(humCurrent, environment.humidityCurrent), 0, 100), 1),
      humidityMedian: roundTo(clamp(parse(humMedian, environment.humidityMedian), 0, 100), 1),
    };
    const nextFeatures: RoomFeaturesConfig = {
      falseCeiling: {
        ...falseCeiling,
        height: roundTo(
          falseCeiling.enabled
            ? pFcHeight
            : clamp(falseCeiling.height, pFcMin, pMaxCeiling),
          2
        ),
      },
      raisedFloor: {
        ...raisedFloor,
        plenumHeight: roundTo(
          raisedFloor.enabled
            ? pFloorY
            : clamp(raisedFloor.plenumHeight, 0.05, Math.max(0.05, pH - 0.5)),
          2
        ),
      },
      windows: windows.map((w) => ({
        ...w,
        label: w.label.trim().slice(0, 32) || 'Ventana',
      })),
      leaks: leaks.map((l) => ({
        ...l,
        label: l.label.trim().slice(0, 32) || 'Fuga',
        notes: l.notes.trim().slice(0, 160),
      })),
      hvacUnits: hvacUnits.map((u) => ({
        ...u,
        label: u.label.trim().slice(0, 32) || 'Clima',
      })),
      prvs: prvs.map((p) => ({
        ...p,
        label: p.label.trim().slice(0, 32) || 'PRV',
      })),
    };
    onSave(nextRoom, nextEnv, agent, nextFeatures);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Recinto (Terrario) y Ambiente"
      subtitle="Dimensiones de la sala, altura protegida y parámetros persistentes en IndexedDB"
      icon={<Box className="w-4.5 h-4.5 text-indigo-600" />}
      accentClass="bg-gradient-to-r from-indigo-600 via-emerald-500 to-violet-600"
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <div className="flex items-center gap-2">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restablecer ejemplo</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onResetDefault();
                    onClose();
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
                >
                  Confirmar reinicio
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-200/70"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="rv-room-form"
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs transition-colors"
            >
              Guardar cambios
            </button>
          </div>
        </>
      }
    >
      <form id="rv-room-form" onSubmit={handleSubmit} className="space-y-2.5">
        {/* Selector de pestaña solo en móvil para navegación rápida */}
        <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 md:hidden">
          <button
            type="button"
            onClick={() => setMobileTab('room')}
            className={cn(
              'py-1.5 rounded-lg text-[10.5px] font-semibold transition-colors',
              mobileTab === 'room' ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs' : 'text-slate-600 dark:text-slate-400'
            )}
          >
            Dimensiones
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('structure')}
            className={cn(
              'py-1.5 rounded-lg text-[10.5px] font-semibold transition-colors',
              mobileTab === 'structure' ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 shadow-xs' : 'text-slate-600 dark:text-slate-400'
            )}
          >
            Estructura
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('features')}
            className={cn(
              'py-1.5 rounded-lg text-[10.5px] font-semibold transition-colors',
              mobileTab === 'features' ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-xs' : 'text-slate-600 dark:text-slate-400'
            )}
          >
            Ventanas y fugas
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('climate')}
            className={cn(
              'py-1.5 rounded-lg text-[10px] font-semibold transition-colors',
              mobileTab === 'climate' ? 'bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 shadow-xs' : 'text-slate-600 dark:text-slate-400'
            )}
          >
            Clima y PRV
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('env')}
            className={cn(
              'py-1.5 rounded-lg text-[10px] font-semibold transition-colors',
              mobileTab === 'env' ? 'bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-xs' : 'text-slate-600 dark:text-slate-400'
            )}
          >
            Ambiente
          </button>
        </div>

        {/* Nombre del recinto */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1" htmlFor="rv-room-name">
            Nombre del recinto / proyecto
          </label>
          <input
            id="rv-room-name"
            type="text"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Sala CPD-01"
            className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Columna izquierda: Medidas del Terrario */}
          <div className={cn('space-y-2', mobileTab !== 'room' && 'hidden md:block')}>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                <Box className="w-3.5 h-3.5" />
                Medidas del Terrario
              </h3>
              <span className="text-[10.5px] text-slate-400">Metros (m)</span>
            </div>

            {[
              {
                id: 'rv-w',
                label: 'Ancho (Eje X)',
                badge: 'X',
                badgeCls: 'bg-red-600',
                val: width,
                set: setWidth,
                num: pW,
                min: ROOM_LIMITS.minWidth,
                max: ROOM_LIMITS.maxWidth,
              },
              {
                id: 'rv-l',
                label: 'Largo (Eje Z)',
                badge: 'Z',
                badgeCls: 'bg-blue-600',
                val: length,
                set: setLength,
                num: pL,
                min: ROOM_LIMITS.minLength,
                max: ROOM_LIMITS.maxLength,
              },
              {
                id: 'rv-h',
                label: 'Alto (Eje Y)',
                badge: 'Y',
                badgeCls: 'bg-green-600',
                val: height,
                set: setHeight,
                num: pH,
                min: ROOM_LIMITS.minHeight,
                max: ROOM_LIMITS.maxHeight,
              },
            ].map((f) => (
              <div key={f.id} className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor={f.id} className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <span
                      className={cn(
                        'inline-flex items-center justify-center w-4 h-4 rounded-full text-[9.5px] font-mono font-bold text-white',
                        f.badgeCls
                      )}
                    >
                      {f.badge}
                    </span>
                    {f.label}
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id={f.id}
                      type="number"
                      step="0.05"
                      min={f.min}
                      max={f.max}
                      value={f.val}
                      onChange={(e) => f.set(e.target.value)}
                      className="w-20 h-7 px-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                    />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 w-3">m</span>
                    <CopyButton value={fmtNum(f.num)} label={f.label} onCopied={onCopied} className="w-6 h-6" />
                  </div>
                </div>
                <input
                  type="range"
                  className="rv-range"
                  min={f.min}
                  max={Math.min(f.max, f.id === 'rv-h' ? 8 : 20)}
                  step="0.05"
                  value={Math.min(f.num, f.id === 'rv-h' ? 8 : 20)}
                  onChange={(e) => f.set(e.target.value)}
                  aria-label={`Deslizador ${f.label}`}
                />
              </div>
            ))}

            {/* Altura protegida */}
            <div className="px-2.5 py-2 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="rv-hp"
                  className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Altura protegida
                </label>
                <div className="flex items-center gap-1">
                  <input
                    id="rv-hp"
                    type="number"
                    step="0.05"
                    min={ROOM_LIMITS.minProtected}
                    max={pH}
                    value={protectedHeight}
                    onChange={(e) => setProtectedHeight(e.target.value)}
                    className="w-20 h-7 px-2 rounded-md border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 font-mono text-xs font-semibold text-right tabular-nums text-emerald-950 dark:text-emerald-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-400 w-3">m</span>
                  <CopyButton
                    value={fmtNum(pHp)}
                    label="Altura protegida (m)"
                    onCopied={onCopied}
                    className="w-6 h-6"
                  />
                </div>
              </div>
              <input
                type="range"
                className="rv-range"
                min={ROOM_LIMITS.minProtected}
                max={pH}
                step="0.05"
                value={pHp}
                onChange={(e) => setProtectedHeight(e.target.value)}
                aria-label="Deslizador altura protegida"
              />
              {tallestHeight > pHp + 1e-4 ? (
                <p className="text-[11px] font-medium text-red-700">
                  Atención: el rack más alto ({fmtNum(tallestHeight)} m) supera la altura protegida.
                </p>
              ) : (
                <p className="text-[10.5px] text-emerald-800/80">
                  Cota objetivo de retención de gas inerte (máx. {fmtNum(pH)} m).
                </p>
              )}
            </div>
          </div>

          {/* Columna derecha: Parámetros ambientales + Agente */}
          <div className={cn('space-y-2', mobileTab !== 'env' && 'hidden md:block')}>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-violet-700 flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5" />
                Parámetros Fan Test (IndexedDB)
              </h3>
            </div>

            {/* Altura geológica */}
            <div className="p-2.5 rounded-xl bg-violet-50/65 dark:bg-violet-950/40 border border-violet-200/90 dark:border-violet-800/80">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="rv-elev" className="flex items-center gap-1.5 text-xs font-semibold text-violet-950 dark:text-violet-200">
                  <Mountain className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  Altura geológica (elevación)
                </label>
                <CopyButton
                  value={String(Math.round(parse(elevation, 0)))}
                  label="Altura geológica (msnm)"
                  onCopied={onCopied}
                  className="w-6 h-6"
                />
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  id="rv-elev"
                  type="number"
                  step="1"
                  min={-500}
                  max={9000}
                  value={elevation}
                  onChange={(e) => setElevation(e.target.value)}
                  className="flex-1 h-8 px-2.5 rounded-lg border border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-violet-500/40"
                />
                <span className="text-xs font-medium text-violet-800 dark:text-violet-300">msnm</span>
              </div>
            </div>

            {/* Temperaturas */}
            <div className="p-2.5 rounded-xl bg-orange-50/60 dark:bg-orange-950/35 border border-orange-200/85 dark:border-orange-800/75 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-orange-900 dark:text-orange-200">
                <Thermometer className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                Temperatura ambiental (°C)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="rv-tcur" className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Actual
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id="rv-tcur"
                      type="number"
                      step="0.1"
                      min={-50}
                      max={70}
                      value={tempCurrent}
                      onChange={(e) => setTempCurrent(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-orange-200 dark:border-orange-800 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-500/35"
                    />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">°C</span>
                  </div>
                </div>
                <div>
                  <label htmlFor="rv-tmed" className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Mediana anual
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id="rv-tmed"
                      type="number"
                      step="0.1"
                      min={-50}
                      max={70}
                      value={tempMedian}
                      onChange={(e) => setTempMedian(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-orange-200 dark:border-orange-800 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-500/35"
                    />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">°C</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Humedades */}
            <div className="p-2.5 rounded-xl bg-sky-50/65 dark:bg-sky-950/35 border border-sky-200/85 dark:border-sky-800/75 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-900 dark:text-sky-200">
                <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Humedad ambiental relativa (%)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="rv-hcur" className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Actual
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id="rv-hcur"
                      type="number"
                      step="0.5"
                      min={0}
                      max={100}
                      value={humCurrent}
                      onChange={(e) => setHumCurrent(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                    />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">%</span>
                  </div>
                </div>
                <div>
                  <label htmlFor="rv-hmed" className="block text-[10.5px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Mediana anual
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id="rv-hmed"
                      type="number"
                      step="0.5"
                      min={0}
                      max={100}
                      value={humMedian}
                      onChange={(e) => setHumMedian(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 dark:text-white font-mono text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                    />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">%</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Agentes limpios: inertes y halocarbonos */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Wind className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                Agente limpio (inertes y halocarbonos)
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto rv-scroll pr-0.5">
                {(['inert', 'halocarbon'] as const).map((cat) => (
                  <div key={cat} className="space-y-1">
                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {AGENT_CATEGORY_META[cat].label}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {GAS_AGENTS.filter((g) => g.category === cat).map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setAgent(g.id)}
                          className={cn(
                            'flex flex-col items-start px-2 py-1.5 rounded-lg border text-left transition-colors',
                            agent === g.id
                              ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-500 ring-1 ring-sky-500/30 text-sky-950 dark:text-sky-100'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                          )}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold truncate">
                              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: g.accentColor }} />
                              {g.id}
                            </span>
                            <span className="text-[9.5px] text-slate-500 dark:text-slate-400 shrink-0">{g.note}</span>
                          </div>
                          <span className="text-[9px] text-slate-500 dark:text-slate-400 leading-tight truncate w-full">
                            {fmtNum(g.typicalConcPct, 1)}% · ρ {fmtNum(g.relativeDensity, 2)}×
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Columna: Estructura (Cielo falso / Piso falso) */}
        <div className={cn('space-y-2', mobileTab !== 'structure' && 'hidden md:block')}>
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-700 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" />
              Estructura del Recinto
            </h3>
            <span className="text-[10.5px] text-slate-400">Capas internas</span>
          </div>

          {/* Cielo Falso / Falso Techo */}
          <div className="px-2.5 py-2.5 rounded-xl bg-amber-50/75 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={falseCeiling.enabled}
                  onChange={(e) => setFalseCeiling({ ...falseCeiling, enabled: e.target.checked })}
                  className="w-4 h-4 accent-amber-600 rounded"
                />
                <Building2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                Cielo falso / Falso techo
              </label>
            </div>
            {falseCeiling.enabled && (
              <div className="space-y-2 pl-6 border-l-2 border-amber-200 dark:border-amber-800">
                <div>
                  <label htmlFor="rv-fc-height" className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Altura cara inferior (desde piso terminado)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="rv-fc-height"
                      type="number"
                      step="0.05"
                      min={pFcMin}
                      max={pMaxCeiling}
                      value={fmtNum(pFcHeight)}
                      onChange={(e) => setFalseCeiling({ ...falseCeiling, height: Math.max(pFcMin, Math.min(pMaxCeiling, parseFloat(e.target.value) || 0)) })}
                      className="w-24 h-7 px-2 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 font-mono text-xs font-semibold text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                    />
                    <span className="text-[11px] text-amber-700 dark:text-amber-400">m</span>
                    <CopyButton value={fmtNum(pFcHeight)} label="Altura cielo falso" onCopied={onCopied} className="w-6 h-6" />
                  </div>
                  <input
                    type="range"
                    className="rv-range"
                    min={pFcMin}
                    max={pMaxCeiling}
                    step="0.05"
                    value={pFcHeight}
                    onChange={(e) => setFalseCeiling({ ...falseCeiling, height: parseFloat(e.target.value) })}
                    aria-label="Altura cielo falso"
                  />
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={falseCeiling.includePlenumVolume}
                    onChange={(e) => setFalseCeiling({ ...falseCeiling, includePlenumVolume: e.target.checked })}
                    className="w-4 h-4 accent-amber-600 rounded"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-200">
                    Incluir plenum superior en volumen protegido
                  </span>
                </label>
                <p className="text-[10.5px] text-amber-800/80 dark:text-amber-300/80">
                  Volumen del plenum: ~{fmtNum(previewCeilingPlenumVol)} m³ · Cara inferior a Y = {fmtNum(pCeilingBottomY)} m
                </p>
              </div>
            )}
          </div>

          {/* Piso Falso / Piso Flotante / Piso Técnico */}
          <div className="px-2.5 py-2.5 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={raisedFloor.enabled}
                  onChange={(e) => setRaisedFloor({ ...raisedFloor, enabled: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600 rounded"
                />
                <Building2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Piso falso / Piso técnico elevado
              </label>
            </div>
            {raisedFloor.enabled && (
              <div className="space-y-2 pl-6 border-l-2 border-emerald-200 dark:border-emerald-800">
                <div>
                  <label htmlFor="rv-rf-plenum" className="block text-xs font-medium text-slate-700 dark:text-slate-200 mb-1">
                    Altura del plenum (bajo piso terminado)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="rv-rf-plenum"
                      type="number"
                      step="0.05"
                      min={0.05}
                      max={Math.max(0.05, pH - 0.5)}
                      value={fmtNum(pFloorY)}
                      onChange={(e) => setRaisedFloor({ ...raisedFloor, plenumHeight: Math.max(0.05, Math.min(pH - 0.5, parseFloat(e.target.value) || 0)) })}
                      className="w-24 h-7 px-2 rounded-md border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 font-mono text-xs font-semibold text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                    />
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400">m</span>
                    <CopyButton value={fmtNum(raisedFloor.plenumHeight)} label="Altura plenum piso falso" onCopied={onCopied} className="w-6 h-6" />
                  </div>
                  <input
                    type="range"
                    className="rv-range"
                    min={0.05}
                    max={Math.max(0.05, pH - 0.5)}
                    step="0.05"
                    value={pFloorY}
                    onChange={(e) => setRaisedFloor({ ...raisedFloor, plenumHeight: parseFloat(e.target.value) })}
                    aria-label="Altura plenum piso falso"
                  />
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={raisedFloor.includePlenumVolume}
                    onChange={(e) => setRaisedFloor({ ...raisedFloor, includePlenumVolume: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-200">
                    Incluir plenum inferior en volumen protegido
                  </span>
                </label>
                <p className="text-[10.5px] text-emerald-800/80 dark:text-emerald-300/80">
                  Volumen del plenum: ~{fmtNum(previewRaisedPlenumVol)} m³ · Piso terminado a Y = {fmtNum(pFloorY)} m
                </p>
              </div>
            )}
          </div>

          {/* Resumen de alturas efectivas */}
          {(falseCeiling.enabled || raisedFloor.enabled) && (
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">Resumen de cotas</div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Piso estructural (Y=0)</span>
                  <span className="font-mono font-semibold">0.00 m</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Piso terminado (Y)</span>
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                    +{fmtNum(pFloorY)} m
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Altura protegida efectiva</span>
                  <span className="font-mono font-semibold">{fmtNum(pEffHp)} m</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Cara inf. cielo falso (Y)</span>
                  <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                    +{fmtNum(pCeilingBottomY)} m
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Techo estructural (Y)</span>
                  <span className="font-mono font-semibold">{fmtNum(pH)} m</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Altura útil (sala)</span>
                  <span className="font-mono font-semibold text-sky-700 dark:text-sky-300">
                    {fmtNum(pUsableHeight)} m
                  </span>
                </div>
              </div>
              {pHp > pUsableHeight + 1e-4 && (
                <p className="mt-2 text-[11px] font-medium text-red-700 dark:text-red-300">
                  ⚠ La altura protegida ({fmtNum(pHp)} m) supera la altura útil ({fmtNum(pUsableHeight)} m); se limitará a {fmtNum(pUsableHeight)} m al guardar.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Columna: Ventanas y fugas del recinto */}
        <div className={cn('space-y-2', mobileTab !== 'features' && 'hidden md:block')}>
          <RoomOpeningsPanel
            room={{ ...room, width: pW, length: pL, height: pH }}
            door={
              fitDoorToRoom(
                door,
                { ...room, width: pW, length: pL, height: pH },
                { ...features, raisedFloor, falseCeiling }
              ).door
            }
            windows={windows}
            leaks={leaks}
            onChangeWindows={setWindows}
            onChangeLeaks={setLeaks}
            lowerLeakageFraction={lowerLeakageFraction}
            elaCm2={elaCm2}
            onApplyLowerFraction={onApplyLowerLeakageFraction}
          />
        </div>

        {/* Columna: Climatización y PRV */}
        <div className={cn('space-y-2', mobileTab !== 'climate' && 'hidden md:block')}>
          <RoomClimatePanel
            room={{ ...room, width: pW, length: pL, height: pH }}
            hvacUnits={hvacUnits}
            prvs={prvs}
            onChangeHvac={setHvacUnits}
            onChangePrvs={setPrvs}
            eqLa125Cm2={eqLa125Cm2}
            requiredVentArea125Cm2={requiredVentArea125Cm2}
            additionalPrvCm2={additionalPrvCm2}
            enclosureLimitPa={enclosureLimitPa}
          />
        </div>

        {/* Vista previa de cálculos en vivo */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-xl bg-slate-900 text-white">
          <div>
            <div className="text-[10px] text-slate-400 font-medium">Área</div>
            <div className="font-mono text-sm font-bold tabular-nums text-cyan-300">
              {fmtNum(previewArea)} <span className="text-[10px] font-sans text-slate-400">m²</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400 font-medium">Volumen útil</div>
            <div className="font-mono text-sm font-bold tabular-nums text-sky-300">
              {fmtNum(previewArea * pUsableHeight)} <span className="text-[10px] font-sans text-slate-400">m³</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400 font-medium">Volumen bruto</div>
            <div className="font-mono text-sm font-bold tabular-nums text-slate-100">
              {fmtNum(previewGross)} <span className="text-[10px] font-sans text-slate-400">m³</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400 font-medium">Volumen neto</div>
            <div className="font-mono text-sm font-bold tabular-nums text-emerald-300">
              {fmtNum(previewNet)} <span className="text-[10px] font-sans text-slate-400">m³</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10.5px] text-slate-500 dark:text-slate-400">
          <span>
            Plenum piso: <strong className="font-mono text-emerald-700 dark:text-emerald-300">{fmtNum(previewRaisedPlenumVol)} m³</strong> · Plenum cielo:{' '}
            <strong className="font-mono text-amber-700 dark:text-amber-300">{fmtNum(previewCeilingPlenumVol)} m³</strong> · Incluidos en bruto/neto:{' '}
            <strong className="font-mono">{fmtNum(previewIncludedPlenum)} m³</strong>
          </span>
          <span>
            Vol. protegido neto: <strong className="font-mono text-slate-700 dark:text-slate-200">{fmtNum(previewProtectedNet)} m³</strong>
          </span>
        </div>
      </form>
    </Modal>
  );
};
