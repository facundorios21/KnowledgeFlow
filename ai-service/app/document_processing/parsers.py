"""Text extraction, one parser per supported format."""

import io
import zipfile
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any, Protocol

import docx
from docx.oxml.ns import qn
from pypdf import PdfReader

from app.core.errors import (
    CorruptDocumentError,
    EncryptedDocumentError,
    UnsupportedDocumentError,
)

PDF_MIME = "application/pdf"
TXT_MIME = "text/plain"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

# A DOCX is a ZIP: a tiny file can expand to gigabytes, so its real size is capped.
MAX_DOCX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024


@dataclass(frozen=True)
class ParsedDocument:
    """Raw text, one item per page. Formats without pages have one item."""

    pages: list[str]
    has_pages: bool


class DocumentParser(Protocol):
    def parse(self, data: bytes) -> ParsedDocument: ...


class PdfParser:
    def parse(self, data: bytes) -> ParsedDocument:
        if not data.startswith(b"%PDF-"):
            raise CorruptDocumentError("The file is not a valid PDF")
        try:
            reader = PdfReader(io.BytesIO(data))
            # Many PDFs only restrict printing or copying and open with an empty password.
            locked = reader.is_encrypted and not reader.decrypt("")
        except Exception as exc:  # pypdf leaks many exception types on malformed files
            raise CorruptDocumentError("The PDF is corrupt and could not be opened") from exc
        if locked:
            raise EncryptedDocumentError("The PDF is password-protected")

        pages: list[str] = []
        try:
            for page in reader.pages:
                pages.append(page.extract_text())
        except Exception as exc:
            # Failing is better than silently indexing an incomplete document.
            raise CorruptDocumentError(
                f"Page {len(pages) + 1} of the PDF could not be read"
            ) from exc
        return ParsedDocument(pages=pages, has_pages=True)


class TxtParser:
    def parse(self, data: bytes) -> ParsedDocument:
        return ParsedDocument(pages=[self._decode(data)], has_pages=False)

    @staticmethod
    def _decode(data: bytes) -> str:
        if data.startswith((b"\xff\xfe", b"\xfe\xff")):
            return data.decode("utf-16", errors="replace")
        if b"\x00" in data:
            raise CorruptDocumentError("The file is binary, not plain text")
        try:
            return data.decode("utf-8-sig")
        except UnicodeDecodeError:
            # Usual encoding of text files saved by older Windows programs.
            return data.decode("cp1252", errors="replace")


class DocxParser:
    """Walks the document XML instead of using ``Document.paragraphs``.

    That property skips tables, content controls and tracked insertions, which are common
    in corporate templates.
    """

    def parse(self, data: bytes) -> ParsedDocument:
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                expanded = sum(entry.file_size for entry in archive.infolist())
            if expanded > MAX_DOCX_UNCOMPRESSED_BYTES:
                raise CorruptDocumentError("The DOCX expands beyond the allowed size")
            body = docx.Document(io.BytesIO(data)).element.body
            text = "\n\n".join(block for block in self._blocks(body) if block.strip())
        except CorruptDocumentError:
            raise
        except Exception as exc:  # zipfile, lxml and python-docx each raise their own
            raise CorruptDocumentError("The DOCX is corrupt and could not be opened") from exc
        return ParsedDocument(pages=[text], has_pages=False)

    def _blocks(self, container: Any) -> Iterator[str]:
        for child in container:
            if child.tag == qn("w:p"):
                yield "".join(self._inline_text(child))
            elif child.tag == qn("w:tbl"):
                yield "\n".join(self._rows(child))
            elif child.tag in _TRANSPARENT_BLOCKS:
                yield from self._blocks(child)

    def _rows(self, table: Any) -> Iterator[str]:
        for row in table.iter(qn("w:tr")):
            if next(row.iterancestors(qn("w:tbl"))) is not table:
                continue  # row of a nested table: its outer cell already includes it
            cells = (
                " ".join(" ".join(self._blocks(cell)).split())
                for cell in row.iter(qn("w:tc"))
                if next(cell.iterancestors(qn("w:tr"))) is row
            )
            yield " | ".join(cell for cell in cells if cell)

    def _inline_text(self, element: Any) -> Iterator[str]:
        for child in element:
            if child.tag == qn("w:t"):
                yield child.text or ""
            elif child.tag == qn("w:tab"):
                yield "\t"
            elif child.tag in (qn("w:br"), qn("w:cr")):
                yield "\n"
            elif child.tag == qn("w:noBreakHyphen"):
                yield "-"
            elif child.tag == qn("w:p"):  # paragraph inside a text box
                yield "\n"
                yield from self._inline_text(child)
            elif child.tag not in _SKIPPED_INLINE:
                yield from self._inline_text(child)


_TRANSPARENT_BLOCKS = frozenset(
    qn(tag) for tag in ("w:sdt", "w:sdtContent", "w:ins", "w:moveTo", "w:customXml")
)
_SKIPPED_INLINE = frozenset(
    {
        qn("w:pPr"),  # holds tab stop definitions, not text
        qn("w:rPr"),
        qn("w:del"),
        qn("w:moveFrom"),
        # Legacy copy of a text box that is already in mc:Choice.
        "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback",
    }
)

_PARSERS: dict[str, DocumentParser] = {
    PDF_MIME: PdfParser(),
    TXT_MIME: TxtParser(),
    DOCX_MIME: DocxParser(),
}


def get_parser(mime_type: str) -> DocumentParser:
    parser = _PARSERS.get(mime_type)
    if parser is None:
        raise UnsupportedDocumentError("Unsupported document type. Allowed: PDF, TXT, DOCX")
    return parser
