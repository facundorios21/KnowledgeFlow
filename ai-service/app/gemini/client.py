"""Minimal client of the Gemini REST API.

Plain HTTP instead of the SDK: only two calls are needed, and this way what is sent (and
paid for) is in plain sight.
"""

import json
import logging
import time
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import Settings
from app.core.errors import (
    AiContentRejectedError,
    AiNotConfiguredError,
    AiRateLimitedError,
    AiUnavailableError,
)
from app.core.usage import record_usage

logger = logging.getLogger(__name__)

_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models/"
# Reasoning tokens count towards this limit, so it is far above the expected answer.
_MAX_OUTPUT_TOKENS = 8192
# A 503 is a brief overload that usually lets the next call through. It is not charged.
_OVERLOADED = 503
_RETRY_DELAY_SECONDS = 1.0


@dataclass(frozen=True)
class FunctionCall:
    id: str
    name: str
    args: dict[str, Any]


@dataclass(frozen=True)
class FunctionTurn:
    calls: list[FunctionCall]
    parts: list[dict[str, Any]]
    """What Gemini sent, untouched: the next request must include it."""


class GeminiClient:
    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None) -> None:
        self._api_key = settings.gemini_api_key.get_secret_value().strip()
        self._embedding_model = settings.gemini_embedding_model
        self._dimensions = settings.embedding_dimensions
        self._chat_model = settings.gemini_chat_model
        self._http = httpx.Client(timeout=settings.gemini_timeout_seconds, transport=transport)

    def close(self) -> None:
        self._http.close()

    def embed(self, texts: list[str]) -> list[list[float]]:
        """One vector per text, in the same order."""
        body = {
            "requests": [
                {
                    "model": f"models/{self._embedding_model}",
                    "content": {"parts": [{"text": text}]},
                    "outputDimensionality": self._dimensions,
                }
                for text in texts
            ]
        }
        payload = self._post(self._embedding_model, "batchEmbedContents", body)
        try:
            vectors = [[float(x) for x in item["values"]] for item in payload["embeddings"]]
        except (KeyError, TypeError, ValueError) as exc:
            raise AiUnavailableError("Gemini returned an invalid response") from exc
        if len(vectors) != len(texts) or any(len(v) != self._dimensions for v in vectors):
            raise AiUnavailableError("Gemini returned an unexpected number of embeddings")
        return vectors

    def generate_json(self, *, system: str, user: str, schema: dict[str, Any]) -> Any:
        """Generates an answer that follows a JSON schema. The caller still validates it."""
        body = {
            "systemInstruction": {"parts": [{"text": system}]},
            "contents": [{"role": "user", "parts": [{"text": user}]}],
            "generationConfig": {
                "responseMimeType": "application/json",
                "responseJsonSchema": schema,
                "maxOutputTokens": _MAX_OUTPUT_TOKENS,
            },
        }
        parts = self._generate(body)
        text = "".join(part.get("text", "") for part in parts if not part.get("thought"))
        try:
            return json.loads(text)
        except ValueError as exc:
            raise AiUnavailableError("Gemini returned an invalid response") from exc

    def call_functions(
        self,
        *,
        system: str,
        contents: list[dict[str, Any]],
        functions: list[dict[str, Any]],
        allowed: list[str] | None = None,
    ) -> FunctionTurn:
        """Makes the model call one or more functions, never answer with plain text."""
        config: dict[str, Any] = {"mode": "ANY"}
        if allowed:
            config["allowedFunctionNames"] = allowed
        parts = self._generate(
            {
                "systemInstruction": {"parts": [{"text": system}]},
                "contents": contents,
                "tools": [{"functionDeclarations": functions}],
                "toolConfig": {"functionCallingConfig": config},
                "generationConfig": {"maxOutputTokens": _MAX_OUTPUT_TOKENS},
            }
        )
        try:
            calls = [
                FunctionCall(id=call["id"], name=call["name"], args=call.get("args") or {})
                for part in parts
                if (call := part.get("functionCall"))
            ]
        except KeyError as exc:
            raise AiUnavailableError("Gemini returned an invalid response") from exc
        if not calls:
            raise AiUnavailableError("Gemini did not call any function")
        return FunctionTurn(calls=calls, parts=parts)

    def _generate(self, body: dict[str, Any]) -> list[dict[str, Any]]:
        payload = self._post(self._chat_model, "generateContent", body)

        candidates = payload.get("candidates") or []
        if not candidates:
            raise AiContentRejectedError("Gemini refused to process this content")
        reason = candidates[0].get("finishReason")
        if reason in {"SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"}:
            raise AiContentRejectedError("Gemini refused to process this content")
        if reason != "STOP":
            raise AiUnavailableError(f"Gemini did not finish the answer ({reason})")

        parts: list[dict[str, Any]] = candidates[0].get("content", {}).get("parts", [])
        return parts

    def _post(self, model: str, method: str, body: dict[str, Any]) -> dict[str, Any]:
        if not self._api_key:
            raise AiNotConfiguredError("GEMINI_API_KEY is not configured in the AI service")

        status, payload = self._send(model, method, body)
        if status == _OVERLOADED:
            time.sleep(_RETRY_DELAY_SECONDS)
            status, payload = self._send(model, method, body)
        if 200 <= status < 300:
            return payload
        raise self._error_for(status, payload)

    def _send(self, model: str, method: str, body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        started = time.perf_counter()
        try:
            response = self._http.post(
                # Not a base_url: "model:method" alone would be parsed as a URL scheme.
                f"{_BASE_URL}{model}:{method}",
                json=body,
                headers={"x-goog-api-key": self._api_key},
            )
        except httpx.HTTPError as exc:
            logger.warning("Gemini request failed: %s", type(exc).__name__)
            raise AiUnavailableError("Gemini is not reachable") from exc

        try:
            payload = response.json()
        except ValueError:
            payload = None
        if not isinstance(payload, dict):
            payload = {}

        usage = payload.get("usageMetadata") or {}
        record_usage(
            input_tokens=usage.get("promptTokenCount") or 0,
            # Reasoning is charged as output
            output_tokens=(usage.get("candidatesTokenCount") or 0)
            + (usage.get("thoughtsTokenCount") or 0),
        )
        logger.info(
            "Gemini call",
            extra={
                "fields": {
                    "model": model,
                    "method": method,
                    "status": response.status_code,
                    "durationMs": round((time.perf_counter() - started) * 1000),
                    "inputTokens": usage.get("promptTokenCount"),
                    "outputTokens": usage.get("candidatesTokenCount"),
                    "reasoningTokens": usage.get("thoughtsTokenCount"),
                }
            },
        )
        return response.status_code, payload

    @staticmethod
    def _error_for(status: int, payload: dict[str, Any]) -> Exception:
        error = payload.get("error")
        error = error if isinstance(error, dict) else {}
        # Gemini's message may quote the input, so only its status code is logged.
        logger.warning("Gemini answered %s (%s)", status, error.get("status"))

        if status == 429:
            return AiRateLimitedError("The Gemini quota was exceeded. Try again later")
        # An invalid key is reported as a 400 with this reason.
        if status in {401, 403} or "API_KEY_INVALID" in json.dumps(error):
            return AiNotConfiguredError("Gemini rejected the configured API key")
        if status == 404:
            return AiNotConfiguredError("The configured Gemini model does not exist")
        if status == 408 or status >= 500:
            return AiUnavailableError("Gemini is temporarily unavailable")
        return AiContentRejectedError("Gemini rejected the request")
