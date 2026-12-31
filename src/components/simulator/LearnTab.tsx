import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Mountain,
  FlaskConical,
  Play,
  RotateCcw,
  Search,
  XCircle,
} from 'lucide-react';
import {
  GLOSSARY_ITEMS,
  QUIZ_QUESTIONS,
  TRAINING_SCENARIOS,
  TrainingScenario,
} from '../../data/trainingData';
import { cn } from '../../utils/cn';
import { ChallengesTab, ChallengesTabProps } from './ChallengesTab';
import { GuidedTestTab, GuidedTestTabProps } from './GuidedTestTab';

type LearnSubTab = 'guided' | 'challenges' | 'cases' | 'quiz' | 'glossary';

const QUIZ_STORAGE_KEY = 'rackvol_quiz_best_v1';

interface LearnTabProps {
  onLoadScenario: (scenario: TrainingScenario) => void;
  guided: GuidedTestTabProps;
  challenges: ChallengesTabProps;
}

export const LearnTab: React.FC<LearnTabProps> = ({ onLoadScenario, guided, challenges }) => {
  const [sub, setSub] = useState<LearnSubTab>(
    challenges.selected ? 'challenges' : 'guided'
  );
  const [qIdx, setQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [glossaryQuery, setGlossaryQuery] = useState('');
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      const raw = window.localStorage.getItem(QUIZ_STORAGE_KEY);
      const n = raw ? Number(raw) : 0;
      return Number.isFinite(n) ? n : 0;
    } catch {
      return 0;
    }
  });

  const filteredGlossary = useMemo(() => {
    const q = glossaryQuery.trim().toLowerCase();
    if (!q) return GLOSSARY_ITEMS;
    return GLOSSARY_ITEMS.filter(
      (item) =>
        item.term.toLowerCase().includes(q) ||
        item.definition.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [glossaryQuery]);

  const currentQ = QUIZ_QUESTIONS[qIdx];
  const answeredCount = Object.keys(answers).length;
  const score = QUIZ_QUESTIONS.reduce(
    (acc, q) => acc + (answers[q.id] === q.correctIndex ? 1 : 0),
    0
  );
  const quizComplete = answeredCount === QUIZ_QUESTIONS.length;

  const handleSelectAnswer = (optionIdx: number) => {
    if (answers[currentQ.id] !== undefined) return;
    const next = { ...answers, [currentQ.id]: optionIdx };
    setAnswers(next);
    const nextScore = QUIZ_QUESTIONS.reduce(
      (acc, q) => acc + (next[q.id] === q.correctIndex ? 1 : 0),
      0
    );
    if (Object.keys(next).length === QUIZ_QUESTIONS.length && nextScore > bestScore) {
      setBestScore(nextScore);
      try {
        window.localStorage.setItem(QUIZ_STORAGE_KEY, String(nextScore));
      } catch {
        // ignore storage errors
      }
    }
  };

  const resetQuiz = () => {
    setAnswers({});
    setQIdx(0);
  };

  return (
    <div className="space-y-3">
      {/* Sub-navegación compacta */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
        {[
          { id: 'guided' as const, label: 'Ensayo guiado', icon: ClipboardCheck },
          { id: 'challenges' as const, label: 'Retos mineros', icon: Mountain },
          { id: 'cases' as const, label: `Casos (${TRAINING_SCENARIOS.length})`, icon: FlaskConical },
          { id: 'quiz' as const, label: `Preguntas (${QUIZ_QUESTIONS.length})`, icon: Award },
          { id: 'glossary' as const, label: 'Glosario', icon: BookOpen },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSub(item.id)}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 py-1.5 px-1 rounded-lg text-[10.5px] sm:text-xs font-semibold transition-all',
                sub === item.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {sub === 'guided' && <GuidedTestTab {...guided} />}

      {sub === 'challenges' && <ChallengesTab {...challenges} />}

      {/* === SUB 1: CASOS PRÁCTICOS GUIADOS === */}
      {sub === 'cases' && (
        <div className="space-y-2.5">
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
            Carga cualquiera de estos escenarios reales de campo en un clic: actualiza agente, perfil de fuga, lecturas Q-P de práctica y parámetros ambientales para que experimentes directamente.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {TRAINING_SCENARIOS.map((sc) => (
              <div
                key={sc.id}
                className={cn(
                  'flex flex-col justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 border-l-4',
                  sc.accent
                )}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold bg-slate-900 dark:bg-slate-700 text-white">
                      {sc.badge}
                    </span>
                    <span className="text-[9.5px] font-semibold text-slate-500 dark:text-slate-400">
                      {sc.difficulty}
                    </span>
                  </div>
                  <h3 className="font-display text-xs sm:text-[13px] font-bold text-slate-900 dark:text-white leading-snug">
                    {sc.title}
                  </h3>
                  <p className="text-[10.5px] text-slate-600 dark:text-slate-300 leading-snug">
                    {sc.summary}
                  </p>
                  <p className="text-[10px] text-sky-800 dark:text-sky-300 bg-sky-50/80 dark:bg-sky-950/40 px-2 py-1 rounded-md leading-snug">
                    <strong>Qué observar:</strong> {sc.whatToLookFor}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[9.5px] text-slate-500 dark:text-slate-400 line-clamp-2 flex-1">
                    {sc.lesson}
                  </span>
                  <button
                    type="button"
                    onClick={() => onLoadScenario(sc)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[10.5px] font-bold bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-400 shrink-0 active:scale-95 transition-transform"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    Cargar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* === SUB 2: QUIZ INTERACTIVO DE DIAGNÓSTICO === */}
      {sub === 'quiz' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                Pregunta {qIdx + 1}/{QUIZ_QUESTIONS.length}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-orange-100 dark:bg-orange-950 text-orange-800 dark:text-orange-300 text-[10px] font-semibold">
                {currentQ.tag}
              </span>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                Aciertos: {score}/{answeredCount}
              </span>
              {bestScore > 0 && (
                <span className="text-slate-500 dark:text-slate-400">
                  Mejor: {bestScore}/{QUIZ_QUESTIONS.length}
                </span>
              )}
              <button
                type="button"
                onClick={resetQuiz}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reiniciar
              </button>
            </div>
          </div>

          {/* Barra de progreso de preguntas */}
          <div className="flex gap-1">
            {QUIZ_QUESTIONS.map((q, i) => {
              const a = answers[q.id];
              const isCur = i === qIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setQIdx(i)}
                  aria-label={`Ir a pregunta ${i + 1}`}
                  className={cn(
                    'flex-1 h-2 rounded-full transition-all',
                    a === undefined
                      ? isCur
                        ? 'bg-sky-500'
                        : 'bg-slate-200 dark:bg-slate-700'
                      : a === q.correctIndex
                        ? 'bg-emerald-500'
                        : 'bg-rose-500',
                    isCur && 'ring-2 ring-offset-1 ring-sky-400 dark:ring-offset-slate-900'
                  )}
                />
              );
            })}
          </div>

          <div className="p-3.5 rounded-xl bg-white dark:bg-slate-800/55 border border-slate-200 dark:border-slate-700 space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
              {currentQ.question}
            </h3>
            <div className="space-y-1.5">
              {currentQ.options.map((opt, idx) => {
                const chosen = answers[currentQ.id];
                const revealed = chosen !== undefined;
                const isCorrect = idx === currentQ.correctIndex;
                const isPicked = idx === chosen;
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={revealed}
                    onClick={() => handleSelectAnswer(idx)}
                    className={cn(
                      'w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left text-xs transition-all',
                      !revealed &&
                        'bg-slate-50/70 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 hover:border-sky-400 hover:bg-sky-50/50 dark:hover:bg-sky-950/30 text-slate-800 dark:text-slate-100',
                      revealed &&
                        isCorrect &&
                        'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-500 text-emerald-950 dark:text-emerald-200 font-semibold',
                      revealed &&
                        isPicked &&
                        !isCorrect &&
                        'bg-rose-50 dark:bg-rose-950/45 border-rose-500 text-rose-950 dark:text-rose-200',
                      revealed && !isCorrect && !isPicked && 'opacity-55 border-slate-200 dark:border-slate-800'
                    )}
                  >
                    <span>{opt}</span>
                    {revealed && isCorrect && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                    {revealed && isPicked && !isCorrect && (
                      <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>

            {answers[currentQ.id] !== undefined && (
              <div className="p-2.5 rounded-lg bg-sky-50/85 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-[11px] text-sky-950 dark:text-sky-100 leading-relaxed">
                <strong>Explicación técnica:</strong> {currentQ.explanation}
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                disabled={qIdx === 0}
                onClick={() => setQIdx((i) => Math.max(0, i - 1))}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                Anterior
              </button>
              {qIdx < QUIZ_QUESTIONS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setQIdx((i) => Math.min(QUIZ_QUESTIONS.length - 1, i + 1))}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950"
                >
                  Siguiente
                </button>
              ) : (
                quizComplete && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold">
                    <Award className="w-4 h-4" />
                    Finalizado: {score}/{QUIZ_QUESTIONS.length}
                  </span>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* === SUB 3: GLOSARIO BUSCABLE === */}
      {sub === 'glossary' && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={glossaryQuery}
              onChange={(e) => setGlossaryQuery(e.target.value)}
              placeholder="Buscar término (ej. EqLA, BCLA, PRV, NOAEL, F, ACF)..."
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {filteredGlossary.map((g) => (
              <div
                key={g.term}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {g.term}{' '}
                    {g.unit && (
                      <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                        [{g.unit}]
                      </span>
                    )}
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    {g.category}
                  </span>
                </div>
                <p className="text-[10.5px] text-slate-600 dark:text-slate-300 leading-snug">
                  {g.definition}
                </p>
              </div>
            ))}
          </div>
          {filteredGlossary.length === 0 && (
            <p className="text-center text-xs text-slate-500 py-6">
              Sin coincidencias para "{glossaryQuery}".
            </p>
          )}
        </div>
      )}
    </div>
  );
};
