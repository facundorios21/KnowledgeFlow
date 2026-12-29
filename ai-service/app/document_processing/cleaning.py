"""Normalization of extracted text. It must not change what the document says."""

import re
import unicodedata

# PDF fonts often encode these letter pairs as one glyph. NFKC would also expand them, but
# it turns "m²" into "m2".
_LIGATURES = str.maketrans(
    {"ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl", "ﬅ": "st", "ﬆ": "st"}
)
_LINE_ENDINGS = re.compile(r"\r\n?|[\x0b\x0c\x85\u2028\u2029]")
# Control characters, soft hyphen, zero-width characters and lone surrogates (which are
# not valid UTF-8 and would break the JSON response).
_INVISIBLE = re.compile(
    r"[\x00-\x08\x0e-\x1f\x7f-\x84\x86-\x9f\u00ad\u200b\u2060\ufeff\ud800-\udfff]"
)
_HORIZONTAL_SPACE = re.compile(r"[^\S\n]+")
_SPACE_AROUND_NEWLINE = re.compile(r" ?\n ?")
_EXTRA_BLANK_LINES = re.compile(r"\n{3,}")
_HYPHENATED_LINE_BREAK = re.compile(r"(?<=[^\W\d_])-\n(?=[a-záéíóúüñ])")


def clean_text(text: str, *, join_hyphenated: bool = False) -> str:
    """Return the text normalized.

    ``join_hyphenated`` rejoins words split at the end of a line ("docu-\\nmento"). It is
    meant for PDF, where line breaks come from the layout and not from the author.
    """
    text = _LINE_ENDINGS.sub("\n", text)
    text = _INVISIBLE.sub("", text)
    text = unicodedata.normalize("NFC", text.translate(_LIGATURES))
    text = _HORIZONTAL_SPACE.sub(" ", text)
    text = _SPACE_AROUND_NEWLINE.sub("\n", text)
    if join_hyphenated:
        text = _HYPHENATED_LINE_BREAK.sub("", text)
    return _EXTRA_BLANK_LINES.sub("\n\n", text).strip()
