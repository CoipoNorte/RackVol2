import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface Prediction {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

/** Pregunta de predicción: primero se responde, después se muestra el resultado. */
export const PredictionCard: React.FC<{
  prediction: Prediction;
  onAnswer: () => void;
}> = ({ prediction, onAnswer }) => {
  const [choice, setChoice] = useState<number | null>(null);
  const answered = choice !== null;
  return (
    <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 space-y-1.5">
      <p className="text-[11.5px] font-semibold leading-snug text-slate-900 dark:text-white">
        {prediction.question}
      </p>
      <div className="grid gap-1">
        {prediction.options.map((option, i) => {
          const correct = i === prediction.correctIndex;
          return (
            <button
              key={option}
              type="button"
              disabled={answered}
              onClick={() => {
                setChoice(i);
                onAnswer();
              }}
              className={cn(
                'flex items-center justify-between gap-1.5 text-left px-2 py-1.5 rounded-lg border text-[11px] transition-colors',
                !answered &&
                  'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400',
                answered && correct &&
                  'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-semibold',
                answered && !correct && choice === i &&
                  'border-rose-400 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200',
                answered && !correct && choice !== i &&
                  'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
              )}
            >
              {option}
              {answered && correct && <Check className="w-3.5 h-3.5 shrink-0" aria-label="Correcta" />}
              {answered && !correct && choice === i && (
                <X className="w-3.5 h-3.5 shrink-0" aria-label="Incorrecta" />
              )}
            </button>
          );
        })}
      </div>
      {answered && (
        <div role="status" className="space-y-1">
          <p className="text-[11px] leading-snug text-slate-700 dark:text-slate-300">
            {prediction.explanation}
          </p>
          <button
            type="button"
            onClick={() => setChoice(null)}
            className="text-[10.5px] font-semibold text-sky-700 dark:text-sky-300 hover:underline"
          >
            Intentar otra vez
          </button>
        </div>
      )}
    </div>
  );
};
