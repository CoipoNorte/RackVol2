import React, { useState } from 'react';
import { Check, ClipboardCheck, RotateCcw, Search } from 'lucide-react';
import { FanTestConfig, INTEGRITY_STANDARD_META } from '../../types/rackvol';
import { fmtNum } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import {
  analyzeGuided,
  baselineStats,
  checkFinding,
  createGuidedSession,
  getGuidedFault,
  GUIDED_CHECKS,
  GUIDED_FAULTS,
  guidedBaseline,
  GuidedFaultId,
  guidedPlan,
  GuidedSession,
  loadGuidedProgress,
  saveGuidedProgress,
} from '../../utils/guidedTest';
import { FanTestResults } from '../../utils/physics';
import { LeakCurveChart } from './Charts';

export interface GuidedTestTabProps {
  roomName: string;
  fanTest: FanTestConfig;
  ftRes: FanTestResults;
  session: GuidedSession | null;
  onChangeSession: (next: GuidedSession) => void;
  /** Retención de la app para una curva dada (min). */
  estimateHold: (k: number, n: number) => number | null;
}

const panel =
  'p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2';
const heading = 'text-xs font-bold text-slate-900 dark:text-white';
const body = 'text-[11.5px] leading-snug text-slate-700 dark:text-slate-200';
const primary =
  'px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:opacity-90';
const secondary =
  'px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-400';

/** Con más errores no cuenta como resuelta: probar todas las opciones no es diagnosticar. */
const MAX_WRONG = 1;

const STATUS = {
  ok: ['en rango', 'text-emerald-700 dark:text-emerald-300'],
  warn: ['atención', 'text-amber-700 dark:text-amber-300'],
  fail: ['fuera de rango', 'text-rose-700 dark:text-rose-300'],
  pending: ['falta medir', 'text-slate-500 dark:text-slate-400'],
} as const;

const BaselineChart: React.FC<{ samples: number[]; limitPa: number }> = ({ samples, limitPa }) => {
  const [W, H, left] = [420, 110, 34];
  const max = Math.max(limitPa * 1.4, ...samples.map((v) => Math.abs(v) * 1.1));
  const x = (i: number) => left + (i / (samples.length - 1)) * (W - left - 8);
  const y = (v: number) => H / 2 - (v / max) * (H / 2 - 10);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Presión durante 30 segundos con el ventilador tapado">
      <rect x={left} width={W - left - 8} y={y(limitPa)} height={y(-limitPa) - y(limitPa)} fill="#059669" fillOpacity={0.12} />
      {[limitPa, 0, -limitPa].map((v) => (
        <g key={v}>
          <line x1={left} x2={W - 8} y1={y(v)} y2={y(v)} stroke="#94a3b8" strokeOpacity={0.5} strokeDasharray={v ? '4 3' : undefined} />
          <text x={left - 5} y={y(v) + 3} textAnchor="end" fontSize={9} className="fill-slate-600 dark:fill-slate-300">
            {fmtNum(v, 0)} Pa
          </text>
        </g>
      ))}
      <polyline points={samples.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke="#0284c7" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
};

export const GuidedTestTab: React.FC<GuidedTestTabProps> = ({
  roomName,
  fanTest,
  ftRes,
  session,
  onChangeSession,
  estimateHold,
}) => {
  const [solved, setSolved] = useState<GuidedFaultId[]>(loadGuidedProgress);

  const start = () =>
    onChangeSession(
      createGuidedSession({
        seed: Math.floor(Math.random() * 4294967296),
        roomName,
        standard: fanTest.standard,
        coefficientM3hPerPaN: ftRes.flowCoefficientM3hPerPaN,
        exponent: ftRes.leakExponent,
        elaCm2: ftRes.elaCm2,
        solved,
        previous: session?.faultId,
      })
    );

  const progress = (
    <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
      Situaciones resueltas: {solved.length} de {GUIDED_FAULTS.length}
    </span>
  );

  if (!session) {
    return (
      <section className={panel} aria-label="Ensayo guiado">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={heading}>Haz el ensayo y descubre qué anda mal</h3>
          {progress}
        </div>
        <p className={body}>
          Vas a ensayar «{roomName}» paso a paso: línea base, lecturas en ambos sentidos y diagnóstico.
          Puede haber una falla escondida, o ninguna. Mira primero los datos y después elige qué revisar en terreno.
        </p>
        <button type="button" className={primary} onClick={start}>
          Empezar ensayo
        </button>
        <p className="text-[10px] text-slate-500 dark:text-slate-400">
          Las lecturas son simuladas y no se guardan en tu proyecto.
        </p>
      </section>
    );
  }

  const patch = (next: Partial<GuidedSession>) => onChangeSession({ ...session, ...next });
  const plan = guidedPlan(session.standard);
  const next = plan[session.measured];
  const complete = !next;
  const closed = session.outcome !== 'open';
  const samples = guidedBaseline(session);
  const stats = baselineStats(samples);
  const limitPa = INTEGRITY_STANDARD_META[session.standard].baselineLimitPa;
  const { readings, analysis } = analyzeGuided(session, fanTest);
  const last = readings[readings.length - 1];
  const fault = getGuidedFault(session.faultId);
  const lastWrong = session.wrongGuesses[session.wrongGuesses.length - 1];

  const guess = (id: GuidedFaultId) => {
    if (id !== session.faultId) {
      patch({ wrongGuesses: [...session.wrongGuesses, id] });
      return;
    }
    patch({ outcome: 'solved' });
    if (session.wrongGuesses.length <= MAX_WRONG && !solved.includes(id)) {
      const nextSolved = [...solved, id];
      setSolved(nextSolved);
      saveGuidedProgress(nextSolved);
    }
  };

  const repeated = closed ? analyzeGuided(session, fanTest, 'none', plan.length).analysis : null;
  const holdOf = (a: typeof analysis) => {
    const minutes =
      a.averageCoefficientM3hPerPaN && a.averageExponent
        ? estimateHold(a.averageCoefficientM3hPerPaN, a.averageExponent)
        : null;
    return minutes === null ? '—' : minutes >= 240 ? '240 min o más' : `${fmtNum(minutes, 1)} min`;
  };
  const areaOf = (a: typeof analysis) =>
    a.averageEla10Cm2 === null ? '—' : `${fmtNum(a.averageEla10Cm2, 0)} cm²`;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={body}>
          <b>{session.roomName}</b> · fuga esperada cerca de {fmtNum(session.expectedElaCm2, 0)} cm²
        </span>
        <span className="flex items-center gap-3">
          {progress}
          <button type="button" onClick={start} className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-sky-700 dark:text-sky-300 hover:underline">
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Otro ensayo
          </button>
        </span>
      </div>

      <section className={panel} aria-label="Paso 1, línea base">
        <h3 className={heading}>1. Línea base, con el ventilador tapado</h3>
        {session.baselineDone ? (
          <>
            <div className="max-w-lg">
              <BaselineChart samples={samples} limitPa={limitPa} />
            </div>
            <p className={body}>
              Promedio <b>{fmtNum(stats.mean, 1)} Pa</b>, entre {fmtNum(stats.min, 1)} y {fmtNum(stats.max, 1)} Pa.
              La franja verde es el límite de referencia (±{fmtNum(limitPa, 0)} Pa).
            </p>
          </>
        ) : (
          <>
            <p className={body}>
              Antes de encender el ventilador, mide 30 segundos la presión que la sala tiene por sí sola. Lo ideal es que sea baja y pareja.
            </p>
            <button type="button" className={primary} onClick={() => patch({ baselineDone: true })}>
              Medir línea base
            </button>
          </>
        )}
      </section>

      {session.baselineDone && (
        <section className={panel} aria-label="Paso 2, lecturas">
          <h3 className={heading}>
            2. Lecturas con el ventilador ({session.measured} de {plan.length})
          </h3>
          {session.measured === 0 && (
            <p className={body}>
              Son cinco puntos por sentido: con solo dos, cualquier curva calza perfecto y no verías si los datos están dispersos.
            </p>
          )}
          {!complete && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={primary} onClick={() => patch({ measured: session.measured + 1 })}>
                {next.direction === 'pressurize' ? 'Presurizar' : 'Despresurizar'} a {fmtNum(next.targetPa, next.targetPa % 1 ? 1 : 0)} Pa
              </button>
              <button type="button" className={secondary} onClick={() => patch({ measured: plan.length })}>
                Tomar las que faltan
              </button>
            </div>
          )}
          {last && (
            <p className={body} role="status">
              Última lectura: {last.direction === 'pressurize' ? 'presurizando' : 'despresurizando'}, {fmtNum(last.inducedPressurePa, 1)} Pa y{' '}
              <b>{fmtNum(last.flowM3h, 0)} m³/h</b>.
            </p>
          )}
          {last && (
            <LeakCurveChart
              readings={readings}
              pressFit={analysis.pressurize}
              depressFit={analysis.depressurize}
              standard={session.standard}
            />
          )}
          {complete && (
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {[
                {
                  id: 'area',
                  label: 'Área medida',
                  value: areaOf(analysis),
                  note: `esperada: ${fmtNum(session.expectedElaCm2, 0)} cm²`,
                  tone: 'text-slate-600 dark:text-slate-300',
                },
                ...analysis.qaChecks
                  .filter((q) => q.id === 'exponent' || q.id === 'r2' || q.id === 'agreement')
                  .map((q) => ({ id: q.id, label: q.label, value: q.value, note: STATUS[q.status][0] as string, tone: STATUS[q.status][1] as string })),
                {
                  id: 'press',
                  label: 'Área presurizando',
                  value: analysis.pressurize ? `${fmtNum(analysis.pressurize.equivalentLeakageArea10Cm2, 0)} cm²` : '—',
                  note: 'solo sentido +',
                  tone: 'text-slate-600 dark:text-slate-300',
                },
                {
                  id: 'depress',
                  label: 'Área despresurizando',
                  value: analysis.depressurize ? `${fmtNum(analysis.depressurize.equivalentLeakageArea10Cm2, 0)} cm²` : '—',
                  note: 'solo sentido −',
                  tone: 'text-slate-600 dark:text-slate-300',
                },
              ].map((item) => (
                <div key={item.id} className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70">
                  <dt className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">{item.label}</dt>
                  <dd className="font-mono text-sm font-bold text-slate-900 dark:text-white">{item.value}</dd>
                  <dd className={cn('text-[10px] font-semibold', item.tone)}>{item.note}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      )}

      {complete && (
        <div className="grid md:grid-cols-2 gap-2.5">
          <section className={panel} aria-label="Paso 3, revisión en terreno">
            <h3 className={cn(heading, 'inline-flex items-center gap-1.5')}>
              <Search className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              3. Revisa solo lo que los datos te hagan sospechar
            </h3>
            <ul className="space-y-1">
              {GUIDED_CHECKS.map((check) => {
                const done = session.checks.includes(check.id);
                return (
                  <li key={check.id}>
                    {done ? (
                      <div className="px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900">
                        <div className="text-[10.5px] font-semibold text-sky-800 dark:text-sky-200">{check.label}</div>
                        <div className={body}>{checkFinding(check, session.faultId)}</div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={closed}
                        className={cn(secondary, 'w-full text-left disabled:opacity-50')}
                        onClick={() => patch({ checks: [...session.checks, check.id] })}
                      >
                        {check.label}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={panel} aria-label="Paso 4, diagnóstico">
            <h3 className={cn(heading, 'inline-flex items-center gap-1.5')}>
              <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              4. ¿Qué está pasando?
            </h3>
            <div className="grid gap-1">
              {GUIDED_FAULTS.map((f) => {
                const wrong = session.wrongGuesses.includes(f.id);
                const right = closed && f.id === session.faultId;
                return (
                  <button
                    key={f.id}
                    type="button"
                    disabled={closed || wrong}
                    onClick={() => guess(f.id)}
                    className={cn(
                      secondary,
                      'flex items-center justify-between text-left',
                      wrong && 'line-through text-slate-500 dark:text-slate-400',
                      right && 'border-emerald-500 dark:border-emerald-500 text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40'
                    )}
                  >
                    {f.label}
                    {right && <Check className="w-3.5 h-3.5 shrink-0" aria-label="Correcta" />}
                  </button>
                );
              })}
            </div>
            {!closed && lastWrong && (
              <div role="status" className="space-y-1.5">
                <p className={body}>
                  <b>No es eso.</b> {getGuidedFault(lastWrong).signature} Compáralo con tus datos.
                </p>
                <button type="button" onClick={() => patch({ outcome: 'revealed' })} className="text-[10.5px] font-semibold text-sky-700 dark:text-sky-300 hover:underline">
                  Ver la respuesta
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {closed && repeated && (
        <section className={cn(panel, 'border-emerald-400 dark:border-emerald-700')} aria-label="Resultado" role="status">
          <h3 className={heading}>
            {session.outcome === 'solved' && session.wrongGuesses.length <= MAX_WRONG ? 'Bien visto' : 'La respuesta era'}: {fault.label}
          </h3>
          {session.outcome === 'solved' && (
            <p className={body}>
              Revisiones en terreno: {session.checks.length}. Intentos fallidos: {session.wrongGuesses.length}.
              {session.wrongGuesses.length > MAX_WRONG &&
                ' Para sumarla como resuelta, diagnostícala con un error como máximo.'}
            </p>
          )}
          <p className={body}>{fault.explanation}</p>
          <p className={body}>
            <b>Qué hacer:</b> {fault.fix}
          </p>
          {session.faultId !== 'none' && (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] text-left text-slate-700 dark:text-slate-200">
                <thead>
                  <tr className="text-slate-600 dark:text-slate-300">
                    <th className="py-1 pr-2 font-semibold">Si lo hubieras informado así</th>
                    <th className="py-1 pr-2 font-semibold">Con la falla</th>
                    <th className="py-1 font-semibold">Al corregir y repetir</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  <tr className="border-t border-slate-200 dark:border-slate-700">
                    <th className="py-1 pr-2 font-sans font-medium">Área de fuga</th>
                    <td className="py-1 pr-2">{areaOf(analysis)}</td>
                    <td className="py-1">{areaOf(repeated)}</td>
                  </tr>
                  <tr className="border-t border-slate-200 dark:border-slate-700">
                    <th className="py-1 pr-2 font-sans font-medium">Retención estimada</th>
                    <td className="py-1 pr-2">{holdOf(analysis)}</td>
                    <td className="py-1">{holdOf(repeated)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          <button type="button" className={primary} onClick={start}>
            Siguiente ensayo
          </button>
        </section>
      )}

      <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
        Lecturas simuladas para practicar: no se guardan en tu proyecto ni sustituyen un ensayo real. En terreno puede haber más de una falla a la vez.
      </p>
    </div>
  );
};
