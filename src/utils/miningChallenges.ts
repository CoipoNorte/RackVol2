import { createWorkspaceFromTemplate, RoomTemplateId } from '../data/roomTemplates';
import { HoldModel, WorkspaceState } from '../types/rackvol';
import { computeRoomMetrics, fmtNum } from './calculations';
import { buildDischargeInput, holdLabel, simulateDischarge } from './dischargeSim';
import { computeHoldTimeEstimate } from './holdTimeModel';
import { computeAirProperties, computeFanTestResults, computeGasSizing } from './physics';
import { computePressureLab } from './pressureLab';
import { computeVentingEstimate } from './ventingModel';

/**
 * Retos de las salas mineras. Cada respuesta se calcula con la plantilla original y las mismas
 * funciones que alimentan la interfaz: no hay soluciones escritas a mano que puedan quedar viejas.
 */

interface ExerciseBase {
  id: string;
  question: string;
  /** Pantalla donde se encuentra o se comprueba la respuesta. */
  where: string;
  explanation: string;
}

export interface NumberExercise extends ExerciseBase {
  kind: 'number';
  unit: string;
  answer: number;
  /** Diferencia absoluta aceptada; cubre el redondeo de lo que muestra la pantalla. */
  tolerance: number;
  decimals: number;
  /** Errores típicos que merecen una pista propia. */
  traps: { value: number; hint: string }[];
}

export interface ChoiceExercise extends ExerciseBase {
  kind: 'choice';
  options: { text: string; whyNot?: string }[];
  correctIndex: number;
}

export type Exercise = NumberExercise | ChoiceExercise;

export interface Challenge {
  templateId: RoomTemplateId;
  exercises: Exercise[];
}

/** Orden sugerido, de básico a avanzado. */
export const CHALLENGE_ROOMS: RoomTemplateId[] = [
  'mine-site-datacenter',
  'mine-port',
  'mine-ccm',
  'mine-remote-ops',
  'mine-control-room',
  'mine-ehouse',
  'mine-underground',
  'mine-rectifier',
];
export const EXERCISES_PER_ROOM = 3;

function solve(templateId: RoomTemplateId, mutate?: (ws: WorkspaceState) => void) {
  const ws = createWorkspaceFromTemplate(templateId);
  mutate?.(ws);
  const metrics = computeRoomMetrics(ws.room, ws.racks, ws.features, ws.objects);
  const ftRes = computeFanTestResults(metrics, ws.environment, ws.fanTest, ws.gasAgent);
  const k = ftRes.flowCoefficientM3hPerPaN;
  const n = ftRes.leakExponent;
  return {
    ws,
    metrics,
    ftRes,
    air: computeAirProperties(ws.environment),
    sizing: computeGasSizing(metrics, ws.environment, ws.fanTest, ws.gasAgent),
    venting: computeVentingEstimate(metrics, ws.environment, ws.fanTest, ws.gasAgent, k, n),
    lab: computePressureLab(ws.features.leaks, ftRes, 50, []),
    hold: (holdModel: HoldModel) =>
      computeHoldTimeEstimate(metrics, ws.environment, { ...ws.fanTest, holdModel }, ws.gasAgent, k, n, 'assumed-leak-profile').minutes ?? 0,
    layeredHold: (sealedIds: string[]) =>
      simulateDischarge(buildDischargeInput({ ...ws, metrics, ftRes, sealedIds }), 'interface').holdMin,
  };
}

const number = (e: Omit<NumberExercise, 'kind' | 'traps'> & Partial<Pick<NumberExercise, 'traps'>>): NumberExercise => ({
  kind: 'number',
  traps: [],
  ...e,
});
const atSeaLevel = (ws: WorkspaceState) => {
  ws.environment.elevationMsnm = 0;
};

/** ¿Qué fuga conviene sellar? Se resuelve simulando cada opción en la sala. */
function bestSeal(templateId: RoomTemplateId): ChoiceExercise {
  const s = solve(templateId);
  const base = s.layeredHold([]);
  const ranked = s.ws.features.leaks.map((leak) => {
    const minutes = s.layeredHold([leak.id]);
    return { label: leak.label, area: leak.areaCm2, minutes, value: minutes ?? Infinity };
  });
  const correctIndex = ranked.reduce((best, r, i) => (r.value > ranked[best].value ? i : best), 0);
  const best = ranked[correctIndex];
  const biggest = ranked.reduce((a, b) => (b.area > a.area ? b : a));
  return {
    kind: 'choice',
    id: `${templateId}:seal`,
    question: 'Con el aire quieto y pudiendo sellar una sola fuga, ¿cuál alarga más la retención?',
    where: 'Descarga → Aire quieto: sella una a la vez y compara la retención.',
    options: ranked.map((r) => ({
      text: r.label,
      whyNot: `Sellando esa llegas a ${holdLabel(r.minutes)}. Hay otra que rinde más.`,
    })),
    correctIndex,
    explanation: `Sin sellar son ${holdLabel(base)}; sellando «${best.label}» sube a ${holdLabel(best.minutes)}. ${
      best === biggest
        ? 'Aquí coincide con la más grande, pero no siempre es así: también cuenta la altura.'
        : `No es la más grande («${biggest.label}»): también cuenta la altura y qué lado limita el intercambio.`
    }`,
  };
}

const BUILDERS: Partial<Record<RoomTemplateId, () => Exercise[]>> = {
  'mine-site-datacenter': () => {
    const s = solve('mine-site-datacenter');
    const { netVolume, grossVolume, effectiveProtectedHeight } = s.metrics;
    const rack = s.metrics.tallestRack?.height ?? 0;
    return [
      number({
        id: 'mine-site-datacenter:net',
        question: '¿Cuál es el volumen neto de la sala?',
        where: 'Panel inferior, «Vol. neto».',
        unit: 'm³',
        answer: netVolume,
        tolerance: Math.max(0.6, netVolume * 0.005),
        decimals: 1,
        traps: [{ value: grossVolume, hint: 'Ese es el volumen bruto: falta descontar lo que ocupan racks y equipos.' }],
        explanation: `De ${fmtNum(grossVolume, 1)} m³ brutos, los equipos ocupan ${fmtNum(grossVolume - netVolume, 1)} m³. El agente se calcula con lo que queda.`,
      }),
      number({
        id: 'mine-site-datacenter:margin',
        question: '¿Cuántos metros hay entre el rack más alto y la altura protegida?',
        where: 'Panel inferior: resta «Rack máx.» a «H. protegida».',
        unit: 'm',
        answer: effectiveProtectedHeight - rack,
        tolerance: 0.03,
        decimals: 2,
        traps: [
          { value: s.metrics.usableHeight - rack, hint: 'Mediste hasta el cielo. La referencia es la altura protegida.' },
          { value: effectiveProtectedHeight, hint: 'Esa es la altura protegida completa: réstale el rack más alto.' },
        ],
        explanation: `La altura protegida es ${fmtNum(effectiveProtectedHeight)} m y el rack más alto mide ${fmtNum(rack)} m. Ese margen mantiene el equipo bajo el gas mientras la frontera baja.`,
      }),
      {
        kind: 'choice',
        id: 'mine-site-datacenter:demo',
        question: 'Practicaste con lecturas DEMO y ahora vas a ingresar las del terreno. ¿Qué haces?',
        where: 'Ensayo Q-P.',
        options: [
          { text: 'Las dejo: más puntos mejoran la curva', whyNot: 'Las DEMO son inventadas. Mezclarlas cambia el ajuste y el resultado ya no representa la sala.' },
          { text: 'Borro las DEMO y después ingreso las reales' },
          { text: 'Dejo solo las DEMO que se parezcan', whyNot: 'Elegir datos que «se parecen» esconde los problemas del ensayo real.' },
        ],
        correctIndex: 1,
        explanation: 'La curva debe salir solo de lo medido. Por eso la app etiqueta aparte las lecturas simuladas y las manuales.',
      },
    ];
  },

  'mine-port': () => {
    const s = solve('mine-port');
    const high = solve('mine-ccm');
    return [
      number({
        id: 'mine-port:density',
        question: '¿Cuál es la densidad del aire en esta sala?',
        where: 'Aire y PRV, «Densidad del aire».',
        unit: 'kg/m³',
        answer: s.air.airDensityKgM3,
        tolerance: 0.006,
        decimals: 3,
        traps: [{ value: 1.2, hint: '1.2 es el valor de referencia. Lee el calculado para el clima de esta sala.' }],
        explanation: `Casi a nivel del mar el aire pesa ${fmtNum(s.air.airDensityKgM3, 3)} kg/m³. En la concentradora, a 3100 msnm, pesa ${fmtNum(high.air.airDensityKgM3, 3)}.`,
      }),
      number({
        id: 'mine-port:flow',
        question: '¿Qué caudal debe mover el ventilador para mantener 50 Pa?',
        where: 'Aire y PRV, «Caudal @ 50 Pa».',
        unit: 'm³/h',
        answer: s.lab.totalFlowM3h,
        tolerance: s.lab.totalFlowM3h * 0.01,
        decimals: 0,
        traps: [
          {
            value: computePressureLab(s.ws.features.leaks, s.ftRes, 10, []).totalFlowM3h,
            hint: 'Ese es el caudal a 10 Pa. Revisa la presión.',
          },
        ],
        explanation: `A 50 Pa entra por el ventilador lo mismo que sale por las fugas: ${fmtNum(s.lab.totalFlowM3h, 0)} m³/h. Ese dato te dice qué anillo llevar a terreno.`,
      }),
      {
        kind: 'choice',
        id: 'mine-port:wind',
        question: 'Con el ventilador tapado, la presión salta por el viento costero. ¿Qué haces?',
        where: 'Aprender → Ensayo guiado muestra cómo se ven los datos con viento.',
        options: [
          { text: 'Resto el promedio y sigo', whyNot: 'El promedio corrige un sesgo parejo, no una presión que cambia en cada lectura.' },
          { text: 'Mido solo a 50 Pa para que se note menos', whyNot: 'Con un solo punto no hay curva ni forma de saber si el dato es bueno.' },
          { text: 'Espero calma, protejo la toma exterior y promedio más tiempo' },
        ],
        correctIndex: 2,
        explanation: 'Primero se quita la causa. Si la línea base sigue saltando, lo correcto es reprogramar y no publicar un número dudoso.',
      },
    ];
  },

  'mine-ccm': () => {
    const s = solve('mine-ccm');
    const sea = solve('mine-ccm', atSeaLevel);
    const { netVolume, grossVolume } = s.metrics;
    const mass = s.sizing.agentMassKg ?? 0;
    const seaMass = sea.sizing.agentMassKg ?? 0;
    return [
      number({
        id: 'mine-ccm:equipment',
        question: '¿Cuántos m³ ocupan los equipos de la sala?',
        where: 'Panel inferior: resta «Vol. neto» a «Vol. bruto».',
        unit: 'm³',
        answer: grossVolume - netVolume,
        tolerance: 0.3,
        decimals: 1,
        traps: [{ value: netVolume, hint: 'Ese es el volumen neto, lo que queda libre. Se pide lo que ocupan los equipos.' }],
        explanation: `Son ${fmtNum(grossVolume - netVolume, 1)} m³, un ${fmtNum(((grossVolume - netVolume) / grossVolume) * 100, 0)} % del bruto. Si no los descuentas, dimensionas agente de más y la concentración queda sobre la de diseño.`,
      }),
      number({
        id: 'mine-ccm:altitude',
        question: 'Si la misma sala estuviera a 0 msnm, ¿cuántos kg de agente más pediría?',
        where: 'Anota «Masa agente» en Agentes, cambia la elevación a 0 en Recinto y compara. Después deshaz el cambio.',
        unit: 'kg',
        answer: seaMass - mass,
        tolerance: Math.max(0.6, (seaMass - mass) * 0.03),
        decimals: 1,
        traps: [
          { value: seaMass, hint: 'Esa es la masa total a nivel del mar. Se pide la diferencia.' },
          { value: mass, hint: 'Esa es la masa a 3100 msnm. Se pide la diferencia.' },
        ],
        explanation: `Pasa de ${fmtNum(mass, 1)} a ${fmtNum(seaMass, 1)} kg. En altura hay menos presión, el gas se expande más y cada kilo ocupa más volumen.`,
      }),
      bestSeal('mine-ccm'),
    ];
  },

  'mine-remote-ops': () => {
    const s = solve('mine-remote-ops');
    return [
      number({
        id: 'mine-remote-ops:cylinders',
        question: '¿Cuántos cilindros de IG-541 estima la app?',
        where: 'Agentes, «Cilindros est.», con el cilindro que viene elegido.',
        unit: 'cilindros',
        answer: s.sizing.cylindersNeeded ?? 0,
        tolerance: 0.1,
        decimals: 0,
        explanation: `Son ${s.sizing.cylindersNeeded ?? 0} para ${fmtNum(s.sizing.volumeUsedM3, 0)} m³. Los gases inertes no se guardan líquidos, por eso ocupan tantos cilindros. Es una estimación, no un diseño.`,
      }),
      number({
        id: 'mine-remote-ops:vent',
        question: '¿Qué área mínima de alivio de presión pide la descarga?',
        where: 'Aire y PRV, «Área mín. req.», con el límite de presión que viene elegido.',
        unit: 'cm²',
        answer: s.venting.requiredVentArea125Cm2,
        tolerance: s.venting.requiredVentArea125Cm2 * 0.01,
        decimals: 0,
        traps: [{ value: s.venting.additionalPrvCm2, hint: 'Esa es la PRV adicional, ya descontada la fuga de la sala. Se pide el área total mínima.' }],
        explanation: `Se necesitan ${fmtNum(s.venting.requiredVentArea125Cm2, 0)} cm² para no pasar de ${fmtNum(s.venting.enclosureLimitPa, 0)} Pa. Las fugas del recinto aportan ${fmtNum(s.venting.eqLa125Cm2, 0)}; el resto lo pone la PRV.`,
      }),
      {
        kind: 'choice',
        id: 'mine-remote-ops:prv',
        question: '¿Cómo debe comportarse la PRV?',
        where: 'Compara Aire y PRV con Descarga.',
        options: [
          { text: 'Abrir en la descarga y volver a cerrar' },
          { text: 'Quedar siempre abierta', whyNot: 'Alivia la presión, pero después sería una fuga enorme por donde se pierde el gas.' },
          { text: 'Mantenerse cerrada para no perder agente', whyNot: 'El gas inerte agrega mucho volumen en un minuto. Sin alivio, la presión puede dañar muros o puertas.' },
        ],
        correctIndex: 0,
        explanation: 'Son dos necesidades opuestas: ventilar durante la descarga y ser hermética durante la retención. Por eso la PRV se revisa cerrada en el ensayo.',
      },
    ];
  },

  'mine-control-room': () => {
    const s = solve('mine-control-room');
    const without = solve('mine-control-room', (ws) => {
      ws.features.raisedFloor.includePlenumVolume = false;
    });
    const plenum = s.metrics.netVolume - without.metrics.netVolume;
    return [
      number({
        id: 'mine-control-room:plenum',
        question: '¿Cuántos m³ aporta el espacio bajo el piso falso al volumen neto?',
        where: 'Recinto: desmarca «Incluir plenum inferior» y compara el volumen neto. Después deshaz el cambio.',
        unit: 'm³',
        answer: plenum,
        tolerance: 0.3,
        decimals: 1,
        traps: [{ value: without.metrics.netVolume, hint: 'Ese es el volumen neto sin el plenum. Se pide la diferencia.' }],
        explanation: `Son ${fmtNum(plenum, 1)} m³: 8 × 9 m por 0.30 m de alto. Si por ahí pasan cables y hay difusión de gas, forma parte del volumen que se debe inundar.`,
      }),
      number({
        id: 'mine-control-room:sharp',
        question: '¿Cuánta retención estima el modelo de interfase afilada?',
        where: 'Aire y PRV, tarjeta «Interfase afilada».',
        unit: 'min',
        answer: s.hold('sharp'),
        tolerance: Math.max(0.3, s.hold('sharp') * 0.02),
        decimals: 1,
        traps: [
          { value: s.hold('continuous'), hint: 'Ese es el de mezcla continua, con el aire revuelto.' },
          { value: s.hold('wide'), hint: 'Ese es el de interfase difusa.' },
        ],
        explanation: `Son ${fmtNum(s.hold('sharp'), 1)} min contra ${fmtNum(s.hold('continuous'), 1)} de la mezcla continua. La altura protegida queda a solo ${fmtNum(s.metrics.usableHeight - s.metrics.effectiveProtectedHeight)} m del cielo, así que la frontera la alcanza pronto.`,
      }),
      {
        kind: 'choice',
        id: 'mine-control-room:wall',
        question: 'Un tabique no llega hasta la losa y queda abierto sobre el cielo falso. ¿Qué significa?',
        where: 'Fuga «Muro abierto sobre cielo».',
        options: [
          { text: 'Nada: está sobre el cielo falso', whyNot: 'Un cielo de placas no es hermético. El gas y el aire pasan al plenum y de ahí al recinto vecino.' },
          { text: 'Se compensa con más agente', whyNot: 'Más gas no tapa el camino: igual se sigue yendo por el mismo lugar.' },
          { text: 'La envolvente real no está definida: hay que cerrarlo hasta la losa o acordar otro límite' },
        ],
        correctIndex: 2,
        explanation: 'Antes de medir hay que saber qué recinto se está midiendo. Con ese paso abierto, el ventilador también prueba la sala de al lado.',
      },
    ];
  },

  'mine-ehouse': () => {
    const s = solve('mine-ehouse');
    const sea = solve('mine-ehouse', atSeaLevel);
    const drop = (1 - s.air.airDensityKgM3 / sea.air.airDensityKgM3) * 100;
    return [
      number({
        id: 'mine-ehouse:pressure',
        question: '¿Qué presión barométrica hay a 4400 msnm?',
        where: 'Aire y PRV, «Presión barométrica».',
        unit: 'kPa',
        answer: s.air.barometricKpa,
        tolerance: 0.3,
        decimals: 2,
        traps: [{ value: 101.325, hint: 'Ese es el valor a nivel del mar.' }],
        explanation: `Son ${fmtNum(s.air.barometricKpa, 1)} kPa contra unos ${fmtNum(sea.air.barometricKpa, 1)} al nivel del mar.`,
      }),
      number({
        id: 'mine-ehouse:drop',
        question: '¿Qué porcentaje menos pesa el aire aquí que a 0 msnm con el mismo clima?',
        where: 'Compara «Densidad del aire» en Aire y PRV antes y después de poner la elevación en 0. Después deshaz el cambio.',
        unit: '%',
        answer: drop,
        tolerance: 1,
        decimals: 0,
        traps: [{ value: 100 - drop, hint: 'Ese es el porcentaje que queda. Se pide cuánto baja.' }],
        explanation: `Baja un ${fmtNum(drop, 0)} %: de ${fmtNum(sea.air.airDensityKgM3, 3)} a ${fmtNum(s.air.airDensityKgM3, 3)} kg/m³. Con el valor de nivel del mar saldrían mal tanto el caudal como la cantidad de agente.`,
      }),
      {
        kind: 'choice',
        id: 'mine-ehouse:door',
        question: 'Montas el ventilador en una puerta. ¿Cómo dejas la segunda?',
        where: 'Fuga «Puerta de escape norte».',
        options: [
          { text: 'Cerrada con su pestillo, como en la operación normal' },
          { text: 'Sellada con cinta para que salga mejor', whyNot: 'Escondes una fuga que sí existirá el día de la descarga.' },
          { text: 'Abierta para igualar presiones', whyNot: 'Con una puerta abierta el ventilador no logra levantar presión.' },
        ],
        correctIndex: 0,
        explanation: 'La sala se ensaya como estará en una descarga real. Si el burlete está gastado, el ensayo debe mostrarlo.',
      },
    ];
  },

  'mine-underground': () => {
    const s = solve('mine-underground');
    return [
      {
        kind: 'choice',
        id: 'mine-underground:baseline',
        question: 'La línea base marca 7 Pa por la ventilación de la mina. ¿Qué haces?',
        where: 'Ensayo Q-P: ingresa ese valor y mira las advertencias.',
        options: [
          { text: 'Detengo la ventilación por mi cuenta', whyNot: 'La ventilación protege a las personas. Nunca se toca sin autorización.' },
          { text: 'No mido todavía y coordino con la operación una ventana con presión estable' },
          { text: 'Mido igual y lo anoto', whyNot: 'Supera el límite de referencia de 5 Pa: la fuga calculada no sería confiable.' },
        ],
        correctIndex: 1,
        explanation: 'El ensayo se adapta a la ventilación, no al revés. Si no hay una ventana estable, se reprograma.',
      },
      number({
        id: 'mine-underground:diffuse',
        question: '¿Cuántos cm² corresponden a fuga difusa, la que no está en el inventario?',
        where: 'Presiones, línea «Fuga difusa» bajo la lista de fugas.',
        unit: 'cm²',
        answer: s.lab.diffuseAreaCm2,
        tolerance: Math.max(2, s.lab.diffuseAreaCm2 * 0.01),
        decimals: 0,
        traps: [
          { value: s.ftRes.elaCm2, hint: 'Esa es la fuga total. Descuenta las que están en la lista.' },
          { value: s.ftRes.elaCm2 - s.lab.diffuseAreaCm2, hint: 'Esa es la suma de las inventariadas. Se pide lo que falta para llegar al total.' },
        ],
        explanation: `La fuga total supuesta es ${fmtNum(s.ftRes.elaCm2, 0)} cm² y el inventario suma ${fmtNum(s.ftRes.elaCm2 - s.lab.diffuseAreaCm2, 0)}. En roca hay muchas fisuras pequeñas que no se ven una por una.`,
      }),
      {
        kind: 'choice',
        id: 'mine-underground:both',
        question: '¿Por qué conviene medir presurizando y también despresurizando?',
        where: 'Aprender → Ensayo guiado.',
        options: [
          { text: 'Para tener más lecturas y terminar antes', whyNot: 'Toma más tiempo. La ganancia es otra.' },
          { text: 'Porque la norma pide sumar ambos resultados', whyNot: 'No se suman: se comparan y se promedian.' },
          { text: 'Porque el promedio compensa sesgos y la diferencia delata problemas' },
        ],
        correctIndex: 2,
        explanation: 'Una presión de fondo constante empuja en un sentido y frena en el otro. Al promediar se compensa en parte, y una diferencia grande avisa de una puerta, panel o damper que se mueve.',
      },
    ];
  },

  'mine-rectifier': () => {
    const s = solve('mine-rectifier');
    const { height } = s.ws.room;
    const hp = s.metrics.effectiveProtectedHeight;
    return [
      number({
        id: 'mine-rectifier:flow',
        question: '¿Qué caudal necesitas para mantener 50 Pa?',
        where: 'Aire y PRV, «Caudal @ 50 Pa».',
        unit: 'm³/h',
        answer: s.lab.totalFlowM3h,
        tolerance: s.lab.totalFlowM3h * 0.01,
        decimals: 0,
        traps: [
          {
            value: computePressureLab(s.ws.features.leaks, s.ftRes, 10, []).totalFlowM3h,
            hint: 'Ese es el caudal a 10 Pa. Revisa la presión.',
          },
        ],
        explanation: `Son ${fmtNum(s.lab.totalFlowM3h, 0)} m³/h. Compáralo con la capacidad de tu ventilador antes de viajar: si no alcanza, habrá que sellar primero o llevar otro equipo.`,
      }),
      number({
        id: 'mine-rectifier:ratio',
        question: '¿Qué porcentaje de la altura de la sala está protegida?',
        where: 'Panel inferior: divide «H. protegida» por «Al».',
        unit: '%',
        answer: (hp / height) * 100,
        tolerance: 1,
        decimals: 0,
        traps: [{ value: (1 - hp / height) * 100, hint: 'Ese es el tramo sobre la altura protegida. Se pide el protegido.' }],
        explanation: `Son ${fmtNum(hp)} de ${fmtNum(height)} m. El tramo de arriba es la reserva: mientras la frontera baja por ahí, los equipos siguen cubiertos.`,
      }),
      bestSeal('mine-rectifier'),
    ];
  },
};

const cache = new Map<RoomTemplateId, Challenge>();

export function getChallenge(templateId: RoomTemplateId): Challenge | null {
  const build = BUILDERS[templateId];
  if (!build) return null;
  let challenge = cache.get(templateId);
  if (!challenge) {
    challenge = { templateId, exercises: build() };
    cache.set(templateId, challenge);
  }
  return challenge;
}

/** Acepta coma o punto decimal; null si no es un número. */
export function parseAnswer(raw: string): number | null {
  const text = raw.trim().replace(',', '.');
  if (!/^-?\d*\.?\d+$/.test(text)) return null;
  return Number(text);
}

export type NumberVerdict = { correct: true } | { correct: false; hint: string };

export function checkNumber(exercise: NumberExercise, value: number): NumberVerdict {
  const error = value - exercise.answer;
  if (Math.abs(error) <= exercise.tolerance + 1e-9) return { correct: true };
  const trap = exercise.traps.find((t) => Math.abs(value - t.value) <= exercise.tolerance + 1e-9);
  if (trap) return { correct: false, hint: trap.hint };
  if (Math.abs(error) <= exercise.tolerance * 4) {
    return { correct: false, hint: 'Estás muy cerca. Revisa el redondeo o si cambiaste algo en la sala.' };
  }
  return { correct: false, hint: error > 0 ? 'Te pasaste: es menos.' : 'Te faltó: es más.' };
}

/** `tried`: hubo al menos un error y sigue sin resolver. */
export type ExerciseStatus = 'first' | 'solved' | 'seen' | 'tried';
const STATUSES: unknown[] = ['first', 'solved', 'seen', 'tried'] satisfies ExerciseStatus[];
export type ChallengeProgress = Record<string, ExerciseStatus>;

const STORAGE_KEY = 'rackvol_challenges_v1';

export function parseChallengeProgress(raw: string | null): ChallengeProgress {
  const out: ChallengeProgress = {};
  try {
    const value: unknown = JSON.parse(raw ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
    for (const [id, status] of Object.entries(value)) {
      const known = CHALLENGE_ROOMS.some((room) => id.startsWith(`${room}:`));
      if (known && STATUSES.includes(status)) out[id] = status as ExerciseStatus;
    }
  } catch {
    // Un avance ilegible equivale a empezar de cero.
  }
  return out;
}

export function loadChallengeProgress(): ChallengeProgress {
  try {
    return parseChallengeProgress(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return {};
  }
}

export function saveChallengeProgress(progress: ChallengeProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Sin almacenamiento el avance dura lo que la ventana.
  }
}

export const isSolved = (status: ExerciseStatus | undefined) => status === 'first' || status === 'solved';

/** Ejercicios resueltos de una sala; ver la respuesta no cuenta. */
export const countSolved = (progress: ChallengeProgress, templateId: RoomTemplateId): number =>
  Object.entries(progress).filter(([id, s]) => id.startsWith(`${templateId}:`) && isSolved(s)).length;
