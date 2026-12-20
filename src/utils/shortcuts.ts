export type ShortcutGroup =
  | 'racks'
  | 'vista'
  | 'simulacion'
  | 'ayuda'
  | 'posicionamiento'
  | 'edicion';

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
    label: 'Rotar rack +90°',
    group: 'racks',
    keys: ['R'],
    description: 'Gira 90° en sentido horario el rack seleccionado.',
  },
  {
    id: 'rotateCCW',
    label: 'Rotar rack -90°',
    group: 'racks',
    keys: ['Shift+R'],
    description: 'Gira 90° en sentido antihorario el rack seleccionado.',
  },
  {
    id: 'nextRack',
    label: 'Siguiente rack',
    group: 'racks',
    keys: ['Tab'],
    description: 'Selecciona el siguiente rack de la sala.',
  },
  {
    id: 'prevRack',
    label: 'Rack anterior',
    group: 'racks',
    keys: ['Shift+Tab'],
    description: 'Selecciona el rack anterior de la sala.',
  },
  {
    id: 'editRack',
    label: 'Editar rack',
    group: 'racks',
    keys: ['Enter'],
    description: 'Abre la edición del rack seleccionado.',
  },
  {
    id: 'duplicateRack',
    label: 'Duplicar rack',
    group: 'racks',
    keys: ['D'],
    description: 'Duplica el rack seleccionado en un hueco libre.',
  },
  {
    id: 'nudgeUp',
    label: 'Mover al Norte',
    group: 'posicionamiento',
    keys: ['↑'],
    description: 'Desplaza el rack seleccionado un paso hacia -Z (Shift = 0.25 m).',
  },
  {
    id: 'nudgeDown',
    label: 'Mover al Sur',
    group: 'posicionamiento',
    keys: ['↓'],
    description: 'Desplaza el rack seleccionado un paso hacia +Z (Shift = 0.25 m).',
  },
  {
    id: 'nudgeLeft',
    label: 'Mover al Oeste',
    group: 'posicionamiento',
    keys: ['←'],
    description: 'Desplaza el rack seleccionado un paso hacia -X (Shift = 0.25 m).',
  },
  {
    id: 'nudgeRight',
    label: 'Mover al Este',
    group: 'posicionamiento',
    keys: ['→'],
    description: 'Desplaza el rack seleccionado un paso hacia +X (Shift = 0.25 m).',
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
