# KnowledgeFlow: backend

API en NestJS. Valida la identidad, aplica los permisos y coordina el resto. Las rutas están en [`docs/api.md`](../docs/api.md).

| Carpeta de `src/` | Qué contiene |
| :--- | :--- |
| `auth`, `users` | Validación de tokens de Keycloak, roles y perfil local |
| `documents` | Documentos, archivos, fragmentos, búsqueda por significado y respuestas con fuentes |
| `queues` | Cola de procesamiento y su worker, que corre en el mismo proceso |
| `chat`, `agent` | Conversaciones, y el agente con sus herramientas |
| `ai` | Cliente del servicio de IA |
| `admin`, `metrics` | Administración y totales diarios de uso, errores, demoras y tokens |
| `realtime` | Avisos por WebSocket |
| `rate-limit` | Límites por usuario, en Redis |
| `health`, `config`, `common` | Estado, variables validadas al arrancar, logs y errores |

## Desarrollo

Con los servicios encendidos y el contenedor `backend` detenido, desde la raíz:

```bash
docker compose up -d --build mongodb redis keycloak ai-service
cd backend
npm install
npm run start:dev
```

Sin variables, usa las direcciones de `localhost`. Los valores por defecto están en `src/config/env.validation.ts`.

## Tests

```bash
npm test            # unitarios
npm run test:e2e    # con MongoDB, Redis, Keycloak y el servicio de IA encendidos
npm run lint
npm run typecheck
```

Los E2E crean datos en las cuentas de ejemplo. Para no tocar una instalación en uso, se puede apuntar `MONGO_URI`, `REDIS_HOST` y `REDIS_PORT` a otros contenedores. Gemini está simulado.
