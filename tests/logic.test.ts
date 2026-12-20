import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDefaultPreferences,
  createDefaultWorkspace,
  type FanTestReading,
  type WorkspaceState,
} from '../src/types/rackvol';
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
