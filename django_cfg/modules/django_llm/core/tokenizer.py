"""
Token counting utilities using tiktoken.

Provides token counting functionality for various LLM models.
"""

import logging
from typing import Dict, List

import tiktoken

logger = logging.getLogger(__name__)


_unavailable_warned = False


def _warn_unavailable(error: "Exception | None") -> None:
    global _unavailable_warned
    if _unavailable_warned:
        return
    _unavailable_warned = True
    logger.warning(
        "tiktoken encodings are unavailable (%s: %s); token counts are estimated at 4 characters per token. "
        "Allow openaipublic.blob.core.windows.net through egress or pre-cache encodings (TIKTOKEN_CACHE_DIR). "
        "Logged once per process.", type(error).__name__, error,
    )


class Tokenizer:
    """Token counting utility using tiktoken."""

    def __init__(self):
        """Initialize tokenizer with encoder cache."""
        self.encoders = {}

    def _get_encoder(self, model: str):
        """The tiktoken encoder for ``model``, or ``None`` when no encoding can be loaded.

        tiktoken downloads its encodings on first use (``openaipublic.blob.core.windows.net``). Behind an egress proxy
        that does not allow that host, or offline, the download fails; the count is only an estimate, so the call must
        not fail with it: ``None`` makes ``count_tokens`` estimate 4 characters per token (one WARNING per process).
        Pre-cache the encodings in images (``TIKTOKEN_CACHE_DIR``) to keep exact counts.
        """
        if model not in self.encoders:
            encoder = None
            error: Exception | None = None
            for name in dict.fromkeys((self._get_encoding_name(model), "cl100k_base")):
                try:
                    encoder = tiktoken.get_encoding(name)
                    break
                except Exception as exc:  # noqa: BLE001 - download blocked, offline, corrupt cache
                    error = exc
            if encoder is None:
                _warn_unavailable(error)
            self.encoders[model] = encoder

        return self.encoders[model]

    def _get_encoding_name(self, model: str) -> str:
        """Get encoding name for model."""
        # GPT-4 and GPT-3.5 models use cl100k_base
        if any(name in model.lower() for name in ["gpt-4", "gpt-3.5", "gpt-4o"]):
            return "cl100k_base"
        # GPT-2 models use gpt2
        elif "gpt-2" in model.lower():
            return "gpt2"
        # Default to cl100k_base for most modern models
        else:
            return "cl100k_base"

    def count_tokens(self, text: str, model: str) -> int:
        """
        Count tokens in text using tiktoken.
        
        Args:
            text: Text to count tokens for
            model: Model name for encoding
            
        Returns:
            Number of tokens
        """
        encoder = self._get_encoder(model)
        if encoder is None:
            return max(1, (len(text) + 3) // 4)
        return len(encoder.encode(text))

    def count_messages_tokens(self, messages: List[Dict[str, str]], model: str) -> int:
        """
        Count total tokens in messages.
        
        Args:
            messages: List of chat messages
            model: Model name for encoding
            
        Returns:
            Total number of tokens
        """
        total_tokens = 0

        for message in messages:
            # Format message as it would be sent to API
            role = message.get('role', 'user')
            content = message.get('content', '')
            formatted_message = f"{role}\n{content}"
            total_tokens += self.count_tokens(formatted_message, model)

        # Add overhead for message formatting
        total_tokens += len(messages) * 4  # Rough estimate for message overhead

        return total_tokens
