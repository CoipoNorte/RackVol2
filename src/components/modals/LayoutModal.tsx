import React, { useState } from 'react';
import { Columns3, LayoutGrid, Rows3, Shuffle } from 'lucide-react';
import { LayoutMode, LayoutOptions } from '../../types/rackvol';
import { fmtNum } from '../../utils/calculations';
import { Modal } from '../Modal';

interface LayoutModalProps {
  open: boolean;
  rackCount: number;
  onClose: () => void;
  onApply: (mode: LayoutMode, options: LayoutOptions) => void;
}

const MODES: Array<{
  id: LayoutMode;
  title: string;
  desc: string;
  icon: React.ReactNode;
  accent: string;
}> = [
  {
    id: 'rows',
    title: 'En filas',
    desc: 'Alineados a lo largo del eje X con pasillos alternados frente a frente.',
    icon: <Rows3 className="w-5 h-5 text-blue-600" />,
    accent: 'hover:border-blue-400 hover:bg-blue-50/50',
  },
  {
    id: 'columns',
    title: 'En columnas',
    desc: 'Alineados a lo largo del eje Z (rotados 90°/270°) con pasillos laterales.',
    icon: <Columns3 className="w-5 h-5 text-teal-600" />,
    accent: 'hover:border-teal-400 hover:bg-teal-50/50',
  },
  {
    id: 'grid',
    title: 'Cuadrícula',
    desc: 'Estilo escritorio: de izquierda a derecha y de arriba abajo desde (0, 0).',
    icon: <LayoutGrid className="w-5 h-5 text-violet-600" />,
    accent: 'hover:border-violet-400 hover:bg-violet-50/50',
  },
  {
    id: 'random',
    title: 'Dispersión aleatoria',
    desc: 'Ubicación y orientación al azar garantizando cero colisiones entre racks.',
    icon: <Shuffle className="w-5 h-5 text-amber-600" />,
    accent: 'hover:border-amber-400 hover:bg-amber-50/50',
  },
];

export const LayoutModal: React.FC<LayoutModalProps> = ({
  open,
  rackCount,
  onClose,
  onApply,
}) => {
  const [gap, setGap] = useState(0.18);
  const [aisle, setAisle] = useState(1.1);
  const [respectDoor, setRespectDoor] = useState(true);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Ordenamiento Automático"
      subtitle={`Distribuye los ${rackCount} racks sin colisiones dentro del recinto`}
      icon={<LayoutGrid className="w-4.5 h-4.5 text-violet-600" />}
      accentClass="bg-gradient-to-r from-violet-600 via-blue-600 to-teal-500"
      maxWidthClass="max-w-lg"
      footer={
        <div className="flex items-center justify-between w-full">
          <span className="text-[11px] text-slate-500">
            Si el espacio es justo, el margen se ajusta automáticamente.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800"
          >
            Cerrar
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={rackCount === 0}
              onClick={() => {
                onApply(m.id, { gap, aisle, respectDoor });
                if (m.id !== 'random') onClose();
              }}
              className={`flex flex-col items-start gap-2 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 text-left shadow-2xs transition-all active:scale-[0.99] disabled:opacity-45 dark:hover:bg-slate-800 ${m.accent}`}
            >
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-900">
                  {m.icon}
                </div>
                {m.id === 'random' && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                    Repetible
                  </span>
                )}
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">{m.title}</div>
                <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">{m.desc}</p>
              </div>
            </button>
          ))}
        </div>

        {/* Parámetros de separación */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700 space-y-3">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="font-semibold text-slate-700 dark:text-slate-200">Separación mínima entre racks</span>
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
              <span className="font-semibold text-slate-700 dark:text-slate-200">Ancho de pasillo (filas / columnas)</span>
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
