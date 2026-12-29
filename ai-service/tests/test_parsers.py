import io
import zipfile

import docx
import pytest
from docx.oxml import parse_xml
from docx.oxml.ns import nsdecls

from app.core.errors import (
    CorruptDocumentError,
    EncryptedDocumentError,
    UnsupportedDocumentError,
)
from app.document_processing import parsers
from app.document_processing.parsers import DocxParser, PdfParser, TxtParser, get_parser
from tests.factories import docx_bytes, make_docx, make_pdf


def test_pdf_returns_one_text_per_page() -> None:
    parsed = PdfParser().parse(make_pdf(["Política de acceso", "Segunda página"]))
    assert [page.strip() for page in parsed.pages] == ["Política de acceso", "Segunda página"]
    assert parsed.has_pages


def test_pdf_with_only_owner_password_is_readable() -> None:
    parsed = PdfParser().parse(make_pdf(["Solo lectura"], password="", owner="dueño"))
    assert parsed.pages[0].strip() == "Solo lectura"


def test_pdf_with_user_password_is_rejected() -> None:
    with pytest.raises(EncryptedDocumentError):
        PdfParser().parse(make_pdf(["Secreto"], password="clave"))


@pytest.mark.parametrize("data", [b"", b"hola", b"%PDF-1.4 no es un pdf de verdad"])
def test_invalid_pdf_is_rejected(data: bytes) -> None:
    with pytest.raises(CorruptDocumentError):
        PdfParser().parse(data)


@pytest.mark.parametrize("encoding", ["utf-8", "utf-8-sig", "cp1252", "utf-16"])
def test_txt_detects_encoding(encoding: str) -> None:
    parsed = TxtParser().parse("Año, niñez y acción".encode(encoding))
    assert parsed.pages == ["Año, niñez y acción"]
    assert not parsed.has_pages


def test_binary_txt_is_rejected() -> None:
    with pytest.raises(CorruptDocumentError):
        TxtParser().parse(b"abc\x00def")


def test_docx_keeps_paragraphs_and_tables_in_order() -> None:
    document = docx.Document()
    document.add_paragraph("Antes")
    table = document.add_table(rows=2, cols=2)
    for cell, text in zip(table._cells, ["Rol", "Permiso", "ADMIN", "Todo"], strict=True):
        cell.text = text
    table.cell(1, 1).add_table(rows=1, cols=1).cell(0, 0).text = "anidada"
    document.add_paragraph("Después")

    text = DocxParser().parse(docx_bytes(document)).pages[0]
    assert text == "Antes\n\nRol | Permiso\nADMIN | Todo anidada\n\nDespués"


def test_docx_reads_content_controls_and_tracked_changes() -> None:
    document = docx.Document()
    ns = nsdecls("w")
    document.element.body.insert(
        0,
        parse_xml(
            f"<w:sdt {ns}><w:sdtContent><w:p><w:r><w:t>Campo</w:t></w:r></w:p>"
            "</w:sdtContent></w:sdt>"
        ),
    )
    document.element.body.insert(
        1,
        parse_xml(
            f'<w:p {ns}><w:pPr><w:tabs><w:tab w:val="left" w:pos="1"/></w:tabs></w:pPr>'
            '<w:r><w:t xml:space="preserve">Plazo: </w:t></w:r>'
            "<w:del><w:r><w:delText>10</w:delText></w:r></w:del>"
            "<w:ins><w:r><w:t>30</w:t></w:r></w:ins></w:p>"
        ),
    )
    assert DocxParser().parse(docx_bytes(document)).pages[0] == "Campo\n\nPlazo: 30"


def test_invalid_docx_is_rejected() -> None:
    other_zip = io.BytesIO()
    with zipfile.ZipFile(other_zip, "w") as archive:
        archive.writestr("hola.txt", "no soy un docx")
    for data in (b"PK\x03\x04roto", other_zip.getvalue()):
        with pytest.raises(CorruptDocumentError):
            DocxParser().parse(data)


def test_docx_that_expands_too_much_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(parsers, "MAX_DOCX_UNCOMPRESSED_BYTES", 100)
    with pytest.raises(CorruptDocumentError, match="allowed size"):
        DocxParser().parse(make_docx("hola"))


def test_unknown_type_is_rejected() -> None:
    with pytest.raises(UnsupportedDocumentError):
        get_parser("image/png")
