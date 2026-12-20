import React from 'react';
import { Keyboard, Move, Sparkles } from 'lucide-react';
import { getShortcutKeys, SHORTCUTS } from '../../utils/shortcuts';
import { Modal } from '../Modal';

interface WelcomeHelpModalProps {
  open: boolean;
  bindings: Record<string, string>;
  onDismiss: () => void;
  onOpenShortcuts: () => void;
}

const QUICK_IDS = [
  'rotateCW',
  'nudgeUp',
  'duplicateRack',
  'undo',
  'viewTop',
  'toggleHelp',
];

export const WelcomeHelpModal: React.FC<WelcomeHelpModalProps> = ({
  open,
  bindings,
  onDismiss,
  onOpenShortcuts,
}) => {
  const quick = QUICK_IDS.map((id) => SHORTCUTS.find((s) => s.id === id)).filter(
    (s): s is (typeof SHORTCUTS)[number] => Boolean(s)
  );

  return (
    <Modal
      open={open}
      onClose={onDismiss}
      title="Bienvenida a RackVol"
      subtitle="Atajos rápidos para empezar a trabajar con el recinto y los racks"
      icon={<Sparkles className="w-4.5 h-4.5 text-indigo-600 dark:text-indigo-400" />}
      accentClass="bg-gradient-to-r from-indigo-600 via-sky-500 to-emerald-500"
      maxWidthClass="max-w-lg"
      footer={
        <>
          <button
            type="button"
            onClick={onOpenShortcuts}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Keyboard className="w-3.5 h-3.5" />
            Ver todos los atajos
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700"
          >
            Empezar
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          Arrastra los racks sobre el piso para distribuirlos sin colisiones, usa los controles del
          visor para cambiar entre 3D y planta, y abre la ficha para copiar reportes o descargar el
          informe técnico. Los resultados de retención y sobrepresión son estimaciones educativas de
          pre-diseño: no sustituyen FanTestic Integrity ni la revisión del AHJ.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {quick.map((s) => (
            <div
              key={s.id}
              className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
            >
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                {s.label}
              </span>
              <span className="flex items-center gap-1 shrink-0">
                {getShortcutKeys(s.id, bindings).map((key) => (
                  <kbd
                    key={key}
                    className="px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    {key}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
        <p className="flex items-start gap-1.5 text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug">
          <Move className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          Puedes desactivar esta tarjeta o ajustar las pistas visuales en Configuración → Ayuda.
        </p>
      </div>
    </Modal>
  );
};
