import React from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Gauge,
  Info,
  ShieldAlert,
  Square,
  Wind,
} from 'lucide-react';
import {
  AirflowMode,
  FanTestConfig,
  GasAgent,
  getGasAgentSpec,
  HoldModel,
  LEAK_PROFILES,
  LeakProfile,
  RoomMetrics,
  EnvironmentConfig,
} from '../../types/rackvol';
import { fmtNum } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import { AirProperties, FanTestResults, getEffectiveElaCm2 } from '../../utils/physics';
import { getGasColumn } from '../../utils/holdTimeModel';
import {
  buildHoldDecaySeries,
  compareHoldModels,
  computeNeutralPlane,
  computeVentingEstimate,
} from '../../utils/ventingModel';
import { CopyButton } from '../CopyButton';
import { HoldTimeComparisonChart, RoomProfileDiagram } from './Charts';

const LEAK_KEYS: Array<Exclude<LeakProfile, 'custom'>> = ['hermetic', 'good', 'moderate', 'leaky'];
const LIMIT_PRESETS = [250, 500, 1000];

interface FlowAndHoldTabProps {
  environment: EnvironmentConfig;
  metrics: RoomMetrics;
  gasAgent: GasAgent;
  fanTest: FanTestConfig;
  airflowMode: AirflowMode;
  air: AirProperties;
  ftRes: FanTestResults;
  onChangeFanTest: (next: FanTestConfig) => void;
  onSetAirflowMode: (mode: AirflowMode) => void;
  onStartGas: () => void;
  onClose: () => void;
  onCopied: (label: string, value: string) => void;
}

export const FlowAndHoldTab: React.FC<FlowAndHoldTabProps> = ({
  environment,
  metrics,
  gasAgent,
  fanTest,
  airflowMode,
  air,
  ftRes,
  onChangeFanTest,
  onSetAirflowMode,
  onStartGas,
  onClose,
  onCopied,
}) => {
  const activeSpec = getGasAgentSpec(gasAgent);
  const elaVal = getEffectiveElaCm2(fanTest);

  const comparison = compareHoldModels(
    metrics,
    environment,
    fanTest,
    gasAgent,
    ftRes.flowCoefficientM3hPerPaN,
    ftRes.leakExponent,
    ftRes.dataSource
  );
  const gasColumn = getGasColumn(metrics);
  const decaySeries = buildHoldDecaySeries(comparison, metrics, fanTest);
  const neutralPlane = computeNeutralPlane(
    metrics,
    environment,
    fanTest,
    gasAgent,
    ftRes.leakExponent
  );
  const venting = computeVentingEstimate(
    metrics,
    environment,
    fanTest,
    gasAgent,
    ftRes.flowCoefficientM3hPerPaN,
    ftRes.leakExponent
  );

  const holdTimeText =
    ftRes.estimatedHoldTimeMin === null ? '—' : fmtNum(ftRes.estimatedHoldTimeMin, 1);

  const installedPrvCm2 = metrics.prvInstalledAreaCm2 ?? 0;
  const prvDeficitCm2 = Math.max(0, venting.requiredVentArea125Cm2 - installedPrvCm2);
  const prvSurplusCm2 = Math.max(0, installedPrvCm2 - venting.requiredVentArea125Cm2);

  return (
    <div className="space-y-3">
      {/* Controles rápidos de simulación 3D */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => onSetAirflowMode(airflowMode === 'pressurize' ? 'idle' : 'pressurize')}
          className={cn(
            'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold border transition-all',
            airflowMode === 'pressurize'
              ? 'bg-cyan-600 text-white border-cyan-500 shadow-sm ring-2 ring-cyan-400/50'
              : 'bg-cyan-50/80 dark:bg-cyan-950/45 text-cyan-900 dark:text-cyan-200 border-cyan-200 dark:border-cyan-800 hover:bg-cyan-100 dark:hover:bg-cyan-900/50'
          )}
        >
          {airflowMode === 'pressurize' ? (
            <Square className="w-3.5 h-3.5 fill-current" />
          ) : (
            <ArrowDownToLine className="w-4 h-4" />
          )}
          <span>Presurizar (+{Math.round(fanTest.targetPressurePa)} Pa)</span>
        </button>

        <button
          type="button"
          onClick={() => onSetAirflowMode(airflowMode === 'depressurize' ? 'idle' : 'depressurize')}
          className={cn(
            'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold border transition-all',
            airflowMode === 'depressurize'
              ? 'bg-purple-600 text-white border-purple-500 shadow-sm ring-2 ring-purple-400/50'
              : 'bg-purple-50/80 dark:bg-purple-950/45 text-purple-900 dark:text-purple-200 border-purple-200 dark:border-purple-800 hover:bg-purple-100 dark:hover:bg-purple-900/50'
          )}
        >
          {airflowMode === 'depressurize' ? (
            <Square className="w-3.5 h-3.5 fill-current" />
          ) : (
            <ArrowUpFromLine className="w-4 h-4" />
          )}
          <span>Despresurizar (-{Math.round(fanTest.targetPressurePa)} Pa)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onStartGas();
            onClose();
          }}
          className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold border bg-sky-50/80 dark:bg-sky-950/45 text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/50 transition-all"
        >
          <Wind className="w-4 h-4" />
          <span>Ver descarga ({gasAgent})</span>
        </button>
      </div>

      {/* Nivel de hermeticidad (ELA) */}
      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
            Hermeticidad de la envolvente (EqLA₁₀)
          </span>
          <span className="inline-flex items-center gap-1.5">
            {ftRes.dataSource !== 'assumed-leak-profile' && (
              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300">
                Curva activa
              </span>
            )}
            <span className="font-mono text-xs font-bold text-teal-700 dark:text-teal-300">
              {fmtNum(ftRes.elaCm2, 0)} cm²
            </span>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {LEAK_KEYS.map((key) => {
            const p = LEAK_PROFILES[key];
            const active =
              ftRes.dataSource === 'assumed-leak-profile' && fanTest.leakProfile === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() =>
                  onChangeFanTest({
                    ...fanTest,
                    leakProfile: key,
                    customElaCm2: p.elaCm2,
                  })
                }
                className={cn(
                  'p-2 rounded-lg border text-left transition-all',
                  active
                    ? 'bg-white dark:bg-slate-900 border-teal-500 ring-1 ring-teal-500/40 shadow-xs'
                    : 'bg-white/60 dark:bg-slate-900/40 border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {p.label}
                  </span>
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                </div>
                <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                  ~{p.elaCm2} cm²
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-0.5">
          <div>
            <div className="flex justify-between text-[10.5px] mb-1 text-slate-600 dark:text-slate-300">
              <span>ELA supuesto (cm²)</span>
              <span className="font-mono font-semibold">{fmtNum(elaVal, 0)} cm²</span>
            </div>
            <input
              type="range"
              className="rv-range"
              min={40}
              max={1200}
              step={10}
              value={Math.min(1200, elaVal)}
              onChange={(e) =>
                onChangeFanTest({
                  ...fanTest,
                  leakProfile: 'custom',
                  customElaCm2: Number(e.target.value),
                })
              }
            />
          </div>
          <div>
            <div className="flex justify-between text-[10.5px] mb-1 text-slate-600 dark:text-slate-300">
              <span>Presión de prueba (ΔP)</span>
              <span className="font-mono font-bold text-cyan-700 dark:text-cyan-300">
                {Math.round(fanTest.targetPressurePa)} Pa
              </span>
            </div>
            <input
              type="range"
              className="rv-range"
              min={15}
              max={75}
              step={1}
              value={fanTest.targetPressurePa}
              onChange={(e) =>
                onChangeFanTest({ ...fanTest, targetPressurePa: Number(e.target.value) })
              }
            />
          </div>
          <div>
            <div className="flex justify-between text-[10.5px] mb-1 text-slate-600 dark:text-slate-300">
              <span>Exponente de flujo (n)</span>
              <span className="font-mono font-bold text-violet-700 dark:text-violet-300">
                {fmtNum(fanTest.leakExponent, 2)}
              </span>
            </div>
            <input
              type="range"
              className="rv-range"
              min={0.5}
              max={0.85}
              step={0.01}
              value={Math.min(0.85, Math.max(0.5, fanTest.leakExponent))}
              onChange={(e) =>
                onChangeFanTest({ ...fanTest, leakExponent: Number(e.target.value) })
              }
            />
          </div>
        </div>
      </div>

      {/* Comparativa simultánea de los 3 modelos de Hold Time + EqLA₁₀ máx. admisible */}
      <div className="p-2.5 rounded-xl bg-indigo-50/55 dark:bg-indigo-950/25 border border-indigo-200/80 dark:border-indigo-800/70 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-indigo-950 dark:text-indigo-200">
              Comparativa de modelos de Hold Time y fuga máxima admisible
            </div>
            <p className="text-[10px] text-indigo-900/75 dark:text-indigo-300/80">
              Haz clic en un modelo para activarlo en el visor 3D y en el HUD principal.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100 bg-white/85 dark:bg-slate-900/80 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800">
            HT~: {holdTimeText} min
          </span>
        </div>

        <div className="grid grid-cols-1 min-[520px]:grid-cols-3 gap-1.5">
          {comparison.map((c) => {
            const active = fanTest.holdModel === c.model;
            return (
              <button
                key={c.model}
                type="button"
                onClick={() => onChangeFanTest({ ...fanTest, holdModel: c.model as HoldModel })}
                className={cn(
                  'p-2 rounded-lg border text-left transition-all',
                  active
                    ? 'bg-white dark:bg-slate-900 border-indigo-500 ring-1 ring-indigo-500/40 shadow-xs'
                    : 'bg-white/60 dark:bg-slate-900/40 border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-900 dark:text-white truncate">
                    <i className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                    {c.label}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-1">
                  <span
                    className={cn(
                      'font-mono text-base font-bold tabular-nums',
                      c.minutes === null
                        ? 'text-slate-500'
                        : c.meetsTarget
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-amber-700 dark:text-amber-300'
                    )}
                  >
                    {c.minutes === null ? '—' : `${fmtNum(c.minutes, 1)} min`}
                  </span>
                  <span className="text-[9.5px] font-mono text-slate-500 dark:text-slate-400">
                    Máx {c.maxAllowableEla10Cm2 === null ? '—' : `${c.maxAllowableEla10Cm2} cm²`}
                  </span>
                </div>
                <p className="mt-0.5 text-[9px] text-slate-500 dark:text-slate-400 leading-tight">
                  {c.note}
                </p>
              </button>
            );
          })}
        </div>

        {/* Parámetros explícitos de retención */}
        <div className="grid grid-cols-2 min-[520px]:grid-cols-3 min-[820px]:grid-cols-6 gap-1.5">
          {[
            { key: 'initialConcPct' as const, label: 'Inicial %', min: 1, max: 80, step: 0.1 },
            { key: 'minimumHoldConcPct' as const, label: 'Mín. hold %', min: 0.5, max: 80, step: 0.1 },
            { key: 'lowerLeakageFraction' as const, label: 'Fuga baja F', min: 0.15, max: 0.5, step: 0.01 },
            { key: 'holdBiasPressurePa' as const, label: 'Bias hold Pa', min: -100, max: 100, step: 0.5 },
            { key: 'requiredHoldTimeMin' as const, label: 'Meta min', min: 1, max: 240, step: 1 },
            { key: 'dischargeTimeSec' as const, label: 'Descarga s', min: 1, max: 600, step: 1 },
          ].map((field) => (
            <label
              key={field.key}
              className="block text-[9.5px] font-semibold text-slate-600 dark:text-slate-300"
            >
              <span className="block truncate">{field.label}</span>
              <input
                type="number"
                min={field.min}
                max={field.max}
                step={field.step}
                value={fanTest[field.key]}
                onChange={(e) =>
                  onChangeFanTest({ ...fanTest, [field.key]: Number(e.target.value) })
                }
                className="mt-1 w-full h-7 px-1.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-[10px]"
              />
            </label>
          ))}
        </div>

        {/* Gráficos SVG: Curva de decaimiento + Corte vertical y Plano Neutro */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2">
          <div className="lg:col-span-7">
            <HoldTimeComparisonChart
              series={decaySeries}
              comparison={comparison}
              column={gasColumn}
              requiredHoldTimeMin={fanTest.requiredHoldTimeMin}
              selectedModel={fanTest.holdModel}
            />
          </div>
          <div className="lg:col-span-5">
            <RoomProfileDiagram
              column={gasColumn}
              tallestHeight={metrics.tallestRack?.height ?? 0}
              lowerLeakageFraction={fanTest.lowerLeakageFraction}
              neutralPlane={neutralPlane}
            />
          </div>
        </div>
      </div>

      {/* Análisis de sobrepresión pico y dimensionamiento preliminar de PRV */}
      <div
        className={cn(
          'p-3 rounded-xl border space-y-2',
          venting.passesWithoutPrv
            ? 'bg-emerald-50/60 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/70'
            : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/80'
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            {venting.passesWithoutPrv ? (
              <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-4.5 h-4.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 opacity-70" />
                <span>Sobrepresión pico y alivio (PRV) · screening</span>
              </div>
              <p className="text-[10px] text-slate-600 dark:text-slate-300 mt-0.5">
                {venting.passesWithoutPrv
                  ? 'La fuga actual del recinto mantendría el pico estimado bajo el límite estructural.'
                  : 'Sala demasiado hermética: la descarga superaría el límite estructural. Evalúa instalar PRV.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {LIMIT_PRESETS.map((lim) => (
              <button
                key={lim}
                type="button"
                onClick={() => onChangeFanTest({ ...fanTest, enclosurePressureLimitPa: lim })}
                className={cn(
                  'px-1.5 py-0.5 rounded-md font-mono text-[10px] font-semibold border transition-colors',
                  Math.round(fanTest.enclosurePressureLimitPa) === lim
                    ? 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 border-slate-900 dark:border-sky-400'
                    : 'bg-white/80 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                )}
              >
                {lim} Pa
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {[
            { label: 'Pico est. (+)', val: fmtNum(venting.peakPressurePa, 0), unit: 'Pa' },
            { label: 'EqLA₁₂₅ recinto', val: fmtNum(venting.eqLa125Cm2, 0), unit: 'cm²' },
            { label: 'Área mín. req.', val: fmtNum(venting.requiredVentArea125Cm2, 0), unit: 'cm²' },
            { label: 'PRV adicional', val: fmtNum(venting.additionalPrvCm2, 0), unit: 'cm²' },
          ].map((card) => (
            <div
              key={card.label}
              className="flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg bg-white/85 dark:bg-slate-900/65 border border-slate-200/80 dark:border-slate-700/70"
            >
              <div className="min-w-0">
                <div className="text-[9.5px] text-slate-500 dark:text-slate-400 truncate">
                  {card.label}
                </div>
                <div className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                  {card.val}{' '}
                  <span className="text-[9.5px] font-sans font-normal text-slate-500">
                    {card.unit}
                  </span>
                </div>
              </div>
              <CopyButton
                value={card.val}
                label={`${card.label} (${card.unit})`}
                onCopied={onCopied}
                className="w-5.5 h-5.5"
                iconClassName="w-2.5 h-2.5"
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-2.5 py-1.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/70 text-[10.5px]">
          <span className="text-slate-600 dark:text-slate-300">
            PRV instaladas en el recinto:{' '}
            <strong className="font-mono text-slate-900 dark:text-white">
              {fmtNum(installedPrvCm2, 0)} cm²
            </strong>{' '}
            vs. área mín. requerida{' '}
            <strong className="font-mono text-slate-900 dark:text-white">
              {fmtNum(venting.requiredVentArea125Cm2, 0)} cm²
            </strong>
          </span>
          {installedPrvCm2 <= 0 ? (
            <span className="text-slate-500 dark:text-slate-400">
              Sin PRV configuradas (Ver Recinto → Clima y PRV).
            </span>
          ) : prvDeficitCm2 > 0 ? (
            <span className="font-semibold text-amber-700 dark:text-amber-300">
              Déficit de referencia: {fmtNum(prvDeficitCm2, 0)} cm²
            </span>
          ) : (
            <span className="font-semibold text-emerald-700 dark:text-emerald-300">
              Superávit de referencia: {fmtNum(prvSurplusCm2, 0)} cm²
            </span>
          )}
        </div>

        {venting.negativePeakWarning && (
          <div className="flex items-start gap-1.5 text-[10px] text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>{activeSpec.id} (halocarbono):</strong> descarga rápida (≤ {activeSpec.defaultDischargeSec} s) puede producir un{' '}
              <strong>pico negativo inicial</strong> por enfriamiento seguido de pico positivo. Considere PRV bidireccional en diseño FSSA/FIA.
            </span>
          </div>
        )}
      </div>

      {/* Tarjetas de métricas físicas calculadas */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {[
          {
            label: `Caudal @ ${Math.round(fanTest.targetPressurePa)} Pa`,
            val: fmtNum(ftRes.airflowM3h, 0),
            unit: 'm³/h',
          },
          { label: 'Renovaciones ACH₅₀', val: fmtNum(ftRes.ach50, 2), unit: '1/h' },
          {
            label: 'Fuga específica',
            val: fmtNum(ftRes.specificLeakageM3hM2, 2),
            unit: 'm³/h·m²',
          },
          { label: 'Presión barométrica', val: fmtNum(air.barometricKpa, 2), unit: 'kPa' },
          { label: 'Densidad del aire', val: fmtNum(air.airDensityKgM3, 3), unit: 'kg/m³' },
          { label: 'Factor altitud (ACF)', val: fmtNum(air.altitudeFactor, 3), unit: 'adim.' },
        ].map((item) => (
          <div
            key={item.label}
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
          >
            <div className="min-w-0">
              <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {item.label}
              </div>
              <div className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                {item.val}{' '}
                <span className="text-[10px] font-sans font-normal text-slate-500">
                  {item.unit}
                </span>
              </div>
            </div>
            <CopyButton
              value={item.val}
              label={`${item.label} (${item.unit})`}
              onCopied={onCopied}
              className="w-6.5 h-6.5"
            />
          </div>
        ))}
      </div>

      <p className="flex items-start gap-1.5 text-[9.5px] leading-snug text-slate-500 dark:text-slate-400">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.2" />
        <span>
          Los cálculos de Hold Time, plano neutro, sobrepresión pico y PRV son estimaciones educativas de screening (ley de orificio de dos zonas). Para certificación y obra, utilice FanTestic Integrity y calculadores FSSA/FIA/fabricante.
        </span>
      </p>
    </div>
  );
};
