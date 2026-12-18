import React, { useRef, useState } from 'react';
import {
  Database,
  Download,
  Eye,
  Grid3x3,
  Moon,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Upload,
  Wind,
} from 'lucide-react';
import { StorageBackend } from '../../db/rackvolDb';
import { AppPreferences, RoomMetrics, WorkspaceState } from '../../types/rackvol';
import { fmtNum } from '../../utils/calculations';
import { copyToClipboard } from '../../utils/clipboard';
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

  const projectSummary = `${fmtNum(state.room.width)}×${fmtNum(state.room.length)}×${fmtNum(state.room.height)} m · ${state.racks.length} racks · ${state.fanTest.readings.length} lecturas Q-P`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Configuración Visual y Datos"
      subtitle="Personaliza el visor 3D, el modo oscuro y las preferencias guardadas en IndexedDB"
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
      <div className="space-y-4">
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

        {/* Estado de persistencia y proyecto JSON */}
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
      </div>
    </Modal>
  );
};
