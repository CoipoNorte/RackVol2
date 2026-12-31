import React, { useEffect, useMemo, useState } from 'react';
import { Lightbulb, Pause, Play, RotateCcw } from 'lucide-react';
import {
  EnvironmentConfig,
  FanTestConfig,
  GasAgent,
  getGasAgentSpec,
  RackItem,
  RoomConfig,
  RoomFeaturesConfig,
  RoomMetrics,
  RoomObject,
} from '../../types/rackvol';
import { fmtNum } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import {
  buildDischargeInput,
  buildDischargePredictions,
  DischargeFrame,
  DischargeInput,
  DischargeMode,
  DischargeSimulation,
  DISCHARGE_MAX_MIN,
  explainDischarge,
  frameAt,
  holdLabel,
  simulateDischarge,
} from '../../utils/dischargeSim';
import { FanTestResults } from '../../utils/physics';
import { PressureLabState } from '../../utils/pressureLab';
import { PredictionCard } from './PredictionCard';

interface DischargeTabProps {
  room: RoomConfig;
  environment: EnvironmentConfig;
  metrics: RoomMetrics;
  features: RoomFeaturesConfig;
  racks: RackItem[];
  objects: RoomObject[];
  gasAgent: GasAgent;
  fanTest: FanTestConfig;
  ftRes: FanTestResults;
  lab: PressureLabState;
  onChangeLab: (patch: Partial<PressureLabState>) => void;
}

const OUT = '#d97706';
const IN = '#0284c7';
const NEUTRAL = '#e11d48';
/** La reproducción completa dura esto, sin importar los minutos simulados. */
const PLAY_SECONDS = 14;

/** Corte vertical de la sala junto al perfil de presiones Δp(z). */
const SectionView: React.FC<{
  room: RoomConfig;
  features: RoomFeaturesConfig;
  racks: RackItem[];
  objects: RoomObject[];
  input: DischargeInput;
  sim: DischargeSimulation;
  frame: DischargeFrame;
}> = ({ room, features, racks, objects, input, sim, frame }) => {
  const W = 470;
  const H = 250;
  const box = { x: 62, y: 18, w: 230, h: 200 };
  const prof = { x: 378, w: 62 };
  const Y = (z: number) => box.y + box.h - (Math.max(0, Math.min(input.heightM, z)) / input.heightM) * box.h;
  const gasTop = sim.heavy ? Y(frame.interfaceM) : box.y;
  const gasBottom = sim.heavy ? box.y + box.h : Y(frame.interfaceM);
  const gasOpacity = 0.12 + 0.4 * (frame.conc / input.initialConc);
  const pMax = Math.max(0.1, Math.abs(sim.frames[0].floorPa), Math.abs(sim.frames[0].ceilingPa));
  const P = (pa: number) => prof.x + (Math.max(-pMax, Math.min(pMax, pa)) / pMax) * prof.w;
  const flowMax = Math.max(1e-6, ...sim.frames[0].flows.map((f) => Math.abs(f.flowM3h)));
  const solids = [
    ...racks.map((r) => ({ id: r.id, x: r.x, w: r.width, h: r.height })),
    ...objects
      .filter((o) => o.elevation < 0.05 && o.height >= 0.7)
      .map((o) => ({
        id: o.id,
        x: o.x,
        w: Math.abs(Math.sin((o.rotation * Math.PI) / 180)) > 0.7 ? o.depth : o.width,
        h: o.height,
      })),
  ];
  // Interpolación por tramos de Δp(z): cambia de pendiente en la frontera.
  const interfacePa = sim.heavy ? frame.ceilingPa : frame.floorPa;
  const profile = [
    [frame.floorPa, 0],
    [interfacePa, frame.interfaceM],
    [frame.ceilingPa, input.heightM],
  ];
  const profilePath = profile.map(([p, z], i) => `${i ? 'L' : 'M'}${P(p)},${Y(z)}`).join(' ');
  const moving = frame.exchangeM3h > 0.05;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="w-full h-auto"
      role="img"
      aria-label={`Corte de la sala a los ${fmtNum(frame.tMin, 1)} minutos: ${fmtNum(frame.exchangeM3h, 0)} metros cúbicos por hora de gas salen y el mismo caudal de aire entra`}
    >
      <rect x={box.x} y={gasTop} width={box.w} height={Math.max(0, gasBottom - gasTop)} fill={OUT} fillOpacity={gasOpacity} />
      {solids.map((s) => {
        const w = Math.max(3, (s.w / room.width) * box.w);
        const top = Y(s.h);
        return (
          <rect
            key={s.id}
            x={box.x + (s.x / room.width) * box.w - w / 2}
            y={top}
            width={w}
            height={box.y + box.h - top}
            fill="#64748b"
            fillOpacity={0.28}
            stroke="#475569"
            strokeOpacity={0.4}
            strokeWidth={0.7}
          />
        );
      })}
      <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#64748b" strokeWidth={3} />

      {/* Altura protegida */}
      <line x1={box.x} x2={box.x + box.w} y1={Y(input.protectedHeightM)} y2={Y(input.protectedHeightM)} stroke="#059669" strokeWidth={1.6} strokeDasharray="6 4" />
      <text x={box.x + 6} y={Y(input.protectedHeightM) - 4} fontSize={9} fontWeight={700} className="fill-emerald-700 dark:fill-emerald-300">
        Altura protegida {fmtNum(input.protectedHeightM, 2)} m
      </text>
      {sim.mode === 'interface' && (
        <line x1={box.x} x2={box.x + box.w} y1={Y(frame.interfaceM)} y2={Y(frame.interfaceM)} stroke={OUT} strokeWidth={2.2} />
      )}

      {/* Plano neutro: cruza el corte y el perfil */}
      {frame.neutralM !== null && moving && (
        <>
          <line x1={box.x} x2={prof.x + prof.w} y1={Y(frame.neutralM)} y2={Y(frame.neutralM)} stroke={NEUTRAL} strokeWidth={1.3} strokeDasharray="2 3" />
          <text
            x={box.x + box.w / 2}
            y={Y(frame.neutralM) + 12}
            textAnchor="middle"
            fontSize={9}
            fontWeight={700}
            fill="#9f1239"
            stroke="#ffffff"
            strokeWidth={3}
            paintOrder="stroke"
          >
            Plano neutro
          </text>
        </>
      )}

      {/* Aberturas inventariadas */}
      {features.leaks.map((leak, i) => {
        const flow = frame.flows.find((f) => f.id === leak.id);
        const z = flow?.z;
        if (flow === undefined || z === undefined) return null;
        const outward = flow.flowM3h > 0;
        const color = outward ? OUT : IN;
        const right = leak.wall === 'east' || (leak.wall !== 'west' && i % 2 === 1);
        const wallX = right ? box.x + box.w : box.x;
        const side = right ? 1 : -1;
        const width = 1.5 + 5.5 * Math.sqrt(Math.abs(flow.flowM3h) / flowMax);
        const y = Y(z);
        const near = wallX + side * 11;
        const far = wallX + side * 34;
        const [x1, x2] = outward ? [near, far] : [far, near];
        const dir = Math.sign(x2 - x1);
        const active = moving && Math.abs(flow.flowM3h) >= 0.5;
        return (
          <g key={leak.id}>
            {active && (
              <>
                <line x1={x1} x2={x2} y1={y} y2={y} stroke={color} strokeWidth={width} strokeDasharray="7 5" className="rv-lab-flow" />
                <polygon points={`${x2 + dir * (4 + width)},${y} ${x2},${y - 3 - width / 2} ${x2},${y + 3 + width / 2}`} fill={color} />
              </>
            )}
            <circle cx={wallX} cy={y} r={7.5} fill="#ffffff" stroke={active ? color : '#64748b'} strokeWidth={1.5} />
            <text x={wallX} y={y + 3.2} textAnchor="middle" fontSize={9} fontWeight={700} fill="#0f172a">
              {i + 1}
            </text>
          </g>
        );
      })}

      {/* Perfil de presiones */}
      <line x1={prof.x} x2={prof.x} y1={box.y} y2={box.y + box.h} stroke="#94a3b8" />
      <path d={`M${P(0)},${Y(0)} ${profilePath.replace('M', 'L')} L${P(0)},${Y(input.heightM)}Z`} fill={OUT} fillOpacity={0.12} />
      <path d={profilePath} fill="none" stroke="#0f172a" className="dark:stroke-slate-100" strokeWidth={2} />
      <text x={prof.x} y={11} textAnchor="middle" fontSize={9} fontWeight={700} className="fill-slate-600 dark:fill-slate-300">
        Presión según altura
      </text>
      <text x={P(frame.ceilingPa)} y={Y(input.heightM) + 11} textAnchor={frame.ceilingPa < 0 ? 'start' : 'end'} dx={frame.ceilingPa < 0 ? 5 : -5} fontSize={9} className="fill-slate-700 dark:fill-slate-200">
        {fmtNum(frame.ceilingPa, 1)} Pa
      </text>
      <text x={P(frame.floorPa)} y={Y(0) - 5} textAnchor={frame.floorPa > 0 ? 'end' : 'start'} dx={frame.floorPa > 0 ? -5 : 5} fontSize={9} className="fill-slate-700 dark:fill-slate-200">
        {frame.floorPa > 0 ? '+' : ''}
        {fmtNum(frame.floorPa, 1)} Pa
      </text>
      <text x={prof.x - 4} y={H - 16} textAnchor="end" fontSize={9} fill={IN} fontWeight={700}>
        − entra
      </text>
      <text x={prof.x + 4} y={H - 16} fontSize={9} fill={OUT} fontWeight={700}>
        + sale
      </text>
      <text x={box.x + box.w / 2} y={H - 16} textAnchor="middle" fontSize={9} className="fill-slate-500 dark:fill-slate-400">
        Piso
      </text>
    </svg>
  );
};

/** Evolución: concentración (mezcla) o altura de la frontera (capas), con la sala original de referencia. */
const TimelineChart: React.FC<{
  sim: DischargeSimulation;
  reference: DischargeSimulation | null;
  input: DischargeInput;
  tMin: number;
  spanMin: number;
}> = ({ sim, reference, input, tMin, spanMin }) => {
  const W = 340;
  const H = 170;
  const m = { l: 36, r: 12, t: 12, b: 28 };
  const mixed = sim.mode === 'mixed';
  const vMax = mixed ? input.initialConc * 100 : input.heightM;
  const limit = mixed ? input.minimumConc * 100 : input.protectedHeightM;
  const value = (f: DischargeFrame) => (mixed ? f.conc * 100 : f.interfaceM);
  const X = (t: number) => m.l + (Math.min(spanMin, t) / spanMin) * (W - m.l - m.r);
  const Y = (v: number) => H - m.b - (v / (vMax * 1.05)) * (H - m.t - m.b);
  const path = (s: DischargeSimulation) =>
    s.frames
      .filter((f) => f.tMin <= spanMin + 1e-6)
      .map((f, i) => `${i ? 'L' : 'M'}${X(f.tMin).toFixed(1)},${Y(value(f)).toFixed(1)}`)
      .join(' ');
  const now = frameAt(sim, tMin);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => k * spanMin);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={mixed ? 'Concentración de gas en el tiempo' : 'Altura de la frontera gas-aire en el tiempo'}>
      {[0, 0.5, 1].map((k) => (
        <g key={k}>
          <line x1={m.l} x2={W - m.r} y1={Y(vMax * k)} y2={Y(vMax * k)} stroke="#94a3b8" strokeOpacity={0.25} />
          <text x={m.l - 5} y={Y(vMax * k) + 3} textAnchor="end" fontSize={9} className="fill-slate-500 dark:fill-slate-400">
            {fmtNum(vMax * k, 1)}
          </text>
        </g>
      ))}
      {ticks.map((t) => (
        <text key={t} x={X(t)} y={H - m.b + 12} textAnchor="middle" fontSize={9} className="fill-slate-500 dark:fill-slate-400">
          {fmtNum(t, spanMin < 10 ? 1 : 0)}
        </text>
      ))}
      <text x={(W + m.l) / 2} y={H - 3} textAnchor="middle" fontSize={9} className="fill-slate-600 dark:fill-slate-300">
        Minutos · eje vertical: {mixed ? 'concentración (%)' : 'altura de la frontera (m)'}
      </text>
      <line x1={m.l} x2={W - m.r} y1={Y(limit)} y2={Y(limit)} stroke="#059669" strokeWidth={1.4} strokeDasharray="6 4" />
      <text x={W - m.r} y={Y(limit) - 4} textAnchor="end" fontSize={9} fontWeight={700} className="fill-emerald-700 dark:fill-emerald-300">
        {mixed ? `Mínimo ${fmtNum(limit, 1)} %` : 'Altura protegida'}
      </text>
      {reference && <path d={path(reference)} fill="none" stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="4 3" />}
      <path d={path(sim)} fill="none" stroke={OUT} strokeWidth={2.5} />
      <circle cx={X(now.tMin)} cy={Y(value(now))} r={5} fill={OUT} stroke="#ffffff" strokeWidth={1.5} />
    </svg>
  );
};

export const DischargeTab: React.FC<DischargeTabProps> = ({
  room,
  environment,
  metrics,
  features,
  racks,
  objects,
  gasAgent,
  fanTest,
  ftRes,
  lab,
  onChangeLab,
}) => {
  const [mode, setMode] = useState<DischargeMode>(
    fanTest.holdModel === 'continuous' ? 'mixed' : 'interface'
  );
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [tMin, setTMin] = useState(0);
  const [playing, setPlaying] = useState(false);

  const inputWith = useMemo(
    () => (sealedIds: readonly string[], testHeights?: Record<string, number>) =>
      buildDischargeInput({
        room,
        features,
        metrics,
        environment,
        fanTest,
        gasAgent,
        ftRes,
        sealedIds,
        heights: testHeights,
      }),
    [room, features, metrics, environment, fanTest, gasAgent, ftRes]
  );
  const input = useMemo(() => inputWith(lab.sealedIds, heights), [inputWith, lab.sealedIds, heights]);
  const sim = useMemo(() => simulateDischarge(input, mode), [input, mode]);
  const original = useMemo(() => simulateDischarge(inputWith([]), mode), [inputWith, mode]);
  const predictions = useMemo(
    () => buildDischargePredictions(features.leaks, (ids) => inputWith(ids), mode),
    [features.leaks, inputWith, mode]
  );

  const leakIds = new Set(features.leaks.map((l) => l.id));
  const changed =
    lab.sealedIds.some((id) => leakIds.has(id)) || Object.keys(heights).some((id) => leakIds.has(id));
  const lastOf = (s: DischargeSimulation) => s.frames[s.frames.length - 1].tMin;
  const spanMin = Math.max(1, lastOf(sim), changed ? Math.min(DISCHARGE_MAX_MIN, lastOf(original)) : 0);
  const shownT = Math.min(tMin, spanMin);
  const frame = frameAt(sim, shownT);
  const spec = getGasAgentSpec(gasAgent);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setTMin((t) => Math.min(spanMin, t + (dt / PLAY_SECONDS) * spanMin));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, spanMin]);

  useEffect(() => {
    if (playing && tMin >= spanMin) setPlaying(false);
  }, [playing, tMin, spanMin]);

  const toggleSeal = (id: string) =>
    onChangeLab({
      sealedIds: lab.sealedIds.includes(id)
        ? lab.sealedIds.filter((s) => s !== id)
        : [...lab.sealedIds, id],
    });
  const reset = () => {
    setHeights({});
    onChangeLab({ sealedIds: [] });
  };

  const panel =
    'p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40';
  const heading = 'text-xs font-bold text-slate-900 dark:text-white';
  const originalInput = useMemo(() => inputWith([]), [inputWith]);
  const generalHold = ftRes.estimatedHoldTimeMin;

  return (
    <div className="space-y-2.5">
      <section className={cn(panel, 'space-y-2')} aria-label="Corte de la sala">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['interface', 'Aire quieto: por capas'],
              ['mixed', 'Aire revuelto: mezcla'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
              className={cn(
                'px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors',
                mode === id
                  ? 'bg-amber-700 border-amber-700 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              )}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto text-[10.5px] text-slate-600 dark:text-slate-300">
            {spec.id} al {fmtNum(input.initialConc * 100, 1)} %
          </span>
        </div>
        <div className="max-w-2xl mx-auto">
          <SectionView room={room} features={features} racks={racks} objects={objects} input={input} sim={sim} frame={frame} />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!playing && shownT >= spanMin) setTMin(0);
              setPlaying(!playing);
            }}
            className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:opacity-90"
          >
            {playing ? <Pause className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
            {playing ? 'Pausar' : 'Reproducir'}
          </button>
          <input
            type="range"
            id="discharge-time"
            className="rv-range"
            aria-label="Minutos después de la descarga"
            min={0}
            max={spanMin}
            step={spanMin / 200}
            value={shownT}
            onChange={(e) => {
              setPlaying(false);
              setTMin(Number(e.target.value));
            }}
          />
          <span className="shrink-0 w-16 text-right font-mono text-sm font-bold text-slate-900 dark:text-white">
            {fmtNum(shownT, 1)} min
          </span>
        </div>
        <p className="text-[11.5px] leading-snug text-slate-700 dark:text-slate-200">
          {explainDischarge(sim, frame, input)}
        </p>
      </section>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {[
          {
            label: 'Retención en este modelo',
            value: holdLabel(sim.holdMin),
            hint: changed ? `sala original: ${holdLabel(original.holdMin)}` : `meta: ${fmtNum(fanTest.requiredHoldTimeMin, 0)} min`,
          },
          {
            label: 'Gas a la altura protegida',
            value: `${fmtNum(frame.concAtProtected * 100, 1)} %`,
            hint: `mínimo: ${fmtNum(input.minimumConc * 100, 1)} %`,
          },
          {
            label: 'Intercambio ahora',
            value: `${fmtNum(frame.exchangeM3h, 0)} m³/h`,
            hint: 'sale lo mismo que entra',
          },
          {
            label: 'Modelo general de la app',
            value: generalHold === null ? '—' : generalHold >= DISCHARGE_MAX_MIN ? holdLabel(null) : holdLabel(generalHold),
            hint: 'dos zonas, sin altura de cada fuga',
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
        <div className="space-y-2.5">
          <section className={cn(panel, 'space-y-1.5')} aria-label="Altura y sellado de las fugas">
            <div className="flex items-center justify-between gap-2">
              <h3 className={heading}>Mueve o sella cada fuga</h3>
              {changed && (
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-sky-700 dark:text-sky-300 hover:underline"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Sala original
                </button>
              )}
            </div>
            {features.leaks.length === 0 && (
              <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                Esta sala no tiene fugas inventariadas: todo el intercambio es fuga difusa repartida en altura.
                Agrégalas en Recinto → Ventanas y fugas, o abre una sala de minería desde Proyectos.
              </p>
            )}
            {features.leaks.map((leak, i) => {
              const sealed = lab.sealedIds.includes(leak.id);
              const flow = frame.flows.find((f) => f.id === leak.id);
              const z = heights[leak.id] ?? originalInput.openings.find((o) => o.id === leak.id)?.z ?? 0;
              const state = sealed
                ? 'sellada'
                : !flow || Math.abs(flow.flowM3h) < 0.5
                  ? 'sin flujo'
                  : `${flow.flowM3h > 0 ? 'sale' : 'entra'} ${fmtNum(Math.abs(flow.flowM3h), 0)} m³/h`;
              return (
                <div key={leak.id} className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70">
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn('min-w-0 truncate text-[11.5px] font-semibold', sealed ? 'text-slate-500 dark:text-slate-400 line-through' : 'text-slate-900 dark:text-white')}>
                      {i + 1}. {leak.label}
                    </span>
                    <button
                      type="button"
                      aria-pressed={sealed}
                      aria-label={`${sealed ? 'Abrir' : 'Sellar'} ${leak.label}`}
                      onClick={() => toggleSeal(leak.id)}
                      className="shrink-0 px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-600 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-400"
                    >
                      {sealed ? 'Abrir' : 'Sellar'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <input
                      type="range"
                      className="rv-range"
                      aria-label={`Altura de ${leak.label} (m)`}
                      disabled={sealed}
                      min={0.05}
                      max={Math.max(0.1, input.heightM - 0.05)}
                      step={0.05}
                      value={z}
                      onChange={(e) => setHeights((cur) => ({ ...cur, [leak.id]: Number(e.target.value) }))}
                    />
                    <span className="shrink-0 w-36 whitespace-nowrap text-right font-mono text-[10px] text-slate-600 dark:text-slate-300">
                      {fmtNum(z, 2)} m · {state}
                    </span>
                  </div>
                </div>
              );
            })}
          </section>
          <section className={panel} aria-label="Evolución en el tiempo">
            <h3 className={heading}>{mode === 'mixed' ? 'Cómo baja la concentración' : 'Cómo avanza la frontera'}</h3>
            <TimelineChart sim={sim} reference={changed ? original : null} input={input} tMin={shownT} spanMin={spanMin} />
            {changed && (
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Línea segmentada: sala original.</p>
            )}
          </section>
        </div>
        <section className={cn(panel, 'space-y-1.5 self-start')} aria-label="Predicciones">
          <h3 className={cn(heading, 'inline-flex items-center gap-1.5')}>
            <Lightbulb className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
            Predice antes de probar
          </h3>
          {predictions.map((prediction) => (
            <PredictionCard
              key={prediction.id}
              prediction={prediction}
              onAnswer={() => {
                setHeights({});
                setPlaying(false);
                setTMin(0);
                if (prediction.apply.mode) setMode(prediction.apply.mode);
                onChangeLab({ sealedIds: prediction.apply.sealedIds ?? [] });
              }}
            />
          ))}
        </section>
      </div>

      <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
        Modelo educativo desde que termina la descarga: sin viento, enfriamiento ni difusión. La fuga difusa se
        reparte pareja en altura. El modelo general de la app pone toda la fuga en el piso y el techo, el peor caso, por
        eso suele dar menos tiempo. Para decidir usa el menor; ninguno sustituye FanTestic Integrity. Mover o sellar aquí no modifica el proyecto.
      </p>
    </div>
  );
};
