from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.security import INTERNAL_KEY_HEADER
from app.main import create_app

SECRET = "test-secret-with-enough-length"


@pytest.fixture
def settings() -> Settings:
    return Settings(
        _env_file=None,
        internal_service_secret=SECRET,
        max_file_size_mb=1,
        chunk_size=200,
        chunk_overlap=20,
    )


@pytest.fixture
def anonymous(settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(settings), raise_server_exceptions=False) as client:
        yield client


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    with TestClient(
        create_app(settings),
        headers={INTERNAL_KEY_HEADER: SECRET},
        raise_server_exceptions=False,
    ) as client:
        yield client
