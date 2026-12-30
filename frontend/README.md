# KnowledgeFlow: interfaz web

SPA en React, TypeScript y Vite. Todas las pantallas de la Fase 12.

| Pantalla | Qué hace |
| :--- | :--- |
| Bienvenida | Ingreso y registro, que resuelve Keycloak (Authorization Code + PKCE) |
| Inicio | Cantidad de documentos por estado y los más recientes |
| Buscar | Fragmentos más parecidos en significado a lo que se busca |
| Administración | Solo para el rol `ADMIN`: usuarios, documentos de todos, métricas y actividad de los últimos 7 días |
| Documentos | Subida, búsqueda por texto, filtro por estado y actualización mientras se procesan |
| Detalle | Datos, resumen, edición, reprocesamiento y borrado |
| Chat | Conversaciones, historial, elección de documentos, fuentes de cada respuesta y modo agente |
| Manual | Guía de uso y explicación, para quien no programa, de cómo funciona la aplicación por dentro (`src/manual`) |

Los tokens solo viven en memoria. Al recargar, la sesión de Keycloak entrega otros. La interfaz habla únicamente con NestJS y Keycloak, nunca con Gemini ni con `ai-service`.

## Uso

Con todo en Docker, desde la raíz del repositorio: `docker compose up -d --build`, y abrir <http://localhost:5173>.

Para desarrollar, con el resto de los servicios encendidos y el contenedor `frontend` detenido:

```bash
cd frontend
npm install
npm run dev         # http://localhost:5173
npm test
npm run typecheck
```

El puerto debe ser el 5173: es el que aceptan Keycloak y el CORS del backend.

## Variables

Son públicas y se fijan al compilar: `VITE_API_URL`, `VITE_KEYCLOAK_URL`, `VITE_KEYCLOAK_REALM` y `VITE_KEYCLOAK_CLIENT_ID`. Por defecto apuntan al entorno local.

## Manual

Explica los límites, los pasos y los mensajes reales. Al cambiar alguno en `backend`, `ai-service` o Keycloak, hay que actualizar también sus textos y `src/manual/logic.ts`, que copia las reglas que usan los ejemplos.

## Avisos en vivo

El backend avisa por WebSocket (Socket.IO) cuando un documento termina de procesarse o falla. El aviso solo dice qué documento cambió, y la interfaz vuelve a pedir los datos a la API. Si la conexión no funciona, consulta el estado cada 10 segundos.
