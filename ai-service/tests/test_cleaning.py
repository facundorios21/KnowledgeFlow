from app.document_processing.cleaning import clean_text


def test_normalizes_spaces_and_blank_lines() -> None:
    assert clean_text("  uno \t dos \r\n\r\n\r\n\r\n tres\x0c") == "uno dos\n\ntres"


def test_removes_invisible_characters_but_keeps_meaning() -> None:
    assert clean_text("a\u200bb\u00adc\x00d\ud800 10 m² ﬁn") == "abcd 10 m² fin"


def test_composes_accents() -> None:
    assert clean_text("accio\u0301n") == "acción"


def test_joins_hyphenated_words_only_when_asked() -> None:
    text = "un docu-\nmento de 2020-\n2021"
    assert clean_text(text, join_hyphenated=True) == "un documento de 2020-\n2021"
    assert clean_text(text) == text
