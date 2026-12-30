import logging
import time
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile

from app.core.config import Settings, get_settings
from app.core.errors import FileTooLargeError
from app.document_processing.pipeline import process_document
from app.models.ai import DOCUMENT_ID_PATTERN
from app.models.documents import ProcessDocumentResponse

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/documents", tags=["Documents"])


# A plain "def" on purpose: parsing is CPU-bound and FastAPI runs it in a thread, so
# /health keeps answering while a large document is processed.
@router.post("/process")
def process(
    file: Annotated[UploadFile, File()],
    document_id: Annotated[str, Form(alias="documentId", pattern=DOCUMENT_ID_PATTERN)],
    mime_type: Annotated[str, Form(alias="mimeType", max_length=255)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ProcessDocumentResponse:
    started = time.perf_counter()
    data = file.file.read(settings.max_file_size_bytes + 1)
    if len(data) > settings.max_file_size_bytes:
        raise FileTooLargeError(f"The file exceeds the {settings.max_file_size_mb} MB limit")

    result = process_document(
        data,
        mime_type,
        chunk_size=settings.chunk_size,
        chunk_overlap=settings.chunk_overlap,
    )
    logger.info(
        "Document processed",
        extra={
            "fields": {
                "documentId": document_id,
                "mimeType": mime_type,
                "bytes": len(data),
                "textLength": len(result.text),
                "chunks": len(result.chunks),
                "pages": result.page_count,
                "pagesWithoutText": result.pages_without_text,
                "durationMs": round((time.perf_counter() - started) * 1000),
            }
        },
    )
    return ProcessDocumentResponse(
        document_id=document_id,
        text_length=len(result.text),
        page_count=result.page_count,
        embedding_model=settings.embedding_space,
        chunks=result.chunks,
    )
