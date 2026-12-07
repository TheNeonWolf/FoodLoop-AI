"""Shared domain exception types for consistent API error responses."""


class DomainError(Exception):
    """Application-level error mapped to a structured JSON error response."""

    def __init__(
        self,
        status_code: int,
        error_code: str,
        message: str,
        errors: list[dict] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code
        self.message = message
        self.errors = errors or []
