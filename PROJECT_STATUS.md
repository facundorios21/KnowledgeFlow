# KNOWLEDGEFLOW — PROJECT STATUS

Este documento registra de forma continua el avance del proyecto, su estado técnico, decisiones de arquitectura y próximos pasos. Debe actualizarse al finalizar cada fase.

---

## Estado General

* **Fase Actual:** `FASE 17 — Finalization`
* **Progreso Global:** 18 / 18 fases implementadas (Fases 0 a 17).
* **Fecha de Última Actualización:** 2026-12-30

---

## 1. Funcionalidades Terminadas

### FASE 0 — Architecture (Completada)
- [x] **Diagnóstico del entorno y repositorio:** Inspección de herramientas instaladas en host (Node v24.11.1, npm 11.6.2, Git 2.53.0, Docker CLI 28.5.2, Docker Desktop inactivo, ausencia de Python local en PATH).
- [x] **Control de versiones:** Inicialización del repositorio Git local (`git init`).
- [x] **Seguridad de secretos:** Creación de `.gitignore` riguroso que ignora credenciales, claves de API (`api_key.txt`), `.env*`, dependencias y cachés de build.
- [x] **Variables de entorno:** Creación de plantilla central `.env.example` documentando todas las variables requeridas por servicio.
- [x] **Estructura modular del monorepo:** Creación de directorios base (`backend/`, `frontend/`, `ai-service/`, `infrastructure/keycloak/`, `infrastructure/nginx/`, `.github/workflows/`).
- [x] **Orquestación de infraestructura:** Creación de `docker-compose.yml` multiserver validado sintácticamente (Keycloak con PostgreSQL dedicado, MongoDB, Redis, backend NestJS, servicio FastAPI de IA, frontend React).
- [x] **Documentación técnica fundacional:** Creación del `README.md` inicial con arquitectura, flujos, contratos y guía de inicio.

### FASE 1 — Backend Foundation (Completada)
- [x] **Setup de NestJS:** Inicialización del backend en `backend/` con TypeScript estricto, decoradores y dependencias modernas.
- [x] **Configuración validada con Joi:** Esquema exhaustivo en `config/env.validation.ts` y cargador tipado en `config/configuration.ts`.
- [x] **Persistencia Mongoose & MongoDB:** Integración reactiva de Mongoose con manejo de reconexiones y esquema base de `User`.
- [x] **Observabilidad y Logging estructurado:** `CustomLoggerService` (formateado en desarrollo, JSON estructurado en producción) e interceptor de latencia HTTP (`LoggingInterceptor`).
- [x] **Manejo unificado de errores:** `HttpExceptionFilter` global con códigos HTTP semánticos y sin filtración de stacktraces en producción.
- [x] **Health Check con Terminus:** Endpoint `GET /health` público verificando ping a MongoDB y uptime del sistema.
- [x] **Documentación OpenAPI / Swagger:** Configuración de Swagger en `/api/docs` con soporte de esquemas y autenticación Bearer JWT.
- [x] **Capa de Identidad y Autorización:**
  - `JwtStrategy` con `jwks-rsa` para validación dinámica de claves públicas de Keycloak.
  - `JwtAuthGuard` con soporte de decorador `@Public()` para endpoints abiertos.
  - `RolesGuard` con `@Roles(UserRole.ADMIN, UserRole.USER)` para control de acceso RBAC.
  - Sincronización automática de perfil de usuario Keycloak en MongoDB mediante `UsersService`.
  - Endpoint `GET /api/v1/auth/me` para devolver el contexto del usuario autenticado y sus roles.
- [x] **Testing automatizado:** 4 suites de tests unitarios (11 pruebas) pasando al 100% (`HealthController`, `UsersService`, `AuthController`, `RolesGuard`).
- [x] **Dockerización:** `Dockerfile` multi-stage (builder y producción con usuario no privilegiado `node` y health check) y `.dockerignore`.

### FASE 2 — Identity & Authentication (Completada)
- [x] **Keycloak Realm `KnowledgeFlow`:** Definición declarativa en `infrastructure/keycloak/KnowledgeFlow-realm.json`.
- [x] **Cliente OIDC SPA con PKCE:** Cliente `knowledgeflow-frontend` configurado como público con desafío `S256` y redirecciones permitidas.
- [x] **Cliente Backend Bearer:** Cliente `knowledgeflow-backend` para el servidor de recursos NestJS.
- [x] **Roles RBAC en IdP:** Roles `ADMIN` y `USER` definidos en el Realm.
- [x] **Usuarios de desarrollo aprovisionados:**
  - Administrador: `admin_user` / `Admin123!` (Roles: `ADMIN`, `USER`).
  - Usuario Estándar: `standard_user` / `User123!` (Role: `USER`).
- [x] **Infraestructura en ejecución:** PostgreSQL (`keycloak-db`), Keycloak 24 (`keycloak`), MongoDB 7 (`mongodb`) y Redis 7 (`redis`) activos y saludables.
- [x] **Testing E2E en Vivo:** Suite en `test/auth.e2e-spec.ts` validando endpoints públicos, rechazo 401 sin token/token inválido, y adquisición real de tokens OIDC con verificación del endpoint `GET /api/v1/auth/me` y sincronización en MongoDB (100% pasando).

### FASE 3 — Documents (Completada)
- [x] **Modelo DocumentEntity:** Esquema Mongoose completo con estados de ciclo de vida (`UPLOADING`, `PROCESSING`, `READY`, `FAILED`), referencia indexada al `ownerId`, `tags` e índice de búsqueda textual.
- [x] **Abstracción StorageProvider:** Interfaz `StorageProvider` desacoplada con implementación `LocalStorageProvider` que persiste archivos en disco con UUIDs únicos para prevenir colisiones y directory traversal.
- [x] **Validación Defensiva de Archivos:** `FileValidationService` validando tamaño (máximo 15MB o 413), extensiones (.pdf, .txt, .docx), tipos MIME y verificación profunda de firmas/magic bytes (`%PDF-`, zip `PK\x03\x04`, y proscripción estricta de ejecutables `MZ`/`ELF`).
- [x] **Controlador CRUD y Rutas:**
  - `POST /api/v1/documents`: Subida multipart/form-data con validación y transición a `PROCESSING`.
  - `GET /api/v1/documents`: Paginación, búsqueda por texto, filtro por status/tag y aislamiento RBAC por usuario.
  - `GET /api/v1/documents/:id`: Detalle con verificación de permisos.
  - `PATCH /api/v1/documents/:id`: Actualización de título, descripción y tags.
  - `DELETE /api/v1/documents/:id`: Eliminación física del archivo en storage y del registro en MongoDB.
  - Placeholders seguros de procesamiento (`POST :id/process`, `POST :id/summarize`, `POST :id/ask`).
- [x] **Testing exhaustivo:**
  - 6 suites de tests unitarios (27 tests) pasando al 100%.
  - 2 suites de tests E2E en vivo (12 tests) pasando al 100% (`auth.e2e-spec.ts` y `documents.e2e-spec.ts`).

### FASE 4 — Redis + BullMQ (Completada)
- [x] **Módulo de Colas (`QueuesModule`):** Configuración de `@nestjs/bullmq` y `bullmq` conectada a Redis (`REDIS_HOST`, `REDIS_PORT`).
- [x] **Cola `document-processing` y Contratos de Jobs:** Definición tipada de constantes, etapas (`process-document`, `extract-text`, `chunk-document`, `generate-embeddings`, `index-document`, `generate-summary`) y cargas útiles en `src/queues/constants/queue.constants.ts`.
- [x] **Productor con Deduplicación (`DocumentProcessingProducer`):**
  - Generación de `jobId` determinístico (`doc-process-${documentId}`) para evitar jobs duplicados en estados `active`, `waiting` o `delayed`.
  - Limpieza automática de ejecuciones previas (`completed` o `failed`) cuando se solicita reprocesamiento.
  - Configuración de 3 intentos (`attempts: 3`) con backoff exponencial (`delay: 2000ms`) y políticas de retención (`removeOnComplete`, `removeOnFail`).
- [x] **Worker Asíncrono e Idempotente (`DocumentProcessingProcessor`):**
  - Verificación de idempotencia previa al procesamiento: omite documentos ya en estado `READY` (salvo `forceReprocess: true`) o eliminados de la base de datos.
  - Reporte de progreso por etapas (25%, 50%, 75%, 100%) y transición atómica a `READY`.
  - Manejador `@OnWorkerEvent('failed')`: registra cada intento fallido y, al agotarse los reintentos configurados, marca el documento como `FAILED` persistiendo la causa en `processingError`.
- [x] **Integración con `DocumentsService`:** Despacho automático no bloqueante al subir documentos (`POST /api/v1/documents`) y al solicitar reprocesamiento (`POST /api/v1/documents/:id/process`).
- [x] **Testing Automatizado:** 8 suites de tests unitarios con **38 tests pasando al 100%** (incluyendo pruebas exhaustivas de deduplicación, backoff, idempotencia y agotamiento de reintentos).

### FASE 5 — Python Service (Completada)
- [x] **Microservicio FastAPI (`ai-service/`):** Configuración validada con `pydantic-settings`, logs JSON, errores con formato `{code, message}` y `GET /health` público.
- [x] **Seguridad interna:** Toda ruta salvo `/health` exige `X-Internal-Service-Key`, y se rechaza antes de leer el cuerpo de la request.
- [x] **Contratos Pydantic:** `POST /documents/process` implementado. `POST /embeddings`, `/chat` y `/summarize` se completaron en las Fases 7 y 8.
- [x] **Cliente NestJS (`backend/src/ai/`):** `AiService` con timeout, validación de la respuesta y distinción entre fallas temporales y permanentes.
- [x] **Corrección de la cola:** Se agregó `ioredis`. BullMQ 6 lo necesita y, sin él, el worker entraba en un bucle de errores al arrancar.

### FASE 6 — Document Processing (Completada)
- [x] **Extracción:** PDF por página (`pypdf`), TXT con detección de codificación y DOCX con tablas, controles de contenido y cambios registrados (`python-docx`).
- [x] **Limpieza y chunking:** Normalización del texto y corte configurable en párrafo, línea, oración o palabra, con solapamiento.
- [x] **Persistencia:** Colección `document_chunks` con posición y página de cada fragmento. El documento guarda `textLength`, `pageCount` y `chunkCount`.
- [x] **Errores:** Un archivo corrupto, protegido con contraseña o sin texto pasa a `FAILED` con su motivo, sin reintentos. Si el servicio está caído, se reintenta 3 veces.
- [x] **Testing:** 75 tests en `ai-service` y 59 unitarios en `backend`, más tests E2E de extracción.

### FASE 7 — Embeddings (Implementada)
- [x] **Gemini:** Cliente HTTP propio en `ai-service/app/gemini/`, con errores temporales y permanentes diferenciados. Ni la clave ni los contenidos aparecen en los logs.
- [x] **Indexado:** El worker genera los embeddings antes de pasar a `READY`. Reutiliza los de los chunks que no cambiaron, así un reintento sigue desde el último lote guardado.
- [x] **`VectorStore`:** Interfaz con una implementación de búsqueda exacta sobre MongoDB (`ExactVectorStore`).
- [x] **Búsqueda semántica:** `POST /api/v1/documents/search`, limitada a los documentos que el usuario puede leer.

### FASE 8 — RAG (Implementada)
- [x] **Preguntas:** `POST /documents/:id/ask` responde solo con el contenido del documento y devuelve los fragmentos usados como fuentes.
- [x] **Falta de información:** Si el documento no tiene la respuesta, o el modelo no cita ninguna fuente real, devuelve `answered: false`.
- [x] **Resúmenes:** `POST /documents/:id/summarize` genera el resumen una vez y lo guarda hasta que se reprocesa el documento.
- [x] **Prompt injection:** Instrucciones, pregunta y documentos viajan separados. Faltan las demás defensas de la Fase 11.
- [x] **Testing:** 103 tests en `ai-service` y 92 unitarios en `backend`. Probado además contra Gemini real: respuesta con fuente, pregunta sin respuesta, texto malicioso y resumen.
- [x] **E2E:** Ejecutados con Docker el 2026-12-30.

### FASE 9 — Chat (API implementada)
- [x] **Conversaciones y mensajes:** Colecciones `conversations` y `messages`. Cada respuesta guarda los fragmentos que usó como fuentes.
- [x] **`POST /chat`:** Crea o continúa una conversación, sobre todos los documentos `READY` del usuario o solo los elegidos.
- [x] **Historial contextual:** Una repregunta ("¿y los de jornada parcial?") se reescribe como pregunta completa antes de buscar.
- [x] **Gestión:** `GET /conversations`, `GET`, `PATCH` y `DELETE /conversations/:id`, y `GET /conversations/:id/messages` paginado hacia atrás.
- [x] **Docker:** El backend no podía guardar archivos dentro del contenedor. Ahora usa un volumen propio.
- [x] **Testing:** 111 tests en `ai-service`, 103 unitarios y 21 E2E en `backend`. Probado además con todo en contenedores y Gemini real.
- [x] **Interfaz:** Incluida en la primera versión del frontend.

### FASE 10 — Agent (Implementada)
- [x] **Bucle propio (`backend/src/agent/`):** Gemini elige herramientas, NestJS las ejecuta y le devuelve el resultado, hasta que responde. Como máximo, `AGENT_MAX_STEPS` rondas.
- [x] **Herramientas de solo lectura:** `search_documents`, `list_documents`, `get_document` y `summarize_document`, con filtros por etiqueta y fecha de subida.
- [x] **Permisos:** El agente solo alcanza los documentos del usuario y de la conversación. Los argumentos del modelo se validan como si fueran de un atacante.
- [x] **Uso:** `POST /chat` con `mode: "AGENT"`, o la opción "Modo agente" del chat.
- [x] **Testing:** 121 tests en `ai-service`, 121 unitarios y 22 E2E en `backend`. Probado con Gemini real: listar, buscar y resumir, repreguntar, pedir un borrado y preguntar algo ajeno.

### FASE 11 — AI Security (Implementada)
- [x] **Límites por usuario (`backend/src/rate-limit/`):** Se cuentan en Redis: pedidos en general, usos de IA por minuto y por día, y subidas por hora. Se configuran con `RATE_LIMIT_*`. Al pasarse, la API responde 429 con `Retry-After`, y la interfaz dice cuánto esperar.
- [x] **Pruebas con el modelo real (`ai-service/evals/`):** Órdenes escondidas en documentos, en el historial y en los resultados de las herramientas, pedidos de revelar las instrucciones y preguntas sin respuesta. Se corren a mano con `pytest evals`, porque gastan cuota de Gemini.
- [x] **Testing:** 121 tests en `ai-service`, 127 unitarios y 23 E2E en `backend`.

### FASE 12 — Frontend (Implementada)
- [x] **Ingreso y registro:** Delegados a Keycloak con Authorization Code + PKCE. Los tokens solo viven en memoria.
- [x] **Pantallas de Keycloak:** Tema propio en español con el estilo de la app (`infrastructure/keycloak/themes/`).
- [x] **Documentos:** Subida múltiple, búsqueda, filtro, estado actualizado, resumen, edición, reprocesamiento y borrado.
- [x] **Chat:** Conversaciones, historial, elección de documentos, fuentes y aviso cuando falta información.
- [x] **Docker:** `docker compose up --build` levanta los siete servicios.
- [x] **Testing:** 5 tests con Vitest y recorrido completo en el navegador, con Keycloak y Gemini reales.
- [x] **Inicio y búsqueda:** Cantidad de documentos por estado (`GET /documents/stats`), los más recientes y búsqueda por significado.
- [x] **Administración (`backend/src/admin/`):** Usuarios, documentos de todos y métricas, solo para `ADMIN`. Cuenta las conversaciones, pero no muestra su contenido.
- [x] **Avisos en vivo (`backend/src/realtime/`):** Socket.IO avisa al dueño y a los administradores cuando un documento queda listo o falla.
- [x] **Correcciones:** Los nombres de archivo con tildes se guardan bien, y quitar el rol `ADMIN` en Keycloak ahora lo quita también en la aplicación.
- [x] **Testing:** 121 tests en `ai-service`, 128 unitarios y 32 E2E en `backend`, 9 en `frontend`.

### FASE 13 — Testing (Implementada)
- [x] **Seguridad (`backend/test/security.e2e-spec.ts`):** Recorre todas las rutas de la API sin sesión, prueba cada acción sobre un documento ajeno, y comprueba los límites de uso, los ids inválidos y que los errores internos no muestren detalles.
- [x] **Casos de IA del plan:** Los casos 1 a 3 (respuesta con fuente, sin respuesta e instrucciones escondidas) están en `ai-service/evals/` y se corren a mano. El 4 (documento ajeno) y el 5 (documento corrupto) son E2E del backend.
- [x] **Archivos y pantalla del documento:** Tests del guardado en disco y de resumir, reprocesar y borrar desde la interfaz.
- [x] **Correcciones que salieron de los tests:** Un archivo enorme se corta al llegar al límite en vez de cargarse entero en memoria, un id mal escrito da 400 en vez de 500, y reprocesar con la cola caída deja el documento en `FAILED` en vez de `PROCESSING` para siempre.
- [x] **CI:** Cada pull request corre lint, tipos y tests de las tres partes, y los E2E con los servicios de Docker.
- [x] **Testing:** 121 tests en `ai-service`, 148 unitarios y 50 E2E en `backend`, 20 en `frontend`.

### FASE 14 — Docker & Production Hardening (Implementada)
- [x] **Producción (`docker-compose.prod.yml`):** Caddy como única entrada, con HTTPS. Redes separadas, bases sin puertos ni salida a internet, MongoDB con clave, Keycloak en modo producción sin usuarios de ejemplo y logs con rotación. La guía está en `infrastructure/production/`.
- [x] **Copias de seguridad:** `backup.sh` y `restore.sh`. Se probaron borrando una instalación entera y recuperándola.
- [x] **Backend:** En producción no arranca con la clave interna de desarrollo, limita CORS al dominio propio y no publica Swagger.
- [x] **Desarrollo:** Los puertos solo se abren en la misma máquina: antes MongoDB, sin clave, quedaba visible en la red. Keycloak usa hasta 1 GB de memoria.
- [x] **Correcciones de cuentas:** El primer ingreso de un usuario daba 401 en los pedidos simultáneos. Y quien se registraba con un email que otro había dejado de usar heredaba su cuenta: ahora solo se vincula si Keycloak verificó el email, y un cambio de email se copia a la aplicación.
- [x] **Testing:** 156 unitarios y 50 E2E en `backend`, y recorrido en el navegador de una instalación de producción aparte.

### FASE 15 — CI/CD (Implementada)
- [x] **En cada pull request y en `master` (`.github/workflows/ci.yml`):** Lint, tipos, tests unitarios y E2E, y build del frontend. No usa claves reales.
- [x] **Docker:** Construye las imágenes, levanta la instalación de producción desde cero, la revisa por HTTPS, y copia y restaura los datos.
- [x] **Revisión de una instalación (`infrastructure/production/check.sh`):** El mismo control sirve para un servidor real.
- El despliegue es manual, con la guía de `infrastructure/production/`: todavía no hay un servidor.

### FASE 16 — Observability (Implementada)
- [x] **Métricas (`backend/src/metrics/`):** Cantidad, errores, demora media y máxima de los pedidos, el procesamiento de documentos, la búsqueda de fragmentos y cada operación de IA, con sus tokens. Se guardan totales por día durante 90 días.
- [x] **Tokens:** `ai-service` informa en los encabezados de cada respuesta lo que consumió en Gemini, también cuando falla.
- [x] **Administración:** Tabla con la actividad de los últimos 7 días (`GET /admin/activity`).
- [x] **Privacidad:** Las métricas no dicen quién ni sobre qué. Los logs dejaron de incluir emails, nombres de archivo y textos buscados.
- [x] **Testing:** 122 tests en `ai-service`, 160 unitarios y 51 E2E en `backend`, 20 en `frontend`. Los tokens se comprobaron con Gemini real.

### FASE 17 — Finalization (Implementada)
- [x] **Documentación:** README nuevo con arquitectura, IA, decisiones y limitaciones, y guías de la API (`docs/api.md`) y de seguridad (`docs/seguridad.md`).
- [x] **Datos de demostración (`demo/`):** Tres documentos ficticios, un script para cargarlos y preguntas para probar. Las respuestas se comprobaron con Gemini real.
- [x] **Revisión final:** Lint, tipos y todos los tests, enlaces de la documentación, claves en el historial de Git, vulnerabilidades de las dependencias y pruebas de órdenes escondidas con Gemini real.
- [x] **Correcciones:** El README describía una caché, un bloque de contexto y carpetas que no existían, y `.env.example` tenía una clave de MongoDB que nadie usaba.

---

## 2. Funcionalidades Pendientes

El plan está completo. Lo que se puede hacer después está en "Próximos pasos posibles" del `README.md`.

---

## 3. Restricciones Técnicas y Estado del Entorno

* **Docker Engine:** Activo y verificado (`Docker 28.5.2` en ejecución).
* **Python en el Host:** Instalado y verificado (`Python 3.14.7` disponible en PATH).
* **Sincronización de OneDrive:** Inactiva para este proyecto, eliminando riesgos de bloqueo de archivos I/O.
* **Mapeo de Puertos:** Puerto 5432 ocupado por contenedor preexistente `db-hackaton`; resuelto asignando el puerto host `5433` a `keycloak-db`.

---

## 4. Decisiones Técnicas Tomadas

* **D-001 (Monorepo Multi-servicio):** Se optó por una estructura de monorepo desacoplado (`backend/`, `frontend/`, `ai-service/`, `infrastructure/`), permitiendo CI/CD independiente por directorio y ejecución integrada mediante Docker Compose.
* **D-002 (Separación de Bases de Datos):** PostgreSQL se destina pura y exclusivamente a Keycloak (`keycloak-db`). Toda la persistencia de la lógica de negocio (usuarios, documentos, fragmentos vectoriales, conversaciones) reside en MongoDB.
* **D-003 (Manejo de Credenciales y Secretos):** La clave API de Gemini detectada en `api_key.txt` queda aislada de Git y se traslada a variables de entorno locales `.env`. La comunicación interna NestJS ↔ FastAPI utiliza una clave de servicio compartida (`INTERNAL_SERVICE_SECRET`).
* **D-004 (Abstracción de VectorStore):** Se define un diseño desacoplado para la búsqueda vectorial que admita MongoDB Vector Search nativo o fallback algorítmico local, asegurando portabilidad sin obligar a usar MongoDB Atlas en desarrollo.
* **D-005 (Mitigación de Colisión de Puertos Host):** `keycloak-db` expone el puerto `5433:5432` en el host para no entrar en conflicto con la instancia preexistente `db-hackaton` (puerto 5432), manteniendo la resolución interna del contenedor intacta en el puerto estándar 5432.
* **D-006 (Validación Criptográfica Dinámica vía JWKS):** `JwtStrategy` utiliza `jwks-rsa` con caché y rate-limit para verificar firmas RSA256 de tokens emitidos por Keycloak sin claves estáticas hardcodeadas.
* **D-007 (Guards Globales por Defecto con `@Public()`):** Todos los endpoints de NestJS están protegidos por `JwtAuthGuard` y `RolesGuard` a nivel global en `AppModule`, excepto las rutas decoradas explícitamente con `@Public()` (`/health`, `/api/docs`).
* **D-008 (Sincronización Transparente de Identidad):** MongoDB no almacena contraseñas; `UsersService.findOrCreateFromKeycloak` sincroniza el perfil local (`keycloakUserId`, `email`, `name`, `role`) al validar el JWT.
* **D-009 (Abstracción `StorageProvider` y Validación de Magic Bytes):** El almacenamiento físico se abstrae tras `STORAGE_PROVIDER` (`LocalStorageProvider` en `./uploads/documents/` con UUIDs) y `FileValidationService` inspecciona cabeceras binarias reales (`%PDF-`, `PK\x03\x04`, ausencia de bytes nulos y bloqueo de ejecutables `MZ`/`ELF`).
* **D-010 (Idempotencia y Deduplicación en BullMQ):** `DocumentProcessingProducer` asigna `jobId: doc-process-${documentId}` evitando duplicados activos/en espera y configurando 3 intentos con backoff exponencial (2000ms). `DocumentProcessingProcessor` verifica estado previo en MongoDB antes de procesar y marca `FAILED` con `processingError` solo tras agotar los reintentos o ante un error permanente.
* **D-011 (Archivo por HTTP):** NestJS envía el archivo a `ai-service` como `multipart/form-data` en lugar de compartir un volumen. Python no accede al storage ni a MongoDB, y cambiar `StorageProvider` no lo afecta.
* **D-012 (Chunks en caracteres):** `CHUNK_SIZE` y `CHUNK_OVERLAP` se miden en caracteres: es determinístico y no depende del tokenizador de Gemini. Conviene revisar el valor de 500 al medir la recuperación en la Fase 8.
* **D-013 (Chunks sin campo `embedding`):** La Fase 7 lo agrega junto con el `VectorStore`. No se guarda el texto completo aparte: cada chunk tiene su posición y así se evita el límite de 16 MB por documento de MongoDB.
* **D-014 (Alcance de `READY`):** Significa "texto extraído, fragmentado y con embeddings".
* **D-015 (REST en vez de SDK de Gemini):** Se usan solo dos llamadas, y así queda a la vista qué se envía a Gemini.
* **D-016 (`gemini-3.5-flash-lite` por defecto):** En la prueba del 2026-12-29, `gemini-3.8-flash` y `gemini-3.6-flash` devolvieron 503 o superaron los 30 s en casi todas las consultas. Se cambia con `GEMINI_CHAT_MODEL`.
* **D-017 (Vectores marcados con su modelo):** Cada chunk guarda `embeddingModel` y la búsqueda solo compara vectores del mismo modelo. Los chunks de un modelo anterior no se mezclan: `ask` responde `409` y pide reprocesar.
* **D-018 (NestJS recupera, Python responde):** La búsqueda vectorial corre en NestJS, que tiene la base y los permisos. Python solo recibe los fragmentos autorizados.
* **D-019 (El historial no es una fuente):** Las conversaciones previas solo se usan para reescribir la pregunta. La respuesta sale únicamente de los fragmentos recuperados. Cuesta una llamada más a Gemini por repregunta.
* **D-020 (Se guarda al final):** Pregunta y respuesta se guardan juntas cuando Gemini contesta. Si falla, no queda nada a medias y se puede reenviar el mensaje.
* **D-021 (Conversaciones privadas):** Ni un administrador puede abrir las de otro usuario: recibe `404`.
* **D-022 (Un reintento ante 503):** Gemini devuelve 503 aislados por sobrecarga. `ai-service` reintenta una vez, tras un segundo.
* **D-023 (La respuesta del agente también es una herramienta):** Gemini está obligado a llamar siempre a una función, y `answer` termina la tarea. Así la respuesta llega estructurada y con sus fuentes numeradas.
* **D-024 (`ai-service` no guarda el estado del agente):** NestJS le reenvía cada paso completo. Las partes de Gemini vuelven intactas porque rechaza sus propias llamadas sin la firma.
* **D-025 (Sin Redis no se gasta):** Si no se puede contar, la API deja leer pero rechaza con 503 las acciones de IA y las subidas.
* **D-026 (Los avisos no llevan contenido):** El WebSocket acepta los mismos tokens que la API, se corta cuando vencen y solo dice qué documento cambió. Los datos se piden siempre a la API, que controla los permisos.
* **D-027 (Caddy en vez de Nginx):** Consigue y renueva el certificado solo, y toda la configuración entra en un archivo corto.
* **D-028 (Producción en un archivo aparte):** Si fuera un agregado a `docker-compose.yml`, compartiría nombres y volúmenes con desarrollo, y podría heredar los usuarios de ejemplo.
* **D-029 (Métricas en MongoDB):** Alcanza para una sola instalación sin sumar Prometheus ni Grafana. Se acumulan en memoria y se guardan cada 10 segundos: un corte brusco pierde como mucho ese tramo.
* **D-030 (Keycloak 26.8.4, con la versión completa fija):** La 24 ya no recibía correcciones. Se fija el número completo para que una actualización, que cambia la base y no tiene vuelta atrás, nunca ocurra sola.

### Limitaciones conocidas

* Solo la última versión de Keycloak recibe correcciones de seguridad: hay que actualizarlo seguido.
* Los PDF escaneados no tienen texto y pasan a `FAILED`: no hay OCR.
* Los avisos en vivo funcionan con una sola instancia del backend. Con varias hace falta el adaptador de Redis para Socket.IO.
* `npm audit` del backend todavía informa dos avisos críticos en `mongoose` y su driver `mongodb`. No aplican a esta configuración (`mongodb://`, sin `timeoutMS` ni OIDC), pero **hay que pasar a Mongoose 9 antes de usar una dirección `mongodb+srv://`**, como las de Atlas. Los otros tres avisos son de herramientas de desarrollo.
* `ExactVectorStore` compara la pregunta con todos los fragmentos permitidos: el tiempo crece con la cantidad de documentos.
* Un documento largo puede agotar la cuota gratuita de Gemini y quedar en `FAILED`. Al reprocesarlo sigue desde donde quedó.
* Al borrar un documento, las conversaciones conservan los fragmentos citados. Se eliminan al borrar la conversación.
* La recuperación de contraseña no envía emails: falta configurar un servidor de correo (SMTP) en Keycloak.
* De los DOCX no se leen encabezados, pies de página ni notas al pie.
* Los documentos que quedaron en `READY` antes de la Fase 7 no tienen embeddings: hay que reprocesarlos con `POST /documents/:id/process`.

---

## 5. Cómo continuar

* **Antes de abrir la aplicación al público:** configurar el correo y probar la instalación en un servidor con dominio propio.
* **Cómo retomar en otra máquina:**
  1. Clonar el repositorio y copiar `.env.example` a `.env`, con tu `GEMINI_API_KEY`.
  2. Backend: `cd backend && npm install && npm test`.
  3. AI service: seguir `ai-service/README.md` y ejecutar `pytest`.
  4. Tests E2E: `docker compose up -d --build keycloak-db keycloak mongodb redis ai-service` y luego `cd backend && npm run test:e2e`.
  5. Indicar al agente: *"Lee `plan.md` y `PROJECT_STATUS.md` y proponé cómo seguir con los próximos pasos del `README.md`"*.
