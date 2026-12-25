"""Reading a finished video without trusting its size."""

from __future__ import annotations

import httpx


async def read_at_most(client: httpx.AsyncClient, url: str, headers: dict[str, str], limit: int) -> tuple[httpx.Response, bytes | None]:
    """GET ``url``: the answer and its body, ``None`` once the body passes ``limit``. The rest is not read, so it never fills the memory."""
    async with client.stream("GET", url, headers=headers) as response:
        if not response.is_success:
            await response.aread()  # the caller quotes the provider's message
            return response, b""
        parts, size = [], 0
        async for chunk in response.aiter_bytes():
            size += len(chunk)
            if size > limit:
                return response, None
            parts.append(chunk)
        return response, b"".join(parts)
