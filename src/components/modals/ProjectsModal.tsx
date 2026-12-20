import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FolderKanban,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { ProjectSummary } from '../../utils/projects';
import { RoomTemplateId } from '../../data/roomTemplates';
import { cn } from '../../utils/cn';
import { Modal } from '../Modal';
import { TemplateGallery } from '../TemplateGallery';

interface ProjectsModalProps {
  open: boolean;
  projects: ProjectSummary[];
  currentProjectId: string;
  onClose: () => void;
  onCreate: (name: string) => void;
  onSwitch: (id: string) => void;
  onDuplicate: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onApplyTemplate: (templateId: RoomTemplateId) => void;
}

function formatUpdatedAt(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleString('es', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  open,
  projects,
  currentProjectId,
  onClose,
  onCreate,
  onSwitch,
  onDuplicate,
  onRename,
  onDelete,
  onApplyTemplate,
}) => {
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setConfirmDeleteId(null);
      setNewName('');
    }
  }, [open]);

  const ordered = useMemo(
    () =>
      [...projects].sort((a, b) => {
        if (a.id === currentProjectId) return -1;
        if (b.id === currentProjectId) return 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      }),
    [projects, currentProjectId]
  );

  const handleCreate = () => {
    onCreate(newName.trim() || `Proyecto ${projects.length + 1}`);
    setNewName('');
  };

  const startEdit = (p: ProjectSummary) => {
    setEditingId(p.id);
    setEditName(p.name);
    setConfirmDeleteId(null);
  };

  const saveEdit = (id: string) => {
    const name = editName.trim();
    if (name) onRename(id, name);
    setEditingId(null);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Proyectos guardados"
      subtitle="Plantillas de recinto listas o tus proyectos guardados (recinto, racks, estructura, ensayos y metadatos)"
      icon={<FolderKanban className="w-4.5 h-4.5 text-slate-700 dark:text-slate-200" />}
      accentClass="bg-gradient-to-r from-slate-900 via-indigo-600 to-sky-500"
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
            Almacenamiento local del navegador (IndexedDB con respaldo en localStorage).
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800"
          >
            Cerrar
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Plantillas de recinto
            </h3>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              Crean un proyecto nuevo sin lecturas de ensayo ni datos de campo
            </span>
          </div>
          <TemplateGallery onApply={onApplyTemplate} />
        </div>

        <div className="space-y-1.5">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            Nuevo proyecto vacío
          </h3>
        <div className="flex flex-col sm:flex-row gap-1.5 p-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleCreate();
              }
            }}
            maxLength={60}
            placeholder={`Nombre del nuevo proyecto (ej. Sala CPD-${projects.length + 1})`}
            aria-label="Nombre del nuevo proyecto"
            className="flex-1 h-8 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
          <button
            type="button"
            onClick={handleCreate}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Plus className="w-3.5 h-3.5" />
            Crear proyecto
          </button>
        </div>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            Proyectos guardados
          </h3>
        {ordered.length === 0 ? (
          <p className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
            No hay proyectos guardados todavía.
          </p>
        ) : (
          <ul className="space-y-1.5 max-h-[38dvh] overflow-y-auto rv-scroll pr-0.5">
            {ordered.map((p) => {
              const isCurrent = p.id === currentProjectId;
              const isEditing = editingId === p.id;
              const confirmDelete = confirmDeleteId === p.id;
              return (
                <li
                  key={p.id}
                  className={cn(
                    'rounded-xl border p-2.5 transition-colors',
                    isCurrent
                      ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-300 dark:border-indigo-700'
                      : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                saveEdit(p.id);
                              } else if (e.key === 'Escape') {
                                e.stopPropagation();
                                setEditingId(null);
                              }
                            }}
                            maxLength={60}
                            autoFocus
                            aria-label={`Nuevo nombre de ${p.name}`}
                            className="flex-1 h-7 px-2 rounded-md border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
                          />
                          <button
                            type="button"
                            onClick={() => saveEdit(p.id)}
                            className="p-1 rounded-md text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                            aria-label="Guardar nombre"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            aria-label="Cancelar edición de nombre"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {p.name}
                          </span>
                          {isCurrent && (
                            <span className="shrink-0 px-1.5 py-0.2 rounded-full text-[9.5px] font-bold uppercase tracking-wide bg-indigo-600 text-white">
                              Actual
                            </span>
                          )}
                        </div>
                      )}
                      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                        {p.rackCount} rack{p.rackCount === 1 ? '' : 's'} · actualizado{' '}
                        {formatUpdatedAt(p.updatedAt)}
                      </div>
                    </div>

                    {!isEditing && (
                      <div className="flex items-center gap-1 shrink-0">
                        {!isCurrent && !confirmDelete && (
                          <button
                            type="button"
                            onClick={() => onSwitch(p.id)}
                            className="px-2 py-1 rounded-lg text-[10.5px] font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                          >
                            Abrir
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEdit(p)}
                          title="Renombrar proyecto"
                          aria-label={`Renombrar ${p.name}`}
                          className="p-1 rounded-md text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicate(p.id)}
                          title="Duplicar proyecto"
                          aria-label={`Duplicar ${p.name}`}
                          className="p-1 rounded-md text-slate-500 hover:text-sky-700 hover:bg-sky-50 dark:hover:bg-sky-950/40"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirmDelete) {
                              onDelete(p.id);
                              setConfirmDeleteId(null);
                            } else {
                              setConfirmDeleteId(p.id);
                            }
                          }}
                          disabled={projects.length <= 1 && !confirmDelete}
                          title={
                            projects.length <= 1
                              ? 'Debe existir al menos un proyecto'
                              : 'Eliminar proyecto'
                          }
                          aria-label={
                            confirmDelete ? `Confirmar eliminación de ${p.name}` : `Eliminar ${p.name}`
                          }
                          className={cn(
                            'p-1 rounded-md disabled:opacity-35 disabled:cursor-not-allowed',
                            confirmDelete
                              ? 'text-white bg-rose-600 hover:bg-rose-700'
                              : 'text-slate-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                          )}
                        >
                          {confirmDelete ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {confirmDelete && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            aria-label="Cancelar eliminación"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {confirmDelete && (
                    <p className="mt-1.5 text-[10px] font-medium text-rose-700 dark:text-rose-300">
                      ¿Eliminar «{p.name}»? Esta acción no se puede deshacer.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        </div>

        <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
          Cada proyecto guarda su propio recinto, racks, mobiliario, estructura, ventilación/PRV, agente,
          ensayo Fan Test y metadatos. Las plantillas solo definen geometría y mobiliario de partida:
          las lecturas y resultados son siempre estimaciones de screening o datos que tú ingreses.
          Puedes exportar o importar un proyecto en JSON desde Ajustes → Datos.
        </p>
      </div>
    </Modal>
  );
};
