import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpen,
  Box,
  ClipboardList,
  DoorOpen,
  FlaskConical,
  FolderKanban,
  Gauge,
  Layers,
  LayoutGrid,
  Moon,
  Plus,
  Redo2,
  SlidersHorizontal,
  Square,
  Sun,
  Undo2,
  Wind,
} from 'lucide-react';
import {
  AirflowMode,
  GasAgent,
  GasPhase,
  getGasAgentSpec,
  RackDimensions,
  ThemeMode,
} from '../types/rackvol';
import { fmtNum } from '../utils/calculations';
import { cn } from '../utils/cn';

export type SaveStatus = 'loading' | 'saving' | 'saved';

export type ActiveToolId =
  | 'room'
  | 'door'
  | 'racks'
  | 'layout'
  | 'fantest'
  | 'readings'
  | 'agents'
  | 'pressure'
  | 'discharge'
  | 'learn'
  | 'summary'
  | 'settings'
  | 'projects'
  | null;

interface TopBarProps {
  rackCount: number;
  objectCount: number;
  nextTemplate: RackDimensions;
  gasAgent: GasAgent;
  gasPhase: GasPhase;
  airflowMode: AirflowMode;
  targetPressurePa: number;
  theme: ThemeMode;
  saveStatus: SaveStatus;
  activeTool?: ActiveToolId;
  showTooltips?: boolean;
  projectName: string;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenProjects: () => void;
  onOpenRoom: () => void;
  onOpenDoor: () => void;
  onOpenRacks: () => void;
  onQuickAddRack: () => void;
  onOpenLayout: () => void;
  onToggleAirflow: (mode: Exclude<AirflowMode, 'idle'>) => void;
  onToggleGas: () => void;
  onOpenSimulator: (tab: 'pressure' | 'fantest' | 'readings' | 'agents' | 'learn') => void;
  onOpenSummary: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
}

interface ScrollState {
  isOverflowing: boolean;
  canScrollLeft: boolean;
  canScrollRight: boolean;
  thumbWidthPct: number;
  thumbLeftPct: number;
}

const INITIAL_SCROLL: ScrollState = {
  isOverflowing: false,
  canScrollLeft: false,
  canScrollRight: false,
  thumbWidthPct: 100,
  thumbLeftPct: 0,
};

const DRAG_THRESHOLD_PX = 6;

export const TopBar: React.FC<TopBarProps> = ({
  rackCount,
  objectCount,
  nextTemplate,
  gasAgent,
  gasPhase,
  airflowMode,
  targetPressurePa,
  theme,
  saveStatus,
  activeTool = null,
  showTooltips = true,
  projectName,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenProjects,
  onOpenRoom,
  onOpenDoor,
  onOpenRacks,
  onQuickAddRack,
  onOpenLayout,
  onToggleAirflow,
  onToggleGas,
  onOpenSimulator,
  onOpenSummary,
  onToggleTheme,
  onOpenSettings,
}) => {
  const scrollRef = useRef<HTMLElement | null>(null);
  const rafMeasureRef = useRef<number | null>(null);
  const inertiaRafRef = useRef<number | null>(null);
  const suppressClickUntilRef = useRef(0);
  const isOverflowingRef = useRef(false);

  const [scrollState, setScrollState] = useState<ScrollState>(INITIAL_SCROLL);
  const [isDragging, setIsDragging] = useState(false);

  const gasRunning = gasPhase !== 'idle';
  const isPressurizing = airflowMode === 'pressurize';
  const isDepressurizing = airflowMode === 'depressurize';
  const isDark = theme === 'dark';
  const agentSpec = getGasAgentSpec(gasAgent);
  const tplHint = `${fmtNum(nextTemplate.width)}×${fmtNum(nextTemplate.depth)}×${fmtNum(nextTemplate.height)} m`;

  const stopInertia = useCallback(() => {
    if (inertiaRafRef.current !== null) {
      cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = null;
    }
  }, []);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const clientW = el.clientWidth;
    const scrollW = el.scrollWidth;
    const scrollL = el.scrollLeft;

    const isOverflowing = scrollW > clientW + 3;
    isOverflowingRef.current = isOverflowing;

    const maxScroll = Math.max(0, scrollW - clientW);
    const canScrollLeft = isOverflowing && scrollL > 3;
    const canScrollRight = isOverflowing && maxScroll - scrollL > 3;
    const thumbWidthPct = scrollW > 0 ? Math.max(14, Math.min(100, (clientW / scrollW) * 100)) : 100;
    const progress = maxScroll > 0 ? Math.max(0, Math.min(1, scrollL / maxScroll)) : 0;
    const thumbLeftPct = progress * (100 - thumbWidthPct);

    setScrollState((prev) => {
      if (
        prev.isOverflowing === isOverflowing &&
        prev.canScrollLeft === canScrollLeft &&
        prev.canScrollRight === canScrollRight &&
        Math.abs(prev.thumbWidthPct - thumbWidthPct) < 0.25 &&
        Math.abs(prev.thumbLeftPct - thumbLeftPct) < 0.25
      ) {
        return prev;
      }
      return { isOverflowing, canScrollLeft, canScrollRight, thumbWidthPct, thumbLeftPct };
    });
  }, []);

  const scheduleMeasure = useCallback(() => {
    if (rafMeasureRef.current !== null) return;
    rafMeasureRef.current = requestAnimationFrame(() => {
      rafMeasureRef.current = null;
      updateScrollState();
    });
  }, [updateScrollState]);

  useEffect(() => {
    updateScrollState();
    const el = scrollRef.current;
    if (!el) return;

    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(el);
    window.addEventListener('resize', scheduleMeasure);
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) scheduleMeasure();
    });

    return () => {
      cancelled = true;
      ro.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [
    updateScrollState,
    scheduleMeasure,
    rackCount,
    gasAgent,
    gasPhase,
    airflowMode,
    targetPressurePa,
    theme,
  ]);

  // Rueda vertical del ratón -> desplazamiento horizontal inmediato sin retardo
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 2) return;
      const scale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? el.clientWidth * 0.8 : 1;
      const dx = e.deltaX * scale;
      const dy = e.deltaY * scale;
      if (Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) > 0) {
        e.preventDefault();
        stopInertia();
        el.scrollLeft += dy;
        scheduleMeasure();
      } else if (Math.abs(dx) > 0) {
        stopInertia();
        scheduleMeasure();
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [scheduleMeasure, stopInertia]);

  useEffect(() => {
    return () => {
      if (rafMeasureRef.current !== null) cancelAnimationFrame(rafMeasureRef.current);
      stopInertia();
    };
  }, [stopInertia]);

  // Arrastre con ratón con inercia suave (en táctil el navegador usa momentum nativo)
  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = scrollRef.current;
    if (!el || !isOverflowingRef.current) return;

    stopInertia();
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startScrollLeft = el.scrollLeft;
    let lastX = startX;
    let lastTime = performance.now();
    let velocity = 0;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) >= DRAG_THRESHOLD_PX) {
        moved = true;
        setIsDragging(true);
      }
      if (!moved) return;

      ev.preventDefault();
      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      velocity = velocity * 0.65 + ((ev.clientX - lastX) / dt) * 0.35;
      lastX = ev.clientX;
      lastTime = now;

      el.scrollLeft = startScrollLeft - dx;
      scheduleMeasure();
    };

    const cleanup = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      setIsDragging(false);

      if (!moved) return;
      suppressClickUntilRef.current = performance.now() + 140;

      if (Math.abs(velocity) > 0.22) {
        let v = Math.max(-2.8, Math.min(2.8, velocity));
        let prevT = performance.now();
        const step = (now: number) => {
          const dt = Math.min(32, Math.max(1, now - prevT));
          prevT = now;
          const prevLeft = el.scrollLeft;
          el.scrollLeft -= v * dt;
          v *= Math.pow(0.92, dt / 16);
          scheduleMeasure();
          if (Math.abs(v) > 0.04 && Math.abs(el.scrollLeft - prevLeft) > 0.2) {
            inertiaRafRef.current = requestAnimationFrame(step);
          } else {
            inertiaRafRef.current = null;
          }
        };
        inertiaRafRef.current = requestAnimationFrame(step);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  // Suprime clic accidental si el usuario solo arrastró el carrusel
  const handleClickCapture = (e: React.MouseEvent<HTMLElement>) => {
    if (performance.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
    const el = scrollRef.current;
    if (!el) return;
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    if (buttons.length === 0) return;
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = idx < 0 ? 0 : Math.min(buttons.length - 1, idx + 1);
    else if (e.key === 'ArrowLeft') nextIdx = idx <= 0 ? 0 : idx - 1;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = buttons.length - 1;
    if (nextIdx !== idx || idx < 0) {
      e.preventDefault();
      const target = buttons[nextIdx];
      target.focus();
      target.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  };

  const revealIfEdge = (e: React.SyntheticEvent<HTMLButtonElement>) => {
    if (!isOverflowingRef.current) return;
    e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
  };

  const tip = (text: string) => (showTooltips ? text : undefined);

  const pillBase =
    'inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-lg text-[11.5px] sm:text-xs font-semibold border whitespace-nowrap shrink-0 transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60';

  const activeRing = 'ring-2 ring-slate-900/18 dark:ring-sky-400/50';

  const divider = (
    <span className="h-4 w-px bg-slate-200 dark:bg-slate-700/80 shrink-0 mx-0.5" aria-hidden="true" />
  );

  return (
    <header
      className={cn(
        'relative z-20 flex items-center h-11 sm:h-12 shrink-0 select-none',
        'bg-white/92 dark:bg-slate-900/94 backdrop-blur-md',
        'border-b border-slate-200/90 dark:border-slate-800',
        'shadow-[0_1px_10px_rgba(15,23,42,0.06)] dark:shadow-[0_1px_14px_rgba(0,0,0,0.42)]',
        'pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]'
      )}
      aria-label="Barra de opciones y herramientas"
    >
      {/* Máscara izquierda suave */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute left-0 top-0 bottom-0 w-7 sm:w-10 z-10 transition-opacity duration-200',
          'bg-gradient-to-r from-white/95 dark:from-slate-900/95 to-transparent',
          scrollState.canScrollLeft ? 'opacity-100' : 'opacity-0'
        )}
      />

      {/* Carrusel único, simple, táctil y arrastrable */}
      <nav
        ref={scrollRef}
        role="toolbar"
        aria-label="Herramientas principales en carrusel"
        aria-orientation="horizontal"
        onScroll={scheduleMeasure}
        onPointerDown={handlePointerDown}
        onClickCapture={handleClickCapture}
        onKeyDown={handleKeyDown}
        style={{
          touchAction: 'pan-x',
          overscrollBehaviorX: 'contain',
          WebkitOverflowScrolling: 'touch',
        }}
        className={cn(
          'flex items-center gap-1.5 w-full h-full px-2.5 sm:px-3 overflow-x-auto rv-no-scrollbar',
          scrollState.isOverflowing ? 'justify-start' : 'justify-center',
          scrollState.isOverflowing && (isDragging ? 'cursor-grabbing' : 'sm:cursor-grab')
        )}
      >
        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onOpenProjects();
          }}
          onFocus={revealIfEdge}
          aria-pressed={activeTool === 'projects'}
          title={tip(`Proyectos guardados · actual: ${projectName}`)}
          className={cn(
            pillBase,
            'text-slate-800 bg-slate-100/90 hover:bg-slate-200 border-slate-300/90',
            'dark:text-slate-100 dark:bg-slate-800/80 dark:hover:bg-slate-700 dark:border-slate-600',
            activeTool === 'projects' && activeRing
          )}
        >
          <FolderKanban className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
          <span>Proyectos</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onUndo();
          }}
          onFocus={revealIfEdge}
          disabled={!canUndo}
          aria-label="Deshacer último cambio"
          title={tip('Deshacer (Ctrl+Z)')}
          className={cn(
            'inline-flex items-center justify-center w-8 h-8 rounded-lg border shrink-0 transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60',
            'text-slate-700 bg-white hover:bg-slate-100 border-slate-200 dark:text-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 dark:border-slate-700',
            'disabled:opacity-35 disabled:cursor-not-allowed'
          )}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onRedo();
          }}
          onFocus={revealIfEdge}
          disabled={!canRedo}
          aria-label="Rehacer cambio"
          title={tip('Rehacer (Ctrl+Shift+Z / Ctrl+Y)')}
          className={cn(
            'inline-flex items-center justify-center w-8 h-8 rounded-lg border shrink-0 transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/60',
            'text-slate-700 bg-white hover:bg-slate-100 border-slate-200 dark:text-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 dark:border-slate-700',
            'disabled:opacity-35 disabled:cursor-not-allowed'
          )}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        {divider}

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onOpenRoom();
          }}
          onFocus={revealIfEdge}
          aria-pressed={activeTool === 'room'}
          className={cn(
            pillBase,
            'text-indigo-900 bg-indigo-50/90 hover:bg-indigo-100 border-indigo-200/90',
            'dark:text-indigo-200 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 dark:border-indigo-700/70',
            activeTool === 'room' && activeRing
          )}
        >
          <Box className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>Recinto</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onOpenDoor();
          }}
          onFocus={revealIfEdge}
          aria-pressed={activeTool === 'door'}
          className={cn(
            pillBase,
            'text-rose-900 bg-rose-50/90 hover:bg-rose-100 border-rose-200/90',
            'dark:text-rose-200 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 dark:border-rose-700/70',
            activeTool === 'door' && activeRing
          )}
        >
          <span className="relative inline-flex">
            <DoorOpen className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            <span className="absolute -bottom-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-yellow-400 ring-1 ring-rose-700" />
          </span>
          <span>Puerta</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onOpenRacks();
          }}
          onFocus={revealIfEdge}
          aria-pressed={activeTool === 'racks'}
          title={tip(
            `Inventario del recinto: ${rackCount} rack(s) y ${objectCount} mobiliario/equipo(s)`
          )}
          className={cn(
            pillBase,
            'text-amber-900 bg-amber-50/90 hover:bg-amber-100 border-amber-200/90',
            'dark:text-amber-200 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 dark:border-amber-700/70',
            activeTool === 'racks' && activeRing
          )}
        >
          <Layers className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>Inventario</span>
          <span className="px-1.5 py-0.2 rounded-full text-[10.5px] font-mono font-bold bg-amber-200/80 dark:bg-amber-800/80 text-amber-950 dark:text-amber-100">
            {rackCount + objectCount}
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onQuickAddRack();
          }}
          onFocus={revealIfEdge}
          title={tip(
            rackCount === 0
              ? `Agregar primer rack estándar (${tplHint})`
              : `Agregar rack heredando último (${tplHint})`
          )}
          className={cn(
            pillBase,
            'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border-emerald-300/90',
            'dark:text-emerald-200 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 dark:border-emerald-700/70'
          )}
        >
          <Plus className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" strokeWidth={2.5} />
          <span>Rack</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onOpenLayout();
          }}
          onFocus={revealIfEdge}
          disabled={rackCount === 0}
          aria-pressed={activeTool === 'layout'}
          className={cn(
            pillBase,
            'text-violet-900 bg-violet-50/90 hover:bg-violet-100 border-violet-200/90 disabled:opacity-45 disabled:cursor-not-allowed',
            'dark:text-violet-200 dark:bg-violet-950/60 dark:hover:bg-violet-900/60 dark:border-violet-700/70',
            activeTool === 'layout' && activeRing
          )}
        >
          <LayoutGrid className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
          <span>Ordenar</span>
        </button>

        {divider}

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onToggleAirflow('pressurize');
          }}
          onFocus={revealIfEdge}
          aria-pressed={isPressurizing}
          title={tip('Simular presurización positiva (+Pa)')}
          className={cn(
            pillBase,
            isPressurizing
              ? 'bg-cyan-600 text-white border-cyan-500 shadow-sm ring-2 ring-cyan-400/50'
              : 'text-cyan-900 bg-cyan-50/90 hover:bg-cyan-100 border-cyan-200/90 dark:text-cyan-200 dark:bg-cyan-950/55 dark:hover:bg-cyan-900/60 dark:border-cyan-700/70'
          )}
        >
          {isPressurizing ? (
            <Square className="w-3 h-3 fill-current" />
          ) : (
            <ArrowDownToLine className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
          )}
          <span>Presurizar</span>
          <span
            className={cn(
              'text-[10px] font-mono px-1 rounded',
              isPressurizing
                ? 'bg-white/20 text-white'
                : 'bg-cyan-200/60 text-cyan-900 dark:bg-cyan-900/80 dark:text-cyan-200'
            )}
          >
            +{Math.round(targetPressurePa)}Pa
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onToggleAirflow('depressurize');
          }}
          onFocus={revealIfEdge}
          aria-pressed={isDepressurizing}
          title={tip('Simular despresurización negativa (-Pa)')}
          className={cn(
            pillBase,
            isDepressurizing
              ? 'bg-purple-600 text-white border-purple-500 shadow-sm ring-2 ring-purple-400/50'
              : 'text-purple-900 bg-purple-50/90 hover:bg-purple-100 border-purple-200/90 dark:text-purple-200 dark:bg-purple-950/55 dark:hover:bg-purple-900/60 dark:border-purple-700/70'
          )}
        >
          {isDepressurizing ? (
            <Square className="w-3 h-3 fill-current" />
          ) : (
            <ArrowUpFromLine className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
          )}
          <span>Despresurizar</span>
          <span
            className={cn(
              'text-[10px] font-mono px-1 rounded',
              isDepressurizing
                ? 'bg-white/20 text-white'
                : 'bg-purple-200/60 text-purple-900 dark:bg-purple-900/80 dark:text-purple-200'
            )}
          >
            -{Math.round(targetPressurePa)}Pa
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onToggleGas();
          }}
          onFocus={revealIfEdge}
          aria-pressed={gasRunning}
          className={cn(
            pillBase,
            gasRunning
              ? 'bg-slate-900 dark:bg-sky-500 text-sky-300 dark:text-slate-950 border-sky-400/70 ring-2 ring-sky-400/50 shadow-sm'
              : 'bg-sky-600 text-white border-sky-600 hover:bg-sky-700 shadow-xs'
          )}
        >
          {gasRunning ? (
            <>
              <Square className="w-3 h-3 fill-current" />
              <span>Detener gas</span>
            </>
          ) : (
            <>
              <Wind className="w-3.5 h-3.5" />
              <span>Simular gas</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono bg-white/20 px-1.5 py-0.2 rounded">
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0 ring-1 ring-white"
                  style={{ backgroundColor: agentSpec.accentColor }}
                />
                {gasAgent}
              </span>
            </>
          )}
        </button>

        {divider}

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onOpenSimulator('readings');
          }}
          onFocus={revealIfEdge}
          aria-pressed={activeTool === 'readings' || activeTool === 'fantest'}
          className={cn(
            pillBase,
            'text-teal-900 bg-teal-50/90 hover:bg-teal-100 border-teal-200/90',
            'dark:text-teal-200 dark:bg-teal-950/55 dark:hover:bg-teal-900/60 dark:border-teal-700/70',
            (activeTool === 'readings' || activeTool === 'fantest') && activeRing
          )}
        >
          <Gauge className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
          <span>Ensayo</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onOpenSimulator('agents');
          }}
          onFocus={revealIfEdge}
          aria-pressed={activeTool === 'agents'}
          className={cn(
            pillBase,
            'text-emerald-900 bg-emerald-50/90 hover:bg-emerald-100 border-emerald-200/90',
            'dark:text-emerald-200 dark:bg-emerald-950/55 dark:hover:bg-emerald-900/60 dark:border-emerald-700/70',
            activeTool === 'agents' && activeRing
          )}
        >
          <FlaskConical className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Agentes</span>
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: agentSpec.accentColor }}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onOpenSimulator('pressure');
          }}
          onFocus={revealIfEdge}
          aria-pressed={activeTool === 'pressure'}
          className={cn(
            pillBase,
            'text-sky-900 bg-sky-50/90 hover:bg-sky-100 border-sky-200/90',
            'dark:text-sky-200 dark:bg-sky-950/55 dark:hover:bg-sky-900/60 dark:border-sky-700/70',
            activeTool === 'pressure' && activeRing
          )}
        >
          <Wind className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          <span>Presiones</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onOpenSimulator('learn');
          }}
          onFocus={revealIfEdge}
          aria-pressed={activeTool === 'learn'}
          className={cn(
            pillBase,
            'text-orange-900 bg-orange-50/90 hover:bg-orange-100 border-orange-200/90',
            'dark:text-orange-200 dark:bg-orange-950/55 dark:hover:bg-orange-900/60 dark:border-orange-700/70',
            activeTool === 'learn' && activeRing
          )}
        >
          <BookOpen className="w-3.5 h-3.5 text-orange-600 dark:text-orange-400" />
          <span>Aprender</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onOpenSummary();
          }}
          onFocus={revealIfEdge}
          aria-pressed={activeTool === 'summary'}
          title={tip('Ver ficha completa y copiar reporte Fan Test')}
          className={cn(
            pillBase,
            'text-slate-700 bg-white hover:bg-slate-100 border-slate-200',
            'dark:text-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 dark:border-slate-700',
            activeTool === 'summary' && activeRing
          )}
        >
          <ClipboardList className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
          <span>Ficha</span>
        </button>

        {divider}

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onToggleTheme();
          }}
          onFocus={revealIfEdge}
          aria-pressed={isDark}
          title={tip(isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro')}
          className={cn(
            pillBase,
            isDark
              ? 'text-yellow-200 bg-slate-800 hover:bg-slate-700 border-slate-600'
              : 'text-slate-700 bg-slate-100 hover:bg-slate-200 border-slate-300/80'
          )}
        >
          {isDark ? (
            <Sun className="w-3.5 h-3.5 text-yellow-400" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-slate-700" />
          )}
          <span>{isDark ? 'Claro' : 'Oscuro'}</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            revealIfEdge(e);
            onOpenSettings();
          }}
          onFocus={revealIfEdge}
          aria-pressed={activeTool === 'settings'}
          title={tip('Más opciones visuales y persistencia IndexedDB')}
          className={cn(
            pillBase,
            'text-slate-700 bg-white hover:bg-slate-100 border-slate-200',
            'dark:text-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-700 dark:border-slate-700',
            activeTool === 'settings' && activeRing
          )}
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
          <span>Ajustes</span>
          <span
            className={cn(
              'w-1.5 h-1.5 rounded-full',
              saveStatus === 'saving'
                ? 'bg-amber-500 animate-pulse'
                : saveStatus === 'saved'
                  ? 'bg-emerald-500'
                  : 'bg-slate-400'
            )}
            aria-hidden="true"
          />
        </button>
      </nav>

      {/* Máscara derecha suave */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute right-0 top-0 bottom-0 w-7 sm:w-10 z-10 transition-opacity duration-200',
          'bg-gradient-to-l from-white/95 dark:from-slate-900/95 to-transparent',
          scrollState.canScrollRight ? 'opacity-100' : 'opacity-0'
        )}
      />

      {/* Indicador sutil de posición integrado en el borde inferior (sin sumar alto) */}
      {scrollState.isOverflowing && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-0 right-0 bottom-0 h-[2px] bg-transparent z-20"
        >
          <div
            className="absolute top-0 bottom-0 rounded-full bg-sky-500/70 dark:bg-sky-400/75"
            style={{
              width: `${scrollState.thumbWidthPct}%`,
              left: `${scrollState.thumbLeftPct}%`,
            }}
          />
        </div>
      )}
    </header>
  );
};
