"""Domain errors and their translation to HTTP.

Every error body has the shape ``{"code": ..., "message": ...}``. NestJS relies on the
status to decide whether to retry: 4xx is permanent, 5xx is temporary.
"""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

logger = logging.getLogger(__name__)


class ServiceError(Exception):
    status_code = 500
    code = "INTERNAL_ERROR"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class FileTooLargeError(ServiceError):
    status_code = 413
    code = "FILE_TOO_LARGE"


class UnsupportedDocumentError(ServiceError):
    status_code = 415
    code = "UNSUPPORTED_DOCUMENT"


class CorruptDocumentError(ServiceError):
    status_code = 422
    code = "CORRUPT_DOCUMENT"


class EncryptedDocumentError(ServiceError):
    status_code = 422
    code = "ENCRYPTED_DOCUMENT"


class NoTextFoundError(ServiceError):
    status_code = 422
    code = "NO_TEXT_FOUND"


class CapabilityNotImplementedError(ServiceError):
    status_code = 501
    code = "NOT_IMPLEMENTED"


def error_response(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"code": code, "message": message})


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ServiceError)
    async def handle_service_error(_: Request, exc: ServiceError) -> JSONResponse:
        return error_response(exc.status_code, exc.code, exc.message)

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        # The rejected input is left out: it may hold document contents.
        details = "; ".join(
            f"{'.'.join(str(part) for part in error['loc'])}: {error['msg']}"
            for error in exc.errors()
        )
        return error_response(422, "VALIDATION_ERROR", details)

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logger.error("Unhandled error on %s", request.url.path, exc_info=exc)
        return error_response(500, "INTERNAL_ERROR", "Internal error in the AI service")
