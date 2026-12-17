import {
  EnvironmentConfig,
  FanTestConfig,
  GasAgent,
  getGasAgentSpec,
  HoldModel,
  RoomConfig,
  RoomMetrics,
} from '../types/rackvol';
import { computeHoldTimeEstimate } from './holdTimeModel';
import { computeAirProperties } from './physics';

const CD = 0.61;
const RHO_REF = 1.2;
const G = 9.80665;

export interface HoldModelComparisonEntry {
  model: HoldModel;
  label: string;
  shortLabel: string;
  minutes: number | null;
  maxAllowableEla10Cm2: number | null;
  meetsTarget: boolean;
  color: string;
  note: string;
}

export interface HoldCurvePoint {
  tMin: number;
  /** Altura de interfase normalizada H_i / H_0 (0..1) o null si no aplica */
  sharpRatio: number;
  wideRatio: number;
  /** Concentración relativa C / C_i (0..1) en mezcla continua */
  continuousConcRatio: number;
}

export interface NeutralPlaneInfo {
  /** Altura del plano neutro desde el piso (m), acotada entre [0, H₀] */
  heightM: number;
  /** Fracción H_np / H_0 (0..1) */
  ratio: number;
  /** True si la mezcla es más densa que el aire */
  isHeavy: boolean;
  /** Presión hidrostática de la columna completa de gas (Pa) */
  columnPressurePa: number;
  /** ΔP efectivo en la fuga inferior (Pa) */
  lowerDeltaPPa: number;
  /** ΔP efectivo en la fuga superior (Pa) */
  upperDeltaPPa: number;
}

export interface VentingEstimate {
  /** Caudal volumétrico medio de descarga estimado (m³/s) */
  dischargeFlowM3s: number;
  /** Área equivalente extrapolada a 125 Pa (cm²) */
  eqLa125Cm2: number;
  /** Área efectiva de fuga ASTM E779 a 4 Pa (cm², referencia educativa Cd=1.0) */
  efLa4Cm2: number;
  /** Relación fuga/volumen a 125 Pa (cm²/m³) */
  leakToVolumeRatioCm2M3: number;
  /** Pico de sobrepresión positiva estimado solo con la fuga del recinto (Pa) */
  peakPressurePa: number;
  /** Límite estructural del recinto ingresado (Pa) */
  enclosureLimitPa: number;
  /** Área mínima de alivio requerida para no superar el límite (cm²) */
  requiredVentArea125Cm2: number;
  /** Área adicional de PRV necesaria (cm²), considerando 100% de fuga disponible */
  additionalPrvCm2: number;
  /** True si la envolvente soporta el pico estimado sin PRV adicional */
  passesWithoutPrv: boolean;
  /** Aviso específico para halocarbonos (pico negativo inicial por enfriamiento) */
  negativePeakWarning: boolean;
}

/**
 * Convierte EqLA₁₀ (cm²) a coeficiente k₁ en (m³/h)/Paⁿ dado un exponente `n`.
 */
export function ela10ToK1(ela10Cm2: number, n: number): number {
  const areaM2 = Math.max(1e-6, ela10Cm2 / 10000);
  const q10M3s = CD * areaM2 * Math.sqrt((2 * 10) / RHO_REF);
  return (q10M3s * 3600) / Math.pow(10, Math.max(0.45, Math.min(1.0, n)));
}

/**
 * Calcula la altura del plano neutro (H_np) en equilibrio hidrostático de 2 zonas
 * (superior e inferior) a partir de F, exponente n, densidad y bias del hold.
 */
export function computeNeutralPlane(
  room: RoomConfig,
  env: EnvironmentConfig,
  fanTest: FanTestConfig,
  gasAgent: GasAgent,
  exponent: number
): NeutralPlaneInfo {
  const spec = getGasAgentSpec(gasAgent);
  const air = computeAirProperties(env);
  const rhoAir = Math.max(0.3, air.airDensityKgM3);
  const cInit = Math.max(0.01, Math.min(0.85, fanTest.initialConcPct / 100));
  const rhoMix = rhoAir * (1 + cInit * (spec.relativeDensity - 1));
  const isHeavy = rhoMix >= rhoAir;
  const H0 = Math.max(0.5, room.height);
  const n = Math.max(0.45, Math.min(1.0, exponent));
  const F = Math.max(0.15, Math.min(0.5, fanTest.lowerLeakageFraction));

  const columnPressurePa = Math.abs(rhoMix - rhoAir) * G * H0;
  // Equilibrio de masa en dos orificios (piso y techo):
  // - Gas pesado (sale abajo, entra aire arriba):
  //   rhoMix * F * dP_low^n = rhoAir * (1-F) * dP_high^n  => dP_high/dP_low = kRatio
  //   Como dP_high/dP_low = (H0 - H_np)/H_np  =>  H_np/H0 = 1 / (1 + kRatio)
  // - Gas liviano (sale arriba, entra aire abajo):
  //   rhoMix * (1-F) * dP_high^n = rhoAir * F * dP_low^n  => dP_low/dP_high = kRatio
  //   Como dP_low/dP_high = H_np/(H0 - H_np)  =>  H_np/H0 = kRatio / (1 + kRatio)
  const densityRatio = rhoMix / rhoAir;
  const leakRatio = isHeavy ? F / (1 - F) : (1 - F) / F;
  const kRatio = Math.pow(densityRatio * leakRatio, 1 / n);

  const biasMag = Math.abs(fanTest.holdBiasPressurePa);
  let hNpRatio = isHeavy ? 1 / (1 + kRatio) : kRatio / (1 + kRatio);

  // El bias externo desplaza el plano neutro hacia una frontera (solo representación didáctica)
  if (columnPressurePa > 0.05 && biasMag > 0) {
    const shift = Math.min(0.42, (biasMag / columnPressurePa) * 0.45);
    hNpRatio = isHeavy ? Math.min(0.96, hNpRatio + shift) : Math.max(0.04, hNpRatio - shift);
  }

  const heightM = Math.max(0.05, Math.min(H0 - 0.05, hNpRatio * H0));
  const lowerDeltaPPa = columnPressurePa * (isHeavy ? hNpRatio : 1 - hNpRatio) + biasMag * 0.5;
  const upperDeltaPPa = columnPressurePa * (isHeavy ? 1 - hNpRatio : hNpRatio) + biasMag * 0.5;

  return {
    heightM,
    ratio: hNpRatio,
    isHeavy,
    columnPressurePa,
    lowerDeltaPPa,
    upperDeltaPPa,
  };
}

/**
 * Resuelve por bisección el área máxima equivalente de fuga `EqLA₁₀` (cm²)
 * que aún permite sostener `requiredHoldTimeMin` bajo el modelo elegido.
 */
export function solveMaxAllowableEla10(
  room: RoomConfig,
  metrics: RoomMetrics,
  env: EnvironmentConfig,
  fanTest: FanTestConfig,
  gasAgent: GasAgent,
  exponent: number,
  model: HoldModel
): number | null {
  const target = Math.max(0.5, fanTest.requiredHoldTimeMin);
  if (fanTest.initialConcPct <= fanTest.minimumHoldConcPct || metrics.netVolume <= 0) {
    return null;
  }

  const testConfig: FanTestConfig = { ...fanTest, holdModel: model };
  const evalAt = (elaCm2: number) =>
    computeHoldTimeEstimate(
      room,
      metrics,
      env,
      testConfig,
      gasAgent,
      ela10ToK1(elaCm2, exponent),
      exponent,
      'assumed-leak-profile'
    ).minutes;

  const minEla = 5;
  const maxEla = 15000;
  const atMin = evalAt(minEla);
  if (atMin === null || atMin < target) return minEla;
  const atMax = evalAt(maxEla);
  if (atMax !== null && atMax >= target) return maxEla;

  let lo = minEla;
  let hi = maxEla;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) * 0.5;
    const res = evalAt(mid);
    if (res !== null && res >= target) lo = mid;
    else hi = mid;
  }
  return Math.round(lo);
}

/**
 * Compara simultáneamente los 3 modelos de retención y su máxima fuga admisible.
 */
export function compareHoldModels(
  room: RoomConfig,
  metrics: RoomMetrics,
  env: EnvironmentConfig,
  fanTest: FanTestConfig,
  gasAgent: GasAgent,
  k1M3hPerPaN: number,
  exponent: number,
  source: 'manual-curve' | 'simulated-curve' | 'mixed-curve' | 'assumed-leak-profile'
): HoldModelComparisonEntry[] {
  const defs: Array<{
    model: HoldModel;
    label: string;
    shortLabel: string;
    color: string;
    note: string;
  }> = [
    {
      model: 'sharp',
      label: 'Interfase afilada (NFPA)',
      shortLabel: 'Afilada',
      color: '#0284c7',
      note: 'Sin difusión; frontera gas/aire delgada. Suele dar el mayor tiempo.',
    },
    {
      model: 'wide',
      label: 'Interfase difusa (ISO)',
      shortLabel: 'Difusa',
      color: '#f59e0b',
      note: 'Asume mezcla lineal en la zona superior; enfoque conservador.',
    },
    {
      model: 'continuous',
      label: 'Mezcla continua',
      shortLabel: 'Mezcla',
      color: '#10b981',
      note: 'Ventiladores/CRAC activos: todo el volumen se diluye por igual.',
    },
  ];

  return defs.map((d) => {
    const est = computeHoldTimeEstimate(
      room,
      metrics,
      env,
      { ...fanTest, holdModel: d.model },
      gasAgent,
      k1M3hPerPaN,
      exponent,
      source
    );
    const maxEla = solveMaxAllowableEla10(room, metrics, env, fanTest, gasAgent, exponent, d.model);
    return {
      model: d.model,
      label: d.label,
      shortLabel: d.shortLabel,
      minutes: est.minutes,
      maxAllowableEla10Cm2: maxEla,
      meetsTarget: est.minutes !== null && est.minutes >= fanTest.requiredHoldTimeMin,
      color: d.color,
      note: d.note,
    };
  });
}

/**
 * Genera puntos temporales (0 → tMax) de la caída de interfase / concentración
 * para graficar los 3 modelos de retención lado a lado.
 */
export function buildHoldDecaySeries(
  comparison: HoldModelComparisonEntry[],
  room: RoomConfig,
  fanTest: FanTestConfig
): { maxMin: number; points: HoldCurvePoint[] } {
  const H0 = Math.max(0.5, room.height);
  const HpRatio = Math.max(0.1, Math.min(0.95, room.protectedHeight / H0));
  const cInit = Math.max(1, fanTest.initialConcPct);
  const cMin = Math.max(0.5, Math.min(cInit - 0.1, fanTest.minimumHoldConcPct));
  const cTargetRatio = cMin / cInit;

  const sharpT = comparison.find((c) => c.model === 'sharp')?.minutes ?? fanTest.requiredHoldTimeMin * 1.4;
  const wideT = comparison.find((c) => c.model === 'wide')?.minutes ?? fanTest.requiredHoldTimeMin * 0.9;
  const contT = comparison.find((c) => c.model === 'continuous')?.minutes ?? fanTest.requiredHoldTimeMin * 1.1;

  const maxMin = Math.max(
    15,
    Math.min(
      60,
      Math.ceil(Math.max(fanTest.requiredHoldTimeMin * 1.6, Math.min(45, sharpT * 1.15), wideT * 1.2) / 5) * 5
    )
  );

  const steps = 40;
  const points: HoldCurvePoint[] = [];
  // Decaimiento exponencial calibrado al tiempo calculado en cMin/cInit
  const decayK = contT > 0.1 ? -Math.log(Math.max(0.1, cTargetRatio)) / contT : 0.2;

  for (let i = 0; i <= steps; i++) {
    const tMin = (i / steps) * maxMin;
    // Para interfase: caída suave (≈ raíz/cuadrática desacelerada por menor columna hidrostática)
    const sharpFrac = sharpT > 0.1 ? tMin / sharpT : 1;
    const wideFrac = wideT > 0.1 ? tMin / wideT : 1;
    const sharpDrop = Math.pow(Math.min(1.8, sharpFrac), 0.88) * (1 - HpRatio);
    const wideDrop = Math.pow(Math.min(1.8, wideFrac), 0.88) * (1 - HpRatio);

    points.push({
      tMin,
      sharpRatio: Math.max(0.05, Math.min(1, 1 - sharpDrop)),
      wideRatio: Math.max(0.05, Math.min(1, 1 - wideDrop)),
      continuousConcRatio: Math.max(0.15, Math.min(1, Math.exp(-decayK * tMin))),
    });
  }

  return { maxMin, points };
}

/**
 * Screening educativo de sobrepresión pico y área de alivio (PRV)
 * basado en flujo por orificio extrapolado a 125 Pa (FSSA / FIA simplificado).
 */
export function computeVentingEstimate(
  metrics: RoomMetrics,
  env: EnvironmentConfig,
  fanTest: FanTestConfig,
  gasAgent: GasAgent,
  k1M3hPerPaN: number,
  exponent: number
): VentingEstimate {
  const spec = getGasAgentSpec(gasAgent);
  const air = computeAirProperties(env);
  const rhoAir = Math.max(0.3, air.airDensityKgM3);
  const n = Math.max(0.45, Math.min(1.0, exponent));
  const Vnet = Math.max(1, metrics.netVolume);
  const concFrac = Math.max(0.01, Math.min(0.65, fanTest.designConcPct / 100));
  const tDis = Math.max(5, Math.min(300, fanTest.dischargeTimeSec));

  // Volumen total añadido durante la descarga (flujo máximo transitorio ~1.45× flujo medio en inertes,
  // ~1.35× en halocarbonos por expansión de vaporización).
  const peakFactor = spec.category === 'inert' ? 1.45 : 1.35;
  const volAddedM3 = Vnet * (concFrac / Math.max(0.2, 1 - concFrac));
  const dischargeFlowM3s = (volAddedM3 / tDis) * peakFactor;

  // Extrapolación de la curva Q = k1 * ΔP^n a 125 Pa (referencia de PRV) y EfLA a 4 Pa
  const q125M3s = (k1M3hPerPaN * Math.pow(125, n)) / 3600;
  const v125 = CD * Math.sqrt((2 * 125) / RHO_REF);
  const eqLa125Cm2 = (q125M3s / v125) * 10000;

  const q4M3s = (k1M3hPerPaN * Math.pow(4, n)) / 3600;
  const efLa4Cm2 = (q4M3s / Math.sqrt((2 * 4) / RHO_REF)) * 10000;

  // Pico de sobrepresión usando la curva medida/supuesta del recinto
  const k1M3s = Math.max(1e-5, k1M3hPerPaN / 3600);
  const rawPeak = Math.pow(dischargeFlowM3s / k1M3s, 1 / n);
  const peakPressurePa = Math.max(5, Math.min(5000, rawPeak));

  const enclosureLimitPa = Math.max(100, Math.min(2000, fanTest.enclosurePressureLimitPa));
  const vLimit = CD * Math.sqrt((2 * enclosureLimitPa) / rhoAir);
  const requiredVentArea125Cm2 = (dischargeFlowM3s / vLimit) * 10000;

  // Conservadoramente se considera 100% de la fuga de la envolvente (en práctica FSSA suele permitir 80-100% según caso)
  const additionalPrvCm2 = Math.max(0, requiredVentArea125Cm2 - eqLa125Cm2);

  return {
    dischargeFlowM3s,
    eqLa125Cm2,
    efLa4Cm2,
    leakToVolumeRatioCm2M3: eqLa125Cm2 / Vnet,
    peakPressurePa,
    enclosureLimitPa,
    requiredVentArea125Cm2,
    additionalPrvCm2,
    passesWithoutPrv: peakPressurePa <= enclosureLimitPa,
    negativePeakWarning: spec.category === 'halocarbon',
  };
}
