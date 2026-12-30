"""Splits text into overlapping chunks, cutting at natural boundaries.

Each chunk takes up to ``size`` characters. The cut is moved back to the best boundary in
the second half of that window: paragraph, then line, then sentence, then word. The next
chunk starts ``overlap`` characters before the cut, so an idea that falls on it appears
whole in at least one chunk.
"""

import re
from collections.abc import Iterator
from dataclasses import dataclass

_BOUNDARIES = tuple(
    re.compile(pattern) for pattern in (r"\n\n", r"\n", r"[.!?…][\"'”»)]*\s", r"\s")
)


@dataclass(frozen=True)
class TextChunk:
    content: str
    start: int
    end: int


def split_text(text: str, *, size: int, overlap: int) -> Iterator[TextChunk]:
    if size < 2 or not 0 <= overlap <= size // 2:
        raise ValueError("overlap must be between 0 and half of size")

    start = _skip_spaces(text, 0)
    while start < len(text):
        cut = _find_cut(text, start, size)
        content = text[start:cut].rstrip()
        yield TextChunk(content=content, start=start, end=start + len(content))
        if cut >= len(text):
            return
        start = _next_start(text, start, cut, overlap)


def _find_cut(text: str, start: int, size: int) -> int:
    limit = start + size
    if limit >= len(text):
        return len(text)
    earliest = start + size // 2 + 1
    for boundary in _BOUNDARIES:
        cut = max((match.end() for match in boundary.finditer(text, earliest, limit)), default=None)
        if cut is not None:
            return cut
    return limit


def _next_start(text: str, start: int, cut: int, overlap: int) -> int:
    """Go back ``overlap`` characters from the cut, without starting in mid-word."""
    candidate = cut - overlap
    if overlap and not text[candidate - 1].isspace():
        space = re.compile(r"\s").search(text, candidate, cut)
        if space:
            candidate = space.end()
    return max(_skip_spaces(text, candidate), start + 1)


def _skip_spaces(text: str, position: int) -> int:
    while position < len(text) and text[position].isspace():
        position += 1
    return position
