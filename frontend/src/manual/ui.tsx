import { createContext, useContext, useId, useState, type ReactNode } from 'react';

import { GLOSSARY, type GlossaryKey } from './glossary';

/** A word that shows its definition, in place, when touched. */
export function Term({ id, children }: { id: GlossaryKey; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="term" aria-expanded={open} onClick={() => setOpen(!open)}>
        {children}
      </button>
      {open && <span className="definition"> {GLOSSARY[id][1]} </span>}
    </>
  );
}

export function Demo({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="demo" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <p className="muted">{hint}</p>
      {children}
    </section>
  );
}

interface ChoicesProps<T extends string> {
  label: string;
  options: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
}

export function Choices<T extends string>({ label, options, value, onChange }: ChoicesProps<T>) {
  return (
    <div className="choices" role="group" aria-label={label}>
      <span className="muted">{label}</span>
      {(Object.keys(options) as T[]).map((key) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>
          {options[key]}
        </button>
      ))}
    </div>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}

export function Slider({ label, onChange, ...input }: SliderProps) {
  return (
    <label className="slider">
      <span>
        {label}: <strong>{input.value}</strong>
      </span>
      <input type="range" {...input} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

/** Goes through a sequence one step at a time. Give it a `key` to start again. */
export function Player<T>({ steps, children }: { steps: T[]; children: (step: T, index: number) => ReactNode }) {
  const [index, setIndex] = useState(0);
  return (
    <>
      <div aria-live="polite">{children(steps[index]!, index)}</div>
      <div className="row">
        <button type="button" disabled={index === 0} onClick={() => setIndex(index - 1)}>
          Paso anterior
        </button>
        <button
          type="button"
          className="primary"
          disabled={index === steps.length - 1}
          onClick={() => setIndex(index + 1)}
        >
          Paso siguiente
        </button>
        <span className="muted">
          {index + 1} de {steps.length}
        </span>
      </div>
    </>
  );
}

/** Called when the question of the open chapter is answered correctly. */
export const OnCorrect = createContext<() => void>(() => undefined);

interface QuizProps {
  question: string;
  /** Each answer with its explanation. The right one goes in `correct`. */
  options: [answer: string, why: string][];
  correct: number;
}

export function Quiz({ question, options, correct }: QuizProps) {
  const [chosen, setChosen] = useState<number>();
  const onCorrect = useContext(OnCorrect);
  const right = chosen === correct;
  return (
    <section className="quiz">
      <h2>Comprobá si se entendió</h2>
      <p>{question}</p>
      <div className="answers">
        {options.map(([answer], index) => (
          <button
            key={answer}
            type="button"
            aria-pressed={index === chosen}
            onClick={() => {
              setChosen(index);
              if (index === correct) onCorrect();
            }}
          >
            {answer}
          </button>
        ))}
      </div>
      <p role="status">
        {chosen !== undefined && (
          <>
            <strong className={right ? 'ready' : 'failed'}>{right ? 'Correcto.' : 'No es esa.'}</strong>{' '}
            {options[chosen]![1]}
          </>
        )}
      </p>
    </section>
  );
}
