import { useState } from 'react';

import { Choices, Player } from './ui';

const NODES = {
  nav: { x: 0, y: 0, name: 'Tu navegador', role: 'La interfaz' },
  kc: { x: 1, y: 0, name: 'Keycloak', role: 'Cuentas' },
  pg: { x: 2, y: 0, name: 'PostgreSQL', role: 'Datos de cuentas' },
  redis: { x: 0, y: 1, name: 'Redis', role: 'Cola y límites' },
  back: { x: 1, y: 1, name: 'Backend', role: 'El coordinador' },
  mongo: { x: 2, y: 1, name: 'MongoDB', role: 'Tus datos' },
  disk: { x: 0, y: 2, name: 'Disco', role: 'Los archivos' },
  ia: { x: 1, y: 2, name: 'Servicio de IA', role: 'Lee y consulta' },
  gemini: { x: 2, y: 2, name: 'Gemini', role: 'Google, afuera' },
} as const;
type Node = keyof typeof NODES;

const LINKS: [Node, Node][] = [
  ['nav', 'kc'], ['kc', 'pg'], ['nav', 'back'], ['back', 'kc'], ['back', 'redis'],
  ['back', 'mongo'], ['back', 'disk'], ['back', 'ia'], ['ia', 'gemini'],
];

/** The path goes through its nodes in order. With only one, that piece works on its own. */
type Step = [path: Node[], title: string, text: string];

const JOURNEYS: Record<'login' | 'upload' | 'search' | 'ask', Step[]> = {
  login: [
    [['nav', 'kc'], 'Tocás "Ingresar"', 'La interfaz no te pide la contraseña: te manda a la pantalla de Keycloak, que es quien se ocupa de las cuentas.'],
    [['kc', 'pg'], 'Keycloak comprueba quién sos', 'Compara lo que escribiste con lo que tiene guardado en su propia base de datos.'],
    [['kc', 'nav'], 'Te entrega un pase', 'Tu navegador vuelve a la aplicación con un pase temporal, el token. La contraseña quedó en Keycloak.'],
    [['nav', 'back'], 'Primer pedido', 'La interfaz pide tus documentos y adjunta el token.'],
    [['back', 'kc'], 'El backend busca cómo comprobar el pase', 'Le pide a Keycloak sus claves públicas, que sirven para verificar la firma del token. Las recuerda, así que no pregunta en cada pedido.'],
    [['back', 'mongo'], 'Busca tu perfil', 'Si es la primera vez que entrás, crea uno con tu nombre, tu correo y tu rol. Nunca con tu contraseña.'],
    [['back', 'nav'], 'Ya estás adentro', 'La interfaz recibe los datos y muestra el inicio.'],
  ],
  upload: [
    [['nav', 'back'], 'Soltás un archivo', 'La interfaz lo envía al backend junto con tu token.'],
    [['back'], 'Control de entrada', 'El backend comprueba el tamaño, el tipo y el contenido real del archivo. Si algo está mal, lo rechaza y no guarda nada.'],
    [['back', 'disk'], 'Guarda el original', 'Lo guarda con un nombre al azar, para que dos archivos llamados igual no se pisen.'],
    [['back', 'mongo'], 'Abre una ficha', 'Anota el título, el tamaño, la fecha y el dueño, con el estado "Procesando".'],
    [['back', 'redis'], 'Deja una tarea pendiente', 'Leer un documento puede tardar, así que lo anota en la cola y te responde enseguida. Podés seguir usando la aplicación.'],
    [['redis', 'back'], 'Alguien toma la tarea', 'Una parte del backend, llamada worker, está siempre atenta a la cola. Toma la tarea y empieza.'],
    [['back', 'ia', 'back'], 'Lectura', 'El servicio de IA extrae el texto, lo limpia y lo parte en fragmentos cortos. Hasta acá no participa Gemini.'],
    [['back', 'ia', 'gemini'], 'Traducción a números', 'Los fragmentos van a Gemini en tandas de hasta 100. Por cada uno devuelve un vector: 768 números que representan su significado.'],
    [['back', 'mongo'], 'Todo a la base', 'Guarda cada fragmento con su vector y cambia el estado a "Listo".'],
    [['back', 'nav'], 'Te avisa', 'El backend le manda a tu navegador un aviso con el documento que cambió, sin que nadie se lo pida. La interfaz pide los datos nuevos y el estado cambia solo.'],
  ],
  search: [
    [['nav', 'back'], 'Escribís qué buscás', 'Viaja con tu token.'],
    [['back', 'redis'], 'Cuenta el uso', 'Una búsqueda gasta lo mismo que una pregunta: suma uno a tus consultas del minuto y del día.'],
    [['back', 'mongo'], 'Qué podés leer', 'Busca los documentos listos a los que tenés acceso.'],
    [['back', 'ia', 'gemini'], 'Tu frase se vuelve números', 'Gemini la convierte en un vector. Es lo único que hace en una búsqueda: no redacta nada.'],
    [['back', 'mongo'], 'Comparación', 'El backend compara ese vector con el de cada fragmento permitido y se queda con los 10 más parecidos.'],
    [['back', 'nav'], 'Ves los fragmentos', 'Tal como están en los documentos, del más parecido al menos.'],
  ],
  ask: [
    [['nav', 'back'], 'Enviás una pregunta', 'Viaja con tu token y, si elegiste algunos documentos, con esa selección.'],
    [['back', 'redis'], 'Cuenta el uso', 'Suma uno a tus consultas del minuto y del día. Si te pasaste, corta acá y te dice cuánto esperar.'],
    [['back', 'mongo'], 'Qué podés leer', 'Busca los documentos listos a los que tenés acceso. Los demás quedan afuera desde este momento. Si la conversación ya tenía mensajes, trae los últimos 6.'],
    [['back', 'ia', 'gemini'], 'La pregunta también se vuelve números', 'Gemini la convierte en un vector, para poder compararla con los fragmentos. Si es una repregunta, antes la reescribe completa.'],
    [['back', 'mongo'], 'Búsqueda', 'El backend compara ese vector con el de cada fragmento permitido y se queda con los 5 más parecidos.'],
    [['back', 'ia', 'gemini'], 'Redacción', 'Gemini recibe la pregunta y solo esos 5 fragmentos, con la orden de no usar nada más.'],
    [['gemini', 'ia', 'back'], 'Control de las citas', 'Vuelve la respuesta con los números de los fragmentos usados. Si no cita ninguno que exista, se descarta y vas a ver "Sin información suficiente".'],
    [['back', 'mongo'], 'Guarda la conversación', 'Pregunta, respuesta y fuentes se guardan juntas, recién al final. Si algo falló antes, no queda nada a medias.'],
    [['back', 'nav'], 'Ves la respuesta', 'Con sus fuentes, para que puedas comprobarla.'],
  ],
};

const WIDTH = 108;
const HEIGHT = 50;
const center = (node: Node) => ({ x: 58 + NODES[node].x * 122, y: 29 + NODES[node].y * 88 });

/** The line between two boxes, cut where it meets their borders. */
function between(from: Node, to: Node) {
  const a = center(from);
  const b = center(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const inside = Math.min(WIDTH / 2 / Math.abs(dx), HEIGHT / 2 / Math.abs(dy));
  const at = (t: number) => ({ x: a.x + dx * t, y: a.y + dy * t });
  return { start: at(inside), end: at(1 - inside) };
}

export function SystemMap({ path = [] }: { path?: Node[] }) {
  const active = path.slice(1).map((to, i) => [path[i]!, to] as const);
  return (
    <svg className="map" viewBox="0 0 360 234" role="img" aria-label="Mapa de las piezas de KnowledgeFlow">
      <defs>
        <marker id="map-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse">
          <path d="M0 0 10 5 0 10z" />
        </marker>
      </defs>
      {LINKS.map(([from, to]) => {
        const { start, end } = between(from, to);
        return <line key={from + to} x1={start.x} y1={start.y} x2={end.x} y2={end.y} />;
      })}
      {active.map(([from, to]) => {
        const { start, end } = between(from, to);
        return (
          <line key={from + to} className="on" x1={start.x} y1={start.y} x2={end.x} y2={end.y} markerEnd="url(#map-arrow)" />
        );
      })}
      {(Object.keys(NODES) as Node[]).map((node) => {
        const { x, y } = center(node);
        return (
          <g key={node} className={`${path.includes(node) ? 'on' : ''} ${node === 'gemini' ? 'outside' : ''}`}>
            <rect x={x - WIDTH / 2} y={y - HEIGHT / 2} width={WIDTH} height={HEIGHT} rx="8" />
            <text x={x} y={y - 3}>{NODES[node].name}</text>
            <text x={x} y={y + 14} className="role">{NODES[node].role}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function Journey() {
  const [journey, setJourney] = useState<keyof typeof JOURNEYS>('ask');
  return (
    <>
      <Choices
        label="Seguir el recorrido de:"
        options={{ login: 'Ingresar', upload: 'Subir un documento', search: 'Buscar', ask: 'Hacer una pregunta' }}
        value={journey}
        onChange={setJourney}
      />
      <Player key={journey} steps={JOURNEYS[journey]}>
        {([path, title, text], index) => (
          <>
            <SystemMap path={path} />
            <div className="caption">
              <strong>
                {index + 1}. {title}
              </strong>
              <p>{text}</p>
            </div>
          </>
        )}
      </Player>
    </>
  );
}
