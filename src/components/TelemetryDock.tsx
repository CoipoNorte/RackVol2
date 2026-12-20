import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Pencil,
} from 'lucide-react';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { DockMetricId, EnvironmentConfig, RoomConfig, RoomMetrics } from '../types/rackvol';
import { fmtNum } from '../utils/calculations';
import { cn } from '../utils/cn';
import { FanTestResults } from '../utils/physics';
import { CopyButton } from './CopyButton';

interface TelemetryDockProps {
  room: RoomConfig;
  environment: EnvironmentConfig;
  metrics: RoomMetrics;
  fanTestResults: FanTestResults;
  rackCount: number;
  collapsed: boolean;
  showTooltips?: boolean;
  dockMetrics: Record<DockMetricId, boolean>;
  onCollapsedChange: (collapsed: boolean) => void;
  onCopied: (label: string, value: string) => void;
  onOpenRoom: () => void;
  onOpenEnvironment: () => void;
  onOpenSimulator: () => void;
  onOpenSettings: () => void;
}

interface MetricCellProps {
  id: DockMetricId;
  label: string;
  value: string;
  unit: string;
  copyValue: string;
  copyLabel: string;
  accentBorder: string;
  labelColor: string;
  bgClass?: string;
  valueColor?: string;
  warning?: boolean;
  onCopied: (label: string, value: string) => void;
}

const MetricCell: React.FC<MetricCellProps> = ({
  label,
  value,
  unit,
  copyValue,
  copyLabel,
  accentBorder,
  labelColor,
  bgClass = 'bg-white/95 dark:bg-slate-800/90 dark:border-slate-700/80',
  valueColor = 'text-slate-900 dark:text-slate-50',
  warning = false,
  onCopied,
}) => (
  <div
    className={cn(
      'flex items-center justify-between gap-1 pl-2 pr-1 py-1 sm:py-1.5 rounded-lg border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.03)] min-w-0',
      bgClass,
      'border-l-[3px]',
      accentBorder
    )}
  >
    <div className="min-w-0 flex-1 leading-tight overflow-hidden">
      <div
        className={cn(
          'flex items-center gap-0.5 text-[9.5px] max-[340px]:text-[8.5px] sm:text-[10px] font-semibold tracking-tight whitespace-nowrap',
          labelColor
        )}
      >
        {warning && <AlertTriangle className="w-2.5 h-2.5 text-red-600 dark:text-red-400 shrink-0" />}
        <span className="truncate">{label}</span>
      </div>
      <div className="flex items-baseline gap-0.5 mt-0.5 whitespace-nowrap">
        <span
          className={cn(
            'font-mono font-bold tabular-nums text-[11.5px] max-[340px]:text-[10.5px] sm:text-[13px] leading-none',
            valueColor
          )}
        >
          {value}
        </span>
        <span className="font-sans text-[9px] max-[340px]:text-[8px] sm:text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-none">
          {unit}
        </span>
      </div>
    </div>
    <CopyButton
      value={copyValue}
      label={copyLabel}
      onCopied={onCopied}
      className="w-6 h-6 sm:w-6.5 sm:h-6.5"
      iconClassName="w-3 h-3"
    />
  </div>
);

/**
 * Versión compacta en línea de MetricCell para pantallas de poca altura
 * (móvil apaisado o ventanas bajas): carrusel horizontal de un solo renglón.
 */
const MetricChip: React.FC<MetricCellProps> = ({
  label,
  value,
  unit,
  copyValue,
  copyLabel,
  accentBorder,
  labelColor,
  bgClass = 'bg-white/95 dark:bg-slate-800/90 dark:border-slate-700/80',
  valueColor = 'text-slate-900 dark:text-slate-50',
  warning = false,
  onCopied,
}) => (
  <div
    className={cn(
      'inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-lg border border-slate-200/90 dark:border-slate-700/80 shrink-0 whitespace-nowrap',
      bgClass,
      'border-l-[3px]',
      accentBorder
    )}
  >
    {warning && <AlertTriangle className="w-2.5 h-2.5 text-red-600 dark:text-red-400 shrink-0" />}
    <span className={cn('text-[9px] font-semibold tracking-tight', labelColor)}>{label}</span>
    <span className={cn('font-mono font-bold tabular-nums text-[11px] leading-none', valueColor)}>
      {value}
    </span>
    <span className="text-[8.5px] font-medium text-slate-500 dark:text-slate-400 -ml-0.5 leading-none">
      {unit}
    </span>
    <CopyButton
      value={copyValue}
      label={copyLabel}
      onCopied={onCopied}
      className="w-5.5 h-5.5"
      iconClassName="w-2.5 h-2.5"
    />
  </div>
);

interface DimChipProps {
  axis: string;
  axisColor: string;
  label: string;
  value: string;
  onCopied: (label: string, value: string) => void;
}

const DimChip: React.FC<DimChipProps> = ({ axis, axisColor, label, value, onCopied }) => (
  <div className="inline-flex items-center gap-1 pl-1.5 pr-0.5 py-0.5 max-[340px]:pl-1 rounded-md bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 text-[10.5px] max-[340px]:text-[9.5px] leading-none shrink-0">
    <span className={cn('font-mono font-bold text-[9.5px]', axisColor)}>{axis}</span>
    <span className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-100">
      {value}
    </span>
    <span className="text-[9px] text-slate-400">m</span>
    <CopyButton
      value={value}
      label={label}
      onCopied={onCopied}
      className="w-4.5 h-4.5 max-[340px]:w-4 max-[340px]:h-4"
      iconClassName="w-2.5 h-2.5 max-[340px]:w-2 max-[340px]:h-2"
    />
  </div>
);

export const TelemetryDock: React.FC<TelemetryDockProps> = ({
  room,
  environment,
  metrics,
  fanTestResults,
  rackCount,
  collapsed,
  showTooltips = true,
  dockMetrics,
  onCollapsedChange,
  onCopied,
  onOpenRoom,
  onOpenEnvironment,
  onOpenSimulator,
  onOpenSettings,
}) => {
  const contentRef = useRef<HTMLDivElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const [measuredHeight, setMeasuredHeight] = useState<number>(260);
  const [dragHeight, setDragHeight] = useState<number | null>(null);

  // Publica la altura visible real del panel como variable CSS en el contenedor del visor.
  // Así los controles flotantes del visor se elevan sobre el panel sin redimensionar el canvas WebGL.
  useEffect(() => {
    const section = sectionRef.current;
    const host = section?.parentElement;
    if (!section || !host) return;
    const publish = () => {
      const h = Math.max(0, Math.round(section.getBoundingClientRect().height * 10) / 10);
      host.style.setProperty('--rv-dock-h', `${h}px`);
    };
    publish();
    const ro = new ResizeObserver(publish);
    ro.observe(section);
    window.addEventListener('resize', publish);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', publish);
      host.style.removeProperty('--rv-dock-h');
    };
  }, []);

  // Pantallas de poca altura (móvil apaisado, ventanas bajas): modo chip horizontal
  const isShort = useMediaQuery('(max-height: 479.5px)');

  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startHeight: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    moved: boolean;
  } | null>(null);

  // Medir dinámicamente la altura del contenido para animación y arrastre fluidos
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const measure = () => {
      const h = el.scrollHeight;
      if (h > 40) setMeasuredHeight(h);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [rackCount]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Evitar iniciar arrastre si se toca directamente el botón de copiar del resumen colapsado
    if ((e.target as HTMLElement).closest('button[data-no-drag="true"]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const currentH = collapsed ? 0 : measuredHeight;
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: currentH,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      moved: false,
    };
    setDragHeight(currentH);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dy = e.clientY - d.startY;
    if (Math.abs(dy) >= 5) d.moved = true;

    const now = performance.now();
    const dt = Math.max(1, now - d.lastTime);
    d.velocityY = (e.clientY - d.lastY) / dt; // px/ms (+ = hacia abajo)
    d.lastY = e.clientY;
    d.lastTime = now;

    const nextH = Math.max(0, Math.min(measuredHeight, d.startHeight - dy));
    setDragHeight(nextH);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (!d.moved) {
      // Toque / clic simple alterna abierto <-> oculto
      setDragHeight(null);
      onCollapsedChange(!collapsed);
      return;
    }

    const finalH = Math.max(0, Math.min(measuredHeight, d.startHeight - (e.clientY - d.startY)));
    // Decisión natural por velocidad de flick o umbral de posición
    let nextCollapsed = finalH < measuredHeight * 0.55;
    if (d.velocityY > 0.35) nextCollapsed = true;
    else if (d.velocityY < -0.35) nextCollapsed = false;

    setDragHeight(null);
    onCollapsedChange(nextCollapsed);
  };

  const tallestExceeds = metrics.racksAboveProtected.length > 0;
  const hasFeatureWarnings = metrics.featureWarnings.length > 0;
  const featureWarningsText = metrics.featureWarnings.join(' · ');
  const tallestVal = metrics.tallestRack ? fmtNum(metrics.tallestRack.height) : '0.00';
  const holdTimeText =
    fanTestResults.estimatedHoldTimeMin === null
      ? '—'
      : fmtNum(fanTestResults.estimatedHoldTimeMin, 1);
  const holdTimeAccent =
    fanTestResults.holdTimeStatus !== 'estimated'
      ? 'neutral'
      : fanTestResults.aboveReferenceTime
        ? 'reference'
        : 'attention';

  const volumeCells: MetricCellProps[] = [
    {
      id: 'netVolume',
      label: 'Vol. neto',
      value: fmtNum(metrics.netVolume),
      unit: 'm³',
      copyValue: fmtNum(metrics.netVolume),
      copyLabel: 'Volumen neto (m³)',
      accentBorder: 'border-l-blue-600 dark:border-l-blue-400',
      labelColor: 'text-blue-700 dark:text-blue-300',
      bgClass: 'bg-blue-50/80 border-blue-200/90 dark:bg-blue-950/55 dark:border-blue-800/80',
      valueColor: 'text-blue-950 dark:text-blue-100',
      onCopied,
    },
    {
      id: 'grossVolume',
      label: 'Vol. bruto',
      value: fmtNum(metrics.grossVolume),
      unit: 'm³',
      copyValue: fmtNum(metrics.grossVolume),
      copyLabel: 'Volumen bruto (m³)',
      accentBorder: 'border-l-slate-600 dark:border-l-slate-400',
      labelColor: 'text-slate-600 dark:text-slate-300',
      onCopied,
    },
    {
      id: 'floorArea',
      label: 'Área',
      value: fmtNum(metrics.floorArea),
      unit: 'm²',
      copyValue: fmtNum(metrics.floorArea),
      copyLabel: 'Área de planta (m²)',
      accentBorder: 'border-l-cyan-600 dark:border-l-cyan-400',
      labelColor: 'text-cyan-700 dark:text-cyan-300',
      onCopied,
    },
    {
      id: 'racks',
      label: `Racks (${rackCount})`,
      value: fmtNum(metrics.racksVolume),
      unit: 'm³',
      copyValue: fmtNum(metrics.racksVolume),
      copyLabel: 'Volumen de racks (m³)',
      accentBorder: 'border-l-amber-500 dark:border-l-amber-400',
      labelColor: 'text-amber-700 dark:text-amber-300',
      onCopied,
    },
    {
      id: 'protectedHeight',
      label: 'H. protegida',
      value: fmtNum(metrics.effectiveProtectedHeight),
      unit: 'm',
      copyValue: fmtNum(metrics.effectiveProtectedHeight),
      copyLabel: 'Altura protegida efectiva (m)',
      accentBorder: 'border-l-emerald-600 dark:border-l-emerald-400',
      labelColor: 'text-emerald-700 dark:text-emerald-300',
      bgClass: 'bg-emerald-50/70 border-emerald-200/85 dark:bg-emerald-950/50 dark:border-emerald-800/80',
      valueColor: 'text-emerald-950 dark:text-emerald-100',
      warning: metrics.featureWarnings.length > 0,
      onCopied,
    },
    {
      id: 'tallestRack',
      label: 'Rack máx.',
      value: tallestVal,
      unit: 'm',
      copyValue: tallestVal,
      copyLabel: 'Altura rack más alto (m)',
      accentBorder: tallestExceeds
        ? 'border-l-red-600 dark:border-l-red-400'
        : 'border-l-orange-500 dark:border-l-orange-400',
      labelColor: tallestExceeds
        ? 'text-red-700 dark:text-red-300'
        : 'text-orange-700 dark:text-orange-300',
      bgClass: tallestExceeds
        ? 'bg-red-50/85 border-red-200 dark:bg-red-950/55 dark:border-red-800'
        : 'bg-white/95 dark:bg-slate-800/90 dark:border-slate-700/80',
      valueColor: tallestExceeds
        ? 'text-red-900 dark:text-red-100'
        : 'text-slate-900 dark:text-slate-50',
      warning: tallestExceeds,
      onCopied,
    },
  ];

  const envCells: MetricCellProps[] = [
    {
      id: 'elevation',
      label: 'Elevación',
      value: fmtNum(environment.elevationMsnm, 0),
      unit: 'msnm',
      copyValue: fmtNum(environment.elevationMsnm, 0),
      copyLabel: 'Altura geológica (msnm)',
      accentBorder: 'border-l-violet-600 dark:border-l-violet-400',
      labelColor: 'text-violet-700 dark:text-violet-300',
      onCopied,
    },
    {
      id: 'tempCurrent',
      label: 'T. actual',
      value: fmtNum(environment.tempCurrent, 1),
      unit: '°C',
      copyValue: fmtNum(environment.tempCurrent, 1),
      copyLabel: 'Temperatura actual (°C)',
      accentBorder: 'border-l-rose-500 dark:border-l-rose-400',
      labelColor: 'text-rose-700 dark:text-rose-300',
      onCopied,
    },
    {
      id: 'tempMedian',
      label: 'T. mediana',
      value: fmtNum(environment.tempMedian, 1),
      unit: '°C',
      copyValue: fmtNum(environment.tempMedian, 1),
      copyLabel: 'Temperatura mediana anual (°C)',
      accentBorder: 'border-l-orange-600 dark:border-l-orange-400',
      labelColor: 'text-orange-700 dark:text-orange-300',
      onCopied,
    },
    {
      id: 'humidityCurrent',
      label: 'H. actual',
      value: fmtNum(environment.humidityCurrent, 0),
      unit: '%',
      copyValue: fmtNum(environment.humidityCurrent, 1),
      copyLabel: 'Humedad actual (%)',
      accentBorder: 'border-l-sky-600 dark:border-l-sky-400',
      labelColor: 'text-sky-700 dark:text-sky-300',
      onCopied,
    },
    {
      id: 'humidityMedian',
      label: 'H. mediana',
      value: fmtNum(environment.humidityMedian, 0),
      unit: '%',
      copyValue: fmtNum(environment.humidityMedian, 1),
      copyLabel: 'Humedad mediana anual (%)',
      accentBorder: 'border-l-teal-600 dark:border-l-teal-400',
      labelColor: 'text-teal-700 dark:text-teal-300',
      onCopied,
    },
    {
      id: 'holdTime',
      label: 'HT est.',
      value: holdTimeText,
      unit: 'min',
      copyValue: holdTimeText,
      copyLabel: 'Hold Time estimado (min; modelo educativo)',
      accentBorder:
        holdTimeAccent === 'reference'
          ? 'border-l-emerald-500 dark:border-l-emerald-400'
          : holdTimeAccent === 'attention'
            ? 'border-l-amber-500 dark:border-l-amber-400'
            : 'border-l-slate-500 dark:border-l-slate-400',
      labelColor:
        holdTimeAccent === 'reference'
          ? 'text-emerald-700 dark:text-emerald-300'
          : holdTimeAccent === 'attention'
            ? 'text-amber-700 dark:text-amber-300'
            : 'text-slate-600 dark:text-slate-300',
      bgClass: 'bg-white/95 dark:bg-slate-800/90 dark:border-slate-700/80',
      onCopied,
    },
  ];

  const visibleVolumeCells = volumeCells.filter((cell) => dockMetrics[cell.id]);
  const visibleEnvCells = envCells.filter((cell) => dockMetrics[cell.id]);
  const visibleCells = [...visibleVolumeCells, ...visibleEnvCells];
  const noVisibleMetrics = visibleCells.length === 0;

  const emptyState = (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-3 py-2 text-center">
      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
        No hay métricas visibles en el panel inferior.
      </span>
      <button
        type="button"
        onClick={onOpenSettings}
        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-400 transition-colors"
      >
        Abrir Configuración
      </button>
    </div>
  );

  const isDragging = dragHeight !== null;
  const effectiveMaxH = isDragging ? dragHeight : collapsed ? 0 : measuredHeight + 16;
  const openRatio = measuredHeight > 0 ? Math.min(1, effectiveMaxH / measuredHeight) : 0;

  return (
    <section
      ref={sectionRef}
      aria-label="Datos calculados y parámetros Fan Test"
      className={cn(
        'absolute inset-x-0 bottom-0 z-20 border-t border-slate-200/95 dark:border-slate-800',
        'bg-slate-100/94 dark:bg-slate-900/94 backdrop-blur-md',
        'shadow-[0_-3px_14px_rgba(15,23,42,0.08)] dark:shadow-[0_-4px_18px_rgba(0,0,0,0.45)]',
        'pb-[env(safe-area-inset-bottom)]'
      )}
    >
      {/* Barra superior deslizable / arrastrable (agarre táctil y de mouse) */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={!collapsed}
        aria-label={
          collapsed
            ? 'Arrastra hacia arriba o toca para mostrar los datos'
            : 'Arrastra hacia abajo o toca para ocultar los datos'
        }
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onCollapsedChange(!collapsed);
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ touchAction: 'none' }}
        className={cn(
          'group relative flex items-center justify-between gap-2 px-2.5 sm:px-3.5 select-none cursor-grab active:cursor-grabbing border-b border-slate-200/70 dark:border-slate-800/80 hover:bg-slate-200/50 dark:hover:bg-slate-800/60 transition-colors',
          collapsed ? 'h-11 sm:h-8 pt-2 sm:pt-0' : 'h-8 sm:h-7',
          isShort && 'h-8'
        )}
      >
        {/* Pestaña superior estilo hoja táctil (solo visible arriba sin chocar con textos) */}
        <div
          className={cn(
            'pointer-events-none absolute left-1/2 -translate-x-1/2 w-10 h-1 rounded-full bg-slate-400/75 dark:bg-slate-500 group-hover:bg-sky-500 dark:group-hover:bg-sky-400 transition-colors',
            collapsed ? 'top-1.5 sm:top-1/2 sm:-translate-y-1/2' : 'top-1/2 -translate-y-1/2'
          )}
        />

        {/* Resumen compacto a la izquierda cuando está oculto o semi-cerrado */}
        <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
          <span
            className={cn(
              'inline-flex items-center gap-1 text-[10.5px] max-[340px]:text-[9.5px] font-bold font-mono tabular-nums whitespace-nowrap min-w-0',
              collapsed ? 'text-blue-700 dark:text-sky-300' : 'text-slate-500 dark:text-slate-400'
            )}
          >
            {collapsed ? (
              <>
                <span className="font-sans font-semibold text-slate-600 dark:text-slate-400">Neto</span>
                <span className="truncate">{fmtNum(metrics.netVolume)} m³</span>
                <span className="hidden min-[380px]:inline text-slate-300 dark:text-slate-600">·</span>
                <span className="hidden min-[380px]:inline text-emerald-700 dark:text-emerald-400">
                  Hp {fmtNum(metrics.effectiveProtectedHeight)}m
                </span>
                <span className="hidden sm:inline text-slate-300 dark:text-slate-600">·</span>
                <span className="hidden sm:inline text-amber-700 dark:text-amber-400">
                  HT~ {holdTimeText}m
                </span>
              </>
            ) : (
              <span className="font-sans text-[10px] font-semibold uppercase tracking-wider">
                Datos Fan Test
              </span>
            )}
          </span>
          {collapsed && (
            <button
              type="button"
              data-no-drag="true"
              onClick={(e) => {
                e.stopPropagation();
                void navigator.clipboard?.writeText(fmtNum(metrics.netVolume));
                onCopied('Volumen neto (m³)', fmtNum(metrics.netVolume));
              }}
              aria-label="Copiar volumen neto"
              className="inline-flex items-center justify-center w-5 h-5 rounded text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700"
            >
              <span className="sr-only">Copiar</span>
              <svg viewBox="0 0 24 24" className="w-3 h-3 fill-none stroke-current" strokeWidth="2">
                <rect x="9" y="9" width="13" height="13" rx="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
            </button>
          )}
          {hasFeatureWarnings && (
            <button
              type="button"
              data-no-drag="true"
              title={showTooltips ? featureWarningsText : undefined}
              aria-label={`Advertencias de estructura: ${featureWarningsText}. Abrir recinto`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenRoom();
              }}
              className="inline-flex items-center justify-center w-5 h-5 shrink-0 rounded text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Indicador derecha: abrir / ocultar */}
        <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
          <span className="hidden sm:inline">
            {collapsed ? 'Desliza o toca para mostrar' : 'Desliza para ocultar'}
          </span>
          {collapsed ? (
            <ChevronUp className="w-4 h-4 text-slate-600 dark:text-slate-300" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-600 dark:text-slate-300" />
          )}
        </div>
      </div>

      {/* Contenedor colapsable animado */}
      <div
        style={{
          maxHeight: `${effectiveMaxH}px`,
          opacity: isDragging ? Math.max(0.15, openRatio) : collapsed ? 0 : 1,
        }}
        className={cn(
          'overflow-hidden',
          !isDragging && 'transition-[max-height,opacity] duration-250 ease-out'
        )}
      >
        <div ref={contentRef} className="px-2 sm:px-3 pt-1.5 pb-2">
          {/* Modo pantallas bajas (móvil apaisado / ventanas cortas): chips en un solo renglón desplazable */}
          {isShort && (
            <>
              {hasFeatureWarnings && (
                <button
                  type="button"
                  onClick={onOpenRoom}
                  title={showTooltips ? featureWarningsText : undefined}
                  className="mb-1 flex w-full items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-left text-[9.5px] text-amber-900 dark:text-amber-200"
                >
                  <AlertTriangle className="w-3 h-3 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span className="truncate">{featureWarningsText}</span>
                  <span className="ml-auto shrink-0 font-semibold underline">Revisar</span>
                </button>
              )}
              {noVisibleMetrics ? (
                emptyState
              ) : (
                <div
                  className="flex items-center gap-1.5 overflow-x-auto rv-no-scrollbar pb-0.5 -mx-0.5 px-0.5"
                  aria-label="Métricas principales en carrusel horizontal"
                >
                  {visibleCells.map((cell) => (
                    <MetricChip key={cell.id} {...cell} />
                  ))}
                </div>
              )}
            </>
          )}

          {/* Vista escritorio / tablet: dos paneles inferiores diferenciados */}
          {!isShort && (
          <>
          {hasFeatureWarnings && (
            <div className="mb-1 flex items-start gap-1.5 px-2 py-1 rounded-lg bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[10px] text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>{featureWarningsText}</span>
            </div>
          )}
          <div
            className={cn(
              'hidden md:grid gap-2.5 max-w-[1680px] mx-auto',
              visibleVolumeCells.length > 0 && visibleEnvCells.length > 0
                ? 'md:grid-cols-2'
                : 'md:grid-cols-1'
            )}
          >
            {noVisibleMetrics && <div className="md:col-span-2">{emptyState}</div>}
            {/* Panel 1: Volumen y Geometría del Terrario */}
            {visibleVolumeCells.length > 0 && (
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center justify-between gap-2 px-0.5 h-6">
                <button
                  type="button"
                  onClick={onOpenRoom}
                  className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
                  <span>Volumen y Terrario</span>
                  <Pencil className="w-2.5 h-2.5 opacity-60" />
                </button>
                <div className="flex items-center gap-1">
                  <DimChip
                    axis="An"
                    axisColor="text-red-600 dark:text-red-400"
                    label="Ancho (m)"
                    value={fmtNum(room.width)}
                    onCopied={onCopied}
                  />
                  <DimChip
                    axis="La"
                    axisColor="text-blue-600 dark:text-blue-400"
                    label="Largo (m)"
                    value={fmtNum(room.length)}
                    onCopied={onCopied}
                  />
                  <DimChip
                    axis="Al"
                    axisColor="text-green-600 dark:text-green-400"
                    label="Alto (m)"
                    value={fmtNum(room.height)}
                    onCopied={onCopied}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 2xl:grid-cols-6 gap-1.5">
                {visibleVolumeCells.map((cell) => (
                  <MetricCell key={cell.id} {...cell} />
                ))}
              </div>
            </div>
            )}

            {/* Panel 2: Parámetros Ambientales y Fan Test */}
            {visibleEnvCells.length > 0 && (
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex items-center justify-between gap-2 px-0.5 h-6">
                <button
                  type="button"
                  onClick={onOpenEnvironment}
                  className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 hover:text-violet-700 dark:hover:text-violet-400 transition-colors"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-600 dark:bg-violet-400" />
                  <span>Ambiente · Fan Test Integrity</span>
                  <Pencil className="w-2.5 h-2.5 opacity-60" />
                </button>
                <button
                  type="button"
                  onClick={onOpenSimulator}
                  className="text-[10px] text-teal-700 dark:text-teal-400 hover:underline font-semibold hidden lg:inline"
                >
                  Vol. prot.: {fmtNum(metrics.protectedNetVolume)} m³ · Simular
                </button>
              </div>
              <div className="grid grid-cols-3 2xl:grid-cols-6 gap-1.5">
                {visibleEnvCells.map((cell) => (
                  <MetricCell key={cell.id} {...cell} />
                ))}
              </div>
            </div>
            )}
          </div>

          {/* Vista móvil vertical: franja de dimensiones + cuadrícula siempre legible */}
          <div className="flex md:hidden flex-col gap-1">
            <div className="flex items-center justify-between gap-1 px-0.5 min-w-0">
              <button
                type="button"
                onClick={onOpenRoom}
                title={showTooltips ? `Editar ${room.name}` : undefined}
                className="hidden min-[400px]:inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 min-w-0"
              >
                <span className="truncate max-w-[120px]">{room.name}</span>
                <Pencil className="w-2.5 h-2.5 opacity-65 shrink-0" />
              </button>
              <span className="min-[400px]:hidden max-[300px]:hidden text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                Datos
              </span>
              <div className="flex items-center gap-1 min-w-0 overflow-x-auto rv-no-scrollbar">
                <DimChip
                  axis="X"
                  axisColor="text-red-600 dark:text-red-400"
                  label="Ancho (m)"
                  value={fmtNum(room.width)}
                  onCopied={onCopied}
                />
                <DimChip
                  axis="Z"
                  axisColor="text-blue-600 dark:text-blue-400"
                  label="Largo (m)"
                  value={fmtNum(room.length)}
                  onCopied={onCopied}
                />
                <DimChip
                  axis="Y"
                  axisColor="text-green-600 dark:text-green-400"
                  label="Alto (m)"
                  value={fmtNum(room.height)}
                  onCopied={onCopied}
                />
              </div>
            </div>
            {noVisibleMetrics ? (
              emptyState
            ) : (
              <div
                className={cn(
                  'grid gap-1',
                  visibleCells.length === 1
                    ? 'grid-cols-1'
                    : 'grid-cols-3 max-[355px]:grid-cols-2'
                )}
              >
                {visibleCells.map((cell) => (
                  <MetricCell key={cell.id} {...cell} />
                ))}
              </div>
            )}
          </div>
          </>
          )}
        </div>
      </div>
    </section>
  );
};
