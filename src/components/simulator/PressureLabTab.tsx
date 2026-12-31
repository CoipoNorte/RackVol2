import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Box,
  Check,
  Lightbulb,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  DoorConfig,
  EnvironmentConfig,
  FanTestConfig,
  GasAgent,
  RoomConfig,
  RoomFeaturesConfig,
  RoomMetrics,
} from '../../types/rackvol';
import { fmtNum } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import { FanTestResults } from '../../utils/physics';
import {
  buildLabExperiments,
  computeLabFlow,
  computeLabHoldMinutes,
  computePressureFeel,
  computePressureLab,
  explainPressureLab,
  LAB_MAX_PRESSURE_PA,
  LabDirection,
  LabExperiment,
  PressureLabResult,
  PressureLabState,
} from '../../utils/pressureLab';
import { computeRoomFeatureSummary, getLeakAnchor } from '../../utils/roomFeatures';

interface PressureLabTabProps {
  room: RoomConfig;
  door: DoorConfig;
  environment: EnvironmentConfig;
  metrics: RoomMetrics;
  features: RoomFeaturesConfig;
  gasAgent: GasAgent;
  fanTest: FanTestConfig;
  ftRes: FanTestResults;
  lab: PressureLabState;
  onChangeLab: (patch: Partial<PressureLabState>) => void;
  onShow3D: (direction: LabDirection) => void;
}

const COLORS: Record<LabDirection, string> = { pressurize: '#0284c7', depressurize: '#9333ea' };

/** Planta de la sala con una flecha por fuga: grosor según caudal, sentido según presión. */
const FlowPlan: React.FC<{
  room: RoomConfig;
  door: DoorConfig;
  features: RoomFeaturesConfig;
  result: PressureLabResult;
  direction: LabDirection;
}> = ({ room, door, features, result, direction }) => {
  const VW = 340;
  const VH = 250;
  const pad = 46;
  const scale = Math.min((VW - pad * 2) / room.width, (VH - pad * 2) / room.length);
  const w = room.width * scale;
  const h = room.length * scale;
  const ox = (VW - w) / 2;
  const oy = (VH - h) / 2;
  const summary = computeRoomFeatureSummary(room, features);
  const color = COLORS[direction];
  const out = direction === 'pressurize';
  const moving = result.pressurePa > 0;
  const duration = moving ? Math.max(0.35, 2.4 / Math.sqrt(result.pressurePa / 5)) : 0;

  const arrow = (
    key: string,
    x: number,
    y: number,
    dx: number,
    dy: number,
    width: number,
    outward: boolean,
    stroke: string
  ) => {
    const len = 26;
    const from = outward ? [x - dx * 12, y - dy * 12] : [x + dx * len, y + dy * len];
    const to = outward ? [x + dx * len, y + dy * len] : [x - dx * 12, y - dy * 12];
    const ux = outward ? dx : -dx;
    const uy = outward ? dy : -dy;
    const head = 4 + width;
    const tip = [to[0] + ux * head, to[1] + uy * head];
    return (
      <g key={key}>
        <line
          x1={from[0]}
          y1={from[1]}
          x2={to[0]}
          y2={to[1]}
          stroke={stroke}
          strokeWidth={width}
          strokeDasharray="7 5"
          className={moving ? 'rv-lab-flow' : undefined}
          style={{ animationDuration: `${duration}s` }}
        />
        <polygon
          points={`${tip.join(',')} ${to[0] - uy * head * 0.7},${to[1] + ux * head * 0.7} ${to[0] + uy * head * 0.7},${to[1] - ux * head * 0.7}`}
          fill={stroke}
        />
      </g>
    );
  };

  const wallLen = door.wall === 'north' || door.wall === 'south' ? room.width : room.length;
  const u = (wallLen / 2 + door.offset) * scale;
  const doorPos = {
    north: { x: ox + u, y: oy, dx: 0, dy: -1 },
    south: { x: ox + u, y: oy + h, dx: 0, dy: 1 },
    west: { x: ox, y: oy + u, dx: -1, dy: 0 },
    east: { x: ox + w, y: oy + u, dx: 1, dy: 0 },
  }[door.wall];

  return (
    <svg
      viewBox={`0 0 ${VW} ${VH}`}
      className="w-full h-auto"
      role="img"
      aria-label={`Planta de la sala a ${Math.round(result.pressurePa)} Pa: el aire ${out ? 'sale' : 'entra'} por ${result.leaks.filter((l) => !l.sealed).length} fugas abiertas`}
    >
      <rect
        x={ox}
        y={oy}
        width={w}
        height={h}
        rx={2}
        fill={color}
        fillOpacity={0.04 + (result.pressurePa / LAB_MAX_PRESSURE_PA) * 0.2}
        stroke="#64748b"
        strokeWidth={3}
        strokeDasharray={result.diffuseShare > 0.01 ? '14 2' : undefined}
      />
      <text x={VW / 2} y={oy + h / 2 + 5} textAnchor="middle" fontSize={15} fontWeight={700} fill={color}>
        {moving ? (out ? '+' : '−') : ''}
        {Math.round(result.pressurePa)} Pa
      </text>
      <text x={VW / 2} y={12} textAnchor="middle" fontSize={9} className="fill-slate-500 dark:fill-slate-400">
        Norte · exterior 0 Pa
      </text>

      {/* Ventilador en la puerta: siempre en sentido opuesto a las fugas */}
      {moving &&
        arrow('fan', doorPos.x, doorPos.y, doorPos.dx, doorPos.dy, 6, !out, '#ca8a04')}
      <circle cx={doorPos.x} cy={doorPos.y} r={8} fill="#facc15" stroke="#854d0e" strokeWidth={1.5} />

      {result.leaks.map((flow, i) => {
        const leak = features.leaks[i];
        const a = getLeakAnchor(leak, room, summary);
        const x = ox + a.x * scale;
        const y = oy + a.z * scale;
        const horizontal = a.inward.y !== 0;
        const width = 1.5 + Math.sqrt(flow.share) * 7;
        return (
          <g key={flow.id}>
            {!flow.sealed &&
              moving &&
              (horizontal ? (
                <circle
                  cx={x}
                  cy={y}
                  r={9 + width}
                  fill="none"
                  stroke={color}
                  strokeWidth={Math.max(1.5, width * 0.5)}
                  strokeDasharray="7 5"
                  className="rv-lab-flow"
                  style={{ animationDuration: `${duration}s` }}
                />
              ) : (
                arrow('leak', x, y, -a.inward.x, -a.inward.z, width, out, color)
              ))}
            <circle
              cx={x}
              cy={y}
              r={7.5}
              fill={flow.sealed ? '#94a3b8' : '#ffffff'}
              stroke={flow.sealed ? '#64748b' : color}
              strokeWidth={1.5}
            />
            <text x={x} y={y + 3.2} textAnchor="middle" fontSize={9} fontWeight={700} fill="#0f172a">
              {i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

/** Curva Q–ΔP en ejes lineales: actual frente a todas las fugas abiertas. */
const FlowCurve: React.FC<{ result: PressureLabResult; color: string }> = ({ result, color }) => {
  const VW = 340;
  const VH = 170;
  const m = { l: 44, r: 12, t: 12, b: 28 };
  const kOf = (area: number) =>
    result.allOpenAreaCm2 > 0 && result.pressurePa > 0
      ? (result.allOpenFlowM3h / Math.pow(result.pressurePa, result.exponent)) * (area / result.allOpenAreaCm2)
      : 0;
  const kAll = kOf(result.allOpenAreaCm2);
  const kNow = kOf(result.openAreaCm2);
  const rawMax = Math.max(1, computeLabFlow(kAll, LAB_MAX_PRESSURE_PA, result.exponent));
  const step = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000].find((s) => rawMax / s <= 4.5) ?? 10000;
  const qMax = Math.ceil(rawMax / step) * step;
  const X = (p: number) => m.l + (p / LAB_MAX_PRESSURE_PA) * (VW - m.l - m.r);
  const Y = (q: number) => VH - m.b - (q / qMax) * (VH - m.t - m.b);
  const path = (k: number) =>
    Array.from({ length: 31 }, (_, i) => i * 2)
      .map((p, i) => `${i ? 'L' : 'M'}${X(p).toFixed(1)},${Y(computeLabFlow(k, p, result.exponent)).toFixed(1)}`)
      .join(' ');
  if (result.pressurePa <= 0) {
    return (
      <p className="py-8 text-center text-[11px] text-slate-500 dark:text-slate-400">
        Sube la presión para dibujar la curva.
      </p>
    );
  }
  return (
    <svg
      viewBox={`0 0 ${VW} ${VH}`}
      className="w-full h-auto"
      role="img"
      aria-label={`Curva de caudal contra presión; punto actual ${fmtNum(result.totalFlowM3h, 0)} metros cúbicos por hora a ${Math.round(result.pressurePa)} pascales`}
    >
      {Array.from({ length: Math.round(qMax / step) + 1 }, (_, i) => i * step).map((q) => (
        <g key={q}>
          <line x1={m.l} x2={VW - m.r} y1={Y(q)} y2={Y(q)} stroke="#94a3b8" strokeOpacity={0.25} />
          <text x={m.l - 5} y={Y(q) + 3} textAnchor="end" fontSize={9} className="fill-slate-500 dark:fill-slate-400">
            {q}
          </text>
        </g>
      ))}
      {[0, 10, 20, 30, 40, 50, 60].map((p) => (
        <text key={p} x={X(p)} y={VH - m.b + 12} textAnchor="middle" fontSize={9} className="fill-slate-500 dark:fill-slate-400">
          {p}
        </text>
      ))}
      <text x={(VW + m.l) / 2} y={VH - 3} textAnchor="middle" fontSize={9} className="fill-slate-600 dark:fill-slate-300">
        Presión ΔP (Pa) · eje vertical: caudal (m³/h)
      </text>
      <path d={path(kAll)} fill="none" stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="4 3" />
      <path d={path(kNow)} fill="none" stroke={color} strokeWidth={2.5} />
      <line x1={X(result.pressurePa)} x2={X(result.pressurePa)} y1={Y(0)} y2={Y(result.totalFlowM3h)} stroke={color} strokeDasharray="2 3" />
      <circle cx={X(result.pressurePa)} cy={Y(result.totalFlowM3h)} r={5} fill={color} stroke="#ffffff" strokeWidth={1.5} />
    </svg>
  );
};

const ExperimentCard: React.FC<{
  experiment: LabExperiment;
  onAnswer: () => void;
}> = ({ experiment, onAnswer }) => {
  const [choice, setChoice] = useState<number | null>(null);
  const answered = choice !== null;
  return (
    <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 space-y-1.5">
      <p className="text-[11.5px] font-semibold leading-snug text-slate-900 dark:text-white">
        {experiment.question}
      </p>
      <div className="grid gap-1">
        {experiment.options.map((option, i) => {
          const correct = i === experiment.correctIndex;
          return (
            <button
              key={option}
              type="button"
              disabled={answered}
              onClick={() => {
                setChoice(i);
                onAnswer();
              }}
              className={cn(
                'flex items-center justify-between gap-1.5 text-left px-2 py-1.5 rounded-lg border text-[11px] transition-colors',
                !answered &&
                  'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400',
                answered && correct &&
                  'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-semibold',
                answered && !correct && choice === i &&
                  'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200',
                answered && !correct && choice !== i &&
                  'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
              )}
            >
              {option}
              {answered && correct && <Check className="w-3.5 h-3.5 shrink-0" aria-label="Correcta" />}
              {answered && !correct && choice === i && (
                <X className="w-3.5 h-3.5 shrink-0" aria-label="Incorrecta" />
              )}
            </button>
          );
        })}
      </div>
      {answered && (
        <div role="status" className="space-y-1">
          <p className="text-[11px] leading-snug text-slate-700 dark:text-slate-300">
            {experiment.explanation}
          </p>
          <button
            type="button"
            onClick={() => setChoice(null)}
            className="text-[10.5px] font-semibold text-sky-700 dark:text-sky-300 hover:underline"
          >
            Intentar otra vez
          </button>
        </div>
      )}
    </div>
  );
};

export const PressureLabTab: React.FC<PressureLabTabProps> = ({
  room,
  door,
  environment,
  metrics,
  features,
  gasAgent,
  fanTest,
  ftRes,
  lab,
  onChangeLab,
  onShow3D,
}) => {
  const [direction, setDirection] = useState<LabDirection>('pressurize');
  const color = COLORS[direction];
  const result = useMemo(
    () =>
      computePressureLab(
        features.leaks,
        ftRes,
        lab.pressurePa,
        lab.sealedIds,
        fanTest.lowerLeakageFraction
      ),
    [features.leaks, ftRes, lab.pressurePa, lab.sealedIds, fanTest.lowerLeakageFraction]
  );
  const allOpen = useMemo(
    () => computePressureLab(features.leaks, ftRes, lab.pressurePa, [], fanTest.lowerLeakageFraction),
    [features.leaks, ftRes, lab.pressurePa, fanTest.lowerLeakageFraction]
  );
  const holdOf = (r: PressureLabResult) =>
    computeLabHoldMinutes(r, room, metrics, environment, fanTest, gasAgent);
  const holdNow = holdOf(result);
  const holdAll = holdOf(allOpen);
  const holdText = (v: number | null) => (v === null ? '—' : `${fmtNum(v, 1)} min`);
  const feel = computePressureFeel(result.pressurePa, door.width * door.height, environment);
  // Las preguntas parten siempre de la sala sin sellos y del sentido inicial.
  const experiments = useMemo(
    () => buildLabExperiments(features.leaks, ftRes, 'pressurize'),
    [features.leaks, ftRes]
  );
  const sealedCount = result.leaks.filter((l) => l.sealed).length;

  const toggleSeal = (id: string) =>
    onChangeLab({
      sealedIds: lab.sealedIds.includes(id)
        ? lab.sealedIds.filter((s) => s !== id)
        : [...lab.sealedIds, id],
    });

  const panel =
    'p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40';
  const heading = 'text-xs font-bold text-slate-900 dark:text-white';

  return (
    <div className="space-y-2.5">
      <div className={cn(panel, 'space-y-2')}>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['pressurize', 'Presurizar', ArrowDownToLine],
              ['depressurize', 'Despresurizar', ArrowUpFromLine],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={direction === id}
              onClick={() => setDirection(id)}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors',
                direction === id
                  ? 'text-white border-transparent'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              )}
              style={direction === id ? { backgroundColor: COLORS[id] } : undefined}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onShow3D(direction)}
            className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:opacity-90"
          >
            <Box className="w-3.5 h-3.5" aria-hidden="true" />
            Ver en 3D
          </button>
        </div>
        <div>
          <label htmlFor="lab-pressure" className="flex items-baseline justify-between text-xs text-slate-700 dark:text-slate-200">
            <span className="font-semibold">Presión del ventilador</span>
            <span className="font-mono text-base font-bold" style={{ color }}>
              {Math.round(result.pressurePa)} Pa
            </span>
          </label>
          <input
            id="lab-pressure"
            type="range"
            className="rv-range"
            min={0}
            max={LAB_MAX_PRESSURE_PA}
            step={1}
            value={result.pressurePa}
            onChange={(e) => onChangeLab({ pressurePa: Number(e.target.value) })}
          />
        </div>
        <p className="text-[11.5px] leading-snug text-slate-700 dark:text-slate-200">
          {explainPressureLab(result, direction)}
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {[
          {
            label: 'Caudal del ventilador',
            value: `${fmtNum(result.totalFlowM3h, 0)} m³/h`,
            hint: sealedCount ? `sin sellar: ${fmtNum(result.allOpenFlowM3h, 0)}` : 'suma de todas las fugas',
          },
          {
            label: 'Aire en cada fuga',
            value: `${fmtNum(feel.jetSpeedMs, 1)} m/s`,
            hint: 'ideal, igual en fugas chicas y grandes',
          },
          {
            label: 'Empuje en la puerta',
            value: `${fmtNum(feel.doorForceN, 0)} N`,
            hint: `como ${fmtNum(feel.doorForceKgf, 1)} kg · ${fmtNum(feel.waterColumnMm, 1)} mm de agua`,
          },
          {
            label: 'Retención estimada',
            value: holdText(holdNow),
            hint: sealedCount ? `sin sellar: ${holdText(holdAll)}` : 'no depende de esta presión',
          },
        ].map((item) => (
          <div key={item.label} className={panel}>
            <div className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">{item.label}</div>
            <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">{item.value}</div>
            <div className="text-[9.5px] leading-tight text-slate-500 dark:text-slate-400">{item.hint}</div>
          </div>
        ))}
      </div>

      <div className="grid md:grid-cols-2 gap-2.5">
        <section className={panel} aria-label="Dirección del aire">
          <h3 className={heading}>Por dónde pasa el aire</h3>
          <FlowPlan room={room} door={door} features={features} result={result} direction={direction} />
          <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
            Vista desde arriba. Amarillo: ventilador. Flecha más gruesa: más caudal. Un anillo indica
            una fuga en piso o techo.
          </p>
        </section>

        <section className={cn(panel, 'space-y-1.5')} aria-label="Fugas de la sala">
          <div className="flex items-center justify-between gap-2">
            <h3 className={heading}>Sella o abre cada fuga</h3>
            {sealedCount > 0 && (
              <button
                type="button"
                onClick={() => onChangeLab({ sealedIds: [] })}
                className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-sky-700 dark:text-sky-300 hover:underline"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Abrir todas
              </button>
            )}
          </div>
          {result.leaks.length === 0 && (
            <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
              Esta sala no tiene fugas inventariadas, así que todo el caudal es fuga difusa. Agrégalas en
              Recinto → Ventanas y fugas, o abre una sala de minería desde Proyectos.
            </p>
          )}
          {result.leaks.map((flow, i) => (
            <button
              key={flow.id}
              type="button"
              aria-pressed={flow.sealed}
              onClick={() => toggleSeal(flow.id)}
              title={features.leaks[i].notes || undefined}
              className={cn(
                'relative w-full overflow-hidden text-left px-2 py-1.5 rounded-lg border bg-white dark:bg-slate-900/70 transition-colors hover:border-sky-400',
                flow.sealed ? 'border-slate-200 dark:border-slate-700' : 'border-slate-300 dark:border-slate-600'
              )}
            >
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 opacity-15 transition-[width]"
                style={{ width: `${flow.share * 100}%`, backgroundColor: color }}
              />
              <span className="relative flex items-center justify-between gap-2">
                <span className="min-w-0">
                  <span
                    className={cn(
                      'block truncate text-[11.5px] font-semibold',
                      flow.sealed
                        ? 'text-slate-500 dark:text-slate-400 line-through'
                        : 'text-slate-900 dark:text-white'
                    )}
                  >
                    {i + 1}. {flow.label}
                  </span>
                  <span className="block font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    {fmtNum(flow.areaCm2, 0)} cm² · {flow.side === 'lower' ? 'baja' : 'alta'}
                    {!flow.sealed && ` · ${fmtNum(flow.flowM3h, 0)} m³/h`}
                  </span>
                </span>
                <span className="shrink-0 text-[10.5px] font-bold text-slate-700 dark:text-slate-200">
                  {flow.sealed ? 'Sellada · abrir' : 'Abierta · sellar'}
                </span>
              </span>
            </button>
          ))}
          {result.diffuseAreaCm2 > 0.5 && (
            <p className="px-2 text-[10.5px] leading-snug text-slate-600 dark:text-slate-300">
              Fuga difusa: {fmtNum(result.diffuseAreaCm2, 0)} cm² · {fmtNum(result.diffuseFlowM3h, 0)} m³/h.
              Es la diferencia entre la fuga total {result.measured ? 'de la curva de lecturas' : 'del perfil supuesto'} y
              el inventario.
            </p>
          )}
          {result.scaledToMeasurement && (
            <p className="px-2 text-[10.5px] leading-snug text-amber-700 dark:text-amber-300">
              El inventario suma más que la fuga de la curva de lecturas; sus áreas se redujeron en proporción.
            </p>
          )}
        </section>
      </div>

      <div className="grid md:grid-cols-2 gap-2.5">
        <section className={cn(panel, 'self-start')} aria-label="Curva de caudal y presión">
          <h3 className={heading}>Curva Q = k·ΔPⁿ, con n = {fmtNum(result.exponent, 2)}</h3>
          <FlowCurve result={result} color={color} />
          <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
            Línea continua: sala actual. Segmentada: todas las fugas abiertas. Sellar baja la curva.
          </p>
        </section>
        <section className={cn(panel, 'space-y-1.5')} aria-label="Predicciones">
          <h3 className={cn(heading, 'inline-flex items-center gap-1.5')}>
            <Lightbulb className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
            Predice antes de probar
          </h3>
          {experiments.map((experiment) => (
            <ExperimentCard
              key={`${experiment.id}-${experiment.question}`}
              experiment={experiment}
              onAnswer={() => {
                const { direction: nextDirection, ...patch } = experiment.apply;
                setDirection(nextDirection ?? 'pressurize');
                onChangeLab({ sealedIds: [], ...patch });
              }}
            />
          ))}
        </section>
      </div>

      <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
        Modelo educativo: supone que todas las fugas comparten el mismo exponente y que su área equivale a
        EqLA₁₀. Sellar aquí no modifica el inventario ni las lecturas del proyecto.
      </p>
    </div>
  );
};
