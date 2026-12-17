import React from 'react';
import { ClipboardList, Copy, FileJson, Table } from 'lucide-react';
import {
  AGENT_CATEGORY_META,
  getGasAgentSpec,
  INTEGRITY_STANDARD_META,
  RoomMetrics,
  WALL_META,
  WorkspaceState,
} from '../../types/rackvol';
import { buildTextReport, buildTsvReport, fmtNum } from '../../utils/calculations';
import { copyToClipboard } from '../../utils/clipboard';
import { computeFanTestResults } from '../../utils/physics';
import { computeVentingEstimate, solveMaxAllowableEla10 } from '../../utils/ventingModel';
import { CopyButton } from '../CopyButton';
import { Modal } from '../Modal';

interface SummaryModalProps {
  open: boolean;
  state: WorkspaceState;
  metrics: RoomMetrics;
  onClose: () => void;
  onCopied: (label: string, value: string) => void;
}

export const SummaryModal: React.FC<SummaryModalProps> = ({
  open,
  state,
  metrics,
  onClose,
  onCopied,
}) => {
  const { room, environment, door, racks, gasAgent } = state;
  const spec = getGasAgentSpec(gasAgent);
  const ftRes = computeFanTestResults(room, metrics, environment, state.fanTest, gasAgent);
  const maxEla = solveMaxAllowableEla10(
    room,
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
    { label: 'Área de planta', display: `${fmtNum(metrics.floorArea)} m²`, copy: fmtNum(metrics.floorArea) },
    { label: 'Perímetro', display: `${fmtNum(metrics.perimeter)} m`, copy: fmtNum(metrics.perimeter) },
    { label: 'Área envolvente total', display: `${fmtNum(metrics.envelopeArea)} m²`, copy: fmtNum(metrics.envelopeArea) },
    { label: 'Ancho (X)', display: `${fmtNum(room.width)} m`, copy: fmtNum(room.width) },
    { label: 'Largo (Z)', display: `${fmtNum(room.length)} m`, copy: fmtNum(room.length) },
    { label: 'Alto (Y)', display: `${fmtNum(room.height)} m`, copy: fmtNum(room.height) },
    { label: 'Altura protegida', display: `${fmtNum(room.protectedHeight)} m`, copy: fmtNum(room.protectedHeight), highlight: true },
    { label: 'Volumen neto protegido', display: `${fmtNum(metrics.protectedNetVolume)} m³`, copy: fmtNum(metrics.protectedNetVolume) },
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
  ];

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
