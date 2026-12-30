from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI

from app.api import ai, documents, health
from app.core.config import Settings, get_settings
from app.core.errors import register_error_handlers
from app.core.logging import configure_logging
from app.core.security import InternalRequestGuard
from app.core.usage import UsageHeaders
from app.gemini.client import GeminiClient


def create_app(
    settings: Settings | None = None, gemini_transport: httpx.BaseTransport | None = None
) -> FastAPI:
    """`gemini_transport` lets tests replace the network."""
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    gemini = GeminiClient(settings, gemini_transport)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        gemini.close()

    # Interactive docs are off: this API is internal and only NestJS calls it.
    app = FastAPI(
        title="KnowledgeFlow AI Service",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    app.state.gemini = gemini
    app.dependency_overrides[get_settings] = lambda: settings
    app.add_middleware(
        InternalRequestGuard,
        secret=settings.internal_service_secret.get_secret_value(),
        max_file_size_bytes=settings.max_file_size_bytes,
    )
    app.add_middleware(UsageHeaders)
    register_error_handlers(app)
    app.include_router(health.router)
    app.include_router(documents.router)
    app.include_router(ai.router)
    return app
