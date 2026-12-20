import {
  AppPreferences,
  createDefaultFanTest,
  createDefaultProjectMetadata,
  createDefaultWorkspace,
  WorkspaceState,
} from '../types/rackvol';

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  rackCount: number;
}

/** Normaliza el nombre visible de un proyecto (máx. 60 caracteres). */
export function sanitizeProjectName(value: unknown, fallback = 'Proyecto sin título'): string {
  if (typeof value === 'string') {
    const trimmed = value.trim().slice(0, 60);
    if (trimmed) return trimmed;
  }
  return fallback;
}

/** Resumen ligero para listar proyectos en IndexedDB/localStorage y en la UI. */
export function summarizeProject(id: string, state: WorkspaceState): ProjectSummary {
  return {
    id,
    name: sanitizeProjectName(state.room.name, 'Proyecto'),
    updatedAt: state.updatedAt,
    rackCount: state.racks.length,
  };
}

/** Crea un proyecto nuevo con recinto por defecto, sin racks ni datos de ensayo previos. */
export function createProjectWorkspace(
  name: string,
  preferences?: AppPreferences
): WorkspaceState {
  const fresh = createDefaultWorkspace();
  fresh.room = {
    ...fresh.room,
    name: sanitizeProjectName(name, 'Nuevo proyecto'),
  };
  fresh.racks = [];
  fresh.objects = [];
  fresh.lastRackTemplate = { ...fresh.lastRackTemplate };
  fresh.lastCreatedRackId = null;
  fresh.nextRackNumber = 1;
  fresh.project = createDefaultProjectMetadata();
  fresh.fanTest = createDefaultFanTest();
  if (preferences) {
    fresh.preferences = { ...preferences };
  }
  fresh.updatedAt = new Date().toISOString();
  return fresh;
}

/** Clona un proyecto conservando datos y preferencias, con nombre nuevo. */
export function duplicateProjectWorkspace(
  source: WorkspaceState,
  newName: string
): WorkspaceState {
  const clone: WorkspaceState = JSON.parse(JSON.stringify(source)) as WorkspaceState;
  clone.room = { ...clone.room, name: sanitizeProjectName(newName, 'Proyecto (copia)') };
  clone.updatedAt = new Date().toISOString();
  return clone;
}
