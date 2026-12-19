import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDefaultWorkspace,
  type FanTestReading,
  type WorkspaceState,
} from '../src/types/rackvol';
import { sanitizeWorkspace } from '../src/db/rackvolDb';
import { computeRoomMetrics } from '../src/utils/calculations';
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
} from '../src/utils/fantestic';
import { computeFanTestResults } from '../src/utils/physics';
import {
  adjustOpeningsToDoor,
  computeRoomFeatureSummary,
  windowOverlapsDoor,
} from '../src/utils/roomFeatures';
import {
  arrangeRacks,
  computePlacementGuides,
  resolveRackDragPosition,
  verifyNoCollisions,
} from '../src/utils/rackLayout';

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
    state.room,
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
