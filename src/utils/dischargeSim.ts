import {
  EnvironmentConfig,
  FanTestConfig,
  GasAgent,
  getGasAgentSpec,
  LeakSpec,
  RoomFeaturesConfig,
  RoomMetrics,
  RoomConfig,
} from '../types/rackvol';
import { fmtNum } from './calculations';
import { getGasColumn } from './holdTimeModel';
import { computeAirProperties, FanTestResults } from './physics';
import { computePressureLab } from './pressureLab';
import { computeRoomFeatureSummary, getLeakAnchor } from './roomFeatures';

/**
 * «Después de la descarga»: intercambio gas/aire por flotabilidad, fuga por fuga.
 *
 * En cada instante se busca la presión a nivel de piso que iguala el caudal que sale con el
 * que entra; Δp(z) resulta de la diferencia de peso entre la columna interior y la exterior.
 * Es un modelo educativo cuasi-estático: no incluye viento, enfriamiento, difusión ni CFD.
 */

export const DISCHARGE_MAX_MIN = 240;
const G = 9.80665;
/** Puntos en altura con los que se representa la fuga difusa. */
const DIFFUSE_POINTS = 8;
const STEP_FRACTION = 1 / 300;

export type DischargeMode = 'interface' | 'mixed';

export interface SimOpening {
  /** Null para los puntos que representan la fuga difusa. */
  id: string | null;
  label: string;
  /** Altura sobre el piso terminado (m). */
  z: number;
  areaCm2: number;
  /** Coeficiente de caudal (m³/s)/Paⁿ medido con aire. */
  k: number;
}

export interface DischargeInput {
  heightM: number;
  protectedHeightM: number;
  volumeM3: number;
  /** Volumen de la capa entre piso y cielo útiles, sin plenums (modo por capas). */
  layerVolumeM3: number;
  rhoAir: number;
  relativeDensity: number;
  initialConc: number;
  minimumConc: number;
  exponent: number;
  openings: SimOpening[];
}

export interface OpeningFlow {
  id: string | null;
  z: number;
  /** Presión interior menos exterior en la abertura (Pa). */
  deltaPa: number;
  /** Positivo: sale; negativo: entra (m³/h). */
  flowM3h: number;
}

export interface DischargeFrame {
  tMin: number;
  /** Frontera gas/aire (m); en mezcla uniforme es el borde de la sala. */
  interfaceM: number;
  /** Concentración dentro de la zona con gas (0..1). */
  conc: number;
  /** Concentración a la altura protegida (0..1). */
  concAtProtected: number;
  floorPa: number;
  ceilingPa: number;
  /** Altura donde Δp = 0; null sin contraste de densidad. */
  neutralM: number | null;
  exchangeM3h: number;
  flows: OpeningFlow[];
}

export interface DischargeSimulation {
  mode: DischargeMode;
  heavy: boolean;
  frames: DischargeFrame[];
  /** Minutos hasta perder la concentración mínima en la altura protegida; null si no ocurre en 240 min. */
  holdMin: number | null;
  /** Diferencia de peso inicial de la mezcla frente al aire (%). */
  densityContrastPct: number;
}

export function buildDischargeInput(params: {
  room: RoomConfig;
  features: RoomFeaturesConfig;
  metrics: RoomMetrics;
  environment: EnvironmentConfig;
  fanTest: FanTestConfig;
  gasAgent: GasAgent;
  ftRes: Pick<FanTestResults, 'elaCm2' | 'flowCoefficientM3hPerPaN' | 'leakExponent' | 'dataSource'>;
  sealedIds: readonly string[];
  /** Alturas de prueba por fuga (m sobre el piso terminado). */
  heights?: Readonly<Record<string, number>>;
}): DischargeInput {
  const { room, features, metrics, environment, fanTest, gasAgent, ftRes, sealedIds, heights } = params;
  const summary = computeRoomFeatureSummary(room, features);
  const { heightM, protectedHeightM, layerVolumeM3 } = getGasColumn(metrics);
  const lab = computePressureLab(features.leaks, ftRes, 10, sealedIds);
  const kPerCm2 = ftRes.flowCoefficientM3hPerPaN / Math.max(1e-6, ftRes.elaCm2) / 3600;
  const clampZ = (z: number) => Math.max(0.02, Math.min(heightM - 0.02, z));
  const zOf = (leak: LeakSpec) =>
    clampZ(heights?.[leak.id] ?? getLeakAnchor(leak, room, summary).y - summary.finishedFloorY);

  const openings: SimOpening[] = [];
  lab.leaks.forEach((flow, i) => {
    if (flow.sealed || flow.areaCm2 <= 0) return;
    openings.push({
      id: flow.id,
      label: flow.label,
      z: zOf(features.leaks[i]),
      areaCm2: flow.areaCm2,
      k: kPerCm2 * flow.areaCm2,
    });
  });
  if (lab.diffuseAreaCm2 > 1e-6) {
    const area = lab.diffuseAreaCm2 / DIFFUSE_POINTS;
    for (let i = 0; i < DIFFUSE_POINTS; i++) {
      openings.push({
        id: null,
        label: 'Fuga difusa',
        z: clampZ((i / (DIFFUSE_POINTS - 1)) * heightM),
        areaCm2: area,
        k: kPerCm2 * area,
      });
    }
  }

  const initialConc = Math.max(0.01, Math.min(0.9, fanTest.initialConcPct / 100));
  return {
    heightM,
    protectedHeightM,
    volumeM3: Math.max(0.1, metrics.netVolume),
    layerVolumeM3: Math.max(0.1, layerVolumeM3),
    rhoAir: Math.max(0.3, computeAirProperties(environment).airDensityKgM3),
    relativeDensity: getGasAgentSpec(gasAgent).relativeDensity,
    initialConc,
    minimumConc: Math.max(0.001, Math.min(initialConc * 0.999, fanTest.minimumHoldConcPct / 100)),
    exponent: ftRes.leakExponent,
    openings,
  };
}

interface Balance {
  floorPa: number;
  deltaAt: (z: number) => number;
  flows: OpeningFlow[];
  outM3s: number;
  inM3s: number;
}

/** Presión de piso que equilibra lo que sale y lo que entra con el gas en [gasFrom, gasTo]. */
function solveBalance(input: DischargeInput, conc: number, gasFrom: number, gasTo: number): Balance {
  const { rhoAir, relativeDensity, exponent, openings, heightM } = input;
  const rhoMix = rhoAir * (1 + conc * (relativeDensity - 1));
  const contrast = (rhoMix - rhoAir) * G;
  const columnDrop = (z: number) => contrast * Math.max(0, Math.min(z, gasTo) - gasFrom);
  const flowAt = (o: SimOpening, floorPa: number) => {
    const dp = floorPa - columnDrop(o.z);
    if (dp === 0) return 0;
    const rhoFlow = dp > 0 && o.z >= gasFrom && o.z <= gasTo ? rhoMix : rhoAir;
    // k se midió con aire: a igual ΔP, una mezcla más densa pasa más lento.
    return Math.sign(dp) * o.k * Math.pow((Math.abs(dp) * rhoAir) / rhoFlow, exponent);
  };
  const net = (floorPa: number) => openings.reduce((sum, o) => sum + flowAt(o, floorPa), 0);

  const span = Math.abs(columnDrop(heightM)) + 1e-6;
  let lo = -span;
  let hi = span;
  for (let i = 0; i < 44; i++) {
    const mid = (lo + hi) / 2;
    if (net(mid) > 0) hi = mid;
    else lo = mid;
  }
  const floorPa = (lo + hi) / 2;
  let outM3s = 0;
  let inM3s = 0;
  const flows = openings.map((o) => {
    const q = flowAt(o, floorPa);
    if (q > 0) outM3s += q;
    else inM3s -= q;
    return { id: o.id, z: o.z, deltaPa: floorPa - columnDrop(o.z), flowM3h: q * 3600 };
  });
  return { floorPa, deltaAt: (z) => floorPa - columnDrop(z), flows, outM3s, inM3s };
}

export function simulateDischarge(input: DischargeInput, mode: DischargeMode): DischargeSimulation {
  const { heightM: H, protectedHeightM: Hp, initialConc, minimumConc, rhoAir } = input;
  const V = mode === 'mixed' ? input.volumeM3 : input.layerVolumeM3;
  const heavy = input.relativeDensity >= 1;
  const frames: DischargeFrame[] = [];
  let conc = initialConc;
  let gasFraction = 1;
  let t = 0;
  let holdMin: number | null = null;

  for (let i = 0; i < 1200; i++) {
    const interfaceM = heavy ? H * gasFraction : H * (1 - gasFraction);
    const gasFrom = heavy ? 0 : interfaceM;
    const gasTo = heavy ? interfaceM : H;
    const b = solveBalance(input, conc, gasFrom, gasTo);
    const contrast = rhoAir * conc * (input.relativeDensity - 1) * G;
    const neutral =
      Math.abs(contrast) < 1e-9 || b.outM3s < 1e-12
        ? null
        : Math.max(0, Math.min(H, gasFrom + b.floorPa / contrast));
    const protectedInGas = heavy ? Hp <= interfaceM + 1e-9 : Hp >= interfaceM - 1e-9;
    const concAtProtected = protectedInGas ? conc : 0;
    frames.push({
      tMin: t,
      interfaceM,
      conc,
      concAtProtected,
      floorPa: b.floorPa,
      ceilingPa: b.deltaAt(H),
      neutralM: neutral,
      exchangeM3h: b.outM3s * 3600,
      flows: b.flows,
    });
    if (holdMin === null && concAtProtected < minimumConc) holdMin = t;

    if (t >= DISCHARGE_MAX_MIN) break;
    if (holdMin !== null && t >= holdMin * 1.35) break;
    if (gasFraction <= 0.03) break;

    // Solo cuenta como pérdida lo que sale desde la zona con gas.
    const gasOutM3s =
      b.flows.reduce(
        (sum, f) => (f.flowM3h > 0 && f.z >= gasFrom && f.z <= gasTo ? sum + f.flowM3h : sum),
        0
      ) / 3600;
    const stepMin = gasOutM3s > 1e-12 ? (V * STEP_FRACTION) / gasOutM3s / 60 : DISCHARGE_MAX_MIN;
    // Acotar el paso a 2 min mantiene suave la línea de tiempo en salas muy herméticas.
    const dt = Math.min(stepMin, 2, DISCHARGE_MAX_MIN - t);
    const lost = (gasOutM3s * dt * 60) / V;
    if (mode === 'mixed') conc *= Math.exp(-lost);
    else gasFraction = Math.max(0, gasFraction - lost);
    t += dt;
  }

  return {
    mode,
    heavy,
    frames,
    holdMin,
    densityContrastPct: initialConc * (input.relativeDensity - 1) * 100,
  };
}

/** Último cuadro calculado que no supera el minuto pedido. */
export function frameAt(sim: DischargeSimulation, tMin: number): DischargeFrame {
  let lo = 0;
  let hi = sim.frames.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (sim.frames[mid].tMin <= tMin + 1e-9) lo = mid;
    else hi = mid - 1;
  }
  return sim.frames[lo];
}

const num = (v: number, d = 1) => fmtNum(v, d);
export const holdLabel = (holdMin: number | null) =>
  holdMin === null ? `más de ${DISCHARGE_MAX_MIN} min` : `${num(holdMin)} min`;

/** Interpreta el instante mostrado. */
export function explainDischarge(
  sim: DischargeSimulation,
  frame: DischargeFrame,
  input: DischargeInput
): string {
  if (frame.exchangeM3h < 0.05) {
    return 'Casi no hay intercambio: para que salga gas tiene que entrar aire por una abertura a otra altura. Sin ese par, el gas queda retenido.';
  }
  const gasSide = sim.heavy ? 'abajo' : 'arriba';
  const airSide = sim.heavy ? 'arriba' : 'abajo';
  if (frame.tMin <= 0) {
    return `La mezcla pesa ${num(Math.abs(sim.densityContrastPct))} % ${sim.heavy ? 'más' : 'menos'} que el aire. Por eso empuja hacia afuera ${gasSide} (${num(Math.max(frame.floorPa, frame.ceilingPa))} Pa) y succiona aire ${airSide} (${num(Math.min(frame.floorPa, frame.ceilingPa))} Pa).`;
  }
  const lost = frame.concAtProtected < input.minimumConc;
  if (sim.mode === 'interface') {
    return lost
      ? `La frontera ya pasó la altura protegida (${num(input.protectedHeightM, 2)} m): a esa cota queda aire, aunque ${gasSide} todavía hay gas.`
      : `Sale gas por ${gasSide} y el aire que entra ${airSide} ocupa su lugar. La frontera ${sim.heavy ? 'baja' : 'sube'} y va en ${num(frame.interfaceM, 2)} m.`;
  }
  return lost
    ? `La concentración (${num(frame.conc * 100)} %) ya está bajo el mínimo de ${num(input.minimumConc * 100)} % en toda la sala a la vez.`
    : `El aire que entra se mezcla con todo el gas: la concentración baja pareja en la sala y va en ${num(frame.conc * 100)} %.`;
}

export interface DischargePrediction {
  id: 'best-seal' | 'air-side' | 'mixing';
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  apply: { mode?: DischargeMode; sealedIds?: string[] };
}

/** Preguntas cuya respuesta sale de simular la sala actual. */
export function buildDischargePredictions(
  leaks: LeakSpec[],
  inputWith: (sealedIds: string[]) => DischargeInput,
  mode: DischargeMode
): DischargePrediction[] {
  const base = simulateDischarge(inputWith([]), mode);
  const { heavy } = base;
  const out: DischargePrediction[] = [
    {
      id: 'air-side',
      question: `La mezcla es más ${heavy ? 'pesada' : 'liviana'} que el aire. ¿Por dónde entra el aire nuevo?`,
      options: ['Por las fugas altas', 'Por las fugas bajas', 'Por todas por igual'],
      correctIndex: heavy ? 0 : 1,
      explanation: heavy
        ? 'El peso del gas empuja hacia afuera cerca del piso. Al salir, la parte alta queda con menos presión que el exterior y aspira aire. Entre ambas hay un plano neutro donde no entra ni sale nada.'
        : 'Al ser más liviana, la mezcla empuja hacia afuera cerca del techo y la parte baja aspira aire. Entre ambas hay un plano neutro donde no entra ni sale nada.',
      apply: { sealedIds: [] },
    },
  ];

  const ranked = [...leaks]
    .sort((a, b) => b.areaCm2 - a.areaCm2)
    .slice(0, 4)
    .map((leak) => ({ leak, hold: simulateDischarge(inputWith([leak.id]), mode).holdMin ?? Infinity }));
  if (ranked.length >= 2) {
    const [best, second] = [...ranked].sort((a, b) => b.hold - a.hold);
    // Sin un ganador claro la pregunta sería una trampa.
    if (best.hold > second.hold * 1.02) {
      out.push({
        id: 'best-seal',
        question: 'Solo puedes sellar una fuga. ¿Cuál alarga más la retención?',
        options: ranked.map((r) => r.leak.label),
        correctIndex: ranked.indexOf(best),
        explanation: `Sin sellar: ${holdLabel(base.holdMin)}. Sellando cada una: ${ranked
          .map((r) => `${r.leak.label}, ${holdLabel(Number.isFinite(r.hold) ? r.hold : null)}`)
          .join('; ')}. Pesan el área y la altura: conviene cortar el lado que limita el intercambio.`,
        apply: { sealedIds: [best.leak.id] },
      });
    }
  }

  const other = simulateDischarge(inputWith([]), mode === 'mixed' ? 'interface' : 'mixed');
  const mixed = mode === 'mixed' ? base : other;
  const layered = mode === 'mixed' ? other : base;
  out.push({
    id: 'mixing',
    question: 'El clima queda encendido y revuelve el aire después de la descarga. ¿Cómo se pierde la protección?',
    options: [
      `Primero ${heavy ? 'arriba' : 'abajo'} y después en el resto`,
      'En toda la sala a la vez',
      'No se pierde: el gas se renueva',
    ],
    correctIndex: 1,
    explanation: `Revuelto, el gas se diluye parejo hasta bajar del mínimo (${holdLabel(mixed.holdMin)} en esta sala). Sin mezcla se forma una frontera que avanza (${holdLabel(layered.holdMin)}). Por eso el estado del clima debe definirse antes del ensayo.`,
    apply: { mode: 'mixed', sealedIds: [] },
  });
  return out;
}
