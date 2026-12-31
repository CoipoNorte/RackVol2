import {
  AGENT_CATEGORY_META,
  getGasAgentSpec,
  INTEGRITY_STANDARD_META,
  RackItem,
  RoomConfig,
  RoomFeaturesConfig,
  RoomMetrics,
  RoomObject,
  WALL_META,
  WorkspaceState,
} from '../types/rackvol';
import { OBJECT_CATEGORY_META } from '../data/objectCatalog';
import {
  computeObjectDisplacedVolume,
  objectVolumeWithinHeight,
} from './objectGeometry';
import { computeFanTestResults } from './physics';
import { computeRoomFeatureSummary, fitDoorToRoom } from './roomFeatures';
import { computeVentingEstimate, solveMaxAllowableEla10 } from './ventingModel';

export function roundTo(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function fmtNum(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '0';
  return value.toFixed(decimals);
}

export function computeRackVolume(rack: Pick<RackItem, 'width' | 'depth' | 'height'>): number {
  return rack.width * rack.depth * rack.height;
}

export function computeRoomMetrics(
  room: RoomConfig,
  racks: RackItem[],
  features?: RoomFeaturesConfig,
  objects: RoomObject[] = []
): RoomMetrics {
  const width = Math.max(0, room.width);
  const length = Math.max(0, room.length);
  const height = Math.max(0, room.height);
  const featureSummary = features ? computeRoomFeatureSummary(room, features) : null;

  const finishedFloorY = featureSummary?.finishedFloorY ?? 0;
  const ceilingBottomY = featureSummary?.ceilingBottomY ?? height;
  const usableHeight = Math.max(0, ceilingBottomY - finishedFloorY);
  const boxProtectedH = Math.max(0, Math.min(room.protectedHeight, height));
  // La altura protegida se mide desde el piso terminado y se limita al espacio útil.
  const protectedH = featureSummary
    ? Math.max(0, Math.min(room.protectedHeight, usableHeight))
    : boxProtectedH;

  const floorArea = width * length;
  const perimeter = 2 * (width + length);
  const envelopeArea = 2 * floorArea + perimeter * height;

  const raisedFloorPlenumVolume = featureSummary?.raisedFloorPlenumVolume ?? 0;
  const ceilingPlenumVolume = featureSummary?.ceilingPlenumVolume ?? 0;
  const plenumVolume = featureSummary?.plenumVolume ?? 0;
  const includeRaisedPlenum = Boolean(
    features?.raisedFloor.enabled && features.raisedFloor.includePlenumVolume
  );
  const includeCeilingPlenum = Boolean(
    features?.falseCeiling.enabled && features.falseCeiling.includePlenumVolume
  );
  const includedPlenumVolume =
    (includeRaisedPlenum ? raisedFloorPlenumVolume : 0) +
    (includeCeilingPlenum ? ceilingPlenumVolume : 0);

  const usableVolume = floorArea * usableHeight;
  const grossVolume = usableVolume + includedPlenumVolume;
  const protectedGrossVolume = floorArea * protectedH + includedPlenumVolume;

  let racksVolume = 0;
  let protectedRacksVolume = 0;
  let tallestRack: RackItem | null = null;
  let tallestTiedCount = 0;
  const racksAboveProtected: RackItem[] = [];
  const racksAboveCeiling: RackItem[] = [];

  for (const rack of racks) {
    const vol = computeRackVolume(rack);
    racksVolume += vol;

    const effectiveProtectedH = Math.min(rack.height, protectedH);
    protectedRacksVolume += rack.width * rack.depth * Math.max(0, effectiveProtectedH);

    if (!tallestRack || rack.height > tallestRack.height + 1e-6) {
      tallestRack = rack;
      tallestTiedCount = 1;
    } else if (Math.abs(rack.height - tallestRack.height) <= 1e-6) {
      tallestTiedCount += 1;
    }

    if (rack.height > protectedH + 1e-4) {
      racksAboveProtected.push(rack);
    }
    if (rack.height > height + 1e-4 || rack.height > usableHeight + 1e-4) {
      racksAboveCeiling.push(rack);
    }
  }

  let objectsVolume = 0;
  let protectedObjectsVolume = 0;
  for (const object of objects) {
    objectsVolume += computeObjectDisplacedVolume(object);
    protectedObjectsVolume += objectVolumeWithinHeight(object, protectedH);
  }

  const hvacVolume = featureSummary?.hvacOccupiedVolume ?? 0;
  const netVolume = Math.max(0, grossVolume - racksVolume - hvacVolume - objectsVolume);
  const protectedNetVolume = Math.max(
    0,
    protectedGrossVolume - protectedRacksVolume - hvacVolume - protectedObjectsVolume
  );
  const occupancyPct =
    grossVolume > 0
      ? Math.min(100, ((racksVolume + hvacVolume + objectsVolume) / grossVolume) * 100)
      : 0;

  return {
    grossVolume,
    floorArea,
    perimeter,
    envelopeArea,
    racksVolume,
    netVolume,
    protectedGrossVolume,
    protectedRacksVolume,
    protectedNetVolume,
    occupancyPct,
    tallestRack,
    tallestTiedCount,
    racksAboveProtected,
    racksAboveCeiling,
    finishedFloorY,
    ceilingBottomY,
    usableHeight,
    usableVolume,
    effectiveProtectedHeight: protectedH,
    raisedFloorPlenumVolume,
    ceilingPlenumVolume,
    plenumVolume,
    includedPlenumVolume,
    hvacVolume,
    objectsVolume,
    protectedObjectsVolume,
    prvInstalledAreaCm2: featureSummary?.prvInstalledAreaCm2 ?? 0,
    featureWarnings: featureSummary?.warnings ?? [],
  };
}

export function buildTextReport(state: WorkspaceState, metrics: RoomMetrics): string {
  const { room, environment, racks, gasAgent } = state;
  const { door } = fitDoorToRoom(state.door, room, state.features);
  const objects = state.objects ?? [];
  const ftRes = computeFanTestResults(metrics, environment, state.fanTest, gasAgent);
  const maxEla = solveMaxAllowableEla10(
    metrics,
    environment,
    state.fanTest,
    gasAgent,
    ftRes.leakExponent,
    state.fanTest.holdModel
  );
  const venting = computeVentingEstimate(
    metrics,
    environment,
    state.fanTest,
    gasAgent,
    ftRes.flowCoefficientM3hPerPaN,
    ftRes.leakExponent
  );
  const features = state.features;
  const featureSummary = features
    ? computeRoomFeatureSummary(room, features)
    : null;
  const featureLines = features
    ? [
        ``,
        `[Estructura del Recinto · cielo falso / piso falso]`,
        `Cielo falso: ${features.falseCeiling.enabled ? 'activado' : 'desactivado'} · altura desde piso terminado ${fmtNum(features.falseCeiling.enabled ? metrics.usableHeight : room.height)} m · cara inferior Y=${fmtNum(metrics.ceilingBottomY)} m · plenum ${fmtNum(metrics.ceilingPlenumVolume)} m³ (${features.falseCeiling.includePlenumVolume ? 'incluido' : 'no incluido'} en volumen bruto/protegido)`,
        `Piso falso: ${features.raisedFloor.enabled ? 'activado' : 'desactivado'} · piso terminado Y=${fmtNum(metrics.finishedFloorY)} m · plenum ${fmtNum(metrics.raisedFloorPlenumVolume)} m³ (${features.raisedFloor.includePlenumVolume ? 'incluido' : 'no incluido'} en volumen bruto/protegido)`,
        `Altura útil entre piso terminado y cielo falso: ${fmtNum(metrics.usableHeight)} m`,
        `Volumen de la sala útil: ${fmtNum(metrics.usableVolume)} m³`,
        `Volumen de plenums incluido en bruto/neto: ${fmtNum(metrics.includedPlenumVolume)} m³`,
        `Fugas configuradas: inferior ${fmtNum(featureSummary?.leakLowerAreaCm2 ?? 0, 1)} cm² · superior ${fmtNum(featureSummary?.leakUpperAreaCm2 ?? 0, 1)} cm² · F propuesto ${featureSummary?.leakLowerFraction === null || featureSummary?.leakLowerFraction === undefined ? '—' : fmtNum(featureSummary.leakLowerFraction, 2)}`,
        ...features.leaks.map((l) => {
          const loc =
            l.surface === 'wall'
              ? `pared ${l.wall ? WALL_META[l.wall].label : '—'} · Δ ${fmtNum(l.offset)} m · h ${fmtNum(l.height)} m`
              : l.surface === 'ceiling'
                ? `techo · ΔX ${fmtNum(l.offset)} m`
                : `piso · ΔX ${fmtNum(l.offset)} m`;
          return `  · Fuga ${l.label}: ${loc} · ${fmtNum(l.areaCm2, 1)} cm² · ${l.side === 'lower' ? 'inferior' : 'superior'}${l.notes ? ` · ${l.notes}` : ''}`;
        }),
        `Ventanas configuradas: ${features.windows.length} (área ${fmtNum(featureSummary?.windowArea ?? 0)} m²) · HVAC: ${features.hvacUnits.length} (${fmtNum(metrics.hvacVolume)} m³ restados) · PRV: ${featureSummary?.prvInstalledAreaCm2 ? fmtNum(featureSummary.prvInstalledAreaCm2, 1) + ' cm² instalados' : 'sin PRV configuradas'}`,
        ...features.windows.map(
          (w) =>
            `  · Ventana ${w.label}: pared ${WALL_META[w.wall].label} · Δ ${fmtNum(w.offset)} m · ${fmtNum(w.width)}×${fmtNum(w.height)} m · antepecho ${fmtNum(w.sillHeight)} m`
        ),
        ...features.hvacUnits.map((u) => {
          const loc = `${u.mount === 'wall' ? `pared h=${fmtNum(u.mountHeight)} m` : u.mount === 'ceiling' ? 'cielo' : 'piso'} · X ${fmtNum(u.x)} m · Z ${fmtNum(u.z)} m · ${Math.round(u.rotation)}°`;
          return `  · HVAC ${u.label}: ${u.kind} · ${fmtNum(u.width)}×${fmtNum(u.depth)}×${fmtNum(u.height)} m · ${loc} · ${u.subtractVolume ? 'resta volumen' : 'no resta volumen'}`;
        }),
        ...features.prvs.map((p) => {
          const loc = p.mount === 'wall' ? `pared ${p.wall ? WALL_META[p.wall].label : '—'} · Δ ${fmtNum(p.offset)} m · h ${fmtNum(p.height)} m` : `techo · ΔX ${fmtNum(p.offset)} m`;
          return `  · PRV ${p.label}: ${loc} · ${p.count} × ${fmtNum(p.areaCm2, 1)} cm² (${fmtNum(p.areaCm2 * Math.max(0, Math.floor(p.count)), 1)} cm² totales) · apertura ${fmtNum(p.openPressurePa, 0)} Pa`;
        }),
        ...(metrics.featureWarnings.length > 0
          ? [`Advertencias: ${metrics.featureWarnings.join(' | ')}`]
          : []),
      ]
    : [];

  const lines = [
    `=== RackVol · Resumen Fan Test Integrity ===`,
    `Recinto: ${room.name}`,
    `Agente de referencia: ${gasAgent} (${getGasAgentSpec(gasAgent).note} · ${AGENT_CATEGORY_META[getGasAgentSpec(gasAgent).category].short} · GWP ${getGasAgentSpec(gasAgent).gwp} · ODP ${getGasAgentSpec(gasAgent).odp})`,
    `Nota: herramienta de pre-diseño educativo. Los cálculos de retención, plano neutro y PRV son estimaciones de screening; no sustituyen FanTestic Integrity ni la aprobación del AHJ.`,
    ``,
    `[Dimensiones del Recinto]`,
    `Ancho (X): ${fmtNum(room.width)} m`,
    `Largo (Z): ${fmtNum(room.length)} m`,
    `Alto (Y): ${fmtNum(room.height)} m`,
    `Altura protegida configurada: ${fmtNum(room.protectedHeight)} m`,
    `Altura protegida efectiva: ${fmtNum(metrics.effectiveProtectedHeight)} m`,
    `Área de planta: ${fmtNum(metrics.floorArea)} m²`,
    `Perímetro: ${fmtNum(metrics.perimeter)} m`,
    `Área envolvente total: ${fmtNum(metrics.envelopeArea)} m²`,
    ...featureLines,
    ``,
    `[Volúmenes]`,
    `Volumen bruto: ${fmtNum(metrics.grossVolume)} m³`,
    `Volumen ocupado por racks (${racks.length}): ${fmtNum(metrics.racksVolume)} m³ (${fmtNum(metrics.occupancyPct, 1)}% de ocupación total)`,
    `Volumen ocupado por HVAC restado: ${fmtNum(metrics.hvacVolume)} m³`,
    `Volumen ocupado por mobiliario/equipos (${objects.length}): ${fmtNum(metrics.objectsVolume)} m³ (${fmtNum(metrics.protectedObjectsVolume)} m³ dentro de la altura protegida)`,
    `Volumen neto: ${fmtNum(metrics.netVolume)} m³`,
    `Volumen neto protegido (piso terminado → ${fmtNum(metrics.effectiveProtectedHeight)} m): ${fmtNum(metrics.protectedNetVolume)} m³`,
    metrics.tallestRack
      ? `Rack más alto: ${metrics.tallestRack.label} — ${fmtNum(metrics.tallestRack.height)} m (${fmtNum(metrics.tallestRack.width)} × ${fmtNum(metrics.tallestRack.depth)} m)`
      : `Rack más alto: Sin racks`,
    ``,
    `[Parámetros Ambientales y Sitio]`,
    `Altura geológica (elevación): ${fmtNum(environment.elevationMsnm, 0)} msnm`,
    `Temperatura actual: ${fmtNum(environment.tempCurrent, 1)} °C`,
    `Temperatura mediana anual: ${fmtNum(environment.tempMedian, 1)} °C`,
    `Humedad actual: ${fmtNum(environment.humidityCurrent, 1)} %`,
    `Humedad mediana anual: ${fmtNum(environment.humidityMedian, 1)} %`,
    ``,
    `[Puerta / Fan Test]`,
    `Pared: ${WALL_META[door.wall].label} (${fmtNum(door.width)} × ${fmtNum(door.height)} m, despl. ${fmtNum(door.offset)} m)`,
    `Protocolo seleccionado: ${INTEGRITY_STANDARD_META[state.fanTest.standard].label}`,
    `Baseline con fan apagado: ${fmtNum(state.fanTest.testBaselinePressurePa, 1)} Pa`,
    `Temperatura de ensayo: interior ${fmtNum(state.fanTest.testInsideTempC, 1)} °C · exterior ${fmtNum(state.fanTest.testOutsideTempC, 1)} °C`,
    `Perfil de fuga: ${state.fanTest.leakProfile}${state.fanTest.leakProfile === 'custom' ? ` (${fmtNum(state.fanTest.customElaCm2, 0)} cm² supuesto)` : ' (supuesto, no medido)'}`,
    `Puntos guardados: ${state.fanTest.readings.length} (no se mezclan datos simulados con mediciones manuales)`,
    `Modelo de hold educativo: ${state.fanTest.holdModel} · ci ${fmtNum(state.fanTest.initialConcPct, 2)}% · cmin ${fmtNum(state.fanTest.minimumHoldConcPct, 2)}% · F ${fmtNum(state.fanTest.lowerLeakageFraction, 2)}`,
    `Curva Q = k₁ × ΔPⁿ: k₁=${fmtNum(ftRes.flowCoefficientM3hPerPaN, 2)} (m³/h)/Paⁿ · n=${fmtNum(ftRes.leakExponent, 3)} · EqLA₁₀=${fmtNum(ftRes.elaCm2, 1)} cm² · EqLA₁₂₅=${fmtNum(venting.eqLa125Cm2, 0)} cm²`,
    `Hold Time est. (${state.fanTest.holdModel}): ${ftRes.estimatedHoldTimeMin === null ? '—' : `${fmtNum(ftRes.estimatedHoldTimeMin, 1)} min`} · Máx. EqLA₁₀ perm.: ${maxEla === null ? '—' : `${maxEla} cm²`}`,
    `Screening PRV (+): Pico=${fmtNum(venting.peakPressurePa, 0)} Pa (límite ${fmtNum(venting.enclosureLimitPa, 0)} Pa) · Req=${fmtNum(venting.requiredVentArea125Cm2, 0)} cm² · Extra PRV=${fmtNum(venting.additionalPrvCm2, 0)} cm² · Instalada=${fmtNum(metrics.prvInstalledAreaCm2, 0)} cm² (${metrics.prvInstalledAreaCm2 >= venting.requiredVentArea125Cm2 ? 'superávit' : 'déficit'} de referencia ${fmtNum(Math.abs(metrics.prvInstalledAreaCm2 - venting.requiredVentArea125Cm2), 0)} cm²)`,
    state.fanTest.bclaCm2 !== null ? `BCLA registrado: ${fmtNum(state.fanTest.bclaCm2, 1)} cm²` : `BCLA registrado: No indicado`,
  ];

  if (state.fanTest.readings.length > 0) {
    lines.push(
      ``,
      `[Lecturas Fan Test guardadas · ΔP inducida (Pa) y caudal del equipo (m³/h)]`,
      `Fuente\tDirección\tΔP (Pa)\tFlow (m³/h)`
    );
    for (const reading of state.fanTest.readings) {
      lines.push(
        `${reading.source === 'simulated' ? 'DEMO' : 'MANUAL'}\t${reading.direction === 'pressurize' ? 'Presurización +' : 'Despresurización -'}\t${fmtNum(reading.inducedPressurePa, 2)}\t${fmtNum(reading.flowM3h, 2)}`
      );
    }
  }

  if (racks.length > 0) {
    lines.push(``, `[Inventario de Racks (${racks.length})]`);
    for (const r of racks) {
      lines.push(
        `- ${r.label}: ${fmtNum(r.width)} × ${fmtNum(r.depth)} × ${fmtNum(r.height)} m = ${fmtNum(computeRackVolume(r), 3)} m³ (pos ${fmtNum(r.x)}, ${fmtNum(r.z)} m · ${Math.round(r.rotation)}°)`
      );
    }
  }

  if (objects.length > 0) {
    lines.push(``, `[Inventario de Mobiliario y Equipos (${objects.length})]`);
    for (const o of objects) {
      const category = OBJECT_CATEGORY_META[o.category]?.short ?? o.category;
      const notes = o.notes ? ` · ${o.notes}` : '';
      lines.push(
        `- Objeto ${o.label} (${category} · ${o.presetId}): ${fmtNum(o.width)} × ${fmtNum(o.depth)} × ${fmtNum(o.height)} m · huella ${o.footprint} · base Y=${fmtNum(o.elevation)} m · ${fmtNum(computeObjectDisplacedVolume(o), 3)} m³ (${o.volumeMode}) · pos ${fmtNum(o.x)}, ${fmtNum(o.z)} m · ${Math.round(o.rotation)}°${notes}`
      );
    }
  }

  return lines.join('\n');
}

export function buildTsvReport(state: WorkspaceState, metrics: RoomMetrics): string {
  const { room, environment, racks, gasAgent, features } = state;
  const { door } = fitDoorToRoom(state.door, room, state.features);
  const objects = state.objects ?? [];
  const featureSummary = computeRoomFeatureSummary(room, features);
  const ftRes = computeFanTestResults(metrics, environment, state.fanTest, gasAgent);
  const maxEla = solveMaxAllowableEla10(
    metrics,
    environment,
    state.fanTest,
    gasAgent,
    ftRes.leakExponent,
    state.fanTest.holdModel
  );
  const venting = computeVentingEstimate(
    metrics,
    environment,
    state.fanTest,
    gasAgent,
    ftRes.flowCoefficientM3hPerPaN,
    ftRes.leakExponent
  );
  const rows: Array<[string, string, string]> = [
    ['Parámetro', 'Valor', 'Unidad'],
    ['Recinto', room.name, ''],
    ['Agente', gasAgent, AGENT_CATEGORY_META[getGasAgentSpec(gasAgent).category].short],
    ['Nombre / Fórmula', `${getGasAgentSpec(gasAgent).note} (${getGasAgentSpec(gasAgent).composition})`, ''],
    ['GWP / ODP', `${getGasAgentSpec(gasAgent).gwp} / ${getGasAgentSpec(gasAgent).odp}`, ''],
    ['Ancho (X)', fmtNum(room.width), 'm'],
    ['Largo (Z)', fmtNum(room.length), 'm'],
    ['Alto (Y)', fmtNum(room.height), 'm'],
    ['Altura protegida', fmtNum(room.protectedHeight), 'm'],
    ['Altura protegida efectiva', fmtNum(metrics.effectiveProtectedHeight), 'm'],
    ['Piso terminado (Y)', fmtNum(metrics.finishedFloorY), 'm'],
    ['Cara inferior cielo falso (Y)', fmtNum(metrics.ceilingBottomY), 'm'],
    ['Altura útil (sala)', fmtNum(metrics.usableHeight), 'm'],
    ['Área de planta', fmtNum(metrics.floorArea), 'm²'],
    ['Perímetro', fmtNum(metrics.perimeter), 'm'],
    ['Área envolvente', fmtNum(metrics.envelopeArea), 'm²'],
    ['Volumen sala útil', fmtNum(metrics.usableVolume), 'm³'],
    ['Volumen plenum cielo falso', fmtNum(metrics.ceilingPlenumVolume), 'm³'],
    ['Volumen plenum piso falso', fmtNum(metrics.raisedFloorPlenumVolume), 'm³'],
    ['Volumen plenums incluido', fmtNum(metrics.includedPlenumVolume), 'm³'],
    ['Ventanas configuradas', String(features.windows.length), 'u'],
    ['Área de ventanas', fmtNum(featureSummary.windowArea), 'm²'],
    ['Equipos HVAC configurados', String(features.hvacUnits.length), 'u'],
    ['Volumen HVAC restado', fmtNum(metrics.hvacVolume), 'm³'],
    ['Objetos de mobiliario/equipos', String(objects.length), 'u'],
    ['Volumen mobiliario/equipos', fmtNum(metrics.objectsVolume), 'm³'],
    ['Volumen mobiliario/equipos protegido', fmtNum(metrics.protectedObjectsVolume), 'm³'],
    ['PRV configuradas', String(features.prvs.length), 'u'],
    ['Área PRV instalada', fmtNum(metrics.prvInstalledAreaCm2, 1), 'cm²'],
    [
      'Comparación PRV vs área requerida',
      metrics.prvInstalledAreaCm2 >= venting.requiredVentArea125Cm2
        ? `superávit ${fmtNum(metrics.prvInstalledAreaCm2 - venting.requiredVentArea125Cm2, 0)} cm²`
        : `déficit ${fmtNum(venting.requiredVentArea125Cm2 - metrics.prvInstalledAreaCm2, 0)} cm²`,
      'referencia educativa',
    ],
    ['Fugas inferiores', fmtNum(featureSummary.leakLowerAreaCm2, 1), 'cm²'],
    ['Fugas superiores', fmtNum(featureSummary.leakUpperAreaCm2, 1), 'cm²'],
    ['Fugas total inventariado', fmtNum(featureSummary.leakTotalAreaCm2, 1), 'cm²'],
    [
      'F propuesto por inventario',
      featureSummary.leakLowerFraction === null
        ? '—'
        : fmtNum(featureSummary.leakLowerFraction, 3),
      'fracción',
    ],
    ['Volumen bruto', fmtNum(metrics.grossVolume), 'm³'],
    ['Cantidad de racks', String(racks.length), 'u'],
    ['Volumen racks', fmtNum(metrics.racksVolume), 'm³'],
    ['Volumen neto', fmtNum(metrics.netVolume), 'm³'],
    ['Volumen neto protegido', fmtNum(metrics.protectedNetVolume), 'm³'],
    [
      'Advertencias de estructura',
      metrics.featureWarnings.length > 0 ? metrics.featureWarnings.join(' | ') : 'Ninguna',
      '',
    ],
    ['Rack más alto', metrics.tallestRack ? fmtNum(metrics.tallestRack.height) : '0.00', 'm'],
    ['Altura geológica', fmtNum(environment.elevationMsnm, 0), 'msnm'],
    ['Temperatura actual', fmtNum(environment.tempCurrent, 1), '°C'],
    ['Temperatura mediana anual', fmtNum(environment.tempMedian, 1), '°C'],
    ['Humedad actual', fmtNum(environment.humidityCurrent, 1), '%'],
    ['Humedad mediana anual', fmtNum(environment.humidityMedian, 1), '%'],
    ['Puerta Fan Test', `${WALL_META[door.wall].label} (${fmtNum(door.width)}x${fmtNum(door.height)})`, 'm'],
    ['Protocolo Fan Test', INTEGRITY_STANDARD_META[state.fanTest.standard].label, ''],
    ['Baseline (fan apagado)', fmtNum(state.fanTest.testBaselinePressurePa, 1), 'Pa'],
    ['Temperatura interior de ensayo', fmtNum(state.fanTest.testInsideTempC, 1), '°C'],
    ['Temperatura exterior de ensayo', fmtNum(state.fanTest.testOutsideTempC, 1), '°C'],
    ['Perfil ELA', state.fanTest.leakProfile, state.fanTest.leakProfile === 'custom' ? `${fmtNum(state.fanTest.customElaCm2, 0)} cm² supuesto` : 'supuesto'],
    ['Modelo hold educativo', state.fanTest.holdModel, 'no es cálculo certificado'],
    ['Concentración inicial', fmtNum(state.fanTest.initialConcPct, 2), '%'],
    ['Umbral mínimo hold', fmtNum(state.fanTest.minimumHoldConcPct, 2), '%'],
    ['Fuga inferior supuesta (F)', fmtNum(state.fanTest.lowerLeakageFraction, 2), 'fracción'],
    ['EqLA₁₀', fmtNum(ftRes.elaCm2, 1), 'cm²'],
    ['EqLA₁₂₅ (venting)', fmtNum(venting.eqLa125Cm2, 0), 'cm²'],
    ['EfLA₄ (ASTM ref.)', fmtNum(venting.efLa4Cm2, 0), 'cm²'],
    ['Exponente n', fmtNum(ftRes.leakExponent, 3), ''],
    ['Coeficiente k₁', fmtNum(ftRes.flowCoefficientM3hPerPaN, 2), '(m³/h)/Paⁿ'],
    ['Hold Time est.', ftRes.estimatedHoldTimeMin === null ? '—' : fmtNum(ftRes.estimatedHoldTimeMin, 1), 'min'],
    ['Máx. EqLA₁₀ perm. (est.)', maxEla === null ? '—' : String(maxEla), 'cm²'],
    ['Pico sobrepresión est.', fmtNum(venting.peakPressurePa, 0), 'Pa'],
    ['PRV adicional est.', fmtNum(venting.additionalPrvCm2, 0), 'cm²'],
  ];
  for (const w of features.windows) {
    rows.push([
      `Ventana · ${w.label}`,
      `Pared ${WALL_META[w.wall].label} · Δ ${fmtNum(w.offset)} m · ${fmtNum(w.width)}×${fmtNum(w.height)} m · antepecho ${fmtNum(w.sillHeight)} m`,
      'm',
    ]);
  }
  for (const l of features.leaks) {
    rows.push([
      `Fuga · ${l.label}`,
      `${
        l.surface === 'wall'
          ? `Pared ${l.wall ? WALL_META[l.wall].label : '—'} · Δ ${fmtNum(l.offset)} m · h ${fmtNum(l.height)} m`
          : l.surface === 'ceiling'
            ? `Techo · ΔX ${fmtNum(l.offset)} m`
            : `Piso · ΔX ${fmtNum(l.offset)} m`
      } · ${fmtNum(l.areaCm2, 1)} cm² · ${l.side === 'lower' ? 'inferior' : 'superior'}${l.notes ? ` · ${l.notes}` : ''}`,
      'cm²',
    ]);
  }
  for (const u of features.hvacUnits) {
    rows.push([
      `HVAC · ${u.label}`,
      `${u.kind} · montaje ${u.mount}${u.mount === 'wall' ? ` h ${fmtNum(u.mountHeight)} m` : ''} · X ${fmtNum(u.x)} m · Z ${fmtNum(u.z)} m · rot ${Math.round(u.rotation)}° · ${fmtNum(u.width)}×${fmtNum(u.depth)}×${fmtNum(u.height)} m · ${u.subtractVolume ? 'resta volumen' : 'no resta volumen'}`,
      'm',
    ]);
  }
  for (const p of features.prvs) {
    rows.push([
      `PRV · ${p.label}`,
      `${
        p.mount === 'wall'
          ? `Pared ${p.wall ? WALL_META[p.wall].label : '—'} · Δ ${fmtNum(p.offset)} m · h ${fmtNum(p.height)} m`
          : `Techo · ΔX ${fmtNum(p.offset)} m`
      } · ${p.count} × ${fmtNum(p.areaCm2, 1)} cm² · apertura ${fmtNum(p.openPressurePa, 0)} Pa`,
      'cm²',
    ]);
  }
  for (const o of objects) {
    const category = OBJECT_CATEGORY_META[o.category]?.short ?? o.category;
    rows.push([
      `Objeto · ${o.label}`,
      `${category} · ${o.presetId} · ${fmtNum(o.width)}×${fmtNum(o.depth)}×${fmtNum(o.height)} m · huella ${o.footprint} · base Y=${fmtNum(o.elevation)} m · X ${fmtNum(o.x)} m · Z ${fmtNum(o.z)} m · rot ${Math.round(o.rotation)}° · ${fmtNum(computeObjectDisplacedVolume(o), 3)} m³ (${o.volumeMode})${o.notes ? ` · ${o.notes}` : ''}`,
      'm³',
    ]);
  }
  for (const reading of state.fanTest.readings) {
    const source = reading.source === 'simulated' ? 'DEMO' : 'MANUAL';
    const direction = reading.direction === 'pressurize' ? 'presuriza +' : 'despresuriza -';
    rows.push([
      `ΔP inducida · ${source} · ${direction}`,
      fmtNum(reading.inducedPressurePa, 2),
      'Pa',
    ]);
    rows.push([
      `Flow fan · ${source} · ${direction}`,
      fmtNum(reading.flowM3h, 2),
      'm³/h',
    ]);
  }
  return rows.map((r) => r.join('\t')).join('\n');
}
