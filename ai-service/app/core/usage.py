"""Tells NestJS, in the headers of each response, what the request consumed in Gemini."""

from contextvars import ContextVar
from dataclasses import dataclass

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send


@dataclass
class Usage:
    calls: int = 0
    input_tokens: int = 0
    output_tokens: int = 0


_current: ContextVar[Usage | None] = ContextVar("gemini_usage", default=None)


def record_usage(*, input_tokens: int, output_tokens: int) -> None:
    """Adds one call to Gemini to the current request."""
    if usage := _current.get():
        usage.calls += 1
        usage.input_tokens += input_tokens
        usage.output_tokens += output_tokens


class UsageHeaders:
    """Also in the error responses: a call can be charged and still not be useful."""

    def __init__(self, app: ASGIApp) -> None:
        self._app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return

        # The endpoints run in other threads with a copy of the context, but of this same object
        usage = Usage()
        token = _current.set(usage)

        async def send_with_usage(message: Message) -> None:
            if message["type"] == "http.response.start" and usage.calls:
                headers = MutableHeaders(scope=message)
                headers["X-Gemini-Calls"] = str(usage.calls)
                headers["X-Gemini-Input-Tokens"] = str(usage.input_tokens)
                headers["X-Gemini-Output-Tokens"] = str(usage.output_tokens)
            await send(message)

        try:
            await self._app(scope, receive, send_with_usage)
        finally:
            _current.reset(token)
