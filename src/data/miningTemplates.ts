import {
  createDefaultRoomFeatures,
  HvacUnitSpec,
  LeakSpec,
  RoomFeaturesConfig,
  WindowSpec,
} from '../types/rackvol';
import type { RoomTemplate, RoomTemplateObjectSeed } from './roomTemplates';

/**
 * Recintos de práctica inspirados en instalaciones típicas de la minería chilena.
 *
 * Son salas FICTICIAS: no reproducen planos ni datos de ninguna faena o empresa.
 * La altitud, el clima, las medidas y las fugas son supuestos didácticos editables;
 * nunca incluyen lecturas de ensayo.
 */

const leak = (
  id: string,
  label: string,
  place: Pick<LeakSpec, 'surface' | 'wall' | 'offset' | 'height' | 'side'>,
  areaCm2: number,
  hint: string
): LeakSpec => ({ id, label, ...place, areaCm2, notes: `Supuesto de práctica: ${hint}` });

const onWall = (
  wall: NonNullable<LeakSpec['wall']>,
  offset: number,
  height: number,
  side: LeakSpec['side']
) => ({ surface: 'wall' as const, wall, offset, height, side });

const hvac = (
  unit: Pick<HvacUnitSpec, 'id' | 'label' | 'kind' | 'mount' | 'width' | 'depth' | 'height' | 'x' | 'z'> &
    Partial<HvacUnitSpec>
): HvacUnitSpec => ({ rotation: 0, mountHeight: 0, subtractVolume: true, ...unit });

const features = (patch: Partial<RoomFeaturesConfig>): RoomFeaturesConfig => ({
  ...createDefaultRoomFeatures(),
  ...patch,
});

const win = (
  id: string,
  label: string,
  wall: WindowSpec['wall'],
  offset: number,
  width: number
): WindowSpec => ({ id, label, wall, offset, width, height: 1.2, sillHeight: 1.0 });

/** Coloca una serie del mismo preset a lo largo del eje Z. */
const column = (
  presetId: string,
  label: string,
  x: number,
  rotation: number,
  zs: number[]
): RoomTemplateObjectSeed[] =>
  zs.map((z, i) => ({
    presetId,
    label: zs.length > 1 ? `${label} ${i + 1}` : label,
    x,
    z,
    rotation,
  }));

export const MINING_TEMPLATES: RoomTemplate[] = [
  {
    id: 'mine-ccm',
    group: 'mineria-cl',
    name: 'Sala eléctrica de concentradora',
    subtitle: 'CCM, variadores y celdas MT a 3100 msnm',
    description:
      'Sala eléctrica de 5 × 14 m para molienda y flotación: CCM y variadores al oeste, celdas de media tensión, tableros, UPS y baterías al este.',
    room: { name: 'Sala eléctrica de concentradora', width: 5.0, length: 14.0, height: 3.6, protectedHeight: 3.0 },
    door: { wall: 'south', offset: 0, width: 1.0, height: 2.1, fanActive: true },
    environment: { elevationMsnm: 3100, humidityMedian: 22, humidityCurrent: 18, tempMedian: 12, tempCurrent: 21 },
    gasAgent: 'HFC-227ea',
    leakProfile: 'moderate',
    features: features({
      leaks: [
        leak('leak-1', 'Pasacables CCM norte', { surface: 'floor', wall: null, offset: -1.8, height: 0, side: 'lower' }, 140, 'canalización inferior con sello cortafuego incompleto.'),
        leak('leak-2', 'Burlete inferior de puerta', onWall('south', 0.65, 0.05, 'lower'), 45, 'luz bajo la hoja; revisar con humo.'),
        leak('leak-3', 'Paso de bandejas', onWall('north', -1.8, 2.8, 'upper'), 90, 'bandejas que atraviesan el muro sin relleno.'),
        leak('leak-4', 'Damper de presurización', onWall('east', 5.6, 3.0, 'upper'), 60, 'damper que no cierra por completo.'),
      ],
      hvacUnits: [
        hvac({ id: 'hvac-1', label: 'Clima de precisión', kind: 'precision', mount: 'floor', width: 1.2, depth: 0.8, height: 1.95, x: 0.5, z: 11.6, rotation: 90 }),
      ],
    }),
    racks: [],
    objects: [
      ...column('ccm-3-columnas', 'CCM', 0.4, 90, [1.2, 2.75, 4.3, 5.85]),
      ...column('variador-frecuencia', 'Variador de bomba', 0.5, 90, [8.0, 9.3]),
      ...column('celda-media-tension', 'Celda MT', 4.1, 270, [1.0, 1.85, 2.7]),
      ...column('tablero-distribucion', 'Tablero de distribución', 4.7, 270, [4.2, 5.1]),
      ...column('tablero-plc', 'Tablero PLC', 4.6, 270, [6.3, 7.2]),
      ...column('ups-industrial', 'UPS industrial', 4.5, 270, [8.6]),
      ...column('banco-baterias', 'Banco de baterías', 4.5, 270, [10.2]),
      ...column('cilindro-agente', 'Cilindro de agente', 4.7, 270, [12.0, 12.5]),
      { presetId: 'panel-incendio', label: 'Panel de extinción', x: 4.85, z: 13.3, rotation: 270, elevation: 1.3 },
      { presetId: 'extintor-co2', label: 'Extintor CO₂', x: 0.3, z: 13.3 },
      { presetId: 'bandeja-cables', label: 'Bandeja 1', x: 0.4, z: 2.0, rotation: 90, elevation: 2.7 },
      { presetId: 'bandeja-cables', label: 'Bandeja 2', x: 0.4, z: 5.1, rotation: 90, elevation: 2.7 },
    ],
    practice: {
      difficulty: 'Intermedio',
      goal: 'Descontar bien el volumen de los gabinetes y encontrar las fugas de canalizaciones.',
      tasks: [
        'Compara el volumen bruto con el neto y anota cuánto descuentan los equipos.',
        'Cambia la elevación de 3100 a 0 msnm y compara la masa de agente estimada.',
        'Recorre las fugas e indica cuáles sellarías antes de montar el ventilador.',
      ],
    },
    note: 'Sala ficticia; medidas, clima y fugas son supuestos editables.',
  },
  {
    id: 'mine-ehouse',
    group: 'mineria-cl',
    name: 'Sala eléctrica modular (E-House)',
    subtitle: 'Módulo metálico a 4400 msnm',
    description:
      'Módulo prefabricado de 3.4 × 12 m en altura extrema, con CCM, variadores, UPS y climatización mural.',
    room: { name: 'Sala eléctrica modular (E-House)', width: 3.4, length: 12.0, height: 3.0, protectedHeight: 2.6 },
    door: { wall: 'south', offset: 0, width: 1.0, height: 2.1, fanActive: true },
    environment: { elevationMsnm: 4400, humidityMedian: 25, humidityCurrent: 15, tempMedian: 4, tempCurrent: 20 },
    gasAgent: 'FK-5-1-12',
    leakProfile: 'good',
    features: features({
      leaks: [
        leak('leak-1', 'Placa de cables inferior', { surface: 'floor', wall: null, offset: -1.2, height: 0, side: 'lower' }, 80, 'prensaestopas de reserva sin tapón.'),
        leak('leak-2', 'Junta entre módulos', onWall('east', 0, 1.5, 'upper'), 35, 'sello de unión fatigado por transporte y ciclo térmico.'),
        leak('leak-3', 'Puerta de escape norte', onWall('north', 0, 0.05, 'lower'), 40, 'segunda puerta con burlete gastado.'),
      ],
      hvacUnits: [
        hvac({ id: 'hvac-1', label: 'Clima mural norte', kind: 'other', mount: 'wall', width: 1.0, depth: 0.4, height: 0.7, x: 1.7, z: 0.25, mountHeight: 2.5 }),
      ],
    }),
    racks: [],
    objects: [
      ...column('ccm-3-columnas', 'CCM', 0.4, 90, [1.0, 2.55, 4.1]),
      ...column('variador-frecuencia', 'Variador', 0.5, 90, [5.6, 6.85]),
      ...column('tablero-plc', 'Tablero PLC', 0.4, 90, [8.0]),
      ...column('tablero-distribucion', 'Tablero de distribución', 3.1, 270, [1.0, 1.9]),
      ...column('ups-industrial', 'UPS industrial', 2.9, 270, [3.2]),
      ...column('banco-baterias', 'Banco de baterías', 2.9, 270, [4.8]),
      ...column('cilindro-agente', 'Cilindro de agente', 3.1, 270, [6.4]),
      { presetId: 'extintor-co2', label: 'Extintor CO₂', x: 3.2, z: 10.2 },
      { presetId: 'panel-incendio', label: 'Panel de extinción', x: 3.25, z: 10.8, rotation: 270, elevation: 1.3 },
    ],
    practice: {
      difficulty: 'Avanzado',
      goal: 'Ver cuánto pesan la altitud extrema y la segunda puerta en un recinto pequeño.',
      tasks: [
        'Registra presión barométrica y densidad del aire a 4400 msnm y compáralas con el nivel del mar.',
        'Decide en qué puerta montarías el ventilador y cómo dejarías la otra.',
        'Usa los escenarios B y C del pre-ensayo para ver cuánto cambia la retención con el sellado.',
      ],
    },
    note: 'Sala ficticia; altitud representativa de la alta cordillera del norte.',
  },
  {
    id: 'mine-control-room',
    group: 'mineria-cl',
    name: 'Sala de control de planta',
    subtitle: 'Consolas, videowall y plenums',
    description:
      'Sala de control de 8 × 9 m con piso y cielo falsos, cuatro consolas, videowall y ventanas hacia la planta.',
    room: { name: 'Sala de control de planta', width: 8.0, length: 9.0, height: 3.2, protectedHeight: 2.5 },
    door: { wall: 'south', offset: 0, width: 1.0, height: 2.1, fanActive: true },
    environment: { elevationMsnm: 2870, humidityMedian: 20, humidityCurrent: 30, tempMedian: 13, tempCurrent: 22 },
    gasAgent: 'IG-541',
    leakProfile: 'moderate',
    features: features({
      raisedFloor: { enabled: true, plenumHeight: 0.3, includePlenumVolume: true },
      falseCeiling: { enabled: true, height: 2.7, includePlenumVolume: false },
      windows: [win('win-1', 'Ventana a planta 1', 'east', -1.8, 2.0), win('win-2', 'Ventana a planta 2', 'east', 1.0, 2.0)],
      leaks: [
        leak('leak-1', 'Pasacables bajo piso', onWall('west', -2.5, 0.15, 'lower'), 110, 'cables que cruzan el muro bajo el piso falso.'),
        leak('leak-2', 'Marco de ventana', onWall('east', -0.7, 1.4, 'upper'), 25, 'sello perimetral reseco.'),
        leak('leak-3', 'Muro abierto sobre cielo', onWall('north', 2.5, 3.1, 'upper'), 180, 'tabique que no llega hasta la losa.'),
      ],
      hvacUnits: [
        hvac({ id: 'hvac-1', label: 'Cassette central', kind: 'cassette', mount: 'ceiling', width: 0.84, depth: 0.84, height: 0.3, x: 4.0, z: 4.4, mountHeight: 2.55, subtractVolume: false }),
      ],
    }),
    racks: [],
    objects: [
      { presetId: 'videowall', label: 'Videowall de proceso', x: 4.0, z: 0.3, elevation: 0.6 },
      ...[3.0, 5.6].flatMap((z, row) =>
        [2.4, 5.6].flatMap((x, col): RoomTemplateObjectSeed[] => {
          const n = row * 2 + col + 1;
          return [
            { presetId: 'consola-operacion', label: `Consola ${n}`, x, z, rotation: 180 },
            { presetId: 'silla-oficina', label: `Silla ${n}`, x, z: z + 1.0, rotation: 180 },
          ];
        })
      ),
      ...column('tablero-plc', 'Tablero PLC', 0.4, 90, [1.4]),
      { presetId: 'dispensador-agua', label: 'Dispensador de agua', x: 7.6, z: 8.3, rotation: 270 },
      { presetId: 'panel-incendio', label: 'Panel de extinción', x: 7.85, z: 7.4, rotation: 270, elevation: 1.3 },
      { presetId: 'extintor-co2', label: 'Extintor CO₂', x: 0.3, z: 8.5 },
    ],
    practice: {
      difficulty: 'Avanzado',
      goal: 'Definir el límite real del recinto cuando hay piso falso y cielo falso.',
      tasks: [
        'Incluye y excluye cada plenum del volumen y explica la diferencia.',
        'Evalúa el muro abierto sobre el cielo: ¿pertenece a la envolvente protegida?',
        'Planifica la evacuación de operadores y el estado del clima durante el ensayo.',
      ],
    },
    note: 'Recinto ocupado y ficticio; valida seguridad de personas con el responsable del sistema.',
  },
  {
    id: 'mine-remote-ops',
    group: 'mineria-cl',
    name: 'Centro integrado de operaciones',
    subtitle: 'Operación remota en ciudad, 570 msnm',
    description:
      'Centro de operación remota de 12 × 10 m en ciudad, con seis consolas, doble videowall y piso técnico.',
    room: { name: 'Centro integrado de operaciones', width: 12.0, length: 10.0, height: 3.6, protectedHeight: 2.6 },
    door: { wall: 'south', offset: 0, width: 1.0, height: 2.1, fanActive: true },
    environment: { elevationMsnm: 570, humidityMedian: 55, humidityCurrent: 45, tempMedian: 15, tempCurrent: 22 },
    gasAgent: 'IG-541',
    leakProfile: 'good',
    features: features({
      raisedFloor: { enabled: true, plenumHeight: 0.45, includePlenumVolume: true },
      falseCeiling: { enabled: true, height: 2.9, includePlenumVolume: false },
      windows: [win('win-1', 'Vidrio de visitas', 'west', 0, 4.0)],
      leaks: [
        leak('leak-1', 'Ductos de fibra', onWall('north', -4, 0.2, 'lower'), 60, 'ductos de reserva sin tapón bajo el piso.'),
        leak('leak-2', 'Damper de retorno', { surface: 'ceiling', wall: null, offset: 3, height: 3.3, side: 'upper' }, 120, 'confirmar el cierre con la señal de descarga.'),
      ],
      hvacUnits: [
        hvac({ id: 'hvac-1', label: 'Clima de precisión', kind: 'precision', mount: 'floor', width: 1.2, depth: 0.8, height: 1.95, x: 11.5, z: 8.6, rotation: 270 }),
      ],
    }),
    racks: [],
    objects: [
      { presetId: 'videowall', label: 'Videowall mina', x: 3.4, z: 0.3, elevation: 0.6 },
      { presetId: 'videowall', label: 'Videowall planta', x: 8.6, z: 0.3, elevation: 0.6 },
      ...[3.2, 5.8].flatMap((z, row) =>
        [2.4, 6.0, 9.6].flatMap((x, col): RoomTemplateObjectSeed[] => {
          const n = row * 3 + col + 1;
          return [
            { presetId: 'consola-operacion', label: `Consola ${n}`, x, z, rotation: 180 },
            { presetId: 'silla-oficina', label: `Silla ${n}`, x, z: z + 1.0, rotation: 180 },
          ];
        })
      ),
      { presetId: 'mesa-reunion', label: 'Mesa de coordinación', x: 2.0, z: 8.8 },
      { presetId: 'panel-incendio', label: 'Panel de extinción', x: 7.2, z: 9.85, rotation: 180, elevation: 1.3 },
      { presetId: 'extintor-co2', label: 'Extintor CO₂', x: 7.9, z: 9.7 },
    ],
    practice: {
      difficulty: 'Intermedio',
      goal: 'Trabajar un volumen grande con gas inerte y revisar la necesidad de alivio de presión.',
      tasks: [
        'Estima los cilindros de IG-541 y la sobrepresión de descarga.',
        'Agrega una PRV en Recinto → Clima y PRV y compara el área instalada con la sugerida.',
        'Compara este recinto con la E-House: cambian el volumen y la altitud.',
      ],
    },
    note: 'Sala ficticia; no representa el centro de ninguna compañía.',
  },
  {
    id: 'mine-site-datacenter',
    group: 'mineria-cl',
    name: 'Sala de datos en faena',
    subtitle: '8 racks TI/TO a 4000 msnm',
    description:
      'Sala de 6 × 8 m con ocho racks de red, despacho de flota y servidores de control, UPS, baterías y piso falso.',
    room: { name: 'Sala de datos en faena', width: 6.0, length: 8.0, height: 3.2, protectedHeight: 2.6 },
    door: { wall: 'south', offset: -1.0, width: 1.0, height: 2.1, fanActive: true },
    environment: { elevationMsnm: 4000, humidityMedian: 25, humidityCurrent: 25, tempMedian: 5, tempCurrent: 20 },
    gasAgent: 'HFC-227ea',
    leakProfile: 'good',
    features: features({
      raisedFloor: { enabled: true, plenumHeight: 0.3, includePlenumVolume: true },
      leaks: [
        leak('leak-1', 'Ingreso de fibra y radio', onWall('north', -1.5, 0.15, 'lower'), 70, 'ducto de antena y fibra sin espuma ni sello.'),
        leak('leak-2', 'Drenaje de condensado', { surface: 'floor', wall: null, offset: 2.4, height: 0, side: 'lower' }, 15, 'desagüe sin sifón con agua.'),
        leak('leak-3', 'Ducto a antena', onWall('east', -3.2, 2.9, 'upper'), 30, 'pasamuros superior abierto.'),
      ],
      hvacUnits: [
        hvac({ id: 'hvac-1', label: 'CRAC de sala', kind: 'precision', mount: 'floor', width: 1.0, depth: 0.8, height: 1.95, x: 5.4, z: 1.0, rotation: 0 }),
      ],
    }),
    racks: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({
      label: `R-0${i + 1}`,
      width: 0.6,
      depth: 1.0,
      height: 2.0,
      x: 1.3 + (i % 4) * 0.65,
      z: i < 4 ? 2.2 : 4.8,
      rotation: i < 4 ? 0 : 180,
    })),
    objects: [
      ...column('ups-industrial', 'UPS de sala', 5.5, 270, [3.0]),
      ...column('banco-baterias', 'Banco de baterías', 5.5, 270, [4.9]),
      ...column('cilindro-agente', 'Cilindro de agente', 5.7, 270, [6.4, 6.9]),
      { presetId: 'mesa-auxiliar', label: 'Mesa de apoyo', x: 0.5, z: 7.3 },
      { presetId: 'panel-incendio', label: 'Panel de extinción', x: 3.2, z: 7.85, rotation: 180, elevation: 1.3 },
      { presetId: 'extintor-co2', label: 'Extintor CO₂', x: 3.9, z: 7.7 },
    ],
    practice: {
      difficulty: 'Básico',
      goal: 'Practicar el flujo completo en la sala más parecida a un CPD convencional.',
      tasks: [
        'Verifica volumen neto, altura del rack más alto y altura protegida.',
        'Completa el checklist de la pestaña Pre-ensayo.',
        'Genera lecturas DEMO, revisa la curva y luego bórralas antes de ingresar datos reales.',
      ],
    },
    note: 'Buen punto de partida. Sala ficticia sin lecturas de ensayo.',
  },
  {
    id: 'mine-underground',
    group: 'mineria-cl',
    name: 'Sala eléctrica interior mina',
    subtitle: 'Subterránea, con ventilación de galería',
    description:
      'Sala subterránea de 5 × 9 m con muros proyectados, celdas MT, transformador seco, CCM y tableros.',
    room: { name: 'Sala eléctrica interior mina', width: 5.0, length: 9.0, height: 3.4, protectedHeight: 2.8 },
    door: { wall: 'south', offset: 1.0, width: 1.0, height: 2.1, fanActive: true },
    environment: { elevationMsnm: 2200, humidityMedian: 70, humidityCurrent: 75, tempMedian: 16, tempCurrent: 24 },
    gasAgent: 'FK-5-1-12',
    leakProfile: 'leaky',
    features: features({
      leaks: [
        leak('leak-1', 'Fisuras en shotcrete', onWall('west', 1.5, 1.8, 'upper'), 150, 'roca y hormigón proyectado con fisuras difusas.'),
        leak('leak-2', 'Paso de cables MT', onWall('north', -1.6, 0.4, 'lower'), 160, 'cables de media tensión con barrera incompleta.'),
        leak('leak-3', 'Umbral irregular', onWall('south', 1.65, 0.03, 'lower'), 70, 'piso desnivelado bajo la puerta.'),
        leak('leak-4', 'Ducto de ventilación', { surface: 'ceiling', wall: null, offset: 1.2, height: 3.4, side: 'upper' }, 130, 'damper sin confirmación de cierre.'),
      ],
    }),
    racks: [],
    objects: [
      ...column('celda-media-tension', 'Celda MT', 0.9, 90, [1.0, 1.85, 2.7]),
      ...column('transformador-seco', 'Transformador seco', 0.65, 90, [4.3]),
      ...column('tablero-distribucion', 'Tablero de distribución', 4.7, 270, [1.0, 1.9]),
      ...column('ccm-3-columnas', 'CCM ventilación', 4.6, 270, [3.6]),
      ...column('tablero-plc', 'Tablero PLC', 4.6, 270, [5.2]),
      ...column('ups-industrial', 'UPS industrial', 4.5, 270, [6.4]),
      ...column('cilindro-agente', 'Cilindro de agente', 0.3, 90, [6.4]),
      { presetId: 'panel-incendio', label: 'Panel de extinción', x: 0.15, z: 7.3, rotation: 90, elevation: 1.3 },
      { presetId: 'extintor-co2', label: 'Extintor CO₂', x: 0.3, z: 8.3 },
    ],
    practice: {
      difficulty: 'Avanzado',
      goal: 'Manejar una presión de fondo inestable y fugas difusas en roca.',
      tasks: [
        'Prueba un baseline mayor que 5 Pa y observa las advertencias.',
        'Define qué ventilación coordinarías con la operación antes de medir.',
        'Explica por qué conviene medir presurizando y despresurizando.',
      ],
    },
    note: 'Ficticia. En terreno, no alteres la ventilación de mina sin autorización.',
  },
  {
    id: 'mine-rectifier',
    group: 'mineria-cl',
    name: 'Sala de rectificadores SX-EW',
    subtitle: 'Electroobtención, gran volumen',
    description:
      'Sala de 8 × 13 × 4.5 m que alimenta la nave de electroobtención, con tres rectificadores, transformadores y CCM.',
    room: { name: 'Sala de rectificadores SX-EW', width: 8.0, length: 13.0, height: 4.5, protectedHeight: 3.5 },
    door: { wall: 'south', offset: -2.5, width: 1.2, height: 2.4, fanActive: true },
    environment: { elevationMsnm: 2300, humidityMedian: 25, humidityCurrent: 22, tempMedian: 16, tempCurrent: 27 },
    gasAgent: 'IG-55',
    leakProfile: 'leaky',
    features: features({
      leaks: [
        leak('leak-1', 'Paso de barras CC', onWall('west', -2, 2.6, 'upper'), 260, 'barras hacia la nave con holgura alrededor.'),
        leak('leak-2', 'Trinchera de cables', { surface: 'floor', wall: null, offset: 2.8, height: 0, side: 'lower' }, 190, 'trinchera que continúa fuera del recinto.'),
        leak('leak-3', 'Celosía de ventilación', onWall('north', 2, 3.8, 'upper'), 220, 'celosía con cierre deteriorado por ambiente ácido.'),
        leak('leak-4', 'Portón de equipos', onWall('east', 5.5, 0.05, 'lower'), 120, 'portón de mantenimiento sin burlete continuo.'),
      ],
    }),
    racks: [],
    objects: [
      ...column('rectificador-industrial', 'Rectificador', 0.8, 90, [1.6, 4.4, 7.2]),
      ...column('transformador-seco', 'Transformador seco', 7.3, 270, [1.2, 3.1]),
      ...column('ccm-3-columnas', 'CCM', 7.5, 270, [5.0, 6.55]),
      ...column('tablero-plc', 'Tablero PLC', 7.5, 270, [7.9]),
      ...column('tablero-distribucion', 'Tablero de distribución', 7.7, 270, [9.0]),
      ...column('cilindro-agente', 'Cilindro de agente', 7.6, 270, [10.0, 10.5, 11.0, 11.5]),
      { presetId: 'panel-incendio', label: 'Panel de extinción', x: 3.0, z: 12.85, rotation: 180, elevation: 1.3 },
      { presetId: 'extintor-co2', label: 'Extintor CO₂', x: 4.0, z: 12.7 },
    ],
    practice: {
      difficulty: 'Avanzado',
      goal: 'Anticipar un recinto alto y con fugas antes de llevar los equipos a terreno.',
      tasks: [
        'Estima el caudal requerido a 50 Pa y compáralo con la capacidad de tu ventilador.',
        'Compara altura total y altura protegida: ¿qué parte del recinto importa para la retención?',
        'Ordena las cuatro fugas por prioridad de sellado y justifica el orden.',
      ],
    },
    note: 'Ficticia. La cantidad de cilindros dibujada no es un dimensionamiento.',
  },
  {
    id: 'mine-port',
    group: 'mineria-cl',
    name: 'Sala eléctrica de puerto',
    subtitle: 'Embarque de concentrado a nivel del mar',
    description:
      'Sala costera de 6 × 10 m para correas y cargador de barcos, con celdas MT, variadores, CCM y UPS.',
    room: { name: 'Sala eléctrica de puerto', width: 6.0, length: 10.0, height: 3.4, protectedHeight: 2.8 },
    door: { wall: 'east', offset: 2.0, width: 1.0, height: 2.1, fanActive: true },
    environment: { elevationMsnm: 10, humidityMedian: 75, humidityCurrent: 72, tempMedian: 17, tempCurrent: 22 },
    gasAgent: 'HFC-227ea',
    leakProfile: 'moderate',
    features: features({
      leaks: [
        leak('leak-1', 'Pasamuros corroído', onWall('west', -3, 0.5, 'lower'), 85, 'marco corroído por ambiente salino.'),
        leak('leak-2', 'Burlete de puerta', onWall('east', 2.65, 0.05, 'lower'), 50, 'burlete endurecido.'),
        leak('leak-3', 'Unión muro y cubierta', onWall('north', 1, 3.3, 'upper'), 75, 'junta superior abierta por corrosión.'),
      ],
      hvacUnits: [
        hvac({ id: 'hvac-1', label: 'Split mural', kind: 'split', mount: 'wall', width: 1.0, depth: 0.25, height: 0.32, x: 3.5, z: 0.17, mountHeight: 2.6 }),
      ],
    }),
    racks: [],
    objects: [
      ...column('celda-media-tension', 'Celda MT', 0.9, 90, [1.0, 1.85, 2.7]),
      ...column('variador-frecuencia', 'Variador de correa', 0.5, 90, [4.0, 5.25]),
      ...column('ccm-3-columnas', 'CCM', 0.4, 90, [6.8, 8.35]),
      ...column('tablero-distribucion', 'Tablero de distribución', 5.7, 270, [1.0, 1.9]),
      ...column('ups-industrial', 'UPS industrial', 5.5, 270, [3.0]),
      ...column('banco-baterias', 'Banco de baterías', 5.5, 270, [4.6]),
      ...column('cilindro-agente', 'Cilindro de agente', 5.7, 270, [8.4, 8.9]),
      { presetId: 'panel-incendio', label: 'Panel de extinción', x: 3.0, z: 9.85, rotation: 180, elevation: 1.3 },
      { presetId: 'extintor-co2', label: 'Extintor CO₂', x: 4.0, z: 9.7 },
    ],
    practice: {
      difficulty: 'Básico',
      goal: 'Tener una referencia a nivel del mar para comparar con las salas de altura.',
      tasks: [
        'Anota densidad del aire y masa de agente, y compáralas con la concentradora.',
        'Considera el viento costero: ¿qué harías si el baseline oscila?',
        'Prepara el traspaso a FanTestic y revisa qué datos de terreno faltan.',
      ],
    },
    note: 'Sala ficticia; clima costero representativo.',
  },
];
