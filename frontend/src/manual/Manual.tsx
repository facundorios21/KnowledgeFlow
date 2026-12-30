import './manual.css';
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { Link, Navigate, NavLink, useNavigate, useParams } from 'react-router';

import { Agent, Answers, Fragments, Identity, Meaning, Pieces, Security, Uploading } from './inside';
import { Glossary, Problems } from './reference';
import { OnCorrect } from './ui';
import { Start, UsingAdmin, UsingChat, UsingDocuments, UsingSearch } from './using';

interface Chapter {
  path: string;
  title: string;
  Content: ComponentType;
}

const PARTS: [name: string, chapters: Chapter[]][] = [
  [
    'Usar la aplicación',
    [
      { path: 'empezar', title: 'Para empezar', Content: Start },
      { path: 'documentos', title: 'Tus documentos', Content: UsingDocuments },
      { path: 'buscar', title: 'Buscar por significado', Content: UsingSearch },
      { path: 'chat', title: 'Preguntar en el chat', Content: UsingChat },
      { path: 'administracion', title: 'Si administrás la aplicación', Content: UsingAdmin },
    ],
  ],
  [
    'Cómo funciona por dentro',
    [
      { path: 'piezas', title: 'Las piezas y sus mensajes', Content: Pieces },
      { path: 'identidad', title: 'Quién sos y qué podés ver', Content: Identity },
      { path: 'subida', title: 'Qué pasa cuando subís algo', Content: Uploading },
      { path: 'fragmentos', title: 'De un archivo a fragmentos', Content: Fragments },
      { path: 'significado', title: 'El significado en números', Content: Meaning },
      { path: 'respuesta', title: 'Cómo se arma una respuesta', Content: Answers },
      { path: 'agente', title: 'El modo agente', Content: Agent },
      { path: 'seguridad', title: 'Seguridad y privacidad', Content: Security },
    ],
  ],
  [
    'Para consultar',
    [
      { path: 'problemas', title: 'Cuando algo falla', Content: Problems },
      { path: 'glosario', title: 'Glosario', Content: Glossary },
    ],
  ],
];
const CHAPTERS = PARTS.flatMap(([, chapters]) => chapters);
const WITH_QUIZ = CHAPTERS.length - 1; // the glossary has nothing to answer
const DONE_KEY = 'knowledgeflow.manual';

function readDone(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(DONE_KEY) ?? '[]');
    return Array.isArray(saved) ? CHAPTERS.map(({ path }) => path).filter((path) => saved.includes(path)) : [];
  } catch {
    return [];
  }
}

export default function Manual() {
  const { chapter } = useParams();
  const navigate = useNavigate();
  const [done, setDone] = useState(readDone);
  useEffect(() => localStorage.setItem(DONE_KEY, JSON.stringify(done)), [done]);
  const onCorrect = useCallback(
    () => setDone((old) => (old.includes(chapter!) ? old : [...old, chapter!])),
    [chapter],
  );

  const index = CHAPTERS.findIndex(({ path }) => path === chapter);
  if (index === -1) return <Navigate to={`/manual/${CHAPTERS[0]!.path}`} replace />;

  return (
    <div className="manual">
      <nav className="contents" aria-label="Capítulos del manual">
        <p className="muted">
          {done.length} de {WITH_QUIZ} capítulos comprobados
        </p>
        <progress max={WITH_QUIZ} value={done.length} aria-label="Avance" />
        <select
          aria-label="Capítulo"
          value={chapter}
          onChange={(event) => void navigate(`/manual/${event.target.value}`)}
        >
          {PARTS.map(([name, chapters]) => (
            <optgroup key={name} label={name}>
              {chapters.map(({ path, title }) => (
                <option key={path} value={path}>
                  {title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {PARTS.map(([name, chapters]) => (
          <section key={name}>
            <h2>{name}</h2>
            <ul>
              {chapters.map(({ path, title }) => (
                <li key={path}>
                  <NavLink to={`/manual/${path}`}>
                    {title}
                    {done.includes(path) && (
                      <span className="done" role="img" aria-label="Comprobado">
                        ✓
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <OnCorrect value={onCorrect}>
        {/* The key starts every chapter at the top and with its demos untouched */}
        <Page key={chapter} index={index} />
      </OnCorrect>
    </div>
  );
}

function Page({ index }: { index: number }) {
  const { title, Content } = CHAPTERS[index]!;
  const previous = CHAPTERS[index - 1];
  const next = CHAPTERS[index + 1];
  const heading = useRef<HTMLHeadingElement>(null);
  // Changing chapter replaces the text without loading a page: this tells it to screen readers
  useEffect(() => heading.current?.focus(), []);
  return (
    <main className="chapter">
      <article>
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        <Content />
        <footer className="turn">
          {previous && (
            <Link className="button" to={`/manual/${previous.path}`}>
              Anterior: {previous.title}
            </Link>
          )}
          {next && (
            <Link className="button primary" to={`/manual/${next.path}`}>
              Siguiente: {next.title}
            </Link>
          )}
        </footer>
      </article>
    </main>
  );
}
