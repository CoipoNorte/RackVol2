import { useCallback, useState } from 'react';
import { createDefaultWorkspace, WorkspaceState } from '../types/rackvol';

interface HistoryState {
  past: WorkspaceState[];
  present: WorkspaceState;
  future: WorkspaceState[];
}

const MAX_HISTORY = 50;

type WorkspaceUpdater = WorkspaceState | ((prev: WorkspaceState) => WorkspaceState);

/** Determina si cambió el contenido del proyecto (ignorando preferencias de UI). */
function contentChanged(a: WorkspaceState, b: WorkspaceState): boolean {
  return (
    a.room !== b.room ||
    a.environment !== b.environment ||
    a.door !== b.door ||
    a.features !== b.features ||
    a.racks !== b.racks ||
    a.objects !== b.objects ||
    a.lastRackTemplate !== b.lastRackTemplate ||
    a.lastCreatedRackId !== b.lastCreatedRackId ||
    a.nextRackNumber !== b.nextRackNumber ||
    a.gasAgent !== b.gasAgent ||
    a.fanTest !== b.fanTest ||
    a.project !== b.project
  );
}

export interface WorkspaceHistoryApi {
  workspace: WorkspaceState;
  /** Cambia el proyecto registrando historial cuando cambia su contenido. */
  setWorkspace: (updater: WorkspaceUpdater) => void;
  /** Reemplaza el proyecto sin registrar historial (carga, cambio de proyecto, deshacer). */
  replaceWorkspace: (next: WorkspaceState) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  clearHistory: () => void;
}

/**
 * Historial global de deshacer/rehacer para WorkspaceState.
 * Los cambios que solo afectan a `preferences` (tema, capas, dock) no ensucian el historial.
 */
export function useWorkspaceHistory(): WorkspaceHistoryApi {
  const [history, setHistory] = useState<HistoryState>(() => ({
    past: [],
    present: createDefaultWorkspace(),
    future: [],
  }));

  const setWorkspace = useCallback((updater: WorkspaceUpdater) => {
    setHistory((h) => {
      const next = typeof updater === 'function' ? updater(h.present) : updater;
      if (next === h.present) return h;
      if (!contentChanged(h.present, next)) {
        return { ...h, present: next };
      }
      const past = [...h.past, h.present].slice(-MAX_HISTORY);
      return { past, present: next, future: [] };
    });
  }, []);

  const replaceWorkspace = useCallback((next: WorkspaceState) => {
    setHistory((h) => {
      if (next === h.present) return h;
      return { past: [], present: next, future: [] };
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistory((h) => ({ past: [], present: h.present, future: [] }));
  }, []);

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future].slice(0, MAX_HISTORY),
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      return {
        past: [...h.past, h.present].slice(-MAX_HISTORY),
        present: next,
        future: h.future.slice(1),
      };
    });
  }, []);

  return {
    workspace: history.present,
    setWorkspace,
    replaceWorkspace,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    clearHistory,
  };
}
