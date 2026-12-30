# API

Dirección base en desarrollo: `http://localhost:3000/api/v1`. La referencia completa, con cada campo y la posibilidad de probarla, está en <http://localhost:3000/api/docs>, y su versión OpenAPI en `/api/docs-json`. En producción no se publican.

## Autenticación

Todas las rutas, salvo `GET /health`, piden un token de Keycloak: `Authorization: Bearer <token>`. Dura 15 minutos. En desarrollo se puede pedir uno para hacer pruebas:

```bash
curl http://localhost:8080/realms/KnowledgeFlow/protocol/openid-connect/token \
  -d client_id=knowledgeflow-frontend -d grant_type=password \
  -d username=standard_user -d 'password=User123!'
```

## Rutas

La columna "Límite" indica qué cupo del usuario consume, además del general.

| Ruta | Qué hace | Límite |
| :--- | :--- | :--- |
| `GET /health` (sin `/api/v1`) | Estado del servicio y de la base | sin límite |
| `GET /auth/me` | Datos y rol de quien llama | |
| **Documentos** | | |
| `POST /documents` | Sube un archivo (`multipart/form-data`: `file`, `title`, `description`, `tags`) | subidas |
| `GET /documents` | Lista con página, búsqueda por texto, estado y etiqueta | |
| `GET /documents/stats` | Cantidad por estado | |
| `GET`, `PATCH` y `DELETE /documents/:id` | Consulta, edita los datos o borra | |
| `POST /documents/:id/process` | Lo vuelve a procesar | subidas |
| `POST /documents/:id/summarize` | Resumen. Se genera una vez y se guarda | IA |
| `POST /documents/:id/ask` | Responde una pregunta sobre ese documento | IA |
| `POST /documents/search` | Fragmentos más parecidos en significado | IA |
| **Chat** | | |
| `POST /chat` | Envía un mensaje. Crea la conversación si no se indica una | IA |
| `GET /conversations` | Conversaciones propias, de la más reciente a la más vieja | |
| `GET`, `PATCH` y `DELETE /conversations/:id` | Consulta, cambia el título o borra | |
| `GET /conversations/:id/messages` | Mensajes, de a páginas hacia atrás con `before` | |
| **Administración**, solo con rol `ADMIN` | | |
| `GET /admin/metrics` | Cantidades generales | |
| `GET /admin/activity?days=7` | Uso, errores, demoras y tokens por operación | |
| `GET /admin/users` y `GET /admin/documents` | Usuarios y documentos de todos | |

## Ejemplo

```bash
curl http://localhost:3000/api/v1/chat \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"message": "¿Cuántos días de vacaciones hay?"}'
```

Devuelve la conversación, el mensaje enviado y la respuesta con sus fuentes. Para continuar se agrega `conversationId`. `documentIds` limita una conversación nueva a ciertos documentos, y `"mode": "AGENT"` usa el agente.

## Estados de un documento

`PROCESSING` al subirlo, y después `READY` o `FAILED`, con el motivo en `processingError`. Solo se puede preguntar sobre los que están en `READY`.

## Errores

```json
{
  "statusCode": 404,
  "timestamp": "2026-12-30T04:00:00.000Z",
  "path": "/api/v1/documents/65f123456789abcdef012345",
  "method": "GET",
  "error": "Not Found",
  "message": "..."
}
```

| Código | Significa |
| :--- | :--- |
| 400 | Datos inválidos, o el documento todavía no está en `READY`. `message` puede ser una lista |
| 401 | Falta el token, venció o no es para esta API |
| 403 | No hay permiso sobre ese documento o esa sección |
| 404 | No existe. También se usa para las conversaciones ajenas |
| 409 | No hay documentos listos para responder, o hay que reprocesarlos |
| 413 | El archivo supera el máximo |
| 429 | Se alcanzó un límite. `Retry-After` indica los segundos de espera |
| 5xx | Falla propia o de la IA. No se guarda nada a medias y se puede reintentar |

## Avisos en vivo

Socket.IO en la misma dirección, con el token en `auth.token`. Avisa qué documento terminó o falló, sin su contenido.
