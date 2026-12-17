import {
  FanTestConfig,
  FanTestDirection,
  FanTestReading,
  INTEGRITY_PRESSURE_POINTS,
  INTEGRITY_STANDARD_META,
  IntegrityStandard,
  LEAK_PROFILES,
} from '../types/rackvol';

const DISCHARGE_COEFFICIENT = 0.61;
const REFERENCE_DENSITY_KG_M3 = 1.2;
const REFERENCE_PRESSURE_PA = 10;

export interface LeakageCurveFit {
  direction: FanTestDirection;
  pointCount: number;
  exponent: number;
  coefficientM3hPerPaN: number;
  rSquared: number;
  correlation: number;
  pressureMinPa: number;
  pressureMaxPa: number;
  flowAt10PaM3h: number;
  equivalentLeakageArea10Cm2: number;
  valid: boolean;
}

export interface QaCheckItem {
  id: string;
  label: string;
  value: string;
  status: 'ok' | 'warn' | 'fail' | 'pending';
  hint: string;
}

export interface FanTestAnalysis {
  standard: IntegrityStandard;
  baselineLimitPa: number;
  baselinePass: boolean;
  pressurize: LeakageCurveFit | null;
  depressurize: LeakageCurveFit | null;
  averageEla10Cm2: number | null;
  averageEla125Cm2: number | null;
  averageEfLa4Cm2: number | null;
  averageExponent: number | null;
  averageCoefficientM3hPerPaN: number | null;
  flowAt50PaM3h: number | null;
  pressureRatio: number | null;
  exponentDelta: number | null;
  pressurizeCount: number;
  depressurizeCount: number;
  requiredPerDirection: number;
  protocolComplete: boolean;
  usableCurve: boolean;
  manualReadingCount: number;
  simulatedReadingCount: number;
  directionalDifferencePct: number | null;
  qaChecks: QaCheckItem[];
  flags: string[];
}

function safeR2(actual: number[], predicted: number[]): number {
  if (actual.length < 2) return 0;
  const mean = actual.reduce((s, v) => s + v, 0) / actual.length;
  const ssTot = actual.reduce((s, v) => s + (v - mean) ** 2, 0);
  const ssRes = actual.reduce((s, v, i) => s + (v - predicted[i]) ** 2, 0);
  if (ssTot <= 1e-12) return ssRes <= 1e-8 ? 1 : 0;
  return Math.max(0, Math.min(1, 1 - ssRes / ssTot));
}

function fitDirection(
  direction: FanTestDirection,
  readings: FanTestReading[]
): LeakageCurveFit | null {
  const points = readings.filter(
    (r) =>
      r.direction === direction &&
      Number.isFinite(r.inducedPressurePa) &&
      Number.isFinite(r.flowM3h) &&
      r.inducedPressurePa > 0 &&
      r.flowM3h > 0
  );
  if (points.length < 2) return null;

  const xs = points.map((p) => Math.log(p.inducedPressurePa));
  const ys = points.map((p) => Math.log(p.flowM3h));
  const meanX = xs.reduce((s, v) => s + v, 0) / xs.length;
  const meanY = ys.reduce((s, v) => s + v, 0) / ys.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx <= 1e-12) return null;

  const exponent = sxy / sxx;
  const intercept = meanY - exponent * meanX;
  const coefficientM3hPerPaN = Math.exp(intercept);
  const predicted = xs.map((x) => intercept + exponent * x);
  const rSquared = safeR2(ys, predicted);
  const correlation = syy <= 1e-12 ? 1 : Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
  const flowAt10PaM3h = coefficientM3hPerPaN * Math.pow(REFERENCE_PRESSURE_PA, exponent);
  const flowAt10M3s = flowAt10PaM3h / 3600;
  const refVelocityMps =
    DISCHARGE_COEFFICIENT *
    Math.sqrt((2 * REFERENCE_PRESSURE_PA) / REFERENCE_DENSITY_KG_M3);
  const equivalentLeakageArea10Cm2 = (flowAt10M3s / refVelocityMps) * 10000;
  const pressureMinPa = Math.min(...points.map((p) => p.inducedPressurePa));
  const pressureMaxPa = Math.max(...points.map((p) => p.inducedPressurePa));

  return {
    direction,
    pointCount: points.length,
    exponent,
    coefficientM3hPerPaN,
    rSquared,
    correlation,
    pressureMinPa,
    pressureMaxPa,
    flowAt10PaM3h,
    equivalentLeakageArea10Cm2,
    valid:
      Number.isFinite(exponent) &&
      Number.isFinite(coefficientM3hPerPaN) &&
      exponent >= 0.35 &&
      exponent <= 1.1 &&
      rSquared >= 0.9,
  };
}

function hasTargetCoverage(
  readings: FanTestReading[],
  direction: FanTestDirection,
  targets: number[]
): boolean {
  const pressures = readings
    .filter((r) => r.direction === direction && r.inducedPressurePa > 0)
    .map((r) => r.inducedPressurePa);
  return targets.every((target) =>
    pressures.some((p) => Math.abs(p - target) <= Math.max(1.0, target * 0.05))
  );
}

export function analyzeFanTestReadings(fanTest: FanTestConfig): FanTestAnalysis {
  const meta = INTEGRITY_STANDARD_META[fanTest.standard];
  const targets = INTEGRITY_PRESSURE_POINTS[fanTest.standard];
  const pressurizeCount = fanTest.readings.filter((r) => r.direction === 'pressurize').length;
  const depressurizeCount = fanTest.readings.filter((r) => r.direction === 'depressurize').length;
  const manualReadingCount = fanTest.readings.filter((r) => r.source === 'manual').length;
  const simulatedReadingCount = fanTest.readings.filter((r) => r.source === 'simulated').length;
  const pressurize = fitDirection('pressurize', fanTest.readings);
  const depressurize = fitDirection('depressurize', fanTest.readings);
  const baselinePass = Math.abs(fanTest.testBaselinePressurePa) < meta.baselineLimitPa;
  const flags: string[] = [];

  if (!baselinePass) {
    flags.push(
      `Baseline ${fanTest.testBaselinePressurePa.toFixed(1)} Pa excede el límite de referencia (<${meta.baselineLimitPa} Pa). Repita sin viento/HVAC.`
    );
  }
  if (!pressurize || pressurizeCount < 2) {
    flags.push('Faltan al menos dos puntos válidos de presurización para ajustar la curva.');
  } else if (pressurize.exponent < 0.45 || pressurize.exponent > 1.05) {
    flags.push(`Exponente de presurización atípico (n=${pressurize.exponent.toFixed(3)}); revise rango, tubos y caudal.`);
  }
  if (!depressurize || depressurizeCount < 2) {
    flags.push('Faltan al menos dos puntos válidos de despresurización para ajustar la curva.');
  } else if (depressurize.exponent < 0.45 || depressurize.exponent > 1.05) {
    flags.push(`Exponente de despresurización atípico (n=${depressurize.exponent.toFixed(3)}); revise rango, tubos y caudal.`);
  }

  const pressTargetsCovered = hasTargetCoverage(fanTest.readings, 'pressurize', targets);
  const depressTargetsCovered = hasTargetCoverage(fanTest.readings, 'depressurize', targets);
  if (!pressTargetsCovered) flags.push(`Faltan objetivos de presión en presurización (${targets.join(', ')} Pa).`);
  if (!depressTargetsCovered) flags.push(`Faltan objetivos de presión en despresurización (${targets.join(', ')} Pa).`);

  let averageEla10Cm2: number | null = null;
  let averageEla125Cm2: number | null = null;
  let averageEfLa4Cm2: number | null = null;
  let averageExponent: number | null = null;
  let averageCoefficientM3hPerPaN: number | null = null;
  let flowAt50PaM3h: number | null = null;
  let directionalDifferencePct: number | null = null;
  let exponentDelta: number | null = null;

  const validPressures = fanTest.readings
    .filter((r) => r.inducedPressurePa > 0)
    .map((r) => r.inducedPressurePa);
  const pressureRatio =
    validPressures.length >= 2
      ? Math.max(...validPressures) / Math.max(0.1, Math.min(...validPressures))
      : null;

  if (pressurize && depressurize) {
    averageEla10Cm2 = (pressurize.equivalentLeakageArea10Cm2 + depressurize.equivalentLeakageArea10Cm2) / 2;
    averageExponent = (pressurize.exponent + depressurize.exponent) / 2;
    exponentDelta = Math.abs(pressurize.exponent - depressurize.exponent);
    averageCoefficientM3hPerPaN =
      (pressurize.coefficientM3hPerPaN + depressurize.coefficientM3hPerPaN) / 2;
    flowAt50PaM3h =
      (pressurize.coefficientM3hPerPaN * Math.pow(50, pressurize.exponent) +
        depressurize.coefficientM3hPerPaN * Math.pow(50, depressurize.exponent)) /
      2;

    const q125AvgM3s =
      ((pressurize.coefficientM3hPerPaN * Math.pow(125, pressurize.exponent) +
        depressurize.coefficientM3hPerPaN * Math.pow(125, depressurize.exponent)) /
        2) /
      3600;
    averageEla125Cm2 =
      (q125AvgM3s / (DISCHARGE_COEFFICIENT * Math.sqrt((2 * 125) / REFERENCE_DENSITY_KG_M3))) * 10000;

    const q4AvgM3s =
      ((pressurize.coefficientM3hPerPaN * Math.pow(4, pressurize.exponent) +
        depressurize.coefficientM3hPerPaN * Math.pow(4, depressurize.exponent)) /
        2) /
      3600;
    averageEfLa4Cm2 =
      (q4AvgM3s / Math.sqrt((2 * 4) / REFERENCE_DENSITY_KG_M3)) * 10000;

    const avgArea = Math.max(1e-6, averageEla10Cm2);
    directionalDifferencePct =
      (Math.abs(pressurize.equivalentLeakageArea10Cm2 - depressurize.equivalentLeakageArea10Cm2) /
        avgArea) *
      100;
    if (directionalDifferencePct > 20) {
      flags.push(
        `Diferencia de ELA entre direcciones ${directionalDifferencePct.toFixed(0)}%; inspeccione puertas, damper y sesgo de presión.`
      );
    }
  }

  if (pressurize && pressurize.rSquared < 0.95) {
    flags.push(`Ajuste de presurización disperso (R²=${pressurize.rSquared.toFixed(3)}); sostenga más tiempo cada punto.`);
  }
  if (depressurize && depressurize.rSquared < 0.95) {
    flags.push(`Ajuste de despresurización disperso (R²=${depressurize.rSquared.toFixed(3)}); sostenga más tiempo cada punto.`);
  }

  const protocolComplete =
    baselinePass &&
    pressurizeCount >= meta.readingsPerDirection &&
    depressurizeCount >= meta.readingsPerDirection &&
    pressTargetsCovered &&
    depressTargetsCovered;
  const usableCurve = Boolean(
    baselinePass && pressurize?.valid && depressurize?.valid && averageEla10Cm2 && averageExponent
  );

  // Lista de control de calidad QA al estilo FanTestic Integrity
  const minR2 =
    pressurize && depressurize
      ? Math.min(pressurize.rSquared, depressurize.rSquared)
      : pressurize?.rSquared ?? depressurize?.rSquared ?? null;

  const qaChecks: QaCheckItem[] = [
    {
      id: 'baseline',
      label: 'Baseline (P_bt)',
      value: `${fanTest.testBaselinePressurePa.toFixed(1)} Pa`,
      status: baselinePass ? 'ok' : 'fail',
      hint: `Límite ${meta.label}: < ${meta.baselineLimitPa} Pa`,
    },
    {
      id: 'points',
      label: 'Cobertura (+ / −)',
      value: `${pressurizeCount}/${meta.readingsPerDirection} · ${depressurizeCount}/${meta.readingsPerDirection}`,
      status:
        pressurizeCount >= meta.readingsPerDirection && depressurizeCount >= meta.readingsPerDirection && pressTargetsCovered && depressTargetsCovered
          ? 'ok'
          : pressurizeCount + depressurizeCount === 0
            ? 'pending'
            : 'warn',
      hint: `Objetivos: ${targets.join(', ')} Pa`,
    },
    {
      id: 'ratio',
      label: 'Rango ΔP (Pmax/Pmin)',
      value: pressureRatio === null ? '—' : `${pressureRatio.toFixed(1)}:1`,
      status:
        pressureRatio === null
          ? 'pending'
          : pressureRatio >= 4.5
            ? 'ok'
            : pressureRatio >= 2.5
              ? 'warn'
              : 'fail',
      hint: 'Recomendado ≥ 5:1 para estabilizar n',
    },
    {
      id: 'exponent',
      label: 'Exponente n medio',
      value: averageExponent === null ? '—' : averageExponent.toFixed(3),
      status:
        averageExponent === null
          ? 'pending'
          : averageExponent >= 0.48 && averageExponent <= 0.85
            ? 'ok'
            : averageExponent >= 0.45 && averageExponent <= 1.0
              ? 'warn'
              : 'fail',
      hint: 'Rango típico físico: 0.50 – 0.85',
    },
    {
      id: 'r2',
      label: 'Ajuste log-log (R²)',
      value: minR2 === null ? '—' : minR2.toFixed(4),
      status: minR2 === null ? 'pending' : minR2 >= 0.99 ? 'ok' : minR2 >= 0.95 ? 'warn' : 'fail',
      hint: 'Óptimo ≥ 0.990 · aceptable ≥ 0.950',
    },
    {
      id: 'agreement',
      label: 'Acuerdo + vs −',
      value: directionalDifferencePct === null ? '—' : `±${directionalDifferencePct.toFixed(1)}%`,
      status:
        directionalDifferencePct === null
          ? 'pending'
          : directionalDifferencePct <= 10
            ? 'ok'
            : directionalDifferencePct <= 20
              ? 'warn'
              : 'fail',
      hint: 'Ideal ≤ 10 % · revisar dampers si > 20 %',
    },
  ];

  return {
    standard: fanTest.standard,
    baselineLimitPa: meta.baselineLimitPa,
    baselinePass,
    pressurize,
    depressurize,
    averageEla10Cm2,
    averageEla125Cm2,
    averageEfLa4Cm2,
    averageExponent,
    averageCoefficientM3hPerPaN,
    flowAt50PaM3h,
    pressureRatio,
    exponentDelta,
    pressurizeCount,
    depressurizeCount,
    requiredPerDirection: meta.readingsPerDirection,
    protocolComplete,
    usableCurve,
    manualReadingCount,
    simulatedReadingCount,
    directionalDifferencePct,
    qaChecks,
    flags,
  };
}

export function simulateFanTestReadings(fanTest: FanTestConfig): FanTestReading[] {
  const targets = INTEGRITY_PRESSURE_POINTS[fanTest.standard];
  const assumedElaCm2 =
    fanTest.leakProfile === 'custom'
      ? Math.max(10, Math.min(2000, fanTest.customElaCm2))
      : LEAK_PROFILES[fanTest.leakProfile].elaCm2;
  const n = Math.max(0.5, Math.min(1.0, fanTest.leakExponent));
  const q10M3s =
    (assumedElaCm2 / 10000) *
    DISCHARGE_COEFFICIENT *
    Math.sqrt((2 * REFERENCE_PRESSURE_PA) / REFERENCE_DENSITY_KG_M3);
  const q10M3h = q10M3s * 3600;
  const now = Date.now();
  const result: FanTestReading[] = [];

  for (const direction of ['pressurize', 'depressurize'] as FanTestDirection[]) {
    targets.forEach((target, idx) => {
      // Tiny repeatable directional/instrument variation for a training data set.
      const directionFactor = direction === 'pressurize' ? 1.006 : 0.994;
      const measurementFactor = 1 + Math.sin((idx + 1) * 1.7 + (direction === 'pressurize' ? 0.2 : 0.8)) * 0.006;
      const inducedPressurePa = target * (1 + (direction === 'pressurize' ? 0.008 : -0.008));
      const flowM3h = q10M3h * Math.pow(inducedPressurePa / REFERENCE_PRESSURE_PA, n) * directionFactor * measurementFactor;
      result.push({
        id: `sim-${direction}-${now}-${idx}`,
        direction,
        inducedPressurePa,
        flowM3h,
        source: 'simulated',
        createdAt: new Date(now + result.length).toISOString(),
      });
    });
  }
  return result;
}

export function createManualFanReading(
  direction: FanTestDirection,
  inducedPressurePa: number,
  flowM3h: number
): FanTestReading {
  const now = Date.now();
  return {
    id: `manual-${now}-${Math.random().toString(36).slice(2, 7)}`,
    direction,
    inducedPressurePa: Math.max(0, inducedPressurePa),
    flowM3h: Math.max(0, flowM3h),
    source: 'manual',
    createdAt: new Date(now).toISOString(),
  };
}

/**
 * Importa lecturas pegadas desde CSV/TSV o portapapeles de hoja de cálculo.
 * Soporta formatos:
 * - direction, pressure_Pa, flow_m3h
 * - standard, direction, pressure_Pa, flow_m3h, ...
 * - pressure_Pa, flow_m3h (usa la dirección por defecto)
 */
export function parseReadingsText(
  raw: string,
  defaultDirection: FanTestDirection = 'pressurize'
): { readings: FanTestReading[]; skipped: number } {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const readings: FanTestReading[] = [];
  let skipped = 0;
  const now = Date.now();

  lines.forEach((line, idx) => {
    // Detectar separador (tab, punto y coma o coma)
    const sep = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const cols = line
      .split(sep)
      .map((c) => c.trim().replace(/^"|"$/g, ''));

    // Saltar encabezados
    if (/pressure|presión|presur|flow|caudal|standard|direction/i.test(cols[0]) && !/\d/.test(cols[0])) {
      return;
    }

    let dir: FanTestDirection = defaultDirection;
    let pStr = '';
    let qStr = '';

    const parseDir = (token: string): FanTestDirection | null => {
      const low = token.toLowerCase();
      if (low.includes('depres') || low.includes('despres') || low === '-' || low === 'neg') return 'depressurize';
      if (low.includes('pres') || low === '+' || low === 'pos') return 'pressurize';
      return null;
    };

    if (cols.length >= 4 && parseDir(cols[1])) {
      dir = parseDir(cols[1])!;
      pStr = cols[2];
      qStr = cols[3];
    } else if (cols.length >= 3 && parseDir(cols[0])) {
      dir = parseDir(cols[0])!;
      pStr = cols[1];
      qStr = cols[2];
    } else if (cols.length >= 2) {
      pStr = cols[0];
      qStr = cols[1];
    } else {
      skipped++;
      return;
    }

    const pRaw = Number(pStr.replace(',', '.'));
    const q = Number(qStr.replace(',', '.'));
    if (!Number.isFinite(pRaw) || !Number.isFinite(q) || pRaw === 0 || q <= 0) {
      skipped++;
      return;
    }
    if (pRaw < 0) dir = 'depressurize';
    readings.push({
      id: `imp-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      direction: dir,
      inducedPressurePa: Math.abs(pRaw),
      flowM3h: q,
      source: 'manual',
      createdAt: new Date(now + idx).toISOString(),
    });
  });

  return { readings, skipped };
}

export function getEffectiveElaCm2(fanTest: FanTestConfig, analysis = analyzeFanTestReadings(fanTest)): number {
  if (analysis.usableCurve && analysis.averageEla10Cm2) return analysis.averageEla10Cm2;
  if (fanTest.leakProfile === 'custom') {
    return Math.max(10, Math.min(2000, fanTest.customElaCm2));
  }
  return LEAK_PROFILES[fanTest.leakProfile].elaCm2;
}