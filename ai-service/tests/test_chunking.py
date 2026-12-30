import pytest

from app.document_processing.chunking import split_text

PROSE = "\n\n".join(
    f"Artículo {n}. El personal debe cumplir la norma número {n}. "
    + "Se aplica siempre. " * (n % 5)
    for n in range(60)
).strip()


def test_short_text_is_one_chunk() -> None:
    assert [chunk.content for chunk in split_text("Hola", size=100, overlap=10)] == ["Hola"]


@pytest.mark.parametrize("text", [PROSE, "x" * 1234, "a b " * 300, "palabra\n" * 200])
@pytest.mark.parametrize(("size", "overlap"), [(50, 0), (50, 25), (500, 50)])
def test_invariants(text: str, size: int, overlap: int) -> None:
    chunks = list(split_text(text, size=size, overlap=overlap))
    covered = 0
    for chunk in chunks:
        assert 0 < len(chunk.content) <= size
        assert text[chunk.start : chunk.end] == chunk.content
        # Only whitespace may be left out between two chunks.
        assert not text[covered : chunk.start].strip()
        assert chunk.end > covered
        covered = chunk.end
    assert not text[covered:].strip()


def test_cuts_at_paragraph_and_sentence_boundaries() -> None:
    text = "A" * 70 + ".\n\n" + "Una frase corta. Otra que ya no entra en el fragmento " + "b" * 80
    chunks = [chunk.content for chunk in split_text(text, size=100, overlap=0)]
    assert chunks[0] == "A" * 70 + "."
    assert chunks[1].startswith("Una frase")


def test_overlap_repeats_whole_words() -> None:
    text = " ".join(f"palabra{n}" for n in range(100))
    first, second, *_ = split_text(text, size=100, overlap=30)
    assert second.start < first.end
    assert second.content.startswith("palabra")


@pytest.mark.parametrize(("size", "overlap"), [(100, 51), (100, -1), (1, 0)])
def test_rejects_invalid_parameters(size: int, overlap: int) -> None:
    with pytest.raises(ValueError):
        list(split_text("hola", size=size, overlap=overlap))
