import { useState } from 'react';
import { Link } from 'react-router';

import { ApiError, errorText } from '../errors';
import { GLOSSARY } from './glossary';
import { Quiz } from './ui';

/** The first item is what the services answer, so that the text here is always the one of the app. */
const PROBLEMS: [group: string, items: [error: ApiError, why: string, fix: string][]][] = [
  [
    'Al subir o procesar',
    [
      [new ApiError(422, 'No text found'), 'El PDF es un escaneo o el archivo está vacío.', 'Pasalo por un programa con OCR y subí el resultado, o buscá la versión original.'],
      [new ApiError(422, 'The PDF is password-protected'), 'Está cifrado y sin la contraseña no se puede leer.', 'Abrilo con su contraseña, guardá una copia sin ella y subí esa.'],
      [new ApiError(400, 'Corrupted or invalid PDF file'), 'Se cortó una descarga o le cambiaron la extensión.', 'Abrilo en tu computadora. Si abre, guardalo de nuevo desde el programa original.'],
      [new ApiError(400, 'Unsupported file extension'), 'Es de otro tipo, como una imagen o una planilla.', 'Exportalo a PDF. Casi todos los programas pueden.'],
      [new ApiError(413, 'exceeds maximum allowed size'), 'Pesa más de 15 MB, en general por las imágenes.', 'Dividilo en partes o exportalo con menos calidad de imagen.'],
    ],
  ],
  [
    'Al preguntar, buscar o resumir',
    [
      [new ApiError(503, 'Gemini is temporarily unavailable'), 'El servicio de Google está sobrecargado o no hay conexión.', 'Esperá un momento y reintentá. En el chat, tu pregunta vuelve al cuadro de texto para que no la escribas otra vez.'],
      [new ApiError(503, 'The Gemini quota was exceeded'), 'Se gastó lo que permite el plan de Gemini para toda la aplicación.', 'Esperá. Si pasa seguido, avisale a quien administra el sistema.'],
      [new ApiError(429, 'Rate limit reached. Try again in 40 seconds'), 'Es tu propio límite: por minuto, por hora o por día.', 'Esperá el tiempo que indica.'],
      [new ApiError(409, 'There are no READY documents'), 'No subiste nada, o todavía se está procesando.', 'Subí un documento y esperá a que diga "Listo".'],
      [new ApiError(409, 'The documents have no up-to-date search index'), 'Se procesaron con una versión anterior y sus vectores no se pueden comparar.', 'Abrí cada documento y tocá "Volver a procesar".'],
      [new ApiError(413, 'The document is too long to summarize'), 'El resumen lee el texto completo y tiene un máximo de 200.000 caracteres.', 'Preguntá por las partes que te interesan: el chat no tiene ese límite.'],
    ],
  ],
  [
    'Al entrar',
    [
      [new ApiError(0, ''), 'El backend está apagado o reiniciándose.', 'Esperá un minuto y recargá la página.'],
      [new ApiError(401, ''), 'Pasó mucho tiempo sin actividad.', 'Volvé a ingresar. Lo que subiste sigue ahí.'],
    ],
  ],
];

export function Problems() {
  return (
    <>
      <p className="lead">Buscá el mensaje que te apareció y mirá qué hacer.</p>
      {PROBLEMS.map(([group, items]) => (
        <section key={group}>
          <h2>{group}</h2>
          {items.map(([error, why, fix]) => (
            <details key={error.message + error.status} className="problem">
              <summary>{errorText(error)}</summary>
              <p>
                <strong>Por qué pasa.</strong> {why}
              </p>
              <p>
                <strong>Qué hacer.</strong> {fix}
              </p>
            </details>
          ))}
        </section>
      ))}
      <h2>Responde "Sin información suficiente", pero el dato está</h2>
      <p>No es un error: no encontró un fragmento que lo dijera con claridad. Probá, en este orden:</p>
      <ol>
        <li>Preguntá de forma más concreta, nombrando el tema.</li>
        <li>
          Buscalo en <Link to="/buscar">Buscar</Link>, que muestra más fragmentos, para saber en qué
          documento está.
        </li>
        <li>Empezá una conversación nueva y elegí solo el documento donde está.</li>
        <li>Encendé el modo agente, que puede buscar varias veces con palabras distintas.</li>
        <li>
          Fijate si el dato está en una imagen, un encabezado o una nota al pie: esas partes{' '}
          <Link to="/manual/documentos">no siempre se leen</Link>.
        </li>
      </ol>
      <h2>La respuesta está mal</h2>
      <p>
        Abrí las fuentes. Si el fragmento dice otra cosa, el modelo lo interpretó mal: reformulá la
        pregunta. Si el fragmento dice lo mismo, el error está en el documento. A veces hay dos versiones
        subidas y se usó la vieja: borrá la que ya no vale.
      </p>
      <Quiz
        question="Un documento falló porque el servicio no respondía. ¿Qué conviene hacer?"
        correct={1}
        options={[
          ['Borrarlo y subirlo de nuevo', 'Funciona, pero repite todo el trabajo y perdés el título y las etiquetas.'],
          ['Tocar "Volver a procesar" más tarde', 'El archivo está guardado, y además se aprovecha lo que ya estaba hecho.'],
          ['Convertirlo a otro formato', 'El archivo está bien. El problema era del servicio.'],
        ]}
      />
    </>
  );
}

/** Without accents or capitals, so that "alucinacion" finds "Alucinación". */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const ENTRIES = Object.values(GLOSSARY).toSorted(([a], [b]) => a.localeCompare(b, 'es'));

export function Glossary() {
  const [search, setSearch] = useState('');
  const wanted = plain(search.trim());
  const found = ENTRIES.filter(([name, text]) => plain(`${name} ${text}`).includes(wanted));
  return (
    <>
      <p className="lead">Todas las palabras técnicas del manual, en lenguaje común.</p>
      <input
        type="search"
        className="lookup"
        aria-label="Buscar en el glosario"
        placeholder="Buscar una palabra"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {found.length === 0 && <p className="empty">Esa palabra no está en el glosario.</p>}
      <dl className="glossary">
        {found.map(([name, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
