import { useEffect, useRef } from 'react';
import { ShortcutGroup } from '../utils/shortcuts';
import { comboFromKeyboardEvent, resolveShortcutIdFromCombo } from '../utils/shortcuts';

export interface GlobalShortcutHandlers {
  /** Preferencia del usuario: atajos de teclado activados. */
  enabled: boolean;
  /** Hay una ventana modal abierta (bloquea atajos globales). */
  modalOpen: boolean;
  /** La ventana abierta es la ayuda de teclado (permite alternarla con ? / F1). */
  helpOpen: boolean;
  /** Remapeos del usuario (id → combinación principal). */
  bindings: Record<string, string>;
  /** Grupos de atajos desactivados. */
  disabledGroups: ShortcutGroup[];
  selectedRackId: string | null;
  selectedObjectId: string | null;
  rackIds: string[];
  objectIds: string[];
  onRotate: (deltaDeg: number) => void;
  onSelectRack: (rackId: string | null) => void;
  onSelectObject: (objectId: string | null) => void;
  onEditSelected: () => void;
  onDuplicateSelected: () => void;
  onNudge: (dx: number, dz: number, large: boolean) => void;
  onCenterView: () => void;
  onView: (preset: 'iso' | 'top') => void;
  onToggleAnnotations: () => void;
  onZoom: (distanceFactor: number) => void;
  onToggleGas: () => void;
  onAirflow: (mode: 'pressurize' | 'depressurize') => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleHelp: () => void;
}

function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      'button, a, [role="button"], [role="tab"], [role="toolbar"], input, textarea, select'
    )
  );
}

/**
 * Gestor central de atajos globales de teclado.
 * Resuelve cada evento contra el catálogo + remapeos del usuario (`bindings`),
 * respeta grupos desactivados y bloquea atajos mientras hay modales o campos de texto.
 */
export function useGlobalShortcuts(handlers: GlobalShortcutHandlers): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const h = handlersRef.current;
      if (!h.enabled) return;
      if (isTextEntryTarget(e.target)) return;

      const combo = comboFromKeyboardEvent(e);
      if (!combo) return;

      let id = resolveShortcutIdFromCombo(combo, h.bindings, h.disabledGroups);
      // Shift+flecha mantiene el nudge grande aunque no exista binding "Shift+↑".
      if (!id && e.shiftKey && combo.startsWith('Shift+')) {
        const baseId = resolveShortcutIdFromCombo(
          combo.slice('Shift+'.length),
          h.bindings,
          h.disabledGroups
        );
        if (baseId && baseId.startsWith('nudge')) id = baseId;
      }
      if (!id) return;

      // La ayuda de teclado se puede abrir/cerrar con ? o F1.
      if (id === 'toggleHelp') {
        if (!h.modalOpen || h.helpOpen) {
          e.preventDefault();
          if (!e.repeat) h.onToggleHelp();
        }
        return;
      }

      if (h.modalOpen) return;

      // Teclas nativas en botones/enlaces no se interceptan.
      if (
        (e.key === 'Enter' || e.key === 'Tab' || e.key === ' ') &&
        isInteractiveTarget(e.target)
      ) {
        return;
      }

      const hasSelection = Boolean(h.selectedRackId || h.selectedObjectId);
      switch (id) {
        case 'rotateCW':
          if (!hasSelection) return;
          e.preventDefault();
          h.onRotate(90);
          return;
        case 'rotateCCW':
          if (!hasSelection) return;
          e.preventDefault();
          h.onRotate(-90);
          return;
        case 'nextRack':
        case 'prevRack': {
          // Si hay un objeto seleccionado, Tab recorre el mobiliario; si no, los racks.
          const cyclingObjects = Boolean(h.selectedObjectId && !h.selectedRackId);
          const ids = cyclingObjects ? h.objectIds : h.rackIds;
          if (ids.length === 0) return;
          e.preventDefault();
          const current = cyclingObjects ? h.selectedObjectId : h.selectedRackId;
          const idx = current ? ids.indexOf(current) : -1;
          const forward = id === 'nextRack';
          const nextIdx = forward
            ? idx < 0 || idx >= ids.length - 1
              ? 0
              : idx + 1
            : idx <= 0
              ? ids.length - 1
              : idx - 1;
          if (cyclingObjects) h.onSelectObject(ids[nextIdx]);
          else h.onSelectRack(ids[nextIdx]);
          return;
        }
        case 'editRack':
          if (!hasSelection || e.repeat) return;
          e.preventDefault();
          h.onEditSelected();
          return;
        case 'duplicateRack':
          if (!hasSelection || e.repeat) return;
          e.preventDefault();
          h.onDuplicateSelected();
          return;
        case 'nudgeUp':
        case 'nudgeDown':
        case 'nudgeLeft':
        case 'nudgeRight': {
          if (!hasSelection) return;
          e.preventDefault();
          const large = e.shiftKey;
          if (id === 'nudgeUp') h.onNudge(0, -1, large);
          else if (id === 'nudgeDown') h.onNudge(0, 1, large);
          else if (id === 'nudgeLeft') h.onNudge(-1, 0, large);
          else h.onNudge(1, 0, large);
          return;
        }
        case 'centerView':
          if (e.repeat) return;
          e.preventDefault();
          h.onCenterView();
          return;
        case 'view3d':
          e.preventDefault();
          h.onView('iso');
          return;
        case 'viewTop':
          e.preventDefault();
          h.onView('top');
          return;
        case 'toggleAnnotations':
          e.preventDefault();
          h.onToggleAnnotations();
          return;
        case 'zoomIn':
          e.preventDefault();
          if (!e.repeat) h.onZoom(0.86);
          return;
        case 'zoomOut':
          e.preventDefault();
          if (!e.repeat) h.onZoom(1.16);
          return;
        case 'toggleGas':
          if (e.repeat) return;
          e.preventDefault();
          h.onToggleGas();
          return;
        case 'pressurize':
          e.preventDefault();
          h.onAirflow('pressurize');
          return;
        case 'depressurize':
          e.preventDefault();
          h.onAirflow('depressurize');
          return;
        case 'undo':
          e.preventDefault();
          if (!e.repeat) h.onUndo();
          return;
        case 'redo':
          e.preventDefault();
          if (!e.repeat) h.onRedo();
          return;
        default:
          return;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
