import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDefaultPreferences,
  createDefaultWorkspace,
  getGasAgentSpec,
  WORKSPACE_VERSION,
  type FanTestReading,
  type RoomObject,
  type WorkspaceState,
} from '../src/types/rackvol';
import {
  getObjectPreset,
  OBJECT_CATEGORIES,
  OBJECT_CATEGORY_META,
  OBJECT_PRESETS,
} from '../src/data/objectCatalog';
import {
  GLOSSARY_ITEMS,
  QUIZ_QUESTIONS,
  TRAINING_SCENARIOS,
} from '../src/data/trainingData';
import {
  createWorkspaceFromTemplate,
  getRoomTemplate,
  ROOM_TEMPLATES,
} from '../src/data/roomTemplates';
import {
  computeObjectDisplacedVolume,
  computeObjectPlacementGuides,
  findFreeObjectSpot,
  findNearestValidObjectPlacement,
  fitObjectToRoom,
  fitObjectsToRoom,
  getObjectFootprintRects,
  isObjectPlacementValid,
  objectCollidesWithObjects,
  objectCollidesWithRacks,
  objectVolumeWithinHeight,
  resolveObjectDragPosition,
} from '../src/utils/objectGeometry';
import { sanitizeWorkspace } from '../src/db/rackvolDb';
import {
  buildTextReport,
  buildTsvReport,
  computeRoomMetrics,
} from '../src/utils/calculations';
import {
  analyzeFanTestReadings,
  parseReadingsText,
  simulateFanTestReadings,
} from '../src/utils/fanTestAnalysis';
import {
  buildFanTesticFieldGuide,
  buildFanTesticFieldRows,
  buildFanTesticHandoff,
  buildFanTesticReadingsCsv,
  FANTESTIC_HANDOFF_VERSION,
} from '../src/utils/fantestic';
import { computeHoldTimeEstimate, getGasColumn } from '../src/utils/holdTimeModel';
import { computeAirProperties, computeFanTestResults } from '../src/utils/physics';
import {
  analyzeGuided,
  baselineStats,
  checkFinding,
  createGuidedSession,
  GUIDED_CHECKS,
  GUIDED_FAULTS,
  guidedBaseline,
  guidedPlan,
  parseGuidedProgress,
} from '../src/utils/guidedTest';
import {
  CHALLENGE_ROOMS,
  checkNumber,
  countSolved,
  EXERCISES_PER_ROOM,
  getChallenge,
  parseAnswer,
  parseChallengeProgress,
} from '../src/utils/miningChallenges';
import { computeNeutralPlane } from '../src/utils/ventingModel';
import {
  buildDischargeInput,
  buildDischargePredictions,
  explainDischarge,
  frameAt,
  simulateDischarge,
  type DischargeInput,
} from '../src/utils/dischargeSim';
import {
  buildLabExperiments,
  computeLabHoldMinutes,
  computePressureFeel,
  computePressureLab,
  explainPressureLab,
} from '../src/utils/pressureLab';
import {
  adjustOpeningsToDoor,
  computeRoomFeatureSummary,
  getLeakAnchor,
  fitDoorToRoom,
  windowOverlapsDoor,
} from '../src/utils/roomFeatures';
import {
  arrangeRacks,
  computePlacementGuides,
  doRectsCollide,
  getDoorClearanceRect,
  resolveRackDragPosition,
  verifyNoCollisions,
} from '../src/utils/rackLayout';
import {
  createProjectWorkspace,
  duplicateProjectWorkspace,
  sanitizeProjectName,
  summarizeProject,
} from '../src/utils/projects';
import {
  buildTechnicalReportHtml,
  technicalReportFileName,
} from '../src/utils/technicalReport';
import {
  buildPreTestAssessment,
  buildPreTestCurvePoints,
  buildPreTestPlanText,
  preTestInputFromState,
  preTestPlanFileName,
} from '../src/utils/preTest';
import {
  comboFromKeyboardEvent,
  findShortcutConflict,
  getShortcutKeys,
  normalizeShortcutCombo,
  resolveShortcutIdFromCombo,
  setShortcutBinding,
} from '../src/utils/shortcuts';

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `esperado ${expected} ± ${tolerance}, recibido ${actual}`
  );
}

function makeCurveReadings(
  n: number,
  k: number,
  points: number[],
  source: FanTestReading['source'] = 'manual'
): FanTestReading[] {
  const out: FanTestReading[] = [];
  for (const direction of ['pressurize', 'depressurize'] as const) {
    points.forEach((p, idx) => {
      out.push({
        id: `${direction}-${source}-${idx}`,
        direction,
        inducedPressurePa: p,
        flowM3h: k * Math.pow(p, n),
        source,
        createdAt: new Date(2026, 11, 19, 10, idx).toISOString(),
      });
    });
  }
  return out;
}

test('sanitizeWorkspace completa y valida metadatos del proyecto', () => {
  const base = createDefaultWorkspace();
  const dirty = {
    ...base,
    project: {
      buildingDescription: '  Edificio Norte  ',
      buildingAddress: 'Av. Principal 123',
      customerDetails: 'Cliente Demo',
      operatorName: 'Ana Pérez',
      testDateTime: '2026-12-19T18:30',
      operatorLocation: 'inside',
      floodedVolumeBasis: 'net',
      fanTesticHoldCalculation: 'extended',
    },
  };
  const clean = sanitizeWorkspace(dirty);
  assert.equal(clean.project.buildingDescription, 'Edificio Norte');
  assert.equal(clean.project.operatorLocation, 'inside');
  assert.equal(clean.project.floodedVolumeBasis, 'net');
  assert.equal(clean.project.fanTesticHoldCalculation, 'extended');

  const invalid = sanitizeWorkspace({
    ...base,
    project: {
      ...base.project,
      testDateTime: 'fecha-invalida',
      operatorLocation: 'otro',
      floodedVolumeBasis: 'inventado',
      fanTesticHoldCalculation: 'raro',
    },
  });
  assert.equal(invalid.project.testDateTime, '');
  assert.equal(invalid.project.operatorLocation, '');
  assert.equal(invalid.project.floodedVolumeBasis, 'protectedNet');
  assert.equal(invalid.project.fanTesticHoldCalculation, 'auto');

  const missing = sanitizeWorkspace({ ...base, project: undefined });
  assert.equal(missing.project.buildingAddress, '');
});

test('cielo y piso falso: volúmenes, altura útil y advertencia de altura protegida', () => {
  const room = { name: 'Sala', width: 4, length: 5, height: 3, protectedHeight: 2 };
  const base = createDefaultWorkspace();
  const features = {
    ...base.features,
    raisedFloor: { enabled: true, plenumHeight: 0.3, includePlenumVolume: false },
    falseCeiling: { enabled: true, height: 2.5, includePlenumVolume: false },
  };
  const summary = computeRoomFeatureSummary(room, features);
  near(summary.finishedFloorY, 0.3);
  near(summary.ceilingBottomY, 2.8);
  near(summary.usableHeight, 2.5);
  near(summary.raisedFloorPlenumVolume, 6);
  near(summary.ceilingPlenumVolume, 4);
  near(summary.plenumVolume, 10);

  const rack = {
    id: 'r1',
    label: 'R1',
    width: 0.6,
    depth: 1,
    height: 2,
    x: 2,
    z: 2.5,
    rotation: 0,
  };
  const metrics = computeRoomMetrics(room, [rack], features);
  near(metrics.usableVolume, 50);
  near(metrics.grossVolume, 50);
  near(metrics.protectedNetVolume, 38.8);
  near(metrics.includedPlenumVolume, 0);

  const withPlenums = computeRoomMetrics(
    room,
    [rack],
    {
      ...features,
      raisedFloor: { ...features.raisedFloor, includePlenumVolume: true },
      falseCeiling: { ...features.falseCeiling, includePlenumVolume: true },
    }
  );
  near(withPlenums.includedPlenumVolume, 10);
  near(withPlenums.grossVolume, 60);
  near(withPlenums.protectedNetVolume, 48.8);

  const tallProtected = computeRoomMetrics(
    { ...room, protectedHeight: 3 },
    [],
    features
  );
  assert.equal(tallProtected.effectiveProtectedHeight, 2.5);
  assert.ok(tallProtected.featureWarnings.length > 0);
});

test('ventanas y fugas: saneamiento, totales y despeje de puerta', () => {
  const base = createDefaultWorkspace();
  const room = { name: 'Sala', width: 4, length: 5, height: 3, protectedHeight: 2.5 };
  const dirty = {
    ...base,
    room,
    features: {
      ...base.features,
      windows: [
        {
          id: 'dup',
          label: '  Ventana Norte  ',
          wall: 'north',
          offset: 0,
          width: 2,
          height: 1.2,
          sillHeight: 0.9,
        },
        {
          id: 'dup',
          label: '',
          wall: 'inventado',
          offset: 99,
          width: 999,
          height: 999,
          sillHeight: 999,
        },
      ],
      leaks: [
        {
          id: 'f1',
          label: 'Pasacables',
          surface: 'wall',
          wall: 'south',
          offset: 0,
          height: 0.3,
          areaCm2: 30,
          side: 'lower',
          notes: '  Junta sin sellar  ',
        },
        {
          id: 'f2',
          label: 'Techo',
          surface: 'ceiling',
          wall: 'north',
          offset: 1,
          height: 2.8,
          areaCm2: 10,
          side: 'upper',
          notes: '',
        },
      ],
    },
  };
  const clean = sanitizeWorkspace(dirty);
  assert.equal(clean.features.windows.length, 2);
  assert.equal(clean.features.windows[0].label, 'Ventana Norte');
  assert.notEqual(clean.features.windows[0].id, clean.features.windows[1].id);
  assert.equal(clean.features.windows[1].wall, 'north');
  assert.ok(clean.features.windows[1].width <= 3.9);
  assert.equal(clean.features.leaks[0].notes, 'Junta sin sellar');
  assert.equal(clean.features.leaks[1].wall, null);
  near(clean.features.leaks[1].offset, 1);

  const summary = computeRoomFeatureSummary(clean.room, clean.features);
  near(summary.windowArea, 2 * 1.2 + clean.features.windows[1].width * clean.features.windows[1].height);
  near(summary.leakLowerAreaCm2, 30);
  near(summary.leakUpperAreaCm2, 10);
  near(summary.leakTotalAreaCm2, 40);
  near(summary.leakLowerFraction ?? 0, 0.75);

  const door = { ...base.door, wall: 'north' as const, offset: 0, width: 1.2, height: 2.1 };
  const blocking = {
    ...clean.features,
    windows: [
      {
        id: 'w-door',
        label: 'Ventana puerta',
        wall: 'north' as const,
        offset: 0,
        width: 1,
        height: 1,
        sillHeight: 0.7,
      },
    ],
    leaks: [],
  };
  assert.equal(windowOverlapsDoor(blocking.windows[0], room, door), true);
  const adjusted = adjustOpeningsToDoor(blocking, room, door);
  assert.equal(windowOverlapsDoor(adjusted.windows[0], room, door), false);
  assert.notEqual(adjusted.windows[0].offset, 0);

  // Una ventana por encima del dintel no necesita desplazarse
  const aboveDoor = {
    ...blocking,
    windows: [{ ...blocking.windows[0], sillHeight: door.height + 0.2, height: 0.6 }],
  };
  assert.equal(windowOverlapsDoor(aboveDoor.windows[0], room, door), false);
  assert.equal(adjustOpeningsToDoor(aboveDoor, room, door), aboveDoor);
});

test('parser de lecturas CSV/TSV detecta signo y filas inválidas', () => {
  const parsed = parseReadingsText(
    'direction,pressure_Pa,flow_m3h\npressurize,50,120\n-50,95\ninvalid,foo,bar',
    'pressurize'
  );
  assert.equal(parsed.readings.length, 2);
  assert.equal(parsed.skipped, 1);
  assert.equal(parsed.readings[0].direction, 'pressurize');
  assert.equal(parsed.readings[1].direction, 'depressurize');
  assert.equal(parsed.readings[1].inducedPressurePa, 50);
  assert.equal(parsed.readings[1].source, 'manual');
});

test('análisis Q-P acepta curva simulada y distingue lecturas manuales de DEMO', () => {
  const state = createDefaultWorkspace();
  const readings = simulateFanTestReadings(state.fanTest);
  const analysis = analyzeFanTestReadings({ ...state.fanTest, readings });
  assert.equal(analysis.usableCurve, true);
  assert.equal(analysis.manualReadingCount, 0);
  assert.equal(analysis.simulatedReadingCount, readings.length);
  assert.ok(analysis.averageEla10Cm2 !== null && analysis.averageEla10Cm2 > 100);
});

test('traspaso FanTestic usa metadatos, base de volumen, método explícito y solo lecturas manuales', () => {
  const state: WorkspaceState = createDefaultWorkspace();
  state.fanTest.standard = 'nfpa2001';
  state.fanTest.readings = [
    ...makeCurveReadings(0.65, 1.5, [10, 50], 'manual'),
    ...makeCurveReadings(0.65, 1.5, [25], 'simulated'),
  ];
  state.project = {
    ...state.project,
    buildingDescription: 'Edificio de oficinas',
    buildingAddress: 'Calle 10 #20-30',
    customerDetails: 'Cliente ACME',
    operatorName: 'Luis Gómez',
    testDateTime: '2026-12-19T18:30',
    operatorLocation: 'outside',
    floodedVolumeBasis: 'net',
    fanTesticHoldCalculation: 'extended',
  };
  const metrics = computeRoomMetrics(state.room, state.racks, state.features);
  const results = computeFanTestResults(
    metrics,
    state.environment,
    state.fanTest,
    state.gasAgent
  );
  const handoff = buildFanTesticHandoff(state, metrics, results);

  assert.equal(handoff.buildingAndExtinguishant.buildingDescription, 'Edificio de oficinas');
  assert.equal(handoff.buildingAndExtinguishant.buildingAddress, 'Calle 10 #20-30');
  assert.equal(handoff.buildingAndExtinguishant.customerDetails, 'Cliente ACME');
  assert.equal(handoff.buildingAndExtinguishant.floodedVolumeBasis, 'net');
  assert.equal(handoff.buildingAndExtinguishant.maximumFloodedVolumeM3, metrics.netVolume);
  assert.equal(handoff.agent.holdCalculationMethod, 'Extended Discharge');
  assert.equal(handoff.agent.holdCalculationSource, 'manual');
  assert.equal(handoff.totalEnclosureLeakage.testDateTime, '2026-12-19T18:30');
  assert.equal(handoff.totalEnclosureLeakage.operatorName, 'Luis Gómez');
  assert.equal(handoff.totalEnclosureLeakage.operatorLocation, 'outside');
  assert.equal(handoff.totalEnclosureLeakage.manualSampleCount, 4);
  assert.equal(handoff.totalEnclosureLeakage.excludedDemoSampleCount, 2);
  const dep = handoff.totalEnclosureLeakage.samples.find((s) => s.direction === 'depressurize');
  assert.ok(dep && dep.inducedPressurePaSigned < 0);

  const rows = buildFanTesticFieldRows(handoff);
  assert.ok(rows.some((row) => row.field === 'Test date/time' && row.value === '2026-12-19T18:30'));
  assert.ok(rows.some((row) => row.field === 'Operator' && row.value === 'Luis Gómez'));
  assert.ok(rows.some((row) => row.field === 'Maximum flooded volume'));

  const guide = buildFanTesticFieldGuide(handoff);
  assert.match(guide, /Building Address: Calle 10 #20-30/);
  assert.match(guide, /Extended Discharge/);

  const csv = buildFanTesticReadingsCsv(state);
  assert.equal(csv.manualCount, 4);
  assert.equal(csv.excludedDemoCount, 2);
  assert.doesNotMatch(csv.csv, /simulated/);
  assert.match(csv.csv, /-50\.00/);
});

test('guías de alineación aplican imán suave y respetan colisiones', () => {
  const room = { name: 'Sala', width: 4, length: 5, height: 3, protectedHeight: 2.5 };
  const rack = {
    id: 'r1',
    label: 'R1',
    width: 0.6,
    depth: 1,
    height: 2,
    x: 2.06,
    z: 2.5,
    rotation: 0,
  };
  const centered = computePlacementGuides(rack, [rack], room, 0.1, true);
  near(centered.x, 2);
  near(centered.z, 2.5);
  assert.ok(centered.guides.some((g) => g.axis === 'x' && g.value === 2));
  assert.ok(centered.guides.some((g) => g.axis === 'z' && g.value === 2.5));

  const noMagnet = computePlacementGuides(rack, [rack], room, 0.1, false);
  near(noMagnet.x, rack.x);
  near(noMagnet.z, rack.z);

  // Nudge usa el paso exacto y no atraviesa colisiones
  const baseRack = { ...rack, x: 2 };
  const blocker = { ...rack, id: 'r2', x: 2.7, z: 2.5 };
  const freeMove = resolveRackDragPosition(
    baseRack,
    baseRack.x + 0.05,
    baseRack.z,
    { x: baseRack.x, z: baseRack.z },
    [baseRack, blocker],
    room,
    0
  );
  assert.equal(freeMove.blocked, false);
  const colliding = resolveRackDragPosition(
    blocker,
    blocker.x - 0.1,
    blocker.z,
    { x: blocker.x, z: blocker.z },
    [baseRack, blocker],
    room,
    0
  );
  assert.equal(colliding.blocked, true);
  near(colliding.pos.x, blocker.x);
});

test('ordenamiento en filas no produce colisiones dentro del recinto', () => {
  const state = createDefaultWorkspace();
  const door = state.door;
  const options = { gap: 0.1, aisle: 1.2, respectDoor: true };
  const result = arrangeRacks(state.racks, 'rows', state.room, door, options);
  assert.equal(result.success, true);
  assert.equal(verifyNoCollisions(result.racks, state.room), true);

  const overlapping = [
    { ...state.racks[0], x: 2, z: 2 },
    { ...state.racks[1], x: 2, z: 2 },
  ];
  assert.equal(verifyNoCollisions(overlapping, state.room), false);
});

test('pasillo central: 1, 6 y 14 racks sin colisiones, pasillo libre y sin mutar la entrada', () => {
  const base = createDefaultWorkspace();
  const room = { ...base.room, width: 6, length: 8 };
  const options = { gap: 0.1, aisle: 1.1, respectDoor: true };

  for (const count of [1, 6, 14]) {
    const racks = Array.from({ length: count }, (_, i) => ({
      ...base.racks[0],
      id: `ca-${i}`,
      label: `R-${i + 1}`,
      width: i % 3 === 0 ? 0.8 : 0.6,
      depth: 0.8,
      height: 2.0,
    }));
    const snapshot = JSON.stringify(racks);
    const result = arrangeRacks(racks, 'central-aisle', room, base.door, options);
    assert.equal(result.success, true);
    assert.equal(result.racks.length, count);
    assert.equal(verifyNoCollisions(result.racks, room), true);
    assert.equal(JSON.stringify(racks), snapshot, 'la entrada no se muta');

    // Ningún rack invade la franja central del pasillo.
    for (const r of result.racks) {
      if (r.rotation === 90 || r.rotation === 270) {
        assert.ok(Math.abs(r.x - room.width / 2) >= options.aisle / 2 + r.depth / 2 - 0.02);
      } else {
        assert.ok(Math.abs(r.z - room.length / 2) >= options.aisle / 2 + r.depth / 2 - 0.02);
      }
    }
  }

  // tryArrangeSpine ya no escribe propiedades temporales sobre los racks de entrada.
  const spineInput = base.racks.map((r) => ({ ...r }));
  const spineSnapshot = JSON.stringify(spineInput);
  arrangeRacks(spineInput, 'spine', { ...base.room, width: 8, length: 9 }, base.door, options);
  assert.equal(JSON.stringify(spineInput), spineSnapshot, 'spine no muta la entrada');
  for (const r of spineInput) assert.equal('__lx' in r, false);
});

test('academia: 8 casos, 15 preguntas y 19 términos válidos y coherentes', () => {
  assert.equal(TRAINING_SCENARIOS.length, 8);
  assert.equal(QUIZ_QUESTIONS.length, 15);
  assert.equal(GLOSSARY_ITEMS.length, 19);

  const scenarioIds = new Set(TRAINING_SCENARIOS.map((s) => s.id));
  assert.equal(scenarioIds.size, TRAINING_SCENARIOS.length);
  assert.ok(scenarioIds.has('upper-leak-f025'));
  assert.ok(scenarioIds.has('poor-seal-hfc125'));

  const base = createDefaultWorkspace();
  for (const sc of TRAINING_SCENARIOS) {
    assert.ok(sc.title.trim() && sc.summary.trim() && sc.whatToLookFor.trim() && sc.lesson.trim(), sc.id);
    assert.ok(['Básico', 'Intermedio', 'Avanzado'].includes(sc.difficulty), sc.id);
    assert.ok(sc.accent.startsWith('border-l-'), sc.id);
    assert.ok(getGasAgentSpec(sc.apply.gasAgent), sc.id);

    const ft = { ...base.fanTest, ...sc.apply.fanTestPatch };
    if (sc.apply.customReadings) {
      assert.ok(sc.apply.customReadings.length > 0, sc.id);
      for (const r of sc.apply.customReadings) {
        assert.equal(r.source, 'simulated', sc.id);
        assert.ok(r.inducedPressurePa > 0 && r.flowM3h > 0, sc.id);
      }
    } else if (sc.apply.generateReadings) {
      const readings = simulateFanTestReadings(ft);
      assert.ok(readings.length > 0, sc.id);
      const analysis = analyzeFanTestReadings({ ...ft, readings });
      assert.ok(analysis.averageExponent !== null && Number.isFinite(analysis.averageExponent), sc.id);
      assert.ok(analysis.averageEla10Cm2 !== null && Number.isFinite(analysis.averageEla10Cm2), sc.id);
    }
  }

  const quizIds = new Set(QUIZ_QUESTIONS.map((q) => q.id));
  assert.equal(quizIds.size, QUIZ_QUESTIONS.length);
  for (const q of QUIZ_QUESTIONS) {
    assert.ok(q.question.trim() && q.explanation.trim() && q.tag.trim(), q.id);
    assert.equal(q.options.length, 4, q.id);
    assert.equal(new Set(q.options).size, 4, q.id);
    assert.ok(Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < 4, q.id);
  }

  const validCategories = new Set(['Ensayo', 'Física', 'Agentes', 'Normativa']);
  const terms = new Set(GLOSSARY_ITEMS.map((g) => g.term));
  assert.equal(terms.size, GLOSSARY_ITEMS.length);
  for (const g of GLOSSARY_ITEMS) {
    assert.ok(g.term.trim().length > 0 && g.definition.trim().length > 20, g.term);
    assert.ok(validCategories.has(g.category), g.term);
  }
  for (const term of [
    'Pleno (plenum)',
    'Sobrepresión pico',
    'Densidad relativa de vapor',
    'Diferencia direccional',
    'Coeficiente de determinación (R²)',
  ]) {
    assert.ok(terms.has(term), `falta el término ${term}`);
  }
});

test('catálogo ampliado: presets nuevos de oficina, laboratorio y bodega', () => {
  const additions: Array<[string, string]> = [
    ['mesa-reunion', 'oficina'],
    ['sofa-espera', 'oficina'],
    ['pizarra-pared', 'oficina'],
    ['macetero', 'oficina'],
    ['autoclave', 'laboratorio'],
    ['incubadora', 'laboratorio'],
    ['microscopio', 'laboratorio'],
    ['ducha-lavaojos', 'laboratorio'],
    ['pallet-cajas', 'bodega'],
    ['caja-fuerte', 'bodega'],
    ['carro-transporte', 'bodega'],
    ['bidon-industrial', 'bodega'],
  ];

  for (const [id, category] of additions) {
    const preset = getObjectPreset(id);
    assert.ok(preset, `falta el preset ${id}`);
    assert.equal(preset?.category, category, id);
    assert.ok(preset && OBJECT_CATEGORIES.includes(preset.category), id);
    assert.ok(preset && preset.displacedVolumeM3 < preset.width * preset.depth * preset.height, id);
    assert.ok(preset && preset.name.trim().length > 0 && preset.description.trim().length > 0, id);
  }

  for (const category of OBJECT_CATEGORIES) {
    assert.ok(OBJECT_PRESETS.some((p) => p.category === category), category);
  }
  assert.equal(getObjectPreset('macetero')?.footprint, 'cylinder');
  assert.equal(getObjectPreset('bidon-industrial')?.footprint, 'cylinder');
  assert.equal(getObjectPreset('mesa-reunion')?.footprint, 'box');
  assert.ok(OBJECT_PRESETS.length >= 50);
});

test('segmento 6: HVAC resta volumen, PRV instalada y reportes detallados', () => {
  const state = createDefaultWorkspace();
  state.features.hvacUnits = [
    {
      id: 'h1',
      label: 'Split sala',
      kind: 'split',
      width: 1,
      depth: 0.5,
      height: 0.4,
      x: 10,
      z: 2,
      rotation: 15,
      mount: 'wall',
      mountHeight: 2,
      subtractVolume: true,
    },
    {
      id: 'h2',
      label: 'Casete pasillo',
      kind: 'cassette',
      width: 0.6,
      depth: 0.6,
      height: 0.3,
      x: 1,
      z: 1,
      rotation: 0,
      mount: 'ceiling',
      mountHeight: 2.9,
      subtractVolume: false,
    },
  ];
  state.features.prvs = [
    {
      id: 'p1',
      label: 'PRV norte',
      mount: 'wall',
      wall: 'north',
      offset: 0,
      height: 1.5,
      areaCm2: 150,
      count: 2,
      openPressurePa: 500,
    },
  ];

  const sanitized = sanitizeWorkspace(state);
  const h1 = sanitized.features.hvacUnits[0];
  assert.ok(h1.x < sanitized.room.width, 'el equipo HVAC se reubica dentro del recinto');
  near(h1.mountHeight, 2);

  const metrics = computeRoomMetrics(sanitized.room, sanitized.racks, sanitized.features);
  const onlySubtract = 1 * 0.5 * 0.4;
  near(metrics.hvacVolume, onlySubtract);
  near(metrics.prvInstalledAreaCm2, 300);

  const withoutHvac = computeRoomMetrics(sanitized.room, sanitized.racks, {
    ...sanitized.features,
    hvacUnits: [],
  });
  near(withoutHvac.netVolume - metrics.netVolume, onlySubtract);
  near(withoutHvac.protectedNetVolume - metrics.protectedNetVolume, onlySubtract);

  const summary = computeRoomFeatureSummary(sanitized.room, sanitized.features);
  near(summary.hvacOccupiedVolume, onlySubtract);
  near(summary.prvInstalledAreaCm2, 300);

  const moved = adjustOpeningsToDoor(
    {
      ...sanitized.features,
      hvacUnits: [
        { ...h1, x: 99, z: 99 },
        ...sanitized.features.hvacUnits.slice(1),
      ],
    },
    sanitized.room,
    sanitized.door
  );
  assert.ok(moved.hvacUnits[0].x < sanitized.room.width);

  const text = buildTextReport(sanitized, metrics);
  assert.match(text, /Volumen ocupado por HVAC restado/);
  assert.match(text, /HVAC Split sala/);
  assert.match(text, /PRV PRV norte/);
  assert.match(text, /Instalada=300 cm²/);

  const tsv = buildTsvReport(sanitized, metrics);
  assert.match(tsv, /Equipos HVAC configurados\t2\tu/);
  assert.match(tsv, /Área PRV instalada\t300\.0\tcm²/);
  assert.match(tsv, /HVAC · Split sala/);
  assert.match(tsv, /PRV · PRV norte/);
});

test('punto 4: multi-proyecto, duplicado y informe técnico HTML exportable', () => {
  const base = createDefaultWorkspace();
  const name = sanitizeProjectName('  Sala Norte <A&B>  ');
  assert.equal(name, 'Sala Norte <A&B>');
  assert.equal(sanitizeProjectName('   '), 'Proyecto sin título');

  const fresh = createProjectWorkspace('Sala Norte <A&B>', base.preferences);
  assert.equal(fresh.room.name, 'Sala Norte <A&B>');
  assert.equal(fresh.racks.length, 0);
  assert.equal(fresh.nextRackNumber, 1);
  assert.equal(fresh.project.buildingDescription, '');
  assert.notEqual(fresh.preferences, base.preferences);

  const summary = summarizeProject('proj-1', fresh);
  assert.equal(summary.id, 'proj-1');
  assert.equal(summary.rackCount, 0);
  assert.equal(summary.name, 'Sala Norte <A&B>');

  base.racks.push({
    id: 'rack-x',
    label: 'R-X',
    width: 0.6,
    depth: 1,
    height: 2,
    x: 1,
    z: 1,
    rotation: 0,
  });
  const copy = duplicateProjectWorkspace(base, 'Sala copia');
  assert.equal(copy.room.name, 'Sala copia');
  assert.equal(copy.racks.length, base.racks.length);
  copy.racks[0].x = 3;
  assert.notEqual(copy.racks[0].x, base.racks[0].x, 'el duplicado es independiente');

  // Informe técnico con escape HTML y aviso de honestidad técnica
  base.room.name = 'Sala <script>alert(1)</script>';
  base.features.hvacUnits = [
    {
      id: 'h1',
      label: 'Split <b>1</b>',
      kind: 'split',
      width: 1,
      depth: 0.5,
      height: 0.4,
      x: 2,
      z: 2,
      rotation: 0,
      mount: 'wall',
      mountHeight: 2,
      subtractVolume: true,
    },
  ];
  base.features.prvs = [
    {
      id: 'p1',
      label: 'PRV-1',
      mount: 'wall',
      wall: 'north',
      offset: 0,
      height: 1.6,
      areaCm2: 120,
      count: 1,
      openPressurePa: 500,
    },
  ];
  const metrics = computeRoomMetrics(base.room, base.racks, base.features);
  const html = buildTechnicalReportHtml(base, metrics, new Date('2026-12-19T12:00:00Z'));
  assert.match(html, /<!doctype html>/);
  assert.match(html, /Informe técnico de pre-diseño/);
  assert.match(html, /no son un resultado PASS\/FAIL certificado/);
  assert.match(html, /Volumen HVAC restado/);
  assert.match(html, /Split &lt;b&gt;1&lt;\/b&gt;/);
  assert.match(html, /PRV-1/);
  assert.match(html, /120/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /Sala &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /window\.print\(\)/);

  const filename = technicalReportFileName(base, new Date('2026-12-19T12:00:00Z'));
  assert.equal(filename, 'rackvol-informe-tecnico-sala_script_alert_1_script-2026-12-19.html');
});

test('segmento 7: remapeo de atajos, conflictos y grupos desactivados', () => {
  assert.equal(normalizeShortcutCombo('shift + r'), 'Shift+R');
  assert.equal(normalizeShortcutCombo('ctrl+shift+z'), 'Ctrl+Shift+Z');
  assert.equal(normalizeShortcutCombo('?'), '?');

  assert.equal(
    comboFromKeyboardEvent({ key: 'r', ctrlKey: false, metaKey: false, altKey: false, shiftKey: true }),
    'Shift+R'
  );
  assert.equal(
    comboFromKeyboardEvent({ key: '?', ctrlKey: false, metaKey: false, altKey: false, shiftKey: true }),
    '?'
  );
  assert.equal(
    comboFromKeyboardEvent({ key: 'ArrowUp', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }),
    'ArrowUp'
  );
  assert.equal(
    comboFromKeyboardEvent({ key: 'Shift', ctrlKey: false, metaKey: false, altKey: false, shiftKey: true }),
    null
  );
  assert.equal(
    comboFromKeyboardEvent({ key: 'z', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true }),
    'Ctrl+Shift+Z'
  );

  // Resolución por defecto y respeto de grupos desactivados
  assert.equal(resolveShortcutIdFromCombo('R', {}), 'rotateCW');
  assert.equal(resolveShortcutIdFromCombo('Shift+R', {}), 'rotateCCW');
  assert.equal(resolveShortcutIdFromCombo('Ctrl+Z', {}), 'undo');
  assert.equal(resolveShortcutIdFromCombo('Ctrl+Y', {}), 'redo');
  assert.equal(resolveShortcutIdFromCombo('R', {}, ['racks']), null);

  // Remapeo sin conflicto
  const kBind = setShortcutBinding({}, 'rotateCW', 'k');
  assert.equal(kBind.rotateCW, 'K');
  assert.deepEqual(getShortcutKeys('rotateCW', kBind), ['K']);
  assert.equal(resolveShortcutIdFromCombo('K', kBind), 'rotateCW');
  assert.equal(resolveShortcutIdFromCombo('R', kBind), null);
  // Volver al valor por defecto elimina el remapeo
  assert.deepEqual(setShortcutBinding(kBind, 'rotateCW', 'R'), {});

  // Detección de conflicto con otro atajo activo
  const conflict = findShortcutConflict('rotateCW', 'Shift+R', {});
  assert.equal(conflict?.id, 'rotateCCW');
  assert.equal(findShortcutConflict('rotateCW', 'K', {}), null);
  // Reasignar no puede pisar la tecla de otro atajo activo
  assert.equal(findShortcutConflict('rotateCW', 'Ctrl+Z', {})?.id, 'undo');

  // Saneamiento de disabledGroups en preferencias
  const ws = sanitizeWorkspace({
    ...createDefaultWorkspace(),
    preferences: {
      ...createDefaultPreferences(),
      keyboard: {
        enabled: true,
        bindings: { rotateCW: 'K', __proto__: 'X' },
        disabledGroups: ['racks', 'inexistente', 'racks'],
      },
    },
  });
  assert.deepEqual(ws.preferences.keyboard.disabledGroups, ['racks']);
  assert.equal(ws.preferences.keyboard.bindings.rotateCW, 'K');
});

test('entrega 1: catálogo de objetos, volumen en métricas, persistencia v4 y reportes', () => {
  // Catálogo puro: ids únicos, medidas válidas y volumen realista <= caja envolvente.
  const ids = new Set(OBJECT_PRESETS.map((p) => p.id));
  assert.equal(ids.size, OBJECT_PRESETS.length);
  assert.ok(OBJECT_PRESETS.length >= 30);
  for (const preset of OBJECT_PRESETS) {
    assert.ok(OBJECT_CATEGORY_META[preset.category]);
    assert.ok(preset.width > 0 && preset.depth > 0 && preset.height > 0, preset.id);
    assert.ok(preset.displacedVolumeM3 > 0, preset.id);
    assert.ok(
      preset.displacedVolumeM3 <= preset.width * preset.depth * preset.height + 1e-9,
      `${preset.id} no debe superar su caja envolvente`
    );
  }
  const lDesk = getObjectPreset('escritorio-l');
  assert.ok(lDesk && lDesk.footprint === 'l-shape');
  const lRects = getObjectFootprintRects(lDesk);
  assert.equal(lRects.length, 2);
  const lArea = lRects.reduce((sum, r) => sum + r.width * r.depth, 0);
  assert.ok(lArea < lDesk.width * lDesk.depth);
  assert.equal(getObjectFootprintRects(getObjectPreset('mesa-redonda-120')!).length, 1);

  // Migración: un estado v3 sin `objects` se completa con [] y versión actual.
  const base = createDefaultWorkspace();
  assert.equal(base.version, WORKSPACE_VERSION);
  assert.equal(WORKSPACE_VERSION, 4);
  assert.deepEqual(base.objects, []);
  const legacy: Record<string, unknown> = { ...base, version: 3 };
  delete legacy.objects;
  const migrated = sanitizeWorkspace(legacy);
  assert.equal(migrated.version, WORKSPACE_VERSION);
  assert.deepEqual(migrated.objects, []);

  // Saneamiento de objetos: defaults de preset, límites, deduplicación de ids,
  // recálculo de solid/none y preservación de custom.
  const dirty = {
    ...base,
    room: { ...base.room, width: 4, length: 5, height: 3, protectedHeight: 2 },
    objects: [
      {
        id: 'dup',
        presetId: 'escritorio-individual',
        label: '  Escritorio  ',
        x: 99,
        z: -5,
        rotation: 450,
        elevation: 99,
        notes: '  Nota de campo  ',
      },
      {
        id: 'dup',
        presetId: 'mesa-redonda-120',
        label: 'Mesa',
        x: 2,
        z: 2,
        rotation: -90,
        volumeMode: 'solid',
        footprint: 'cylinder',
        category: 'oficina',
      },
      {
        presetId: 'escritorio-l',
        label: 'L',
        x: 1,
        z: 1,
        volumeMode: 'custom',
        volumeM3: 99999,
      },
      { presetId: 'torre-pc', label: 'PC', x: 1, z: 1, volumeMode: 'none', volumeM3: 5 },
      {
        presetId: 'inventado',
        label: 'Misterio',
        category: 'inventado',
        footprint: 'inventado',
        volumeMode: 'inventado',
        width: 0.01,
        depth: 999,
        height: 0.001,
        x: 2,
        z: 2,
        volumeM3: -4,
      },
      null,
    ],
  };
  const clean = sanitizeWorkspace(dirty);
  assert.equal(clean.objects.length, 5);
  assert.notEqual(clean.objects[0].id, clean.objects[1].id);

  const deskObj = clean.objects[0];
  assert.equal(deskObj.label, 'Escritorio');
  assert.equal(deskObj.category, 'oficina');
  assert.equal(deskObj.footprint, 'box');
  assert.equal(deskObj.volumeMode, 'preset');
  near(deskObj.width, 1.2);
  near(deskObj.depth, 0.6);
  near(deskObj.height, 0.75);
  near(deskObj.volumeM3, 0.08);
  // Ajuste a la sala: el objeto rotado queda dentro y con base sobre el piso terminado.
  near(deskObj.x, 3.66);
  near(deskObj.z, 0.64);
  near(deskObj.rotation, 90);
  near(deskObj.elevation, 2.25);
  assert.equal(deskObj.notes, 'Nota de campo');

  const solidObj = clean.objects[1];
  assert.equal(solidObj.footprint, 'cylinder');
  assert.equal(solidObj.volumeMode, 'solid');
  near(computeObjectDisplacedVolume(solidObj), 1.2 * 1.2 * 0.75);

  const customObj = clean.objects[2];
  assert.equal(customObj.footprint, 'l-shape');
  near(customObj.volumeM3, 1000);

  assert.equal(clean.objects[3].volumeMode, 'none');
  near(computeObjectDisplacedVolume(clean.objects[3]), 0);

  const unknownObj = clean.objects[4];
  assert.equal(unknownObj.category, 'oficina');
  assert.equal(unknownObj.footprint, 'box');
  assert.equal(unknownObj.volumeMode, 'solid');
  near(unknownObj.width, 0.05);
  near(unknownObj.depth, 4.92);
  near(unknownObj.height, 0.02);
  near(unknownObj.volumeM3, 0.05 * 4.92 * 0.02);

  // Volumen en métricas: objetos restan del neto y del neto protegido según elevación.
  const room = { name: 'Oficina', width: 4, length: 5, height: 3, protectedHeight: 2 };
  const objects: RoomObject[] = [
    {
      id: 'o1',
      presetId: 'escritorio-individual',
      label: 'Escritorio',
      category: 'oficina',
      width: 1.2,
      depth: 0.6,
      height: 0.75,
      x: 1,
      z: 1,
      rotation: 0,
      elevation: 0,
      footprint: 'box',
      volumeMode: 'preset',
      volumeM3: 0.08,
    },
    {
      id: 'o2',
      presetId: 'torre-pc',
      label: 'Torre',
      category: 'computo',
      width: 0.2,
      depth: 0.45,
      height: 0.45,
      x: 1,
      z: 1,
      rotation: 0,
      elevation: 0.75,
      footprint: 'box',
      volumeMode: 'preset',
      volumeM3: 0.035,
    },
    {
      id: 'o3',
      presetId: 'estanteria-metalica',
      label: 'Estante alto',
      category: 'bodega',
      width: 1.2,
      depth: 0.5,
      height: 1,
      x: 2,
      z: 2,
      rotation: 0,
      elevation: 1.5,
      footprint: 'box',
      volumeMode: 'custom',
      volumeM3: 0.4,
    },
  ];
  near(objectVolumeWithinHeight(objects[2], 2), 0.2);
  near(objectVolumeWithinHeight(objects[2], 1.2), 0);

  const baseMetrics = computeRoomMetrics(room, [], base.features);
  const metrics = computeRoomMetrics(room, [], base.features, objects);
  near(metrics.objectsVolume, 0.08 + 0.035 + 0.4);
  near(metrics.protectedObjectsVolume, 0.08 + 0.035 + 0.2);
  near(baseMetrics.netVolume - metrics.netVolume, metrics.objectsVolume);
  near(baseMetrics.protectedNetVolume - metrics.protectedNetVolume, metrics.protectedObjectsVolume);
  assert.ok(metrics.occupancyPct > baseMetrics.occupancyPct);

  // Reportes texto/TSV y HTML incluyen inventario, volumen y escape de etiquetas.
  const reportState = createDefaultWorkspace();
  reportState.objects = sanitizeWorkspace({
    ...reportState,
    room: reportState.room,
    objects: [
      {
        id: 'o1',
        presetId: 'escritorio-individual',
        label: 'Escritorio <b>1</b>',
        x: 1,
        z: 1,
        notes: 'Junto a la ventana',
      },
    ],
  }).objects;
  const reportMetrics = computeRoomMetrics(
    reportState.room,
    reportState.racks,
    reportState.features,
    reportState.objects
  );
  const text = buildTextReport(reportState, reportMetrics);
  assert.match(text, /Volumen ocupado por mobiliario\/equipos \(1\): 0\.08 m³/);
  assert.match(text, /\[Inventario de Mobiliario y Equipos \(1\)\]/);
  assert.match(text, /Objeto Escritorio <b>1<\/b> \(Oficina · escritorio-individual\)/);
  assert.match(text, /Junto a la ventana/);

  const tsv = buildTsvReport(reportState, reportMetrics);
  assert.match(tsv, /Objetos de mobiliario\/equipos\t1\tu/);
  assert.match(tsv, /Volumen mobiliario\/equipos\t0\.08\tm³/);
  assert.match(tsv, /Objeto · Escritorio <b>1<\/b>/);

  const html = buildTechnicalReportHtml(
    reportState,
    reportMetrics,
    new Date('2026-12-19T12:00:00Z')
  );
  assert.match(html, /Volumen mobiliario\/equipos/);
  assert.match(html, /Mobiliario y equipos del recinto \(1\)/);
  assert.match(html, /Escritorio &lt;b&gt;1&lt;\/b&gt;/);
  assert.match(html, /Resumen por categoría: Oficina: 1 u/);
});


test('entrega 2: ajuste de objetos al recinto, hueco libre y capa showObjects', () => {
  const room = { name: 'Sala', width: 3, length: 4, height: 2.6, protectedHeight: 2.0 };
  const base: RoomObject = {
    id: 'o1',
    presetId: 'escritorio-individual',
    label: 'Escritorio',
    category: 'oficina',
    width: 1.2,
    depth: 0.6,
    height: 0.75,
    x: 99,
    z: -4,
    rotation: 450,
    elevation: 99,
    footprint: 'box',
    volumeMode: 'solid',
    volumeM3: 0,
  };

  const fitted = fitObjectToRoom(base, room);
  near(fitted.width, 1.2);
  near(fitted.depth, 0.6);
  near(fitted.height, 0.75);
  near(fitted.rotation, 90);
  near(fitted.elevation, 2.6 - 0.75);
  // Rotado 90°: semiejes (depth/2, width/2) = (0.3, 0.6)
  near(fitted.x, 3 - 0.04 - 0.3);
  near(fitted.z, 0.04 + 0.6);
  near(fitted.volumeM3, 1.2 * 0.6 * 0.75);

  // Redimensionar el recinto más pequeño reajusta dimensiones/posición.
  const small = { name: 'Small', width: 2, length: 2.5, height: 2.2, protectedHeight: 2.0 };
  const resized = fitObjectsToRoom([base, { ...base, id: 'o2', x: 1, z: 1, rotation: 0 }], small);
  assert.equal(resized.objects.length, 2);
  assert.ok(resized.adjustedCount >= 1);
  for (const obj of resized.objects) {
    assert.ok(obj.x > 0 && obj.x < small.width, `${obj.id} x dentro`);
    assert.ok(obj.z > 0 && obj.z < small.length, `${obj.id} z dentro`);
    assert.ok(obj.elevation >= 0 && obj.elevation + obj.height <= small.height + 1e-6);
  }
  // Objeto que ya cabe no se modifica innecesariamente.
  const already = fitObjectToRoom(
    {
      ...base,
      x: 1.5,
      z: 2,
      rotation: 0,
      elevation: 0,
      volumeMode: 'preset',
      volumeM3: 0.08,
    },
    room
  );
  const unchanged = fitObjectsToRoom([already], room);
  assert.equal(unchanged.adjustedCount, 0);
  assert.equal(unchanged.objects[0], already);

  // Hueco libre evita solapar un rack existente.
  const rack = {
    id: 'r1',
    label: 'R-01',
    width: 0.6,
    depth: 1.0,
    height: 2.0,
    x: 0.44,
    z: 0.62,
    rotation: 0,
  };
  const spot = findFreeObjectSpot(
    { width: 0.8, depth: 0.5, rotation: 0 },
    [],
    [rack],
    room
  );
  assert.equal(spot.free, true);
  const overlapX = Math.abs(spot.x - rack.x) < 0.8 / 2 + 0.6 / 2 + 0.05;
  const overlapZ = Math.abs(spot.z - rack.z) < 0.5 / 2 + 1.0 / 2 + 0.05;
  assert.ok(!(overlapX && overlapZ), 'el hueco elegido no debe solapar el rack');

  // Hueco imposible: cae al centro ajustado con free=false.
  const tiny = findFreeObjectSpot(
    { width: 2.9, depth: 3.9, rotation: 0 },
    [],
    [rack],
    room
  );
  assert.equal(tiny.free, false);

  // Capa showObjects: default true y se conserva/fuerza boolean al sanear.
  const baseWs = createDefaultWorkspace();
  assert.equal(baseWs.preferences.showObjects, true);
  const hidden = sanitizeWorkspace({
    ...baseWs,
    preferences: { ...baseWs.preferences, showObjects: false },
  });
  assert.equal(hidden.preferences.showObjects, false);
  const coerced = sanitizeWorkspace({
    ...baseWs,
    preferences: { ...baseWs.preferences, showObjects: 'no' },
  });
  assert.equal(coerced.preferences.showObjects, true);
});

test('entrega 3: colisión SAT con huellas L/círculo, altura, arrastre, giro y guías', () => {
  const room = { name: 'Sala', width: 5, length: 5, height: 3, protectedHeight: 2.5 };
  const makeObj = (
    over: Partial<RoomObject> & Pick<RoomObject, 'id' | 'x' | 'z' | 'width' | 'depth'>
  ): RoomObject => ({
    presetId: 'custom',
    label: over.id,
    category: 'oficina',
    height: 0.75,
    rotation: 0,
    elevation: 0,
    footprint: 'box',
    volumeMode: 'preset',
    volumeM3: 0.1,
    ...over,
  });
  const rack = {
    id: 'r1',
    label: 'R-01',
    width: 0.6,
    depth: 1.0,
    height: 2.0,
    x: 2.5,
    z: 2.5,
    rotation: 0,
  };

  // L-shape: un objeto en el hueco de la L no colisiona; en el brazo sí.
  const lDesk = makeObj({
    id: 'l-desk',
    x: 2.5,
    z: 2.5,
    width: 1.6,
    depth: 1.2,
    footprint: 'l-shape',
  });
  const inNotch = makeObj({ id: 'notch', x: 2.5 + 0.45, z: 2.5 + 0.3, width: 0.4, depth: 0.4 });
  const inArm = makeObj({ id: 'arm', x: 2.5 - 0.6, z: 2.5 + 0.3, width: 0.4, depth: 0.4 });
  assert.equal(objectCollidesWithObjects(inNotch, [lDesk], 0), false);
  assert.equal(objectCollidesWithObjects(inArm, [lDesk], 0), true);

  // Círculo: mesa redonda de radio 0.6 m (sin usar la caja envolvente cuadrada).
  const roundTable = makeObj({
    id: 'round',
    x: 2.5,
    z: 2.5,
    width: 1.2,
    depth: 1.2,
    footprint: 'cylinder',
  });
  const circleNear = makeObj({ id: 'cn', x: 2.5, z: 2.5 + 0.78, width: 0.4, depth: 0.4 });
  const circleFar = makeObj({ id: 'cf', x: 2.5, z: 2.5 + 0.82, width: 0.4, depth: 0.4 });
  assert.equal(objectCollidesWithObjects(circleNear, [roundTable], 0), true);
  assert.equal(objectCollidesWithObjects(circleFar, [roundTable], 0), false);

  // Rectángulo rotado 90° contra círculo (SAT + círculo-rect).
  const rotatedBar = makeObj({
    id: 'bar',
    x: 2.5 + 0.68,
    z: 2.5,
    width: 1.0,
    depth: 0.2,
    rotation: 90,
  });
  assert.equal(objectCollidesWithObjects(rotatedBar, [roundTable], 0), true);
  const rotatedBarFar = makeObj({ ...rotatedBar, id: 'bar-far', x: 2.5 + 0.72 });
  assert.equal(objectCollidesWithObjects(rotatedBarFar, [roundTable], 0), false);

  // Círculo contra círculo.
  const smallRound = makeObj({
    id: 'round-2',
    x: 2.5 + 1.0,
    z: 2.5,
    width: 1.0,
    depth: 1.0,
    footprint: 'cylinder',
  });
  assert.equal(objectCollidesWithObjects(smallRound, [roundTable], 0), true);
  assert.equal(
    objectCollidesWithObjects({ ...smallRound, x: 2.5 + 1.25 }, [roundTable], 0),
    false
  );

  // Franja vertical: un monitor apoyado sobre el escritorio (elevación 0.75) no colisiona con él.
  const desk = makeObj({ id: 'desk', x: 1, z: 4, width: 1.2, depth: 0.6, height: 0.75 });
  const monitorOnDesk = makeObj({
    id: 'monitor',
    x: 1,
    z: 4,
    width: 0.5,
    depth: 0.25,
    height: 0.45,
    elevation: 0.75,
  });
  const monitorOnFloor = makeObj({ ...monitorOnDesk, id: 'monitor-floor', elevation: 0 });
  assert.equal(objectCollidesWithObjects(monitorOnDesk, [desk], 0), false);
  assert.equal(objectCollidesWithObjects(monitorOnFloor, [desk], 0), true);

  // Colisión contra racks y validez completa dentro del recinto.
  const overlapRack = makeObj({ id: 'or', x: 2.5, z: 2.5, width: 0.8, depth: 0.5 });
  assert.equal(objectCollidesWithRacks(overlapRack, [rack], 0), true);
  assert.equal(isObjectPlacementValid(overlapRack, [], [rack], room), false);
  assert.equal(
    isObjectPlacementValid({ ...overlapRack, x: 0.2, z: 0.2 }, [], [rack], room),
    false,
    'fuera de paredes'
  );
  const freeObj = makeObj({ id: 'free', x: 4.2, z: 4.2, width: 0.8, depth: 0.5 });
  assert.equal(isObjectPlacementValid(freeObj, [overlapRack], [rack], room), true);

  // Búsqueda de posición válida más cercana al rotar/editar.
  const blockedCandidate = makeObj({ id: 'move', x: 2.5, z: 2.5, width: 0.8, depth: 0.5 });
  const relocated = findNearestValidObjectPlacement(blockedCandidate, [], [rack], room);
  assert.ok(relocated);
  assert.equal(relocated.nudged, true);
  assert.equal(isObjectPlacementValid(relocated.object, [], [rack], room), true);
  assert.equal(relocated.object.id, 'move');

  const rotatedNearWall = findNearestValidObjectPlacement(
    makeObj({ id: 'wall', x: 0.45, z: 0.45, width: 1.2, depth: 0.6, rotation: 90 }),
    [],
    [],
    room
  );
  assert.ok(rotatedNearWall);
  assert.equal(isObjectPlacementValid(rotatedNearWall.object, [], [], room), true);

  const tinyRoom = { name: 'Mini', width: 2, length: 2, height: 2.5, protectedHeight: 2 };
  const hugeBlocker = makeObj({ id: 'huge', x: 1, z: 1, width: 1.9, depth: 1.9 });
  const impossible = findNearestValidObjectPlacement(
    makeObj({ id: 'impossible', x: 1, z: 1, width: 1.9, depth: 1.9 }),
    [hugeBlocker],
    [],
    tinyRoom
  );
  assert.equal(impossible, null);

  // Arrastre/nudge con snap, deslizamiento y bloqueo sin penetrar el rack.
  const dragObj = makeObj({ id: 'drag', x: 4.0, z: 4.0, width: 0.8, depth: 0.5 });
  const freeMove = resolveObjectDragPosition(
    dragObj,
    3.83,
    3.83,
    { x: dragObj.x, z: dragObj.z },
    [dragObj],
    [rack],
    room,
    0.1
  );
  assert.equal(freeMove.blocked, false);
  near(freeMove.pos.x, 3.8);
  near(freeMove.pos.z, 3.8);

  const leftObj = makeObj({ id: 'left', x: 1.0, z: 1.0, width: 0.8, depth: 0.5 });
  const collideMove = resolveObjectDragPosition(
    leftObj,
    1.6,
    1.0,
    { x: leftObj.x, z: leftObj.z },
    [leftObj],
    [{ ...rack, x: 2.0, z: 1.0 }],
    room,
    0
  );
  assert.equal(collideMove.blocked, true);
  assert.ok(collideMove.pos.x <= 1.27, `debe detenerse antes del rack: ${collideMove.pos.x}`);
  assert.equal(
    isObjectPlacementValid({ ...leftObj, ...collideMove.pos }, [leftObj], [{ ...rack, x: 2.0, z: 1.0 }], room),
    true
  );

  // Nudge de un objeto elevado sobre el escritorio: permitido (no hay solape vertical).
  const elevatedNudge = resolveObjectDragPosition(
    monitorOnDesk,
    monitorOnDesk.x + 0.05,
    monitorOnDesk.z,
    { x: monitorOnDesk.x, z: monitorOnDesk.z },
    [desk, monitorOnDesk],
    [],
    room,
    0
  );
  assert.equal(elevatedNudge.blocked, false);
  near(elevatedNudge.pos.x, monitorOnDesk.x + 0.05);

  // Guías de alineación para objetos con imán suave al centro de la sala.
  const offCenter = makeObj({ id: 'off', x: 2.56, z: 1.0, width: 0.8, depth: 0.5 });
  const centered = computeObjectPlacementGuides({ ...offCenter, height: 0.75, elevation: 0, footprint: 'box', presetId: 'custom', label: 'off', category: 'oficina', volumeMode: 'preset', volumeM3: 0 }, [], [], room, 0.1, true);
  near(centered.x, 2.5);
  assert.ok(centered.guides.some((g) => g.axis === 'x' && g.value === 2.5));
  const noMagnet = computeObjectPlacementGuides(offCenter, [], [], room, 0.1, false);
  near(noMagnet.x, 2.56);

  // findFreeObjectSpot también respeta la huella circular (no solo el AABB).
  const spotRoom = { name: 'Spot', width: 3, length: 3, height: 2.5, protectedHeight: 2 };
  const centerTable = makeObj({
    id: 'ct',
    x: 1.5,
    z: 1.5,
    width: 1.6,
    depth: 1.6,
    footprint: 'cylinder',
  });
  const spot = findFreeObjectSpot(
    { width: 0.4, depth: 0.4, rotation: 0, height: 0.5, footprint: 'box' },
    [centerTable],
    [],
    spotRoom,
    0.05
  );
  assert.equal(spot.free, true);
  assert.equal(
    objectCollidesWithObjects(
      makeObj({ id: '__spot__', x: spot.x, z: spot.z, width: 0.4, depth: 0.4, height: 0.5 }),
      [centerTable],
      0.05
    ),
    false
  );
});

test('entrega 4: plantillas de recinto coherentes, sin colisiones y sin lecturas fabricadas', () => {
  assert.equal(ROOM_TEMPLATES.length, 14);
  const ids = ROOM_TEMPLATES.map((t) => t.id);
  assert.deepEqual(ids.slice(0, 6), ['server-room', 'office', 'laboratory', 'library', 'evidence', 'empty']);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(getRoomTemplate('office').name, 'Oficina administrativa');
  assert.equal(getRoomTemplate('inexistente' as never).id, 'empty');

  const names = new Set<string>();
  for (const template of ROOM_TEMPLATES) {
    names.add(template.name);
    const ws = createWorkspaceFromTemplate(template.id);

    // Recinto válido y metadatos coherentes con la plantilla.
    assert.equal(ws.version, WORKSPACE_VERSION);
    assert.equal(ws.room.name, template.name);
    assert.equal(ws.room.width, template.room.width);
    assert.equal(ws.room.length, template.room.length);
    assert.equal(ws.room.height, template.room.height);
    assert.ok(ws.room.protectedHeight > 0 && ws.room.protectedHeight <= ws.room.height);
    assert.ok(ws.room.width >= 1.8 && ws.room.length >= 1.8);
    assert.equal(ws.gasAgent, template.gasAgent);
    if (template.group === 'general') {
      assert.deepEqual(ws.features.windows, []);
      assert.deepEqual(ws.features.leaks, []);
      assert.deepEqual(ws.features.hvacUnits, []);
    }
    assert.deepEqual(ws.features.prvs, []);
    assert.equal(ws.door.fanActive, true);

    // Ensayo limpio: la plantilla nunca fabrica lecturas manuales ni DEMO.
    assert.deepEqual(ws.fanTest.readings, []);
    assert.equal(ws.project.buildingDescription, '');
    assert.equal(ws.project.customerDetails, '');

    // Racks: sin colisiones, dentro de la sala y con despeje de puerta libre.
    assert.equal(ws.racks.length, template.racks.length);
    if (ws.racks.length > 0) {
      assert.equal(verifyNoCollisions(ws.racks, ws.room), true, `${template.id}: colisión de racks`);
    }
    const doorRect = getDoorClearanceRect(ws.door, ws.room, 0.65);
    for (const rack of ws.racks) {
      assert.equal(doRectsCollide(rack, doorRect, 0), false, `${template.id}: ${rack.label} tapa la puerta`);
    }

    // Objetos: dimensiones del catálogo, dentro del recinto y sin colisiones reales.
    assert.equal(ws.objects.length, template.objects.length);
    for (const obj of ws.objects) {
      const preset = getObjectPreset(obj.presetId);
      assert.ok(preset, `${template.id}: preset inexistente ${obj.presetId}`);
      assert.equal(obj.width, preset!.width);
      assert.equal(obj.depth, preset!.depth);
      assert.equal(obj.height, preset!.height);
      assert.equal(obj.footprint, preset!.footprint);
      assert.equal(obj.volumeMode, preset!.volumeMode);
      assert.equal(obj.volumeM3, preset!.displacedVolumeM3);
      assert.equal(
        isObjectPlacementValid(obj, ws.objects, ws.racks, ws.room),
        true,
        `${template.id}: ${obj.label} inválido o en colisión`
      );
      assert.equal(
        obj.x + 0 >= 0 && obj.x <= ws.room.width && obj.z >= 0 && obj.z <= ws.room.length,
        true
      );
    }

    // Saneamiento: conserva racks/objetos y no introduce lecturas.
    const sanitized = sanitizeWorkspace(JSON.parse(JSON.stringify(ws)) as unknown);
    assert.equal(sanitized.racks.length, ws.racks.length);
    assert.equal(sanitized.objects.length, ws.objects.length);
    assert.deepEqual(
      sanitized.objects.map((o) => o.id),
      ws.objects.map((o) => o.id)
    );
    assert.deepEqual(sanitized.fanTest.readings, []);

    // Métricas coherentes: volumen neto <= bruto y mobiliario descontado.
    const metrics = computeRoomMetrics(sanitized.room, sanitized.racks, sanitized.features, sanitized.objects);
    assert.ok(metrics.grossVolume > 0);
    assert.ok(metrics.netVolume >= 0 && metrics.netVolume <= metrics.grossVolume);
    const expectedObjectsVolume = sanitized.objects.reduce(
      (acc, o) => acc + computeObjectDisplacedVolume(o),
      0
    );
    near(metrics.objectsVolume, expectedObjectsVolume, 1e-6);
  }
  assert.equal(names.size, 14, 'nombres de plantilla únicos');

  // Preferencias del usuario respetadas y nombre personalizado aplicado.
  const prefs = createDefaultPreferences();
  prefs.theme = 'dark';
  prefs.showObjects = false;
  const custom = createWorkspaceFromTemplate('office', {
    name: 'Oficina Norte',
    preferences: prefs,
  });
  assert.equal(custom.room.name, 'Oficina Norte');
  assert.equal(custom.preferences.theme, 'dark');
  assert.equal(custom.preferences.showObjects, false);

  // La sala vacía arranca sin racks ni objetos y el volumen neto iguala al bruto.
  const empty = createWorkspaceFromTemplate('empty');
  assert.equal(empty.racks.length, 0);
  assert.equal(empty.objects.length, 0);
  const emptyMetrics = computeRoomMetrics(empty.room, empty.racks, empty.features, empty.objects);
  near(emptyMetrics.netVolume, emptyMetrics.grossVolume, 1e-6);

  // La sala de servidores conserva los 6 racks con numeración consecutiva.
  const server = createWorkspaceFromTemplate('server-room');
  assert.equal(server.racks.length, 6);
  assert.deepEqual(
    server.racks.map((r) => r.label),
    ['R-01', 'R-02', 'R-03', 'R-04', 'R-05', 'R-06']
  );
  assert.equal(server.nextRackNumber, 7);
  assert.equal(server.lastRackTemplate.depth, 1.0);
});


test('entrega 5: pre-ensayo con escenarios A/B/C, curva con banda, checklist y plan exportable', () => {
  const state: WorkspaceState = createDefaultWorkspace();
  state.fanTest.standard = 'nfpa2001';
  state.fanTest.testBaselinePressurePa = 0.5;
  state.fanTest.readings = makeCurveReadings(0.65, 1.5, [10, 50], 'manual');
  const metrics = computeRoomMetrics(
    state.room,
    state.racks,
    state.features,
    state.objects ?? []
  );
  const input = preTestInputFromState(state, metrics);
  const assessment = buildPreTestAssessment(input);

  // Escenarios comparables A/B/C con factores documentados.
  assert.equal(assessment.scenarios.length, 3);
  assert.deepEqual(
    assessment.scenarios.map((s) => s.id),
    ['A', 'B', 'C']
  );
  const [a, b, c] = assessment.scenarios;
  assert.equal(a.elaFactor, 1);
  assert.equal(b.elaFactor, 1.5);
  assert.equal(c.elaFactor, 0.65);
  near(a.ela10Cm2, assessment.baseEla10Cm2, 1e-6);
  near(b.ela10Cm2, a.ela10Cm2 * 1.5, 1e-6);
  near(c.ela10Cm2, a.ela10Cm2 * 0.65, 1e-6);
  near(b.k1, a.k1 * 1.5, 1e-6);
  near(c.k1, a.k1 * 0.65, 1e-6);

  // Más fuga implica menor retención y mayor pico de sobrepresión (screening).
  assert.ok(a.holdTimeMin !== null && b.holdTimeMin !== null && c.holdTimeMin !== null);
  assert.ok(b.holdTimeMin! <= a.holdTimeMin! && a.holdTimeMin! <= c.holdTimeMin!);
  assert.ok(b.venting.peakPressurePa >= a.venting.peakPressurePa);
  assert.ok(a.venting.peakPressurePa >= c.venting.peakPressurePa);
  for (const sc of assessment.scenarios) {
    assert.ok(sc.feasibilityLabel.length > 0);
    assert.ok(sc.summary.length > 0);
    assert.doesNotMatch(sc.feasibilityLabel, /PASS|FAIL/);
    near(sc.airflow50M3h, sc.k1 * Math.pow(50, sc.exponent), 1e-6);
  }

  // Curva esperada con banda de incertidumbre y fuente manual (banda ±12 %).
  assert.equal(assessment.dataSource, 'manual-curve');
  near(assessment.uncertaintyPct, 0.12, 1e-9);
  assert.equal(assessment.curve.length, 25);
  near(assessment.curve[0].pressurePa, 4, 1e-9);
  near(assessment.curve[24].pressurePa, 100, 1e-9);
  const sample = assessment.curve[12];
  near(sample.flowExpectedM3h, a.k1 * Math.pow(sample.pressurePa, a.exponent), 1e-6);
  near(sample.flowLowerM3h, sample.flowExpectedM3h * (1 - assessment.uncertaintyPct), 1e-6);
  near(sample.flowUpperM3h, sample.flowExpectedM3h * (1 + assessment.uncertaintyPct), 1e-6);
  near(sample.flowScenarioBM3h, b.k1 * Math.pow(sample.pressurePa, b.exponent), 1e-6);
  near(sample.flowScenarioCM3h, c.k1 * Math.pow(sample.pressurePa, c.exponent), 1e-6);

  // Checklist de preparación/riesgos y resumen de estados.
  assert.ok(assessment.checklist.length >= 8);
  const byId = new Map(assessment.checklist.map((item) => [item.id, item]));
  assert.equal(byId.get('baseline')?.status, 'ok');
  assert.equal(byId.get('curve-source')?.status, 'ok');
  assert.equal(byId.get('demo-separation')?.status, 'ok');
  assert.equal(byId.get('site-prep')?.status, 'pending');
  const sum =
    assessment.checklistSummary.ok +
    assessment.checklistSummary.warn +
    assessment.checklistSummary.fail +
    assessment.checklistSummary.pending;
  assert.equal(sum, assessment.checklist.length);
  assert.ok(assessment.measurementPlan.length >= 6);
  assert.match(assessment.disclaimer, /ni sustituye FanTestic Integrity/i);
  assert.match(assessment.disclaimer, /no es un resultado PASS\/FAIL certificado/i);

  // Curva auxiliar personalizable: mantiene la relación de banda.
  const altCurve = buildPreTestCurvePoints(assessment.scenarios, 0.2, 10, 100, 10);
  assert.equal(altCurve.length, 11);
  assert.ok(altCurve.every((pt) => pt.flowLowerM3h < pt.flowExpectedM3h && pt.flowExpectedM3h < pt.flowUpperM3h));

  // Plan de medición exportable con escenarios, checklist y advertencia .fxml.
  const plan = buildPreTestPlanText(input, assessment);
  assert.match(plan, /Plan de pre-ensayo Fan Test/);
  assert.match(plan, /Escenarios comparables/);
  assert.match(plan, /A · Base actual/);
  assert.match(plan, /B · Fuga \+50 %/);
  assert.match(plan, /C · Sellado −35 %/);
  assert.match(plan, /Checklist de preparación y riesgos/);
  assert.match(plan, /Plan de medición en sitio/);
  assert.match(plan, /no genera archivos \.fxml/i);
  assert.match(preTestPlanFileName('Sala <Norte>', new Date('2026-12-19T12:00:00Z')), /rackvol-preensayo-sala_norte-2026-12-19\.txt/);

  // Lecturas DEMO solas: se etiquetan como práctica y se avisa en la checklist.
  const demoState: WorkspaceState = createDefaultWorkspace();
  demoState.fanTest.testBaselinePressurePa = 0.5;
  demoState.fanTest.readings = simulateFanTestReadings(demoState.fanTest);
  const demoAssessment = buildPreTestAssessment(preTestInputFromState(demoState));
  assert.equal(demoAssessment.dataSource, 'simulated-curve');
  near(demoAssessment.uncertaintyPct, 0.25, 1e-9);
  assert.equal(
    demoAssessment.checklist.find((item) => item.id === 'demo-separation')?.status,
    'warn'
  );
  assert.equal(
    demoAssessment.checklist.find((item) => item.id === 'curve-source')?.status,
    'warn'
  );

  // Sin lecturas: perfil supuesto con banda más amplia y curva pendiente de medir.
  const emptyState: WorkspaceState = createDefaultWorkspace();
  emptyState.fanTest.readings = [];
  const emptyAssessment = buildPreTestAssessment(preTestInputFromState(emptyState));
  assert.equal(emptyAssessment.dataSource, 'assumed-leak-profile');
  near(emptyAssessment.uncertaintyPct, 0.35, 1e-9);
  assert.equal(
    emptyAssessment.checklist.find((item) => item.id === 'curve-source')?.status,
    'pending'
  );

  // Integración en informe HTML y handoff FanTestic (sin fabricar .fxml).
  const reportHtml = buildTechnicalReportHtml(state, metrics, new Date('2026-12-19T12:00:00Z'));
  assert.match(reportHtml, /Pre-ensayo y escenarios comparables/);
  assert.match(reportHtml, /Escenarios comparables A\/B\/C/);
  assert.match(reportHtml, /B · Fuga \+50 %/);
  assert.match(reportHtml, /Checklist de preparación y riesgos/);
  assert.match(reportHtml, /Plan de medición en sitio/);
  assert.match(reportHtml, /no es un resultado PASS\/FAIL certificado/i);

  const results = computeFanTestResults(
    metrics,
    state.environment,
    state.fanTest,
    state.gasAgent
  );
  const handoff = buildFanTesticHandoff(state, metrics, results);
  assert.equal(FANTESTIC_HANDOFF_VERSION, 'rackvol-fantestic-handoff/3');
  assert.equal(handoff.schema, 'rackvol-fantestic-handoff/3');
  assert.equal(handoff.preTest.scenarios.length, 3);
  assert.match(handoff.preTest.disclaimer, /no es un resultado PASS\/FAIL certificado/i);
  assert.ok(handoff.preTest.measurementPlan.length >= 6);
  const handoffRows = buildFanTesticFieldRows(handoff);
  assert.ok(
    handoffRows.some(
      (row) => row.section === 'Pre-ensayo (screening)' && row.field === 'Escenario B · Fuga +50 %'
    )
  );
  assert.ok(handoffRows.some((row) => row.field === 'Origen de la curva Q-P'));
  const guide = buildFanTesticFieldGuide(handoff);
  assert.match(guide, /\[Pre-ensayo \(screening\)\]/);
  assert.match(guide, /\[Plan de medición de pre-ensayo · screening\]/);
  assert.match(guide, /Escenario A · Base actual/);
  assert.match(guide, /RackVol no genera \.fxml/);
});


test('entrega 6: pulido final, accesibilidad de datos y coherencia de exportaciones', () => {
  const state: WorkspaceState = createDefaultWorkspace();
  state.fanTest.testBaselinePressurePa = 0.5;
  state.fanTest.readings = makeCurveReadings(0.65, 1.5, [10, 50], 'manual');
  const before = JSON.stringify(state);
  const metrics = computeRoomMetrics(state.room, state.racks, state.features, state.objects ?? []);
  const input = preTestInputFromState(state, metrics);
  const a1 = buildPreTestAssessment(input);
  const a2 = buildPreTestAssessment(input);

  // Determinismo y pureza: evaluar el pre-ensayo no muta el estado.
  assert.equal(JSON.stringify(state), before);
  assert.deepEqual(a1, a2);

  // Vocabulario de screening: etiquetas y resúmenes nunca son PASS/FAIL certificado.
  const statuses = new Set(['ok', 'warn', 'fail', 'pending']);
  const groups = new Set(['preparacion', 'medicion', 'riesgo']);
  const ids = new Set<string>();
  for (const sc of a1.scenarios) {
    assert.doesNotMatch(`${sc.feasibilityLabel} ${sc.summary} ${sc.riskNotes.join(' ')}`, /\b(PASS|FAIL)\b/i);
    assert.doesNotMatch(sc.label, /\b(PASS|FAIL)\b/i);
  }
  for (const item of a1.checklist) {
    assert.ok(item.id.length > 0 && item.label.length > 0 && item.detail.length > 0);
    assert.ok(!ids.has(item.id), `id de checklist duplicado: ${item.id}`);
    ids.add(item.id);
    assert.ok(statuses.has(item.status));
    assert.ok(groups.has(item.group));
    assert.doesNotMatch(item.detail, /\bPASS\/FAIL certificado\b/i);
  }
  assert.ok(a1.curve.every((pt) => pt.flowLowerM3h <= pt.flowExpectedM3h && pt.flowExpectedM3h <= pt.flowUpperM3h));
  assert.ok(a1.measurementPlan.every((step, i) => step.length > 10 && !step.endsWith(' ') && a1.measurementPlan.indexOf(step) === i));

  // Plan exportable: incluye todos los ítems de checklist y sanea nombres extremos.
  const plan = buildPreTestPlanText(input, a1);
  for (const item of a1.checklist) {
    assert.ok(plan.includes(item.label), `falta en el plan: ${item.label}`);
  }
  assert.equal(plan, buildPreTestPlanText(input, a1));
  assert.equal(
    preTestPlanFileName('///', new Date('2026-12-19T12:00:00Z')),
    'rackvol-preensayo-recinto-2026-12-19.txt'
  );

  // Handoff JSON serializable e íntegro (sin .fxml) y coherencia con filas/guía.
  const results = computeFanTestResults(
    metrics,
    state.environment,
    state.fanTest,
    state.gasAgent
  );
  const handoff = buildFanTesticHandoff(state, metrics, results);
  const roundTrip = JSON.parse(JSON.stringify(handoff));
  assert.equal(roundTrip.schema, FANTESTIC_HANDOFF_VERSION);
  assert.deepEqual(roundTrip.preTest.checklistSummary, a1.checklistSummary);
  assert.deepEqual(
    roundTrip.preTest.scenarios.map((sc: { id: string }) => sc.id),
    ['A', 'B', 'C']
  );
  assert.ok(!JSON.stringify(handoff).includes('.fxml') || /no genera \.fxml|no genera \.fxml/i.test(JSON.stringify(handoff)));
  const guide = buildFanTesticFieldGuide(handoff);
  const rows = buildFanTesticFieldRows(handoff);
  assert.ok(rows.some((row) => row.section === 'Pre-ensayo (screening)'));
  assert.ok(guide.indexOf('Plan de medición de pre-ensayo') < guide.indexOf('[Notas de traspaso]'));
  assert.match(guide, /no sustituye.*AHJ|AHJ/i);

  // Informe HTML autocontenido y apto para impresión.
  const html = buildTechnicalReportHtml(state, metrics, new Date('2026-12-19T12:00:00Z'));
  assert.match(html, /@media print/);
  assert.doesNotMatch(html, /(?:src|href)=["']https?:/i);
  assert.match(html, /Pre-ensayo y escenarios comparables/);
  assert.match(html, /7\. Metadatos del proyecto/);

  // Plantillas finales: siempre limpias de lecturas de ensayo.
  for (const template of ROOM_TEMPLATES) {
    const ws = createWorkspaceFromTemplate(template.id);
    assert.equal(ws.fanTest.readings.length, 0);
    assert.ok(ws.racks.length >= 0 && ws.objects.length >= 0);
  }
});

test('plantillas de minería chilena: supuestos etiquetados, equipos despejados y reto completo', () => {
  const mining = ROOM_TEMPLATES.filter((t) => t.group === 'mineria-cl');
  assert.equal(mining.length, 8);
  for (const template of mining) {
    const ws = createWorkspaceFromTemplate(template.id);
    assert.ok(template.practice && template.practice.goal && template.practice.tasks.length >= 3);
    assert.deepEqual(ws.environment, template.environment);
    assert.match(template.note, /fictici/i, template.id);

    // Las fugas son supuestos rotulados, nunca mediciones.
    assert.ok(ws.features.leaks.length > 0, template.id);
    for (const leak of ws.features.leaks) {
      assert.match(leak.notes, /^Supuesto de práctica:/);
      assert.ok(leak.notes.length <= 160 && leak.label.length <= 32, leak.label);
    }

    // El saneamiento y el ajuste a la puerta no alteran la plantilla.
    const sanitized = sanitizeWorkspace(JSON.parse(JSON.stringify(ws)) as unknown);
    assert.deepEqual(sanitized.features, ws.features, template.id);
    assert.deepEqual(sanitized.environment, ws.environment);
    assert.deepEqual(sanitized.objects, ws.objects, template.id);
    assert.equal(sanitized.fanTest.designConcPct, ws.fanTest.designConcPct);
    assert.deepEqual(adjustOpeningsToDoor(ws.features, ws.room, ws.door), ws.features, template.id);

    // Concentraciones coherentes con el agente.
    const spec = getGasAgentSpec(ws.gasAgent);
    assert.equal(ws.fanTest.designConcPct, spec.typicalConcPct, template.id);
    assert.ok(ws.fanTest.minimumHoldConcPct < ws.fanTest.initialConcPct);

    // Puerta despejada (también de mobiliario) y sin choques con climas ni racks.
    const doorRect = getDoorClearanceRect(ws.door, ws.room, 0.65);
    for (const obj of ws.objects) {
      assert.equal(doRectsCollide(obj, doorRect, 0), false, `${template.id}: ${obj.label} tapa la puerta`);
      for (const unit of ws.features.hvacUnits.filter((u) => u.mount !== 'ceiling')) {
        assert.equal(doRectsCollide(obj, unit, 0), false, `${template.id}: ${obj.label} choca con ${unit.label}`);
      }
    }
    for (const unit of ws.features.hvacUnits.filter((u) => u.mount === 'floor')) {
      assert.equal(doRectsCollide(unit, doorRect, 0), false, `${template.id}: ${unit.label} tapa la puerta`);
      for (const rack of ws.racks) assert.equal(doRectsCollide(unit, rack, 0), false, template.id);
    }

    // Todo cabe bajo el cielo útil y la estructura no genera advertencias.
    const metrics = computeRoomMetrics(ws.room, ws.racks, ws.features, ws.objects);
    assert.deepEqual(metrics.featureWarnings, [], template.id);
    for (const obj of ws.objects) {
      assert.ok(obj.elevation + obj.height <= metrics.usableHeight + 1e-6, `${template.id}: ${obj.label}`);
    }
    const results = computeFanTestResults(metrics, ws.environment, ws.fanTest, ws.gasAgent);
    assert.equal(results.dataSource, 'assumed-leak-profile');
  }

  // Editar un proyecto creado no contamina la plantilla.
  const first = createWorkspaceFromTemplate('mine-ccm');
  first.features.leaks[0].areaCm2 = 9999;
  assert.notEqual(createWorkspaceFromTemplate('mine-ccm').features.leaks[0].areaCm2, 9999);
});

test('laboratorio de presiones: reparto por fuga, sellado, mediciones y predicciones', () => {
  const ws = createWorkspaceFromTemplate('mine-ccm');
  const leaks = ws.features.leaks;
  const metrics = computeRoomMetrics(ws.room, ws.racks, ws.features, ws.objects);
  const base = computeFanTestResults(metrics, ws.environment, ws.fanTest, ws.gasAgent);
  const lab = computePressureLab(leaks, base, 50, []);

  // Todo abierto coincide con el cálculo general y las partes suman el total.
  near(lab.totalFlowM3h, base.airflow50M3h, 1e-6);
  near(lab.leaks.reduce((s, l) => s + l.flowM3h, lab.diffuseFlowM3h), lab.totalFlowM3h, 1e-6);
  near(lab.leaks.reduce((s, l) => s + l.share, lab.diffuseShare), 1, 1e-9);

  // Duplicar ΔP multiplica por 2^n; a 0 Pa no hay flujo.
  near(lab.totalFlowM3h / computePressureLab(leaks, base, 25, []).totalFlowM3h, 2 ** base.leakExponent, 1e-9);
  const still = computePressureLab(leaks, base, 0, []);
  assert.equal(still.totalFlowM3h, 0);
  assert.match(explainPressureLab(still, 'pressurize'), /no hay flujo/);

  // Sellar resta solo ese caudal, no altera las demás fugas y alarga la retención.
  const sealed = computePressureLab(leaks, base, 50, ['leak-1', 'inexistente']);
  near(sealed.totalFlowM3h, lab.totalFlowM3h - lab.leaks[0].flowM3h, 1e-6);
  near(sealed.leaks[1].flowM3h, lab.leaks[1].flowM3h, 1e-9);
  assert.equal(sealed.leaks[0].flowM3h, 0);
  const hold = (r: typeof lab) =>
    computeLabHoldMinutes(r, metrics, ws.environment, ws.fanTest, ws.gasAgent);
  assert.ok(hold(sealed)! > hold(lab)!);

  // Con lecturas, la fuga medida manda sobre un inventario mayor.
  const measured = computePressureLab(
    leaks,
    { ...base, elaCm2: 100, dataSource: 'manual-curve' },
    50,
    []
  );
  assert.equal(measured.scaledToMeasurement, true);
  near(measured.allOpenAreaCm2, 100, 1e-9);

  // Sin inventario todo es difuso; sin área abierta no hay retención calculable ni NaN.
  const none = computePressureLab([], base, 50, []);
  near(none.diffuseShare, 1, 1e-9);
  assert.equal(buildLabExperiments([], base, 'pressurize').length, 2);
  const shut = computePressureLab(leaks, { ...base, elaCm2: 100 }, 50, leaks.map((l) => l.id));
  assert.equal(shut.openAreaCm2, 0);
  assert.equal(shut.totalFlowM3h, 0);
  assert.equal(hold(shut), null);
  assert.doesNotMatch(explainPressureLab(shut, 'pressurize'), /NaN/);

  // Magnitudes físicas: 50 Pa sobre 2,1 m² = 105 N; en altura el chorro es más rápido.
  const feel = computePressureFeel(50, 2.1, ws.environment);
  near(feel.doorForceN, 105, 1e-9);
  near(feel.waterColumnMm, 5.1, 0.01);
  assert.ok(feel.jetSpeedMs > computePressureFeel(50, 2.1, { ...ws.environment, elevationMsnm: 0 }).jetSpeedMs);

  for (const e of buildLabExperiments(leaks, base, 'pressurize')) {
    assert.ok(e.options[e.correctIndex]);
    assert.equal(new Set(e.options).size, e.options.length);
    assert.doesNotMatch(e.explanation, /NaN|undefined/);
  }

  // Las normales apuntan hacia adentro y el ancla queda dentro del recinto.
  for (const template of ROOM_TEMPLATES.filter((t) => t.group === 'mineria-cl')) {
    const w = createWorkspaceFromTemplate(template.id);
    const summary = computeRoomFeatureSummary(w.room, w.features);
    for (const l of w.features.leaks) {
      const a = getLeakAnchor(l, w.room, summary);
      const inside = (d: number) => {
        const [x, y, z] = [a.x + a.inward.x * d, a.y + a.inward.y * d, a.z + a.inward.z * d];
        return x >= 0 && x <= w.room.width && z >= 0 && z <= w.room.length && y >= summary.finishedFloorY && y <= summary.ceilingBottomY;
      };
      assert.ok(inside(0) && inside(0.3) && !inside(-0.3), `${template.id}: ${l.label}`);
    }
  }
});

test('después de la descarga: equilibrio de flujos, altura de fugas, modos y predicciones', () => {
  const opening = (id: string, z: number, k = 0.02) => ({ id, label: id, z, areaCm2: 100, k });
  const base: DischargeInput = {
    heightM: 3,
    protectedHeightM: 2,
    volumeM3: 150,
    layerVolumeM3: 150,
    rhoAir: 1.2,
    relativeDensity: 6,
    initialConc: 0.07,
    minimumConc: 0.0595,
    exponent: 0.5,
    openings: [opening('baja', 0.05), opening('alta', 2.95)],
  };
  const run = (patch: Partial<DischargeInput>, mode: 'interface' | 'mixed' = 'interface') =>
    simulateDischarge({ ...base, ...patch }, mode);

  for (const mode of ['interface', 'mixed'] as const) {
    const sim = run({}, mode);
    assert.ok(sim.holdMin !== null && sim.holdMin > 0);
    for (const [i, f] of sim.frames.entries()) {
      const net = f.flows.reduce((s, x) => s + x.flowM3h, 0);
      assert.ok(Math.abs(net) < Math.max(1e-3, f.exchangeM3h * 1e-3), `${mode}: entra lo mismo que sale`);
      if (i > 0) {
        assert.ok(f.tMin > sim.frames[i - 1].tMin);
        assert.ok(f.conc <= sim.frames[i - 1].conc + 1e-12 && f.interfaceM <= sim.frames[i - 1].interfaceM + 1e-12);
      }
      assert.ok(Number.isFinite(f.floorPa) && Number.isFinite(f.exchangeM3h));
    }
    // Gas pesado: sale abajo, entra arriba y el salto de presión es el peso de la columna.
    const f0 = sim.frames[0];
    assert.ok(f0.flows[0].flowM3h > 0 && f0.flows[1].flowM3h < 0);
    near(f0.floorPa - f0.ceilingPa, 1.2 * 0.07 * 5 * 9.80665 * 3, 1e-6);
    assert.ok(f0.neutralM! > 0 && f0.neutralM! < 3);
    assert.equal(frameAt(sim, 0), f0);
    assert.equal(frameAt(sim, 1e9), sim.frames[sim.frames.length - 1]);
  }

  // Mezcla: coincide con la solución de masa dc/dt = -c·Q/V integrada en los cuadros.
  const mixed = run({}, 'mixed');
  let conc = base.initialConc;
  for (let i = 1; i < mixed.frames.length; i++) {
    const [a, b] = [mixed.frames[i - 1], mixed.frames[i]];
    conc *= Math.exp((-a.exchangeM3h * (b.tMin - a.tMin)) / 60 / base.volumeM3);
  }
  near(mixed.frames[mixed.frames.length - 1].conc, conc, 1e-9);

  // La altura importa: a igual área, juntar las fugas alarga la retención y a la misma cota la detiene.
  const near1m = run({ openings: [opening('a', 1), opening('b', 1.6)] });
  assert.ok((near1m.holdMin ?? 999) > run({}).holdMin!);
  const same = run({ openings: [opening('a', 1), opening('b', 1)] });
  assert.equal(same.holdMin, null);
  assert.match(explainDischarge(same, same.frames[0], base), /Casi no hay intercambio/);
  assert.equal(run({ openings: [] }).holdMin, null);

  // Más área, menos tiempo. Gas liviano: se invierten los sentidos y la frontera sube.
  assert.ok(run({ openings: [opening('baja', 0.05, 0.04), opening('alta', 2.95, 0.04)] }).holdMin! < run({}).holdMin!);
  const light = run({ relativeDensity: 0.5, initialConc: 0.4, minimumConc: 0.34 });
  assert.equal(light.heavy, false);
  assert.ok(light.frames[0].flows[0].flowM3h < 0 && light.frames[0].flows[1].flowM3h > 0);
  assert.ok(light.frames[light.frames.length - 1].interfaceM > 0);

  // Salas reales: todas simulan, y sellar nunca acorta la retención.
  for (const template of ROOM_TEMPLATES) {
    const ws = createWorkspaceFromTemplate(template.id);
    const metrics = computeRoomMetrics(ws.room, ws.racks, ws.features, ws.objects);
    const ftRes = computeFanTestResults(metrics, ws.environment, ws.fanTest, ws.gasAgent);
    const inputWith = (sealedIds: string[]) =>
      buildDischargeInput({ ...ws, metrics, ftRes, sealedIds });
    for (const mode of ['interface', 'mixed'] as const) {
      const sim = simulateDischarge(inputWith([]), mode);
      const open = sim.holdMin ?? Infinity;
      assert.ok(open > 0.5, `${template.id} ${mode}: ${open}`);
      for (const leak of ws.features.leaks) {
        const sealed = simulateDischarge(inputWith([leak.id]), mode).holdMin ?? Infinity;
        assert.ok(sealed >= open * 0.999, `${template.id} ${mode}: sellar ${leak.label}`);
      }
      assert.doesNotMatch(explainDischarge(sim, sim.frames[1], inputWith([])), /NaN|undefined/);
      for (const p of buildDischargePredictions(ws.features.leaks, inputWith, mode)) {
        assert.ok(p.options[p.correctIndex] && new Set(p.options).size === p.options.length);
        assert.doesNotMatch(p.question + p.explanation, /NaN|undefined|Infinity/);
      }
    }
  }
});

test('retención: usa la altura útil y descarta plenums de la capa que desciende', () => {
  const ws = createWorkspaceFromTemplate('mine-control-room');
  const hold = (features: typeof ws.features, height = ws.room.height, model: 'sharp' | 'wide' | 'continuous' = 'sharp') => {
    const metrics = computeRoomMetrics({ ...ws.room, height }, ws.racks, features, []);
    return {
      metrics,
      minutes: computeFanTestResults(metrics, ws.environment, { ...ws.fanTest, holdModel: model }, ws.gasAgent)
        .estimatedHoldTimeMin!,
    };
  };
  const withPlenum = (includePlenumVolume: boolean) => ({
    ...ws.features,
    raisedFloor: { ...ws.features.raisedFloor, includePlenumVolume },
  });
  const plain = {
    ...ws.features,
    raisedFloor: { ...ws.features.raisedFloor, enabled: false },
    falseCeiling: { ...ws.features.falseCeiling, enabled: false },
  };

  // Entre piso y cielo falsos hay 2,7 m: equivale a una sala simple de esa altura.
  for (const model of ['sharp', 'wide', 'continuous'] as const) {
    near(hold(withPlenum(false), 3.2, model).minutes, hold(plain, 2.7, model).minutes, 1e-6);
  }
  // Incluir el plenum suma agente, pero no alarga el descenso de la capa.
  assert.ok(hold(withPlenum(true)).metrics.netVolume > hold(withPlenum(false)).metrics.netVolume);
  near(hold(withPlenum(true)).minutes, hold(withPlenum(false)).minutes, 1e-6);
  // Una losa más alta sobre el mismo cielo falso no cambia la retención.
  near(hold(withPlenum(false), 4.5).minutes, hold(withPlenum(false), 3.2).minutes, 1e-6);

  const column = getGasColumn(hold(withPlenum(true)).metrics);
  near(column.heightM, 2.7, 1e-9);
  near(column.protectedHeightM, 2.5, 1e-9);
});

test('retención: interfase, mezcla y plano neutro coinciden con el balance numérico para cualquier reparto de fuga', () => {
  const ws = createWorkspaceFromTemplate('empty');
  const [H, Hp, V, n] = [3, 2.4, 150, 0.65];
  const base = computeRoomMetrics(ws.room, [], ws.features, []);
  const metrics = {
    ...base,
    usableHeight: H,
    effectiveProtectedHeight: Hp,
    netVolume: V,
    includedPlenumVolume: 0,
  };
  const rhoAir = computeAirProperties(ws.environment).airDensityKgM3;
  // Pesados y uno más liviano que el aire (sale por arriba).
  for (const [agent, k] of [['HFC-227ea', 80], ['IG-541', 80], ['IG-100', 2500]] as const) {
    const spec = getGasAgentSpec(agent);
    const ci = spec.typicalConcPct / 100;
    const hold = (F: number, bias = 0, model: 'sharp' | 'wide' | 'continuous' = 'sharp') =>
      computeHoldTimeEstimate(
        metrics,
        ws.environment,
        {
          ...ws.fanTest,
          holdModel: model,
          initialConcPct: ci * 100,
          minimumHoldConcPct: ci * 85,
          lowerLeakageFraction: F,
          holdBiasPressurePa: bias,
        },
        agent,
        k,
        n,
        'assumed-leak-profile'
      ).minutes!;
    for (const F of [0.5, 0.35, 0.2]) {
      const opening = (id: string, z: number, f: number) => ({
        id, label: id, z, areaCm2: 1, k: (k * f) / 3600,
      });
      const input: DischargeInput = {
        heightM: H,
        protectedHeightM: Hp,
        volumeM3: V,
        layerVolumeM3: V,
        rhoAir,
        relativeDensity: spec.relativeDensity,
        initialConc: ci,
        minimumConc: ci * 0.85,
        exponent: n,
        openings: [opening('piso', 0, F), opening('techo', H, 1 - F)],
      };
      const layered = simulateDischarge(input, 'interface');
      const numeric = layered.holdMin!;
      assert.ok(numeric > 1 && numeric < 200, `${agent} F=${F}: ${numeric}`);
      near(hold(F) / numeric, 1, 0.05);
      const mixed = simulateDischarge(input, 'mixed').holdMin!;
      near(hold(F, 0, 'continuous') / mixed, 1, 0.05);
      assert.ok(hold(F, 2, 'continuous') < hold(F, 0, 'continuous'));
      const plane = computeNeutralPlane(
        metrics,
        ws.environment,
        { ...ws.fanTest, initialConcPct: ci * 100, lowerLeakageFraction: F, holdBiasPressurePa: 0 },
        agent,
        n
      );
      const start = layered.frames[0];
      near(plane.heightM, start.neutralM!, 0.02);
      near(plane.lowerDeltaPPa, Math.abs(start.floorPa), 0.02);
      near(plane.upperDeltaPPa, Math.abs(start.ceilingPa), 0.02);
      assert.ok(hold(F, 0, 'wide') <= hold(F) + 1e-9);
      assert.ok(hold(F, 2) < hold(F), 'el bias acorta la retención');
    }
  }
});

test('ensayo guiado: cada falla deja su huella y corregirla recupera la curva real', () => {
  const ids = GUIDED_FAULTS.map((f) => f.id);
  for (const standard of ['nfpa2001', 'iso14520'] as const) {
    const fanTest = { ...createDefaultWorkspace().fanTest, standard };
    for (const exponent of [0.55, 0.65, 0.75]) {
      for (let i = 0; i < 60; i++) {
        const session = createGuidedSession({
          seed: i * 7919 + 13,
          roomName: 'Sala',
          standard,
          coefficientM3hPerPaN: 80,
          exponent,
          elaCm2: (80 * Math.pow(10, exponent)) / 3600 / (0.61 * Math.sqrt(20 / 1.2)) * 10000,
          solved: [],
        });
        const count = guidedPlan(standard).length;
        for (const id of ids) {
          const { analysis: a, readings } = analyzeGuided(session, fanTest, id, count);
          const base = baselineStats(guidedBaseline(session, id));
          const at = `${standard} n=${exponent} ${id} semilla ${session.seed}`;
          const area = a.averageEla10Cm2! / session.expectedElaCm2;
          const r2 = Math.min(a.pressurize!.rSquared, a.depressurize!.rSquared);
          const calm = base.max - base.min < 1 && Math.abs(base.mean) < 1;
          const agree = a.directionalDifferencePct!;
          assert.ok(readings.every((r) => r.source === 'simulated' && r.flowM3h > 0), at);
          if (id === 'wind') {
            assert.ok(base.max - base.min > 4 && r2 < 0.98, `${at}: ${r2}`);
          } else {
            assert.ok(r2 > 0.98, `${at}: R² ${r2}`);
          }
          if (id === 'hvac') {
            assert.ok(!a.baselinePass && base.max - base.min < 1 && agree > 20, `${at}: ${agree}`);
          } else if (id !== 'wind') {
            assert.ok(calm, at);
          }
          if (id === 'door') assert.ok(agree > 20, `${at}: ${agree}`);
          if (['none', 'damper', 'hose', 'ring'].includes(id)) assert.ok(agree < 10, `${at}: ${agree}`);
          if (id === 'damper') assert.ok(area > 1.5 && a.averageExponent! < exponent, `${at}: ${area}`);
          if (id === 'hose') {
            assert.ok(area > 1.3, `${at}: ${area}`);
            near(a.averageExponent!, exponent, 0.03);
          }
          if (id === 'ring') assert.ok(area < 0.65, `${at}: ${area}`);
          if (id === 'none') {
            assert.ok(a.usableCurve && Math.abs(area - 1) < 0.12, `${at}: ${area}`);
            near(a.averageExponent!, exponent, 0.03);
          }
        }
      }
    }
  }

  // Cada falla tiene una única revisión que la delata; sin falla, todas salen normales.
  for (const id of ids) {
    const found = GUIDED_CHECKS.filter((c) => checkFinding(c, id) === c.found).length;
    assert.equal(found, id === 'none' ? 0 : 1, id);
  }

  // Prefiere lo pendiente, no repite enseguida y con todo resuelto sigue entregando ensayos.
  const make = (seed: number, solved: typeof ids, previous?: (typeof ids)[number]) =>
    createGuidedSession({
      seed, solved, previous, roomName: 'Sala', standard: 'nfpa2001',
      coefficientM3hPerPaN: 80, exponent: 0.65, elaCm2: 200,
    }).faultId;
  const seen = new Set<string>();
  for (let seed = 0; seed < 200; seed++) {
    seen.add(make(seed, []));
    assert.equal(make(seed, ids.filter((id) => id !== 'door')), 'door');
    assert.notEqual(make(seed, ids, 'wind'), 'wind');
  }
  assert.equal(seen.size, ids.length);

  assert.deepEqual(parseGuidedProgress('["door","x",3]'), ['door']);
  assert.deepEqual(parseGuidedProgress('{mal'), []);
  assert.deepEqual(parseGuidedProgress(null), []);
});

test('puerta: se ajusta entre piso y cielo falso sin perder el alto configurado', () => {
  const ws = createDefaultWorkspace();
  const room = { ...ws.room, height: 3.2 };
  const door = { ...ws.door, height: 2.1 };
  const withLayers = (plenum: number | null, ceiling: number | null) => ({
    ...ws.features,
    raisedFloor: { enabled: plenum !== null, plenumHeight: plenum ?? 0.3, includePlenumVolume: false },
    falseCeiling: { enabled: ceiling !== null, height: ceiling ?? 2.7, includePlenumVolume: false },
  });

  const plain = fitDoorToRoom(door, room, withLayers(null, null));
  assert.deepEqual([plain.door, plain.floorY, plain.shortened], [door, 0, false]);

  const raised = fitDoorToRoom(door, room, withLayers(0.45, null));
  assert.deepEqual([raised.door.height, raised.floorY, raised.shortened], [2.1, 0.45, false]);

  const low = fitDoorToRoom(door, room, withLayers(0.3, 1.9));
  assert.deepEqual([low.door.height, low.floorY, low.shortened], [1.85, 0.3, true]);
  assert.equal(door.height, 2.1, 'no modifica lo configurado');

  for (const plenum of [null, 0.05, 0.6, 1.5]) {
    for (const ceiling of [null, 1.0, 1.7, 2.4, 9]) {
      for (const height of [2.2, 3.2, 5]) {
        const features = withLayers(plenum, ceiling);
        const fit = fitDoorToRoom(door, { ...room, height }, features);
        const summary = computeRoomFeatureSummary({ ...room, height }, features);
        assert.ok(fit.floorY + fit.door.height < summary.ceilingBottomY, `${plenum}/${ceiling}/${height}`);
        assert.ok(fit.door.height > 0.3);
      }
    }
  }
});

test('retos mineros: respuestas alcanzables, pistas útiles y avance saneado', () => {
  const mining = ROOM_TEMPLATES.filter((t) => t.group === 'mineria-cl').map((t) => t.id);
  assert.deepEqual([...CHALLENGE_ROOMS].sort(), [...mining].sort());
  const ids = new Set<string>();
  for (const room of CHALLENGE_ROOMS) {
    const { exercises } = getChallenge(room)!;
    assert.equal(exercises.length, EXERCISES_PER_ROOM, room);
    for (const e of exercises) {
      assert.ok(e.id.startsWith(`${room}:`) && !ids.has(e.id), e.id);
      ids.add(e.id);
      assert.doesNotMatch(JSON.stringify(e), /NaN|undefined|Infinity|null/, e.id);
      if (e.kind === 'number') {
        assert.ok(e.answer > 0 && e.tolerance > 0, e.id);
        // Lo que se lee en pantalla, ya redondeado, debe darse por bueno.
        assert.equal(checkNumber(e, Number(e.answer.toFixed(e.decimals))).correct, true, e.id);
        assert.equal(checkNumber(e, e.answer * 1.2).correct, false, e.id);
        assert.equal(checkNumber(e, 0).correct, false, e.id);
        for (const trap of e.traps) {
          const verdict = checkNumber(e, trap.value);
          assert.ok(!verdict.correct && verdict.hint === trap.hint, `${e.id}: ${trap.hint}`);
        }
      } else {
        assert.equal(new Set(e.options.map((o) => o.text)).size, e.options.length, e.id);
        assert.ok(e.options.every((o, i) => i === e.correctIndex || o.whyNot), e.id);
      }
    }
  }
  assert.equal(getChallenge('office'), null);

  // El reto de sellado debe tener un ganador claro según la simulación.
  for (const room of ['mine-ccm', 'mine-rectifier'] as const) {
    const ws = createWorkspaceFromTemplate(room);
    const metrics = computeRoomMetrics(ws.room, ws.racks, ws.features, ws.objects);
    const ftRes = computeFanTestResults(metrics, ws.environment, ws.fanTest, ws.gasAgent);
    const holds = ws.features.leaks.map(
      (l) =>
        simulateDischarge(buildDischargeInput({ ...ws, metrics, ftRes, sealedIds: [l.id] }), 'interface').holdMin ??
        Infinity
    );
    const [first, second] = [...holds].sort((a, b) => b - a);
    const seal = getChallenge(room)!.exercises.find((e) => e.id === `${room}:seal`)!;
    assert.ok(first > second * 1.05, room);
    assert.ok(seal.kind === 'choice' && holds[seal.correctIndex] === first, room);
  }

  assert.equal(parseAnswer(' 58,49 '), 58.49);
  assert.equal(parseAnswer('.5'), 0.5);
  for (const bad of ['', 'abc', '1.2.3', '1e3', ',']) assert.equal(parseAnswer(bad), null, bad);

  const progress = parseChallengeProgress(
    '{"mine-port:flow":"first","mine-port:wind":"seen","mine-port:density":"x","mine-ccm:seal":"tried","otra:cosa":"first"}'
  );
  assert.deepEqual(progress, {
    'mine-port:flow': 'first',
    'mine-port:wind': 'seen',
    'mine-ccm:seal': 'tried',
  });
  assert.equal(countSolved(progress, 'mine-ccm'), 0);
  assert.equal(countSolved(progress, 'mine-port'), 1);
  for (const bad of [null, '[]', '{mal', '3']) assert.deepEqual(parseChallengeProgress(bad), {});
});
