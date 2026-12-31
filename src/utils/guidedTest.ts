import {
  FanTestConfig,
  FanTestDirection,
  FanTestReading,
  INTEGRITY_PRESSURE_POINTS,
  IntegrityStandard,
} from '../types/rackvol';
import { analyzeFanTestReadings, FanTestAnalysis } from './fanTestAnalysis';

/**
 * Ensayo guiado con una falla oculta. Todo es sintético (`source: 'simulated'`), efímero y
 * reproducible por semilla; nunca se escribe en el proyecto.
 */

export type GuidedFaultId = 'none' | 'damper' | 'wind' | 'door' | 'hvac' | 'hose' | 'ring';
export type GuidedCheckId = 'outside' | 'hvac' | 'grilles' | 'door' | 'gauge' | 'ring';

export interface GuidedSession {
  seed: number;
  faultId: GuidedFaultId;
  roomName: string;
  standard: IntegrityStandard;
  /** Curva real del recinto sin falla (m³/h/Paⁿ). */
  trueK: number;
  trueN: number;
  /** Área que la inspección previa hace esperar (cm²). */
  expectedElaCm2: number;
  baselineDone: boolean;
  /** Puntos medidos, en el orden de `guidedPlan`. */
  measured: number;
  checks: GuidedCheckId[];
  wrongGuesses: GuidedFaultId[];
  outcome: 'open' | 'solved' | 'revealed';
}

export interface GuidedFault {
  id: GuidedFaultId;
  label: string;
  /** Huella que deja en los datos; sirve de pista al descartar. */
  signature: string;
  explanation: string;
  fix: string;
}

export const GUIDED_FAULTS: GuidedFault[] = [
  {
    id: 'damper',
    label: 'Damper abierto',
    signature:
      'Un damper que quedó abierto suma área en ambos sentidos: el total sale muy sobre lo esperado, con la curva limpia y el exponente n más bajo.',
    explanation:
      'El aire pasaba por un ducto que debía estar cerrado. Es una abertura grande y franca, por eso el área subió igual al presurizar y despresurizar, y n se acercó a 0,5.',
    fix: 'Cierra el damper, confirma con humo que no pasa aire y repite. Averigua además si se cierra solo con la descarga: si no lo hace, esa fuga existe de verdad.',
  },
  {
    id: 'wind',
    label: 'Viento en la envolvente',
    signature:
      'El viento hace saltar la presión con el ventilador apagado y deja los puntos dispersos alrededor de la curva.',
    explanation:
      'Las ráfagas sumaban y restaban presión en cada lectura. El promedio puede parecer razonable, pero los puntos no siguen una curva y el resultado no es repetible.',
    fix: 'Espera a que calme, protege la toma de presión exterior y promedia por más tiempo. Si la línea base sigue saltando, reprograma el ensayo.',
  },
  {
    id: 'door',
    label: 'Puerta o panel mal cerrado',
    signature:
      'Una puerta o panel suelto se abre al empujar en un sentido y se aprieta en el otro: aparece una diferencia grande entre presurizar y despresurizar, con línea base normal.',
    explanation:
      'Al presurizar, la sala empujaba el panel hacia afuera y abría una rendija que crecía con la presión. Al despresurizar, el mismo panel se apretaba contra el marco y casi sellaba.',
    fix: 'Ajusta el marco y el panel del ventilador, cierra las demás puertas con su pestillo, revisa con humo y repite ambos sentidos.',
  },
  {
    id: 'hvac',
    label: 'Clima encendido',
    signature:
      'Un clima que inyecta aire exterior deja una línea base alta pero estable, y separa ambos sentidos.',
    explanation:
      'El equipo inyectaba aire de afuera todo el tiempo. Eso presurizaba la sala antes de empezar, ayudaba al ventilador al presurizar y le jugaba en contra al despresurizar.',
    fix: 'Detén la inyección y la extracción, espera a que la línea base vuelva cerca de cero y repite.',
  },
  {
    id: 'hose',
    label: 'Manguera de presión con fuga',
    signature:
      'Una manguera con fuga hace que el manómetro lea menos presión que la real: el área parece grande en ambos sentidos y n casi no cambia.',
    explanation:
      'La sala estaba a más presión que la indicada. El caudal correspondía a esa presión real, así que el cálculo lo atribuyó a un área más grande que la verdadera.',
    fix: 'Cambia o reconecta la manguera, compara con un segundo manómetro y repite todas las lecturas.',
  },
  {
    id: 'ring',
    label: 'Anillo mal configurado en el manómetro',
    signature:
      'Si el anillo configurado no es el instalado, el caudal queda mal escalado: el área sale muy bajo lo esperado, con la curva impecable.',
    explanation:
      'El manómetro convertía la señal con la calibración de otro anillo e indicaba menos caudal del real. Es la falla más peligrosa: la curva se ve perfecta y la sala parece más hermética de lo que es.',
    fix: 'Haz coincidir el anillo del manómetro con el instalado y repite. Desconfía de un resultado mucho mejor que lo esperado.',
  },
  {
    id: 'none',
    label: 'Sin falla: el ensayo es confiable',
    signature:
      'Un ensayo sano tiene línea base baja y estable, puntos sobre la curva, sentidos parecidos y un área cercana a la esperada.',
    explanation:
      'Todo calzaba: la línea base, la curva, el acuerdo entre sentidos y el área. Las diferencias pequeñas son normales. Saber cuándo un ensayo está bien también es parte del trabajo.',
    fix: 'Guarda las lecturas y las fotos del montaje, y restituye los equipos que detuviste.',
  },
];

export const getGuidedFault = (id: GuidedFaultId): GuidedFault =>
  GUIDED_FAULTS.find((f) => f.id === id)!;

interface GuidedCheck {
  id: GuidedCheckId;
  label: string;
  reveals: GuidedFaultId;
  normal: string;
  found: string;
}

export const GUIDED_CHECKS: GuidedCheck[] = [
  {
    id: 'outside',
    label: 'Mirar el viento afuera',
    reveals: 'wind',
    normal: 'Afuera está calmo.',
    found: 'Hay ráfagas que golpean el muro donde está la toma de presión exterior.',
  },
  {
    id: 'hvac',
    label: 'Revisar el clima',
    reveals: 'hvac',
    normal: 'Inyección y extracción detenidas.',
    found: 'El tablero dice detenido, pero sale aire por el difusor de inyección.',
  },
  {
    id: 'grilles',
    label: 'Pasar humo por rejillas y ductos',
    reveals: 'damper',
    normal: 'El humo queda quieto frente a las rejillas.',
    found: 'El humo se mete rápido por una rejilla: hay paso de aire por el ducto.',
  },
  {
    id: 'door',
    label: 'Pasar humo por puerta y panel',
    reveals: 'door',
    normal: 'Marco y panel firmes, sin movimiento de humo.',
    found: 'Al presurizar, el panel se separa del marco y el humo sale por la rendija.',
  },
  {
    id: 'gauge',
    label: 'Comparar con otro manómetro',
    reveals: 'hose',
    normal: 'Ambos manómetros indican lo mismo.',
    found: 'El segundo manómetro indica bastante más presión que el del ensayo.',
  },
  {
    id: 'ring',
    label: 'Comparar anillo puesto y configurado',
    reveals: 'ring',
    normal: 'El anillo instalado es el que aparece en el manómetro.',
    found: 'El anillo instalado no es el que aparece en el manómetro.',
  },
];

export const checkFinding = (check: GuidedCheck, faultId: GuidedFaultId) =>
  check.reveals === faultId ? check.found : check.normal;

/** Aleatorio 0..1 reproducible para una semilla y un índice. */
function rand(seed: number, index: number): number {
  let h = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const between = (seed: number, index: number, lo: number, hi: number) =>
  lo + (hi - lo) * rand(seed, index);

export function createGuidedSession(params: {
  seed: number;
  roomName: string;
  standard: IntegrityStandard;
  coefficientM3hPerPaN: number;
  exponent: number;
  elaCm2: number;
  /** Fallas ya descubiertas: se prefieren las pendientes. */
  solved: readonly GuidedFaultId[];
  /** Última falla vista, para no repetirla enseguida. */
  previous?: GuidedFaultId;
}): GuidedSession {
  const { seed, solved, previous } = params;
  const others = GUIDED_FAULTS.map((f) => f.id).filter((id) => id !== previous);
  const pending = others.filter((id) => !solved.includes(id));
  const pool = pending.length > 0 ? pending : others;
  return {
    seed,
    faultId: pool[Math.floor(rand(seed, 0) * pool.length)],
    roomName: params.roomName,
    standard: params.standard,
    trueK: Math.max(1, params.coefficientM3hPerPaN) * between(seed, 1, 0.94, 1.06),
    trueN: Math.max(0.55, Math.min(0.75, params.exponent)),
    expectedElaCm2: params.elaCm2,
    baselineDone: false,
    measured: 0,
    checks: [],
    wrongGuesses: [],
    outcome: 'open',
  };
}

/**
 * Cinco puntos por sentido aunque la norma pida menos: por dos puntos siempre pasa una curva
 * perfecta y la dispersión del viento quedaría oculta.
 */
const GUIDED_POINTS: Record<IntegrityStandard, number[]> = {
  nfpa2001: [10, 20, 30, 40, 50],
  iso14520: INTEGRITY_PRESSURE_POINTS.iso14520,
};

export const guidedPlan = (standard: IntegrityStandard) =>
  (['pressurize', 'depressurize'] as FanTestDirection[]).flatMap((direction) =>
    GUIDED_POINTS[standard].map((targetPa) => ({ direction, targetPa }))
  );

/** Presión que el clima deja en la sala (Pa). */
const hvacOffsetPa = (seed: number) => between(seed, 2, 6, 8);
/** Fracción de la presión real que llega al manómetro por la manguera con fuga. */
const hoseFactor = (seed: number) => between(seed, 3, 0.42, 0.52);

/** Presión con el ventilador tapado, una muestra por segundo (Pa). */
export function guidedBaseline(session: GuidedSession, faultId = session.faultId): number[] {
  const { seed } = session;
  const quiet = between(seed, 4, -0.5, 0.5);
  return Array.from({ length: 30 }, (_, i) => {
    const noise = between(seed, 100 + i, -0.15, 0.15);
    if (faultId === 'wind') {
      const phase = between(seed, 5, 0, 6);
      return quiet + 1.5 + 3.2 * Math.sin(i * 0.9 + phase) + between(seed, 200 + i, -2, 2);
    }
    if (faultId === 'hvac') return hvacOffsetPa(seed) + noise;
    return (quiet + noise) * (faultId === 'hose' ? hoseFactor(seed) : 1);
  });
}

export function baselineStats(samples: number[]) {
  const mean = samples.reduce((s, v) => s + v, 0) / Math.max(1, samples.length);
  return { mean, min: Math.min(...samples), max: Math.max(...samples) };
}

export function guidedReadings(
  session: GuidedSession,
  faultId = session.faultId,
  count = session.measured
): FanTestReading[] {
  const { seed, trueK: k, trueN: n } = session;
  return guidedPlan(session.standard)
    .slice(0, count)
    .map(({ direction, targetPa }, i) => {
      const out = direction === 'pressurize';
      const shown = targetPa * between(seed, 300 + i, 0.985, 1.015);
      const flowAt = (pa: number) => k * Math.pow(Math.max(0.5, pa), n);
      let flow = flowAt(shown);
      if (faultId === 'damper') {
        // Abertura franca (n = 0,5) definida por su caudal a 10 Pa.
        flow += flowAt(10) * between(seed, 6, 0.8, 1.1) * Math.sqrt(shown / 10);
      } else if (faultId === 'wind') {
        // Ráfagas alternadas: el error pesa más en los puntos de baja presión.
        const sign = i % 2 === 0 ? 1 : -1;
        flow = flowAt(shown + sign * between(seed, 400 + i, 4, 6.5));
      } else if (faultId === 'door') {
        flow *= out ? 1 + between(seed, 7, 0.5, 0.7) * Math.pow(shown / 30, 0.25) : 1.03;
      } else if (faultId === 'hvac') {
        const p0 = hvacOffsetPa(seed);
        const supply = flowAt(p0);
        flow = out ? flowAt(p0 + shown) - supply : flowAt(shown - p0) + supply;
      } else if (faultId === 'hose') {
        flow = flowAt(shown / hoseFactor(seed));
      } else if (faultId === 'ring') {
        flow *= between(seed, 8, 0.42, 0.55);
      }
      return {
        id: `guided-${seed}-${i}`,
        direction,
        inducedPressurePa: shown,
        flowM3h: flow * between(seed, 500 + i, 0.992, 1.008),
        source: 'simulated' as const,
        createdAt: new Date(0).toISOString(),
      };
    });
}

/** Mismo análisis que usa la pestaña de lecturas, sin tocar el proyecto. */
export function analyzeGuided(
  session: GuidedSession,
  fanTest: FanTestConfig,
  faultId = session.faultId,
  count = session.measured
): { readings: FanTestReading[]; analysis: FanTestAnalysis } {
  const readings = guidedReadings(session, faultId, count);
  return {
    readings,
    analysis: analyzeFanTestReadings({
      ...fanTest,
      standard: session.standard,
      testBaselinePressurePa: baselineStats(guidedBaseline(session, faultId)).mean,
      readings,
    }),
  };
}

const STORAGE_KEY = 'rackvol_guided_test_v1';

export function parseGuidedProgress(raw: string | null): GuidedFaultId[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(value)
      ? GUIDED_FAULTS.map((f) => f.id).filter((id) => value.includes(id))
      : [];
  } catch {
    return [];
  }
}

export function loadGuidedProgress(): GuidedFaultId[] {
  try {
    return parseGuidedProgress(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

export function saveGuidedProgress(solved: GuidedFaultId[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(solved));
  } catch {
    // Sin almacenamiento el avance dura lo que la sesión.
  }
}
