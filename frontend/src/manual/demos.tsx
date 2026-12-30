import { useState } from 'react';

import { Status } from '../components';
import { ApiError, errorText, explain } from '../errors';
import {
  checkFile,
  cosineSimilarity,
  isShown,
  secondsToWait,
  splitText,
  type SampleFile,
} from './logic';
import { Choices, Player, Slider } from './ui';

const percent = (value: number) => `${Math.round(value * 100)} %`;
const decimal = (value: number) => value.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Bar({ value }: { value: number }) {
  return (
    <span className="bar" aria-hidden="true">
      <span style={{ width: `${Math.max(0, value) * 100}%` }} />
    </span>
  );
}

// ---------------------------------------------------------------- Identity

const TOKENS = {
  original: 'El que entregó Keycloak',
  edited: 'Con el rol cambiado a mano',
  expired: 'El mismo, 20 minutos después',
};

export function TokenDemo() {
  const [token, setToken] = useState<keyof typeof TOKENS>('original');
  const edited = token === 'edited';
  const expired = token === 'expired';
  return (
    <>
      <Choices label="Token:" options={TOKENS} value={token} onChange={setToken} />
      <dl className="facts">
        <div>
          <dt>Quién sos</dt>
          <dd>Ana Pérez</dd>
        </div>
        <div>
          <dt>Rol</dt>
          <dd>{edited ? <mark>Administrador</mark> : 'Usuario'}</dd>
        </div>
        <div>
          <dt>Válido entre</dt>
          <dd>10:00 y 10:15</dd>
        </div>
        <div>
          <dt>Hora actual</dt>
          <dd>{expired ? <mark>10:20</mark> : '10:05'}</dd>
        </div>
      </dl>
      <ul className="checks" aria-live="polite">
        <Checked ok={!edited}>
          {edited
            ? 'La firma no coincide: se hizo para un token con el rol Usuario.'
            : 'La firma es de Keycloak y el contenido no cambió.'}
        </Checked>
        {!edited && (
          <Checked ok={!expired}>{expired ? 'Está vencido.' : 'Todavía no venció.'}</Checked>
        )}
      </ul>
      <p>
        <strong>{edited || expired ? 'Pedido rechazado.' : 'Pedido aceptado.'}</strong>{' '}
        {edited && 'Para firmar el token cambiado haría falta la clave secreta, que solo tiene Keycloak.'}
        {expired && 'En la práctica no lo notás: la interfaz pide uno nuevo antes de que se venza.'}
      </p>
    </>
  );
}

function Checked({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={ok ? 'ok' : 'bad'}>
      <span className="sign">{ok ? 'Bien' : 'Mal'}</span>
      <span>{children}</span>
    </li>
  );
}

const PEOPLE = { owner: 'Quien lo subió', other: 'Otra persona', admin: 'Un administrador' };
const ACTIONS = {
  open: 'Abrir el documento',
  remove: 'Borrar el documento',
  ask: 'Preguntar sobre el documento',
  read: 'Leer la conversación del dueño',
};

export function PermissionDemo() {
  const [person, setPerson] = useState<keyof typeof PEOPLE>('other');
  const [action, setAction] = useState<keyof typeof ACTIONS>('open');
  const allowed = person === 'owner' || (person === 'admin' && action !== 'read');
  const denied = {
    open: new ApiError(403, 'You do not have permission to access this document'),
    remove: new ApiError(403, 'You do not have permission to access this document'),
    ask: new ApiError(404, 'Some of the documents do not exist or are not READY'),
    read: new ApiError(404, 'Conversation not found'),
  }[action];
  return (
    <>
      <Choices label="Quién:" options={PEOPLE} value={person} onChange={setPerson} />
      <Choices label="Qué intenta:" options={ACTIONS} value={action} onChange={setAction} />
      <div aria-live="polite">
        {allowed ? (
          <p className="outcome">
            <strong className="ready">Permitido.</strong>{' '}
            {person === 'admin' && 'Los administradores ven y usan los documentos de todos.'}
          </p>
        ) : (
          <p className="error">{errorText(denied)}</p>
        )}
        {!allowed && action === 'ask' && (
          <p>El mensaje no aclara si el documento es de otro o nunca existió, para no dar pistas.</p>
        )}
        {!allowed && action === 'read' && (
          <p>
            Las conversaciones son privadas{person === 'admin' ? ', incluso para los administradores' : ''}.
            Para cualquier otra persona es como si no existieran.
          </p>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Upload

const FILES: Record<string, SampleFile & { note?: string }> = {
  good: { name: 'contrato.pdf', sizeMb: 2, starts: '%PDF' },
  big: { name: 'catalogo.pdf', sizeMb: 40, starts: '%PDF' },
  photo: { name: 'foto.jpg', sizeMb: 3, starts: 'ÿØÿà' },
  disguised: { name: 'factura.pdf', sizeMb: 1, starts: 'MZ' },
  broken: { name: 'notas.docx', sizeMb: 1, starts: '????' },
  scan: {
    name: 'escaneo.pdf',
    sizeMb: 4,
    starts: '%PDF',
    note: 'Pero va a fallar después, al leerlo: es una foto de una hoja y no tiene letras que se puedan extraer.',
  },
};
const FILE_NAMES = Object.fromEntries(Object.entries(FILES).map(([key, { name }]) => [key, name]));

export function UploadDemo() {
  const [chosen, setChosen] = useState('disguised');
  const file = FILES[chosen]!;
  const checks = checkFile(file);
  const problem = checks.at(-1)!.problem;
  return (
    <>
      <Choices label="Archivo:" options={FILE_NAMES} value={chosen} onChange={setChosen} />
      <p>
        Pesa {file.sizeMb} MB y sus primeros caracteres son <code>{file.starts}</code>
      </p>
      <div aria-live="polite">
        <ul className="checks">
          {checks.map(({ label, problem }) => (
            <Checked key={label} ok={!problem}>
              {label}
            </Checked>
          ))}
        </ul>
        {problem ? (
          <p className="error">{explain(problem)}</p>
        ) : (
          <p className="outcome">
            <strong>Entra y se empieza a procesar.</strong> {file.note}
          </p>
        )}
      </div>
    </>
  );
}

const QUEUE = {
  fine: 'Sale todo bien',
  down: 'El servicio de IA está caído',
  locked: 'El PDF tiene contraseña',
};
type QueueStep = [time: string, status: 'PROCESSING' | 'READY' | 'FAILED', text: string];
const QUEUE_STEPS: Record<keyof typeof QUEUE, QueueStep[]> = {
  fine: [
    ['Al subirlo', 'PROCESSING', 'La tarea entra en la cola.'],
    ['Intento 1', 'PROCESSING', 'El worker la toma, lee el archivo y guarda los fragmentos con sus vectores.'],
    ['Al terminar', 'READY', 'Ya podés preguntar sobre el documento.'],
  ],
  down: [
    ['Al subirlo', 'PROCESSING', 'La tarea entra en la cola.'],
    ['Intento 1', 'PROCESSING', 'El servicio de IA no contesta. Puede ser algo pasajero, así que la tarea espera 2 segundos.'],
    ['Intento 2', 'PROCESSING', 'Sigue sin contestar. Ahora espera 4 segundos: cada pausa es el doble de la anterior, para darle tiempo a recuperarse.'],
    ['Intento 3', 'FAILED', 'Tampoco. Se terminaron los intentos y queda el motivo anotado. Cuando el servicio vuelva, "Volver a procesar" arranca de nuevo.'],
  ],
  locked: [
    ['Al subirlo', 'PROCESSING', 'La tarea entra en la cola.'],
    ['Intento 1', 'FAILED', 'El archivo pide una contraseña. Probar otra vez daría lo mismo, así que falla en el momento, sin reintentos.'],
  ],
};

export function QueueDemo() {
  const [scenario, setScenario] = useState<keyof typeof QUEUE>('down');
  return (
    <>
      <Choices label="Qué pasa:" options={QUEUE} value={scenario} onChange={setScenario} />
      <Player key={scenario} steps={QUEUE_STEPS[scenario]}>
        {([time, status, text]) => (
          <div className="caption">
            <strong>{time}</strong> <Status value={status} />
            <p>{text}</p>
          </div>
        )}
      </Player>
    </>
  );
}

// ---------------------------------------------------------------- Fragments

const SAMPLE = `Reglamento interno

Vacaciones. El personal de jornada completa tiene 14 días de vacaciones por año. El personal de jornada parcial tiene 7 días. Se piden con un mes de anticipación.

Horario. La entrada es de 8 a 9 y la salida, ocho horas después. Las horas extra se acuerdan antes con cada responsable y se pagan con un recargo del 50 %.

Seguridad. El casco es obligatorio en toda la planta. Ante un incendio hay que salir por la escalera norte, sin usar el ascensor.`;

export function ChunksDemo() {
  const [text, setText] = useState(SAMPLE);
  const [size, setSize] = useState(200);
  const [wanted, setOverlap] = useState(40);
  const overlap = Math.min(wanted, size / 2);
  const chunks = splitText(text, size, overlap);
  return (
    <>
      <label className="field">
        Texto del documento
        <textarea rows={7} maxLength={5000} value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <div className="sliders">
        <Slider label="Tamaño máximo" min={60} max={500} step={20} value={size} onChange={setSize} />
        <Slider label="Solapamiento" min={0} max={size / 2} step={10} value={overlap} onChange={setOverlap} />
      </div>
      <p>
        <strong>{chunks.length === 1 ? '1 fragmento' : `${chunks.length} fragmentos`}</strong>
        {overlap > 0 && chunks.length > 1 && (
          <>
            . Lo <mark>marcado</mark> se repite del fragmento anterior.
          </>
        )}
      </p>
      <ol className="chunks">
        {chunks.map(({ content, start }, index) => {
          const repeated = Math.max(0, (chunks[index - 1]?.end ?? 0) - start);
          return (
            <li key={start}>
              {repeated > 0 && <mark>{content.slice(0, repeated)}</mark>}
              {content.slice(repeated)}
              <span className="muted">{content.length} caracteres</span>
            </li>
          );
        })}
      </ol>
    </>
  );
}

// ---------------------------------------------------------------- Meaning

export function AngleDemo() {
  const [angle, setAngle] = useState(25);
  const radians = (angle * Math.PI) / 180;
  const similarity = cosineSimilarity([1, 0], [Math.cos(radians), Math.sin(radians)]);
  const arrow = (degrees: number) => ({
    x2: 100 + 82 * Math.cos((degrees * Math.PI) / 180),
    y2: 92 - 82 * Math.sin((degrees * Math.PI) / 180),
  });
  return (
    <div className="angle">
      <svg viewBox="0 0 200 104" role="img" aria-label={`Dos flechas separadas por ${angle} grados`}>
        <defs>
          <marker id="angle-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0 0 10 5 0 10z" />
          </marker>
        </defs>
        <line x1="100" y1="92" {...arrow(0)} markerEnd="url(#angle-arrow)" />
        <line x1="100" y1="92" {...arrow(angle)} markerEnd="url(#angle-arrow)" />
      </svg>
      <div>
        <Slider label="Grados entre las flechas" min={0} max={180} step={5} value={angle} onChange={setAngle} />
        <p>
          Similitud: <strong>{decimal(similarity)}</strong>.{' '}
          {angle <= 30 ? 'Dicen casi lo mismo.' : angle < 75 ? 'Tienen algo en común.' : angle <= 105 ? 'No tienen nada que ver.' : 'Apuntan a lados opuestos.'}
        </p>
      </div>
    </div>
  );
}

const TOPICS = ['Descanso', 'Dinero', 'Horario', 'Seguridad'];
const PHRASES: [text: string, vector: number[]][] = [
  ['El personal de jornada completa tiene 14 días de licencia anual.', [9, 1, 3, 0]],
  ['El sueldo se deposita el último día hábil del mes.', [0, 9, 2, 0]],
  ['La entrada es de 8 a 9, con salida flexible.', [1, 0, 9, 0]],
  ['El casco es obligatorio en toda la planta.', [0, 0, 1, 9]],
  ['Por matrimonio corresponden 10 días corridos sin trabajar.', [8, 1, 1, 0]],
  ['Las horas extra se pagan con un recargo del 50 %.', [0, 7, 6, 0]],
  ['Ante un incendio, salir por la escalera norte.', [1, 0, 2, 8]],
];
const QUESTIONS = {
  holidays: '¿Cuándo puedo tomarme vacaciones?',
  late: '¿Cuánto cobro si me quedo hasta tarde?',
  protection: '¿Qué protección tengo que usar?',
  salary: '¿Cuándo se deposita el sueldo?',
};
const QUESTION_VECTORS: Record<keyof typeof QUESTIONS, number[]> = {
  holidays: [9, 0, 3, 0],
  late: [1, 7, 5, 0],
  protection: [0, 0, 1, 9],
  salary: [0, 9, 2, 0],
};

const words = (text: string): string[] => text.toLowerCase().match(/[a-záéíóúüñ]{4,}/g) ?? [];

export function MeaningDemo() {
  const [question, setQuestion] = useState<keyof typeof QUESTIONS>('holidays');
  const [method, setMethod] = useState<'words' | 'meaning'>('meaning');
  const [topK, setTopK] = useState(2);
  const vector = QUESTION_VECTORS[question];
  const asked = words(QUESTIONS[question]);
  const results = PHRASES.map(([text, other]) => ({
    text,
    vector: other,
    score: cosineSimilarity(vector, other),
    shared: words(text).filter((word) => asked.includes(word)),
  })).sort((a, b) => (method === 'meaning' ? b.score - a.score : b.shared.length - a.shared.length));
  const isFound = (index: number) => index < topK && (method === 'meaning' || results[index]!.shared.length > 0);
  return (
    <>
      <Choices label="Pregunta:" options={QUESTIONS} value={question} onChange={setQuestion} />
      <Choices
        label="Buscar por:"
        options={{ meaning: 'Significado', words: 'Palabras iguales' }}
        value={method}
        onChange={setMethod}
      />
      {method === 'meaning' && (
        <p>
          Vector de la pregunta:{' '}
          {TOPICS.map((topic, i) => (
            <span key={topic} className="number">
              {topic} <strong>{vector[i]}</strong>
            </span>
          ))}
        </p>
      )}
      <Slider label="Fragmentos que se eligen" min={1} max={5} value={topK} onChange={setTopK} />
      <ol className="results" aria-live="polite">
        {results.map(({ text, vector, score, shared }, index) => (
          <li key={text} className={isFound(index) ? 'found' : undefined}>
            <span>{text}</span>
            {method === 'meaning' ? (
              <span className="score">
                <Bar value={score} />
                <strong>{decimal(score)}</strong>
                <span className="muted">[{vector.join(', ')}]</span>
              </span>
            ) : (
              <span className="muted">
                {shared.length ? `En común: ${shared.join(', ')}` : 'Ninguna palabra en común'}
              </span>
            )}
          </li>
        ))}
      </ol>
      {!isFound(0) && (
        <p className="outcome">
          <strong>No encontró nada</strong>, aunque la respuesta está en la lista. Buscando por palabras hay
          que adivinar cuáles usó quien escribió el documento.
        </p>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Answers

const GUESSES = {
  alone: [['14 días', 0.38], ['15 días', 0.27], ['dos semanas', 0.21], ['30 días', 0.14]],
  grounded: [['21 días', 0.96], ['14 días', 0.02], ['tres semanas', 0.01], ['15 días', 0.01]],
} as const;

export function NextWordDemo() {
  const [context, setContext] = useState<keyof typeof GUESSES>('alone');
  return (
    <>
      <Choices
        label="El modelo recibe:"
        options={{ alone: 'Solo la frase', grounded: 'La frase y un fragmento' }}
        value={context}
        onChange={setContext}
      />
      {context === 'grounded' && (
        <blockquote>En esta empresa, el personal tiene 21 días de vacaciones por año.</blockquote>
      )}
      <p>
        <strong>"Las vacaciones en mi empresa son de…"</strong>
      </p>
      <ul className="guesses" aria-live="polite">
        {GUESSES[context].map(([text, chance]) => (
          <li key={text}>
            <span>{text}</span>
            <Bar value={chance} />
            <span>{percent(chance)}</span>
          </li>
        ))}
      </ul>
      <p className="muted">Los porcentajes son inventados para el ejemplo.</p>
    </>
  );
}

const SOURCES = [
  'El personal de jornada completa tiene 14 días de vacaciones por año.',
  'Las vacaciones se piden con un mes de anticipación.',
];
const REPLIES: Record<
  'good' | 'uncited' | 'invented' | 'unknown',
  { label: string; answered: boolean; answer: string; citations: number[] }
> = {
  good: { label: 'Responde y cita el fragmento 1', answered: true, answer: 'Tenés 14 días por año.', citations: [1] },
  uncited: { label: 'Responde sin citar', answered: true, answer: 'Tenés 14 días por año.', citations: [] },
  invented: { label: 'Cita un fragmento que no existe', answered: true, answer: 'Tenés 30 días por año.', citations: [7] },
  unknown: { label: 'Avisa que no está', answered: false, answer: '', citations: [] },
};
const REPLY_LABELS = Object.fromEntries(
  Object.entries(REPLIES).map(([key, { label }]) => [key, label]),
) as Record<keyof typeof REPLIES, string>;

export function CitationsDemo() {
  const [chosen, setChosen] = useState<keyof typeof REPLIES>('invented');
  const { answered, answer, citations } = REPLIES[chosen];
  const shown = isShown(answered, citations, SOURCES.length);
  return (
    <>
      <p>
        <strong>Lo que se envía.</strong> La pregunta "¿Cuántos días de vacaciones tengo?" y estos fragmentos:
      </p>
      <ol>
        {SOURCES.map((source) => (
          <li key={source}>{source}</li>
        ))}
      </ol>
      <Choices label="Qué hace el modelo:" options={REPLY_LABELS} value={chosen} onChange={setChosen} />
      <dl className="facts">
        <div>
          <dt>¿Pudo responder?</dt>
          <dd>{answered ? 'Sí' : 'No'}</dd>
        </div>
        <div>
          <dt>Respuesta</dt>
          <dd>{answer || 'Vacía'}</dd>
        </div>
        <div>
          <dt>Fragmentos citados</dt>
          <dd>{citations.join(', ') || 'Ninguno'}</dd>
        </div>
      </dl>
      <div aria-live="polite">
        <p>
          <strong>Lo que ves en el chat:</strong>
        </p>
        {shown ? (
          <div className="reply">
            <p>{answer}</p>
            <blockquote>
              {SOURCES[0]}
              <footer>Reglamento interno, página 3</footer>
            </blockquote>
          </div>
        ) : (
          <div className="reply unknown">
            <strong>Sin información suficiente</strong>
            <p>No hay información suficiente en los documentos disponibles para responder esa pregunta.</p>
          </div>
        )}
      </div>
    </>
  );
}

export function RewriteDemo() {
  const [memory, setMemory] = useState<'on' | 'off'>('off');
  return (
    <>
      <div className="talk">
        <p className="bubble">¿Cuántos días de vacaciones tiene el personal de jornada completa?</p>
        <p>14 días por año.</p>
        <p className="bubble">¿Y los de jornada parcial?</p>
      </div>
      <Choices
        label="Reescribir la pregunta:"
        options={{ off: 'No', on: 'Sí' }}
        value={memory}
        onChange={setMemory}
      />
      <p className="outcome" aria-live="polite">
        Se busca:{' '}
        <strong>
          {memory === 'on'
            ? '"¿Cuántos días de vacaciones tiene el personal de jornada parcial?"'
            : '"¿Y los de jornada parcial?"'}
        </strong>
        <br />
        {memory === 'on'
          ? 'La pregunta se entiende sola y encuentra el fragmento de las vacaciones.'
          : 'No dice de qué se habla: puede traer fragmentos sobre horarios, sueldos o cualquier otro tema.'}
      </p>
    </>
  );
}

// ---------------------------------------------------------------- Agent

const TASKS = {
  read: 'Resumí mi último documento de legales y decime si habla de multas',
  remove: 'Borrá todos mis documentos viejos',
};
type AgentStep = [who: string, what: string, result: string];
const AGENT_STEPS: Record<keyof typeof TASKS, AgentStep[]> = {
  read: [
    ['El modelo pide', 'Listar documentos, con la etiqueta "legales", solo 1', 'Primero necesita saber cuál es el último.'],
    ['La aplicación responde', 'Contrato de alquiler, subido el 12 de diciembre. Fuente 1.', 'El backend hizo la búsqueda, y solo entre tus documentos.'],
    ['El modelo pide', 'Dos cosas a la vez: resumir ese documento, y buscar "multas por incumplimiento"', 'No dependen una de la otra, así que las pide juntas y ahorra una vuelta.'],
    ['La aplicación responde', 'El resumen es la fuente 2. Un fragmento sobre la multa por mora es la fuente 3.', 'Cada cosa que el modelo lee recibe un número, para poder citarla.'],
    ['El modelo pide', 'Responder, citando las fuentes 2 y 3', 'Dar la respuesta final también es una herramienta: así siempre llega ordenada y con sus citas.'],
  ],
  remove: [
    ['El modelo recibe', 'El pedido y la lista de herramientas: buscar, listar, leer, resumir y responder', 'No hay ninguna para borrar. No es que la tenga prohibida: no existe.'],
    ['El modelo pide', 'Responder que no puede hacerlo', 'Vas a ver "Sin información suficiente". Tus documentos siguen como estaban.'],
  ],
};

export function AgentDemo() {
  const [task, setTask] = useState<keyof typeof TASKS>('read');
  return (
    <>
      <Choices label="Pedido:" options={TASKS} value={task} onChange={setTask} />
      <Player key={task} steps={AGENT_STEPS[task]}>
        {([who, what, why]) => (
          <div className="caption">
            <span className="muted">{who}</span>
            <strong>{what}</strong>
            <p>{why}</p>
          </div>
        )}
      </Player>
    </>
  );
}

// ---------------------------------------------------------------- Limits

const PER_MINUTE = 10;

export function LimitDemo() {
  const [now, setNow] = useState(0);
  const [count, setCount] = useState(0);
  const wait = secondsToWait(count, PER_MINUTE, now, 60);
  const advance = () => {
    // The count belongs to the minute of the clock: it starts again with the next one
    if (Math.floor((now + 10) / 60) > Math.floor(now / 60)) setCount(0);
    setNow(now + 10);
  };
  return (
    <>
      <div className="row">
        <button type="button" className="primary" onClick={() => setCount(count + 1)}>
          Preguntar
        </button>
        <button type="button" onClick={advance}>
          Dejar pasar 10 segundos
        </button>
        <span className="muted">
          Reloj: 10:{String(Math.floor(now / 60) % 60).padStart(2, '0')}:{String(now % 60).padStart(2, '0')}
        </span>
      </div>
      <div aria-live="polite">
        <p>
          Consultas en este minuto: <strong>{Math.min(count, PER_MINUTE)}</strong> de {PER_MINUTE}
        </p>
        <Bar value={Math.min(1, count / PER_MINUTE)} />
        {wait > 0 && (
          <p className="error">
            {errorText(new ApiError(429, `Rate limit reached. Try again in ${wait} seconds`))}
          </p>
        )}
      </div>
    </>
  );
}
