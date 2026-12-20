import React, { useEffect, useRef, useState } from 'react';
import {
  AppWindow,
  Building2,
  Database,
  Download,
  Droplets,
  Eye,
  Gauge,
  Grid3x3,
  Keyboard,
  Layers,
  LifeBuoy,
  Moon,
  Move,
  PanelBottom,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Thermometer,
  Upload,
  Wind,
} from 'lucide-react';
import { StorageBackend } from '../../db/rackvolDb';
import {
  AppPreferences,
  createDefaultDockMetrics,
  DOCK_METRIC_META,
  DockMetricId,
  RoomMetrics,
  WorkspaceState,
} from '../../types/rackvol';
import { fmtNum } from '../../utils/calculations';
import { copyToClipboard } from '../../utils/clipboard';
import {
  comboFromKeyboardEvent,
  findShortcutConflict,
  getShortcutKeys,
  isShortcutActive,
  setShortcutBinding,
  SHORTCUT_GROUP_LABELS,
  SHORTCUT_GROUPS_ALL,
  SHORTCUTS,
  ShortcutGroup,
} from '../../utils/shortcuts';
import { cn } from '../../utils/cn';
import { Modal } from '../Modal';

interface SettingsModalProps {
  open: boolean;
  preferences: AppPreferences;
  storageBackend: StorageBackend;
  state: WorkspaceState;
  metrics: RoomMetrics;
  onClose: () => void;
  onChangePreferences: (next: AppPreferences) => void;
  onResetWorkspace: () => void;
  onImportWorkspace: (raw: unknown) => void;
  onCopied: (label: string, value: string) => void;
}

type SettingsSection =
  | 'appearance'
  | 'dock'
  | 'placement'
  | 'help'
  | 'keyboard'
  | 'data';

const SECTIONS: {
  id: SettingsSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'appearance', label: 'Apariencia', icon: Eye },
  { id: 'dock', label: 'Panel inferior', icon: PanelBottom },
  { id: 'placement', label: 'Posicionamiento', icon: Move },
  { id: 'help', label: 'Ayuda', icon: LifeBuoy },
  { id: 'keyboard', label: 'Teclado', icon: Keyboard },
  { id: 'data', label: 'Datos', icon: Database },
];

const SHORTCUT_GROUPS: ShortcutGroup[] = SHORTCUT_GROUPS_ALL;

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  preferences,
  storageBackend,
  state,
  metrics,
  onClose,
  onChangePreferences,
  onResetWorkspace,
  onImportWorkspace,
  onCopied,
}) => {
  const isDark = preferences.theme === 'dark';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [section, setSection] = useState<SettingsSection>('appearance');
  const [capturingId, setCapturingId] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);

  // Captura de tecla para reasignar un atajo (fase de captura, antes del gestor global).
  useEffect(() => {
    if (!capturingId || !open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturingId(null);
        setCaptureError(null);
        return;
      }
      const combo = comboFromKeyboardEvent(e);
      if (!combo) return;
      const conflict = findShortcutConflict(
        capturingId,
        combo,
        preferences.keyboard.bindings
      );
      if (conflict) {
        setCaptureError(
          `La combinación «${combo}» ya está asignada a «${conflict.label}». Prueba otra o pulsa Esc para cancelar.`
        );
        return;
      }
      onChangePreferences({
        ...preferences,
        keyboard: {
          ...preferences.keyboard,
          bindings: setShortcutBinding(preferences.keyboard.bindings, capturingId, combo),
        },
      });
      setCapturingId(null);
      setCaptureError(null);
      onCopied(`Atajo reasignado a ${combo}`, 'configuración');
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturingId, open, preferences, onChangePreferences, onCopied]);

  useEffect(() => {
    if (!open) {
      setCapturingId(null);
      setCaptureError(null);
    }
  }, [open]);

  const updateKeyboard = (patch: Partial<AppPreferences['keyboard']>) => {
    onChangePreferences({
      ...preferences,
      keyboard: { ...preferences.keyboard, ...patch },
    });
  };

  const toggleShortcutGroup = (group: ShortcutGroup, enabled: boolean) => {
    const disabled = preferences.keyboard.disabledGroups;
    updateKeyboard({
      disabledGroups: enabled
        ? disabled.filter((g) => g !== group)
        : Array.from(new Set([...disabled, group])),
    });
  };

  const handleExportJson = async () => {
    const ok = await copyToClipboard(JSON.stringify({ ...state, metrics }, null, 2));
    if (ok) onCopied('JSON completo del proyecto', 'portapapeles');
  };

  const handleDownloadJson = () => {
    const payload = { ...state };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rackvol-${state.room.name.replace(/[^a-z0-9-_]+/gi, '_').slice(0, 32) || 'proyecto'}-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    if (file.size > 4_000_000) {
      setImportError('El archivo supera 4 MB; selecciona un proyecto RackVol válido.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== 'object' || !parsed.room || !Array.isArray(parsed.racks)) {
          throw new Error('Estructura no reconocida');
        }
        onImportWorkspace(parsed);
        onClose();
      } catch {
        setImportError('Archivo JSON no válido. Debe ser un proyecto exportado desde RackVol.');
      }
    };
    reader.onerror = () => setImportError('No se pudo leer el archivo.');
    reader.readAsText(file);
  };

  const setDockMetric = (id: DockMetricId, visible: boolean) => {
    onChangePreferences({
      ...preferences,
      dockMetrics: { ...preferences.dockMetrics, [id]: visible },
    });
  };

  const visibleDockCount = DOCK_METRIC_META.filter(
    (m) => preferences.dockMetrics[m.id]
  ).length;

  const projectSummary = `${fmtNum(state.room.width)}×${fmtNum(state.room.length)}×${fmtNum(state.room.height)} m · ${state.racks.length} racks · ${state.fanTest.readings.length} lecturas Q-P`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Configuración Visual y Datos"
      subtitle="Personaliza el visor 3D, el panel inferior, la ayuda, el teclado y las preferencias guardadas en IndexedDB"
      icon={<SlidersHorizontal className="w-4.5 h-4.5 text-slate-700 dark:text-sky-400" />}
      accentClass="bg-gradient-to-r from-slate-800 via-sky-600 to-indigo-600"
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-between w-full">
          <button
            type="button"
            onClick={() => {
              onResetWorkspace();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restablecer sala de ejemplo
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-400"
          >
            Cerrar
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Navegación por secciones */}
        <div
          role="tablist"
          aria-label="Secciones de configuración"
          className="flex items-center gap-1 overflow-x-auto rv-no-scrollbar p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700"
        >
          {SECTIONS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSection(item.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors',
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200 dark:ring-slate-700'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-900/50'
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* APARIENCIA */}
        {section === 'appearance' && (
          <div role="tabpanel" className="space-y-4">
            {/* Selector Claro / Oscuro */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Apariencia del estudio y visor 3D
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onChangePreferences({ ...preferences, theme: 'light' })}
                  className={cn(
                    'flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold transition-all',
                    !isDark
                      ? 'bg-sky-50 border-sky-500 text-sky-900 ring-1 ring-sky-500/40'
                      : 'bg-slate-800/40 border-slate-700 text-slate-300 hover:bg-slate-800'
                  )}
                >
                  <Sun className="w-4 h-4 text-amber-500" />
                  Modo claro
                </button>
                <button
                  type="button"
                  onClick={() => onChangePreferences({ ...preferences, theme: 'dark' })}
                  className={cn(
                    'flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold transition-all',
                    isDark
                      ? 'bg-slate-800 border-sky-500 text-sky-200 ring-1 ring-sky-500/40'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  )}
                >
                  <Moon className="w-4 h-4 text-sky-400" />
                  Modo oscuro
                </button>
              </div>
            </div>

            {/* Capas del visor 3D */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
              {[
                {
                  key: 'showAnnotations' as const,
                  label: 'Mostrar cotas, ejes X/Y/Z y etiquetas',
                  icon: Eye,
                  checked: preferences.showAnnotations,
                },
                {
                  key: 'showGrid' as const,
                  label: 'Mostrar grilla de referencia del piso',
                  icon: Grid3x3,
                  checked: preferences.showGrid,
                },
                {
                  key: 'showNozzles' as const,
                  label: 'Mostrar tubería y boquillas de gas',
                  icon: Wind,
                  checked: preferences.showNozzles,
                },
                {
                  key: 'showFalseCeiling' as const,
                  label: 'Mostrar cielo falso y plenum superior',
                  icon: Layers,
                  checked: preferences.showFalseCeiling,
                },
                {
                  key: 'showRaisedFloor' as const,
                  label: 'Mostrar piso falso y plenum inferior',
                  icon: Building2,
                  checked: preferences.showRaisedFloor,
                },
                {
                  key: 'showWindows' as const,
                  label: 'Mostrar ventanas en paredes',
                  icon: AppWindow,
                  checked: preferences.showWindows,
                },
                {
                  key: 'showLeaks' as const,
                  label: 'Mostrar marcadores de fugas',
                  icon: Droplets,
                  checked: preferences.showLeaks,
                },
                {
                  key: 'showHvac' as const,
                  label: 'Mostrar equipos de climatización (HVAC)',
                  icon: Thermometer,
                  checked: preferences.showHvac,
                },
                {
                  key: 'showPrv' as const,
                  label: 'Mostrar válvulas PRV',
                  icon: Gauge,
                  checked: preferences.showPrv,
                },
                {
                  key: 'showObjects' as const,
                  label: 'Mostrar mobiliario y equipos del recinto',
                  icon: Layers,
                  checked: preferences.showObjects,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <label
                    key={item.key}
                    className="flex items-center justify-between gap-3 cursor-pointer py-0.5"
                  >
                    <span className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                      <Icon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      {item.label}
                    </span>
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={(e) =>
                        onChangePreferences({
                          ...preferences,
                          [item.key]: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-sky-600 rounded"
                    />
                  </label>
                );
              })}

              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                Las capas de cielo/piso falso, ventanas, fugas, climatización, PRV y mobiliario
                permiten inspeccionar el recinto sin afectar a los cálculos de volumen. Ocultar
                una capa solo cambia su visibilidad en el visor.
              </p>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    Opacidad de paredes acristaladas
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {fmtNum(preferences.glassOpacityScale * 100, 0)}%
                  </span>
                </div>
                <input
                  type="range"
                  className="rv-range"
                  min={0.4}
                  max={1.8}
                  step={0.1}
                  value={preferences.glassOpacityScale}
                  onChange={(e) =>
                    onChangePreferences({
                      ...preferences,
                      glassOpacityScale: Number(e.target.value),
                    })
                  }
                />
              </div>
            </div>
          </div>
        )}

        {/* PANEL INFERIOR */}
        {section === 'dock' && (
          <div role="tabpanel" className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Datos visibles en el panel inferior
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  Elige qué métricas quieres ver en el dock. Los reportes y el JSON exportado siempre conservan todos los datos.
                </p>
              </div>
              <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                {visibleDockCount}/{DOCK_METRIC_META.length}
              </span>
            </div>

            {visibleDockCount === 0 && (
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200">
                <span>
                  Todas las métricas están ocultas: el panel inferior mostrará un aviso con acceso directo a esta configuración. El resumen colapsado sigue mostrando Volumen neto, H. protegida y HT estimado.
                </span>
              </div>
            )}

            {(['volume', 'environment'] as const).map((group) => (
              <div
                key={group}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {group === 'volume' ? 'Volumen y terrario' : 'Ambiente · Fan Test'}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DOCK_METRIC_META.filter((m) => m.group === group).map((m) => (
                    <label
                      key={m.id}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700 cursor-pointer hover:border-sky-400 dark:hover:border-sky-600 transition-colors"
                    >
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">
                        {m.label}
                      </span>
                      <input
                        type="checkbox"
                        checked={preferences.dockMetrics[m.id]}
                        onChange={(e) => setDockMetric(m.id, e.target.checked)}
                        className="w-4 h-4 accent-sky-600 rounded shrink-0"
                        aria-label={`Mostrar ${m.label} en el panel inferior`}
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangePreferences({
                    ...preferences,
                    dockMetrics: createDefaultDockMetrics(),
                  })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Mostrar todas las métricas
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangePreferences({
                    ...preferences,
                    dockMetrics: {
                      ...preferences.dockMetrics,
                      ...Object.fromEntries(
                        DOCK_METRIC_META.map((m) => [m.id, false])
                      ) as Record<DockMetricId, boolean>,
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Ocultar todas
              </button>
            </div>
          </div>
        )}

        {/* POSICIONAMIENTO */}
        {section === 'placement' && (
          <div role="tabpanel" className="space-y-3">
            <div>
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Ayudas de posicionamiento de racks
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Configura el imán a rejilla, las guías de alineación y el HUD de coordenadas. Mantén pulsada <kbd className="px-1 rounded bg-slate-200 dark:bg-slate-700 font-mono text-[9.5px]">Alt</kbd> mientras arrastras para desactivar el snap temporalmente.
              </p>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Activar ajuste a rejilla (snap)
                  <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    Redondea la posición al arrastrar según el paso elegido.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={preferences.placement.snapEnabled}
                  onChange={(e) =>
                    onChangePreferences({
                      ...preferences,
                      placement: { ...preferences.placement, snapEnabled: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-sky-600 rounded shrink-0"
                  aria-label="Activar ajuste a rejilla"
                />
              </label>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                  Paso de snap y nudge
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[0.05, 0.1, 0.25].map((step) => {
                    const active = Math.abs(preferences.placement.snapStepM - step) < 1e-6;
                    return (
                      <button
                        key={step}
                        type="button"
                        onClick={() =>
                          onChangePreferences({
                            ...preferences,
                            placement: { ...preferences.placement, snapStepM: step },
                          })
                        }
                        className={cn(
                          'h-8 rounded-lg text-[11px] font-mono font-semibold border transition-colors',
                          active
                            ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-500 text-sky-900 dark:text-sky-200 ring-1 ring-sky-500/30'
                            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        )}
                      >
                        {step.toFixed(2)} m
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                  Con un rack seleccionado, las flechas lo mueven un paso y <kbd className="px-1 rounded bg-slate-200 dark:bg-slate-700 font-mono text-[9.5px]">Shift</kbd> usa un paso grande de 0.25 m.
                </p>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Mostrar guías de alineación
                  <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    Centro de sala, paredes y centros/bordes de otros racks con imán suave.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={preferences.placement.showGuides}
                  onChange={(e) =>
                    onChangePreferences({
                      ...preferences,
                      placement: { ...preferences.placement, showGuides: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-sky-600 rounded shrink-0"
                  aria-label="Mostrar guías de alineación"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Mostrar HUD de coordenadas
                  <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    Muestra X, Z, rotación y aviso de bloqueo durante el arrastre o con un rack seleccionado.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={preferences.placement.showCoordsHud}
                  onChange={(e) =>
                    onChangePreferences({
                      ...preferences,
                      placement: { ...preferences.placement, showCoordsHud: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-sky-600 rounded shrink-0"
                  aria-label="Mostrar HUD de coordenadas"
                />
              </label>
            </div>
          </div>
        )}

        {/* AYUDA */}
        {section === 'help' && (
          <div role="tabpanel" className="space-y-3">
            <div className="p-3 rounded-xl bg-sky-50/80 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-800 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-900 dark:text-sky-200">
                <LifeBuoy className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                Ayuda de RackVol
              </div>
              <p className="text-[11px] leading-snug text-slate-700 dark:text-slate-300">
                El visor 3D se maneja con el ratón o gestos táctiles: arrastra para orbitar, rueda o pinza para hacer zoom, clic derecho o dos dedos para desplazar, y toca un rack para editarlo. Arrastra la pestaña del panel inferior para ocultarlo o mostrarlo.
              </p>
              <ul className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 list-disc pl-4 space-y-0.5">
                <li>Arrastra un rack sobre el piso para moverlo sin colisiones.</li>
                <li>Toca un rack para abrir su edición numérica.</li>
                <li>Usa los botones <span className="font-semibold">3D</span> y <span className="font-semibold">Planta</span> del visor para cambiar de vista.</li>
                <li>Pulsa <span className="font-semibold">Cotas</span> para mostrar u ocultar ejes y anotaciones.</li>
              </ul>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Mostrar tooltips en controles
                  <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    Muestra los textos de ayuda emergentes de la barra superior, el visor y el panel inferior.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={preferences.help.showTooltips}
                  onChange={(e) =>
                    onChangePreferences({
                      ...preferences,
                      help: { ...preferences.help, showTooltips: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-sky-600 rounded shrink-0"
                  aria-label="Mostrar tooltips en controles"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Mostrar pistas de atajos en el visor
                  <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    Muestra la línea breve con las teclas principales sobre el lienzo 3D.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={preferences.help.showShortcutHints}
                  onChange={(e) =>
                    onChangePreferences({
                      ...preferences,
                      help: { ...preferences.help, showShortcutHints: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-sky-600 rounded shrink-0"
                  aria-label="Mostrar pistas de atajos en el visor"
                />
              </label>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Mostrar ayuda inicial de atajos
                  <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    Al cerrar Configuración con esta opción activa se mostrará la tarjeta de bienvenida al proyecto.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={preferences.help.showWelcomeHelp}
                  onChange={(e) =>
                    onChangePreferences({
                      ...preferences,
                      help: { ...preferences.help, showWelcomeHelp: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-sky-600 rounded shrink-0"
                  aria-label="Mostrar ayuda inicial de atajos"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => setSection('keyboard')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 text-sky-800 dark:text-sky-200 hover:bg-sky-100/70 dark:hover:bg-sky-900/50"
            >
              <Keyboard className="w-3.5 h-3.5" />
              Ver todos los atajos
            </button>
          </div>
        )}

        {/* TECLADO */}
        {section === 'keyboard' && (
          <div role="tabpanel" className="space-y-3">
            <div>
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Atajos de teclado
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                Activa o desactiva grupos completos y reasigna la tecla principal de cada atajo. Los cambios se guardan en las preferencias del proyecto.
              </p>
            </div>
            <label className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer">
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Activar atajos globales de teclado
                <span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400">
                  Se ignoran al escribir en campos o cuando hay un modal abierto (salvo ? / F1 para la ayuda).
                </span>
              </span>
              <input
                type="checkbox"
                checked={preferences.keyboard.enabled}
                onChange={(e) => updateKeyboard({ enabled: e.target.checked })}
                className="w-4 h-4 accent-sky-600 rounded shrink-0"
                aria-label="Activar atajos globales de teclado"
              />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  updateKeyboard({ bindings: {}, disabledGroups: [] });
                  setCapturingId(null);
                  setCaptureError(null);
                  onCopied('Atajos restaurados por defecto', 'configuración');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar atajos por defecto
              </button>
              {capturingId && (
                <span className="text-[10.5px] font-semibold text-indigo-700 dark:text-indigo-300">
                  Pulsa la nueva combinación… (Esc para cancelar)
                </span>
              )}
            </div>
            {captureError && (
              <p
                role="alert"
                className="p-2 rounded-lg text-[10.5px] font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 leading-snug"
              >
                {captureError}
              </p>
            )}
            <div className="space-y-2.5 max-h-[44vh] overflow-y-auto rv-scroll pr-0.5">
              {SHORTCUT_GROUPS.map((group) => {
                const items = SHORTCUTS.filter((s) => s.group === group);
                if (items.length === 0) return null;
                const groupEnabled = !preferences.keyboard.disabledGroups.includes(group);
                return (
                  <div
                    key={group}
                    className={cn(
                      'p-2.5 rounded-xl border space-y-1.5 transition-opacity',
                      groupEnabled
                        ? 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                        : 'bg-slate-100/60 dark:bg-slate-800/30 border-slate-200/70 dark:border-slate-800 opacity-70'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {SHORTCUT_GROUP_LABELS[group]}
                      </div>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={groupEnabled}
                          onChange={(e) => {
                            toggleShortcutGroup(group, e.target.checked);
                            if (capturingId && items.some((s) => s.id === capturingId)) {
                              setCapturingId(null);
                              setCaptureError(null);
                            }
                          }}
                          className="w-3.5 h-3.5 accent-sky-600 rounded"
                          aria-label={`Activar grupo de atajos ${SHORTCUT_GROUP_LABELS[group]}`}
                        />
                        {groupEnabled ? 'Activo' : 'Desactivado'}
                      </label>
                    </div>
                    <div className="space-y-1.5">
                      {items.map((shortcut) => {
                        const active = isShortcutActive(shortcut.id);
                        const effectiveKeys = getShortcutKeys(shortcut.id, preferences.keyboard.bindings);
                        const customized = Boolean(preferences.keyboard.bindings[shortcut.id]);
                        const capturing = capturingId === shortcut.id;
                        return (
                          <div
                            key={shortcut.id}
                            className="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 sm:gap-2 py-0.5"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                                  {shortcut.label}
                                </span>
                                {!active && (
                                  <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold uppercase tracking-wide bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                                    Próximamente
                                  </span>
                                )}
                                {customized && (
                                  <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold uppercase tracking-wide bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300">
                                    Personalizado
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                                {shortcut.description}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1 shrink-0">
                              {effectiveKeys.map((key) => (
                                <kbd
                                  key={key}
                                  className="px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200 shadow-[0_1px_0_rgba(15,23,42,0.08)] whitespace-nowrap"
                                >
                                  {key}
                                </kbd>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  setCaptureError(null);
                                  setCapturingId(capturing ? null : shortcut.id);
                                }}
                                className={cn(
                                  'px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors',
                                  capturing
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                )}
                                aria-label={`Cambiar tecla de ${shortcut.label}`}
                              >
                                {capturing ? 'Capturando…' : 'Cambiar'}
                              </button>
                              {customized && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateKeyboard({
                                      bindings: setShortcutBinding(
                                        preferences.keyboard.bindings,
                                        shortcut.id,
                                        shortcut.keys[0] ?? ''
                                      ),
                                    });
                                    setCaptureError(null);
                                  }}
                                  className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-700"
                                  aria-label={`Restaurar tecla por defecto de ${shortcut.label}`}
                                >
                                  Restaurar
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug">
              Las combinaciones personalizadas se validan para evitar conflictos con otros atajos activos. Mantén Alt al arrastrar para desactivar el snap.
            </p>
          </div>
        )}

        {/* DATOS Y RESPALDO */}
        {section === 'data' && (
          <div role="tabpanel" className="space-y-3">
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 space-y-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <Database className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Persistencia activa:{' '}
                    {storageBackend === 'indexeddb'
                      ? 'IndexedDB'
                      : storageBackend === 'localstorage'
                        ? 'LocalStorage'
                        : 'Memoria'}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                    {state.room.name} · {projectSummary}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Copiar JSON
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar .json
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportError(null);
                    fileInputRef.current?.click();
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Importar .json
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={handleImportFile}
                  aria-label="Importar proyecto RackVol en JSON"
                />
              </div>
              <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-snug">
                El respaldo .json incluye sala, racks, puerta, preferencias, parámetros y lecturas Q-P. Importarlo reemplaza el proyecto actual y lo guarda en IndexedDB.
              </p>
              {importError && (
                <p className="text-[10.5px] font-semibold text-rose-700 dark:text-rose-300">
                  {importError}
                </p>
              )}
            </div>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug">
              Los proyectos de versiones anteriores de RackVol se migran automáticamente a la versión actual del esquema al importarlos.
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
};
