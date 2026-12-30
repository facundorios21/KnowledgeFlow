"""Contracts of the endpoints that call Gemini."""

from typing import Annotated, Literal

from pydantic import Field

from app.models.base import ApiModel

DOCUMENT_ID_PATTERN = r"^[A-Za-z0-9_-]{1,64}$"

MAX_QUESTION_LENGTH = 4000

# About 8000 tokens, the limit of the embedding model.
_Text = Annotated[str, Field(min_length=1, max_length=30_000)]


class EmbeddingsRequest(ApiModel):
    texts: list[_Text] = Field(min_length=1, max_length=100)
    kind: Literal["document", "query"]


class EmbeddingsResponse(ApiModel):
    model: str = Field(description="Vectors are only comparable within the same model")
    embeddings: list[list[float]]


class ContextChunk(ApiModel):
    chunk_id: str = Field(pattern=DOCUMENT_ID_PATTERN)
    document_title: str = Field(max_length=1000)
    content: _Text


class ChatRequest(ApiModel):
    question: str = Field(min_length=1, max_length=MAX_QUESTION_LENGTH)
    chunks: list[ContextChunk] = Field(min_length=1, max_length=50)


class ChatResponse(ApiModel):
    answered: bool = Field(description="False when the chunks do not contain the answer")
    answer: str
    cited_chunk_ids: list[str]


class HistoryMessage(ApiModel):
    role: Literal["user", "assistant"]
    content: _Text


class RewriteQuestionRequest(ApiModel):
    question: str = Field(min_length=1, max_length=MAX_QUESTION_LENGTH)
    history: list[HistoryMessage] = Field(min_length=1, max_length=50)


class RewriteQuestionResponse(ApiModel):
    question: str = Field(description="Understood without the conversation")


class SummarizeRequest(ApiModel):
    title: str = Field(max_length=1000)
    text: str = Field(min_length=1)


class SummarizeResponse(ApiModel):
    summary: str
