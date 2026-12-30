# KnowledgeFlow — AI Service (FastAPI)

Microservicio interno de IA. Extrae y fragmenta el texto de los documentos, y es el único que habla con Gemini: genera embeddings, respuestas con fuentes y resúmenes. Solo lo llama NestJS.

## Flujo

```mermaid
flowchart LR
    W["Worker BullMQ<br/>(NestJS)"] -->|"archivo + clave interna"| P["POST /documents/process"]
    P --> E["Extraer<br/>PDF, TXT, DOCX"] --> C["Limpiar"] --> S["Fragmentar"]
    S -->|"chunks"| W
    W -->|"textos"| B["POST /embeddings"] -->|"vectores"| W
    W --> M[("MongoDB<br/>document_chunks")]
```

## Endpoints

| Endpoint | Estado |
| :--- | :--- |
| `GET /health` | Público |
| `POST /documents/process` | Recibe `file`, `documentId` y `mimeType` como `multipart/form-data` |
| `POST /embeddings` | Convierte hasta 100 textos en vectores. `kind` distingue `document` de `query` |
| `POST /chat` | Responde una pregunta usando solo los fragmentos recibidos, e indica cuáles usó |
| `POST /rewrite-question` | Reescribe una repregunta para que se entienda sin la conversación |
| `POST /agent/step` | Un turno del agente: devuelve las herramientas a ejecutar o la respuesta final |
| `POST /summarize` | Resume un texto |

Todos menos `/health` exigen el header `X-Internal-Service-Key`. Los errores tienen la forma `{"code", "message"}`: `429` y `5xx` son temporales y NestJS reintenta. El resto es permanente, incluido `501`, que indica que falta configurar la clave o el modelo.

## Variables de entorno

| Variable | Por defecto | Uso |
| :--- | :--- | :--- |
| `INTERNAL_SERVICE_SECRET` | obligatoria | Clave compartida con NestJS, de 16 caracteres o más |
| `MAX_FILE_SIZE_MB` | `15` | Tamaño máximo del archivo |
| `CHUNK_SIZE` | `500` | Tamaño máximo de cada chunk, en caracteres |
| `CHUNK_OVERLAP` | `50` | Caracteres repetidos entre chunks. Máximo: la mitad de `CHUNK_SIZE` |
| `GEMINI_API_KEY` | vacía | Sin ella, los endpoints de IA responden `501` |
| `GEMINI_CHAT_MODEL` | `gemini-3.5-flash-lite` | Modelo de respuestas y resúmenes |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-2` | Si cambia, hay que reprocesar los documentos |
| `EMBEDDING_DIMENSIONS` | `768` | Igual que el anterior |
| `GEMINI_TIMEOUT_SECONDS` | `60` | Debe ser menor que `AI_SERVICE_TIMEOUT_MS` |
| `SUMMARY_MAX_CHARS` | `200000` | Largo máximo de un documento para resumirlo |
| `LOG_LEVEL` | `INFO` | Nivel de log |

## Desarrollo local

Requiere Python 3.11 o superior.

```bash
cd ai-service
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt

pytest
ruff check . && ruff format --check .
mypy

# El valor por defecto que usa el backend en desarrollo
export INTERNAL_SERVICE_SECRET=change_this_internal_shared_secret_for_dev_mode
uvicorn app.main:create_app --factory --reload
```

Para probarlo con un archivo:

```bash
curl http://localhost:8000/documents/process \
  -H "X-Internal-Service-Key: $INTERNAL_SERVICE_SECRET" \
  -F documentId=prueba -F mimeType=application/pdf -F file=@documento.pdf
```
