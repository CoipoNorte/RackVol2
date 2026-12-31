import {
  AGENT_CATEGORY_META,
  getGasAgentSpec,
  INTEGRITY_STANDARD_META,
  WALL_META,
  WorkspaceState,
  RoomMetrics,
} from '../types/rackvol';
import { OBJECT_CATEGORY_META } from '../data/objectCatalog';
import {
  buildTextReport,
  computeRoomMetrics,
  fmtNum,
} from './calculations';
import { computeObjectDisplacedVolume } from './objectGeometry';
import { computeRoomFeatureSummary, fitDoorToRoom } from './roomFeatures';
import { computeFanTestResults } from './physics';
import { computeVentingEstimate, solveMaxAllowableEla10 } from './ventingModel';
import { buildPreTestAssessment, preTestInputFromState } from './preTest';

function escapeHtml(value: unknown): string {
  const s = String(value ?? '');
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function row(label: string, value: string): string {
  return `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`;
}

function table(headers: string[], rows: string[][]): string {
  if (rows.length === 0) return '<p class="muted">Sin elementos registrados.</p>';
  const head = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const body = rows
    .map((cells) => `<tr>${cells.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
    .join('');
  return `<table class="grid"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

const HVAC_KIND_LABELS: Record<string, string> = {
  split: 'Split',
  cassette: 'Casete',
  precision: 'Precisión',
  'in-row': 'In-row',
  other: 'Otro',
};

const HVAC_MOUNT_LABELS: Record<string, string> = {
  floor: 'Piso',
  ceiling: 'Cielo',
  wall: 'Pared',
};

const STYLE = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0; padding: 24px; color: #0f172a; background: #f1f5f9;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
  font-size: 12.5px; line-height: 1.45;
}
.page { max-width: 980px; margin: 0 auto; background: #fff; padding: 28px 32px; border: 1px solid #cbd5e1; border-radius: 12px; }
header { border-bottom: 3px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; }
h1 { margin: 0 0 4px; font-size: 22px; letter-spacing: -0.01em; }
h2 { margin: 22px 0 8px; font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: #0f172a; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
h3 { margin: 14px 0 6px; font-size: 12.5px; }
p { margin: 6px 0; }
.muted { color: #64748b; }
.small { font-size: 11px; }
.warning { background: #fff7ed; border: 1px solid #fdba74; color: #7c2d12; padding: 10px 12px; border-radius: 8px; margin: 10px 0; }
.info { background: #eff6ff; border: 1px solid #93c5fd; color: #1e3a8a; padding: 10px 12px; border-radius: 8px; margin: 10px 0; }
table { width: 100%; border-collapse: collapse; margin: 8px 0; }
table.kv th { text-align: left; width: 44%; padding: 5px 8px; color: #475569; font-weight: 600; vertical-align: top; background: #f8fafc; border-bottom: 1px solid #e2e8f0; }
table.kv td { padding: 5px 8px; border-bottom: 1px solid #e2e8f0; font-variant-numeric: tabular-nums; }
table.grid th, table.grid td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; vertical-align: top; }
table.grid th { background: #f1f5f9; font-weight: 700; }
pre { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; font-size: 10.5px; line-height: 1.4; white-space: pre-wrap; word-break: break-word; }
.actions { position: sticky; top: 0; display: flex; justify-content: flex-end; padding: 0 0 8px; }
button.print { background: #0f172a; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-weight: 700; font-size: 12px; cursor: pointer; }
footer { margin-top: 22px; padding-top: 10px; border-top: 1px solid #cbd5e1; color: #64748b; font-size: 10.5px; }
@media print {
  body { background: #fff; padding: 0; }
  .page { border: 0; border-radius: 0; padding: 0; max-width: none; }
  .actions { display: none; }
  h2 { page-break-after: avoid; }
  table, pre { page-break-inside: auto; }
  tr { page-break-inside: avoid; }
}
`;

export function technicalReportFileName(state: WorkspaceState, now = new Date()): string {
  const safe = sanitizeFilePart(state.room.name) || 'recinto';
  const date = Number.isFinite(now.getTime())
    ? now.toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  return `rackvol-informe-tecnico-${safe}-${date}.html`;
}

function sanitizeFilePart(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

/**
 * Genera un informe técnico HTML autocontenido (sin recursos externos), listo para
 * descargar, imprimir o guardar como PDF desde el navegador. Mantiene el carácter
 * educativo/screening y nunca emite un resultado PASS/FAIL certificado.
 */
export function buildTechnicalReportHtml(
  state: WorkspaceState,
  providedMetrics?: RoomMetrics,
  now = new Date()
): string {
  const { room, environment, racks, gasAgent, project, features, fanTest } = state;
  const { door } = fitDoorToRoom(state.door, room, state.features);
  const objects = state.objects ?? [];
  const metrics = providedMetrics ?? computeRoomMetrics(room, racks, features, objects);
  const featureSummary = computeRoomFeatureSummary(room, features);
  const spec = getGasAgentSpec(gasAgent);
  const ftRes = computeFanTestResults(metrics, environment, fanTest, gasAgent);
  const venting = computeVentingEstimate(
    metrics,
    environment,
    fanTest,
    gasAgent,
    ftRes.flowCoefficientM3hPerPaN,
    ftRes.leakExponent
  );
  const maxEla = solveMaxAllowableEla10(
    metrics,
    environment,
    fanTest,
    gasAgent,
    ftRes.leakExponent,
    fanTest.holdModel
  );
  const preTest = buildPreTestAssessment(preTestInputFromState(state, metrics));
  const generatedAt = now.toLocaleString('es', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  const manualCount = fanTest.readings.filter((r) => r.source === 'manual').length;
  const demoCount = fanTest.readings.filter((r) => r.source === 'simulated').length;

  const installedPrv = metrics.prvInstalledAreaCm2;
  const prvDelta = installedPrv - venting.requiredVentArea125Cm2;
  const prvComparison =
    installedPrv <= 0
      ? 'Sin PRV configuradas'
      : prvDelta >= 0
        ? `Superávit de referencia ${fmtNum(prvDelta, 0)} cm²`
        : `Déficit de referencia ${fmtNum(Math.abs(prvDelta), 0)} cm²`;

  const keyRows = [
    row('Recinto', `${room.name} · ${fmtNum(room.width)} × ${fmtNum(room.length)} × ${fmtNum(room.height)} m`),
    row('Agente de referencia', `${gasAgent} · ${spec.note} · ${AGENT_CATEGORY_META[spec.category].short} · GWP ${spec.gwp} · ODP ${spec.odp}`),
    row('Volumen bruto', `${fmtNum(metrics.grossVolume)} m³`),
    row('Volumen ocupado por racks', `${fmtNum(metrics.racksVolume)} m³ (${racks.length} u)`),
    row('Volumen HVAC restado', `${fmtNum(metrics.hvacVolume)} m³ (${features.hvacUnits.length} equipo${features.hvacUnits.length === 1 ? '' : 's'})`),
    row('Volumen mobiliario/equipos', `${fmtNum(metrics.objectsVolume)} m³ (${objects.length} u) · ${fmtNum(metrics.protectedObjectsVolume)} m³ dentro de la altura protegida`),
    row('Volumen neto', `${fmtNum(metrics.netVolume)} m³`),
    row('Volumen neto protegido', `${fmtNum(metrics.protectedNetVolume)} m³`),
    row('Altura protegida efectiva', `${fmtNum(metrics.effectiveProtectedHeight)} m`),
    row('Altura útil (piso terminado → cielo falso)', `${fmtNum(metrics.usableHeight)} m`),
    row('Volumen útil de la sala', `${fmtNum(metrics.usableVolume)} m³`),
    row('Plenums incluidos en volumen', `${fmtNum(metrics.includedPlenumVolume)} m³`),
    row('Área de planta / envolvente', `${fmtNum(metrics.floorArea)} m² / ${fmtNum(metrics.envelopeArea)} m²`),
    row('Protocolo Fan Test', INTEGRITY_STANDARD_META[fanTest.standard].label),
    row('Modelo de retención', `${fanTest.holdModel} · F=${fmtNum(fanTest.lowerLeakageFraction, 2)}`),
    row('Concentración inicial / umbral hold', `${fmtNum(fanTest.initialConcPct, 2)} % / ${fmtNum(fanTest.minimumHoldConcPct, 2)} %`),
    row('Curva Q = k₁·ΔPⁿ', `k₁=${fmtNum(ftRes.flowCoefficientM3hPerPaN, 2)} (m³/h)/Paⁿ · n=${fmtNum(ftRes.leakExponent, 3)} · fuente: ${ftRes.dataSource}`),
    row('EqLA₁₀ / EqLA₁₂₅ / EfLA₄', `${fmtNum(ftRes.elaCm2, 1)} / ${fmtNum(venting.eqLa125Cm2, 0)} / ${fmtNum(venting.efLa4Cm2, 0)} cm²`),
    row('Hold Time estimado', `${ftRes.estimatedHoldTimeMin === null ? '—' : `${fmtNum(ftRes.estimatedHoldTimeMin, 1)} min`} · Máx. EqLA₁₀ permisible: ${maxEla === null ? '—' : `${maxEla} cm²`}`),
    row('Lecturas Q-P', `${fanTest.readings.length} totales · ${manualCount} manuales · ${demoCount} DEMO excluidas del traspaso`),
    row('Screening de sobrepresión (PRV)', `Pico estimado ${fmtNum(venting.peakPressurePa, 0)} Pa vs. límite ${fmtNum(venting.enclosureLimitPa, 0)} Pa`),
    row('Área mínima requerida (125 Pa)', `${fmtNum(venting.requiredVentArea125Cm2, 0)} cm² · PRV adicional estimada ${fmtNum(venting.additionalPrvCm2, 0)} cm²`),
    row('PRV instalada en el recinto', `${features.prvs.length} grupo(s) · ${fmtNum(installedPrv, 0)} cm² · ${prvComparison}`),
    ...(fanTest.bclaCm2 !== null ? [row('BCLA registrado', `${fmtNum(fanTest.bclaCm2, 1)} cm²`)] : []),
  ].join('');

  const structureRows = [
    row(
      'Cielo falso',
      features.falseCeiling.enabled
        ? `Activado · cara inferior Y=${fmtNum(metrics.ceilingBottomY)} m · plenum ${fmtNum(metrics.ceilingPlenumVolume)} m³ (${features.falseCeiling.includePlenumVolume ? 'incluido' : 'no incluido'})`
        : 'Desactivado'
    ),
    row(
      'Piso falso',
      features.raisedFloor.enabled
        ? `Activado · piso terminado Y=${fmtNum(metrics.finishedFloorY)} m · plenum ${fmtNum(metrics.raisedFloorPlenumVolume)} m³ (${features.raisedFloor.includePlenumVolume ? 'incluido' : 'no incluido'})`
        : 'Desactivado'
    ),
  ].join('');

  const windowRows = features.windows.map((w) => [
    w.label,
    WALL_META[w.wall].label,
    `${fmtNum(w.offset)} m`,
    `${fmtNum(w.width)} × ${fmtNum(w.height)} m`,
    `${fmtNum(w.sillHeight)} m`,
  ]);

  const leakRows = features.leaks.map((l) => [
    l.label,
    l.surface === 'wall'
      ? `Pared ${l.wall ? WALL_META[l.wall].label : '—'}`
      : l.surface === 'ceiling'
        ? 'Techo'
        : 'Piso',
    l.surface === 'wall'
      ? `Δ ${fmtNum(l.offset)} m · h ${fmtNum(l.height)} m`
      : `ΔX ${fmtNum(l.offset)} m`,
    `${fmtNum(l.areaCm2, 1)} cm²`,
    l.side === 'lower' ? 'Inferior' : 'Superior',
    l.notes || '—',
  ]);

  const hvacRows = features.hvacUnits.map((u) => [
    u.label,
    HVAC_KIND_LABELS[u.kind] ?? u.kind,
    HVAC_MOUNT_LABELS[u.mount] ?? u.mount,
    `${fmtNum(u.width)} × ${fmtNum(u.depth)} × ${fmtNum(u.height)} m`,
    `X ${fmtNum(u.x)} m · Z ${fmtNum(u.z)} m${u.mount === 'wall' ? ` · h ${fmtNum(u.mountHeight)} m` : ''} · ${Math.round(u.rotation)}°`,
    u.subtractVolume ? 'Sí' : 'No',
  ]);

  const prvRows = features.prvs.map((p) => [
    p.label,
    p.mount === 'wall'
      ? `Pared ${p.wall ? WALL_META[p.wall].label : '—'} · Δ ${fmtNum(p.offset)} m · h ${fmtNum(p.height)} m`
      : `Techo · ΔX ${fmtNum(p.offset)} m`,
    `${p.count} × ${fmtNum(p.areaCm2, 1)} cm²`,
    `${fmtNum(p.areaCm2 * Math.max(0, Math.floor(p.count)), 1)} cm²`,
    `${fmtNum(p.openPressurePa, 0)} Pa`,
  ]);

  const rackRows = racks.map((r) => [
    r.label,
    `${fmtNum(r.width)} × ${fmtNum(r.depth)} × ${fmtNum(r.height)} m`,
    `${fmtNum(r.width * r.depth * r.height, 3)} m³`,
    `X ${fmtNum(r.x)} m · Z ${fmtNum(r.z)} m · ${Math.round(r.rotation)}°`,
  ]);

  const objectRows = objects.map((o) => [
    o.label,
    OBJECT_CATEGORY_META[o.category]?.short ?? o.category,
    o.presetId,
    `${fmtNum(o.width)} × ${fmtNum(o.depth)} × ${fmtNum(o.height)} m`,
    `${fmtNum(computeObjectDisplacedVolume(o), 3)} m³ (${o.volumeMode})`,
    `X ${fmtNum(o.x)} m · Z ${fmtNum(o.z)} m · base Y ${fmtNum(o.elevation)} m · ${Math.round(o.rotation)}° · ${o.footprint}`,
  ]);

  const objectsByCategory = objects.reduce<Record<string, { count: number; volume: number }>>(
    (acc, o) => {
      const key = o.category;
      const entry = acc[key] ?? { count: 0, volume: 0 };
      entry.count += 1;
      entry.volume += computeObjectDisplacedVolume(o);
      acc[key] = entry;
      return acc;
    },
    {}
  );
  const categorySummary = Object.entries(objectsByCategory)
    .map(([category, data]) => {
      const label = OBJECT_CATEGORY_META[category as keyof typeof OBJECT_CATEGORY_META]?.short ?? category;
      return `${label}: ${data.count} u · ${fmtNum(data.volume, 2)} m³`;
    })
    .join(' · ');

  const readingRows = fanTest.readings.map((r) => [
    r.source === 'simulated' ? 'DEMO' : 'MANUAL',
    r.direction === 'pressurize' ? 'Presurización +' : 'Despresurización −',
    fmtNum(r.inducedPressurePa, 2),
    fmtNum(r.flowM3h, 2),
  ]);

  const preTestScenarioRows = preTest.scenarios.map((sc) => [
    sc.label,
    `${fmtNum(sc.ela10Cm2, 1)} cm²`,
    `${fmtNum(sc.k1, 2)} / n=${fmtNum(sc.exponent, 3)}`,
    sc.holdTimeMin === null ? '—' : `${fmtNum(sc.holdTimeMin, 1)} min`,
    `${fmtNum(sc.venting.peakPressurePa, 0)} / ${fmtNum(sc.venting.enclosureLimitPa, 0)} Pa`,
    `${fmtNum(sc.installedPrvAreaCm2, 0)} / ${fmtNum(sc.venting.requiredVentArea125Cm2, 0)} cm²`,
    `${sc.feasibilityLabel} · ${sc.summary}`,
  ]);

  const preTestCheckRows = preTest.checklist.map((item) => [
    item.group === 'preparacion'
      ? 'Preparación'
      : item.group === 'medicion'
        ? 'Medición'
        : 'Riesgo',
    item.label,
    item.status === 'ok'
      ? 'OK'
      : item.status === 'warn'
        ? 'Aviso'
        : item.status === 'fail'
          ? 'Revisar'
          : 'Pendiente',
    item.detail,
  ]);

  const preTestPlanHtml = `<ol class="small">${preTest.measurementPlan
    .map((step) => `<li>${escapeHtml(step)}</li>`)
    .join('')}</ol>`;

  const projectRows = [
    row('Building description', project.buildingDescription || '—'),
    row('Building Address', project.buildingAddress || '—'),
    row('Customer details', project.customerDetails || '—'),
    row('Operador', project.operatorName || '—'),
    row('Fecha/hora del ensayo', project.testDateTime || '—'),
    row('Ubicación del operador', project.operatorLocation || '—'),
    row('Base de volumen inundado', project.floodedVolumeBasis),
    row('Cálculo de hold en FanTestic', project.fanTesticHoldCalculation),
  ].join('');

  const warningsHtml =
    metrics.featureWarnings.length > 0
      ? `<div class="warning"><strong>Advertencias de estructura del recinto</strong><ul>${metrics.featureWarnings
          .map((w) => `<li>${escapeHtml(w)}</li>`)
          .join('')}</ul></div>`
      : '';

  const textAppendix = buildTextReport(state, metrics);

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Informe técnico RackVol · ${escapeHtml(room.name)}</title>
<style>${STYLE}</style>
</head>
<body>
<div class="page">
  <div class="actions"><button class="print" type="button" onclick="window.print()">Imprimir / Guardar PDF</button></div>
  <header>
    <div>
      <h1>Informe técnico de pre-diseño · ${escapeHtml(room.name)}</h1>
      <div class="muted small">Agente de referencia: ${escapeHtml(gasAgent)} (${escapeHtml(spec.note)}) · Generado: ${escapeHtml(generatedAt)}</div>
    </div>
    <div class="small muted" style="text-align:right">RackVol2<br/>Volumen, retención y screening PRV</div>
  </header>

  <div class="warning">
    <strong>Aviso de alcance:</strong> este informe es una estimación educativa y de pre-diseño.
    Los resultados de Hold Time, plano neutro, sobrepresión pico y PRV son <em>screening</em>;
    no son un resultado PASS/FAIL certificado ni sustituyen FanTestic Integrity, los listados
    UL/FM ni la aprobación de la autoridad competente (AHJ). No se fabrica ningún archivo <code>.fxml</code>.
  </div>
  ${warningsHtml}

  <h2>1. Resumen de métricas</h2>
  <table class="kv"><tbody>${keyRows}</tbody></table>

  <h2>2. Estructura y elementos del recinto</h2>
  <table class="kv"><tbody>${structureRows}</tbody></table>

  <h3>Ventanas (${features.windows.length})</h3>
  ${table(['Etiqueta', 'Pared', 'Posición', 'Dimensiones', 'Antepecho'], windowRows)}

  <h3>Fugas inventariadas (${features.leaks.length})</h3>
  <p class="small muted">Totales: inferior ${fmtNum(featureSummary.leakLowerAreaCm2, 1)} cm² · superior ${fmtNum(featureSummary.leakUpperAreaCm2, 1)} cm² · total ${fmtNum(featureSummary.leakTotalAreaCm2, 1)} cm² · F propuesto ${
    featureSummary.leakLowerFraction === null
      ? '—'
      : fmtNum(featureSummary.leakLowerFraction, 2)
  }. El inventario no reemplaza EqLA₁₀ ni BCLA del ensayo.</p>
  ${table(['Etiqueta', 'Superficie', 'Ubicación', 'Área', 'Zona', 'Notas'], leakRows)}

  <h3>Climatización HVAC (${features.hvacUnits.length})</h3>
  ${table(['Etiqueta', 'Tipo', 'Montaje', 'Dimensiones', 'Posición', 'Resta volumen'], hvacRows)}

  <h3>PRV / alivio (${features.prvs.length})</h3>
  <p class="small muted">Área instalada: ${fmtNum(installedPrv, 1)} cm² · área mínima requerida (screening): ${fmtNum(venting.requiredVentArea125Cm2, 0)} cm² · ${escapeHtml(prvComparison)}. Verificar área efectiva del fabricante y aprobación del AHJ.</p>
  ${table(['Etiqueta', 'Ubicación', 'Configuración', 'Área total', 'Apertura'], prvRows)}

  <h2>3. Inventario de racks (${racks.length})</h2>
  ${table(['Etiqueta', 'Dimensiones', 'Volumen', 'Posición'], rackRows)}

  <h2>4. Mobiliario y equipos del recinto (${objects.length})</h2>
  <p class="small muted">Volumen desplazado total: ${fmtNum(metrics.objectsVolume, 2)} m³ · dentro de la altura protegida: ${fmtNum(metrics.protectedObjectsVolume, 2)} m³. ${
    categorySummary ? `Resumen por categoría: ${escapeHtml(categorySummary)}.` : 'Sin objetos registrados.'
  } Los volúmenes de mobiliario son estimaciones editables y no sustituyen una medición en sitio.</p>
  ${table(['Etiqueta', 'Categoría', 'Preset', 'Dimensiones', 'Volumen', 'Posición / huella'], objectRows)}

  <h2>5. Ensayo Fan Test y parámetros ambientales</h2>
  <table class="kv"><tbody>
    ${row('Puerta', `${WALL_META[door.wall].label} · ${fmtNum(door.width)} × ${fmtNum(door.height)} m · desplazamiento ${fmtNum(door.offset)} m`)}
    ${row('Baseline con fan apagado', `${fmtNum(fanTest.testBaselinePressurePa, 1)} Pa`)}
    ${row('Temperatura de ensayo', `interior ${fmtNum(fanTest.testInsideTempC, 1)} °C · exterior ${fmtNum(fanTest.testOutsideTempC, 1)} °C`)}
    ${row('Perfil de fuga', `${fanTest.leakProfile}${fanTest.leakProfile === 'custom' ? ` (${fmtNum(fanTest.customElaCm2, 0)} cm² supuesto)` : ' (supuesto, no medido)'}`)}
    ${row('Altura geológica / humedad / temperatura ambiente', `${fmtNum(environment.elevationMsnm, 0)} msnm · ${fmtNum(environment.humidityCurrent, 1)} % HR · ${fmtNum(environment.tempCurrent, 1)} °C`)}
  </tbody></table>
  <h3>Lecturas Q-P (${fanTest.readings.length})</h3>
  <p class="small muted">Las lecturas DEMO (${demoCount}) se muestran etiquetadas y se excluyen del traspaso a FanTestic; solo las lecturas manuales (${manualCount}) son candidatas al traspaso.</p>
  ${table(['Fuente', 'Dirección', 'ΔP (Pa)', 'Caudal (m³/h)'], readingRows)}

  <h2>6. Pre-ensayo y escenarios comparables (screening)</h2>
  <div class="info">
    <strong>Lectura de screening:</strong> esta sección compara escenarios A/B/C y una curva esperada
    con banda de incertidumbre educativa. No es un resultado PASS/FAIL certificado ni sustituye la
    medición en sitio, FanTestic Integrity ni la aprobación del AHJ.
  </div>
  <table class="kv"><tbody>
    ${row('Origen de la curva', `${preTest.dataSourceLabel} · banda de incertidumbre ±${Math.round(preTest.uncertaintyPct * 100)} %`)}
    ${row('Curva base Q = k₁·ΔPⁿ', `k₁=${fmtNum(preTest.k1, 2)} (m³/h)/Paⁿ · n=${fmtNum(preTest.exponent, 3)} · EqLA₁₀=${fmtNum(preTest.baseEla10Cm2, 1)} cm²`)}
    ${row('Protocolo y objetivos', `${preTest.protocolLabel} · ${preTest.targetPressuresPa.join(' / ')} Pa (+ y −)`)}
    ${row('Meta de retención', `${fmtNum(preTest.requiredHoldTimeMin, 1)} min · límite estructural ${fmtNum(preTest.enclosureLimitPa, 0)} Pa`)}
    ${row('Checklist', `${preTest.checklistSummary.ok} ok · ${preTest.checklistSummary.warn} avisos · ${preTest.checklistSummary.fail} por revisar · ${preTest.checklistSummary.pending} pendientes de campo`)}
  </tbody></table>
  <h3>Escenarios comparables A/B/C</h3>
  ${table(['Escenario', 'EqLA₁₀', 'k₁ / n', 'Hold estimado', 'Pico / límite', 'PRV instalada / requerida', 'Viabilidad de screening'], preTestScenarioRows)}
  <h3>Checklist de preparación y riesgos</h3>
  ${table(['Grupo', 'Ítem', 'Estado', 'Detalle'], preTestCheckRows)}
  <h3>Riesgos y puntos de atención</h3>
  ${
    preTest.risks.length === 0
      ? '<p class="muted">Sin riesgos destacados con los datos actuales.</p>'
      : `<ul class="small">${preTest.risks.map((risk) => `<li>${escapeHtml(risk)}</li>`).join('')}</ul>`
  }
  <h3>Plan de medición en sitio</h3>
  ${preTestPlanHtml}
  <p class="small muted">${escapeHtml(preTest.disclaimer)}</p>

  <h2>7. Metadatos del proyecto</h2>
  <table class="kv"><tbody>${projectRows}</tbody></table>

  <h2>Anexo · Reporte textual completo</h2>
  <pre>${escapeHtml(textAppendix)}</pre>

  <footer>
    Generado por RackVol2 el ${escapeHtml(generatedAt)}. Documento de apoyo de pre-diseño; revise los
    cálculos y validaciones con FanTestic Integrity, el fabricante del agente y el AHJ antes de
    cualquier decisión de ingeniería.
  </footer>
</div>
</body>
</html>`;
}
