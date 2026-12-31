import React from 'react';
import {
  AlertTriangle,
  ClipboardList,
  Copy,
  Download,
  FileJson,
  FileText,
  Table,
} from 'lucide-react';
import {
  AGENT_CATEGORY_META,
  getGasAgentSpec,
  INTEGRITY_STANDARD_META,
  ProjectMetadata,
  RoomMetrics,
  WALL_META,
  WorkspaceState,
} from '../../types/rackvol';
import { buildTextReport, buildTsvReport, fmtNum } from '../../utils/calculations';
import { copyToClipboard } from '../../utils/clipboard';
import {
  buildFanTesticFieldGuide,
  buildFanTesticFieldRows,
  buildFanTesticHandoff,
  buildFanTesticReadingsCsv,
  downloadTextFile,
} from '../../utils/fantestic';
import { computeFanTestResults } from '../../utils/physics';
import { computeVentingEstimate, solveMaxAllowableEla10 } from '../../utils/ventingModel';
import { computeRoomFeatureSummary, fitDoorToRoom } from '../../utils/roomFeatures';
import {
  buildTechnicalReportHtml,
  technicalReportFileName,
} from '../../utils/technicalReport';
import { CopyButton } from '../CopyButton';
import { Modal } from '../Modal';

interface SummaryModalProps {
  open: boolean;
  state: WorkspaceState;
  metrics: RoomMetrics;
  onClose: () => void;
  onCopied: (label: string, value: string) => void;
  onChangeProject: (next: ProjectMetadata) => void;
  onNotify?: (message: string) => void;
}

export const SummaryModal: React.FC<SummaryModalProps> = ({
  open,
  state,
  metrics,
  onClose,
  onCopied,
  onChangeProject,
  onNotify,
}) => {
  const { room, environment, racks, gasAgent, project, features } = state;
  const { door } = fitDoorToRoom(state.door, room, state.features);
  const objects = state.objects ?? [];
  const featureSummary = computeRoomFeatureSummary(room, features);
  const spec = getGasAgentSpec(gasAgent);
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
  const fantesticHandoff = buildFanTesticHandoff(state, metrics, ftRes);
  const fantesticFieldRows = buildFanTesticFieldRows(fantesticHandoff);
  const fantesticReadings = buildFanTesticReadingsCsv(state);
  const fileBase = `rackvol-fantestic-${room.name.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 32) || 'recinto'}-${new Date()
    .toISOString()
    .slice(0, 10)}`;

  const rows: Array<{ label: string; display: string; copy: string; highlight?: boolean }> = [
    {
      label: 'Agente limpio',
      display: `${gasAgent} · ${spec.note} (${AGENT_CATEGORY_META[spec.category].short})`,
      copy: gasAgent,
      highlight: true,
    },
    { label: 'Volumen neto', display: `${fmtNum(metrics.netVolume)} m³`, copy: fmtNum(metrics.netVolume), highlight: true },
    { label: 'Volumen bruto', display: `${fmtNum(metrics.grossVolume)} m³`, copy: fmtNum(metrics.grossVolume) },
    { label: 'Volumen ocupado por racks', display: `${fmtNum(metrics.racksVolume)} m³ (${racks.length} u)`, copy: fmtNum(metrics.racksVolume) },
    {
      label: 'Volumen ocupado por mobiliario/equipos',
      display: `${fmtNum(metrics.objectsVolume)} m³ (${objects.length} u)`,
      copy: fmtNum(metrics.objectsVolume),
    },
    {
      label: 'Mobiliario dentro de H. protegida',
      display: `${fmtNum(metrics.protectedObjectsVolume)} m³`,
      copy: fmtNum(metrics.protectedObjectsVolume),
    },
    {
      label: 'Volumen HVAC restado',
      display: `${fmtNum(metrics.hvacVolume)} m³ (${features.hvacUnits.length} equipo${features.hvacUnits.length === 1 ? '' : 's'})`,
      copy: fmtNum(metrics.hvacVolume),
    },
    { label: 'Área de planta', display: `${fmtNum(metrics.floorArea)} m²`, copy: fmtNum(metrics.floorArea) },
    { label: 'Perímetro', display: `${fmtNum(metrics.perimeter)} m`, copy: fmtNum(metrics.perimeter) },
    { label: 'Área envolvente total', display: `${fmtNum(metrics.envelopeArea)} m²`, copy: fmtNum(metrics.envelopeArea) },
    { label: 'Ancho (X)', display: `${fmtNum(room.width)} m`, copy: fmtNum(room.width) },
    { label: 'Largo (Z)', display: `${fmtNum(room.length)} m`, copy: fmtNum(room.length) },
    { label: 'Alto (Y)', display: `${fmtNum(room.height)} m`, copy: fmtNum(room.height) },
    { label: 'Altura protegida configurada', display: `${fmtNum(room.protectedHeight)} m`, copy: fmtNum(room.protectedHeight) },
    { label: 'Altura protegida efectiva', display: `${fmtNum(metrics.effectiveProtectedHeight)} m`, copy: fmtNum(metrics.effectiveProtectedHeight), highlight: true },
    { label: 'Piso terminado (Y)', display: `${fmtNum(metrics.finishedFloorY)} m`, copy: fmtNum(metrics.finishedFloorY) },
    { label: 'Cara inferior cielo falso (Y)', display: `${fmtNum(metrics.ceilingBottomY)} m`, copy: fmtNum(metrics.ceilingBottomY) },
    { label: 'Altura útil (piso terminado → cielo falso)', display: `${fmtNum(metrics.usableHeight)} m`, copy: fmtNum(metrics.usableHeight) },
    { label: 'Volumen útil de la sala', display: `${fmtNum(metrics.usableVolume)} m³`, copy: fmtNum(metrics.usableVolume) },
    { label: 'Plenum piso falso', display: `${fmtNum(metrics.raisedFloorPlenumVolume)} m³`, copy: fmtNum(metrics.raisedFloorPlenumVolume) },
    { label: 'Plenum cielo falso', display: `${fmtNum(metrics.ceilingPlenumVolume)} m³`, copy: fmtNum(metrics.ceilingPlenumVolume) },
    { label: 'Plenums incluidos en volumen', display: `${fmtNum(metrics.includedPlenumVolume)} m³`, copy: fmtNum(metrics.includedPlenumVolume) },
    { label: 'Volumen neto protegido', display: `${fmtNum(metrics.protectedNetVolume)} m³`, copy: fmtNum(metrics.protectedNetVolume) },
    {
      label: 'Ventanas configuradas',
      display: `${features.windows.length} · área ${fmtNum(featureSummary.windowArea)} m²`,
      copy: fmtNum(featureSummary.windowArea),
    },
    {
      label: 'Fugas inventariadas (inf. / sup.)',
      display: `${fmtNum(featureSummary.leakLowerAreaCm2, 1)} / ${fmtNum(featureSummary.leakUpperAreaCm2, 1)} cm² · total ${fmtNum(featureSummary.leakTotalAreaCm2, 1)} cm²`,
      copy: `${fmtNum(featureSummary.leakLowerAreaCm2, 1)}\t${fmtNum(featureSummary.leakUpperAreaCm2, 1)}`,
    },
    {
      label: 'F propuesto por inventario de fugas',
      display:
        featureSummary.leakLowerFraction === null
          ? '— (sin fugas)'
          : `${fmtNum(featureSummary.leakLowerFraction * 100, 1)} % (${fmtNum(featureSummary.leakLowerFraction, 2)})`,
      copy:
        featureSummary.leakLowerFraction === null
          ? '—'
          : fmtNum(featureSummary.leakLowerFraction, 2),
    },
    {
      label: 'Rack más alto',
      display: metrics.tallestRack
        ? `${metrics.tallestRack.label} · ${fmtNum(metrics.tallestRack.height)} m`
        : '—',
      copy: metrics.tallestRack ? fmtNum(metrics.tallestRack.height) : '0',
    },
    { label: 'Altura geológica', display: `${fmtNum(environment.elevationMsnm, 0)} msnm`, copy: fmtNum(environment.elevationMsnm, 0) },
    { label: 'Temperatura actual', display: `${fmtNum(environment.tempCurrent, 1)} °C`, copy: fmtNum(environment.tempCurrent, 1) },
    { label: 'Temperatura mediana anual', display: `${fmtNum(environment.tempMedian, 1)} °C`, copy: fmtNum(environment.tempMedian, 1) },
    { label: 'Humedad actual', display: `${fmtNum(environment.humidityCurrent, 1)} %`, copy: fmtNum(environment.humidityCurrent, 1) },
    { label: 'Humedad mediana anual', display: `${fmtNum(environment.humidityMedian, 1)} %`, copy: fmtNum(environment.humidityMedian, 1) },
    {
      label: 'Puerta Fan Test',
      display: `${WALL_META[door.wall].label} · ${fmtNum(door.width)}×${fmtNum(door.height)} m`,
      copy: `${WALL_META[door.wall].label} (${fmtNum(door.width)}x${fmtNum(door.height)} m)`,
    },
    {
      label: 'Protocolo de ensayo',
      display: INTEGRITY_STANDARD_META[state.fanTest.standard].label,
      copy: INTEGRITY_STANDARD_META[state.fanTest.standard].label,
    },
    {
      label: 'Baseline fan apagado',
      display: `${fmtNum(state.fanTest.testBaselinePressurePa, 1)} Pa`,
      copy: fmtNum(state.fanTest.testBaselinePressurePa, 1),
    },
    {
      label: 'Temperatura ensayo interior / exterior',
      display: `${fmtNum(state.fanTest.testInsideTempC, 1)} / ${fmtNum(state.fanTest.testOutsideTempC, 1)} °C`,
      copy: `${fmtNum(state.fanTest.testInsideTempC, 1)}\t${fmtNum(state.fanTest.testOutsideTempC, 1)}`,
    },
    {
      label: 'Puntos de curva Q-P',
      display: `${state.fanTest.readings.length} (${state.fanTest.readings.filter((r) => r.source === 'manual').length} manuales · ${state.fanTest.readings.filter((r) => r.source === 'simulated').length} demo)`,
      copy: String(state.fanTest.readings.length),
    },
    {
      label: 'Modelo de retención',
      display: `${state.fanTest.holdModel} · F=${fmtNum(state.fanTest.lowerLeakageFraction, 2)}`,
      copy: state.fanTest.holdModel,
    },
    {
      label: 'EqLA₁₀ / Máx. perm.',
      display: `${fmtNum(ftRes.elaCm2, 0)} / ${maxEla === null ? '—' : maxEla} cm²`,
      copy: fmtNum(ftRes.elaCm2, 1),
      highlight: true,
    },
    {
      label: 'Pico est. / PRV extra',
      display: `${fmtNum(venting.peakPressurePa, 0)} Pa · ${fmtNum(venting.additionalPrvCm2, 0)} cm²`,
      copy: fmtNum(venting.additionalPrvCm2, 0),
    },
    {
      label: 'EqLA₁₂₅ / EfLA₄',
      display: `${fmtNum(venting.eqLa125Cm2, 0)} / ${fmtNum(venting.efLa4Cm2, 0)} cm²`,
      copy: fmtNum(venting.eqLa125Cm2, 0),
    },
    {
      label: 'PRV instalada vs. requerida',
      display: `${features.prvs.length} u · ${fmtNum(metrics.prvInstalledAreaCm2, 0)} / ${fmtNum(venting.requiredVentArea125Cm2, 0)} cm² (${
        metrics.prvInstalledAreaCm2 >= venting.requiredVentArea125Cm2 ? 'superávit' : 'déficit'
      } ${fmtNum(Math.abs(metrics.prvInstalledAreaCm2 - venting.requiredVentArea125Cm2), 0)} cm²)`,
      copy: fmtNum(metrics.prvInstalledAreaCm2, 0),
    },
  ];

  const handleDownloadTechnicalReport = () => {
    const html = buildTechnicalReportHtml(state, metrics);
    downloadTextFile(
      technicalReportFileName(state),
      html,
      'text/html;charset=utf-8'
    );
    onNotify?.('Informe técnico HTML descargado (imprimible o guardable como PDF).');
  };

  const handleBulkCopy = async (kind: 'text' | 'tsv' | 'json') => {
    const content =
      kind === 'text'
        ? buildTextReport(state, metrics)
        : kind === 'tsv'
          ? buildTsvReport(state, metrics)
          : JSON.stringify({ ...state, metrics }, null, 2);
    const ok = await copyToClipboard(content);
    if (ok) {
      const name = kind === 'text' ? 'Resumen completo' : kind === 'tsv' ? 'Tabla TSV (Excel)' : 'JSON del proyecto';
      onCopied(name, 'portapapeles');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Ficha Fan Test · ${room.name}`}
      subtitle={`Agente ${gasAgent} (${AGENT_CATEGORY_META[spec.category].short}) · Copia valores limpios para software de integridad`}
      icon={<ClipboardList className="w-4.5 h-4.5 text-slate-700" />}
      accentClass="bg-gradient-to-r from-slate-900 via-sky-600 to-emerald-500"
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleBulkCopy('text')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-700 text-white"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar texto
            </button>
            <button
              type="button"
              onClick={() => handleBulkCopy('tsv')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-300"
            >
              <Table className="w-3.5 h-3.5" />
              Tabla (Excel)
            </button>
            <button
              type="button"
              onClick={() => handleBulkCopy('json')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200"
            >
              <FileJson className="w-3.5 h-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={handleDownloadTechnicalReport}
              title="Descarga un informe HTML autocontenido listo para imprimir o guardar como PDF"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-300 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-700"
            >
              <FileText className="w-3.5 h-3.5" />
              Informe HTML
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-200/70"
          >
            Cerrar
          </button>
        </>
      }
    >
      {metrics.featureWarnings.length > 0 && (
        <div className="mb-2.5 p-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 space-y-1">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            Advertencias de estructura del recinto
          </div>
          {metrics.featureWarnings.map((warning) => (
            <p key={warning}>• {warning}</p>
          ))}
        </div>
      )}

      {/* Traspaso a FanTestic Integrity: campos y lecturas manuales */}
      <div className="mb-2.5 p-3 rounded-xl bg-emerald-50/65 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2">
        <div>
          <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
            Traspaso a FanTestic Integrity
          </div>
          <p className="mt-0.5 text-[10.5px] text-emerald-900/80 dark:text-emerald-200/80 leading-snug">
            RackVol no genera archivos <span className="font-mono">.fxml</span> (su esquema lo valida
            solo FanTestic Integrity). Copia o descarga la guía de campos y las lecturas manuales
            para transcribirlas en FanTestic; las lecturas DEMO se excluyen.
          </p>
        </div>

        <div className="pt-0.5">
          <div className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
            Datos del proyecto para el traspaso
          </div>
          <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            <label className="text-[10px] text-emerald-900/85 dark:text-emerald-200/85 space-y-0.5">
              <span>Building description</span>
              <input
                type="text"
                value={project.buildingDescription}
                onChange={(e) => onChangeProject({ ...project, buildingDescription: e.target.value })}
                maxLength={160}
                placeholder="Edificio o área"
                className="w-full h-7 px-2 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
            <label className="text-[10px] text-emerald-900/85 dark:text-emerald-200/85 space-y-0.5">
              <span>Building Address</span>
              <input
                type="text"
                value={project.buildingAddress}
                onChange={(e) => onChangeProject({ ...project, buildingAddress: e.target.value })}
                maxLength={200}
                placeholder="Dirección del sitio"
                className="w-full h-7 px-2 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
            <label className="text-[10px] text-emerald-900/85 dark:text-emerald-200/85 space-y-0.5">
              <span>Customer details</span>
              <input
                type="text"
                value={project.customerDetails}
                onChange={(e) => onChangeProject({ ...project, customerDetails: e.target.value })}
                maxLength={160}
                placeholder="Cliente / contacto"
                className="w-full h-7 px-2 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
            <label className="text-[10px] text-emerald-900/85 dark:text-emerald-200/85 space-y-0.5">
              <span>Operador</span>
              <input
                type="text"
                value={project.operatorName}
                onChange={(e) => onChangeProject({ ...project, operatorName: e.target.value })}
                maxLength={120}
                placeholder="Nombre del operador"
                className="w-full h-7 px-2 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
            <label className="text-[10px] text-emerald-900/85 dark:text-emerald-200/85 space-y-0.5">
              <span>Fecha/hora del ensayo</span>
              <input
                type="datetime-local"
                value={project.testDateTime}
                onChange={(e) => onChangeProject({ ...project, testDateTime: e.target.value })}
                className="w-full h-7 px-2 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </label>
            <label className="text-[10px] text-emerald-900/85 dark:text-emerald-200/85 space-y-0.5">
              <span>Ubicación del operador</span>
              <select
                value={project.operatorLocation}
                onChange={(e) =>
                  onChangeProject({
                    ...project,
                    operatorLocation: e.target.value as ProjectMetadata['operatorLocation'],
                  })
                }
                className="w-full h-7 px-1.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <option value="">Confirmar en campo</option>
                <option value="inside">Dentro del recinto</option>
                <option value="outside">Fuera del recinto</option>
              </select>
            </label>
            <label className="text-[10px] text-emerald-900/85 dark:text-emerald-200/85 space-y-0.5">
              <span>Maximum flooded volume (base)</span>
              <select
                value={project.floodedVolumeBasis}
                onChange={(e) =>
                  onChangeProject({
                    ...project,
                    floodedVolumeBasis: e.target.value as ProjectMetadata['floodedVolumeBasis'],
                  })
                }
                className="w-full h-7 px-1.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <option value="protectedNet">Volumen neto protegido</option>
                <option value="net">Volumen neto total</option>
                <option value="gross">Volumen bruto total</option>
              </select>
            </label>
            <label className="text-[10px] text-emerald-900/85 dark:text-emerald-200/85 space-y-0.5">
              <span>Método de hold en FanTestic</span>
              <select
                value={project.fanTesticHoldCalculation}
                onChange={(e) =>
                  onChangeProject({
                    ...project,
                    fanTesticHoldCalculation: e.target.value as ProjectMetadata['fanTesticHoldCalculation'],
                  })
                }
                className="w-full h-7 px-1.5 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              >
                <option value="auto">Automático (según modelo de RackVol)</option>
                <option value="continuous">Continuous Mixing</option>
                <option value="descending">Descending Interface</option>
                <option value="extended">Extended Discharge</option>
              </select>
            </label>
          </div>
          <p className="mt-1 text-[9.5px] text-emerald-900/70 dark:text-emerald-200/70">
            Estos datos se guardan en el proyecto local y alimentan la guía, el JSON y la ficha.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={async () => {
              const ok = await copyToClipboard(buildFanTesticFieldGuide(fantesticHandoff));
              if (ok) onCopied('Guía de traspaso FanTestic', 'portapapeles');
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <Copy className="w-3.5 h-3.5" />
            Copiar guía FanTestic
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `${fileBase}-guia.txt`,
                buildFanTesticFieldGuide(fantesticHandoff),
                'text/plain;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
          >
            <Download className="w-3.5 h-3.5" />
            Guía .txt
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                `${fileBase}-campos.json`,
                JSON.stringify(fantesticHandoff, null, 2),
                'application/json;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
          >
            <FileJson className="w-3.5 h-3.5" />
            Campos .json
          </button>
          <button
            type="button"
            disabled={fantesticReadings.manualCount === 0}
            title={
              fantesticReadings.manualCount === 0
                ? 'Agrega lecturas manuales en el Ensayo Q-P para exportarlas a FanTestic'
                : `Exportar ${fantesticReadings.manualCount} lectura(s) manual(es) con signo FanTestic`
            }
            onClick={() =>
              downloadTextFile(
                `${fileBase}-lecturas.csv`,
                fantesticReadings.csv,
                'text/csv;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Table className="w-3.5 h-3.5" />
            Lecturas CSV ({fantesticReadings.manualCount} manuales)
          </button>
        </div>
        {fantesticReadings.excludedDemoCount > 0 && (
          <p className="text-[10px] text-amber-800 dark:text-amber-300">
            {fantesticReadings.excludedDemoCount} lectura(s) DEMO excluidas del traspaso; no son
            mediciones de campo.
          </p>
        )}
        <details className="text-[10.5px] text-emerald-900/85 dark:text-emerald-200/85">
          <summary className="cursor-pointer font-semibold select-none">
            Ver mapeo de campos ({fantesticFieldRows.length}) y protocolo sugerido
          </summary>
          <div className="mt-1.5 max-h-52 overflow-y-auto rv-scroll rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white/80 dark:bg-slate-900/70">
            <table className="w-full text-[10px]">
              <thead className="sticky top-0 bg-emerald-50 dark:bg-slate-800 text-left">
                <tr>
                  <th className="px-2 py-1 font-semibold">Sección</th>
                  <th className="px-2 py-1 font-semibold">Campo FanTestic</th>
                  <th className="px-2 py-1 font-semibold">Valor</th>
                </tr>
              </thead>
              <tbody>
                {fantesticFieldRows.map((row) => (
                  <tr
                    key={`${row.section}-${row.field}`}
                    className="border-t border-emerald-100 dark:border-slate-800"
                  >
                    <td className="px-2 py-1 align-top text-slate-500 dark:text-slate-400">
                      {row.section}
                    </td>
                    <td className="px-2 py-1 align-top text-slate-700 dark:text-slate-200">
                      {row.field}
                    </td>
                    <td className="px-2 py-1 align-top font-mono text-slate-900 dark:text-white">
                      {row.value}
                      {row.unit ? ` ${row.unit}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1.5 text-[10px] leading-snug">
            Protocolo sugerido: <strong>{fantesticHandoff.protocol.fanTesticProtocol}</strong> ·{' '}
            {fantesticHandoff.protocol.note}
          </p>
        </details>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {rows.map((r) => (
          <div
            key={r.label}
            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border ${
              r.highlight
                ? 'bg-sky-50/75 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800'
                : 'bg-slate-50/80 dark:bg-slate-800/70 border-slate-200/80 dark:border-slate-700'
            }`}
          >
            <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">{r.label}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                {r.display}
              </span>
              <CopyButton value={r.copy} label={r.label} onCopied={onCopied} className="w-6 h-6" />
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
};
