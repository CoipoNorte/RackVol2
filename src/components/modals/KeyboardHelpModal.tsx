import React from 'react';
import { Keyboard } from 'lucide-react';
import {
  getShortcutKeys,
  isShortcutActive,
  SHORTCUT_GROUP_LABELS,
  SHORTCUT_GROUPS_ALL,
  SHORTCUTS,
  ShortcutGroup,
} from '../../utils/shortcuts';
import { cn } from '../../utils/cn';
import { Modal } from '../Modal';

interface KeyboardHelpModalProps {
  open: boolean;
  bindings?: Record<string, string>;
  disabledGroups?: ShortcutGroup[];
  onClose: () => void;
}

export const KeyboardHelpModal: React.FC<KeyboardHelpModalProps> = ({
  open,
  bindings = {},
  disabledGroups = [],
  onClose,
}) => (
  <Modal
    open={open}
    onClose={onClose}
    title="Ayuda de teclado"
    subtitle="Atajos rápidos de RackVol · pulsa ? o F1 para abrir o cerrar esta ayuda"
    icon={<Keyboard className="w-4.5 h-4.5 text-indigo-600 dark:text-indigo-400" />}
    accentClass="bg-gradient-to-r from-indigo-600 via-sky-500 to-emerald-500"
    maxWidthClass="max-w-2xl"
    footer={
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug">
          R / Shift+R y las flechas solo actúan sobre un rack seleccionado. Mantén Alt al arrastrar para desactivar el snap. Los atajos se desactivan mientras escribes en un campo o hay una ventana abierta.
        </span>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-400 shrink-0"
        >
          Cerrar
        </button>
      </div>
    }
  >
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {SHORTCUT_GROUPS_ALL.map((group) => {
        const items = SHORTCUTS.filter((s) => s.group === group);
        if (items.length === 0) return null;
        const groupDisabled = disabledGroups.includes(group);
        return (
          <div
            key={group}
            className={cn(
              'p-2.5 rounded-xl border space-y-1.5',
              groupDisabled
                ? 'bg-slate-100/60 dark:bg-slate-800/30 border-slate-200/70 dark:border-slate-800 opacity-70'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
            )}
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <span>{SHORTCUT_GROUP_LABELS[group]}</span>
              {groupDisabled && (
                <span className="px-1.5 py-0.2 rounded-full text-[8.5px] font-bold bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                  Desactivado
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              {items.map((shortcut) => {
                const active = isShortcutActive(shortcut.id) && !groupDisabled;
                const keys = getShortcutKeys(shortcut.id, bindings);
                return (
                  <div key={shortcut.id} className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={cn(
                            'text-[11px] font-semibold',
                            active
                              ? 'text-slate-800 dark:text-slate-100'
                              : 'text-slate-500 dark:text-slate-400 line-through decoration-slate-400/60'
                          )}
                        >
                          {shortcut.label}
                        </span>
                        {!active && (
                          <span className="px-1.5 py-0.2 rounded-full text-[8.5px] font-bold uppercase tracking-wide bg-slate-200/80 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                            {groupDisabled ? 'Grupo desactivado' : 'Próximamente'}
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                        {shortcut.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {keys.map((key) => (
                        <kbd
                          key={key}
                          className="px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-200 shadow-[0_1px_0_rgba(15,23,42,0.08)] whitespace-nowrap"
                        >
                          {key}
                        </kbd>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  </Modal>
);
