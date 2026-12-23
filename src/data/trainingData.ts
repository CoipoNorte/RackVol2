import {
  EnvironmentConfig,
  FanTestConfig,
  FanTestReading,
  GasAgent,
  RoomConfig,
} from '../types/rackvol';

export interface TrainingScenario {
  id: string;
  badge: string;
  title: string;
  difficulty: 'Básico' | 'Intermedio' | 'Avanzado';
  accent: string;
  summary: string;
  whatToLookFor: string;
  lesson: string;
  apply: {
    gasAgent: GasAgent;
    roomPatch?: Partial<RoomConfig>;
    envPatch?: Partial<EnvironmentConfig>;
    fanTestPatch: Partial<FanTestConfig>;
    /** Si true, genera lecturas sintéticas alineadas con este escenario */
    generateReadings?: boolean;
    /** Lecturas sintéticas personalizadas (p. ej. asimetría direccional) */
    customReadings?: FanTestReading[];
  };
}

function makeAsymmetricReadings(): FanTestReading[] {
  const now = Date.now();
  return [
    { id: 'case-p-10', direction: 'pressurize', inducedPressurePa: 10.2, flowM3h: 410, source: 'simulated', createdAt: new Date(now).toISOString() },
    { id: 'case-p-22', direction: 'pressurize', inducedPressurePa: 22.8, flowM3h: 695, source: 'simulated', createdAt: new Date(now + 1).toISOString() },
    { id: 'case-p-35', direction: 'pressurize', inducedPressurePa: 35.1, flowM3h: 920, source: 'simulated', createdAt: new Date(now + 2).toISOString() },
    { id: 'case-p-48', direction: 'pressurize', inducedPressurePa: 47.4, flowM3h: 1125, source: 'simulated', createdAt: new Date(now + 3).toISOString() },
    { id: 'case-p-60', direction: 'pressurize', inducedPressurePa: 59.8, flowM3h: 1310, source: 'simulated', createdAt: new Date(now + 4).toISOString() },
    { id: 'case-d-10', direction: 'depressurize', inducedPressurePa: 10.1, flowM3h: 245, source: 'simulated', createdAt: new Date(now + 5).toISOString() },
    { id: 'case-d-22', direction: 'depressurize', inducedPressurePa: 22.4, flowM3h: 412, source: 'simulated', createdAt: new Date(now + 6).toISOString() },
    { id: 'case-d-35', direction: 'depressurize', inducedPressurePa: 35.0, flowM3h: 550, source: 'simulated', createdAt: new Date(now + 7).toISOString() },
    { id: 'case-d-48', direction: 'depressurize', inducedPressurePa: 47.8, flowM3h: 678, source: 'simulated', createdAt: new Date(now + 8).toISOString() },
    { id: 'case-d-60', direction: 'depressurize', inducedPressurePa: 59.6, flowM3h: 785, source: 'simulated', createdAt: new Date(now + 9).toISOString() },
  ];
}

export const TRAINING_SCENARIOS: TrainingScenario[] = [
  {
    id: 'tight-prv',
    badge: 'PRV',
    title: 'Sala hermética que exige alivio de presión',
    difficulty: 'Intermedio',
    accent: 'border-l-cyan-500',
    summary: 'Recinto muy bien sellado (EqLA₁₀ ≈ 95 cm²) con IG-541 descargando en 60 s y tabiquería liviana (250 Pa máx.).',
    whatToLookFor: 'Observa cómo supera holgadamente el Hold Time, pero el pico de sobrepresión (+Pa) excede el límite estructural.',
    lesson: 'Un sellado perfecto protege el Hold Time, pero obliga a instalar un Pressure Relief Vent (PRV) calibrado que abra entre 50–100 Pa y cierre tras la descarga.',
    apply: {
      gasAgent: 'IG-541',
      fanTestPatch: {
        standard: 'nfpa2001',
        leakProfile: 'custom',
        customElaCm2: 95,
        leakExponent: 0.62,
        targetPressurePa: 50,
        testBaselinePressurePa: 0.4,
        enclosurePressureLimitPa: 250,
        holdModel: 'continuous',
        designConcPct: 40.4,
        initialConcPct: 42.0,
        minimumHoldConcPct: 34.3,
        dischargeTimeSec: 60,
        lowerLeakageFraction: 0.5,
        holdBiasPressurePa: 0,
        requiredHoldTimeMin: 10,
      },
      generateReadings: true,
    },
  },
  {
    id: 'halo-lower-leak',
    badge: 'F = 0.50',
    title: 'Halocarbono pesado (FK-5-1-12) con fuga baja',
    difficulty: 'Básico',
    accent: 'border-l-emerald-500',
    summary: 'Novec 1230 (11.55× densidad del aire) en sala con pasacables abiertos bajo piso técnico (EqLA₁₀ ≈ 680 cm²).',
    whatToLookFor: 'Compara el modelo afilado (NFPA), difuso (ISO) y mezcla continua, y mueve "Fuga inferior F" de 0.50 a 0.25.',
    lesson: 'Aunque los halocarbonos usan concentraciones pequeñas (4.5–7 %), su alta densidad acelera el drenaje por huecos bajos. Sellar piso y zócalos rinde mucho más que sellar el techo.',
    apply: {
      gasAgent: 'FK-5-1-12',
      fanTestPatch: {
        standard: 'nfpa2001',
        leakProfile: 'custom',
        customElaCm2: 680,
        leakExponent: 0.58,
        targetPressurePa: 50,
        testBaselinePressurePa: 0.7,
        enclosurePressureLimitPa: 500,
        holdModel: 'wide',
        designConcPct: 4.5,
        initialConcPct: 4.7,
        minimumHoldConcPct: 3.83,
        dischargeTimeSec: 10,
        lowerLeakageFraction: 0.5,
        holdBiasPressurePa: 0,
        requiredHoldTimeMin: 10,
      },
      generateReadings: true,
    },
  },
  {
    id: 'high-baseline',
    badge: 'ERROR',
    title: 'Viento o HVAC encendido (Baseline > 5 Pa)',
    difficulty: 'Básico',
    accent: 'border-l-rose-500',
    summary: 'Ensayo con presión de fondo de 6.4 Pa medida con el ventilador apagado.',
    whatToLookFor: 'Ve a la pestaña Ensayo y revisa cómo el control de calidad invalida la curva hasta reducir el baseline (< 5 Pa NFPA / < 3 Pa ISO).',
    lesson: 'Antes de encender el fan se promedia el baseline ~30 s. Si supera el límite normativo, el flujo medido estará contaminado por viento, efecto chimenea o manejadoras activas.',
    apply: {
      gasAgent: 'HFC-227ea',
      fanTestPatch: {
        standard: 'nfpa2001',
        leakProfile: 'good',
        customElaCm2: 260,
        leakExponent: 0.65,
        testBaselinePressurePa: 6.4,
        enclosurePressureLimitPa: 500,
        holdModel: 'sharp',
        designConcPct: 7.0,
        initialConcPct: 7.3,
        minimumHoldConcPct: 5.95,
        dischargeTimeSec: 10,
        lowerLeakageFraction: 0.5,
        holdBiasPressurePa: 1.5,
      },
      generateReadings: true,
    },
  },
  {
    id: 'asymmetry-damper',
    badge: 'ASIMETRÍA',
    title: 'Damper o puerta tipo válvula antirretorno',
    difficulty: 'Avanzado',
    accent: 'border-l-amber-500',
    summary: 'Protocolo ISO 14520 donde presurizar (+Pa) arroja ~60 % más caudal que despresurizar (−Pa).',
    whatToLookFor: 'Abre la pestaña Ensayo y observa en el gráfico log-log las dos líneas paralelas separadas y la alerta > 20 %.',
    lesson: 'Una diferencia direccional fuerte suele delatar puertas sin pestillo, compuertas gravitatorias de PRV mal cerradas o un panel blower door que se sella mejor en un sentido.',
    apply: {
      gasAgent: 'IG-55',
      fanTestPatch: {
        standard: 'iso14520',
        leakProfile: 'custom',
        customElaCm2: 350,
        leakExponent: 0.63,
        testBaselinePressurePa: 0.9,
        testInsideTempC: 21.0,
        testOutsideTempC: 15.0,
        enclosurePressureLimitPa: 500,
        holdModel: 'wide',
        designConcPct: 37.9,
        initialConcPct: 40.0,
        minimumHoldConcPct: 32.2,
        dischargeTimeSec: 60,
        lowerLeakageFraction: 0.5,
      },
      customReadings: makeAsymmetricReadings(),
    },
  },
  {
    id: 'high-altitude',
    badge: '2 600 m',
    title: 'CPD en gran altura (2 600 msnm)',
    difficulty: 'Intermedio',
    accent: 'border-l-violet-500',
    summary: 'Sitio en altura (similar a Bogotá, Quito o minería andina) con menor presión barométrica (~73.7 kPa).',
    whatToLookFor: 'Mira el factor de altitud (CF ≈ 0.73), la densidad del aire y cómo baja la masa/volumen de agente requerido respecto al nivel del mar.',
    lesson: 'A mayor elevación disminuye la densidad del aire ambiental; por ello tanto la corrección de cantidad de agente (ACF) como la densidad empleada por el DM32 cambian significativamente.',
    apply: {
      gasAgent: 'IG-541',
      envPatch: {
        elevationMsnm: 2600,
        tempCurrent: 15.0,
        tempMedian: 14.0,
        humidityCurrent: 48,
        humidityMedian: 55,
      },
      fanTestPatch: {
        standard: 'nfpa2001',
        leakProfile: 'good',
        customElaCm2: 260,
        leakExponent: 0.65,
        testBaselinePressurePa: 0.5,
        enclosurePressureLimitPa: 500,
        holdModel: 'continuous',
        designConcPct: 40.4,
        initialConcPct: 44.0,
        minimumHoldConcPct: 34.34,
        dischargeTimeSec: 60,
        lowerLeakageFraction: 0.5,
      },
      generateReadings: true,
    },
  },
  {
    id: 'continuous-mixing-crac',
    badge: 'MEZCLA',
    title: 'Data center con CRAC en recirculación',
    difficulty: 'Avanzado',
    accent: 'border-l-teal-500',
    summary: 'Equipos con ventiladores de alta velocidad impiden estratificación; se aplica modelo de mezcla continua.',
    whatToLookFor: 'Activa Simular gas para ver la neblina homogénea en toda la sala y compara `ci = design × 1.0` vs `+15%` adicional.',
    lesson: 'Si no se forma interfase (hay mezcla continua), solo puede perderse el 15 % de concentración antes de caer bajo 0.85 × C_diseño. Por eso suele añadirse agente extra (+15 % inicial) para sostener ≥ 10 min.',
    apply: {
      gasAgent: 'IG-100',
      fanTestPatch: {
        standard: 'iso14520',
        leakProfile: 'moderate',
        customElaCm2: 440,
        leakExponent: 0.67,
        testBaselinePressurePa: 0.8,
        enclosurePressureLimitPa: 500,
        holdModel: 'continuous',
        designConcPct: 40.3,
        initialConcPct: 46.3, // +15% aprox.
        minimumHoldConcPct: 34.25,
        dischargeTimeSec: 60,
        lowerLeakageFraction: 0.5,
        holdBiasPressurePa: 0.5,
        requiredHoldTimeMin: 10,
      },
      generateReadings: true,
    },
  },
  {
    id: 'upper-leak-f025',
    badge: 'F = 0.25',
    title: 'Techo con fugas: F = 0.25 con FM-200',
    difficulty: 'Intermedio',
    accent: 'border-l-pink-500',
    summary: 'Sala de control con HFC-227ea y la mayor parte de la fuga en techo y pasacables altos (EqLA₁₀ ≈ 420 cm², F = 0.25).',
    whatToLookFor: 'Compara el Hold Time con F = 0.25 frente a F = 0.50 en la pestaña Aire y PRV, y revisa el plano neutro y la curva del pre-ensayo.',
    lesson: 'Para un gas más denso que el aire, la fuga baja drena gas y la alta deja entrar aire. F = 0.50 es el supuesto conservador; medir BCLA permite usar un valor real y ajustar el hold sin sellar a ciegas.',
    apply: {
      gasAgent: 'HFC-227ea',
      fanTestPatch: {
        standard: 'nfpa2001',
        leakProfile: 'custom',
        customElaCm2: 420,
        leakExponent: 0.64,
        targetPressurePa: 50,
        testBaselinePressurePa: 0.6,
        enclosurePressureLimitPa: 500,
        holdModel: 'wide',
        designConcPct: 7.0,
        initialConcPct: 7.3,
        minimumHoldConcPct: 5.95,
        dischargeTimeSec: 10,
        lowerLeakageFraction: 0.25,
        holdBiasPressurePa: 0,
        requiredHoldTimeMin: 10,
      },
      generateReadings: true,
    },
  },
  {
    id: 'poor-seal-hfc125',
    badge: 'SELLADO DEFICIENTE',
    title: 'Cuarto eléctrico con sellado deficiente (FE-25)',
    difficulty: 'Avanzado',
    accent: 'border-l-yellow-500',
    summary: 'Recinto con pasamuros sin sellar (EqLA₁₀ ≈ 1 150 cm²) y HFC-125 al 8.7 %, por encima del NOAEL de 7.5 %.',
    whatToLookFor: 'Revisa el aviso de NOAEL en Agentes y la viabilidad del pre-ensayo: el escenario de sellado −35 % puede seguir sin cumplir el hold de 10 min.',
    lesson: 'Con fugas grandes el hold cae rápido y el refuerzo de sellado rinde más que añadir agente. HFC-125 exige además restringir la ocupación porque su concentración de diseño supera el NOAEL.',
    apply: {
      gasAgent: 'HFC-125',
      fanTestPatch: {
        standard: 'iso14520',
        leakProfile: 'custom',
        customElaCm2: 1150,
        leakExponent: 0.66,
        targetPressurePa: 50,
        testBaselinePressurePa: 0.8,
        enclosurePressureLimitPa: 400,
        holdModel: 'sharp',
        designConcPct: 8.7,
        initialConcPct: 9.2,
        minimumHoldConcPct: 7.4,
        dischargeTimeSec: 10,
        lowerLeakageFraction: 0.5,
        holdBiasPressurePa: 0,
        requiredHoldTimeMin: 10,
      },
      generateReadings: true,
    },
  },
];

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  tag: string;
}

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'q1',
    tag: 'Protocolo',
    question: 'Según NFPA 2001 (Annex C) e ISO 14520 (Annex E), ¿cuál es el límite máximo de presión bias medida con el ventilador apagado?',
    options: [
      'NFPA < 10 Pa · ISO < 5 Pa',
      'NFPA < 5 Pa · ISO < 3 Pa',
      'NFPA < 3 Pa · ISO < 5 Pa',
      'No existe límite mientras se use el botón Baseline',
    ],
    correctIndex: 1,
    explanation: 'NFPA 2001 exige bias < 5 Pa y ISO 14520 exige < 3 Pa. Un bias excesivo (viento, HVAC o chimenea) distorsiona la curva Q-P aunque se aplique baseline.',
  },
  {
    id: 'q2',
    tag: 'Curva Q-P',
    question: 'En la ecuación Q = k₁ × ΔPⁿ, ¿qué significa físicamente un exponente n cercano a 0.50 frente a uno cercano a 0.85–1.00?',
    options: [
      '0.50 indica fuga laminar; 1.00 indica un agujero grande',
      '0.50 indica orificio turbulento/abierto; valores altos indican grietas estrechas o flujo laminar',
      'El valor de n solo depende de la temperatura del recinto',
      'n = 0.50 solo aplica a gases inertes',
    ],
    correctIndex: 1,
    explanation: 'Por la ecuación de Bernoulli, un orificio afilado abierto da n = 0.50. A medida que predominan rendijas finas, juntas y pasamuros largos, el flujo se vuelve más viscoso y n sube hacia 0.65–1.0.',
  },
  {
    id: 'q3',
    tag: 'Métricas',
    question: '¿Qué diferencia existe entre EqLA₁₀ y EfLA₄?',
    options: [
      'Son exactamente lo mismo en distintas unidades',
      'EqLA₁₀ usa Cd = 0.61 a 10 Pa (estándar en FanTestic Integrity); EfLA₄ usa Cd = 1.0 a 4 Pa (ASTM)',
      'EqLA₁₀ solo mide fugas de techo y EfLA₄ solo de piso',
      'EfLA₄ siempre es el doble que EqLA₁₀',
    ],
    correctIndex: 1,
    explanation: 'EqLA₁₀ (Cd = 0.61) representa mejor el área física real de un orificio en placa delgada; EfLA₄ (Cd = 1.0, ASTM E779) resulta numéricamente menor y no deben mezclarse.',
  },
  {
    id: 'q4',
    tag: 'Hold Time',
    question: '¿Por qué la mayoría de los modelos asume por defecto una fracción de fuga inferior F = 0.50 cuando no se realiza prueba BCLA?',
    options: [
      'Porque el techo nunca tiene fugas',
      'Porque repartir 50 % arriba y 50 % abajo maximiza el flujo drenante y entrega el peor caso conservador',
      'Porque F = 0.50 siempre duplica el Hold Time',
      'Porque solo se permite usar un ventilador en salas de servidores',
    ],
    correctIndex: 1,
    explanation: 'El efecto sifón/chimenea alcanza su caudal máximo cuando el área de entrada (arriba) y salida (abajo) están equilibradas (F ≈ 0.50).',
  },
  {
    id: 'q5',
    tag: 'Modelos',
    question: 'Entre el modelo de interfase afilada (NFPA clásico) y el modelo de interfase difusa (ISO Annex E), ¿cuál predice normalmente un Hold Time más corto (conservador)?',
    options: [
      'Interfase afilada',
      'Interfase difusa (Wide Descending Interface)',
      'Ambos dan exactamente el mismo tiempo',
      'Depende exclusivamente del color del ventilador',
    ],
    correctIndex: 1,
    explanation: 'El modelo difuso incorpora un gradiente de mezcla lineal en la zona superior, exigiendo que el frente descienda menos para alcanzar 85 % de concentración y arrojando hasta ~40 % menos Hold Time.',
  },
  {
    id: 'q6',
    tag: 'Venting',
    question: 'Una sala nueva queda extremadamente hermética (EqLA₁₀ muy bajo). ¿Qué riesgo principal aparece durante la descarga?',
    options: [
      'Que el gas no apague el fuego por exceso de presión',
      'Daño estructural por sobrepresión pico (+Pa) si no existe un PRV adecuado',
      'Que el Hold Time sea demasiado corto',
      'Ningún riesgo; cuanto más hermética, mejor siempre',
    ],
    correctIndex: 1,
    explanation: 'El gas inerte añade ~40 % de volumen en ~60 s y los halocarbonos se expanden en ≤ 10 s. Sin fuga suficiente o PRV calibrado, los tabiques, puertas o vidrios pueden fallar.',
  },
  {
    id: 'q7',
    tag: 'Agentes',
    question: '¿Qué agente de la lista posee mayor densidad relativa de vapor frente al aire y exige especial cuidado sellando zócalos y piso técnico?',
    options: [
      'IG-100 (N₂)',
      'IG-541 (Inergen)',
      'HFC-23 (FE-13)',
      'FK-5-1-12 (Novec 1230)',
    ],
    correctIndex: 3,
    explanation: 'FK-5-1-12 tiene una masa molecular de 316 g/mol (~11.5× aire puro), frente a ~6× de HFC-227ea, ~2.4× de HFC-23 y ~0.97× de IG-100.',
  },
  {
    id: 'q8',
    tag: 'Procedimiento',
    question: 'Durante un ensayo de integridad con Fan Test, ¿qué ocurre con los PRV (dampers de alivio de presión) para el test de Hold Time?',
    options: [
      'Se mantienen en posición cerrada normal, pero NO se encintan para medir también su fuga en reposo',
      'Se abren completamente al 100 %',
      'Se retiran del muro durante toda la prueba',
      'Se sellan siempre con silicona permanente',
    ],
    correctIndex: 0,
    explanation: 'Para Hold Time los PRV permanecen cerrados en su condición operativa normal (sin sellado artificial). Para probar la capacidad de alivio de presión pico se ensayan abiertos/trabados a 125 Pa.',
  },
  {
    id: 'q9',
    tag: 'Seguridad',
    question: '¿Cuál es el tiempo máximo de descarga típico exigido para lograr 95 % de la concentración de diseño en halocarbonos vs. gases inertes?',
    options: [
      'Halocarbonos ≤ 60 s · Inertes ≤ 10 s',
      'Halocarbonos ≤ 10 s · Inertes ≤ 60 s (hasta 120 s según clase/diseño)',
      'Ambos ≤ 5 minutos',
      'No existe límite de tiempo de descarga',
    ],
    correctIndex: 1,
    explanation: 'Los halocarbonos descargan rápido (≤ 10 s) para evitar descomposición térmica (HF); los inertes descargan en ~60 s (hasta 120 s para Clase A/C bajo ciertas normas).',
  },
  {
    id: 'q10',
    tag: 'Seguridad',
    question: 'En IG-541 (Inergen), ¿por qué se incorpora un 8 % de CO₂ en la mezcla?',
    options: [
      'Para abaratar el costo de los cilindros',
      'Para reducir el peso molecular de la mezcla',
      'Para estimular el reflejo respiratorio natural cuando desciende el oxígeno en zonas ocupables',
      'Para incrementar la presión de vapor en frío',
    ],
    correctIndex: 2,
    explanation: 'Un ligero aumento de CO₂ acelera suavemente la ventilación pulmonar humana, mejorando la oxigenación cerebral si alguien permanece en la sala durante la evacuación.',
  },
  {
    id: 'q11',
    tag: 'Pre-ensayo',
    question: 'En la curva Q–ΔP del pre-ensayo, ¿qué representa la banda de incertidumbre?',
    options: [
      'Un intervalo de confianza estadístico del 95 % calculado con los datos',
      'Una referencia educativa según el origen de la curva: manual ±12 %, mixta ±20 %, DEMO ±25 % y perfil supuesto ±35 %',
      'La tolerancia de fábrica del ventilador del blower door',
      'El área máxima de fuga permitida por la norma',
    ],
    correctIndex: 1,
    explanation: 'La banda es una referencia educativa de screening, no un intervalo estadístico. Se amplía cuando la curva se apoya en datos DEMO o en un perfil supuesto sin lecturas.',
  },
  {
    id: 'q12',
    tag: 'Fugas',
    question: 'Si la fracción de fuga inferior es F = 0.30, ¿cómo se reparte el área de fuga del recinto?',
    options: [
      '30 % en la parte inferior y 70 % en la superior',
      '70 % en la parte inferior y 30 % en la superior',
      '30 % en las paredes y 70 % en el techo',
      'El 30 % de la fuga es permanente y el resto solo aparece con presión',
    ],
    correctIndex: 0,
    explanation: 'F es la proporción del área total de fuga situada en la parte baja del recinto (F = BCLA / EqLA total). El resto queda en la parte superior.',
  },
  {
    id: 'q13',
    tag: 'Agentes',
    question: '¿Por qué los halocarbonos deben descargar en 10 s o menos?',
    options: [
      'Para que el ventilador del Fan Test no se detenga',
      'Para limitar la descomposición térmica del agente y la formación de HF',
      'Porque su vapor es más liviano que el aire',
      'Para evitar que aumente la presión barométrica de la sala',
    ],
    correctIndex: 1,
    explanation: 'Una descarga rápida reduce el tiempo de exposición del agente a la llama y limita la descomposición térmica, que puede generar fluoruro de hidrógeno (HF).',
  },
  {
    id: 'q14',
    tag: 'Volumen',
    question: 'En un recinto con cielo falso, ¿qué volumen resta el mobiliario al volumen neto protegido?',
    options: [
      'Solo el volumen de los objetos apoyados directamente en el piso',
      'El volumen de racks, mobiliario y equipos HVAC que queda dentro de la altura protegida, respetando su elevación',
      'Ninguno: el mobiliario solo se muestra en 3D y no afecta el cálculo',
      'El volumen completo de cada objeto, aunque quede por encima de la altura protegida',
    ],
    correctIndex: 1,
    explanation: 'El volumen neto protegido descuenta lo que ocupa cada objeto dentro de la franja protegida. La parte que queda por encima del cielo falso no se resta de esa franja.',
  },
  {
    id: 'q15',
    tag: 'Modelos',
    question: '¿Cuándo corresponde aplicar el modelo de mezcla continua (continuous)?',
    options: [
      'Cuando el recinto está completamente sellado y sin ventilación',
      'Cuando ventiladores o equipos CRAC mantienen el aire bien mezclado y no se forma una interfase estable',
      'Solo en halocarbonos con densidad de vapor mayor que el aire',
      'Únicamente cuando no existe ningún dato de fuga',
    ],
    correctIndex: 1,
    explanation: 'Con mezcla continua la concentración es casi homogénea en todo el volumen. El criterio de hold se vuelve más exigente porque solo se admite una caída del 15 % sobre la concentración de diseño.',
  },
];

export interface GlossaryItem {
  term: string;
  unit?: string;
  definition: string;
  category: 'Ensayo' | 'Física' | 'Agentes' | 'Normativa';
}

export const GLOSSARY_ITEMS: GlossaryItem[] = [
  { term: 'EqLA₁₀', unit: 'cm²', category: 'Ensayo', definition: 'Área Equivalente de Fuga a 10 Pa con coeficiente de descarga Cd = 0.61. Representa el tamaño de un único agujero en placa delgada con igual caudal que todas las grietas del recinto.' },
  { term: 'EfLA₄', unit: 'cm²', category: 'Ensayo', definition: 'Área Efectiva de Fuga (ASTM E779) evaluada a 4 Pa con Cd = 1.0. No es intercambiable directamente con EqLA₁₀.' },
  { term: 'BCLA', unit: 'cm²', category: 'Ensayo', definition: 'Below Ceiling Leakage Area: fuga medida exclusivamente bajo el cielo falso/techo suspendido para determinar el valor real de F en lugar de asumir 0.50.' },
  { term: 'F (Fracción baja)', unit: '0.15–0.50', category: 'Física', definition: 'Proporción del área total de fugas ubicada en la parte inferior del recinto (F = BCLA / Total EqLA). F = 0.50 es la hipótesis más conservadora.' },
  { term: 'k₁ y n', unit: '(m³/h)/Paⁿ', category: 'Física', definition: 'Constante y exponente de la ley de potencia Q = k₁ × ΔPⁿ ajustados en regresión log-log con lecturas del blower door.' },
  { term: 'Baseline (P_bt)', unit: 'Pa', category: 'Ensayo', definition: 'Presión diferencial de fondo con el fan apagado (~30 s). Debe ser < 5 Pa (NFPA 2001) o < 3 Pa (ISO 14520).' },
  { term: 'Bias hold (P_bh)', unit: 'Pa', category: 'Física', definition: 'Presión permanente esperada durante el periodo de retención (viento, efecto chimenea o desequilibrio HVAC). Distinta de P_bt.' },
  { term: 'ACH₅₀', unit: '1/h', category: 'Ensayo', definition: 'Renovaciones de aire por hora a 50 Pa divididas por el volumen neto del recinto. Útil para comparar hermeticidad entre salas.' },
  { term: 'Plano neutro (H_np)', unit: 'm', category: 'Física', definition: 'Cota donde la presión interior iguala a la exterior tras la descarga. Por debajo sale gas pesado; por encima entra aire fresco.' },
  { term: 'PRV', unit: 'cm² / m²', category: 'Normativa', definition: 'Pressure Relief Vent: compuerta calibrada que se abre solo durante la descarga para evitar daños estructurales por sobrepresión o subpresión.' },
  { term: 'Hold Time', unit: 'min', category: 'Normativa', definition: 'Tiempo que la concentración permanece ≥ 85 % de la concentración de diseño en la cota protegida (meta habitual ≥ 10 min).' },
  { term: 'NOAEL / LOAEL', unit: '% vol.', category: 'Agentes', definition: 'Nivel sin efecto adverso observable / menor nivel con efecto adverso observable. Definen si el recinto es apto para ocupación y tiempos de evacuación.' },
  { term: 'ACF', unit: 'adim.', category: 'Agentes', definition: 'Altitude Correction Factor (P / 101.325 kPa). Ajusta la cantidad de agente según la presión barométrica del sitio (msnm).' },
  { term: 'S(T)', unit: 'm³/kg', category: 'Agentes', definition: 'Volumen específico del vapor sobrecalentado en halocarbonos: S = k₁ + k₂ × T. Permite convertir volumen en masa exacta (kg).' },
  { term: 'Pleno (plenum)', unit: 'm³', category: 'Física', definition: 'Volumen intermedio entre el piso o cielo falso y la losa del recinto. Puede incluirse o no en el volumen bruto y protegido según la configuración de la estructura.' },
  { term: 'Sobrepresión pico', unit: 'Pa', category: 'Física', definition: 'Aumento máximo estimado de presión durante la descarga del agente. Se compara con el límite estructural y el área de alivio PRV como referencia de screening.' },
  { term: 'Densidad relativa de vapor', unit: 'adim.', category: 'Agentes', definition: 'Relación entre la masa molecular del agente y la del aire. Valores mayores que 1 indican un vapor más pesado que tiende a estratificarse y drenar por fugas bajas.' },
  { term: 'Diferencia direccional', unit: '%', category: 'Ensayo', definition: 'Diferencia porcentual entre el caudal medido al presurizar y al despresurizar. Una diferencia alta sugiere damper, puerta o sello que se comportan de forma asimétrica.' },
  { term: 'Coeficiente de determinación (R²)', unit: 'adim.', category: 'Ensayo', definition: 'Bondad de ajuste de la regresión log-log Q–ΔP. Un R² bajo indica que los puntos no siguen bien la ley de potencia y la curva es poco fiable.' },
];
