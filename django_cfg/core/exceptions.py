"""
Django-CFG Core Exceptions

Custom exception classes for django-cfg with enhanced error context.
"""

import re
from typing import Any, Dict, List, Optional

from pydantic import BaseModel


_URL_PASSWORD = re.compile(r"(://[^:/@\s]*:)[^\s'\"]+(?=@)")


def mask_urls(text: str) -> str:
    """The password inside an address becomes ``***``; the rest stays, it says where the thing is."""
    return _URL_PASSWORD.sub(r"\1***", text)


class DjangoCfgException(Exception):
    """
    Base exception for django-cfg with enhanced error reporting.

    Supports additional context and actionable suggestions.
    """

    def __init__(
        self,
        message: str,
        context: Optional[Dict[str, Any]] = None,
        suggestions: Optional[List[str]] = None,
        environment: Optional[str] = None,
        **kwargs
    ):
        """
        Initialize exception with enhanced context.

        Args:
            message: Primary error message
            context: Additional context data
            suggestions: List of actionable suggestions
            environment: Environment where error occurred
            **kwargs: Additional metadata
        """
        super().__init__(message)
        self.message = message
        self.context = context or {}
        self.suggestions = suggestions or []
        self.environment = environment
        self.metadata = kwargs

    def __str__(self) -> str:
        """Format error message with context."""
        parts = [self.message]

        if self.suggestions:
            parts.append("\nSuggestions:")
            for suggestion in self.suggestions:
                parts.append(f"  - {suggestion}")

        if self.context:
            parts.append(f"\nContext: {self.context}")

        return mask_urls("\n".join(parts))


_SECRET_FIELD = re.compile(
    r"password|passwd|secret|token|credential|api_?key|access_?key|private_?key|authorization",
    re.IGNORECASE,
)


def _field_type(name: str, value: Any, *, depth: int = 0) -> Any:
    """Describe declared fields, never serialize their values or arbitrary mappings."""
    if _SECRET_FIELD.search(name):
        return "[redacted]"
    label = type(value).__name__
    if isinstance(value, BaseModel) and depth < 2:
        return {
            "type": label,
            "fields": {
                field: _field_type(field, getattr(value, field, None), depth=depth + 1)
                for field in type(value).model_fields
            },
        }
    return label


def _configuration_context(context: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    # Top-level keys are diagnostic field names supplied by the caller. Never
    # inspect arbitrary mapping/list contents: those may contain secret keys,
    # URLs, provider payloads or unrelated environment variables.
    return {
        name: _field_type(name, value)
        for name, value in (context or {}).items()
        if isinstance(name, str) and len(name) <= 80 and name.isidentifier()
    }


class ConfigurationError(DjangoCfgException):
    """Configuration diagnostics carry structure, not configuration values."""

    def __init__(self, message: str, context=None, suggestions=None, environment=None, **kwargs):
        super().__init__(
            message, context=_configuration_context(context),
            suggestions=suggestions, environment=None,
            **_configuration_context(kwargs),
        )


def describe_generation_error(error: BaseException) -> str:
    """The error's type, plus the path and reason of a filesystem error. Never the message of other errors.

    Messages may carry secrets (a DSN, a key), so they stay out; a path and an ``strerror`` such as
    "Read-only file system" do not, and without them a failed mkdir is a guessing game.
    """
    name = type(error).__name__
    if isinstance(error, OSError) and error.filename:
        reason = f": {error.strerror}" if error.strerror else ""
        return f"{name} at {error.filename}{reason}"
    return name


class SettingsGenerationError(ConfigurationError):
    """A failed generation step, without the underlying exception's data."""

    def __init__(self, stage: str, error_type: str, *, config=None):
        self.stage = stage
        self.error_type = error_type
        super().__init__(
            f"Failed to generate {stage} settings ({error_type}).",
            context={"config": config} if config is not None else None,
        )


class ValidationError(DjangoCfgException):
    """Raised when validation fails."""
    pass


class EnvironmentError(DjangoCfgException):
    """Raised when environment-related errors occur."""
    pass


class CacheError(DjangoCfgException):
    """Raised when cache configuration or operations fail."""
    pass


class DatabaseError(DjangoCfgException):
    """Raised when database configuration or connection issues occur."""
    pass


__all__ = [
    "DjangoCfgException",
    "ConfigurationError",
    "SettingsGenerationError",
    "ValidationError",
    "EnvironmentError",
    "CacheError",
    "DatabaseError",
]
