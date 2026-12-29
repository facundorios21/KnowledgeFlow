"""Request contracts of the endpoints that later phases implement."""

from pydantic import Field

from app.models.base import ApiModel

DOCUMENT_ID_PATTERN = r"^[A-Za-z0-9_-]{1,64}$"


class EmbeddingsRequest(ApiModel):
    texts: list[str] = Field(min_length=1, max_length=100)


class ChatRequest(ApiModel):
    question: str = Field(min_length=1, max_length=4000)
    document_ids: list[str] = Field(default_factory=list, max_length=50)


class SummarizeRequest(ApiModel):
    document_id: str = Field(pattern=DOCUMENT_ID_PATTERN)
