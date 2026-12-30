from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Request

from app.core.config import Settings, get_settings
from app.core.errors import TextTooLongError
from app.gemini.client import GeminiClient
from app.models.ai import (
    AgentStepRequest,
    AgentStepResponse,
    ChatRequest,
    ChatResponse,
    EmbeddingsRequest,
    EmbeddingsResponse,
    RewriteQuestionRequest,
    RewriteQuestionResponse,
    SummarizeRequest,
    SummarizeResponse,
)
from app.rag.agent import run_agent_step
from app.rag.answering import answer_question
from app.rag.embeddings import format_for_embedding
from app.rag.rewriting import rewrite_question
from app.rag.summarizing import summarize_text

router = APIRouter(tags=["AI"])


def get_gemini(request: Request) -> GeminiClient:
    client: GeminiClient = request.app.state.gemini
    return client


Gemini = Annotated[GeminiClient, Depends(get_gemini)]


# Plain "def" on purpose: the client blocks, so FastAPI runs these in a thread.
@router.post("/embeddings")
def embeddings(
    body: EmbeddingsRequest,
    gemini: Gemini,
    settings: Annotated[Settings, Depends(get_settings)],
) -> EmbeddingsResponse:
    vectors = gemini.embed([format_for_embedding(text, body.kind) for text in body.texts])
    return EmbeddingsResponse(model=settings.embedding_space, embeddings=vectors)


@router.post("/chat")
def chat(body: ChatRequest, gemini: Gemini) -> ChatResponse:
    return answer_question(gemini, body.question, body.chunks)


@router.post("/rewrite-question")
def rewrite(body: RewriteQuestionRequest, gemini: Gemini) -> RewriteQuestionResponse:
    question = rewrite_question(gemini, body.question, body.history)
    return RewriteQuestionResponse(question=question)


@router.post("/agent/step")
def agent_step(body: AgentStepRequest, gemini: Gemini) -> AgentStepResponse:
    return run_agent_step(gemini, body, datetime.now(UTC).date())


@router.post("/summarize")
def summarize(
    body: SummarizeRequest,
    gemini: Gemini,
    settings: Annotated[Settings, Depends(get_settings)],
) -> SummarizeResponse:
    if len(body.text) > settings.summary_max_chars:
        limit = settings.summary_max_chars
        raise TextTooLongError(f"The document is too long to summarize (limit: {limit} characters)")
    return SummarizeResponse(summary=summarize_text(gemini, body.title, body.text))
