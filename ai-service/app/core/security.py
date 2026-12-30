"""Service-to-service authentication."""

import secrets

from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.errors import error_response

INTERNAL_KEY_HEADER = "X-Internal-Service-Key"
PUBLIC_PATHS = frozenset({"/health"})
# Room for the multipart envelope and form fields around the file itself.
MULTIPART_OVERHEAD_BYTES = 64 * 1024


class InternalRequestGuard:
    """Rejects unauthenticated or oversized requests.

    This is a middleware rather than a FastAPI dependency because FastAPI reads the whole
    body before it resolves dependencies: an anonymous caller could make it store large
    uploads. It also makes every new route private by default.
    """

    def __init__(self, app: ASGIApp, *, secret: str, max_file_size_bytes: int) -> None:
        self._app = app
        self._secret = secret.encode()
        self._max_body_bytes = max_file_size_bytes + MULTIPART_OVERHEAD_BYTES

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"] in PUBLIC_PATHS:
            await self._app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        provided = headers.get(INTERNAL_KEY_HEADER, "").encode()
        if not secrets.compare_digest(provided, self._secret):
            response = error_response(
                401, "UNAUTHORIZED", "Missing or invalid internal service key"
            )
            await response(scope, receive, send)
            return

        length = headers.get("content-length", "")
        if length.isdecimal() and int(length) > self._max_body_bytes:
            response = error_response(413, "FILE_TOO_LARGE", "Request body is too large")
            await response(scope, receive, send)
            return

        await self._app(scope, receive, send)
