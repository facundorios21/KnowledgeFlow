from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class DocumentChunk(BaseModel):
    """A slice of the cleaned text: ``text[char_start:char_end] == content``."""

    # Not an ApiModel: the content must be sent back exactly as it was cut.
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    chunk_index: int = Field(ge=0)
    content: str = Field(min_length=1)
    char_start: int = Field(ge=0)
    char_end: int = Field(gt=0)
    page_number: int | None = Field(
        default=None, description="Page where the chunk starts. Only PDF has pages."
    )


class ProcessDocumentResponse(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    document_id: str
    text_length: int = Field(gt=0, description="Characters of the cleaned text")
    page_count: int | None = Field(default=None, description="Only PDF has pages")
    embedding_model: str = Field(description="Identifies the vectors that /embeddings returns")
    chunks: list[DocumentChunk] = Field(min_length=1)
