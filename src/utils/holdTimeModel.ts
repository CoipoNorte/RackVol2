import { EnvironmentConfig, FanTestConfig, GasAgent, GAS_AGENTS, HoldModel, RoomMetrics } from '../types/rackvol';
import { computeAirProperties } from './physics';

export interface HoldTimeEstimate {
  minutes: number | null;
  model: HoldModel;
  modelLabel: string;
  inputSource: 'manual-curve' | 'simulated-curve' | 'mixed-curve' | 'assumed-leak-profile';
  status: 'estimated' | 'invalid-input' | 'insufficient-leakage-data';
  assumptions: string[];
}

function powIntegralTerm(a: number, b: number, n: number): number {
  const p = 1 - n;
  if (a <= 0 || b <= 0) return Number.NaN;
  if (Math.abs(p) < 1e-5) return Math.log(a / b);
  return (Math.pow(a, p) - Math.pow(b, p)) / p;
}

export interface TwoZoneBalance {
  /** La mezcla pesa más que el aire: sale por abajo. */
  heavy: boolean;
  /** Fracción de la fuga en el lado por donde sale la mezcla. */
  outflowFraction: number;
  /** ρmix + ρaire·r, denominador común de las ecuaciones de dos zonas. */
  densityTerm: number;
  /** Parte de la presión de la columna que cae en el lado de salida (0..1). */
  outflowPressureShare: number;
}

/**
 * Reparto de la presión de la columna entre fuga baja y alta. Igualar lo que sale con lo que
 * entra: F·(ΔPs/ρmix)ⁿ = (1−F)·(ΔPe/ρaire)ⁿ  ⇒  ΔPs = ΔP·ρmix/(ρmix + ρaire·r).
 * Lo comparten la interfase, la mezcla continua y el plano neutro.
 */
export function computeTwoZoneBalance(
  rhoMix: number,
  rhoAir: number,
  lowerFraction: number,
  n: number
): TwoZoneBalance {
  const heavy = rhoMix >= rhoAir;
  const outflowFraction = heavy ? lowerFraction : 1 - lowerFraction;
  const ratio = Math.pow(outflowFraction / (1 - outflowFraction), 1 / n);
  const densityTerm = Math.max(0.1, rhoMix + rhoAir * ratio);
  return { heavy, outflowFraction, densityTerm, outflowPressureShare: rhoMix / densityTerm };
}

function estimateContinuousMixing(
  volumeM3: number,
  heightM: number,
  airDensity: number,
  gasRelativeDensity: number,
  k1M3s: number,
  n: number,
  lowerFraction: number,
  holdBiasPa: number,
  initial: number,
  minimum: number
): number {
  // Ideal, well-mixed mass-balance screening model; not the licensed standard solver.
  const steps = 600;
  const logStart = Math.log(initial);
  const logEnd = Math.log(minimum);
  const dLog = (logStart - logEnd) / steps;
  const g = 9.80665;
  let seconds = 0;

  for (let i = 0; i < steps; i++) {
    const c = Math.exp(logStart - (i + 0.5) * dLog);
    const rhoMix = airDensity * (1 + c * (gasRelativeDensity - 1));
    const deltaP = Math.abs(rhoMix - airDensity) * g * heightM + Math.abs(holdBiasPa);
    const zone = computeTwoZoneBalance(rhoMix, airDensity, lowerFraction, n);
    // k1 se midió con aire: a igual ΔP, una mezcla más densa pasa más lento.
    const drivingPa = (deltaP * zone.outflowPressureShare * airDensity) / rhoMix;
    const outflowM3s = k1M3s * zone.outflowFraction * Math.pow(Math.max(0.01, drivingPa), n);
    if (!Number.isFinite(outflowM3s) || outflowM3s <= 1e-10) return 240;
    seconds += (volumeM3 / outflowM3s) * dLog;
  }
  return Math.max(0.25, Math.min(240, seconds / 60));
}

/**
 * Columna de gas que gobierna la retención: del piso terminado al cielo falso (o a la losa).
 * `layerVolumeM3` excluye los plenums incluidos en el volumen neto: contienen agente, pero
 * no forman parte de la capa que desciende dentro de la sala.
 */
export function getGasColumn(metrics: RoomMetrics): {
  heightM: number;
  protectedHeightM: number;
  layerVolumeM3: number;
} {
  const heightM = Math.max(0.5, metrics.usableHeight);
  return {
    heightM,
    protectedHeightM: Math.max(0.1, Math.min(metrics.effectiveProtectedHeight, heightM)),
    layerVolumeM3: Math.max(0, metrics.netVolume - metrics.includedPlenumVolume),
  };
}

/**
 * Simplified public-equation hold-time models for learning and sensitivity studies.
 * `k1` must be the measured or assumed flow coefficient in m³/h/Pa^n.
 * The NFPA-like sharp and ISO-like wide interface models follow the published
 * two-leakage-zone equation form; the continuous model is an explicit mass-balance
 * screening model. None of these substitutes for the licensed standard calculation.
 */
export function computeHoldTimeEstimate(
  metrics: RoomMetrics,
  env: EnvironmentConfig,
  fanTest: FanTestConfig,
  gasAgent: GasAgent,
  flowCoefficientM3hPerPaN: number,
  exponent: number,
  inputSource: HoldTimeEstimate['inputSource']
): HoldTimeEstimate {
  const spec = GAS_AGENTS.find((a) => a.id === gasAgent) ?? GAS_AGENTS[0];
  const modelLabels: Record<HoldModel, string> = {
    sharp: 'Interfase descendente (afilada)',
    wide: 'Interfase descendente (difusa)',
    continuous: 'Mezcla continua (balance simplificado)',
  };
  const assumptions: string[] = [
    'Modelo de dos zonas de fuga (superior e inferior); no conoce la ubicación real de cada fuga.',
    'Se omiten transitorios de descarga, enfriamiento, difusión real y dinámica CFD.',
    inputSource === 'manual-curve'
      ? 'Curva Q-P ajustada a lecturas manuales en ambas polaridades.'
      : inputSource === 'mixed-curve'
        ? 'Curva Q-P mezcla lecturas manuales y datos simulados.'
        : inputSource === 'simulated-curve'
          ? 'Curva Q-P sintética para práctica; no es una medición de campo.'
          : 'Entrada de fuga por perfil didáctico; no es una medición de campo.',
  ];

  const { heightM: H0, protectedHeightM: Hp, layerVolumeM3 } = getGasColumn(metrics);
  const volume = Math.max(0, metrics.netVolume);
  const cInitial = Math.max(0.001, Math.min(0.9, fanTest.initialConcPct / 100));
  const cMinimum = Math.max(0.001, Math.min(0.9, fanTest.minimumHoldConcPct / 100));
  const n = Math.max(0.45, Math.min(1.0, exponent));
  const F = Math.max(0.15, Math.min(0.5, fanTest.lowerLeakageFraction));
  const k1 = flowCoefficientM3hPerPaN / 3600;

  if (
    volume <= 0 ||
    H0 <= 0 ||
    cInitial <= cMinimum ||
    !Number.isFinite(k1) ||
    k1 <= 0
  ) {
    return {
      minutes: null,
      model: fanTest.holdModel,
      modelLabel: modelLabels[fanTest.holdModel],
      inputSource,
      status: 'invalid-input',
      assumptions: [...assumptions, 'Revise el volumen neto, la concentración inicial y el umbral mínimo.'],
    };
  }

  const air = computeAirProperties(env);
  const rhoAir = Math.max(0.3, air.airDensityKgM3);
  const rhoMix = rhoAir * (1 + cInitial * (spec.relativeDensity - 1));
  const k2 = k1 * Math.pow(rhoAir / 2, n);
  const { heavy, outflowFraction, densityTerm } = computeTwoZoneBalance(rhoMix, rhoAir, F, n);
  const g = 9.80665;
  const k3 = (2 * g * Math.abs(rhoMix - rhoAir)) / densityTerm;
  const k4 = (2 * Math.abs(fanTest.holdBiasPressurePa)) / densityTerm;

  if (fanTest.holdModel === 'continuous') {
    const minutes = estimateContinuousMixing(
      volume,
      H0,
      rhoAir,
      spec.relativeDensity,
      k1,
      n,
      F,
      fanTest.holdBiasPressurePa,
      cInitial,
      cMinimum
    );
    assumptions.push('Mezcla homogénea ideal; Q de fuga impulsado por la columna de gas, repartida entre fuga baja y alta, y el bias del hold.');
    return {
      minutes,
      model: fanTest.holdModel,
      modelLabel: modelLabels[fanTest.holdModel],
      inputSource,
      status: 'estimated',
      assumptions,
    };
  }

  // As the mixture approaches neutral density, a descending interface model becomes ill-conditioned.
  if (Math.abs(rhoMix - rhoAir) < 1e-5 || k3 <= 1e-10 || k2 <= 0) {
    return {
      minutes: null,
      model: fanTest.holdModel,
      modelLabel: modelLabels[fanTest.holdModel],
      inputSource,
      status: 'invalid-input',
      assumptions: [...assumptions, 'El contraste de densidad es demasiado pequeño para este modelo de interfase.'],
    };
  }

  // The wide-interface adjustment uses the concentration threshold to move the
  // equivalent interface closer to the starting boundary (ceiling for heavy,
  // floor symmetry for lighter-than-air), giving a more conservative result.
  const diffRatio = Math.min(1, cInitial / (2 * cMinimum));
  let lowerHeight = heavy ? Hp : H0 - Hp;
  if (fanTest.holdModel === 'wide') {
    lowerHeight = heavy
      ? Math.max(Hp, Math.min(H0, H0 - diffRatio * Math.max(0, H0 - Hp)))
      : Math.max(H0 - Hp, Math.min(H0, H0 - diffRatio * Hp));
    assumptions.push('La interfase difusa usa una altura equivalente derivada de ci/cmin.');
  }

  const upperA = k3 * H0 + k4;
  const lowerA = k3 * lowerHeight + k4;
  const powerTerm = powIntegralTerm(upperA, lowerA, n);
  const denominator = k2 * outflowFraction * k3;
  const seconds = (layerVolumeM3 / H0) * (powerTerm / denominator);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return {
      minutes: null,
      model: fanTest.holdModel,
      modelLabel: modelLabels[fanTest.holdModel],
      inputSource,
      status: 'invalid-input',
      assumptions: [...assumptions, 'Las condiciones numéricas no permiten resolver el modelo seleccionado.'],
    };
  }

  return {
    minutes: Math.max(0.25, Math.min(240, seconds / 60)),
    model: fanTest.holdModel,
    modelLabel: modelLabels[fanTest.holdModel],
    inputSource,
    status: 'estimated',
    assumptions,
  };
}