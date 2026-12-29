"""extract -> clean -> chunk"""

from bisect import bisect_right
from dataclasses import dataclass

from app.core.errors import NoTextFoundError
from app.document_processing.chunking import split_text
from app.document_processing.cleaning import clean_text
from app.document_processing.parsers import get_parser
from app.models.documents import DocumentChunk

_PAGE_SEPARATOR = "\n\n"


@dataclass(frozen=True)
class ProcessedDocument:
    text: str
    page_count: int | None
    pages_without_text: int
    chunks: list[DocumentChunk]


def process_document(
    data: bytes, mime_type: str, *, chunk_size: int, chunk_overlap: int
) -> ProcessedDocument:
    parsed = get_parser(mime_type).parse(data)
    pages = [clean_text(page, join_hyphenated=parsed.has_pages) for page in parsed.pages]

    # Offsets where each non-empty page starts, to know which page a chunk comes from.
    starts: list[int] = []
    numbers: list[int] = []
    position = 0
    for number, page in enumerate(pages, start=1):
        if page:
            starts.append(position)
            numbers.append(number)
            position += len(page) + len(_PAGE_SEPARATOR)

    text = _PAGE_SEPARATOR.join(page for page in pages if page)
    if not text:
        raise NoTextFoundError(
            "No text found. The document is empty or contains only scanned images"
        )

    chunks = [
        DocumentChunk(
            chunk_index=index,
            content=chunk.content,
            char_start=chunk.start,
            char_end=chunk.end,
            page_number=(
                numbers[bisect_right(starts, chunk.start) - 1] if parsed.has_pages else None
            ),
        )
        for index, chunk in enumerate(split_text(text, size=chunk_size, overlap=chunk_overlap))
    ]
    return ProcessedDocument(
        text=text,
        page_count=len(pages) if parsed.has_pages else None,
        pages_without_text=len(pages) - len(starts),
        chunks=chunks,
    )
