import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.api import documents
from app.core.config import Settings
from app.core.security import INTERNAL_KEY_HEADER
from app.document_processing.parsers import DOCX_MIME, PDF_MIME, TXT_MIME
from tests.factories import make_docx, make_pdf


def post_document(
    client: TestClient, data: bytes, mime_type: str, document_id: str = "doc-1"
) -> httpx.Response:
    response: httpx.Response = client.post(
        "/documents/process",
        files={"file": ("archivo", data, mime_type)},
        data={"documentId": document_id, "mimeType": mime_type},
    )
    return response


def test_health_is_public(anonymous: TestClient) -> None:
    response = anonymous.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.parametrize("path", ["/documents/process", "/embeddings", "/chat", "/summarize", "/x"])
@pytest.mark.parametrize("key", [None, "", "wrong", "clavé"])
def test_everything_else_needs_the_internal_key(
    anonymous: TestClient, path: str, key: str | None
) -> None:
    headers = {} if key is None else {INTERNAL_KEY_HEADER: key.encode()}
    response = anonymous.post(path, headers=headers)
    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


def test_processes_pdf_with_page_numbers(client: TestClient) -> None:
    response = post_document(
        client, make_pdf(["Primera página", "", "Tercera página. " + "dato " * 50]), PDF_MIME
    )
    assert response.status_code == 200
    body = response.json()
    assert body["documentId"] == "doc-1"
    assert body["pageCount"] == 3
    assert body["chunks"][0]["content"].startswith("Primera página")
    assert body["chunks"][0]["pageNumber"] == 1
    assert body["chunks"][-1]["pageNumber"] == 3
    assert [chunk["chunkIndex"] for chunk in body["chunks"]] == list(range(len(body["chunks"])))


@pytest.mark.parametrize(
    ("data", "mime_type"),
    [("Hola, señal".encode(), TXT_MIME), (make_docx("Hola, señal"), DOCX_MIME)],
)
def test_processes_formats_without_pages(client: TestClient, data: bytes, mime_type: str) -> None:
    body = post_document(client, data, mime_type).json()
    assert body["pageCount"] is None
    assert body["textLength"] == 11
    assert body["chunks"] == [
        {
            "chunkIndex": 0,
            "content": "Hola, señal",
            "charStart": 0,
            "charEnd": 11,
            "pageNumber": None,
        }
    ]


@pytest.mark.parametrize(
    ("data", "mime_type", "status", "code"),
    [
        (b"%PDF-1.4 roto", PDF_MIME, 422, "CORRUPT_DOCUMENT"),
        (make_pdf(["x"], password="clave"), PDF_MIME, 422, "ENCRYPTED_DOCUMENT"),
        (make_pdf([""]), PDF_MIME, 422, "NO_TEXT_FOUND"),
        (b" \n ", TXT_MIME, 422, "NO_TEXT_FOUND"),
        (b"hola", "image/png", 415, "UNSUPPORTED_DOCUMENT"),
        (b"a" * (1024 * 1024 + 1), TXT_MIME, 413, "FILE_TOO_LARGE"),
        (b"a" * (2 * 1024 * 1024), TXT_MIME, 413, "FILE_TOO_LARGE"),
    ],
)
def test_reports_why_a_document_cannot_be_processed(
    client: TestClient, data: bytes, mime_type: str, status: int, code: str
) -> None:
    response = post_document(client, data, mime_type)
    assert (response.status_code, response.json()["code"]) == (status, code)


def test_rejects_invalid_document_id(client: TestClient) -> None:
    response = post_document(client, b"hola", TXT_MIME, document_id="../etc")
    assert response.status_code == 422
    assert response.json()["code"] == "VALIDATION_ERROR"
    assert "../etc" not in response.text


def test_unexpected_errors_do_not_leak_details(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(*_: object, **__: object) -> None:
        raise RuntimeError("detalle interno")

    monkeypatch.setattr(documents, "process_document", boom)
    response = post_document(client, b"hola", TXT_MIME)
    assert response.status_code == 500
    assert "detalle interno" not in response.text


@pytest.mark.parametrize(
    ("path", "payload"),
    [
        ("/embeddings", {"texts": ["hola"]}),
        ("/chat", {"question": "¿Qué dice?", "documentIds": ["doc-1"]}),
        ("/summarize", {"documentId": "doc-1"}),
    ],
)
def test_future_endpoints_validate_and_answer_501(
    client: TestClient, path: str, payload: dict[str, object]
) -> None:
    assert client.post(path, json={}).status_code == 422
    response = client.post(path, json=payload)
    assert (response.status_code, response.json()["code"]) == (501, "NOT_IMPLEMENTED")


def test_settings_reject_unsafe_values() -> None:
    with pytest.raises(ValidationError):
        Settings(_env_file=None, internal_service_secret="short")
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            internal_service_secret="x" * 16,
            chunk_size=100,
            chunk_overlap=60,
        )
