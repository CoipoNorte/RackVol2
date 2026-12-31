import React, { useRef, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  FlaskConical,
  Gauge,
  Info,
  Layers,
  SlidersHorizontal,
  Wind,
} from 'lucide-react';
import { TrainingScenario } from '../../data/trainingData';
import {
  AirflowMode,
  DoorConfig,
  EnvironmentConfig,
  FanTestConfig,
  GasAgent,
  RackItem,
  RoomConfig,
  RoomFeaturesConfig,
  RoomMetrics,
  RoomObject,
} from '../../types/rackvol';
import { cn } from '../../utils/cn';
import { analyzeFanTestReadings } from '../../utils/fanTestAnalysis';
import { computeAirProperties, computeFanTestResults } from '../../utils/physics';
import { LabDirection, PressureLabState } from '../../utils/pressureLab';
import { Modal } from '../Modal';
import { AgentsTab } from '../simulator/AgentsTab';
import { RoomTemplateId } from '../../data/roomTemplates';
import { GuidedSession } from '../../utils/guidedTest';
import { computeHoldTimeEstimate } from '../../utils/holdTimeModel';
import { DischargeTab } from '../simulator/DischargeTab';
import { FlowAndHoldTab } from '../simulator/FlowAndHoldTab';
import { LearnTab } from '../simulator/LearnTab';
import { PreTestTab } from '../simulator/PreTestTab';
import { PressureLabTab } from '../simulator/PressureLabTab';
import { ReadingsTab } from '../simulator/ReadingsTab';

export type SimulatorTab = 'pressure' | 'discharge' | 'fantest' | 'readings' | 'pretest' | 'agents' | 'learn';

const SIMULATOR_TABS = [
  { id: 'pressure' as const, label: 'Presiones', mobileLabel: 'Presión', icon: Wind },
  { id: 'discharge' as const, label: 'Descarga', mobileLabel: 'Gas', icon: Layers },
  { id: 'fantest' as const, label: 'Aire y PRV', mobileLabel: 'Aire', icon: Gauge },
  { id: 'readings' as const, label: 'Ensayo Q-P', mobileLabel: 'Ensayo', icon: SlidersHorizontal },
  { id: 'pretest' as const, label: 'Pre-ensayo', mobileLabel: 'Pre', icon: ClipboardList },
  { id: 'agents' as const, label: 'Agentes', mobileLabel: 'Agentes', icon: FlaskConical },
  { id: 'learn' as const, label: 'Aprender', mobileLabel: 'Aula', icon: BookOpen },
];

interface SimulatorModalProps {
  open: boolean;
  initialTab: SimulatorTab;
  room: RoomConfig;
  environment: EnvironmentConfig;
  metrics: RoomMetrics;
  features: RoomFeaturesConfig;
  gasAgent: GasAgent;
  fanTest: FanTestConfig;
  airflowMode: AirflowMode;
  door: DoorConfig;
  racks: RackItem[];
  objects: RoomObject[];
  lab: PressureLabState;
  onChangeLab: (patch: Partial<PressureLabState>) => void;
  onShowLab3D: (direction: LabDirection) => void;
  onClose: () => void;
  onChangeFanTest: (next: FanTestConfig) => void;
  onChangeAgent: (agent: GasAgent) => void;
  onLoadScenario: (scenario: TrainingScenario) => void;
  onOpenTemplate: (id: RoomTemplateId) => void;
  onSetAirflowMode: (mode: AirflowMode) => void;
  onStartGas: () => void;
  onCopied: (label: string, value: string) => void;
}

export const SimulatorModal: React.FC<SimulatorModalProps> = ({
  open,
  initialTab,
  room,
  environment,
  metrics,
  features,
  gasAgent,
  fanTest,
  airflowMode,
  door,
  racks,
  objects,
  lab,
  onChangeLab,
  onShowLab3D,
  onClose,
  onChangeFanTest,
  onChangeAgent,
  onLoadScenario,
  onOpenTemplate,
  onSetAirflowMode,
  onStartGas,
  onCopied,
}) => {
  const [tab, setTab] = useState<SimulatorTab>(initialTab);
  // Vive aquí para no perder el ensayo al cambiar de pestaña o cerrar la ventana
  const [guidedSession, setGuidedSession] = useState<GuidedSession | null>(null);
  // El reto elegido se conserva mientras se buscan datos en otras pantallas
  const [challengeId, setChallengeId] = useState<RoomTemplateId | null>(null);
  const [prevOpen, setPrevOpen] = useState(open);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setTab(initialTab);
  }

  const air = computeAirProperties(environment);
  const ftRes = computeFanTestResults(metrics, environment, fanTest, gasAgent);
  const testAnalysis = analyzeFanTestReadings(fanTest);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') {
      return;
    }
    event.preventDefault();
    const count = SIMULATOR_TABS.length;
    let nextIndex = index;
    if (event.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count;
    else if (event.key === 'ArrowRight') nextIndex = (index + 1) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else nextIndex = count - 1;
    setTab(SIMULATOR_TABS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  };

  const handleLoadScenario = (scenario: TrainingScenario) => {
    onLoadScenario(scenario);
    // Abrir directamente la pestaña donde se observa mejor el fenómeno del caso
    if (scenario.id === 'high-baseline' || scenario.id === 'asymmetry-damper') {
      setTab('readings');
    } else if (scenario.id === 'high-altitude') {
      setTab('agents');
    } else {
      setTab('fantest');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        tab === 'pressure'
          ? 'Laboratorio de Presiones'
          : tab === 'discharge'
          ? 'Después de la Descarga'
          : tab === 'fantest'
          ? 'Laboratorio de Flujo, Retención y PRV'
          : tab === 'readings'
            ? 'Protocolo y Curva Q-P (FanTestic)'
            : tab === 'pretest'
              ? 'Pre-ensayo y Escenarios Comparables'
              : tab === 'agents'
                ? 'Agentes Limpios y Dimensionamiento'
                : 'Academia Práctica'
      }
      subtitle="Simulación educativa de integridad de envolvente, gases inertes y halocarbonos"
      icon={
        tab === 'pressure' ? (
          <Wind className="w-4.5 h-4.5 text-sky-600 dark:text-sky-400" />
        ) : tab === 'discharge' ? (
          <Layers className="w-4.5 h-4.5 text-amber-600 dark:text-amber-400" />
        ) : tab === 'fantest' ? (
          <Gauge className="w-4.5 h-4.5 text-teal-600 dark:text-teal-400" />
        ) : tab === 'readings' ? (
          <SlidersHorizontal className="w-4.5 h-4.5 text-sky-600 dark:text-sky-400" />
        ) : tab === 'pretest' ? (
          <ClipboardList className="w-4.5 h-4.5 text-indigo-600 dark:text-indigo-400" />
        ) : tab === 'agents' ? (
          <FlaskConical className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <BookOpen className="w-4.5 h-4.5 text-orange-600 dark:text-orange-400" />
        )
      }
      accentClass="bg-gradient-to-r from-cyan-500 via-purple-500 to-emerald-500"
      maxWidthClass="max-w-4xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <span className="text-[10.5px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
            <Info className="w-3.5 h-3.5 shrink-0" />
            Herramienta educativa y de pre-diseño. Validar resultados finales en FanTestic Integrity / NFPA 2001 / ISO 14520.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-400"
          >
            Listo
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Navegación por pestañas (teclado: flechas, Inicio/Fin) */}
        <div
          role="tablist"
          aria-label="Secciones del simulador"
          className="grid grid-cols-7 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80"
        >
          {SIMULATOR_TABS.map((t, index) => {
            const Icon = t.icon;
            const selected = tab === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                id={`sim-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`sim-tabpanel-${t.id}`}
                aria-label={t.label}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={cn(
                  'min-w-0 inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 py-1.5 sm:py-2 px-0.5 sm:px-1 rounded-lg text-[9px] sm:text-xs font-semibold transition-all',
                  'focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60',
                  selected
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="sm:hidden max-w-full truncate">{t.mobileLabel}</span>
                <span className="hidden sm:inline truncate">{t.label}</span>
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`sim-tabpanel-${tab}`}
          aria-labelledby={`sim-tab-${tab}`}
          tabIndex={-1}
          className="focus:outline-none"
        >

        {tab === 'pressure' && (
          <PressureLabTab
            room={room}
            door={door}
            environment={environment}
            metrics={metrics}
            features={features}
            gasAgent={gasAgent}
            fanTest={fanTest}
            ftRes={ftRes}
            lab={lab}
            onChangeLab={onChangeLab}
            onShow3D={onShowLab3D}
          />
        )}

        {tab === 'discharge' && (
          <DischargeTab
            room={room}
            environment={environment}
            metrics={metrics}
            features={features}
            racks={racks}
            objects={objects}
            gasAgent={gasAgent}
            fanTest={fanTest}
            ftRes={ftRes}
            lab={lab}
            onChangeLab={onChangeLab}
          />
        )}

        {tab === 'fantest' && (
          <FlowAndHoldTab
            environment={environment}
            metrics={metrics}
            gasAgent={gasAgent}
            fanTest={fanTest}
            airflowMode={airflowMode}
            air={air}
            ftRes={ftRes}
            onChangeFanTest={onChangeFanTest}
            onSetAirflowMode={onSetAirflowMode}
            onStartGas={onStartGas}
            onClose={onClose}
            onCopied={onCopied}
          />
        )}

        {tab === 'readings' && (
          <ReadingsTab
            fanTest={fanTest}
            testAnalysis={testAnalysis}
            effectiveElaCm2={ftRes.elaCm2}
            effectiveK1={ftRes.flowCoefficientM3hPerPaN}
            effectiveN={ftRes.leakExponent}
            onChangeFanTest={onChangeFanTest}
            onCopied={onCopied}
          />
        )}

        {tab === 'pretest' && (
          <PreTestTab
            room={room}
            environment={environment}
            metrics={metrics}
            gasAgent={gasAgent}
            fanTest={fanTest}
            features={features}
            onCopied={onCopied}
          />
        )}

        {tab === 'agents' && (
          <AgentsTab
            environment={environment}
            metrics={metrics}
            gasAgent={gasAgent}
            fanTest={fanTest}
            onChangeAgent={onChangeAgent}
            onChangeFanTest={onChangeFanTest}
            onCopied={onCopied}
          />
        )}

        {tab === 'learn' && (
          <LearnTab
            onLoadScenario={handleLoadScenario}
            challenges={{
              currentRoomName: room.name,
              selected: challengeId,
              onSelect: setChallengeId,
              onOpenRoom: onOpenTemplate,
            }}
            guided={{
              roomName: room.name,
              fanTest,
              ftRes,
              session: guidedSession,
              onChangeSession: setGuidedSession,
              estimateHold: (k, n) =>
                computeHoldTimeEstimate(metrics, environment, fanTest, gasAgent, k, n, 'simulated-curve')
                  .minutes,
            }}
          />
        )}
        </div>
      </div>
    </Modal>
  );
};
