import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Info,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  EnvironmentConfig,
  FanTestConfig,
  GasAgent,
  RoomConfig,
  RoomFeaturesConfig,
  RoomMetrics,
} from '../../types/rackvol';
import { fmtNum } from '../../utils/calculations';
import { copyToClipboard } from '../../utils/clipboard';
import { cn } from '../../utils/cn';
import { downloadTextFile } from '../../utils/fantestic';
import {
  buildPreTestAssessment,
  buildPreTestPlanText,
  preTestPlanFileName,
  PreTestCheckStatus,
  PreTestFeasibility,
  PreTestScenarioResult,
} from '../../utils/preTest';
import { PreTestCurveChart } from './Charts';

interface PreTestTabProps {
  room: RoomConfig;
  environment: EnvironmentConfig;
  metrics: RoomMetrics;
  gasAgent: GasAgent;
  fanTest: FanTestConfig;
  features: RoomFeaturesConfig;
  onCopied: (label: string, value: string) => void;
}

const FEASIBILITY_STYLES: Record<
  PreTestFeasibility,
  { badge: string; card: string; dot: string }
> = {
  holgura: {
    badge:
      'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700',
    card: 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20',
    dot: 'bg-emerald-500',
  },
  atencion: {
    badge:
      'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700',
    card: 'border-amber-200 dark:border-amber-800 bg-amber-50/55 dark:bg-amber-950/20',
    dot: 'bg-amber-500',
  },
  revisar: {
    badge:
      'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-700',
    card: 'border-rose-200 dark:border-rose-800 bg-rose-50/55 dark:bg-rose-950/20',
    dot: 'bg-rose-500',
  },
  'datos-insuficientes': {
    badge:
      'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600',
    card: 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40',
    dot: 'bg-slate-400',
  },
};

const CHECK_STYLES: Record<
  PreTestCheckStatus,
  { label: string; badge: string; icon: React.ReactNode }
> = {
  ok: {
    label: 'OK',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />,
  },
  warn: {
    label: 'Aviso',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
    icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />,
  },
  fail: {
    label: 'Revisar',
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200',
    icon: <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />,
  },
  pending: {
    label: 'Pendiente de campo',
    badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    icon: (
      <span
        aria-hidden="true"
        className="w-3.5 h-3.5 rounded-full border-2 border-slate-400 dark:border-slate-500 shrink-0"
      />
    ),
  },
};

const GROUP_LABELS: Record<'preparacion' | 'medicion' | 'riesgo', string> = {
  preparacion: 'Preparación',
  medicion: 'Medición',
  riesgo: 'Riesgo',
};

const ScenarioCard: React.FC<{ scenario: PreTestScenarioResult; requiredMin: number }> = ({
  scenario,
  requiredMin,
}) => {
  const styles = FEASIBILITY_STYLES[scenario.feasibility];
  return (
    <article
      aria-label={`Escenario ${scenario.label}`}
      className={cn('p-2.5 rounded-xl border space-y-1.5', styles.card)}
    >
      <div className="flex items-start justify-between gap-1.5">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-slate-900 dark:text-white leading-snug">
            {scenario.label}
          </div>
          <div className="text-[9px] text-slate-500 dark:text-slate-400 leading-snug">
            ×{fmtNum(scenario.elaFactor, 2)} sobre EqLA₁₀ base
          </div>
        </div>
        <span
          className={cn(
            'shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[8.5px] font-bold leading-none py-1',
            styles.badge
          )}
        >
          <i aria-hidden="true" className={cn('w-1.5 h-1.5 rounded-full', styles.dot)} />
          {scenario.feasibilityLabel}
        </span>
      </div>

      <p className="text-[9.5px] text-slate-600 dark:text-slate-300 leading-snug">
        {scenario.description}
      </p>

      <div className="grid grid-cols-2 gap-1 text-[9.5px]">
        <div className="rounded-md bg-white/70 dark:bg-slate-900/60 px-1.5 py-1 border border-slate-200/70 dark:border-slate-700/70">
          <div className="text-slate-500 dark:text-slate-400">EqLA₁₀</div>
          <div className="font-mono font-bold text-slate-900 dark:text-white">
            {fmtNum(scenario.ela10Cm2, 1)} cm²
          </div>
        </div>
        <div className="rounded-md bg-white/70 dark:bg-slate-900/60 px-1.5 py-1 border border-slate-200/70 dark:border-slate-700/70">
          <div className="text-slate-500 dark:text-slate-400">Hold estimado</div>
          <div
            className={cn(
              'font-mono font-bold',
              scenario.holdTimeMin === null
                ? 'text-slate-500'
                : scenario.holdMeetsTarget
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-700 dark:text-amber-300'
            )}
          >
            {scenario.holdTimeMin === null ? '—' : `${fmtNum(scenario.holdTimeMin, 1)} min`}
            <span className="ml-1 font-normal text-[8.5px] text-slate-500 dark:text-slate-400">
              / {fmtNum(requiredMin, 0)} min
            </span>
          </div>
        </div>
        <div className="rounded-md bg-white/70 dark:bg-slate-900/60 px-1.5 py-1 border border-slate-200/70 dark:border-slate-700/70">
          <div className="text-slate-500 dark:text-slate-400">Pico / límite</div>
          <div
            className={cn(
              'font-mono font-bold',
              scenario.structuralOk
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-700 dark:text-rose-300'
            )}
          >
            {fmtNum(scenario.venting.peakPressurePa, 0)} / {fmtNum(scenario.venting.enclosureLimitPa, 0)} Pa
          </div>
        </div>
        <div className="rounded-md bg-white/70 dark:bg-slate-900/60 px-1.5 py-1 border border-slate-200/70 dark:border-slate-700/70">
          <div className="text-slate-500 dark:text-slate-400">PRV inst. / req.</div>
          <div className="font-mono font-bold text-slate-900 dark:text-white">
            {fmtNum(scenario.installedPrvAreaCm2, 0)} / {fmtNum(scenario.venting.requiredVentArea125Cm2, 0)} cm²
          </div>
        </div>
      </div>

      <div className="text-[9px] text-slate-600 dark:text-slate-300 leading-snug">
        Caudal a {fmtNum(scenario.airflowTargetM3h, 1)} m³/h en ΔP objetivo · k₁={fmtNum(scenario.k1, 2)} · n={fmtNum(scenario.exponent, 3)}.
      </div>
      <div className="text-[9.5px] font-semibold text-slate-700 dark:text-slate-200 leading-snug">
        {scenario.summary}
      </div>
      {scenario.riskNotes.length > 0 && (
        <ul className="text-[9px] text-slate-600 dark:text-slate-300 leading-snug list-disc pl-3.5 space-y-0.5">
          {scenario.riskNotes.slice(0, 2).map((note) => (
            <li key={note} className="break-words">
              {note}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
};

export const PreTestTab: React.FC<PreTestTabProps> = ({
  room,
  environment,
  metrics,
  gasAgent,
  fanTest,
  features,
  onCopied,
}) => {
  const input = useMemo(
    () => ({ room, environment, metrics, gasAgent, fanTest, features }),
    [room, environment, metrics, gasAgent, fanTest, features]
  );
  const assessment = useMemo(() => buildPreTestAssessment(input), [input]);
  const planText = useMemo(
    () => buildPreTestPlanText(input, assessment),
    [input, assessment]
  );
  const base = assessment.scenarios[0];
  const baseStyles = FEASIBILITY_STYLES[base.feasibility];

  const handleCopyPlan = async () => {
    const ok = await copyToClipboard(planText);
    if (ok) onCopied('Plan de pre-ensayo', 'portapapeles');
  };

  return (
    <section aria-label="Pre-ensayo de screening" className="space-y-3">
      <div className="flex items-start gap-2 p-2.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-[10px] text-sky-900 dark:text-sky-200 leading-snug">
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          <strong>Pre-ensayo de screening:</strong> compara escenarios A/B/C, estima la curva Q–ΔP
          esperada con banda de incertidumbre y genera un plan de medición. No etiqueta PASS/FAIL,
          no fabrica lecturas de campo ni archivos <span className="font-mono">.fxml</span>; el ensayo
          final se valida en FanTestic Integrity y con el AHJ.
        </p>
      </div>

      {/* Resumen de viabilidad base */}
      <div
        aria-labelledby="pretest-base-heading"
        className={cn('p-3 rounded-xl border space-y-2', baseStyles.card)}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3
              id="pretest-base-heading"
              className="text-xs font-bold text-slate-900 dark:text-white"
            >
              Viabilidad de screening · escenario A (base)
            </h3>
            <p className="text-[10px] text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
              {assessment.dataSourceLabel}. Banda de incertidumbre ±{Math.round(assessment.uncertaintyPct * 100)} % (referencia educativa, no estadística).
            </p>
          </div>
          <span
            className={cn(
              'shrink-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-[10px] font-bold',
              baseStyles.badge
            )}
          >
            <i aria-hidden="true" className={cn('w-1.5 h-1.5 rounded-full', baseStyles.dot)} />
            {base.feasibilityLabel}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          <div className="rounded-lg bg-white/75 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 px-2 py-1.5">
            <div className="text-[9px] text-slate-500 dark:text-slate-400">EqLA₁₀ esperada</div>
            <div className="font-mono text-xs font-bold text-slate-900 dark:text-white">
              {fmtNum(assessment.baseEla10Cm2, 1)} cm²
            </div>
          </div>
          <div className="rounded-lg bg-white/75 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 px-2 py-1.5">
            <div className="text-[9px] text-slate-500 dark:text-slate-400">Hold vs. meta</div>
            <div className="font-mono text-xs font-bold text-slate-900 dark:text-white">
              {base.holdTimeMin === null ? '—' : `${fmtNum(base.holdTimeMin, 1)} min`}
              <span className="font-normal text-[9px] text-slate-500 dark:text-slate-400">
                {' '}/ {fmtNum(assessment.requiredHoldTimeMin, 0)} min
              </span>
            </div>
          </div>
          <div className="rounded-lg bg-white/75 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 px-2 py-1.5">
            <div className="text-[9px] text-slate-500 dark:text-slate-400">EqLA₁₀ máx. admisible</div>
            <div className="font-mono text-xs font-bold text-slate-900 dark:text-white">
              {base.maxAllowableEla10Cm2 === null ? '—' : `${base.maxAllowableEla10Cm2} cm²`}
            </div>
          </div>
          <div className="rounded-lg bg-white/75 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70 px-2 py-1.5">
            <div className="text-[9px] text-slate-500 dark:text-slate-400">Protocolo</div>
            <div className="font-mono text-xs font-bold text-slate-900 dark:text-white">
              {assessment.protocolLabel}
            </div>
          </div>
        </div>
        <p className="text-[10px] text-slate-700 dark:text-slate-200 leading-snug">
          {base.summary} {assessment.risks.length > 0
            ? `Hay ${assessment.risks.length} punto(s) de atención en la checklist y riesgos.`
            : 'La checklist no marca riesgos destacados con los datos actuales.'}
        </p>
      </div>

      {/* Escenarios comparables A/B/C */}
      <div className="space-y-1.5" aria-labelledby="pretest-scenarios-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <h3
            id="pretest-scenarios-heading"
            className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300"
          >
            Escenarios comparables A / B / C
          </h3>
          <span className="text-[9.5px] text-slate-500 dark:text-slate-400">
            Mismo recinto y agente; varía la fuga de envolvente
          </span>
        </div>
        <div className="grid grid-cols-1 min-[620px]:grid-cols-3 gap-2">
          {assessment.scenarios.map((scenario) => (
            <ScenarioCard
              key={scenario.id}
              scenario={scenario}
              requiredMin={assessment.requiredHoldTimeMin}
            />
          ))}
        </div>
      </div>

      {/* Curva Q–ΔP esperada con banda */}
      <PreTestCurveChart
        points={assessment.curve}
        scenarios={assessment.scenarios}
        uncertaintyPct={assessment.uncertaintyPct}
        targetPressurePa={assessment.targetPressurePa}
        standard={fanTest.standard}
      />

      {/* Alternativa textual accesible de la curva */}
      <details className="rounded-xl bg-white dark:bg-slate-800/55 border border-slate-200 dark:border-slate-700">
        <summary className="cursor-pointer select-none px-2.5 py-2 text-[10.5px] font-bold text-slate-700 dark:text-slate-200 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60">
          Ver tabla numérica de la curva Q–ΔP ({assessment.curve.length} puntos)
        </summary>
        <div className="overflow-x-auto rv-scroll max-h-56 border-t border-slate-200 dark:border-slate-700">
          <table className="w-full text-[9.5px] text-right border-collapse">
            <caption className="sr-only">
              Caudal esperado y banda de incertidumbre para los escenarios A, B y C en función de la
              presión diferencial
            </caption>
            <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <th scope="col" className="px-2 py-1 text-left font-bold">ΔP (Pa)</th>
                <th scope="col" className="px-2 py-1 font-bold">A (m³/h)</th>
                <th scope="col" className="px-2 py-1 font-bold">Banda inf.</th>
                <th scope="col" className="px-2 py-1 font-bold">Banda sup.</th>
                <th scope="col" className="px-2 py-1 font-bold">B +50 %</th>
                <th scope="col" className="px-2 py-1 font-bold">C −35 %</th>
              </tr>
            </thead>
            <tbody className="font-mono text-slate-700 dark:text-slate-200">
              {assessment.curve.map((pt) => (
                <tr
                  key={pt.pressurePa}
                  className="border-t border-slate-100 dark:border-slate-700/70"
                >
                  <th scope="row" className="px-2 py-0.5 text-left font-mono font-semibold">
                    {fmtNum(pt.pressurePa, 1)}
                  </th>
                  <td className="px-2 py-0.5">{fmtNum(pt.flowExpectedM3h, 2)}</td>
                  <td className="px-2 py-0.5">{fmtNum(pt.flowLowerM3h, 2)}</td>
                  <td className="px-2 py-0.5">{fmtNum(pt.flowUpperM3h, 2)}</td>
                  <td className="px-2 py-0.5">{fmtNum(pt.flowScenarioBM3h, 2)}</td>
                  <td className="px-2 py-0.5">{fmtNum(pt.flowScenarioCM3h, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      {/* Checklist preparación y riesgos */}
      <div
        aria-labelledby="pretest-checklist-heading"
        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            id="pretest-checklist-heading"
            className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5"
          >
            <ClipboardList
              className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400"
              aria-hidden="true"
            />
            Checklist de preparación y riesgos
          </h3>
          <div className="flex flex-wrap items-center gap-1 text-[9px] font-bold">
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              {assessment.checklistSummary.ok} OK
            </span>
            <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
              {assessment.checklistSummary.warn} avisos
            </span>
            <span className="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
              {assessment.checklistSummary.fail} por revisar
            </span>
            <span className="px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200">
              {assessment.checklistSummary.pending} pendientes de campo
            </span>
          </div>
        </div>
        <ul aria-label="Checklist de preparación y riesgos" className="space-y-1">
          {assessment.checklist.map((item) => {
            const style = CHECK_STYLES[item.status];
            return (
              <li
                key={item.id}
                className="flex items-start gap-2 rounded-lg bg-white/75 dark:bg-slate-900/55 border border-slate-200/70 dark:border-slate-700/70 px-2 py-1.5"
              >
                <span className="mt-0.5" aria-hidden="true">
                  {style.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10.5px] font-bold text-slate-900 dark:text-white">
                      {item.label}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wide bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {GROUP_LABELS[item.group]}
                    </span>
                    <span className={cn('px-1.5 py-0.5 rounded text-[8px] font-bold', style.badge)}>
                      {style.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[9.5px] text-slate-600 dark:text-slate-300 leading-snug break-words">
                    {item.detail}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Riesgos y puntos de atención */}
      {assessment.risks.length > 0 && (
        <div
          role="region"
          aria-labelledby="pretest-risks-heading"
          className="p-2.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800 space-y-1.5"
        >
          <h3
            id="pretest-risks-heading"
            className="text-xs font-bold text-amber-950 dark:text-amber-200 inline-flex items-center gap-1.5"
          >
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
            Riesgos y puntos de atención
          </h3>
          <ul className="list-disc pl-4 space-y-1 text-[10px] text-amber-950/90 dark:text-amber-100/90 leading-snug">
            {assessment.risks.map((risk) => (
              <li key={risk} className="break-words">
                {risk}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Plan de medición exportable */}
      <div
        aria-labelledby="pretest-plan-heading"
        className="p-2.5 rounded-xl bg-white dark:bg-slate-800/55 border border-slate-200 dark:border-slate-700 space-y-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3
              id="pretest-plan-heading"
              className="text-xs font-bold text-slate-900 dark:text-white"
            >
              Plan de medición exportable
            </h3>
            <p className="text-[9.5px] text-slate-500 dark:text-slate-400 leading-snug">
              Incluye escenarios, checklist y pasos de ensayo. También se integra en el informe HTML y en la guía/JSON de traspaso FanTestic.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopyPlan()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10.5px] font-bold bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copiar plan
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  preTestPlanFileName(room.name),
                  planText,
                  'text/plain;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10.5px] font-semibold bg-sky-600 hover:bg-sky-700 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Descargar .txt
            </button>
          </div>
        </div>
        <pre
          tabIndex={0}
          role="region"
          aria-label="Plan de medición en texto plano"
          className="max-h-56 overflow-y-auto rv-scroll rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 p-2 text-[9.5px] leading-relaxed font-mono text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60"
        >
          {planText}
        </pre>
      </div>
    </section>
  );
};
