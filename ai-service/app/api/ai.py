"""Contracts reserved for later phases.

They validate their input and answer 501, so nobody can mistake a placeholder for a result.
"""

from typing import NoReturn

from fastapi import APIRouter

from app.core.errors import CapabilityNotImplementedError
from app.models.ai import ChatRequest, EmbeddingsRequest, SummarizeRequest

router = APIRouter(tags=["AI"])


@router.post("/embeddings", status_code=501, response_model=None)
def embeddings(_: EmbeddingsRequest) -> NoReturn:
    raise CapabilityNotImplementedError("Embeddings are not available yet")


@router.post("/chat", status_code=501, response_model=None)
def chat(_: ChatRequest) -> NoReturn:
    raise CapabilityNotImplementedError("Chat is not available yet")


@router.post("/summarize", status_code=501, response_model=None)
def summarize(_: SummarizeRequest) -> NoReturn:
    raise CapabilityNotImplementedError("Summaries are not available yet")
