import React, { useState } from 'react';
import {
  AGENT_CATEGORY_META,
  AgentCategory,
  CYLINDER_SPECS,
  CylinderSpecId,
  EnvironmentConfig,
  FanTestConfig,
  GAS_AGENTS,
  GasAgent,
  getGasAgentSpec,
  RoomConfig,
  RoomMetrics,
} from '../../types/rackvol';
import { fmtNum, roundTo } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import { computeFanTestResults, computeGasSizing } from '../../utils/physics';
import { CopyButton } from '../CopyButton';

const CYL_KEYS: CylinderSpecId[] = ['80L-200', '80L-300', '140L-300'];

interface AgentsTabProps {
  room: RoomConfig;
  environment: EnvironmentConfig;
  metrics: RoomMetrics;
  gasAgent: GasAgent;
  fanTest: FanTestConfig;
  onChangeAgent: (agent: GasAgent) => void;
  onChangeFanTest: (next: FanTestConfig) => void;
  onCopied: (label: string, value: string) => void;
}

export const AgentsTab: React.FC<AgentsTabProps> = ({
  room,
  environment,
  metrics,
  gasAgent,
  fanTest,
  onChangeAgent,
  onChangeFanTest,
  onCopied,
}) => {
  const [agentFilter, setAgentFilter] = useState<'all' | AgentCategory>('all');
  const [showCompare, setShowCompare] = useState(false);

  const activeSpec = getGasAgentSpec(gasAgent);
  const sizing = computeGasSizing(metrics, environment, fanTest, gasAgent);
  const filteredAgents =
    agentFilter === 'all' ? GAS_AGENTS : GAS_AGENTS.filter((a) => a.category === agentFilter);
  const inertCount = GAS_AGENTS.filter((a) => a.category === 'inert').length;
  const haloCount = GAS_AGENTS.filter((a) => a.category === 'halocarbon').length;

  const handleSelectAgent = (id: GasAgent) => {
    const spec = getGasAgentSpec(id);
    onChangeAgent(id);
    onChangeFanTest({
      ...fanTest,
      designConcPct: spec.typicalConcPct,
      initialConcPct: roundTo(spec.typicalConcPct, 1),
      minimumHoldConcPct: roundTo(spec.typicalConcPct * 0.85, 2),
      dischargeTimeSec: spec.defaultDischargeSec,
    });
  };

  return (
    <div className="space-y-3">
      {/* Filtro por familia + botón matriz comparativa */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
          {[
            { id: 'all' as const, label: `Todos (${GAS_AGENTS.length})` },
            { id: 'inert' as const, label: `Inertes (${inertCount})` },
            { id: 'halocarbon' as const, label: `Halocarbonos (${haloCount})` },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setAgentFilter(opt.id)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap',
                agentFilter === opt.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setShowCompare((v) => !v)}
          className={cn(
            'px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors',
            showCompare
              ? 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 border-slate-900 dark:border-sky-400'
              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
          )}
        >
          {showCompare ? 'Ver tarjetas' : 'Comparar los 10 agentes'}
        </button>
      </div>

      {/* Tabla comparativa de los 10 agentes para esta sala */}
      {showCompare ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div className="overflow-x-auto rv-scroll max-h-[345px]">
            <table className="w-full min-w-[540px] text-[10.5px]">
              <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="px-2.5 py-2 text-left font-bold">Agente</th>
                  <th className="px-2 py-2 text-left font-bold">Tipo</th>
                  <th className="px-2 py-2 text-right font-bold">Conc.</th>
                  <th className="px-2 py-2 text-right font-bold">Cantidad est.</th>
                  <th className="px-2 py-2 text-right font-bold">ρ rel.</th>
                  <th className="px-2 py-2 text-right font-bold">GWP</th>
                  <th className="px-2 py-2 text-right font-bold">HT~</th>
                </tr>
              </thead>
              <tbody>
                {filteredAgents.map((a) => {
                  const sampleFt: FanTestConfig = {
                    ...fanTest,
                    designConcPct: a.typicalConcPct,
                    initialConcPct: a.typicalConcPct,
                    minimumHoldConcPct: a.typicalConcPct * 0.85,
                    dischargeTimeSec: a.defaultDischargeSec,
                  };
                  const s = computeGasSizing(metrics, environment, sampleFt, a.id);
                  const r = computeFanTestResults(room, metrics, environment, sampleFt, a.id);
                  const selected = a.id === gasAgent;
                  return (
                    <tr
                      key={a.id}
                      onClick={() => handleSelectAgent(a.id)}
                      className={cn(
                        'border-t border-slate-100 dark:border-slate-800 cursor-pointer transition-colors',
                        selected
                          ? 'bg-sky-50 dark:bg-sky-950/50'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      )}
                    >
                      <td className="px-2.5 py-1.5 font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        <span
                          className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                          style={{ backgroundColor: a.accentColor }}
                        />
                        {a.id}
                      </td>
                      <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">
                        {AGENT_CATEGORY_META[a.category].short}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                        {fmtNum(a.typicalConcPct, 1)}%
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {s.category === 'inert'
                          ? `${fmtNum(s.agentNm3 ?? 0, 1)} Nm³ (${s.cylindersNeeded ?? 0}u)`
                          : `${fmtNum(s.agentMassKg ?? 0, 1)} kg`}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                        {fmtNum(a.relativeDensity, 2)}×
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                        {a.gwp}
                      </td>
                      <td
                        className={cn(
                          'px-2 py-1.5 text-right font-mono font-bold tabular-nums',
                          r.aboveReferenceTime
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        )}
                      >
                        {r.estimatedHoldTimeMin === null ? '—' : `${fmtNum(r.estimatedHoldTimeMin, 1)}m`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-3 py-1.5 text-[9.5px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-200 dark:border-slate-700">
            Haz clic en cualquier fila para cargar ese agente en el simulador. Comparación bajo V = {fmtNum(fanTest.useProtectedVolume ? metrics.protectedNetVolume : metrics.netVolume)} m³ y modelo "{fanTest.holdModel}".
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[260px] overflow-y-auto rv-scroll pr-0.5">
          {filteredAgents.map((a) => {
            const active = a.id === gasAgent;
            const isHalo = a.category === 'halocarbon';
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => handleSelectAgent(a.id)}
                className={cn(
                  'p-2.5 rounded-xl border text-left transition-all',
                  active
                    ? 'bg-sky-50/85 dark:bg-sky-950/50 border-sky-500 ring-1 ring-sky-500/40'
                    : 'bg-white dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: a.accentColor }}
                    />
                    <span className="font-mono text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white truncate">
                      {a.id}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={cn(
                        'text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded',
                        isHalo
                          ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300'
                          : 'bg-sky-100 dark:bg-sky-950/80 text-sky-800 dark:text-sky-300'
                      )}
                    >
                      {AGENT_CATEGORY_META[a.category].short}
                    </span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                      {a.note}
                    </span>
                  </div>
                </div>
                <div className="text-[10.5px] font-mono text-sky-700 dark:text-sky-300 mt-0.5 truncate">
                  {a.composition}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[9.5px] font-mono text-slate-500 dark:text-slate-400">
                  <span>ρ rel. {fmtNum(a.relativeDensity, 2)}×</span>
                  <span>GWP {a.gwp}</span>
                  {a.odp > 0 && (
                    <span className="text-rose-600 dark:text-rose-400 font-bold">ODP {a.odp}</span>
                  )}
                  <span>{a.defaultDischargeSec} s</span>
                </div>
                <p className="text-[10.5px] text-slate-600 dark:text-slate-400 leading-snug mt-1">
                  {a.summary}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* Concentración y parámetros físicos por familia */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
          <div className="flex justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Concentración de diseño (%)
            </span>
            <span className="font-mono font-bold text-sky-700 dark:text-sky-300">
              {fmtNum(sizing.concPct, 1)}%
            </span>
          </div>
          <input
            type="range"
            className="rv-range"
            min={activeSpec.minConcPct}
            max={activeSpec.maxConcPct}
            step={0.1}
            value={sizing.concPct}
            onChange={(e) => {
              const designConcPct = Number(e.target.value);
              onChangeFanTest({
                ...fanTest,
                designConcPct,
                initialConcPct: roundTo(designConcPct, 1),
                minimumHoldConcPct: roundTo(designConcPct * 0.85, 2),
              });
            }}
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
            <span>Mín: {activeSpec.minConcPct}%</span>
            <span>NOAEL: {activeSpec.noaelPct}%</span>
            <span>
              LOAEL:{' '}
              {activeSpec.loaelIsGreaterThan ? `>${activeSpec.loaelPct}%` : `${activeSpec.loaelPct}%`}
            </span>
          </div>

          {activeSpec.category === 'halocarbon' && activeSpec.classAConcPct && (
            <div className="grid grid-cols-3 gap-1 pt-0.5">
              {[
                { label: 'Clase A', value: activeSpec.classAConcPct },
                { label: 'Clase B', value: activeSpec.classBConcPct ?? activeSpec.classAConcPct },
                { label: 'Clase C', value: activeSpec.classCConcPct ?? activeSpec.classAConcPct },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    onChangeFanTest({
                      ...fanTest,
                      designConcPct: preset.value,
                      initialConcPct: roundTo(preset.value, 1),
                      minimumHoldConcPct: roundTo(preset.value * 0.85, 2),
                    })
                  }
                  className={cn(
                    'py-1 px-1.5 rounded-md text-[10px] font-semibold border transition-colors',
                    Math.abs(sizing.concPct - preset.value) < 0.08
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                  )}
                >
                  {preset.label} ({fmtNum(preset.value, 1)}%)
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              Inicial postdescarga (%)
              <input
                type="number"
                min={1}
                max={80}
                step={0.1}
                value={fanTest.initialConcPct}
                onChange={(e) =>
                  onChangeFanTest({ ...fanTest, initialConcPct: Number(e.target.value) })
                }
                className="mt-1 w-full h-7 px-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-[10px]"
              />
            </label>
            <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
              Umbral mínimo hold (%)
              <input
                type="number"
                min={0.5}
                max={80}
                step={0.1}
                value={fanTest.minimumHoldConcPct}
                onChange={(e) =>
                  onChangeFanTest({ ...fanTest, minimumHoldConcPct: Number(e.target.value) })
                }
                className="mt-1 w-full h-7 px-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-[10px]"
              />
            </label>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
          {activeSpec.category === 'inert' ? (
            <>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Cilindro de gas inerte
              </span>
              <div className="grid grid-cols-3 gap-1">
                {CYL_KEYS.map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => onChangeFanTest({ ...fanTest, cylinderSpec: cid })}
                    className={cn(
                      'py-1.5 px-1 rounded-lg text-[10.5px] font-semibold border transition-colors',
                      fanTest.cylinderSpec === cid
                        ? 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 border-slate-900 dark:border-sky-400'
                        : 'bg-white dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    )}
                  >
                    {CYLINDER_SPECS[cid].label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Vapor específico S(T) · {activeSpec.standardRef}
              </span>
              <div className="px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 font-mono text-[10.5px] text-slate-800 dark:text-slate-200">
                S = {activeSpec.vaporK1} + {activeSpec.vaporK2} × {fmtNum(environment.tempCurrent, 1)} °C ={' '}
                <strong className="text-emerald-700 dark:text-emerald-300">
                  {fmtNum(sizing.specificVolumeM3Kg ?? 0, 4)} m³/kg
                </strong>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                Fórmula NFPA 2001 / ISO 14520: W = (V / S) × C/(100−C) × ACF. Carga real según listado UL/FM del fabricante.
              </p>
            </div>
          )}

          <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={fanTest.useProtectedVolume}
              onChange={(e) =>
                onChangeFanTest({ ...fanTest, useProtectedVolume: e.target.checked })
              }
              className="w-3.5 h-3.5 accent-emerald-600 rounded"
            />
            <span>Calcular sobre Volumen neto protegido ({fmtNum(metrics.protectedNetVolume)} m³)</span>
          </label>

          <div className="text-[10px] text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-700 pt-1.5">
            {AGENT_CATEGORY_META[activeSpec.category].ventingNote}
          </div>
        </div>
      </div>

      {/* Resultados de dimensionamiento */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {(sizing.category === 'inert'
          ? [
              { label: 'Volumen base', val: fmtNum(sizing.volumeUsedM3), unit: 'm³' },
              { label: 'Gas libre (est.)', val: fmtNum(sizing.agentNm3 ?? 0, 1), unit: 'Nm³' },
              { label: 'Cilindros est.', val: String(sizing.cylindersNeeded ?? 0), unit: 'u' },
              { label: 'O₂ residual est.', val: fmtNum(sizing.residualO2Pct, 1), unit: '%' },
            ]
          : [
              { label: 'Volumen base', val: fmtNum(sizing.volumeUsedM3), unit: 'm³' },
              { label: 'Masa agente (est.)', val: fmtNum(sizing.agentMassKg ?? 0, 1), unit: 'kg' },
              { label: 'Carga específica', val: fmtNum(sizing.massPerM3Kg ?? 0, 3), unit: 'kg/m³' },
              { label: 'Vol. líquido (~20°C)', val: fmtNum(sizing.liquidLitersApprox ?? 0, 1), unit: 'L' },
            ]
        ).map((card) => (
          <div
            key={card.label}
            className="flex items-center justify-between gap-1.5 px-3 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-950 text-white border border-slate-700/80"
          >
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400 truncate">{card.label}</div>
              <div className="font-mono text-base font-bold text-sky-300 tabular-nums">
                {card.val}{' '}
                <span className="text-[10px] font-sans font-normal text-slate-400">
                  {card.unit}
                </span>
              </div>
            </div>
            <CopyButton
              value={card.val}
              label={`${card.label} (${card.unit})`}
              onCopied={onCopied}
              className="w-6.5 h-6.5 text-slate-400 hover:text-white hover:bg-white/10"
            />
          </div>
        ))}
      </div>

      {/* Nota toxicológica / ambiental */}
      <div
        className={cn(
          'p-3 rounded-xl border text-[11px] leading-relaxed space-y-1',
          sizing.safetyBand === 'critical'
            ? 'bg-red-50/85 dark:bg-red-950/40 border-red-300 dark:border-red-800 text-red-950 dark:text-red-200'
            : sizing.safetyBand === 'caution'
              ? 'bg-amber-50/85 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200'
              : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-950 dark:text-emerald-200'
        )}
      >
        <div>
          <strong>
            {gasAgent} ({activeSpec.note}) · {activeSpec.standardRef}:
          </strong>{' '}
          {activeSpec.useCase}. <strong>GWP = {activeSpec.gwp}</strong> ·{' '}
          <strong>ODP = {activeSpec.odp}</strong> ·{' '}
          <strong>PM = {activeSpec.molecularWeight}</strong> g/mol.
          {sizing.co2PostPct > 0 && (
            <>
              {' '}
              CO₂ post-descarga est.:{' '}
              <strong className="font-mono">{fmtNum(sizing.co2PostPct, 1)}%</strong>.
            </>
          )}
        </div>
        {sizing.safetyBand === 'caution' && (
          <div>
            <strong>Precaución toxicológica/ocupación:</strong> La concentración ({fmtNum(sizing.concPct, 1)}%) supera el NOAEL ({activeSpec.noaelPct}%). Limitar exposición humana conforme a norma.
          </div>
        )}
        {sizing.safetyBand === 'critical' && (
          <div>
            <strong>Atención: supera LOAEL ({activeSpec.loaelPct}%).</strong> No permitido en espacios normalmente ocupados sin evacuación estricta.
          </div>
        )}
        {activeSpec.legacyNote && <div className="opacity-90">{activeSpec.legacyNote}</div>}
      </div>
    </div>
  );
};
