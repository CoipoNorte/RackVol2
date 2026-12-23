import React from 'react';
import {
  Archive,
  BookOpen,
  Building2,
  FlaskConical,
  Server,
  Square,
  type LucideIcon,
} from 'lucide-react';
import { ROOM_TEMPLATES, RoomTemplateId } from '../data/roomTemplates';
import { cn } from '../utils/cn';

interface TemplateGalleryProps {
  onApply: (templateId: RoomTemplateId) => void;
  /** Versión más densa para la tarjeta de bienvenida. */
  compact?: boolean;
}

const TEMPLATE_ICONS: Record<RoomTemplateId, LucideIcon> = {
  'server-room': Server,
  office: Building2,
  laboratory: FlaskConical,
  library: BookOpen,
  evidence: Archive,
  empty: Square,
};

const TEMPLATE_TONES: Record<RoomTemplateId, string> = {
  'server-room': 'from-sky-500 to-indigo-600',
  office: 'from-amber-400 to-orange-500',
  laboratory: 'from-emerald-400 to-teal-600',
  library: 'from-violet-400 to-purple-600',
  evidence: 'from-slate-400 to-slate-600',
  empty: 'from-slate-300 to-slate-500',
};

export const TemplateGallery: React.FC<TemplateGalleryProps> = ({
  onApply,
  compact = false,
}) => {
  return (
    <div className={cn('grid gap-1.5', compact ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2')}>
      {ROOM_TEMPLATES.map((template) => {
        const Icon = TEMPLATE_ICONS[template.id];
        const rackCount = template.racks.length;
        const objectCount = template.objects.length;
        return (
          <button
            key={template.id}
            type="button"
            onClick={() => onApply(template.id)}
            title={`${template.description} ${template.note}`}
            className={cn(
              'group text-left rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70',
              'hover:border-sky-400 dark:hover:border-sky-500 hover:shadow-md transition-all',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50',
              compact ? 'p-2' : 'p-2.5'
            )}
          >
            <div className="flex items-start gap-2">
              <span
                aria-hidden="true"
                className={cn(
                  'shrink-0 inline-flex items-center justify-center rounded-lg text-white bg-gradient-to-br shadow-sm',
                  TEMPLATE_TONES[template.id],
                  compact ? 'w-7 h-7' : 'w-8 h-8'
                )}
              >
                <Icon className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={cn(
                      'font-bold text-slate-900 dark:text-white truncate',
                      compact ? 'text-[11px]' : 'text-xs'
                    )}
                  >
                    {template.name}
                  </span>
                  <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-sky-600 dark:text-sky-400 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 max-sm:opacity-100 transition-opacity">
                    Usar
                  </span>
                </div>
                <div
                  className={cn(
                    'mt-0.5 font-mono text-slate-500 dark:text-slate-400',
                    compact ? 'text-[9.5px]' : 'text-[10px]'
                  )}
                >
                  {template.room.width}×{template.room.length}×{template.room.height} m
                </div>
                {!compact && (
                  <p className="mt-1 text-[10px] leading-snug text-slate-600 dark:text-slate-300 line-clamp-2">
                    {template.description}
                  </p>
                )}
                <div className="mt-1 flex flex-wrap gap-1">
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                    {rackCount} rack{rackCount === 1 ? '' : 's'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                    {objectCount} objeto{objectCount === 1 ? '' : 's'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                    Sin lecturas
                  </span>
                </div>
                {!compact && (
                  <p className="mt-1 text-[9.5px] leading-snug text-slate-500 dark:text-slate-400">
                    {template.note}
                  </p>
                )}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
};
