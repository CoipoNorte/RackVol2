import React, { useEffect, useState } from 'react';
import { Columns3, LayoutGrid, Rows3, Shuffle, Undo2 } from 'lucide-react';
import { LayoutMode, LayoutOptions, RackItem } from '../../types/rackvol';
import { fmtNum } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import { Modal } from '../Modal';

interface LayoutModalProps {
  open: boolean;
  rackCount: number;
  racks: RackItem[];
  onClose: () => void;
  onApply: (mode: LayoutMode, options: LayoutOptions) => void;
  onRestoreRacks: (racks: RackItem[]) => void;
}

interface ModeDef {
  id: LayoutMode;
  title: string;
  desc: string;
  badge?: string;
  accent: string;
  icon: React.ReactNode;
}

const BASE_MODES: ModeDef[] = [
  {
    id: 'rows',
    title: 'En filas',
    desc: 'Alineados en X con pasillos alternados frente a frente.',
    icon: <Rows3 className="w-4.5 h-4.5 text-blue-600" />,
    accent: 'hover:border-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-950/30',
  },
  {
    id: 'columns',
    title: 'En columnas',
    desc: 'Alineados en Z (rotados 90°/270°) con pasillos laterales.',
    icon: <Columns3 className="w-4.5 h-4.5 text-teal-600" />,
    accent: 'hover:border-teal-400 hover:bg-teal-50/50 dark:hover:bg-teal-950/30',
  },
  {
    id: 'grid',
    title: 'Cuadrícula',
    desc: 'Estilo escritorio: izquierda a derecha y arriba abajo.',
    icon: <LayoutGrid className="w-4.5 h-4.5 text-violet-600" />,
    accent: 'hover:border-violet-400 hover:bg-violet-50/50 dark:hover:bg-violet-950/30',
  },
  {
    id: 'random',
    title: 'Dispersión aleatoria',
    desc: 'Posición y orientación al azar, cero colisiones.',
    badge: 'Repetible',
    icon: <Shuffle className="w-4.5 h-4.5 text-amber-600" />,
    accent: 'hover:border-amber-400 hover:bg-amber-50/50 dark:hover:bg-amber-950/30',
  },
];

/** Iconos vectoriales ligeros para las modalidades avanzadas */
const ModeGlyph: React.FC<{ mode: LayoutMode; className?: string }> = ({ mode, className }) => {
  const strokes: Record<string, React.ReactNode> = {
    perimeter: (
      <>
        <rect x="2" y="2" width="12" height="12" rx="1.5" strokeDasharray="2 1.6" opacity=".45" />
        <rect x="4.5" y="4" width="7" height="1.8" rx=".5" />
        <rect x="4.5" y="10.2" width="7" height="1.8" rx=".5" />
        <rect x="3.2" y="6.6" width="1.8" height="3" rx=".5" />
        <rect x="11" y="6.6" width="1.8" height="3" rx=".5" />
      </>
    ),
    spine: (
      <>
        <rect x="2" y="4" width="5" height="2.2" rx=".5" />
        <rect x="2" y="7.4" width="5" height="2.2" rx=".5" />
        <rect x="9" y="4" width="5" height="2.2" rx=".5" />
        <rect x="9" y="7.4" width="5" height="2.2" rx=".5" />
        <rect x="2" y="12" width="12" height="1.6" rx=".5" opacity=".5" />
      </>
    ),
    staggered: (
      <>
        <rect x="1.5" y="3" width="4" height="2.2" rx=".5" />
        <rect x="7" y="3" width="4" height="2.2" rx=".5" />
        <rect x="4.2" y="6.9" width="4" height="2.2" rx=".5" />
        <rect x="9.7" y="6.9" width="4" height="2.2" rx=".5" />
        <rect x="1.5" y="10.8" width="4" height="2.2" rx=".5" />
        <rect x="7" y="10.8" width="4" height="2.2" rx=".5" />
      </>
    ),
    diagonal: (
      <g transform="rotate(-22 8 8)">
        <rect x="1.5" y="4" width="5.2" height="2.2" rx=".5" />
        <rect x="8.6" y="4" width="5.2" height="2.2" rx=".5" />
        <rect x="1.5" y="8.6" width="5.2" height="2.2" rx=".5" />
        <rect x="8.6" y="8.6" width="5.2" height="2.2" rx=".5" />
      </g>
    ),
    islands: (
      <>
        <rect x="1.5" y="3" width="4.6" height="3.6" rx=".7" />
        <rect x="9.9" y="3" width="4.6" height="3.6" rx=".7" />
        <rect x="1.5" y="9" width="4.6" height="3.6" rx=".7" />
        <rect x="9.9" y="9" width="4.6" height="3.6" rx=".7" />
      </>
    ),
    'central-aisle': (
      <>
        <rect x="7" y="1.5" width="2" height="13" rx="1" opacity=".28" />
        <rect x="2" y="2" width="3.4" height="2.8" rx=".5" />
        <rect x="2" y="6.6" width="3.4" height="2.8" rx=".5" />
        <rect x="2" y="11.2" width="3.4" height="2.8" rx=".5" />
        <rect x="10.6" y="2" width="3.4" height="2.8" rx=".5" />
        <rect x="10.6" y="6.6" width="3.4" height="2.8" rx=".5" />
        <rect x="10.6" y="11.2" width="3.4" height="2.8" rx=".5" />
      </>
    ),
    compact: (
      <>
        <rect x="2" y="2.4" width="3.3" height="2" rx=".4" />
        <rect x="6.3" y="2.4" width="3.3" height="2" rx=".4" />
        <rect x="10.6" y="2.4" width="3.3" height="2" rx=".4" />
        <rect x="2" y="5.8" width="3.3" height="2" rx=".4" />
        <rect x="6.3" y="5.8" width="3.3" height="2" rx=".4" />
        <rect x="10.6" y="5.8" width="3.3" height="2" rx=".4" />
        <rect x="2" y="9.2" width="3.3" height="2" rx=".4" />
        <rect x="6.3" y="9.2" width="3.3" height="2" rx=".4" />
        <rect x="10.6" y="9.2" width="3.3" height="2" rx=".4" />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={cn('w-4 h-4 shrink-0 fill-current', className)}
    >
      {strokes[mode] ?? null}
    </svg>
  );
};

const ADVANCED_MODES: ModeDef[] = [
  {
    id: 'perimeter',
    title: 'Perimetral (U)',
    desc: 'Racks contra las paredes con el frente al interior. Libera el centro de la sala para circulación o trabajo.',
    badge: 'Centro libre',
    icon: <ModeGlyph mode="perimeter" className="text-sky-600 dark:text-sky-400" />,
    accent: 'hover:border-sky-400 hover:bg-sky-50/50 dark:hover:bg-sky-950/30',
  },
  {
    id: 'spine',
    title: 'Espina dorsal',
    desc: 'Parejas de filas espalda contra espalda con pasillos anchos entre pares. Base para contención fría/caliente.',
    badge: 'Pasillo frío/caliente',
    icon: <ModeGlyph mode="spine" className="text-cyan-600 dark:text-cyan-400" />,
    accent: 'hover:border-cyan-400 hover:bg-cyan-50/50 dark:hover:bg-cyan-950/30',
  },
  {
    id: 'staggered',
    title: 'Escalonada',
    desc: 'Filas impares desplazadas media celda para romper la línea de pasillos y mejorar la visibilidad.',
    badge: 'Máxima visibilidad',
    icon: <ModeGlyph mode="staggered" className="text-emerald-600 dark:text-emerald-400" />,
    accent: 'hover:border-emerald-400 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30',
  },
  {
    id: 'diagonal',
    title: 'Diagonal',
    desc: 'Malla de racks inclinada un ángulo fijo con pasillos paralelos. Alternativa para salas singulares.',
    badge: 'Ángulo configurable',
    icon: <ModeGlyph mode="diagonal" className="text-rose-600 dark:text-rose-400" />,
    accent: 'hover:border-rose-400 hover:bg-rose-50/50 dark:hover:bg-rose-950/30',
  },
  {
    id: 'islands',
    title: 'Islas',
    desc: 'Clústeres de 2 filas espalda contra espalda separados por pasillos perimetrales amplios.',
    badge: 'Módulos',
    icon: <ModeGlyph mode="islands" className="text-orange-600 dark:text-orange-400" />,
    accent: 'hover:border-orange-400 hover:bg-orange-50/50 dark:hover:bg-orange-950/30',
  },
  {
    id: 'central-aisle',
    title: 'Pasillo central',
    desc: 'Dos líneas de racks enfrentadas frente a frente con un pasillo central despejado, en eje Z o X según el espacio disponible.',
    badge: 'Pasillo despejado',
    icon: <ModeGlyph mode="central-aisle" className="text-indigo-600 dark:text-indigo-400" />,
    accent: 'hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30',
  },
  {
    id: 'compact',
    title: 'Compacta',
    desc: 'Máxima densidad: malla apretada con separación mínima y orientación óptima (0° o 90°).',
    badge: 'Máxima densidad',
    icon: <ModeGlyph mode="compact" className="text-slate-600 dark:text-slate-300" />,
    accent: 'hover:border-slate-500 hover:bg-slate-100/70 dark:hover:bg-slate-800',
  },
];

/** Mini-plano esquemático didáctico para cada modalidad de ordenamiento */
const LayoutPreview: React.FC<{ mode: LayoutMode; angle: number }> = ({ mode, angle }) => {
  const rack = (x: number, y: number, w = 13, h = 8, key?: string | number, rot?: number) => (
    <rect
      key={key}
      x={x}
      y={y}
      width={w}
      height={h}
      rx="1.6"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="0.9"
      transform={rot ? `rotate(${rot} ${x + w / 2} ${y + h / 2})` : undefined}
      className="text-sky-600/80 dark:text-sky-400/80"
    />
  );

  let content: React.ReactNode = null;
  switch (mode) {
    case 'rows':
      content = (
        <>
          {[0, 1, 2].map((c) => rack(8 + c * 22, 11, 13, 8, `r1-${c}`))}
          {[0, 1, 2].map((c) => rack(8 + c * 22, 33, 13, 8, `r2-${c}`))}
        </>
      );
      break;
    case 'columns':
      content = (
        <>
          {[0, 1, 2].map((c) => [0, 1].map((r) => rack(10 + c * 21, 10 + r * 16, 14, 11, `${c}-${r}`)))}
        </>
      );
      break;
    case 'grid':
      content = (
        <>
          {[0, 1, 2].map((c) => [0, 1, 2].map((r) => rack(9 + c * 20, 7 + r * 12, 15, 8, `${c}-${r}`)))}
        </>
      );
      break;
    case 'random':
      content = (
        <>
          {rack(10, 9, 17, 9, 1)}
          {rack(50, 15, 15, 9, 2)}
          {rack(31, 31, 18, 9, 3)}
          {rack(12, 35, 12, 8, 4)}
          {rack(58, 38, 13, 8, 5)}
        </>
      );
      break;
    case 'perimeter':
      content = (
        <>
          {[0, 1, 2].map((i) => rack(10 + i * 22, 5, 16, 7, `n${i}`))}
          {[0, 1].map((i) => rack(6, 15 + i * 14, 7, 12, `w${i}`))}
          {[0, 1].map((i) => rack(77, 15 + i * 14, 7, 12, `e${i}`))}
          {rack(14, 42, 16, 7, 's1')}
          {rack(52, 42, 16, 7, 's2')}
          <rect x="25" y="18" width="40" height="18" rx="3" fill="none" stroke="currentColor" strokeOpacity=".25" strokeDasharray="3 3" />
        </>
      );
      break;
    case 'spine':
      content = (
        <>
          {[0, 1].map((p) => (
            <React.Fragment key={p}>
              {[0, 1, 2].map((c) => rack(8 + p * 40 + c * 10, 12, 8, 10, `a${p}${c}`))}
              {[0, 1, 2].map((c) => rack(8 + p * 40 + c * 10, 30, 8, 10, `b${p}${c}`))}
            </React.Fragment>
          ))}
        </>
      );
      break;
    case 'staggered':
      content = (
        <>
          {[0, 1, 2].map((c) => rack(7 + c * 22, 10, 13, 8, `s1-${c}`))}
          {[0, 1, 2].map((c) => rack(17 + c * 22, 23, 13, 8, `s2-${c}`))}
          {[0, 1, 2].map((c) => rack(7 + c * 22, 36, 13, 8, `s3-${c}`))}
        </>
      );
      break;
    case 'diagonal':
      content = (
        <g transform={`rotate(${angle > 0 ? -angle * 0.55 : Math.abs(angle) * 0.55} 45 27)`}>
          {[0, 1, 2, 3].map((c) => rack(9 + c * 17, 12, 14, 9, `d1${c}`))}
          {[0, 1, 2, 3].map((c) => rack(9 + c * 17, 31, 14, 9, `d2${c}`))}
        </g>
      );
      break;
    case 'islands':
      content = (
        <>
          {[0, 1].map((b) => (
            <React.Fragment key={b}>
              {[0, 1].map((c) => rack(8 + b * 42 + c * 13, 11, 11, 9, `i${b}a${c}`))}
              {[0, 1].map((c) => rack(8 + b * 42 + c * 13, 29, 11, 9, `i${b}b${c}`))}
            </React.Fragment>
          ))}
        </>
      );
      break;
    case 'central-aisle':
      content = (
        <>
          {[0, 1, 2].map((r) => rack(8, 4 + r * 15, 15, 11, `l${r}`))}
          {[0, 1, 2].map((r) => rack(67, 4 + r * 15, 15, 11, `r${r}`))}
          <rect x="42" y="4" width="6" height="46" rx="3" fill="currentColor" opacity=".2" />
        </>
      );
      break;
    case 'compact':
      content = (
        <>
          {[0, 1, 2].map((c) => [0, 1, 2, 3].map((r) => rack(12 + c * 20, 5 + r * 10, 17, 8, `${c}-${r}`)))}
        </>
      );
      break;
    default:
      break;
  }

  return (
    <svg
      viewBox="0 0 90 54"
      aria-hidden="true"
      className="w-[78px] h-[48px] shrink-0 rounded-md bg-slate-100/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700 p-0.5 text-slate-600 dark:text-slate-400"
    >
      {content}
    </svg>
  );
};

export const LayoutModal: React.FC<LayoutModalProps> = ({
  open,
  rackCount,
  racks,
  onClose,
  onApply,
  onRestoreRacks,
}) => {
  const [gap, setGap] = useState(0.18);
  const [aisle, setAisle] = useState(1.1);
  const [respectDoor, setRespectDoor] = useState(true);
  const [islandSize, setIslandSize] = useState(6);
  const [diagonalAngleDeg, setDiagonalAngleDeg] = useState(30);
  const [undoSnapshot, setUndoSnapshot] = useState<RackItem[] | null>(null);
  const [lastApplied, setLastApplied] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setUndoSnapshot(null);
      setLastApplied(null);
    }
  }, [open]);

  const applyMode = (mode: LayoutMode, title: string) => {
    if (rackCount === 0) return;
    setUndoSnapshot(racks.map((r) => ({ ...r })));
    setLastApplied(title);
    onApply(mode, {
      gap,
      aisle,
      respectDoor,
      islandSize,
      diagonalAngleDeg: diagonalAngleDeg,
    });
  };

  const handleUndo = () => {
    if (!undoSnapshot) return;
    onRestoreRacks(undoSnapshot.map((r) => ({ ...r })));
    setUndoSnapshot(null);
    setLastApplied(null);
  };

  const renderCard = (m: ModeDef) => (
    <button
      key={m.id}
      type="button"
      disabled={rackCount === 0}
      onClick={() => applyMode(m.id, m.title)}
      className={cn(
        'group flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-left shadow-2xs transition-all active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed dark:hover:bg-slate-800',
        m.accent
      )}
    >
      <LayoutPreview mode={m.id} angle={diagonalAngleDeg} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-1.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="shrink-0">{m.icon}</span>
              <span className="text-[13px] font-bold text-slate-900 dark:text-white">{m.title}</span>
            </div>
            {m.badge && (
              <span className="inline-block mt-1 text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                {m.badge}
              </span>
            )}
          </div>
          <span className="mt-0.5 inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-900/5 dark:bg-white/10 text-slate-400 group-hover:bg-slate-900 group-hover:text-white dark:group-hover:bg-sky-500 dark:group-hover:text-slate-950 transition-colors shrink-0">
            <svg viewBox="0 0 16 16" className="w-2.5 h-2.5 fill-none stroke-current" strokeWidth="2.2">
              <path d="M6 3.5 10.5 8 6 12.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
        <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug mt-1">{m.desc}</p>
      </div>
    </button>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ordenamiento Automático"
      subtitle={`11 modalidades para distribuir los ${rackCount} racks sin colisiones dentro del recinto`}
      icon={<LayoutGrid className="w-4.5 h-4.5 text-violet-600" />}
      accentClass="bg-gradient-to-r from-violet-600 via-blue-600 to-teal-500"
      maxWidthClass="max-w-3xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-2 min-w-0">
            {undoSnapshot && lastApplied ? (
              <button
                type="button"
                onClick={handleUndo}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 hover:bg-amber-200/80 dark:hover:bg-amber-900/60 shrink-0"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Deshacer “{lastApplied}”
              </button>
            ) : (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Si el espacio es justo, la separación se ajusta automáticamente sin colisiones.
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-400 shrink-0"
          >
            Cerrar
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Modalidades base */}
        <div className="space-y-1.5">
          <h3 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-0.5">
            Clásicas
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {BASE_MODES.map(renderCard)}
          </div>
        </div>

        {/* Modalidades avanzadas */}
        <div className="space-y-1.5">
          <h3 className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-0.5 flex items-center gap-1.5">
            <span>Avanzadas de ingeniería</span>
            <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 text-[9px] font-bold normal-case tracking-normal">
              Nuevas
            </span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ADVANCED_MODES.map(renderCard)}
          </div>
        </div>

        {/* Estado de última aplicación */}
        {lastApplied && (
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-[10.5px] text-emerald-900 dark:text-emerald-200">
            <span className="font-bold">Aplicado:</span>
            <span>{lastApplied}</span>
            <span className="text-emerald-700/80 dark:text-emerald-300/80">· revisa el visor 3D o prueba otra modalidad</span>
          </div>
        )}

        {/* Parámetros de separación */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Separación entre racks</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">{fmtNum(gap)} m</span>
              </div>
              <input
                type="range"
                className="rv-range"
                min={0.05}
                max={1.0}
                step={0.05}
                value={gap}
                onChange={(e) => setGap(Number(e.target.value))}
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Ancho de pasillo principal</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">{fmtNum(aisle)} m</span>
              </div>
              <input
                type="range"
                className="rv-range"
                min={0.5}
                max={2.2}
                step={0.05}
                value={aisle}
                onChange={(e) => setAisle(Number(e.target.value))}
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Racks por isla (modo Islas)</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">{islandSize} u</span>
              </div>
              <input
                type="range"
                className="rv-range"
                min={4}
                max={9}
                step={1}
                value={islandSize}
                onChange={(e) => setIslandSize(Number(e.target.value))}
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200">Inclinación (modo Diagonal)</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-white">{diagonalAngleDeg}°</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[30, -30, 45, -45].map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setDiagonalAngleDeg(a)}
                    className={cn(
                      'py-1 rounded-md text-[10.5px] font-mono font-bold border transition-colors',
                      diagonalAngleDeg === a
                        ? 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 border-slate-900 dark:border-sky-400'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    )}
                  >
                    {a > 0 ? `+${a}°` : `${a}°`}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={respectDoor}
              onChange={(e) => setRespectDoor(e.target.checked)}
              className="w-4 h-4 accent-violet-600 rounded"
            />
            <span>Mantener despejada la zona frente a la puerta Fan Test</span>
          </label>
        </div>
      </div>
    </Modal>
  );
};
