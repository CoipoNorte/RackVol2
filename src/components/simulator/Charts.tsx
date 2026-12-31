import React from 'react';
import { FanTestReading, HoldModel } from '../../types/rackvol';
import { fmtNum } from '../../utils/calculations';
import { getGasColumn } from '../../utils/holdTimeModel';
import { analyzeFanTestReadings } from '../../utils/fanTestAnalysis';
import {
  HoldCurvePoint,
  HoldModelComparisonEntry,
  NeutralPlaneInfo,
} from '../../utils/ventingModel';
import { PreTestCurvePoint, PreTestScenarioResult } from '../../utils/preTest';

export const LeakCurveChart: React.FC<{
  readings: FanTestReading[];
  pressFit: ReturnType<typeof analyzeFanTestReadings>['pressurize'];
  depressFit: ReturnType<typeof analyzeFanTestReadings>['depressurize'];
  standard: 'nfpa2001' | 'iso14520';
}> = ({ readings, pressFit, depressFit, standard }) => {
  const width = 540;
  const height = 228;
  const pad = { left: 52, right: 20, top: 16, bottom: 34 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const valid = readings.filter((r) => r.inducedPressurePa > 0 && r.flowM3h > 0);

  if (valid.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-1 h-36 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-dashed border-slate-300 dark:border-slate-700 px-4 text-center">
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          Sin curva Q-P todavía
        </span>
        <span className="text-[10px] text-slate-500 dark:text-slate-400">
          Genera datos de práctica, importa un CSV/TSV o agrega lecturas manuales.
        </span>
      </div>
    );
  }

  const xMin = 5;
  const xMax = Math.max(75, ...valid.map((r) => r.inducedPressurePa * 1.15));
  const yVals = valid.map((r) => r.flowM3h);
  const fits = [pressFit, depressFit].filter((f): f is NonNullable<typeof f> => f !== null);
  for (const fit of fits) {
    yVals.push(fit.coefficientM3hPerPaN * Math.pow(xMin, fit.exponent));
    yVals.push(fit.coefficientM3hPerPaN * Math.pow(xMax, fit.exponent));
  }
  const yMin = Math.max(0.1, Math.min(...yVals) * 0.72);
  const yMax = Math.max(yMin * 1.6, Math.max(...yVals) * 1.25);
  const lx0 = Math.log(xMin);
  const lx1 = Math.log(xMax);
  const ly0 = Math.log(yMin);
  const ly1 = Math.log(yMax);
  const x = (v: number) => pad.left + ((Math.log(Math.max(xMin, v)) - lx0) / (lx1 - lx0)) * plotW;
  const y = (v: number) => pad.top + (1 - (Math.log(Math.max(yMin, v)) - ly0) / (ly1 - ly0)) * plotH;

  const xTicks = (standard === 'iso14520' ? [10, 22.5, 35, 50, 60] : [10, 20, 50]).filter(
    (v) => v < xMax
  );
  const yTicks = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000].filter(
    (v) => v > yMin && v < yMax
  );

  const fitPath = (fit: NonNullable<typeof pressFit>) => {
    const pts: string[] = [];
    for (let i = 0; i <= 48; i++) {
      const p = xMin * Math.pow(xMax / xMin, i / 48);
      const q = fit.coefficientM3hPerPaN * Math.pow(p, fit.exponent);
      pts.push(`${i === 0 ? 'M' : 'L'}${x(p).toFixed(1)},${y(q).toFixed(1)}`);
    }
    return pts.join(' ');
  };

  return (
    <div className="rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-700">
        <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
          Curva log-log · Q = k₁ × ΔPⁿ
        </span>
        <div className="flex items-center gap-2.5 text-[9.5px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <i className="w-2 h-2 rounded-full bg-cyan-500" /> Presurización (+)
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="w-2 h-2 rounded-full bg-purple-500" /> Despresurización (−)
          </span>
        </div>
      </div>
      <div className="overflow-x-auto rv-scroll">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full min-w-[340px] h-auto"
          role="img"
          aria-label="Gráfico logarítmico de caudal versus presión"
        >
          {/* Zona de referencia operativa 10..50/60 Pa */}
          <rect
            x={x(10)}
            y={pad.top}
            width={Math.max(2, x(standard === 'iso14520' ? 60 : 50) - x(10))}
            height={plotH}
            fill="currentColor"
            className="text-sky-500/6 dark:text-sky-400/8"
          />

          {xTicks.map((tick) => (
            <g key={`x-${tick}`}>
              <line
                x1={x(tick)}
                y1={pad.top}
                x2={x(tick)}
                y2={pad.top + plotH}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-700"
                strokeDasharray={tick === 10 || tick === 50 || tick === 60 ? '0' : '3 4'}
                strokeOpacity={tick === 10 || tick === 50 || tick === 60 ? 0.9 : 0.6}
              />
              <text
                x={x(tick)}
                y={height - 14}
                textAnchor="middle"
                fontSize="9"
                fill="currentColor"
                className="text-slate-500 dark:text-slate-400 font-mono"
              >
                {tick}
              </text>
            </g>
          ))}
          {yTicks.map((tick) => (
            <g key={`y-${tick}`}>
              <line
                x1={pad.left}
                y1={y(tick)}
                x2={pad.left + plotW}
                y2={y(tick)}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-700"
                strokeDasharray="3 4"
              />
              <text
                x={pad.left - 6}
                y={y(tick) + 3}
                textAnchor="end"
                fontSize="9"
                fill="currentColor"
                className="text-slate-500 dark:text-slate-400 font-mono"
              >
                {tick}
              </text>
            </g>
          ))}

          <line
            x1={pad.left}
            y1={pad.top + plotH}
            x2={pad.left + plotW}
            y2={pad.top + plotH}
            stroke="currentColor"
            className="text-slate-400 dark:text-slate-500"
          />
          <line
            x1={pad.left}
            y1={pad.top}
            x2={pad.left}
            y2={pad.top + plotH}
            stroke="currentColor"
            className="text-slate-400 dark:text-slate-500"
          />

          <text
            x={pad.left + plotW / 2}
            y={height - 2}
            textAnchor="middle"
            fontSize="9"
            fill="currentColor"
            className="text-slate-500 dark:text-slate-400"
          >
            ΔP inducida (Pa)
          </text>
          <text
            x="12"
            y={pad.top + plotH / 2}
            textAnchor="middle"
            fontSize="9"
            fill="currentColor"
            className="text-slate-500 dark:text-slate-400"
            transform={`rotate(-90 12 ${pad.top + plotH / 2})`}
          >
            Caudal (m³/h)
          </text>

          {pressFit && <path d={fitPath(pressFit)} fill="none" stroke="#06b6d4" strokeWidth="2.1" />}
          {depressFit && (
            <path
              d={fitPath(depressFit)}
              fill="none"
              stroke="#a855f7"
              strokeWidth="2.1"
              strokeDasharray="6 3"
            />
          )}
          {valid.map((r) => (
            <g key={r.id}>
              <circle
                cx={x(r.inducedPressurePa)}
                cy={y(r.flowM3h)}
                r="4.2"
                fill={r.direction === 'pressurize' ? '#06b6d4' : '#a855f7'}
                stroke="#ffffff"
                strokeWidth="1.3"
              >
                <title>
                  {r.direction === 'pressurize' ? 'Presuriza +' : 'Despresuriza −'}:{' '}
                  {fmtNum(r.inducedPressurePa, 1)} Pa → {fmtNum(r.flowM3h, 1)} m³/h ({r.source})
                </title>
              </circle>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
};

export const HoldTimeComparisonChart: React.FC<{
  series: { maxMin: number; points: HoldCurvePoint[] };
  comparison: HoldModelComparisonEntry[];
  /** Columna de gas: altura útil y altura protegida efectiva. */
  column: ReturnType<typeof getGasColumn>;
  requiredHoldTimeMin: number;
  selectedModel: HoldModel;
}> = ({ series, comparison, column, requiredHoldTimeMin, selectedModel }) => {
  const width = 540;
  const height = 178;
  const pad = { left: 42, right: 16, top: 14, bottom: 28 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const hpRatio = Math.max(0.1, Math.min(0.95, column.protectedHeightM / column.heightM));
  const x = (t: number) => pad.left + (Math.min(series.maxMin, Math.max(0, t)) / series.maxMin) * plotW;
  const y = (r: number) => pad.top + (1 - Math.max(0, Math.min(1, r))) * plotH;

  const lineFor = (getter: (p: HoldCurvePoint) => number) =>
    series.points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.tMin).toFixed(1)},${y(getter(p)).toFixed(1)}`)
      .join(' ');

  const timeTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(series.maxMin * f));

  return (
    <div className="rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-700">
        <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
          Curva comparativa de retención (0 → {series.maxMin} min)
        </span>
        <div className="flex flex-wrap items-center gap-2 text-[9px] text-slate-500 dark:text-slate-400">
          {comparison.map((c) => (
            <span key={c.model} className="inline-flex items-center gap-1">
              <i className="w-2.5 h-0.5 rounded-full" style={{ backgroundColor: c.color }} />
              {c.shortLabel}
            </span>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto rv-scroll">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full min-w-[330px] h-auto"
          role="img"
          aria-label="Curva comparativa de decaimiento para los tres modelos de Hold Time"
        >
          {/* Rejilla horizontal */}
          {[0.25, 0.5, 0.75, 1].map((frac) => (
            <g key={frac}>
              <line
                x1={pad.left}
                y1={y(frac)}
                x2={pad.left + plotW}
                y2={y(frac)}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-700/70"
                strokeDasharray="3 4"
              />
              <text
                x={pad.left - 5}
                y={y(frac) + 3}
                textAnchor="end"
                fontSize="8.5"
                fill="currentColor"
                className="text-slate-500 dark:text-slate-400 font-mono"
              >
                {Math.round(frac * 100)}%
              </text>
            </g>
          ))}

          {/* Nivel de Altura Protegida Hp/H0 (para interfases) */}
          <line
            x1={pad.left}
            y1={y(hpRatio)}
            x2={pad.left + plotW}
            y2={y(hpRatio)}
            stroke="#10b981"
            strokeWidth="1.1"
            strokeDasharray="5 3"
          />
          <text
            x={pad.left + plotW - 2}
            y={y(hpRatio) - 3}
            textAnchor="end"
            fontSize="8"
            fill="#059669"
            className="font-mono font-semibold"
          >
            Hp {fmtNum(column.protectedHeightM, 1)} m ({Math.round(hpRatio * 100)}%)
          </text>

          {/* Meta de tiempo (ej. 10 min) */}
          {requiredHoldTimeMin <= series.maxMin && (
            <g>
              <line
                x1={x(requiredHoldTimeMin)}
                y1={pad.top}
                x2={x(requiredHoldTimeMin)}
                y2={pad.top + plotH}
                stroke="#ef4444"
                strokeWidth="1.3"
                strokeDasharray="4 3"
              />
              <text
                x={Math.min(pad.left + plotW - 4, x(requiredHoldTimeMin) + 4)}
                y={pad.top + plotH - 6}
                fontSize="8.2"
                fill="#ef4444"
                className="font-mono font-bold"
              >
                Meta {Math.round(requiredHoldTimeMin)}m
              </text>
            </g>
          )}

          {/* Líneas de los 3 modelos */}
          <path
            d={lineFor((p) => p.sharpRatio)}
            fill="none"
            stroke="#0284c7"
            strokeWidth={selectedModel === 'sharp' ? 2.6 : 1.5}
            opacity={selectedModel === 'sharp' ? 1 : 0.6}
          />
          <path
            d={lineFor((p) => p.wideRatio)}
            fill="none"
            stroke="#f59e0b"
            strokeWidth={selectedModel === 'wide' ? 2.6 : 1.5}
            opacity={selectedModel === 'wide' ? 1 : 0.6}
          />
          <path
            d={lineFor((p) => p.continuousConcRatio)}
            fill="none"
            stroke="#10b981"
            strokeWidth={selectedModel === 'continuous' ? 2.6 : 1.5}
            strokeDasharray="6 3"
            opacity={selectedModel === 'continuous' ? 1 : 0.7}
          />

          {/* Ejes */}
          <line
            x1={pad.left}
            y1={pad.top + plotH}
            x2={pad.left + plotW}
            y2={pad.top + plotH}
            stroke="currentColor"
            className="text-slate-400 dark:text-slate-500"
          />
          <line
            x1={pad.left}
            y1={pad.top}
            x2={pad.left}
            y2={pad.top + plotH}
            stroke="currentColor"
            className="text-slate-400 dark:text-slate-500"
          />

          {timeTicks.map((t) => (
            <text
              key={t}
              x={x(t)}
              y={height - 10}
              textAnchor="middle"
              fontSize="8.5"
              fill="currentColor"
              className="text-slate-500 dark:text-slate-400 font-mono"
            >
              {t}m
            </text>
          ))}
        </svg>
      </div>
      <div className="px-2.5 py-1 text-[9px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
        Curvas normalizadas (Hᵢ/H₀ para interfases afilada/difusa; C/Cᵢ para mezcla continua). Referencia didáctica.
      </div>
    </div>
  );
};

export const RoomProfileDiagram: React.FC<{
  /** Columna de gas: altura útil y altura protegida efectiva. */
  column: ReturnType<typeof getGasColumn>;
  tallestHeight: number;
  lowerLeakageFraction: number;
  neutralPlane: NeutralPlaneInfo;
}> = ({ column, tallestHeight, lowerLeakageFraction, neutralPlane }) => {
  const H0 = column.heightM;
  const hpY = 128 - (column.protectedHeightM / H0) * 104;
  const npY = 128 - Math.min(1, Math.max(0, neutralPlane.ratio)) * 104;
  const rackH = Math.min(H0, tallestHeight);
  const rackTopY = 128 - (rackH / H0) * 104;

  const lowerGap = 6 + (lowerLeakageFraction / 0.5) * 16;
  const upperGap = 6 + ((1 - lowerLeakageFraction) / 0.5) * 16;

  return (
    <div className="rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 p-2">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 mb-1">
        <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
          Perfil y plano neutro (H_np)
        </span>
        <span className="text-[9px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
          P_col {fmtNum(neutralPlane.columnPressurePa, 1)} Pa ·{' '}
          {neutralPlane.isHeavy ? 'Pesado' : 'Liviano'}
        </span>
      </div>
      <svg
        viewBox="0 0 382 144"
        className="w-full h-auto block"
        role="img"
        aria-label="Corte vertical esquemático de la sala con plano neutro y fugas superior e inferior"
      >
        {/* Recinto */}
        <rect
          x="74"
          y="24"
          width="176"
          height="104"
          rx="2"
          fill={neutralPlane.isHeavy ? 'rgba(14,165,233,0.12)' : 'rgba(99,102,241,0.12)'}
          stroke="currentColor"
          strokeWidth="1.6"
          className="text-slate-500 dark:text-slate-400"
        />

        {/* Rack más alto */}
        {rackH > 0.1 && (
          <rect
            x="130"
            y={rackTopY}
            width="28"
            height={128 - rackTopY}
            rx="1.5"
            fill="#475569"
            stroke="#f59e0b"
            strokeWidth="1.2"
          />
        )}
        {rackH > 0.1 && (
          <text x="144" y="139" textAnchor="middle" fontSize="7.5" fill="#d97706" className="font-mono font-bold">
            Máx {fmtNum(rackH, 1)}m
          </text>
        )}

        {/* Orificio fuga superior (1 - F) */}
        <rect x="246" y="31" width="8" height={upperGap} rx="1" fill="#38bdf8" />
        <text x="259" y={36 + upperGap * 0.4} fontSize="8" fill="currentColor" className="text-sky-700 dark:text-sky-300 font-mono">
          Sup. {Math.round((1 - lowerLeakageFraction) * 100)}%
        </text>
        <text x="259" y={46 + upperGap * 0.4} fontSize="7.2" fill="currentColor" className="text-slate-500 font-mono">
          {neutralPlane.isHeavy ? '← entra aire' : '→ sale gas'} ({fmtNum(neutralPlane.upperDeltaPPa, 1)} Pa)
        </text>

        {/* Orificio fuga inferior (F) */}
        <rect x="246" y={121 - lowerGap} width="8" height={lowerGap} rx="1" fill="#f59e0b" />
        <text x="259" y={118 - lowerGap * 0.3} fontSize="8" fill="currentColor" className="text-amber-700 dark:text-amber-300 font-mono">
          Inf. {Math.round(lowerLeakageFraction * 100)}%
        </text>
        <text x="259" y={128 - lowerGap * 0.3} fontSize="7.2" fill="currentColor" className="text-slate-500 font-mono">
          {neutralPlane.isHeavy ? '→ sale gas' : '← entra aire'} ({fmtNum(neutralPlane.lowerDeltaPPa, 1)} Pa)
        </text>

        {/* Línea de Altura protegida Hp */}
        <line x1="70" y1={hpY} x2="250" y2={hpY} stroke="#10b981" strokeWidth="1.4" strokeDasharray="4 3" />
        <text x="66" y={hpY + 3} textAnchor="end" fontSize="8" fill="#059669" className="font-mono font-bold">
          Hp {fmtNum(column.protectedHeightM, 2)}m
        </text>

        {/* Plano neutro H_np */}
        <line x1="74" y1={npY} x2="250" y2={npY} stroke="#e11d48" strokeWidth="1.6" />
        <circle cx="74" cy={npY} r="2.8" fill="#e11d48" />
        <text x="196" y={npY - 4} fontSize="7.5" fill="#e11d48" className="font-mono font-bold">
          H_np {fmtNum(neutralPlane.heightM, 2)}m
        </text>

        {/* Cotas H0 y 0 */}
        <text x="66" y="27" textAnchor="end" fontSize="7.5" fill="currentColor" className="text-slate-500 font-mono">
          H₀ {fmtNum(H0, 1)}m
        </text>
        <text x="66" y="130" textAnchor="end" fontSize="7.5" fill="currentColor" className="text-slate-500 font-mono">
          0.0m
        </text>
      </svg>
    </div>
  );
};


export const PreTestCurveChart: React.FC<{
  points: PreTestCurvePoint[];
  scenarios: PreTestScenarioResult[];
  uncertaintyPct: number;
  targetPressurePa: number;
  standard: 'nfpa2001' | 'iso14520';
}> = ({ points, scenarios, uncertaintyPct, targetPressurePa, standard }) => {
  const width = 540;
  const height = 238;
  const pad = { left: 52, right: 20, top: 18, bottom: 34 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  if (points.length < 2) {
    return (
      <div className="flex flex-col items-center justify-center gap-1 h-36 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-dashed border-slate-300 dark:border-slate-700 px-4 text-center">
        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          Sin curva esperada
        </span>
        <span className="text-[10px] text-slate-500 dark:text-slate-400">
          Ajusta el recinto o el perfil de fuga para generar los escenarios.
        </span>
      </div>
    );
  }

  const xMin = 4;
  const xMax = 100;
  const allY: number[] = [];
  for (const pt of points) {
    allY.push(pt.flowLowerM3h, pt.flowUpperM3h, pt.flowScenarioBM3h, pt.flowScenarioCM3h);
  }
  const yMin = Math.max(0.05, Math.min(...allY) * 0.75);
  const yMax = Math.max(yMin * 1.6, Math.max(...allY) * 1.25);
  const lx0 = Math.log(xMin);
  const lx1 = Math.log(xMax);
  const ly0 = Math.log(yMin);
  const ly1 = Math.log(yMax);
  const x = (v: number) =>
    pad.left + ((Math.log(Math.max(xMin, Math.min(xMax, v))) - lx0) / (lx1 - lx0)) * plotW;
  const y = (v: number) =>
    pad.top +
    (1 - (Math.log(Math.max(yMin, Math.min(yMax, v))) - ly0) / (ly1 - ly0)) * plotH;

  const linePath = (getter: (pt: PreTestCurvePoint) => number) =>
    points
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${x(pt.pressurePa).toFixed(1)},${y(getter(pt)).toFixed(1)}`)
      .join(' ');

  const bandPath =
    points
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${x(pt.pressurePa).toFixed(1)},${y(pt.flowUpperM3h).toFixed(1)}`)
      .join(' ') +
    ' ' +
    [...points]
      .reverse()
      .map((pt) => `L${x(pt.pressurePa).toFixed(1)},${y(pt.flowLowerM3h).toFixed(1)}`)
      .join(' ') +
    ' Z';

  const xTicks = [5, 10, 20, 35, 50, 75, 100];
  const yTicksBase = [0.5, 1, 2.5, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000];
  const yTicks = yTicksBase.filter((v) => v > yMin && v < yMax);
  const bColor = '#f59e0b';
  const cColor = '#10b981';
  const target = Math.max(xMin, Math.min(xMax, targetPressurePa));

  return (
    <div className="rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-700">
        <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
          Curva Q–ΔP esperada · banda de incertidumbre ±{Math.round(uncertaintyPct * 100)} %
        </span>
        <div className="flex flex-wrap items-center gap-2.5 text-[9px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <i className="w-2 h-2 rounded-full bg-cyan-500" /> A base
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="w-2 h-2 rounded-full" style={{ backgroundColor: bColor }} /> B +50 %
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="w-2 h-2 rounded-full" style={{ backgroundColor: cColor }} /> C −35 %
          </span>
        </div>
      </div>
      <div className="overflow-x-auto rv-scroll">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="block w-full min-w-[340px] h-auto"
          role="img"
          aria-label="Curva caudal versus presión esperada con banda de incertidumbre y escenarios A, B y C"
        >
          <rect
            x={x(10)}
            y={pad.top}
            width={Math.max(2, x(standard === 'iso14520' ? 60 : 50) - x(10))}
            height={plotH}
            fill="currentColor"
            className="text-sky-500/6 dark:text-sky-400/8"
          />
          {xTicks.map((tick) => (
            <g key={`pt-x-${tick}`}>
              <line
                x1={x(tick)}
                y1={pad.top}
                x2={x(tick)}
                y2={pad.top + plotH}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-700"
                strokeDasharray={tick === 10 || tick === 50 || tick === 60 ? '0' : '3 4'}
                strokeOpacity={tick === 10 || tick === 50 || tick === 60 ? 0.9 : 0.55}
              />
              <text
                x={x(tick)}
                y={height - 14}
                textAnchor="middle"
                fontSize="9"
                fill="currentColor"
                className="text-slate-500 dark:text-slate-400 font-mono"
              >
                {tick}
              </text>
            </g>
          ))}
          {yTicks.map((tick) => (
            <g key={`pt-y-${tick}`}>
              <line
                x1={pad.left}
                y1={y(tick)}
                x2={pad.left + plotW}
                y2={y(tick)}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-700"
                strokeDasharray="3 4"
              />
              <text
                x={pad.left - 6}
                y={y(tick) + 3}
                textAnchor="end"
                fontSize="8.5"
                fill="currentColor"
                className="text-slate-500 dark:text-slate-400 font-mono"
              >
                {tick}
              </text>
            </g>
          ))}

          <line
            x1={pad.left}
            y1={pad.top + plotH}
            x2={pad.left + plotW}
            y2={pad.top + plotH}
            stroke="currentColor"
            className="text-slate-400 dark:text-slate-500"
          />
          <line
            x1={pad.left}
            y1={pad.top}
            x2={pad.left}
            y2={pad.top + plotH}
            stroke="currentColor"
            className="text-slate-400 dark:text-slate-500"
          />

          <text
            x={pad.left + plotW / 2}
            y={height - 2}
            textAnchor="middle"
            fontSize="9"
            fill="currentColor"
            className="text-slate-500 dark:text-slate-400"
          >
            ΔP inducida (Pa)
          </text>
          <text
            x="12"
            y={pad.top + plotH / 2}
            textAnchor="middle"
            fontSize="9"
            fill="currentColor"
            className="text-slate-500 dark:text-slate-400"
            transform={`rotate(-90 12 ${pad.top + plotH / 2})`}
          >
            Caudal (m³/h)
          </text>

          {/* Línea de presión objetivo */}
          <line
            x1={x(target)}
            y1={pad.top}
            x2={x(target)}
            y2={pad.top + plotH}
            stroke="#6366f1"
            strokeWidth="1.1"
            strokeDasharray="4 3"
          />
          <text
            x={Math.min(pad.left + plotW - 4, x(target) + 4)}
            y={pad.top + 10}
            fontSize="8.2"
            fill="#4f46e5"
            className="font-mono font-bold"
          >
            ΔP {Math.round(targetPressurePa)} Pa
          </text>

          {/* Banda de incertidumbre alrededor del escenario A */}
          <path d={bandPath} fill="#06b6d4" fillOpacity="0.16" stroke="none" />
          <path
            d={linePath((pt) => pt.flowUpperM3h)}
            fill="none"
            stroke="#06b6d4"
            strokeOpacity="0.45"
            strokeWidth="1"
            strokeDasharray="2 3"
          />
          <path
            d={linePath((pt) => pt.flowLowerM3h)}
            fill="none"
            stroke="#06b6d4"
            strokeOpacity="0.45"
            strokeWidth="1"
            strokeDasharray="2 3"
          />

          {/* Escenarios comparables */}
          {scenarios.find((s) => s.id === 'C') && (
            <path
              d={linePath((pt) => pt.flowScenarioCM3h)}
              fill="none"
              stroke={cColor}
              strokeWidth="1.9"
              strokeDasharray="5 3"
            />
          )}
          {scenarios.find((s) => s.id === 'B') && (
            <path
              d={linePath((pt) => pt.flowScenarioBM3h)}
              fill="none"
              stroke={bColor}
              strokeWidth="1.9"
              strokeDasharray="6 3"
            />
          )}
          <path
            d={linePath((pt) => pt.flowExpectedM3h)}
            fill="none"
            stroke="#0891b2"
            strokeWidth="2.3"
          />
        </svg>
      </div>
      <div className="px-2.5 py-1 text-[9px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
        Escala log-log. La banda es una referencia educativa de incertidumbre de screening; no es un
        intervalo de confianza estadístico ni una curva medida.
      </div>
    </div>
  );
};
