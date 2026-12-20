import { useEffect, useRef } from 'react';

export interface GlobalShortcutHandlers {
  /** Preferencia del usuario: atajos de teclado activados. */
  enabled: boolean;
  /** Hay una ventana modal abierta (bloquea atajos globales). */
  modalOpen: boolean;
  /** La ventana abierta es la ayuda de teclado (permite alternarla con ? / F1). */
  helpOpen: boolean;
  selectedRackId: string | null;
  rackIds: string[];
  onRotate: (deltaDeg: number) => void;
  onSelectRack: (rackId: string | null) => void;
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
 * Los callbacks se leen de un ref actualizado en cada render para registrar el
 * listener una sola vez. Ignora campos de texto, modales y controles nativos.
 */
export function useGlobalShortcuts(handlers: GlobalShortcutHandlers): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const h = handlersRef.current;
      if (!h.enabled) return;
      if (isTextEntryTarget(e.target)) return;

      // Historial global: Ctrl/Cmd+Z y Ctrl/Cmd+Shift+Z (o Ctrl+Y).
      if (e.ctrlKey || e.metaKey) {
        if (e.altKey) return;
        const modKey = e.key.toLowerCase();
        if (modKey === 'z' || modKey === 'y') {
          if (h.modalOpen) return;
          e.preventDefault();
          if (modKey === 'y' || e.shiftKey) h.onRedo();
          else h.onUndo();
        }
        return;
      }
      if (e.altKey) return;

      const key = e.key;
      const lower = key.length === 1 ? key.toLowerCase() : key;

      // La ayuda de teclado se puede abrir/cerrar con ? o F1.
      if (key === '?' || key === 'F1') {
        if (e.repeat) return;
        if (!h.modalOpen || h.helpOpen) {
          e.preventDefault();
          h.onToggleHelp();
        }
        return;
      }

      if (h.modalOpen) return;

      // Teclas nativas en botones/enlaces (Enter/Tab/Espacio) no se interceptan.
      if (
        (key === 'Enter' || key === 'Tab' || key === ' ') &&
        isInteractiveTarget(e.target)
      ) {
        return;
      }

      if (lower === 'r') {
        if (!h.selectedRackId) return;
        e.preventDefault();
        h.onRotate(e.shiftKey ? -90 : 90);
        return;
      }

      if (key === 'Tab') {
        if (h.rackIds.length === 0) return;
        e.preventDefault();
        const idx = h.selectedRackId ? h.rackIds.indexOf(h.selectedRackId) : -1;
        let nextIdx: number;
        if (e.shiftKey) {
          nextIdx = idx <= 0 ? h.rackIds.length - 1 : idx - 1;
        } else {
          nextIdx = idx < 0 || idx >= h.rackIds.length - 1 ? 0 : idx + 1;
        }
        h.onSelectRack(h.rackIds[nextIdx]);
        return;
      }

      if (key === 'Enter') {
        if (!h.selectedRackId) return;
        e.preventDefault();
        if (!e.repeat) h.onEditSelected();
        return;
      }

      if (lower === 'd') {
        if (!h.selectedRackId || e.repeat) return;
        e.preventDefault();
        h.onDuplicateSelected();
        return;
      }

      if (
        key === 'ArrowUp' ||
        key === 'ArrowDown' ||
        key === 'ArrowLeft' ||
        key === 'ArrowRight'
      ) {
        if (!h.selectedRackId) return;
        e.preventDefault();
        const large = e.shiftKey;
        if (key === 'ArrowUp') h.onNudge(0, -1, large);
        else if (key === 'ArrowDown') h.onNudge(0, 1, large);
        else if (key === 'ArrowLeft') h.onNudge(-1, 0, large);
        else h.onNudge(1, 0, large);
        return;
      }

      if (lower === 'c') {
        if (e.repeat) return;
        e.preventDefault();
        h.onCenterView();
        return;
      }

      if (key === '1' || key === '2' || key === '3') {
        e.preventDefault();
        if (key === '1') h.onView('iso');
        else if (key === '2') h.onView('top');
        else h.onToggleAnnotations();
        return;
      }

      if (key === '+' || key === '=') {
        e.preventDefault();
        if (!e.repeat) h.onZoom(0.86);
        return;
      }

      if (key === '-' || key === '_') {
        e.preventDefault();
        if (!e.repeat) h.onZoom(1.16);
        return;
      }

      if (lower === 'g') {
        if (e.repeat) return;
        e.preventDefault();
        h.onToggleGas();
        return;
      }

      if (lower === 'p') {
        if (e.repeat) return;
        e.preventDefault();
        h.onAirflow(e.shiftKey ? 'depressurize' : 'pressurize');
        return;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
