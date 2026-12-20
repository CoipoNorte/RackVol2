import type { ShortcutGroupId } from '../types/rackvol';

export type ShortcutGroup = ShortcutGroupId;

export interface ShortcutDefinition {
  id: string;
  label: string;
  group: ShortcutGroup;
  /** Teclas mostradas en la ayuda (la primera es la principal). */
  keys: string[];
  description: string;
}

export const SHORTCUT_GROUP_LABELS: Record<ShortcutGroup, string> = {
  racks: 'Racks',
  vista: 'Vista y cámara',
  simulacion: 'Simulación',
  posicionamiento: 'Posicionamiento',
  edicion: 'Edición e historial',
  ayuda: 'Ayuda y navegación',
};

/**
 * Catálogo central de atajos de RackVol.
 * Los segmentos de teclado/posicionamiento consumen este registro para ejecutar
 * las acciones y la sección de Configuración lo muestra al usuario.
 */
export const SHORTCUTS: ShortcutDefinition[] = [
  {
    id: 'rotateCW',
    label: 'Rotar rack/objeto +90°',
    group: 'racks',
    keys: ['R'],
    description: 'Gira 90° en sentido horario el rack o el objeto seleccionado (con ajuste sin colisión).',
  },
  {
    id: 'rotateCCW',
    label: 'Rotar rack/objeto -90°',
    group: 'racks',
    keys: ['Shift+R'],
    description: 'Gira 90° en sentido antihorario el rack o el objeto seleccionado.',
  },
  {
    id: 'nextRack',
    label: 'Siguiente elemento',
    group: 'racks',
    keys: ['Tab'],
    description: 'Selecciona el siguiente rack, o el siguiente objeto si hay mobiliario seleccionado.',
  },
  {
    id: 'prevRack',
    label: 'Elemento anterior',
    group: 'racks',
    keys: ['Shift+Tab'],
    description: 'Selecciona el rack anterior, o el objeto anterior si hay mobiliario seleccionado.',
  },
  {
    id: 'editRack',
    label: 'Editar seleccionado',
    group: 'racks',
    keys: ['Enter'],
    description: 'Abre la edición del rack o del objeto seleccionado.',
  },
  {
    id: 'duplicateRack',
    label: 'Duplicar seleccionado',
    group: 'racks',
    keys: ['D'],
    description: 'Duplica el rack o el objeto seleccionado en un hueco libre.',
  },
  {
    id: 'nudgeUp',
    label: 'Mover al Norte',
    group: 'posicionamiento',
    keys: ['↑'],
    description: 'Desplaza el rack u objeto seleccionado un paso hacia -Z (Shift = 0.25 m).',
  },
  {
    id: 'nudgeDown',
    label: 'Mover al Sur',
    group: 'posicionamiento',
    keys: ['↓'],
    description: 'Desplaza el rack u objeto seleccionado un paso hacia +Z (Shift = 0.25 m).',
  },
  {
    id: 'nudgeLeft',
    label: 'Mover al Oeste',
    group: 'posicionamiento',
    keys: ['←'],
    description: 'Desplaza el rack u objeto seleccionado un paso hacia -X (Shift = 0.25 m).',
  },
  {
    id: 'nudgeRight',
    label: 'Mover al Este',
    group: 'posicionamiento',
    keys: ['→'],
    description: 'Desplaza el rack u objeto seleccionado un paso hacia +X (Shift = 0.25 m).',
  },
  {
    id: 'centerView',
    label: 'Centrar vista',
    group: 'vista',
    keys: ['C'],
    description: 'Reencuadra la cámara sobre el recinto completo.',
  },
  {
    id: 'view3d',
    label: 'Vista 3D',
    group: 'vista',
    keys: ['1'],
    description: 'Cambia a la vista isométrica 3D.',
  },
  {
    id: 'viewTop',
    label: 'Vista en planta',
    group: 'vista',
    keys: ['2'],
    description: 'Cambia a la vista superior para distribuir racks.',
  },
  {
    id: 'toggleAnnotations',
    label: 'Mostrar/ocultar cotas',
    group: 'vista',
    keys: ['3'],
    description: 'Alterna ejes, cotas y etiquetas del visor.',
  },
  {
    id: 'zoomIn',
    label: 'Acercar cámara',
    group: 'vista',
    keys: ['+'],
    description: 'Aumenta el zoom de la cámara.',
  },
  {
    id: 'zoomOut',
    label: 'Alejar cámara',
    group: 'vista',
    keys: ['-'],
    description: 'Disminuye el zoom de la cámara.',
  },
  {
    id: 'toggleGas',
    label: 'Simular gas',
    group: 'simulacion',
    keys: ['G'],
    description: 'Inicia o detiene la animación de descarga de gas inerte.',
  },
  {
    id: 'pressurize',
    label: 'Presurizar (+Pa)',
    group: 'simulacion',
    keys: ['P'],
    description: 'Activa o desactiva la simulación de presurización.',
  },
  {
    id: 'depressurize',
    label: 'Despresurizar (-Pa)',
    group: 'simulacion',
    keys: ['Shift+P'],
    description: 'Activa o desactiva la simulación de despresurización.',
  },
  {
    id: 'undo',
    label: 'Deshacer',
    group: 'edicion',
    keys: ['Ctrl+Z'],
    description: 'Deshace el último cambio de contenido del proyecto.',
  },
  {
    id: 'redo',
    label: 'Rehacer',
    group: 'edicion',
    keys: ['Ctrl+Shift+Z', 'Ctrl+Y'],
    description: 'Rehace el último cambio deshecho.',
  },
  {
    id: 'toggleHelp',
    label: 'Ayuda de atajos',
    group: 'ayuda',
    keys: ['?', 'F1'],
    description: 'Abre o cierra la ayuda rápida de teclado.',
  },
  {
    id: 'closeModal',
    label: 'Cerrar modal/ayuda',
    group: 'ayuda',
    keys: ['Esc'],
    description: 'Cierra la ventana o ayuda abierta.',
  },
];

/** Atajos que ya están activos en la versión actual (se irán ampliando por segmento). */
export const ACTIVE_SHORTCUT_IDS: string[] = [
  'rotateCW',
  'rotateCCW',
  'nextRack',
  'prevRack',
  'editRack',
  'duplicateRack',
  'nudgeUp',
  'nudgeDown',
  'nudgeLeft',
  'nudgeRight',
  'centerView',
  'view3d',
  'viewTop',
  'toggleAnnotations',
  'zoomIn',
  'zoomOut',
  'toggleGas',
  'pressurize',
  'depressurize',
  'undo',
  'redo',
  'toggleHelp',
  'closeModal',
];

export function isShortcutActive(id: string): boolean {
  return ACTIVE_SHORTCUT_IDS.includes(id);
}

export const SHORTCUT_GROUPS_ALL: ShortcutGroup[] = [
  'racks',
  'posicionamiento',
  'edicion',
  'vista',
  'simulacion',
  'ayuda',
];

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock']);

function normalizeKeyToken(raw: string): string {
  const token = raw.trim();
  if (!token) return '';
  const lower = token.toLowerCase();
  const named: Record<string, string> = {
    up: 'ArrowUp',
    arrowup: 'ArrowUp',
    down: 'ArrowDown',
    arrowdown: 'ArrowDown',
    left: 'ArrowLeft',
    arrowleft: 'ArrowLeft',
    right: 'ArrowRight',
    arrowright: 'ArrowRight',
    tab: 'Tab',
    enter: 'Enter',
    return: 'Enter',
    esc: 'Escape',
    escape: 'Escape',
    space: 'Space',
    spacebar: 'Space',
    ' ': 'Space',
    plus: '+',
    minus: '-',
  };
  if (named[lower]) return named[lower];
  if (/^f([1-9]|1[0-2])$/i.test(token)) return token.toUpperCase();
  if (/^[a-z]$/i.test(token)) return token.toUpperCase();
  if (token === '=') return '+';
  if (token === '_') return '-';
  return token;
}

export interface ParsedShortcut {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

/** Descompone una combinación textual en modificadores normalizados + tecla. */
export function parseShortcutCombo(raw: string): ParsedShortcut | null {
  let s = raw.trim();
  if (!s) return null;
  if (s === '+') return { ctrl: false, alt: false, shift: false, key: '+' };
  // Maneja combinaciones terminadas en '+' (p. ej. "Ctrl++").
  if (s.endsWith('++')) s = `${s.slice(0, -1)}Plus`;
  const parts = s.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const parsed: ParsedShortcut = { ctrl: false, alt: false, shift: false, key: '' };
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    const lower = part.toLowerCase();
    if (i < parts.length - 1) {
      if (lower === 'ctrl' || lower === 'control' || lower === 'cmd' || lower === 'meta') {
        parsed.ctrl = true;
        continue;
      }
      if (lower === 'alt' || lower === 'option') {
        parsed.alt = true;
        continue;
      }
      if (lower === 'shift') {
        parsed.shift = true;
        continue;
      }
    }
    const key = normalizeKeyToken(part);
    if (key) parsed.key = key;
  }
  if (!parsed.key) return null;
  return parsed;
}

/** Devuelve la combinación canónica (orden Ctrl+Alt+Shift+Tecla). */
export function normalizeShortcutCombo(raw: string): string {
  const parsed = parseShortcutCombo(raw);
  if (!parsed) return '';
  const parts: string[] = [];
  if (parsed.ctrl) parts.push('Ctrl');
  if (parsed.alt) parts.push('Alt');
  if (parsed.shift) parts.push('Shift');
  parts.push(parsed.key);
  return parts.join('+');
}

/** Obtiene la combinación canónica de un evento de teclado; null si solo es un modificador. */
export function comboFromKeyboardEvent(e: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): string | null {
  if (MODIFIER_KEYS.has(e.key)) return null;
  let key = e.key;
  if (key === ' ') key = 'Space';
  else if (key === '=') key = '+';
  else if (key === '_') key = '-';
  else key = normalizeKeyToken(key);
  if (!key) return null;
  const isLetter = /^[a-z]$/i.test(e.key);
  const isNamed = e.key.length > 1;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey && (isLetter || isNamed)) parts.push('Shift');
  parts.push(key);
  return parts.join('+');
}

/** Teclas efectivas de un atajo: la principal puede estar reasignada en `bindings`. */
export function getShortcutKeys(id: string, bindings: Record<string, string>): string[] {
  const def = SHORTCUTS.find((s) => s.id === id);
  if (!def) return [];
  const custom = bindings[id] ? normalizeShortcutCombo(bindings[id]) : '';
  if (!custom) return def.keys;
  if (custom === normalizeShortcutCombo(def.keys[0] ?? '')) return def.keys;
  return [custom, ...def.keys.slice(0, 0)];
}

/** Busca si una combinación ya está asignada a otro atajo activo. */
export function findShortcutConflict(
  id: string,
  combo: string,
  bindings: Record<string, string>
): ShortcutDefinition | null {
  const target = normalizeShortcutCombo(combo);
  if (!target) return null;
  for (const shortcut of SHORTCUTS) {
    if (shortcut.id === id || !isShortcutActive(shortcut.id)) continue;
    const keys = getShortcutKeys(shortcut.id, bindings).map(normalizeShortcutCombo);
    if (keys.includes(target)) return shortcut;
  }
  return null;
}

/** Devuelve una copia de los bindings con el nuevo atajo o eliminando el remapeo si vuelve al valor por defecto. */
export function setShortcutBinding(
  bindings: Record<string, string>,
  id: string,
  combo: string
): Record<string, string> {
  const def = SHORTCUTS.find((s) => s.id === id);
  const normalized = normalizeShortcutCombo(combo);
  const next = { ...bindings };
  if (!def || !normalized || normalized === normalizeShortcutCombo(def.keys[0] ?? '')) {
    delete next[id];
    return next;
  }
  next[id] = normalized;
  return next;
}

/**
 * Resuelve el id de atajo que corresponde a una combinación, respetando
 * remapeos y grupos desactivados. Devuelve null si no hay coincidencia.
 */
export function resolveShortcutIdFromCombo(
  combo: string,
  bindings: Record<string, string>,
  disabledGroups: ShortcutGroup[] = []
): string | null {
  const target = normalizeShortcutCombo(combo);
  if (!target) return null;
  for (const shortcut of SHORTCUTS) {
    if (!isShortcutActive(shortcut.id)) continue;
    if (disabledGroups.includes(shortcut.group)) continue;
    const keys = getShortcutKeys(shortcut.id, bindings).map(normalizeShortcutCombo);
    if (keys.includes(target)) return shortcut.id;
  }
  return null;
}

/** Elimina una tecla de la lista visible si coincide con el remapeo (helper de UI). */
export function formatShortcutKeys(keys: string[]): string {
  return keys.join(' / ');
}
