# KnowledgeFlow

Una aplicación para preguntarles a tus documentos. Subís archivos PDF, DOCX o TXT, preguntás en lenguaje común y recibís una respuesta que muestra de qué fragmento salió. Si los documentos no contienen la respuesta, lo dice.

Es un proyecto de portfolio, pensado como un sistema de producción a pequeña escala: identidad con Keycloak, procesamiento en segundo plano, búsqueda semántica, un agente con herramientas, tests, CI y una instalación con HTTPS y copias de seguridad.

- [Probarla en cinco minutos](#probarla-en-cinco-minutos)
- [Arquitectura](#arquitectura)
- [Cómo funciona la IA](#cómo-funciona-la-ia)
- [API](docs/api.md)
- [Seguridad](docs/seguridad.md)
- [Instalación en un servidor](infrastructure/production/README.md)
- [Estado del proyecto y todas las decisiones](PROJECT_STATUS.md)

## El problema

En una organización, la información está repartida en manuales, reglamentos y políticas. Encontrar un dato lleva tiempo, y un asistente de IA común puede inventarlo. KnowledgeFlow responde solo con el contenido de los documentos a los que la persona tiene acceso, y cita los fragmentos usados para que se puedan comprobar.

## Probarla en cinco minutos

Hace falta Docker con Compose v2 y una clave de Gemini, que se crea en [Google AI Studio](https://aistudio.google.com/apikey).

```bash
cp .env.example .env          # y completar GEMINI_API_KEY
docker compose up -d --build
```

La primera vez tarda unos minutos. Después:

1. Abrir <http://localhost:5173> e ingresar con `standard_user` y `User123!`, o crear una cuenta.
2. Cargar los documentos de demostración con `node demo/cargar.mjs` (Node 20 o superior), o subir archivos propios. [`demo/`](demo/README.md) también propone preguntas.
3. Preguntar en el chat.

`admin_user`, con la clave `Admin123!`, ve además Administración. Los dos son usuarios de ejemplo y solo existen en el entorno de desarrollo.

Los datos quedan en volúmenes de Docker y sobreviven a `docker compose down`. `docker compose down -v` los borra.

| Servicio | Dirección |
| :--- | :--- |
| Aplicación | <http://localhost:5173> |
| API y su documentación interactiva | <http://localhost:3000/api/docs> |
| Keycloak | <http://localhost:8080> |
| Servicio de IA | <http://localhost:8000> |
| MongoDB y Redis | `localhost:27017` y `localhost:6379` |

Los puertos solo se abren en la misma máquina.

## Arquitectura

```mermaid
flowchart LR
    UI["Interfaz web<br/>React"]
    KC["Keycloak<br/>identidad"]
    PG[("PostgreSQL")]
    API["Backend<br/>NestJS"]
    W["Worker<br/>en el mismo proceso"]
    R[("Redis<br/>cola y límites")]
    M[("MongoDB<br/>datos y vectores")]
    F[("Archivos<br/>volumen")]
    AI["Servicio de IA<br/>FastAPI"]
    G["API de Gemini"]

    UI -->|"ingreso con PKCE"| KC
    KC --- PG
    UI -->|"REST con token"| API
    API -.->|"avisos por WebSocket"| UI
    API -->|"claves públicas"| KC
    API --> M
    API --> F
    API -->|"encola"| R
    R -->|"entrega"| W
    W --> M
    W -->|"archivo y textos"| AI
    API -->|"pregunta y fragmentos"| AI
    AI --> G
```

- **La interfaz** solo habla con Keycloak y con el backend.
- **El backend** decide todo lo que depende de permisos: qué documentos se buscan, qué fragmentos se envían y qué puede hacer el agente.
- **El servicio de IA** no conoce usuarios ni accede a la base. Recibe texto ya autorizado y es el único que tiene la clave de Gemini.
- **PostgreSQL** es solo de Keycloak.

| Parte | Tecnologías |
| :--- | :--- |
| `frontend/` | React 19, TypeScript, Vite, TanStack Query, keycloak-js, Socket.IO |
| `backend/` | NestJS 11, TypeScript, Mongoose, BullMQ, Passport JWT, Socket.IO |
| `ai-service/` | Python 3.11 o superior, FastAPI, Pydantic, pypdf, python-docx |
| Infraestructura | Keycloak 24, MongoDB 7, Redis 7, PostgreSQL 16, Docker Compose, Caddy en producción |
| Calidad | Jest, Vitest, Pytest, ESLint, Ruff, mypy, GitHub Actions |

```text
backend/          API, permisos, cola, búsqueda, chat y agente
ai-service/       extracción de texto y llamadas a Gemini
frontend/         interfaz web y manual de usuario
infrastructure/   Keycloak (realm y tema) e instalación de producción
demo/             documentos de ejemplo y script para cargarlos
docs/             API y seguridad
```

## Cómo funciona la IA

### Al subir un documento

```mermaid
sequenceDiagram
    actor U as Usuario
    participant B as Backend
    participant W as Worker
    participant A as Servicio de IA
    participant G as Gemini
    U->>B: archivo
    B->>B: valida tipo, tamaño y contenido
    B-->>U: PROCESSING
    B->>W: trabajo en la cola
    W->>A: archivo
    A-->>W: texto limpio, en fragmentos
    W->>A: textos
    A->>G: embeddings
    G-->>A: vectores
    A-->>W: vectores
    W->>W: guarda en MongoDB
    W-->>U: aviso: READY o FAILED
```

Un embedding es una lista de números que representa el significado de un texto. Dos textos parecidos tienen números parecidos, aunque no compartan palabras. Si algo falla por un motivo pasajero, el trabajo se reintenta hasta tres veces y sigue desde los fragmentos que ya tenían su vector.

### Al preguntar (RAG)

1. Si es una repregunta, como "¿y los de jornada parcial?", Gemini la reescribe para que se entienda sola.
2. Se calcula su embedding y se buscan los `TOP_K` fragmentos más parecidos, **solo entre los documentos permitidos**.
3. Gemini responde con esos fragmentos e indica cuáles usó.
4. Si no cita ningún fragmento real, la respuesta se descarta y se informa que falta información.

### Modo agente

Para pedidos que no se resuelven con una sola búsqueda, como comparar dos documentos. Gemini elige entre cuatro herramientas de solo lectura: buscar, listar, leer y resumir. El backend las ejecuta con los permisos del usuario y le devuelve el resultado, hasta `AGENT_MAX_STEPS` rondas. No puede modificar ni borrar nada.

## Seguridad

- Ingreso con OpenID Connect y PKCE. Cada pedido se valida con la firma, el emisor, la audiencia y el vencimiento del token.
- Cada persona ve solo sus documentos. Las conversaciones son privadas también para los administradores.
- El contenido de los documentos se trata como datos y nunca como instrucciones. Las respuestas sin una fuente real se descartan.
- Límites por usuario para la API, el uso de IA y las subidas.

Las amenazas consideradas y lo que falta están en [`docs/seguridad.md`](docs/seguridad.md).

## Configuración

Todas las variables están explicadas en [`.env.example`](.env.example). Las que más se cambian:

| Variable | Por defecto | Para qué |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | vacía | Sin ella no se procesan documentos ni se responde |
| `GEMINI_CHAT_MODEL` | `gemini-3.5-flash-lite` | Modelo que responde |
| `INTERNAL_SERVICE_SECRET` | valor de desarrollo | Clave entre el backend y el servicio de IA |
| `TOP_K` | `5` | Fragmentos que se usan para responder |
| `CHUNK_SIZE` y `CHUNK_OVERLAP` | `500` y `50` | Tamaño y solapamiento de los fragmentos, en caracteres |
| `MAX_FILE_SIZE_MB` | `15` | Tamaño máximo de un archivo |
| `RATE_LIMIT_AI_PER_MINUTE` y `RATE_LIMIT_AI_PER_DAY` | `10` y `200` | Usos de IA por usuario |

Al cambiar el modelo de embeddings o sus dimensiones hay que volver a procesar los documentos.

## Desarrollo y tests

Requiere Node 22 y Python 3.11 o superior. Los detalles están en el README de [`backend`](backend/README.md), [`frontend`](frontend/README.md) y [`ai-service`](ai-service/README.md).

| Qué | Comando |
| :--- | :--- |
| Backend: unitarios, lint y tipos | `cd backend && npm test && npm run lint && npm run typecheck` |
| Backend: de punta a punta, con los servicios encendidos | `cd backend && npm run test:e2e` |
| Interfaz | `cd frontend && npm test && npm run typecheck` |
| Servicio de IA | `cd ai-service && pytest && ruff check . && mypy` |
| Comportamiento de Gemini, con una clave real | `cd ai-service && pytest evals` |

GitHub Actions corre todo menos el último en cada pull request. Además construye las imágenes, levanta la instalación de producción desde cero y prueba la copia de seguridad.

## Decisiones técnicas

| Decisión | Por qué | Qué se resigna |
| :--- | :--- | :--- |
| Dos lenguajes: NestJS y Python | Python tiene mejores librerías para extraer texto. El backend conserva los permisos | Un servicio más para operar |
| Búsqueda exacta en MongoDB, sin base vectorial | Alcanza para miles de fragmentos y evita otro servicio. Está detrás de la interfaz `VectorStore` | El tiempo crece con la cantidad de fragmentos |
| El backend recupera y Python responde | Los permisos se aplican en un solo lugar | Los fragmentos viajan por la red interna |
| Bucle propio para el agente, sin framework | Se ve y se controla cada paso, cada permiso y cada límite | Hay que mantenerlo |
| API de Gemini por HTTP, sin SDK | Son pocas llamadas y queda a la vista qué se envía | Los cambios de la API se siguen a mano |
| Métricas en MongoDB, sin Prometheus | Alcanza para una sola instalación | No hay alertas ni gráficos históricos |

La lista completa está en [`PROJECT_STATUS.md`](PROJECT_STATUS.md#4-decisiones-técnicas-tomadas).

## Limitaciones

- No lee PDF escaneados: no hay reconocimiento de texto en imágenes.
- Los avisos en vivo y el procesamiento están pensados para una sola instancia del backend.
- La recuperación de contraseña necesita un servidor de correo, que no está configurado.
- Keycloak 24 ya no recibe correcciones de seguridad. **Hay que actualizarlo antes de abrir la aplicación al público.**
- La instalación de producción se probó completa en una máquina local y en GitHub Actions, no en un servidor con dominio real.

## Próximos pasos posibles

1. Actualizar Keycloak y Mongoose a sus versiones mayores vigentes.
2. Configurar el correo para recuperar contraseñas y verificar direcciones.
3. Un índice vectorial (MongoDB Vector Search u otro) cuando haya muchos documentos.
4. Reconocimiento de texto en documentos escaneados.
5. Compartir documentos entre usuarios.
