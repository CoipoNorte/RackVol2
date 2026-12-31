import React, { useState } from 'react';
import { ArrowLeft, Check, MapPin } from 'lucide-react';
import { getRoomTemplate, RoomTemplateId } from '../../data/roomTemplates';
import { fmtNum } from '../../utils/calculations';
import { cn } from '../../utils/cn';
import {
  CHALLENGE_ROOMS,
  ChallengeProgress,
  checkNumber,
  ChoiceExercise,
  countSolved,
  Exercise,
  EXERCISES_PER_ROOM,
  ExerciseStatus,
  getChallenge,
  isSolved,
  loadChallengeProgress,
  NumberExercise,
  parseAnswer,
  saveChallengeProgress,
} from '../../utils/miningChallenges';

export interface ChallengesTabProps {
  currentRoomName: string;
  selected: RoomTemplateId | null;
  onSelect: (id: RoomTemplateId | null) => void;
  /** Crea un proyecto nuevo desde la plantilla y cierra la ventana. */
  onOpenRoom: (id: RoomTemplateId) => void;
}

const card =
  'p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40';
const body = 'text-[11.5px] leading-snug text-slate-700 dark:text-slate-200';
const option =
  'w-full text-left px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11.5px] text-slate-800 dark:text-slate-100';
const link = 'text-[10.5px] font-semibold text-sky-700 dark:text-sky-300 hover:underline';
/** Errores antes de ofrecer la respuesta. */
const TRIES_BEFORE_ANSWER = 2;

const correctText = (e: Exercise) =>
  e.kind === 'number' ? `${fmtNum(e.answer, e.decimals)} ${e.unit}` : e.options[e.correctIndex].text;

const NumberInput: React.FC<{
  exercise: NumberExercise;
  onResult: (correct: boolean, hint: string) => void;
}> = ({ exercise, onResult }) => {
  const [raw, setRaw] = useState('');
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const value = parseAnswer(raw);
        if (value === null) {
          onResult(false, '');
          return;
        }
        const verdict = checkNumber(exercise, value);
        onResult(verdict.correct, verdict.correct ? '' : verdict.hint);
      }}
    >
      <input
        type="text"
        inputMode="decimal"
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        aria-label={`Respuesta en ${exercise.unit}`}
        className="w-28 h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono text-xs font-semibold"
      />
      <span className="text-[11.5px] text-slate-600 dark:text-slate-300">{exercise.unit}</span>
      <button
        type="submit"
        disabled={parseAnswer(raw) === null}
        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 disabled:opacity-40"
      >
        Corregir
      </button>
    </form>
  );
};

const ChoiceInput: React.FC<{
  exercise: ChoiceExercise;
  onResult: (correct: boolean, hint: string) => void;
}> = ({ exercise, onResult }) => {
  const [wrong, setWrong] = useState<number[]>([]);
  return (
    <div className="grid gap-1">
      {exercise.options.map((o, i) => (
        <button
          key={o.text}
          type="button"
          disabled={wrong.includes(i)}
          onClick={() => {
            if (i === exercise.correctIndex) {
              onResult(true, '');
              return;
            }
            setWrong([...wrong, i]);
            onResult(false, o.whyNot ?? '');
          }}
          className={cn(option, 'hover:border-sky-400', wrong.includes(i) && 'line-through text-slate-500 dark:text-slate-400')}
        >
          {o.text}
        </button>
      ))}
    </div>
  );
};

const ExerciseCard: React.FC<{
  index: number;
  exercise: Exercise;
  status: ExerciseStatus | undefined;
  onFinish: (status: ExerciseStatus) => void;
}> = ({ index, exercise, status, onFinish }) => {
  const [errors, setErrors] = useState(status === 'tried' ? 1 : 0);
  const [hint, setHint] = useState('');
  const [retrying, setRetrying] = useState(false);
  const done = status !== undefined && status !== 'tried' && !retrying;

  const handleResult = (correct: boolean, nextHint: string) => {
    if (!correct) {
      setErrors(errors + 1);
      setHint(nextHint);
      // Se guarda para que buscar el dato en otra pestaña no borre el intento
      if (status === undefined) onFinish('tried');
      return;
    }
    // Quien ya vio la respuesta, o ya la tenía resuelta, no gana ni pierde el «al primer intento».
    const next = status === 'first' ? 'first' : status === undefined && errors === 0 ? 'first' : 'solved';
    setRetrying(false);
    onFinish(next);
  };
  const input = { onResult: handleResult };

  return (
    <li className={cn(card, 'space-y-2', done && isSolved(status) && 'border-emerald-400 dark:border-emerald-700')}>
      <p className="text-xs font-bold text-slate-900 dark:text-white">
        {index + 1}. {exercise.question}
      </p>
      <p className="flex items-start gap-1 text-[10.5px] leading-snug text-slate-600 dark:text-slate-300">
        <MapPin className="w-3 h-3 mt-px shrink-0" aria-hidden="true" />
        {exercise.where}
      </p>
      {done ? (
        <div role="status" className="space-y-1">
          <p className={cn(body, 'font-semibold')}>
            {status !== 'seen' && <Check className="inline w-3.5 h-3.5 mr-1 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
            {correctText(exercise)}
            <span className="font-normal text-slate-600 dark:text-slate-300">
              {status === 'first' ? ' · correcto al primer intento' : status === 'solved' ? ' · correcto' : ' · respuesta vista, no suma'}
            </span>
          </p>
          <p className={body}>{exercise.explanation}</p>
          <button
            type="button"
            className={link}
            onClick={() => {
              setErrors(0);
              setHint('');
              setRetrying(true);
            }}
          >
            Resolver otra vez
          </button>
        </div>
      ) : (
        <>
          {exercise.kind === 'number' ? (
            <NumberInput exercise={exercise} {...input} />
          ) : (
            <ChoiceInput exercise={exercise} {...input} />
          )}
          {hint && (
            <p role="status" className={body}>
              <b>Todavía no.</b> {hint}
            </p>
          )}
          {errors >= TRIES_BEFORE_ANSWER && (
            <button
              type="button"
              className={link}
              onClick={() => {
                setRetrying(false);
                onFinish(isSolved(status) ? status! : 'seen');
              }}
            >
              Ver la respuesta
            </button>
          )}
        </>
      )}
    </li>
  );
};

export const ChallengesTab: React.FC<ChallengesTabProps> = ({
  currentRoomName,
  selected,
  onSelect,
  onOpenRoom,
}) => {
  const [progress, setProgress] = useState<ChallengeProgress>(loadChallengeProgress);
  const total = CHALLENGE_ROOMS.length * EXERCISES_PER_ROOM;
  const solved = CHALLENGE_ROOMS.reduce((sum, id) => sum + countSolved(progress, id), 0);

  const update = (next: ChallengeProgress) => {
    setProgress(next);
    saveChallengeProgress(next);
  };

  const challenge = selected ? getChallenge(selected) : null;
  if (selected && challenge) {
    const template = getRoomTemplate(selected);
    const count = countSolved(progress, selected);
    const inRoom = currentRoomName === template.name;
    return (
      <div className="space-y-2.5">
        <button type="button" onClick={() => onSelect(null)} className={cn(link, 'inline-flex items-center gap-1')}>
          <ArrowLeft className="w-3 h-3" aria-hidden="true" />
          Todas las salas
        </button>
        <section className={cn(card, 'space-y-2')} aria-label="Sala del reto">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">{template.name}</h3>
            <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
              {count} de {EXERCISES_PER_ROOM} resueltos
            </span>
          </div>
          <p className={body}>{template.practice?.goal}</p>
          {inRoom ? (
            <p className={body}>
              Tienes abierta una sala con este nombre. Se corrige con la sala original: si cambiaste algo, deshazlo antes de responder.
            </p>
          ) : (
            <>
              <p className={body}>
                Abre la sala para buscar los datos y vuelve a <b>Aprender</b>: el reto seguirá aquí.
              </p>
              <button
                type="button"
                onClick={() => onOpenRoom(selected)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-slate-900 dark:bg-sky-500 dark:text-slate-950 hover:opacity-90"
              >
                Abrir en un proyecto nuevo
              </button>
            </>
          )}
        </section>
        <ol className="space-y-2">
          {challenge.exercises.map((exercise, i) => (
            <ExerciseCard
              key={exercise.id}
              index={i}
              exercise={exercise}
              status={progress[exercise.id]}
              onFinish={(status) => update({ ...progress, [exercise.id]: status })}
            />
          ))}
        </ol>
        <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
          Salas ficticias y estimaciones educativas: sirven para practicar, no para certificar un recinto.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className={body}>
          Tres ejercicios por sala, de más fácil a más difícil. Busca la respuesta en la app y se corrige al momento.
        </p>
        <span className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
          {solved} de {total} resueltos
        </span>
      </div>
      <div className="grid sm:grid-cols-2 gap-2">
        {CHALLENGE_ROOMS.map((id) => {
          const template = getRoomTemplate(id);
          const count = countSolved(progress, id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={cn(
                card,
                'text-left space-y-1.5 hover:border-sky-400 dark:hover:border-sky-500',
                count === EXERCISES_PER_ROOM && 'border-emerald-400 dark:border-emerald-700'
              )}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">{template.name}</span>
                <span className="shrink-0 font-mono text-[10.5px] font-semibold text-slate-700 dark:text-slate-200">
                  {count}/{EXERCISES_PER_ROOM}
                </span>
              </span>
              <span className="block text-[10.5px] leading-snug text-slate-600 dark:text-slate-300">
                {template.practice?.difficulty} · {template.environment?.elevationMsnm} msnm · {template.gasAgent}
              </span>
              <span className="flex gap-1" aria-hidden="true">
                {getChallenge(id)!.exercises.map((e) => (
                  <span
                    key={e.id}
                    className={cn(
                      'h-1.5 flex-1 rounded-full',
                      isSolved(progress[e.id])
                        ? 'bg-emerald-500'
                        : progress[e.id] === 'seen'
                          ? 'bg-amber-400'
                          : 'bg-slate-200 dark:bg-slate-700'
                    )}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      {Object.keys(progress).length > 0 && (
        <button
          type="button"
          className={link}
          onClick={() => {
            if (window.confirm('¿Borrar el avance de todos los retos mineros?')) update({});
          }}
        >
          Borrar avance
        </button>
      )}
    </div>
  );
};
