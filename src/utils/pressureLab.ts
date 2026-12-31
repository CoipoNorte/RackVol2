import {
  EnvironmentConfig,
  FanTestConfig,
  GasAgent,
  LeakSpec,
  RoomConfig,
  RoomMetrics,
} from '../types/rackvol';
import { fmtNum } from './calculations';
import { computeAirProperties, computeFanTestResults, FanTestResults } from './physics';

/**
 * Laboratorio de presiones: reparte el caudal Q = k·ΔPⁿ entre las fugas inventariadas.
 *
 * Es un modelo educativo. El área de cada fuga se interpreta como EqLA₁₀ y la diferencia
 * con la fuga total del recinto se trata como «fuga difusa» (juntas, poros, sellos).
 * Si hay lecturas usables, la fuga total medida manda sobre el inventario supuesto.
 */

export const LAB_MAX_PRESSURE_PA = 60;
const GRAVITY = 9.80665;

export type LabDirection = 'pressurize' | 'depressurize';

export interface PressureLabState {
  /** El visor 3D está mostrando el laboratorio (y no la simulación general). */
  active: boolean;
  pressurePa: number;
  sealedIds: string[];
}

export function createPressureLabState(): PressureLabState {
  return { active: false, pressurePa: 25, sealedIds: [] };
}

export interface LabLeakFlow {
  id: string;
  label: string;
  side: LeakSpec['side'];
  surface: LeakSpec['surface'];
  areaCm2: number;
  sealed: boolean;
  flowM3h: number;
  /** Fracción del caudal total actual (0..1). */
  share: number;
}

export interface PressureLabResult {
  pressurePa: number;
  exponent: number;
  leaks: LabLeakFlow[];
  diffuseAreaCm2: number;
  diffuseFlowM3h: number;
  diffuseShare: number;
  openAreaCm2: number;
  allOpenAreaCm2: number;
  totalFlowM3h: number;
  allOpenFlowM3h: number;
  /** Fracción de fuga baja con las fugas que siguen abiertas; null sin fugas. */
  lowerFraction: number | null;
  measured: boolean;
  /** El inventario superaba la fuga medida y se escaló para no contradecirla. */
  scaledToMeasurement: boolean;
}

type LabBase = Pick<
  FanTestResults,
  'elaCm2' | 'flowCoefficientM3hPerPaN' | 'leakExponent' | 'dataSource'
>;

export function computeLabFlow(coefficient: number, pressurePa: number, exponent: number): number {
  const dp = Math.max(0, pressurePa);
  return dp === 0 ? 0 : coefficient * Math.pow(dp, exponent);
}

export function computePressureLab(
  leaks: LeakSpec[],
  base: LabBase,
  pressurePa: number,
  sealedIds: readonly string[],
  diffuseLowerFraction = 0.5
): PressureLabResult {
  const n = base.leakExponent;
  const dp = Math.max(0, Math.min(LAB_MAX_PRESSURE_PA, pressurePa));
  const measured = base.dataSource !== 'assumed-leak-profile';
  const inventory = leaks.reduce((sum, l) => sum + Math.max(0, l.areaCm2), 0);
  const scaledToMeasurement = measured && inventory > base.elaCm2 + 1e-9;
  const scale = scaledToMeasurement ? base.elaCm2 / inventory : 1;
  const diffuseAreaCm2 = Math.max(0, base.elaCm2 - inventory * scale);
  const kPerCm2 = base.flowCoefficientM3hPerPaN / Math.max(1e-6, base.elaCm2);
  const flowOf = (areaCm2: number) => computeLabFlow(kPerCm2 * areaCm2, dp, n);

  const sealed = new Set(sealedIds);
  const areas = leaks.map((l) => Math.max(0, l.areaCm2) * scale);
  const allOpenAreaCm2 = diffuseAreaCm2 + areas.reduce((a, b) => a + b, 0);
  let openAreaCm2 = diffuseAreaCm2;
  let lowerArea = diffuseAreaCm2 * diffuseLowerFraction;
  leaks.forEach((l, i) => {
    if (sealed.has(l.id)) return;
    openAreaCm2 += areas[i];
    if (l.side === 'lower') lowerArea += areas[i];
  });
  const shareOf = (area: number) => (openAreaCm2 > 1e-9 ? area / openAreaCm2 : 0);

  return {
    pressurePa: dp,
    exponent: n,
    leaks: leaks.map((l, i) => {
      const isSealed = sealed.has(l.id);
      return {
        id: l.id,
        label: l.label,
        side: l.side,
        surface: l.surface,
        areaCm2: areas[i],
        sealed: isSealed,
        flowM3h: isSealed ? 0 : flowOf(areas[i]),
        share: isSealed ? 0 : shareOf(areas[i]),
      };
    }),
    diffuseAreaCm2,
    diffuseFlowM3h: flowOf(diffuseAreaCm2),
    diffuseShare: shareOf(diffuseAreaCm2),
    openAreaCm2,
    allOpenAreaCm2,
    totalFlowM3h: flowOf(openAreaCm2),
    allOpenFlowM3h: flowOf(allOpenAreaCm2),
    lowerFraction: openAreaCm2 > 1e-9 ? lowerArea / openAreaCm2 : null,
    measured,
    scaledToMeasurement,
  };
}

/** Retención educativa con la fuga que queda abierta; null si no es calculable. */
export function computeLabHoldMinutes(
  lab: Pick<PressureLabResult, 'openAreaCm2' | 'lowerFraction' | 'exponent'>,
  room: RoomConfig,
  metrics: RoomMetrics,
  environment: EnvironmentConfig,
  fanTest: FanTestConfig,
  gasAgent: GasAgent
): number | null {
  // El modelo de retención no admite recintos con menos de 10 cm² de fuga.
  if (lab.openAreaCm2 < 10 || lab.lowerFraction === null) return null;
  return computeFanTestResults(
    room,
    metrics,
    environment,
    {
      ...fanTest,
      readings: [],
      leakProfile: 'custom',
      customElaCm2: lab.openAreaCm2,
      leakExponent: lab.exponent,
      lowerLeakageFraction: lab.lowerFraction,
    },
    gasAgent
  ).estimatedHoldTimeMin;
}

export interface PressureFeel {
  /** Columna de agua equivalente (mm). */
  waterColumnMm: number;
  doorForceN: number;
  /** Peso equivalente sobre toda la hoja (kgf). */
  doorForceKgf: number;
  /** Velocidad ideal del chorro √(2ΔP/ρ) (m/s). */
  jetSpeedMs: number;
}

/** Traduce los pascales a magnitudes que se pueden imaginar. */
export function computePressureFeel(
  pressurePa: number,
  doorAreaM2: number,
  environment: EnvironmentConfig
): PressureFeel {
  const dp = Math.max(0, pressurePa);
  const rho = Math.max(0.3, computeAirProperties(environment).airDensityKgM3);
  const doorForceN = dp * Math.max(0, doorAreaM2);
  return {
    waterColumnMm: dp / GRAVITY,
    doorForceN,
    doorForceKgf: doorForceN / GRAVITY,
    jetSpeedMs: Math.sqrt((2 * dp) / rho),
  };
}

export interface LabExperiment {
  id: 'double' | 'seal' | 'reverse';
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  /** Estado que muestra el resultado en el laboratorio. */
  apply: { pressurePa?: number; sealedIds?: string[]; direction?: LabDirection };
}

/** Predicciones cuyo resultado se calcula con la sala actual. */
export function buildLabExperiments(
  leaks: LeakSpec[],
  base: LabBase,
  direction: LabDirection
): LabExperiment[] {
  const at = (dp: number, sealed: string[] = []) => computePressureLab(leaks, base, dp, sealed);
  const ratio = at(50).totalFlowM3h / Math.max(1e-6, at(25).totalFlowM3h);
  const num = (v: number, d = 0) => fmtNum(v, d);
  const experiments: LabExperiment[] = [
    {
      id: 'double',
      question: 'Subes la presión de 25 a 50 Pa. ¿Qué pasa con el caudal?',
      options: ['Queda igual', 'Sube, pero menos del doble', 'Sube exactamente al doble'],
      correctIndex: 1,
      explanation: `Se multiplica por ${num(ratio, 2)}: de ${num(at(25).totalFlowM3h)} a ${num(at(50).totalFlowM3h)} m³/h. Como Q = k·ΔPⁿ con n = ${num(base.leakExponent, 2)}, duplicar la presión multiplica el caudal por 2ⁿ. Por eso se mide a varias presiones: así se obtiene n.`,
      apply: { pressurePa: 50 },
    },
  ];

  const largest = [...leaks].sort((a, b) => b.areaCm2 - a.areaCm2)[0];
  if (largest && at(50).openAreaCm2 > at(50, [largest.id]).openAreaCm2 && at(50, [largest.id]).openAreaCm2 > 1e-6) {
    const before = at(50).totalFlowM3h;
    const after = at(50, [largest.id]).totalFlowM3h;
    experiments.push({
      id: 'seal',
      question: `Sellas «${largest.label}» y mantienes 50 Pa. ¿Qué pasa con el aire en las demás fugas?`,
      options: ['Sale más por ellas', 'Sale lo mismo por ellas', 'Sale menos por ellas'],
      correctIndex: 1,
      explanation: `Cada fuga responde solo a la presión, y esa no cambió. Lo que baja es el total: de ${num(before)} a ${num(after)} m³/h. El ventilador puede girar más lento para sostener los mismos 50 Pa.`,
      apply: { pressurePa: 50, sealedIds: [largest.id] },
    });
  }

  const opposite: LabDirection = direction === 'pressurize' ? 'depressurize' : 'pressurize';
  experiments.push({
    id: 'reverse',
    question: `Inviertes el ventilador para ${opposite === 'pressurize' ? 'presurizar' : 'despresurizar'} a la misma presión. ¿Qué cambia?`,
    options: ['El sentido del aire', 'El tamaño de las fugas', 'Nada'],
    correctIndex: 0,
    explanation:
      'En este modelo ideal el caudal es el mismo y solo cambia el sentido. En terreno pueden diferir: un damper o un burlete se abre hacia un lado y se aprieta hacia el otro. Por eso se ensaya en ambos sentidos.',
    apply: { direction: opposite },
  });
  return experiments;
}

/** Frase corta que interpreta el estado actual. */
export function explainPressureLab(lab: PressureLabResult, direction: LabDirection): string {
  if (lab.pressurePa <= 0) {
    return 'Sin diferencia de presión no hay flujo: el aire no tiene motivo para cruzar las fugas, aunque estén abiertas.';
  }
  if (lab.openAreaCm2 <= 1e-6) {
    return 'No queda ninguna fuga abierta en el modelo. En una sala real siempre queda algo de fuga difusa.';
  }
  const way =
    direction === 'pressurize'
      ? 'El ventilador mete aire, la sala queda sobre la presión exterior y el aire sale por las fugas.'
      : 'El ventilador saca aire, la sala queda bajo la presión exterior y el aire entra por las fugas.';
  const top = [...lab.leaks].filter((l) => !l.sealed).sort((a, b) => b.share - a.share)[0];
  const main =
    top && top.share >= lab.diffuseShare
      ? `La vía principal es «${top.label}», con ${Math.round(top.share * 100)} % del caudal.`
      : `La mayor parte (${Math.round(lab.diffuseShare * 100)} %) cruza por fuga difusa: juntas y poros que no están en el inventario.`;
  const saved = 1 - lab.totalFlowM3h / Math.max(1e-6, lab.allOpenFlowM3h);
  const seal =
    saved > 0.005 ? ` Con lo sellado, el ventilador mueve ${Math.round(saved * 100)} % menos aire a esta misma presión.` : '';
  return `${way} ${main}${seal}`;
}
