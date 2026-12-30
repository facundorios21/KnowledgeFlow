"""Service configuration, read from environment variables."""

from functools import lru_cache
from typing import Self

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Validated settings. The service refuses to start if any of them is invalid."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Required on purpose: there is no safe default for a shared secret.
    internal_service_secret: SecretStr = Field(min_length=16)
    max_file_size_mb: int = Field(default=15, gt=0)
    # Both measured in characters of the cleaned text.
    chunk_size: int = Field(default=500, ge=50)
    chunk_overlap: int = Field(default=50, ge=0)
    log_level: str = "INFO"

    @property
    def max_file_size_bytes(self) -> int:
        return self.max_file_size_mb * 1024 * 1024

    @model_validator(mode="after")
    def _overlap_must_leave_room_to_advance(self) -> Self:
        if self.chunk_overlap > self.chunk_size // 2:
            raise ValueError("CHUNK_OVERLAP must not exceed half of CHUNK_SIZE")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
