"""Contracts of the endpoints that call Gemini."""

from typing import Annotated, Any, Literal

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


class AgentToolCall(ApiModel):
    id: str
    name: str
    args: dict[str, Any]


class AgentToolResult(ApiModel):
    id: str
    name: str
    response: dict[str, Any]


class AgentStep(ApiModel):
    model_parts: list[dict[str, Any]] = Field(min_length=1, description="As they were received")
    results: list[AgentToolResult] = Field(min_length=1)


class AgentStepRequest(ApiModel):
    message: str = Field(min_length=1, max_length=MAX_QUESTION_LENGTH)
    history: list[HistoryMessage] = Field(default=[], max_length=50)
    steps: list[AgentStep] = Field(default=[], max_length=20)
    source_count: int = Field(default=0, ge=0, description="Sources numbered so far, from 1")
    must_answer: bool = Field(default=False, description="No more tools: answer now")


class AgentAnswer(ApiModel):
    answered: bool
    answer: str
    citations: list[int]


class AgentStepResponse(ApiModel):
    """Either tool calls to run, with the parts to send back, or the final answer."""

    tool_calls: list[AgentToolCall] = Field(default=[])
    model_parts: list[dict[str, Any]] = Field(default=[])
    answer: AgentAnswer | None = None


class SummarizeRequest(ApiModel):
    title: str = Field(max_length=1000)
    text: str = Field(min_length=1)


class SummarizeResponse(ApiModel):
    summary: str
