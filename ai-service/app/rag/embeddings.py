"""Text formats that gemini-embedding-2 expects.

This model has no "task type" parameter: the task is written in the text itself. Queries and
documents use different prefixes, and both must stay in sync: changing either one means
reprocessing every document.
"""

from typing import Literal

EmbeddingKind = Literal["document", "query"]


def format_for_embedding(text: str, kind: EmbeddingKind) -> str:
    if kind == "query":
        return f"task: question answering | query: {text}"
    # Without the title on purpose: otherwise renaming a document would make its vectors stale.
    return f"title: none | text: {text}"
