import React, { useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ClipboardPaste,
  Download,
  Table,
  XCircle,
} from 'lucide-react';
import {
  FanTestConfig,
  FanTestDirection,
  INTEGRITY_PRESSURE_POINTS,
  INTEGRITY_STANDARD_META,
  IntegrityStandard,
} from '../../types/rackvol';
import { fmtNum, roundTo } from '../../utils/calculations';
import { copyToClipboard } from '../../utils/clipboard';
import { cn } from '../../utils/cn';
import {
  FanTestAnalysis,
  createManualFanReading,
  parseReadingsText,
  simulateFanTestReadings,
} from '../../utils/fanTestAnalysis';
import { LeakCurveChart } from './Charts';

interface ReadingsTabProps {
  fanTest: FanTestConfig;
  testAnalysis: FanTestAnalysis;
  effectiveElaCm2: number;
  effectiveK1: number;
  effectiveN: number;
  onChangeFanTest: (next: FanTestConfig) => void;
  onCopied: (label: string, value: string) => void;
}

export const ReadingsTab: React.FC<ReadingsTabProps> = ({
  fanTest,
  testAnalysis,
  effectiveElaCm2,
  effectiveK1,
  effectiveN,
  onChangeFanTest,
  onCopied,
}) => {
  const [manualDirection, setManualDirection] = useState<FanTestDirection>('pressurize');
  const [manualPressure, setManualPressure] = useState('10');
  const [manualFlow, setManualFlow] = useState('');
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [lookupPa, setLookupPa] = useState('125');

  const handleGenerateDemo = () => {
    const demoReadings = simulateFanTestReadings(fanTest);
    onChangeFanTest({
      ...fanTest,
      testBaselinePressurePa: Math.min(0.8, fanTest.testBaselinePressurePa),
      readings: demoReadings,
    });
  };

  const handleAddManualReading = () => {
    const pressure = Number(manualPressure.replace(',', '.'));
    const flow = Number(manualFlow.replace(',', '.'));
    if (!Number.isFinite(pressure) || !Number.isFinite(flow) || pressure <= 0 || flow <= 0) return;
    const newReading = createManualFanReading(manualDirection, pressure, flow);
    onChangeFanTest({ ...fanTest, readings: [...fanTest.readings, newReading].slice(-40) });
    setManualFlow('');
  };

  const handleImportSubmit = () => {
    const { readings, skipped } = parseReadingsText(importText, manualDirection);
    if (readings.length === 0) {
      setImportFeedback('No se encontraron filas válidas (formato esperado: presión, caudal).');
      return;
    }
    onChangeFanTest({
      ...fanTest,
      readings: [...fanTest.readings, ...readings].slice(-40),
    });
    setImportFeedback(
      `Se importaron ${readings.length} lectura(s) manuales${skipped > 0 ? ` (${skipped} omitidas)` : ''}.`
    );
    setImportText('');
  };

  const handleRemoveReading = (id: string) => {
    onChangeFanTest({ ...fanTest, readings: fanTest.readings.filter((r) => r.id !== id) });
  };

  const buildReadingRows = () => {
    const header = [
      'standard',
      'direction',
      'induced_pressure_Pa',
      'fan_flow_m3h',
      'source',
      'baseline_Pa',
      'inside_temp_C',
      'outside_temp_C',
    ];
    const rows = fanTest.readings.map((r) => [
      fanTest.standard,
      r.direction,
      fmtNum(r.inducedPressurePa, 2),
      fmtNum(r.flowM3h, 2),
      r.source,
      fmtNum(fanTest.testBaselinePressurePa, 2),
      fmtNum(fanTest.testInsideTempC, 1),
      fmtNum(fanTest.testOutsideTempC, 1),
    ]);
    return { header, rows };
  };

  const handleCopyReadingsTsv = async () => {
    const { header, rows } = buildReadingRows();
    const ok = await copyToClipboard([header, ...rows].map((r) => r.join('\t')).join('\n'));
    if (ok) onCopied('Lecturas Q-P en TSV (para hoja de cálculo)', 'portapapeles');
  };

  const handleDownloadReadingsCsv = () => {
    const { header, rows } = buildReadingRows();
    const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const csv = [header, ...rows].map((r) => r.map(quote).join(',')).join('\r\n');
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rackvol-fantest-${fanTest.standard}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const lookupNum = Math.max(0.5, Math.min(1000, Number(lookupPa.replace(',', '.')) || 125));
  const lookupFlowM3h = effectiveK1 * Math.pow(lookupNum, effectiveN);
  const lookupFlowLs = lookupFlowM3h / 3.6;

  // BCLA -> F calculator
  const bclaRatio =
    fanTest.bclaCm2 !== null && effectiveElaCm2 > 0
      ? Math.max(0.15, Math.min(0.5, fanTest.bclaCm2 / effectiveElaCm2))
      : null;

  return (
    <div className="space-y-3">
      {/* Protocolo y baseline */}
      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
              Protocolo de integridad (flujo FanTestic Integrity)
            </h3>
            <p className="mt-0.5 text-[10px] text-slate-600 dark:text-slate-400 leading-snug">
              Ensayo con fan calibrado en ambas polaridades (+ y −). Registra baseline con fan apagado y lecturas estabilizadas.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={handleGenerateDemo}
              className="px-2.5 py-1.5 rounded-lg text-[10.5px] font-bold bg-sky-600 hover:bg-sky-700 text-white"
            >
              Generar datos demo
            </button>
            <button
              type="button"
              onClick={() => onChangeFanTest({ ...fanTest, readings: [] })}
              disabled={fanTest.readings.length === 0}
              className="px-2.5 py-1.5 rounded-lg text-[10.5px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40"
            >
              Limpiar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(['nfpa2001', 'iso14520'] as IntegrityStandard[]).map((standard) => {
            const meta = INTEGRITY_STANDARD_META[standard];
            const active = fanTest.standard === standard;
            return (
              <button
                key={standard}
                type="button"
                onClick={() => onChangeFanTest({ ...fanTest, standard })}
                className={cn(
                  'p-2 rounded-lg border text-left transition-colors',
                  active
                    ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-500 ring-1 ring-sky-500/35'
                    : 'bg-white dark:bg-slate-900/50 border-slate-200 dark:border-slate-700'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {meta.label}
                  </span>
                  <span className="text-[9px] font-mono text-slate-500 dark:text-slate-400">
                    bias &lt; {meta.baselineLimitPa} Pa
                  </span>
                </div>
                <div className="mt-0.5 text-[9.5px] text-slate-500 dark:text-slate-400">
                  {meta.reference}
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
          <label className="block p-2 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
            <span className="block text-[10px] font-semibold text-slate-700 dark:text-slate-200">
              Baseline / bias (fan apagado, ~30 s)
            </span>
            <span className="mt-1 flex items-center gap-2">
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={fanTest.testBaselinePressurePa}
                onChange={(e) =>
                  onChangeFanTest({ ...fanTest, testBaselinePressurePa: Number(e.target.value) })
                }
                className="w-20 h-7 px-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-xs"
              />
              <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                Pa · límite &lt; {testAnalysis.baselineLimitPa} Pa
              </span>
            </span>
          </label>

          {fanTest.standard === 'iso14520' ? (
            <div className="grid grid-cols-2 gap-1.5 p-2 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
              {([
                ['testInsideTempC', 'T. int. (°C)'],
                ['testOutsideTempC', 'T. ext. (°C)'],
              ] as const).map(([key, label]) => (
                <label
                  key={key}
                  className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  {label}
                  <input
                    type="number"
                    min={-50}
                    max={70}
                    step={0.1}
                    value={fanTest[key]}
                    onChange={(e) =>
                      onChangeFanTest({ ...fanTest, [key]: Number(e.target.value) })
                    }
                    className="mt-1 w-full h-7 px-1.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-[10.5px]"
                  />
                </label>
              ))}
            </div>
          ) : (
            <div className="p-2 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-center">
              <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                Objetivos {INTEGRITY_STANDARD_META[fanTest.standard].label}
              </span>
              <span className="font-mono text-[11px] font-bold text-sky-700 dark:text-sky-300 mt-0.5">
                {INTEGRITY_PRESSURE_POINTS[fanTest.standard].join(' / ')} Pa (+ y −)
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Matriz QA estilo FanTestic Integrity */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
        {testAnalysis.qaChecks.map((check) => (
          <div
            key={check.id}
            title={check.hint}
            className={cn(
              'p-2 rounded-lg border flex flex-col gap-0.5',
              check.status === 'ok'
                ? 'bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                : check.status === 'fail'
                  ? 'bg-rose-50/80 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800'
                  : check.status === 'warn'
                    ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                    : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
            )}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9.5px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                {check.label}
              </span>
              {check.status === 'ok' && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              {check.status === 'warn' && (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              {check.status === 'fail' && (
                <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
              )}
            </div>
            <div className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
              {check.value}
            </div>
            <div className="text-[9px] text-slate-500 dark:text-slate-400 leading-tight">
              {check.hint}
            </div>
          </div>
        ))}
      </div>

      {/* Checklist desplegable de campo */}
      <details className="group rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50">
        <summary className="cursor-pointer list-none px-3 py-2 flex items-center justify-between gap-2 text-[10.5px] font-bold text-slate-700 dark:text-slate-200">
          Checklist de campo antes de iniciar el Blower Door
          <span className="text-slate-400 group-open:rotate-180 transition-transform">⌄</span>
        </summary>
        <ul className="px-5 pb-3 space-y-1 text-[10px] leading-snug text-slate-600 dark:text-slate-400 list-disc">
          <li>
            Cerrar puertas del perímetro protegido; abrir puertas internas, incluyendo bajo piso técnico y plenum si forman parte del volumen.
          </li>
          <li>
            Apagar o aislar HVAC; dejar los dampers en posición cerrada de hold; no sellar PRV si se quiere evaluar su fuga real en reposo.
          </li>
          <li>
            Verificar certificado de calibración del ventilador/DM32 y colocar el panel de tela alumínica con sello equivalente o peor que la puerta cerrada.
          </li>
          <li>
            Medir baseline con el fan apagado. Estabilizar lecturas en ambas polaridades (+ y −) y usar humo para localizar fugas físicas.
          </li>
        </ul>
      </details>

      {/* Ingreso manual + importación CSV/TSV */}
      <div className="p-3 rounded-xl bg-white dark:bg-slate-800/55 border border-slate-200 dark:border-slate-700 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
              Lecturas del manómetro (ΔP inducida y Flow)
            </h3>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Ingresa puntos individuales o pega una tabla TSV/CSV desde Excel o FanTestic.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowImport((v) => !v);
              setImportFeedback(null);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>{showImport ? 'Ocultar importador' : 'Pegar CSV / TSV'}</span>
          </button>
        </div>

        {showImport && (
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-dashed border-slate-300 dark:border-slate-600 space-y-2">
            <textarea
              rows={3}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={'Ejemplo:\npressurize, 10.1, 215\npressurize, 50.2, 620\ndepressurize, 10.0, 210\ndepressurize, 50.0, 610'}
              className="w-full p-2 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 font-mono text-[10.5px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                {importFeedback ?? 'Acepta 2, 3 o 4 columnas separadas por coma, punto y coma o tab.'}
              </span>
              <button
                type="button"
                onClick={handleImportSubmit}
                disabled={!importText.trim()}
                className="px-3 py-1 rounded-md text-[10.5px] font-bold bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-40"
              >
                Importar puntos
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 min-[480px]:grid-cols-4 gap-1.5 items-end">
          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
            Dirección
            <select
              value={manualDirection}
              onChange={(e) => setManualDirection(e.target.value as FanTestDirection)}
              className="mt-1 w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
            >
              <option value="pressurize">Presurizar (+)</option>
              <option value="depressurize">Despresurizar (−)</option>
            </select>
          </label>
          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
            ΔP inducida (Pa)
            <input
              type="number"
              min="0.1"
              max="1000"
              step="0.1"
              value={manualPressure}
              onChange={(e) => setManualPressure(e.target.value)}
              className="mt-1 w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-xs"
            />
          </label>
          <label className="block text-[10px] font-semibold text-slate-600 dark:text-slate-300">
            Flow (m³/h)
            <input
              type="number"
              min="0.1"
              max="1000000"
              step="0.1"
              value={manualFlow}
              onChange={(e) => setManualFlow(e.target.value)}
              className="mt-1 w-full h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-xs"
            />
          </label>
          <button
            type="button"
            onClick={handleAddManualReading}
            disabled={!manualFlow || Number(manualFlow) <= 0 || Number(manualPressure) <= 0}
            className="h-8 rounded-lg text-xs font-bold bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 disabled:opacity-40"
          >
            Añadir punto
          </button>
        </div>
      </div>

      {/* Gráfico log-log */}
      <LeakCurveChart
        readings={fanTest.readings}
        pressFit={testAnalysis.pressurize}
        depressFit={testAnalysis.depressurize}
        standard={fanTest.standard}
      />

      {/* Resumen de ajuste por polaridad + Extrapolaciones */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {[
          { label: 'Presurización (+)', fit: testAnalysis.pressurize, tone: 'cyan' },
          { label: 'Despresurización (−)', fit: testAnalysis.depressurize, tone: 'purple' },
        ].map(({ label, fit, tone }) => (
          <div
            key={label}
            className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
          >
            <div
              className={cn(
                'text-[10.5px] font-bold',
                tone === 'cyan'
                  ? 'text-cyan-700 dark:text-cyan-300'
                  : 'text-purple-700 dark:text-purple-300'
              )}
            >
              {label}
            </div>
            {fit ? (
              <div className="mt-1 grid grid-cols-3 gap-1 text-[10px]">
                <span className="text-slate-500">
                  n <b className="font-mono text-slate-900 dark:text-white">{fmtNum(fit.exponent, 3)}</b>
                </span>
                <span className="text-slate-500">
                  R² <b className="font-mono text-slate-900 dark:text-white">{fmtNum(fit.rSquared, 4)}</b>
                </span>
                <span className="text-slate-500">
                  EqLA₁₀ <b className="font-mono text-slate-900 dark:text-white">{fmtNum(fit.equivalentLeakageArea10Cm2, 1)}</b>
                </span>
                <span className="col-span-3 text-slate-500">
                  k₁ <b className="font-mono text-slate-800 dark:text-slate-200">{fmtNum(fit.coefficientM3hPerPaN, 2)}</b> (m³/h)/Paⁿ · {fit.pointCount} pts
                </span>
              </div>
            ) : (
              <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                Se requieren 2 presiones distintas y caudales válidos.
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Herramientas de ingeniería: BCLA -> F y Calculadora Q = k1 * ΔP^n */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="p-2.5 rounded-xl bg-amber-50/55 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/70 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-950 dark:text-amber-200">
            <Calculator className="w-3.5 h-3.5" />
            <span>Asistente BCLA → Fracción baja (F)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={0}
              max={5000}
              step={1}
              placeholder="BCLA (cm²)"
              value={fanTest.bclaCm2 ?? ''}
              onChange={(e) => {
                const raw = e.target.value;
                onChangeFanTest({
                  ...fanTest,
                  bclaCm2: raw === '' ? null : Math.max(0, Number(raw)),
                });
              }}
              className="w-24 h-7 px-2 rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
            />
            <span className="text-[10px] font-mono text-slate-600 dark:text-slate-300">
              / {fmtNum(effectiveElaCm2, 0)} cm²
            </span>
            {bclaRatio !== null && (
              <button
                type="button"
                onClick={() =>
                  onChangeFanTest({ ...fanTest, lowerLeakageFraction: roundTo(bclaRatio, 2) })
                }
                className="ml-auto px-2 py-1 rounded-md text-[10px] font-bold bg-amber-600 hover:bg-amber-700 text-white"
              >
                Usar F={fmtNum(bclaRatio, 2)}
              </button>
            )}
          </div>
          <p className="text-[9.5px] text-amber-900/75 dark:text-amber-300/80">
            Acotado entre 0.15 y 0.50 (conservador). Sin prueba bajo cielo falso, mantén F = 0.50.
          </p>
        </div>

        <div className="p-2.5 rounded-xl bg-sky-50/55 dark:bg-sky-950/25 border border-sky-200/80 dark:border-sky-800/70 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-950 dark:text-sky-200">
            <Calculator className="w-3.5 h-3.5" />
            <span>Predictor Q = k₁ × ΔPⁿ</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={1000}
              step={1}
              value={lookupPa}
              onChange={(e) => setLookupPa(e.target.value)}
              aria-label="Presión a extrapolar en Pa"
              className="w-20 h-7 px-2 rounded-md border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-white"
            />
            <span className="text-[10.5px] font-mono text-slate-700 dark:text-slate-200">
              Pa → <strong>{fmtNum(lookupFlowM3h, 0)} m³/h</strong> ({fmtNum(lookupFlowLs, 1)} L/s)
            </span>
          </div>
          <p className="text-[9.5px] text-sky-900/75 dark:text-sky-300/80">
            EqLA₁₂₅: {testAnalysis.averageEla125Cm2 === null ? '—' : `${fmtNum(testAnalysis.averageEla125Cm2, 0)} cm²`} ·
            EfLA₄: {testAnalysis.averageEfLa4Cm2 === null ? '—' : `${fmtNum(testAnalysis.averageEfLa4Cm2, 0)} cm²`}
          </p>
        </div>
      </div>

      {/* Tabla de lecturas */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-800/70">
          <span className="text-[10.5px] font-bold text-slate-700 dark:text-slate-200">
            Lecturas guardadas ({fanTest.readings.length})
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={fanTest.readings.length === 0}
              onClick={handleCopyReadingsTsv}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[9.5px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40"
            >
              <Table className="w-3 h-3" /> TSV
            </button>
            <button
              type="button"
              disabled={fanTest.readings.length === 0}
              onClick={handleDownloadReadingsCsv}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[9.5px] font-bold bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-40"
            >
              <Download className="w-3 h-3" /> CSV
            </button>
          </div>
        </div>
        <div className="max-h-44 overflow-auto rv-scroll">
          <table className="w-full min-w-[440px] text-[10px]">
            <thead className="sticky top-0 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-2 py-1.5 text-left font-semibold">Fuente</th>
                <th className="px-2 py-1.5 text-left font-semibold">Dirección</th>
                <th className="px-2 py-1.5 text-right font-semibold">ΔP (Pa)</th>
                <th className="px-2 py-1.5 text-right font-semibold">Flow (m³/h)</th>
                <th className="px-2 py-1.5 text-right font-semibold">Acción</th>
              </tr>
            </thead>
            <tbody>
              {fanTest.readings.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                    Sin lecturas. Ingresa datos del DM32/manómetro, importa CSV o genera datos de práctica.
                  </td>
                </tr>
              ) : (
                fanTest.readings.map((reading) => (
                  <tr
                    key={reading.id}
                    className="border-t border-slate-100 dark:border-slate-800"
                  >
                    <td className="px-2 py-1.5">
                      <span
                        className={cn(
                          'px-1.5 py-0.5 rounded font-bold',
                          reading.source === 'simulated'
                            ? 'bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300'
                            : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                        )}
                      >
                        {reading.source === 'simulated' ? 'DEMO' : 'MANUAL'}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-slate-700 dark:text-slate-300">
                      {reading.direction === 'pressurize' ? 'Presuriza +' : 'Despresuriza −'}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-slate-800 dark:text-slate-200">
                      {fmtNum(reading.inducedPressurePa, 1)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-slate-800 dark:text-slate-200">
                      {fmtNum(reading.flowM3h, 1)}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveReading(reading.id)}
                        className="px-1.5 py-0.5 rounded text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950"
                      >
                        Quitar
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {testAnalysis.flags.length > 0 && (
        <ul className="p-2.5 rounded-xl bg-amber-50/75 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 space-y-0.5 text-[10px] text-amber-900 dark:text-amber-200">
          {testAnalysis.flags.map((flag) => (
            <li key={flag}>• {flag}</li>
          ))}
        </ul>
      )}
    </div>
  );
};
