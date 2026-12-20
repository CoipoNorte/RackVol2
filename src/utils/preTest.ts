import {
  EnvironmentConfig,
  FanTestConfig,
  GasAgent,
  INTEGRITY_PRESSURE_POINTS,
  INTEGRITY_STANDARD_META,
  RoomConfig,
  RoomFeaturesConfig,
  RoomMetrics,
  WorkspaceState,
} from '../types/rackvol';
import { computeRoomMetrics, fmtNum } from './calculations';
import { computeHoldTimeEstimate } from './holdTimeModel';
import { computeFanTestResults, FanTestResults } from './physics';
import {
  computeVentingEstimate,
  solveMaxAllowableEla10,
  VentingEstimate,
} from './ventingModel';

/**
 * Módulo puro de pre-ensayo Fan Test.
 *
 * Aporta escenarios comparables A/B/C, curva Q–ΔP esperada con banda de
 * incertidumbre, checklist de preparación/riesgos, análisis de viabilidad con
 * lenguaje de screening y plan de medición exportable. No certifica resultados
 * ni fabrica lecturas de campo; todo lo medido debe validarse en FanTestic
 * Integrity y con el AHJ.
 */

export interface PreTestInput {
  room: RoomConfig;
  environment: EnvironmentConfig;
  metrics: RoomMetrics;
  gasAgent: GasAgent;
  fanTest: FanTestConfig;
  features: RoomFeaturesConfig;
}

export type PreTestScenarioId = 'A' | 'B' | 'C';

export type PreTestFeasibility =
  | 'holgura'
  | 'atencion'
  | 'revisar'
  | 'datos-insuficientes';

export type PreTestCheckStatus = 'ok' | 'warn' | 'fail' | 'pending';

export interface PreTestScenarioSpec {
  id: PreTestScenarioId;
  label: string;
  shortLabel: string;
  /** Factor multiplicativo aplicado a la curva base (k₁ y EqLA₁₀). */
  elaFactor: number;
  description: string;
}

export interface PreTestScenarioResult {
  id: PreTestScenarioId;
  label: string;
  shortLabel: string;
  description: string;
  elaFactor: number;
  /** EqLA₁₀ efectiva del escenario (cm²). */
  ela10Cm2: number;
  /** Coeficiente Q = k₁·ΔPⁿ en (m³/h)/Paⁿ. */
  k1: number;
  exponent: number;
  airflowTargetM3h: number;
  airflow50M3h: number;
  holdTimeMin: number | null;
  requiredHoldTimeMin: number;
  maxAllowableEla10Cm2: number | null;
  holdMeetsTarget: boolean;
  venting: VentingEstimate;
  installedPrvAreaCm2: number;
  prvDeficitCm2: number;
  structuralOk: boolean;
  feasibility: PreTestFeasibility;
  feasibilityLabel: string;
  summary: string;
  riskNotes: string[];
}

export interface PreTestCurvePoint {
  pressurePa: number;
  flowExpectedM3h: number;
  flowLowerM3h: number;
  flowUpperM3h: number;
  flowScenarioBM3h: number;
  flowScenarioCM3h: number;
}

export interface PreTestCheckItem {
  id: string;
  group: 'preparacion' | 'medicion' | 'riesgo';
  label: string;
  detail: string;
  status: PreTestCheckStatus;
}

export interface PreTestChecklistSummary {
  ok: number;
  warn: number;
  fail: number;
  pending: number;
}

export interface PreTestAssessment {
  metrics: RoomMetrics;
  dataSource: FanTestResults['dataSource'];
  dataSourceLabel: string;
  uncertaintyPct: number;
  baseEla10Cm2: number;
  exponent: number;
  k1: number;
  targetPressurePa: number;
  protocolLabel: string;
  targetPressuresPa: number[];
  requiredHoldTimeMin: number;
  enclosureLimitPa: number;
  scenarios: PreTestScenarioResult[];
  curve: PreTestCurvePoint[];
  checklist: PreTestCheckItem[];
  checklistSummary: PreTestChecklistSummary;
  risks: string[];
  measurementPlan: string[];
  disclaimer: string;
}

export const PRE_TEST_SCENARIO_SPECS: PreTestScenarioSpec[] = [
  {
    id: 'A',
    label: 'A · Base actual',
    shortLabel: 'A · Base',
    elaFactor: 1,
    description:
      'Curva efectiva actual del recinto (lecturas Q-P o perfil de fuga supuesto).',
  },
  {
    id: 'B',
    label: 'B · Fuga +50 %',
    shortLabel: 'B · +50 %',
    elaFactor: 1.5,
    description:
      'Escenario desfavorable de campo: puertas o penetraciones sin sellar.',
  },
  {
    id: 'C',
    label: 'C · Sellado −35 %',
    shortLabel: 'C · −35 %',
    elaFactor: 0.65,
    description:
      'Mitigación de envolvente: sellado de fugas visibles, sin asumir PRV adicional.',
  },
];

const DISCLAIMER =
  'Estimación educativa y de screening de pre-ensayo. No es un resultado PASS/FAIL certificado ni sustituye FanTestic Integrity, los listados UL/FM ni la aprobación del AHJ. RackVol no fabrica archivos .fxml.';

const FEASIBILITY_LABELS: Record<PreTestFeasibility, string> = {
  holgura: 'Holgura de screening',
  atencion: 'Margen justo · revisar',
  revisar: 'Revisar antes del ensayo',
  'datos-insuficientes': 'Datos insuficientes',
};

const DATA_SOURCE_META: Record<
  FanTestResults['dataSource'],
  { label: string; uncertaintyPct: number }
> = {
  'manual-curve': { label: 'Curva Q-P medida con lecturas manuales', uncertaintyPct: 0.12 },
  'mixed-curve': { label: 'Curva mixta (manual + DEMO de práctica)', uncertaintyPct: 0.2 },
  'simulated-curve': { label: 'Curva DEMO de práctica (no es medición de campo)', uncertaintyPct: 0.25 },
  'assumed-leak-profile': { label: 'Perfil de fuga supuesto (sin ensayo Q-P)', uncertaintyPct: 0.35 },
};

const FEASIBILITY_LANGUAGE: Record<PreTestFeasibility, string> = {
  holgura: 'presenta holgura de screening frente a las metas',
  atencion: 'cumple el screening con margen justo; conviene revisar sensibilidad',
  revisar: 'requiere revisión antes del ensayo en sitio',
  'datos-insuficientes': 'no permite estimar retención con los datos actuales',
};

export function preTestInputFromState(
  state: WorkspaceState,
  providedMetrics?: RoomMetrics
): PreTestInput {
  const metrics =
    providedMetrics ??
    computeRoomMetrics(state.room, state.racks, state.features, state.objects ?? []);
  return {
    room: state.room,
    environment: state.environment,
    metrics,
    gasAgent: state.gasAgent,
    fanTest: state.fanTest,
    features: state.features,
  };
}

function feasibilityFor(
  holdTimeMin: number | null,
  requiredHoldTimeMin: number,
  structuralOk: boolean,
  peakPressurePa: number,
  enclosureLimitPa: number,
  installedPrvCm2: number,
  requiredVentArea125Cm2: number
): PreTestFeasibility {
  if (holdTimeMin === null) return 'datos-insuficientes';
  const holdOk = holdTimeMin >= requiredHoldTimeMin;
  if (!holdOk || !structuralOk) return 'revisar';
  const holdMargin = holdTimeMin >= requiredHoldTimeMin * 1.2;
  const structuralMargin =
    peakPressurePa <= enclosureLimitPa * 0.8 ||
    installedPrvCm2 >= requiredVentArea125Cm2 * 1.1;
  return holdMargin && structuralMargin ? 'holgura' : 'atencion';
}

function buildScenario(
  spec: PreTestScenarioSpec,
  base: {
    ela10Cm2: number;
    k1: number;
    exponent: number;
    dataSource: FanTestResults['dataSource'];
    maxAllowableEla10Cm2: number | null;
  },
  input: PreTestInput
): PreTestScenarioResult {
  const { room, environment, metrics, gasAgent, fanTest } = input;
  const ela10Cm2 = base.ela10Cm2 * spec.elaFactor;
  const k1 = base.k1 * spec.elaFactor;
  const exponent = base.exponent;
  const hold = computeHoldTimeEstimate(
    room,
    metrics,
    environment,
    fanTest,
    gasAgent,
    k1,
    exponent,
    base.dataSource
  );
  const venting = computeVentingEstimate(
    metrics,
    environment,
    fanTest,
    gasAgent,
    k1,
    exponent
  );
  const installedPrvAreaCm2 = metrics.prvInstalledAreaCm2 ?? 0;
  const prvDeficitCm2 = Math.max(0, venting.requiredVentArea125Cm2 - installedPrvAreaCm2);
  const structuralOk =
    venting.passesWithoutPrv || installedPrvAreaCm2 >= venting.requiredVentArea125Cm2;
  const feasibility = feasibilityFor(
    hold.minutes,
    fanTest.requiredHoldTimeMin,
    structuralOk,
    venting.peakPressurePa,
    venting.enclosureLimitPa,
    installedPrvAreaCm2,
    venting.requiredVentArea125Cm2
  );

  const riskNotes: string[] = [];
  if (hold.minutes === null) {
    riskNotes.push('No se pudo estimar la retención con estas entradas.');
  } else if (hold.minutes < fanTest.requiredHoldTimeMin) {
    riskNotes.push(
      `Hold estimado ${fmtNum(hold.minutes, 1)} min por debajo de la meta de ${fmtNum(fanTest.requiredHoldTimeMin, 1)} min.`
    );
  }
  if (!structuralOk) {
    riskNotes.push(
      `Pico estimado ${fmtNum(venting.peakPressurePa, 0)} Pa > límite ${fmtNum(venting.enclosureLimitPa, 0)} Pa; déficit de alivio ${fmtNum(prvDeficitCm2, 0)} cm².`
    );
  } else if (!venting.passesWithoutPrv && installedPrvAreaCm2 >= venting.requiredVentArea125Cm2) {
    riskNotes.push(
      `La PRV instalada (${fmtNum(installedPrvAreaCm2, 0)} cm²) cubre el área mínima de screening (${fmtNum(venting.requiredVentArea125Cm2, 0)} cm²).`
    );
  }
  if (venting.negativePeakWarning) {
    riskNotes.push(
      'Halocarbono: revisar el pico negativo inicial por enfriamiento/vaporización con el fabricante y el AHJ.'
    );
  }
  if (spec.id === 'B') {
    riskNotes.push('Escenario de campo desfavorable: verifique sellado de puertas y penetraciones antes de medir.');
  }
  if (spec.id === 'C') {
    riskNotes.push('El sellado reduce fugas visibles; no reemplaza la verificación del área de alivio.');
  }

  const summary = `${FEASIBILITY_LANGUAGE[feasibility]}.`;

  return {
    id: spec.id,
    label: spec.label,
    shortLabel: spec.shortLabel,
    description: spec.description,
    elaFactor: spec.elaFactor,
    ela10Cm2,
    k1,
    exponent,
    airflowTargetM3h: k1 * Math.pow(fanTest.targetPressurePa, exponent),
    airflow50M3h: k1 * Math.pow(50, exponent),
    holdTimeMin: hold.minutes,
    requiredHoldTimeMin: fanTest.requiredHoldTimeMin,
    maxAllowableEla10Cm2: base.maxAllowableEla10Cm2,
    holdMeetsTarget:
      hold.minutes !== null && hold.minutes >= fanTest.requiredHoldTimeMin,
    venting,
    installedPrvAreaCm2,
    prvDeficitCm2,
    structuralOk,
    feasibility,
    feasibilityLabel: FEASIBILITY_LABELS[feasibility],
    summary,
    riskNotes,
  };
}

export function buildPreTestCurvePoints(
  scenarios: PreTestScenarioResult[],
  uncertaintyPct: number,
  minPa = 4,
  maxPa = 100,
  steps = 24
): PreTestCurvePoint[] {
  const a = scenarios.find((s) => s.id === 'A') ?? scenarios[0];
  const b = scenarios.find((s) => s.id === 'B');
  const c = scenarios.find((s) => s.id === 'C');
  if (!a) return [];
  const band = Math.max(0, Math.min(0.9, uncertaintyPct));
  const points: PreTestCurvePoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const pressurePa = minPa * Math.pow(maxPa / minPa, i / steps);
    const flowExpectedM3h = a.k1 * Math.pow(pressurePa, a.exponent);
    points.push({
      pressurePa,
      flowExpectedM3h,
      flowLowerM3h: flowExpectedM3h * (1 - band),
      flowUpperM3h: flowExpectedM3h * (1 + band),
      flowScenarioBM3h: b ? b.k1 * Math.pow(pressurePa, b.exponent) : flowExpectedM3h,
      flowScenarioCM3h: c ? c.k1 * Math.pow(pressurePa, c.exponent) : flowExpectedM3h,
    });
  }
  return points;
}

function buildChecklist(
  input: PreTestInput,
  ftRes: FanTestResults,
  baseScenario: PreTestScenarioResult
): PreTestCheckItem[] {
  const { room, features, fanTest, metrics } = input;
  const analysis = ftRes.testAnalysis;
  const meta = INTEGRITY_STANDARD_META[fanTest.standard];
  const targets = INTEGRITY_PRESSURE_POINTS[fanTest.standard];
  const installedPrv = metrics.prvInstalledAreaCm2 ?? 0;
  const hasBcla = fanTest.bclaCm2 !== null && fanTest.bclaCm2 > 0;
  const hasLeakInventory = features.leaks.length > 0;
  const warnings = metrics.featureWarnings;

  const curveSourceStatus: PreTestCheckStatus =
    ftRes.dataSource === 'manual-curve'
      ? 'ok'
      : ftRes.dataSource === 'assumed-leak-profile'
        ? 'pending'
        : 'warn';

  const curveSourceDetail =
    ftRes.dataSource === 'manual-curve'
      ? `Curva medida con ${analysis.manualReadingCount} lectura(s) manual(es); n=${fmtNum(analysis.averageExponent ?? ftRes.leakExponent, 3)}.`
      : ftRes.dataSource === 'assumed-leak-profile'
        ? 'Sin lecturas Q-P: la curva usa el perfil supuesto; el ensayo en sitio debe medirla.'
        : `La curva usa datos ${ftRes.dataSource === 'mixed-curve' ? 'mixtos (manual + DEMO)' : 'DEMO de práctica'}; no son mediciones de campo completas.`;

  const protocolStatus: PreTestCheckStatus = analysis.protocolComplete
    ? 'ok'
    : analysis.pressurizeCount + analysis.depressurizeCount === 0
      ? 'pending'
      : 'warn';
  const protocolDetail = analysis.protocolComplete
    ? `Cobertura completa ${meta.label}: ${targets.join(' / ')} Pa en ambas polaridades.`
    : `Protocolo ${meta.label}: se requieren ${meta.readingsPerDirection} lecturas por dirección en ${targets.join(' / ')} Pa (actuales +${analysis.pressurizeCount} / −${analysis.depressurizeCount}).`;

  const prvStatus: PreTestCheckStatus = baseScenario.structuralOk ? 'ok' : 'fail';
  const prvDetail = baseScenario.venting.passesWithoutPrv
    ? `La fuga actual mantendría el pico estimado (${fmtNum(baseScenario.venting.peakPressurePa, 0)} Pa) bajo el límite (${fmtNum(baseScenario.venting.enclosureLimitPa, 0)} Pa).`
    : baseScenario.structuralOk
      ? `PRV instalada ${fmtNum(installedPrv, 0)} cm² cubre el área mínima de screening (${fmtNum(baseScenario.venting.requiredVentArea125Cm2, 0)} cm²).`
      : `Pico estimado ${fmtNum(baseScenario.venting.peakPressurePa, 0)} Pa > límite ${fmtNum(baseScenario.venting.enclosureLimitPa, 0)} Pa; déficit ${fmtNum(baseScenario.prvDeficitCm2, 0)} cm².`;

  return [
    {
      id: 'baseline',
      group: 'preparacion',
      label: 'Baseline con ventilador apagado',
      status: analysis.baselinePass ? 'ok' : 'fail',
      detail: analysis.baselinePass
        ? `Baseline ${fmtNum(fanTest.testBaselinePressurePa, 1)} Pa dentro de <${meta.baselineLimitPa} Pa (${meta.label}).`
        : `Baseline ${fmtNum(fanTest.testBaselinePressurePa, 1)} Pa excede <${meta.baselineLimitPa} Pa (${meta.label}); repita con HVAC apagado y sin viento.`,
    },
    {
      id: 'site-prep',
      group: 'preparacion',
      label: 'Preparación física del recinto',
      status: 'pending',
      detail:
        'Cerrar puertas del perímetro, abrir puertas internas, aislar HVAC/dampers, sellar penetraciones y colocar panel de tela alumínica con sello equivalente o peor que la puerta.',
    },
    {
      id: 'calibration',
      group: 'preparacion',
      label: 'Equipo de ensayo calibrado',
      status: 'pending',
      detail:
        'Verificar certificado de calibración del ventilador/manómetro, rango de anillos y prueba de humo para localizar fugas.',
    },
    {
      id: 'hvac',
      group: 'preparacion',
      label: 'Climatización HVAC',
      status: features.hvacUnits.length === 0 ? 'ok' : 'warn',
      detail:
        features.hvacUnits.length === 0
          ? 'Sin equipos HVAC registrados en el modelo; confirme en sitio que no haya unidades activas.'
          : `${features.hvacUnits.length} equipo(s) HVAC registrados: apagar/aislar y cerrar dampers durante el ensayo; confirmar si sus penetraciones forman parte del volumen.`,
    },
    {
      id: 'curve-source',
      group: 'medicion',
      label: 'Origen de la curva Q–ΔP',
      status: curveSourceStatus,
      detail: curveSourceDetail,
    },
    {
      id: 'protocol',
      group: 'medicion',
      label: 'Cobertura del protocolo Q-P',
      status: protocolStatus,
      detail: protocolDetail,
    },
    {
      id: 'demo-separation',
      group: 'medicion',
      label: 'Datos DEMO vs. manuales',
      status: analysis.simulatedReadingCount === 0 ? 'ok' : 'warn',
      detail:
        analysis.simulatedReadingCount === 0
          ? 'No hay lecturas DEMO mezcladas con el ensayo.'
          : `${analysis.simulatedReadingCount} lectura(s) DEMO de práctica presentes; se excluyen del traspaso a FanTestic y no son mediciones de campo.`,
    },
    {
      id: 'prv',
      group: 'riesgo',
      label: 'Alivio de sobrepresión (PRV)',
      status: prvStatus,
      detail: prvDetail,
    },
    {
      id: 'lower-leaks',
      group: 'riesgo',
      label: 'Fugas inferiores (F / BCLA)',
      status: hasBcla || hasLeakInventory ? 'ok' : 'warn',
      detail:
        hasBcla || hasLeakInventory
          ? `F=${fmtNum(fanTest.lowerLeakageFraction, 2)}${hasBcla ? ` con BCLA ${fmtNum(fanTest.bclaCm2 ?? 0, 1)} cm²` : ''}${hasLeakInventory ? ` · ${features.leaks.length} fuga(s) inventariada(s)` : ''}.`
          : `F=${fmtNum(fanTest.lowerLeakageFraction, 2)} es un valor supuesto sin BCLA ni inventario de fugas; mida o revise fugas inferiores.`,
    },
    {
      id: 'plenums',
      group: 'riesgo',
      label: 'Plenums y límites de altura',
      status: warnings.length === 0 ? 'ok' : 'warn',
      detail:
        warnings.length === 0
          ? `Estructura coherente: altura útil ${fmtNum(metrics.usableHeight)} m y protegida efectiva ${fmtNum(metrics.effectiveProtectedHeight)} m.`
          : warnings.join(' · '),
    },
    {
      id: 'hold-bias',
      group: 'riesgo',
      label: 'Bias durante el hold',
      status: Math.abs(fanTest.holdBiasPressurePa) <= 5 ? 'ok' : 'warn',
      detail:
        Math.abs(fanTest.holdBiasPressurePa) <= 5
          ? `Bias de hold ${fmtNum(fanTest.holdBiasPressurePa, 1)} Pa; impacto moderado en el plano neutro.`
          : `Bias de hold ${fmtNum(fanTest.holdBiasPressurePa, 1)} Pa; revise el plano neutro y las condiciones de ventilación durante la retención.`,
    },
    {
      id: 'room-envelope',
      group: 'riesgo',
      label: 'Volumen y envolvente del recinto',
      status: metrics.netVolume > 0 ? 'ok' : 'fail',
      detail: `Volumen neto ${fmtNum(metrics.netVolume)} m³ · ${room.name} (${fmtNum(room.width)} × ${fmtNum(room.length)} × ${fmtNum(room.height)} m).`,
    },
  ];
}

function summarizeChecklist(items: PreTestCheckItem[]): PreTestChecklistSummary {
  return items.reduce<PreTestChecklistSummary>(
    (acc, item) => {
      acc[item.status] += 1;
      return acc;
    },
    { ok: 0, warn: 0, fail: 0, pending: 0 }
  );
}

function buildMeasurementPlan(
  input: PreTestInput,
  scenarios: PreTestScenarioResult[]
): string[] {
  const { fanTest, gasAgent, metrics, room } = input;
  const meta = INTEGRITY_STANDARD_META[fanTest.standard];
  const targets = INTEGRITY_PRESSURE_POINTS[fanTest.standard];
  const base = scenarios.find((s) => s.id === 'A');
  const scenarioB = scenarios.find((s) => s.id === 'B');
  const steps = [
    `Revisar el recinto «${room.name}» (${fmtNum(room.width)} × ${fmtNum(room.length)} × ${fmtNum(room.height)} m, volumen neto ${fmtNum(metrics.netVolume)} m³) y confirmar que el mobiliario, racks y plenums modelados coinciden con el sitio.`,
    `Preparar el ensayo ${meta.label}: cerrar puertas del perímetro, abrir puertas internas, apagar/aislar HVAC y dampers, sellar penetraciones y colocar el panel de ventilador con sello equivalente o peor que la puerta.`,
    'Registrar baseline con el ventilador apagado y anotar presión barométrica, temperatura interior/exterior y humedad. Debe cumplir el límite de la norma seleccionada.',
    `Ejecutar presurización (+) y despresurización (−) en los objetivos ${targets.join(' / ')} Pa, con al menos ${meta.readingsPerDirection} lecturas estabilizadas por dirección; incluir puntos repetidos para verificar repetibilidad.`,
    `Verificar QA de la curva: exponente n entre 0.45 y 1.05, R² ≥ 0.95, diferencia direccional ≤ 20 % y rango ΔP suficiente. Si no se cumple, repetir la medición antes de extrapolar.`,
    `Registrar además BCLA o inventario de fugas inferiores para justificar F=${fmtNum(fanTest.lowerLeakageFraction, 2)} y revisar el agente ${gasAgent} con concentración de diseño ${fmtNum(fanTest.designConcPct, 1)} %.`,
    `Contrastar el resultado con los escenarios de screening: A (base, ${base ? fmtNum(base.ela10Cm2, 1) : '—'} cm²) y B (+50 % de fuga, ${scenarioB ? fmtNum(scenarioB.ela10Cm2, 1) : '—'} cm²); documentar desviaciones.`,
    'Transcribir las lecturas manuales (nunca DEMO) y los campos del proyecto a FanTestic Integrity; RackVol no genera archivos .fxml y el cálculo final debe validarse en FanTestic y con el AHJ.',
  ];
  return steps;
}

export function buildPreTestAssessment(input: PreTestInput): PreTestAssessment {
  const { room, environment, metrics, gasAgent, fanTest } = input;
  const ftRes = computeFanTestResults(room, metrics, environment, fanTest, gasAgent);
  const sourceMeta = DATA_SOURCE_META[ftRes.dataSource];
  const maxAllowable = solveMaxAllowableEla10(
    room,
    metrics,
    environment,
    fanTest,
    gasAgent,
    ftRes.leakExponent,
    fanTest.holdModel
  );

  const baseData = {
    ela10Cm2: ftRes.elaCm2,
    k1: ftRes.flowCoefficientM3hPerPaN,
    exponent: ftRes.leakExponent,
    dataSource: ftRes.dataSource,
    maxAllowableEla10Cm2: maxAllowable,
  };
  const scenarios = PRE_TEST_SCENARIO_SPECS.map((spec) =>
    buildScenario(spec, baseData, input)
  );
  const baseScenario = scenarios[0];
  const curve = buildPreTestCurvePoints(scenarios, sourceMeta.uncertaintyPct);
  const checklist = buildChecklist(input, ftRes, baseScenario);
  const checklistSummary = summarizeChecklist(checklist);

  const risks: string[] = [];
  for (const item of checklist) {
    if (item.status === 'warn' || item.status === 'fail') {
      risks.push(`${item.label}: ${item.detail}`);
    }
  }
  const scenarioB = scenarios.find((s) => s.id === 'B');
  const scenarioC = scenarios.find((s) => s.id === 'C');
  if (scenarioB && baseScenario.holdMeetsTarget && !scenarioB.holdMeetsTarget) {
    risks.push(
      'El margen de retención depende del sellado: con +50 % de fuga (escenario B) el hold estimado cae por debajo de la meta.'
    );
  }
  if (scenarioC && !baseScenario.holdMeetsTarget && scenarioC.holdMeetsTarget) {
    risks.push(
      'El sellado de fugas (escenario C) podría llevar la retención por encima de la meta; confírmelo con medición en sitio.'
    );
  }
  if (baseScenario.feasibility === 'revisar') {
    risks.push(
      'Viabilidad de screening: revisar el diseño o las mediciones antes de ejecutar el ensayo Fan Test.'
    );
  }

  const measurementPlan = buildMeasurementPlan(input, scenarios);

  return {
    metrics,
    dataSource: ftRes.dataSource,
    dataSourceLabel: sourceMeta.label,
    uncertaintyPct: sourceMeta.uncertaintyPct,
    baseEla10Cm2: ftRes.elaCm2,
    exponent: ftRes.leakExponent,
    k1: ftRes.flowCoefficientM3hPerPaN,
    targetPressurePa: fanTest.targetPressurePa,
    protocolLabel: INTEGRITY_STANDARD_META[fanTest.standard].label,
    targetPressuresPa: INTEGRITY_PRESSURE_POINTS[fanTest.standard],
    requiredHoldTimeMin: fanTest.requiredHoldTimeMin,
    enclosureLimitPa: baseScenario.venting.enclosureLimitPa,
    scenarios,
    curve,
    checklist,
    checklistSummary,
    risks,
    measurementPlan,
    disclaimer: DISCLAIMER,
  };
}

function safeFilePart(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/gi, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 36) || 'recinto'
  );
}

export function preTestPlanFileName(
  roomName: string,
  now = new Date()
): string {
  const date = Number.isFinite(now.getTime())
    ? now.toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  return `rackvol-preensayo-${safeFilePart(roomName)}-${date}.txt`;
}

/** Plan de medición y resumen de escenarios listo para copiar o descargar como .txt. */
export function buildPreTestPlanText(
  input: PreTestInput,
  assessment?: PreTestAssessment
): string {
  const a = assessment ?? buildPreTestAssessment(input);
  const { room, gasAgent, fanTest, metrics } = input;
  const lines: string[] = [
    '=== RackVol · Plan de pre-ensayo Fan Test (screening) ===',
    a.disclaimer,
    '',
    `Recinto: ${room.name} (${fmtNum(room.width)} × ${fmtNum(room.length)} × ${fmtNum(room.height)} m)`,
    `Volumen neto: ${fmtNum(metrics.netVolume)} m³ · protegido: ${fmtNum(metrics.protectedNetVolume)} m³`,
    `Agente: ${gasAgent} · Concentración de diseño: ${fmtNum(fanTest.designConcPct, 1)} %`,
    `Protocolo: ${a.protocolLabel} · Objetivos: ${a.targetPressuresPa.join(' / ')} Pa (+ y −)`,
    `Modelo de retención: ${fanTest.holdModel} · Meta de hold: ${fmtNum(a.requiredHoldTimeMin, 1)} min`,
    `Curva base: k₁=${fmtNum(a.k1, 2)} (m³/h)/Paⁿ · n=${fmtNum(a.exponent, 3)} · EqLA₁₀=${fmtNum(a.baseEla10Cm2, 1)} cm²`,
    `Origen de datos: ${a.dataSourceLabel} · Banda de incertidumbre de screening: ±${Math.round(a.uncertaintyPct * 100)} %`,
    '',
    '[Escenarios comparables Q = k₁·ΔPⁿ]',
  ];

  for (const s of a.scenarios) {
    lines.push(
      `${s.label} (×${fmtNum(s.elaFactor, 2)} sobre EqLA₁₀ base)`,
      `   Descripción: ${s.description}`,
      `   EqLA₁₀: ${fmtNum(s.ela10Cm2, 1)} cm² · k₁: ${fmtNum(s.k1, 2)} · n: ${fmtNum(s.exponent, 3)}`,
      `   Caudal a ${Math.round(a.targetPressurePa)} Pa: ${fmtNum(s.airflowTargetM3h, 1)} m³/h · a 50 Pa: ${fmtNum(s.airflow50M3h, 1)} m³/h`,
      `   Hold estimado: ${s.holdTimeMin === null ? '—' : `${fmtNum(s.holdTimeMin, 1)} min`} vs. meta ${fmtNum(a.requiredHoldTimeMin, 1)} min · Máx. EqLA₁₀: ${s.maxAllowableEla10Cm2 === null ? '—' : `${s.maxAllowableEla10Cm2} cm²`}`,
      `   Pico estimado: ${fmtNum(s.venting.peakPressurePa, 0)} Pa vs. límite ${fmtNum(s.venting.enclosureLimitPa, 0)} Pa · PRV requerida: ${fmtNum(s.venting.requiredVentArea125Cm2, 0)} cm² · instalada: ${fmtNum(s.installedPrvAreaCm2, 0)} cm²`,
      `   Viabilidad de screening: ${s.feasibilityLabel} (${s.summary})`
    );
    for (const note of s.riskNotes) lines.push(`   Nota: ${note}`);
    lines.push('');
  }

  lines.push('[Checklist de preparación y riesgos]');
  for (const item of a.checklist) {
    const tag =
      item.status === 'ok'
        ? 'OK'
        : item.status === 'warn'
          ? 'AVISO'
          : item.status === 'fail'
            ? 'REVISAR'
            : 'PENDIENTE';
    lines.push(`- [${tag}] ${item.label}: ${item.detail}`);
  }
  lines.push(
    '',
    `Resumen checklist: ${a.checklistSummary.ok} ok · ${a.checklistSummary.warn} avisos · ${a.checklistSummary.fail} por revisar · ${a.checklistSummary.pending} pendientes de campo`,
    ''
  );

  if (a.risks.length > 0) {
    lines.push('[Riesgos y puntos de atención]');
    for (const risk of a.risks) lines.push(`- ${risk}`);
    lines.push('');
  }

  lines.push('[Plan de medición en sitio]');
  a.measurementPlan.forEach((step, idx) => lines.push(`${idx + 1}. ${step}`));
  lines.push(
    '',
    'Nota: este plan es una guía de screening; no sustituye el procedimiento del fabricante, FanTestic Integrity ni la aprobación del AHJ.',
    'RackVol no genera archivos .fxml.'
  );
  return lines.join('\n');
}
