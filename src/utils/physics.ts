import {
  AgentCategory,
  CYLINDER_SPECS,
  EnvironmentConfig,
  FanTestConfig,
  GasAgent,
  getGasAgentSpec,
  HoldModel,
  LEAK_PROFILES,
  RoomConfig,
  RoomMetrics,
} from '../types/rackvol';
import { analyzeFanTestReadings, FanTestAnalysis } from './fanTestAnalysis';
import { computeHoldTimeEstimate } from './holdTimeModel';

export { getEffectiveElaCm2 } from './fanTestAnalysis';

export interface AirProperties {
  /** Presión barométrica estimada (kPa) */
  barometricKpa: number;
  /** Factor de corrección por altitud (P / 101.325) */
  altitudeFactor: number;
  /** Factor de corrección por temperatura respecto a 20 °C */
  tempFactor: number;
  /** Densidad del aire húmedo (kg/m³) */
  airDensityKgM3: number;
  /** Presión de vapor actual (kPa) */
  vaporPressureKpa: number;
}

export interface FanTestResults {
  /** Fuente de la curva utilizada: ensayo multipunto o perfil hipotético de aprendizaje. */
  dataSource: 'manual-curve' | 'simulated-curve' | 'mixed-curve' | 'assumed-leak-profile';
  testAnalysis: FanTestAnalysis;
  elaCm2: number;
  elaM2: number;
  /** Caudal estimado en m³/h a targetPressurePa */
  airflowM3h: number;
  /** Caudal normalizado a 50 Pa (m³/h) */
  airflow50M3h: number;
  /** Renovaciones de aire por hora @ 50 Pa */
  ach50: number;
  /** Permeabilidad específica por área envolvente @ 50 Pa (m³/h·m²) */
  specificLeakageM3hM2: number;
  leakExponent: number;
  flowCoefficientM3hPerPaN: number;
  /** Estimación teórica/screening: nunca es un resultado certificado del estándar. */
  estimatedHoldTimeMin: number | null;
  holdModel: HoldModel;
  requiredHoldTimeMin: number;
  aboveReferenceTime: boolean;
  holdTimeStatus: 'estimated' | 'invalid-input' | 'insufficient-leakage-data';
  ratingLabel: string;
}

export interface GasSizingResults {
  agentId: GasAgent;
  category: AgentCategory;
  volumeUsedM3: number;
  concPct: number;
  /** Volumen libre teórico de agente en condiciones estándar (Nm³), solo gases inertes */
  agentNm3: number | null;
  /** Masa teórica requerida de agente (kg), solo halocarbonos: W = (V / S) * C/(100-C) * ACF */
  agentMassKg: number | null;
  /** Densidad requerida en recinto (kg/m³), solo halocarbonos */
  massPerM3Kg: number | null;
  /** Volumen específico de vapor S(T) (m³/kg), solo halocarbonos */
  specificVolumeM3Kg: number | null;
  /** Volumen líquido aproximado a 20 °C (L), referencia educativa para halocarbonos */
  liquidLitersApprox: number | null;
  /** Cilindros estimados (redondeado hacia arriba), solo gases inertes */
  cylindersNeeded: number | null;
  cylinderLabel: string;
  /** Oxígeno residual estimado post-descarga (%) */
  residualO2Pct: number;
  /** CO2 estimado en sala post-descarga (%) */
  co2PostPct: number;
  safetyBand: 'ok' | 'caution' | 'critical';
}

/**
 * Propiedades físicas del aire húmedo basadas en elevación (msnm),
 * temperatura actual (°C) y humedad relativa actual (%).
 */
export function computeAirProperties(env: EnvironmentConfig): AirProperties {
  const h = Math.max(-500, Math.min(9000, env.elevationMsnm));
  const tC = Math.max(-50, Math.min(70, env.tempCurrent));
  const tK = tC + 273.15;
  const rh = Math.max(0, Math.min(100, env.humidityCurrent)) / 100;

  // Atmósfera estándar ISA
  const pPa = 101325 * Math.pow(1 - 2.25577e-5 * h, 5.25588);
  const barometricKpa = pPa / 1000;

  // Presión de vapor saturado (ecuación de Tetens)
  const pSatKpa = 0.61078 * Math.exp((17.27 * tC) / (tC + 237.3));
  const vaporPressureKpa = rh * pSatKpa;
  const pDryPa = Math.max(100, pPa - vaporPressureKpa * 1000);

  // Densidad de mezcla aire seco + vapor de agua
  const Rd = 287.058;
  const Rv = 461.495;
  const airDensityKgM3 = pDryPa / (Rd * tK) + (vaporPressureKpa * 1000) / (Rv * tK);

  const altitudeFactor = barometricKpa / 101.325;
  const tempFactor = 293.15 / tK;

  return {
    barometricKpa,
    altitudeFactor,
    tempFactor,
    airDensityKgM3,
    vaporPressureKpa,
  };
}

/**
 * Modelo educativo transparente para prueba de integridad de envolvente (Fan Test Integrity).
 * Utiliza ley de orificio + escalado por exponente `n` y una aproximación de drenaje descendente.
 */
export function computeFanTestResults(
  room: RoomConfig,
  metrics: RoomMetrics,
  env: EnvironmentConfig,
  fanTest: FanTestConfig,
  gasAgent: GasAgent
): FanTestResults {
  const analysis = analyzeFanTestReadings(fanTest);
  const measured = analysis.usableCurve;
  const dataSource: FanTestResults['dataSource'] = !measured
    ? 'assumed-leak-profile'
    : analysis.manualReadingCount > 0 && analysis.simulatedReadingCount > 0
      ? 'mixed-curve'
      : analysis.manualReadingCount > 0
        ? 'manual-curve'
        : 'simulated-curve';
  const elaCm2 =
    measured && analysis.averageEla10Cm2 !== null
      ? analysis.averageEla10Cm2
      : fanTest.leakProfile === 'custom'
        ? Math.max(10, Math.min(2000, fanTest.customElaCm2))
        : LEAK_PROFILES[fanTest.leakProfile].elaCm2;
  const elaM2 = elaCm2 / 10000;
  const cd = 0.61; // orificio de referencia; EqLA a 10 Pa con rhoRef=1.2 kg/m³
  const dp = Math.max(10, Math.min(100, fanTest.targetPressurePa));
  const n = measured && analysis.averageExponent !== null
    ? analysis.averageExponent
    : Math.max(0.45, Math.min(1.0, fanTest.leakExponent));
  const q10M3s = cd * elaM2 * Math.sqrt((2 * 10) / 1.2);
  const profileK1 = (q10M3s * 3600) / Math.pow(10, n);
  const k1 = measured && analysis.averageCoefficientM3hPerPaN !== null
    ? analysis.averageCoefficientM3hPerPaN
    : profileK1;

  // Medición se ajusta como Q = k1 * |ΔP|^n; perfil solo es un escenario hipotético.
  const airflow50M3h = measured && analysis.flowAt50PaM3h !== null
    ? analysis.flowAt50PaM3h
    : k1 * Math.pow(50, n);
  const airflowM3h = k1 * Math.pow(dp, n);

  const netVol = Math.max(1, metrics.netVolume);
  const ach50 = airflow50M3h / netVol;
  const specificLeakageM3hM2 = airflow50M3h / Math.max(1, metrics.envelopeArea);
  const hold = computeHoldTimeEstimate(room, metrics, env, fanTest, gasAgent, k1, n, dataSource);
  const estimatedHoldTimeMin = hold.minutes;
  const aboveReferenceTime = estimatedHoldTimeMin !== null && estimatedHoldTimeMin >= fanTest.requiredHoldTimeMin;
  const ratingLabel =
    hold.status !== 'estimated'
      ? 'No calculable con estas entradas'
      : aboveReferenceTime
        ? 'Estimación por encima del objetivo (no certifica)'
        : 'Estimación por debajo del objetivo (revisar)';

  return {
    dataSource,
    testAnalysis: analysis,
    elaCm2,
    elaM2,
    airflowM3h,
    airflow50M3h,
    ach50,
    specificLeakageM3hM2,
    leakExponent: n,
    flowCoefficientM3hPerPaN: k1,
    estimatedHoldTimeMin,
    holdModel: fanTest.holdModel,
    requiredHoldTimeMin: fanTest.requiredHoldTimeMin,
    aboveReferenceTime,
    holdTimeStatus: hold.status,
    ratingLabel,
  };
}

/**
 * Estimación educativa de cantidad de agente limpio (inertes en Nm³/cilindros,
 * halocarbonos en kg usando W = (V / S) * C/(100-C) * ACF, con S = k1 + k2 * T).
 */
export function computeGasSizing(
  metrics: RoomMetrics,
  env: EnvironmentConfig,
  fanTest: FanTestConfig,
  gasAgent: GasAgent
): GasSizingResults {
  const air = computeAirProperties(env);
  const spec = getGasAgentSpec(gasAgent);
  const cyl = CYLINDER_SPECS[fanTest.cylinderSpec];

  const concPct = Math.max(spec.minConcPct, Math.min(spec.maxConcPct, fanTest.designConcPct));
  const volumeUsedM3 = fanTest.useProtectedVolume ? metrics.protectedNetVolume : metrics.netVolume;
  const agentVolumeRatio = concPct / (100 - concPct);
  const residualO2Pct = 20.9 * (1 - concPct / 100);
  const co2PostPct = (spec.co2SharePct / 100) * concPct;

  let safetyBand: GasSizingResults['safetyBand'] = 'ok';
  if (spec.loaelIsGreaterThan) {
    if (concPct > spec.noaelPct) safetyBand = 'caution';
  } else if (concPct > spec.loaelPct) {
    safetyBand = 'critical';
  } else if (concPct > spec.noaelPct) {
    safetyBand = 'caution';
  }

  if (spec.category === 'halocarbon') {
    const tC = Math.max(-50, Math.min(70, env.tempCurrent));
    const k1 = spec.vaporK1 ?? 0.1269;
    const k2 = spec.vaporK2 ?? 0.000513;
    const specificVolumeM3Kg = Math.max(0.02, k1 + k2 * tC);
    const agentMassKg = Math.max(
      0,
      (volumeUsedM3 / specificVolumeM3Kg) * agentVolumeRatio * air.altitudeFactor
    );
    const massPerM3Kg = volumeUsedM3 > 0 ? agentMassKg / volumeUsedM3 : 0;
    const liquidLitersApprox = spec.liquidDensityKgM3
      ? (agentMassKg / spec.liquidDensityKgM3) * 1000
      : null;

    return {
      agentId: gasAgent,
      category: 'halocarbon',
      volumeUsedM3,
      concPct,
      agentNm3: null,
      agentMassKg,
      massPerM3Kg,
      specificVolumeM3Kg,
      liquidLitersApprox,
      cylindersNeeded: null,
      cylinderLabel: 'Carga en kg (según fabricante)',
      residualO2Pct,
      co2PostPct: 0,
      safetyBand,
    };
  }

  // Gas inerte: Vg = Ve * C/(100-C), normalizado a condiciones estándar con ACF y factor térmico
  const agentNm3 = Math.max(0, volumeUsedM3 * agentVolumeRatio * air.altitudeFactor * air.tempFactor);
  const cylindersNeeded = agentNm3 > 0 ? Math.ceil(agentNm3 / cyl.approxNm3) : 0;

  return {
    agentId: gasAgent,
    category: 'inert',
    volumeUsedM3,
    concPct,
    agentNm3,
    agentMassKg: null,
    massPerM3Kg: null,
    specificVolumeM3Kg: null,
    liquidLitersApprox: null,
    cylindersNeeded,
    cylinderLabel: cyl.label,
    residualO2Pct,
    co2PostPct,
    safetyBand,
  };
}
