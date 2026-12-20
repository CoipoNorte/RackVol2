import {
  FanTestConfig,
  FanTestReading,
  GAS_AGENTS,
  GasAgent,
  INTEGRITY_PRESSURE_POINTS,
  INTEGRITY_STANDARD_META,
  RoomMetrics,
  WorkspaceState,
} from '../types/rackvol';
import { fmtNum } from './calculations';
import { computeAirProperties, FanTestResults } from './physics';
import { buildPreTestAssessment } from './preTest';

/**
 * Integración de traspaso con FanTestic Integrity (Retrotec).
 *
 * FanTestic Integrity guarda sus ensayos en un XML abierto propio con extensión
 * `.fxml`, pero su esquema no está documentado públicamente ni RackVol puede
 * validar que un archivo generado sea aceptado por el software licenciado.
 * Por eso esta integración NO fabrica `.fxml`: entrega una guía de campos
 * (texto/JSON) y las lecturas manuales Q-P firmadas para transcribirlas o
 * pegarlas en FanTestic Integrity, manteniendo la honestidad técnica.
 */
export const FANTESTIC_HANDOFF_VERSION = 'rackvol-fantestic-handoff/3';

export interface FanTesticFieldRow {
  section: string;
  field: string;
  value: string;
  unit: string;
  note?: string;
}

export interface FanTesticSample {
  direction: 'pressurize' | 'depressurize';
  inducedPressurePaSigned: number;
  flowM3h: number;
}

export interface FanTesticHandoff {
  schema: string;
  generatedAt: string;
  disclaimer: string;
  protocol: {
    rackvolStandard: string;
    fanTesticProtocol: string;
    candidates: string[];
    note: string;
  };
  buildingAndExtinguishant: {
    buildingDescription: string;
    enclosureDescription: string;
    buildingAddress: string;
    customerDetails: string;
    elevationAboveSeaLevelM: number;
    maximumFloodedVolumeM3: number;
    floodedVolumeBasis: 'protectedNet' | 'net' | 'gross';
    maximumFloodedHeightM: number;
    requiredProtectedHeightM: number;
    override90PctRequired: boolean;
    designTemperatureC: number;
    biasPressureDuringHoldPa: number;
    enclosurePressureLimitPa: number;
  };
  agent: {
    rackvolAgent: GasAgent;
    fanTesticAgent: string;
    fanTesticAgentNote: string;
    designConcentrationPct: number;
    initialConcentrationPct: number;
    minimumConcentrationPct: number;
    specifiedHoldTimeMin: number;
    holdCalculationMethod: string;
    holdCalculationSource: 'auto' | 'manual';
    rackvolHoldModel: string;
    rackvolDischargeTimeSec: number;
  };
  totalEnclosureLeakage: {
    testDateTime: string;
    operatorName: string;
    biasPressureDuringFanTestPa: number;
    temperatureInitialInsideC: number;
    temperatureInitialOutsideC: number;
    atmosphericPressureKpa: number;
    operatorLocation: 'inside' | 'outside' | null;
    targetPressuresPa: number[];
    samples: FanTesticSample[];
    manualSampleCount: number;
    excludedDemoSampleCount: number;
    baselineNote: string;
  };
  lowerLeaksReference: {
    lowerLeakageFractionF: number;
    bclaCm2: number | null;
    measuredEqLA10Cm2: number;
    measuredExponent: number;
    estimatedHoldTimeMin: number | null;
    note: string;
  };
  rackvolReference: {
    netVolumeM3: number;
    protectedNetVolumeM3: number;
    usableHeightM: number;
    effectiveProtectedHeightM: number;
    finishedFloorY: number;
    ceilingBottomY: number;
    ceilingPlenumVolumeM3: number;
    raisedFloorPlenumVolumeM3: number;
    featureWarnings: string[];
  };
  /** Resumen de pre-ensayo (escenarios A/B/C, checklist y plan de medición). */
  preTest: {
    disclaimer: string;
    dataSource: string;
    dataSourceLabel: string;
    uncertaintyPct: number;
    protocolLabel: string;
    targetPressuresPa: number[];
    requiredHoldTimeMin: number;
    scenarios: Array<{
      id: 'A' | 'B' | 'C';
      label: string;
      elaFactor: number;
      ela10Cm2: number;
      k1: number;
      exponent: number;
      holdTimeMin: number | null;
      maxAllowableEla10Cm2: number | null;
      peakPressurePa: number;
      requiredVentArea125Cm2: number;
      installedPrvAreaCm2: number;
      feasibility: string;
      feasibilityLabel: string;
      summary: string;
    }>;
    checklistSummary: { ok: number; warn: number; fail: number; pending: number };
    checklist: Array<{
      id: string;
      label: string;
      status: string;
      detail: string;
    }>;
    risks: string[];
    measurementPlan: string[];
  };
  notes: string[];
}

const FANTESTIC_AGENT_MAP: Record<
  GasAgent,
  { name: string; note: string }
> = {
  'IG-541': {
    name: 'IG-541 / INERGEN',
    note: 'FanTestic lista IG-541 e INERGEN; usar la entrada que coincida con la etiqueta del cilindro.',
  },
  'IG-55': {
    name: 'IG-55 / Argonite',
    note: 'FanTestic lista varias entradas para IG-55 (Argonite, IG-55, ProInert…); confirmar la del fabricante.',
  },
  'IG-100': {
    name: 'Nitrogen',
    note: 'FanTestic identifica IG-100 como Nitrogen.',
  },
  'IG-01': {
    name: 'Argon',
    note: 'FanTestic identifica IG-01 como Argon (revisar versión ISO/NFPA).',
  },
  'FK-5-1-12': {
    name: 'Novec 1230',
    note: 'FanTestic lista Novec 1230, SAPPHIRE, Fluoro-K y SF 1230 para FK-5-1-12.',
  },
  'HFC-227ea': {
    name: 'FM200 / FE-227',
    note: 'FanTestic separa FM200 (NFPA) y FM200 (ISO); elegir según el protocolo del ensayo.',
  },
  'HFC-125': {
    name: 'FE-25 / ECARO-25',
    note: 'FanTestic lista FE-25 y ECARO-25; confirmar la etiqueta del fabricante.',
  },
  'HFC-23': {
    name: 'FE-13',
    note: 'FanTestic identifica HFC-23 como FE-13.',
  },
  'HFC-236fa': {
    name: 'FE-36',
    note: 'FanTestic lista FE-36; verificar disponibilidad del agente en el protocolo seleccionado.',
  },
  'HCFC-Blend-A': {
    name: 'NAF SIII',
    note: 'FanTestic identifica HCFC Blend A como NAF SIII.',
  },
};

const PROTOCOL_MAP: Record<
  FanTestConfig['standard'],
  { protocol: string; candidates: string[]; note: string }
> = {
  nfpa2001: {
    protocol: 'NFPA',
    candidates: ['NFPA', 'NFPA2015', 'NFPAED2022', 'NFPAED2025'],
    note: 'RackVol usa el flujo NFPA 2001; en FanTestic elija la edición NFPA vigente que exija el AHJ (por ejemplo NFPAED2022/NFPAED2025 en versiones recientes).',
  },
  iso14520: {
    protocol: 'ISO2015',
    candidates: ['ISO2015', 'ISO2023', 'ISO', 'EN15004_24'],
    note: 'RackVol usa el flujo ISO 14520 (Anexo E); en FanTestic elija la edición ISO vigente (ISO2015, ISO2023 o la norma EN 15004 adoptada localmente).',
  },
};

/** Traduce el método de hold seleccionado (o el modelo de RackVol en modo automático). */
function mapHoldMethod(
  fanTest: FanTestConfig,
  configured: WorkspaceState['project']['fanTesticHoldCalculation']
): string {
  const method =
    configured === 'auto'
      ? fanTest.holdModel === 'continuous'
        ? 'continuous'
        : 'descending'
      : configured;
  if (method === 'continuous') return 'Continuous Mixing';
  if (method === 'extended') return 'Extended Discharge';
  return 'Descending Interface';
}

const FLOODED_VOLUME_LABELS: Record<
  WorkspaceState['project']['floodedVolumeBasis'],
  string
> = {
  protectedNet: 'Volumen neto protegido',
  net: 'Volumen neto total',
  gross: 'Volumen bruto total',
};

function floodedVolumeFor(metrics: RoomMetrics, basis: WorkspaceState['project']['floodedVolumeBasis']): number {
  if (basis === 'gross') return metrics.grossVolume;
  if (basis === 'net') return metrics.netVolume;
  return metrics.protectedNetVolume;
}

function signedPressure(reading: FanTestReading): number {
  return reading.direction === 'depressurize'
    ? -Math.abs(reading.inducedPressurePa)
    : Math.abs(reading.inducedPressurePa);
}

function manualSamples(fanTest: FanTestConfig): FanTesticSample[] {
  return fanTest.readings
    .filter((r) => r.source === 'manual')
    .map((r) => ({
      direction: r.direction,
      inducedPressurePaSigned: signedPressure(r),
      flowM3h: r.flowM3h,
    }));
}

export function buildFanTesticHandoff(
  state: WorkspaceState,
  metrics: RoomMetrics,
  results: FanTestResults
): FanTesticHandoff {
  const { room, environment, fanTest, gasAgent } = state;
  const project = state.project;
  const spec = GAS_AGENTS.find((a) => a.id === gasAgent) ?? GAS_AGENTS[0];
  const air = computeAirProperties(environment);
  const protocol = PROTOCOL_MAP[fanTest.standard];
  const agentMeta = FANTESTIC_AGENT_MAP[gasAgent];
  const samples = manualSamples(fanTest);
  const excludedDemo = fanTest.readings.filter((r) => r.source === 'simulated').length;
  const floodedHeight = metrics.usableHeight;
  const requiredProtectedHeight = metrics.effectiveProtectedHeight;
  const default90Pct = floodedHeight * 0.9;
  const floodedVolumeBasis = project.floodedVolumeBasis;
  const maximumFloodedVolume = floodedVolumeFor(metrics, floodedVolumeBasis);
  const holdCalculationMethod = mapHoldMethod(fanTest, project.fanTesticHoldCalculation);
  const preTest = buildPreTestAssessment({
    room,
    environment,
    metrics,
    gasAgent,
    fanTest,
    features: state.features,
  });

  return {
    schema: FANTESTIC_HANDOFF_VERSION,
    generatedAt: new Date().toISOString(),
    disclaimer:
      'Guía de traspaso generada por RackVol. No es un archivo .fxml ni un informe certificado; los cálculos y el informe final deben realizarse en FanTestic Integrity y validarse con el AHJ.',
    protocol: {
      rackvolStandard: INTEGRITY_STANDARD_META[fanTest.standard].label,
      fanTesticProtocol: protocol.protocol,
      candidates: protocol.candidates,
      note: protocol.note,
    },
    buildingAndExtinguishant: {
      buildingDescription: project.buildingDescription,
      enclosureDescription: `${room.name} · ${fmtNum(room.width)} × ${fmtNum(room.length)} m, altura útil ${fmtNum(metrics.usableHeight)} m`,
      buildingAddress: project.buildingAddress,
      customerDetails: project.customerDetails,
      elevationAboveSeaLevelM: environment.elevationMsnm,
      maximumFloodedVolumeM3: maximumFloodedVolume,
      floodedVolumeBasis,
      maximumFloodedHeightM: floodedHeight,
      requiredProtectedHeightM: requiredProtectedHeight,
      override90PctRequired:
        Math.abs(requiredProtectedHeight - default90Pct) > 0.01,
      designTemperatureC: environment.tempMedian,
      biasPressureDuringHoldPa: fanTest.holdBiasPressurePa,
      enclosurePressureLimitPa: fanTest.enclosurePressureLimitPa,
    },
    agent: {
      rackvolAgent: gasAgent,
      fanTesticAgent: agentMeta.name,
      fanTesticAgentNote: agentMeta.note,
      designConcentrationPct: fanTest.designConcPct,
      initialConcentrationPct: fanTest.initialConcPct,
      minimumConcentrationPct: fanTest.minimumHoldConcPct,
      specifiedHoldTimeMin: fanTest.requiredHoldTimeMin,
      holdCalculationMethod,
      holdCalculationSource:
        project.fanTesticHoldCalculation === 'auto' ? 'auto' : 'manual',
      rackvolHoldModel: fanTest.holdModel,
      rackvolDischargeTimeSec: fanTest.dischargeTimeSec,
    },
    totalEnclosureLeakage: {
      testDateTime: project.testDateTime,
      operatorName: project.operatorName,
      biasPressureDuringFanTestPa: fanTest.testBaselinePressurePa,
      temperatureInitialInsideC: fanTest.testInsideTempC,
      temperatureInitialOutsideC: fanTest.testOutsideTempC,
      atmosphericPressureKpa: air.barometricKpa,
      operatorLocation: project.operatorLocation === '' ? null : project.operatorLocation,
      targetPressuresPa: INTEGRITY_PRESSURE_POINTS[fanTest.standard],
      samples,
      manualSampleCount: samples.length,
      excludedDemoSampleCount: excludedDemo,
      baselineNote:
        'Introduzca el bias pressure del ensayo y presiones inducidas con signo (negativas al despresurizar). Si el manómetro ya restó [Baseline], bórrelo antes de tomar lecturas para evitar doble corrección.',
    },
    lowerLeaksReference: {
      lowerLeakageFractionF: fanTest.lowerLeakageFraction,
      bclaCm2: fanTest.bclaCm2,
      measuredEqLA10Cm2: results.elaCm2,
      measuredExponent: results.leakExponent,
      estimatedHoldTimeMin: results.estimatedHoldTimeMin,
      note: 'F y BCLA son referencias de RackVol; en FanTestic use la pestaña Add Lower leaks Test si el ensayo total lo requiere. La estimación de hold de RackVol no certifica.',
    },
    rackvolReference: {
      netVolumeM3: metrics.netVolume,
      protectedNetVolumeM3: metrics.protectedNetVolume,
      usableHeightM: metrics.usableHeight,
      effectiveProtectedHeightM: metrics.effectiveProtectedHeight,
      finishedFloorY: metrics.finishedFloorY,
      ceilingBottomY: metrics.ceilingBottomY,
      ceilingPlenumVolumeM3: metrics.ceilingPlenumVolume,
      raisedFloorPlenumVolumeM3: metrics.raisedFloorPlenumVolume,
      featureWarnings: metrics.featureWarnings,
    },
    preTest: {
      disclaimer: preTest.disclaimer,
      dataSource: preTest.dataSource,
      dataSourceLabel: preTest.dataSourceLabel,
      uncertaintyPct: preTest.uncertaintyPct,
      protocolLabel: preTest.protocolLabel,
      targetPressuresPa: preTest.targetPressuresPa,
      requiredHoldTimeMin: preTest.requiredHoldTimeMin,
      scenarios: preTest.scenarios.map((sc) => ({
        id: sc.id,
        label: sc.label,
        elaFactor: sc.elaFactor,
        ela10Cm2: sc.ela10Cm2,
        k1: sc.k1,
        exponent: sc.exponent,
        holdTimeMin: sc.holdTimeMin,
        maxAllowableEla10Cm2: sc.maxAllowableEla10Cm2,
        peakPressurePa: sc.venting.peakPressurePa,
        requiredVentArea125Cm2: sc.venting.requiredVentArea125Cm2,
        installedPrvAreaCm2: sc.installedPrvAreaCm2,
        feasibility: sc.feasibility,
        feasibilityLabel: sc.feasibilityLabel,
        summary: sc.summary,
      })),
      checklistSummary: preTest.checklistSummary,
      checklist: preTest.checklist.map((item) => ({
        id: item.id,
        label: item.label,
        status: item.status,
        detail: item.detail,
      })),
      risks: preTest.risks,
      measurementPlan: preTest.measurementPlan,
    },
    notes: [
      `Agente RackVol: ${gasAgent} (${spec.note} · ${spec.composition}).`,
      `La curva Q-P contiene ${samples.length} lectura(s) manual(es); ${excludedDemo} lectura(s) DEMO se excluyen del traspaso.`,
      `Volumen inundado seleccionado: ${FLOODED_VOLUME_LABELS[floodedVolumeBasis]} (${fmtNum(maximumFloodedVolume)} m³).`,
      project.testDateTime
        ? `Fecha/hora del ensayo registrada: ${project.testDateTime}.`
        : 'Sin fecha/hora de ensayo en los metadatos; complétela en FanTestic.',
      project.operatorLocation === ''
        ? 'La ubicación del operador está pendiente de confirmar en campo (afecta la interpretación del signo de presión).'
        : `Ubicación del operador: ${project.operatorLocation === 'inside' ? 'dentro del recinto' : 'fuera del recinto'}.`,
      'Revise en FanTestic las condiciones de hold (temperatura de diseño, bias y método de cálculo) antes de calcular.',
      'La sección de pre-ensayo (escenarios A/B/C, checklist y plan de medición) es orientativa de screening y no sustituye la medición en sitio ni el cálculo en FanTestic.',
      'RackVol no genera .fxml: el archivo .fxml debe crearlo y guardarlo FanTestic Integrity.',
    ],
  };
}

/** Filas etiqueta/valor para la ficha copiable y para el JSON de traspaso. */
export function buildFanTesticFieldRows(handoff: FanTesticHandoff): FanTesticFieldRow[] {
  const b = handoff.buildingAndExtinguishant;
  const a = handoff.agent;
  const t = handoff.totalEnclosureLeakage;
  const l = handoff.lowerLeaksReference;
  const r = handoff.rackvolReference;
  const rows: FanTesticFieldRow[] = [
    {
      section: 'Protocolo',
      field: 'Protocolo en RackVol',
      value: handoff.protocol.rackvolStandard,
      unit: '',
    },
    {
      section: 'Protocolo',
      field: 'Protocolo sugerido en FanTestic Integrity',
      value: handoff.protocol.fanTesticProtocol,
      unit: '',
      note: handoff.protocol.note,
    },
    {
      section: 'Building and Extinguishant details',
      field: 'Building description',
      value: b.buildingDescription || '(completar en FanTestic)',
      unit: '',
    },
    {
      section: 'Building and Extinguishant details',
      field: 'Enclosure Description',
      value: b.enclosureDescription,
      unit: '',
    },
    {
      section: 'Building and Extinguishant details',
      field: 'Building Address',
      value: b.buildingAddress || '(completar en FanTestic)',
      unit: '',
    },
    {
      section: 'Building and Extinguishant details',
      field: 'Customer details',
      value: b.customerDetails || '(completar en FanTestic)',
      unit: '',
    },
    {
      section: 'Building and Extinguishant details',
      field: 'Elevation above sea level',
      value: fmtNum(b.elevationAboveSeaLevelM, 0),
      unit: 'm',
    },
    {
      section: 'Building and Extinguishant details',
      field: 'Maximum flooded volume',
      value: fmtNum(b.maximumFloodedVolumeM3),
      unit: 'm³',
      note: `Base elegida en RackVol: ${FLOODED_VOLUME_LABELS[b.floodedVolumeBasis]}. Confirme en FanTestic si el volumen inundado debe excluir plenums o racks.`,
    },
    {
      section: 'Building and Extinguishant details',
      field: 'Maximum flooded height',
      value: fmtNum(b.maximumFloodedHeightM),
      unit: 'm',
    },
    {
      section: 'Building and Extinguishant details',
      field: 'Required protected height',
      value: fmtNum(b.requiredProtectedHeightM),
      unit: 'm',
      note: b.override90PctRequired
        ? 'Difiere del 90 % automático de FanTestic: marque "Over-ride default value of 90% of flooded height" y verifique con el AHJ.'
        : 'Coincide aproximadamente con el 90 % de la altura inundada.',
    },
    {
      section: 'Building and Extinguishant details',
      field: 'Design temperature',
      value: fmtNum(b.designTemperatureC, 1),
      unit: '°C',
      note: 'RackVol usa la temperatura mediana anual como valor conservador de partida; confirmar con el diseño.',
    },
    {
      section: 'Building and Extinguishant details',
      field: 'Bias pressure during hold time',
      value: fmtNum(b.biasPressureDuringHoldPa, 1),
      unit: 'Pa',
    },
    {
      section: 'Agent',
      field: 'Agent',
      value: a.fanTesticAgent,
      unit: '',
      note: a.fanTesticAgentNote,
    },
    {
      section: 'Agent',
      field: 'Design concentration',
      value: fmtNum(a.designConcentrationPct, 2),
      unit: '%',
    },
    {
      section: 'Agent',
      field: 'Initial concentration',
      value: fmtNum(a.initialConcentrationPct, 2),
      unit: '%',
    },
    {
      section: 'Agent',
      field: 'Minimum concentration',
      value: fmtNum(a.minimumConcentrationPct, 2),
      unit: '%',
    },
    {
      section: 'Agent',
      field: 'Specified hold time',
      value: fmtNum(a.specifiedHoldTimeMin, 1),
      unit: 'min',
    },
    {
      section: 'Agent',
      field: 'Calculate Hold time result using',
      value: a.holdCalculationMethod,
      unit: '',
      note:
        (a.holdCalculationSource === 'manual'
          ? 'Método seleccionado explícitamente para FanTestic. '
          : 'Método derivado automáticamente del modelo de RackVol. ') +
        (a.rackvolHoldModel === 'wide'
          ? 'RackVol usó interfase difusa; FanTestic aplica su cálculo He estándar. Revisar overrides.'
          : a.rackvolHoldModel === 'sharp'
            ? 'RackVol usó interfase afilada; en FanTestic puede requerir "Over-ride (He) calculation".'
            : 'RackVol usó mezcla continua simplificada.'),
    },
    {
      section: 'Hold time analysis: Total Enclosure Leakage',
      field: 'Test date/time',
      value: t.testDateTime || '(completar en FanTestic)',
      unit: '',
      note: t.testDateTime
        ? 'Fecha/hora local registrada en los metadatos del proyecto.'
        : 'Puede completar la fecha/hora en los datos del proyecto de la ficha.',
    },
    {
      section: 'Hold time analysis: Total Enclosure Leakage',
      field: 'Operator',
      value: t.operatorName || '(completar en FanTestic)',
      unit: '',
      note: 'Nombre del operador registrado en RackVol; verifique si FanTestic lo solicita en otro campo del informe.',
    },
    {
      section: 'Hold time analysis: Total Enclosure Leakage',
      field: 'Bias pressure during fan test',
      value: fmtNum(t.biasPressureDuringFanTestPa, 1),
      unit: 'Pa',
      note: t.baselineNote,
    },
    {
      section: 'Hold time analysis: Total Enclosure Leakage',
      field: 'Temperature, initial (inside)',
      value: fmtNum(t.temperatureInitialInsideC, 1),
      unit: '°C',
    },
    {
      section: 'Hold time analysis: Total Enclosure Leakage',
      field: 'Temperature, initial (outside)',
      value: fmtNum(t.temperatureInitialOutsideC, 1),
      unit: '°C',
    },
    {
      section: 'Hold time analysis: Total Enclosure Leakage',
      field: 'Atmospheric pressure',
      value: fmtNum(t.atmosphericPressureKpa, 2),
      unit: 'kPa',
      note: 'Calculada desde la elevación con atmósfera estándar; puede reemplazarse por dato meteorológico local.',
    },
    {
      section: 'Hold time analysis: Total Enclosure Leakage',
      field: 'Operator location',
      value: t.operatorLocation ?? '(confirmar en campo)',
      unit: '',
      note: 'FanTestic usa la ubicación del operador para interpretar el signo de la presión inducida.',
    },
    {
      section: 'Hold time analysis: Total Enclosure Leakage',
      field: 'Objetivos de presión',
      value: t.targetPressuresPa.join(' / '),
      unit: 'Pa (+ y −)',
    },
    {
      section: 'Hold time analysis: Total Enclosure Leakage',
      field: 'Lecturas manuales Q-P',
      value: `${t.manualSampleCount} (${t.excludedDemoSampleCount} DEMO excluidas)`,
      unit: 'puntos',
    },
    {
      section: 'Lower leaks reference',
      field: 'Fraction F (RackVol)',
      value: fmtNum(l.lowerLeakageFractionF, 2),
      unit: '',
      note: l.note,
    },
    {
      section: 'Lower leaks reference',
      field: 'BCLA (RackVol)',
      value: l.bclaCm2 === null ? '—' : fmtNum(l.bclaCm2, 1),
      unit: 'cm²',
    },
    {
      section: 'Lower leaks reference',
      field: 'EqLA₁₀ / n (RackVol)',
      value: `${fmtNum(l.measuredEqLA10Cm2, 1)} cm² · n=${fmtNum(l.measuredExponent, 3)}`,
      unit: '',
    },
    {
      section: 'Referencias RackVol',
      field: 'Volumen neto / protegido',
      value: `${fmtNum(r.netVolumeM3)} / ${fmtNum(r.protectedNetVolumeM3)}`,
      unit: 'm³',
    },
    {
      section: 'Referencias RackVol',
      field: 'Piso terminado / cielo falso / altura útil',
      value: `${fmtNum(r.finishedFloorY)} / ${fmtNum(r.ceilingBottomY)} / ${fmtNum(r.usableHeightM)}`,
      unit: 'm',
    },
    ...(() => {
      const p = handoff.preTest;
      const base = p.scenarios.find((sc) => sc.id === 'A');
      const b = p.scenarios.find((sc) => sc.id === 'B');
      const c = p.scenarios.find((sc) => sc.id === 'C');
      const scenarioLine = (sc: typeof base) =>
        sc
          ? `${sc.feasibilityLabel} · EqLA₁₀ ${fmtNum(sc.ela10Cm2, 1)} cm² · Hold ${sc.holdTimeMin === null ? '—' : `${fmtNum(sc.holdTimeMin, 1)} min`} · Pico ${fmtNum(sc.peakPressurePa, 0)} Pa`
          : '—';
      return [
        {
          section: 'Pre-ensayo (screening)',
          field: 'Origen de la curva Q-P',
          value: p.dataSourceLabel,
          unit: '',
          note: `Banda de incertidumbre de screening ±${Math.round(p.uncertaintyPct * 100)} %; no es confianza estadística certificada.`,
        },
        {
          section: 'Pre-ensayo (screening)',
          field: 'Escenario A · Base actual',
          value: scenarioLine(base),
          unit: '',
          note: base?.summary,
        },
        {
          section: 'Pre-ensayo (screening)',
          field: 'Escenario B · Fuga +50 %',
          value: scenarioLine(b),
          unit: '',
          note: b?.summary,
        },
        {
          section: 'Pre-ensayo (screening)',
          field: 'Escenario C · Sellado −35 %',
          value: scenarioLine(c),
          unit: '',
          note: c?.summary,
        },
        {
          section: 'Pre-ensayo (screening)',
          field: 'Checklist de preparación y riesgos',
          value: `${p.checklistSummary.ok} ok · ${p.checklistSummary.warn} avisos · ${p.checklistSummary.fail} por revisar · ${p.checklistSummary.pending} pendientes`,
          unit: '',
          note: p.risks.length > 0 ? p.risks.join(' | ') : 'Sin riesgos destacados con los datos actuales.',
        },
      ];
    })(),
  ];
  return rows;
}

/** Guía de texto plano lista para copiar y transcribir en FanTestic Integrity. */
export function buildFanTesticFieldGuide(handoff: FanTesticHandoff): string {
  const rows = buildFanTesticFieldRows(handoff);
  const sections: string[] = [];
  const lines: string[] = [
    '=== RackVol · Guía de traspaso a FanTestic Integrity ===',
    handoff.disclaimer,
    '',
  ];

  for (const row of rows) {
    if (sections[sections.length - 1] !== row.section) {
      sections.push(row.section);
      lines.push(`[${row.section}]`);
    }
    const unit = row.unit ? ` ${row.unit}` : '';
    lines.push(`${row.field}: ${row.value}${unit}`);
    if (row.note) lines.push(`  Nota: ${row.note}`);
  }

  lines.push('', '[Lecturas manuales para Hold time analysis · signo FanTestic]');
  if (handoff.totalEnclosureLeakage.samples.length === 0) {
    lines.push('Sin lecturas manuales (las lecturas DEMO no se traspasan).');
  } else {
    lines.push('Dirección\tPresión inducida (Pa)\tFlow (m³/h)');
    for (const s of handoff.totalEnclosureLeakage.samples) {
      lines.push(
        `${s.direction === 'pressurize' ? 'Presurizar +' : 'Despresurizar -'}\t${fmtNum(s.inducedPressurePaSigned, 2)}\t${fmtNum(s.flowM3h, 2)}`
      );
    }
  }

  lines.push('', '[Plan de medición de pre-ensayo · screening]');
  if (handoff.preTest.measurementPlan.length === 0) {
    lines.push('Sin plan de medición generado.');
  } else {
    handoff.preTest.measurementPlan.forEach((step, idx) => lines.push(`${idx + 1}. ${step}`));
  }

  lines.push('', '[Notas de traspaso]');
  for (const note of handoff.notes) lines.push(`- ${note}`);
  if (handoff.rackvolReference.featureWarnings.length > 0) {
    lines.push(
      `- Advertencias de estructura: ${handoff.rackvolReference.featureWarnings.join(' | ')}`
    );
  }
  return lines.join('\n');
}

/**
 * CSV de lecturas manuales en formato de introducción manual de FanTestic:
 * presión inducida con signo (negativa al despresurizar) y caudal en m³/h.
 * Las lecturas DEMO se excluyen deliberadamente.
 */
export function buildFanTesticReadingsCsv(state: WorkspaceState): {
  csv: string;
  manualCount: number;
  excludedDemoCount: number;
} {
  const samples = manualSamples(state.fanTest);
  const excludedDemoCount = state.fanTest.readings.filter(
    (r) => r.source === 'simulated'
  ).length;
  const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const rows = [
    ['direction', 'induced_pressure_Pa', 'flow_m3h'],
    ...samples.map((s) => [
      s.direction,
      fmtNum(s.inducedPressurePaSigned, 2),
      fmtNum(s.flowM3h, 2),
    ]),
  ];
  // BOM para que Excel respete tildes; los números no se alteran.
  return {
    csv: `\ufeff${rows.map((r) => r.map(quote).join(',')).join('\r\n')}`,
    manualCount: samples.length,
    excludedDemoCount,
  };
}

/** Descarga un archivo de texto generado en el navegador. */
export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
