# KnowledgeFlow — AI Service (FastAPI)

Microservicio interno de IA. Hoy extrae, limpia y fragmenta el texto de los documentos. Solo lo llama NestJS.

## Flujo

```mermaid
flowchart LR
    W["Worker BullMQ<br/>(NestJS)"] -->|"archivo + clave interna"| P["POST /documents/process"]
    P --> E["Extraer<br/>PDF, TXT, DOCX"] --> C["Limpiar"] --> S["Fragmentar"]
    S -->|"chunks"| W
    W --> M[("MongoDB<br/>document_chunks")]
```

## Endpoints

| Endpoint | Estado |
| :--- | :--- |
| `GET /health` | Público |
| `POST /documents/process` | Recibe `file`, `documentId` y `mimeType` como `multipart/form-data` |
| `POST /embeddings`, `/chat`, `/summarize` | Validan la entrada y responden `501` hasta sus fases |

Todos menos `/health` exigen el header `X-Internal-Service-Key`. Los errores tienen la forma `{"code", "message"}`: un 4xx es permanente (NestJS no reintenta) y un 5xx es temporal.

## Variables de entorno

| Variable | Por defecto | Uso |
| :--- | :--- | :--- |
| `INTERNAL_SERVICE_SECRET` | obligatoria | Clave compartida con NestJS, de 16 caracteres o más |
| `MAX_FILE_SIZE_MB` | `15` | Tamaño máximo del archivo |
| `CHUNK_SIZE` | `500` | Tamaño máximo de cada chunk, en caracteres |
| `CHUNK_OVERLAP` | `50` | Caracteres repetidos entre chunks. Máximo: la mitad de `CHUNK_SIZE` |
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
