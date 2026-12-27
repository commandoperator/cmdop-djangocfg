"""A synchronous Bot API client over aiogram.

aiogram is asyncio-only and the callers are not: the queue worker, a management command, a forked RQ job. One daemon
thread per process runs an event loop, so the HTTPS connection is reused between messages and a caller inside another
event loop works too. A forked child starts its own loop (threads do not survive a fork).

aiogram is imported on the first call, never with django_cfg: it costs about 0.7 s and 120 MB, and most processes never
send a message.
"""

from __future__ import annotations

import asyncio
import atexit
import logging
import os
import re
import threading
from collections.abc import Awaitable, Callable
from typing import TYPE_CHECKING, Any, BinaryIO, NamedTuple

if TYPE_CHECKING:
    from aiogram import Bot

logger = logging.getLogger("django_cfg.telegram.client")

API_BASE = "https://api.telegram.org"
SEND_TIMEOUT_S = 30
UPLOAD_TIMEOUT_S = 120
_TOKEN = re.compile(r"\d+:\S+")


class Upload(NamedTuple):
    """File content read into memory, so a retry sends it again and the caller may close the file."""

    data: bytes
    filename: str


def read_upload(value: str | bytes | BinaryIO, default_name: str) -> str | Upload:
    """A ``str`` is a URL or a Telegram file id and stays as it is; bytes and open files become an ``Upload``."""
    if isinstance(value, str):
        return value
    if isinstance(value, (bytes, bytearray)):
        return Upload(bytes(value), default_name)
    data = value.read()
    name = getattr(value, "name", None)
    return Upload(
        data.encode() if isinstance(data, str) else data,
        (os.path.basename(name) if isinstance(name, str) else "") or default_name,
    )


class _Runtime:
    """The event loop thread of this process and the bots that live on it."""

    def __init__(self) -> None:
        self._loop = asyncio.new_event_loop()
        self._bots: dict[tuple[str, str | None], Bot] = {}
        threading.Thread(target=self._loop.run_forever, daemon=True, name="TelegramClientLoop").start()

    def run(self, token: str, proxy: str | None, call: Callable[[Bot], Awaitable[Any]]) -> Any:
        async def go() -> Any:
            key = (token, proxy)
            if key not in self._bots:
                self._bots[key] = _new_bot(token, proxy)
            return await call(self._bots[key])

        return asyncio.run_coroutine_threadsafe(go(), self._loop).result()

    def close(self) -> None:
        async def go() -> None:
            await asyncio.gather(*(bot.session.close() for bot in self._bots.values()), return_exceptions=True)

        try:
            asyncio.run_coroutine_threadsafe(go(), self._loop).result(timeout=2)
        except Exception as exc:  # noqa: BLE001 - the process is exiting
            logger.debug("Telegram client did not close cleanly: %s", type(exc).__name__)


def _new_bot(token: str, proxy: str | None) -> Bot:
    from aiogram import Bot
    from aiogram.client.session.aiohttp import AiohttpSession
    from aiogram.client.telegram import TelegramAPIServer
    from aiohttp import ClientSession, TCPConnector

    class Session(AiohttpSession):
        async def create_session(self) -> ClientSession:
            # aiogram's own `proxy=` needs aiohttp-socks and refuses an https:// proxy; aiohttp takes both.
            if self._session is None or self._session.closed:
                self._session = ClientSession(connector=TCPConnector(**self._connector_init), proxy=proxy)
                self._should_reset_connector = False
            return self._session

    return Bot(token, session=Session(api=TelegramAPIServer.from_base(API_BASE)))


_runtime: _Runtime | None = None
_runtime_lock = threading.Lock()
_parents: list[_Runtime] = []


def _get_runtime() -> _Runtime:
    global _runtime
    with _runtime_lock:
        if _runtime is None:
            _runtime = _Runtime()
        return _runtime


def _after_fork() -> None:
    global _runtime, _runtime_lock
    if _runtime is not None:
        _parents.append(_runtime)  # kept alive: collecting it would touch sockets the parent still uses
    _runtime = None
    _runtime_lock = threading.Lock()


os.register_at_fork(after_in_child=_after_fork)


@atexit.register
def _close() -> None:
    if _runtime is not None:
        _runtime.close()


class TelegramClient:
    """Blocking Bot API calls for one token. Errors are aiogram's; their text never holds the token."""

    def __init__(self, token: str) -> None:
        if not isinstance(token, str) or not _TOKEN.fullmatch(token):
            raise ValueError("a bot token looks like 123456:ABC...")
        self._token = token

    def call(self, func: Callable[[Bot], Awaitable[Any]]) -> Any:
        """Run any aiogram method: ``client.call(lambda bot: bot.get_chat(chat_id))``."""
        from django_cfg.core import egress

        return _get_runtime().run(self._token, egress.telegram_proxy(), func)

    def send_message(
        self,
        chat_id: int | str,
        text: str,
        parse_mode: str | None = None,
        disable_notification: bool | None = None,
        reply_to_message_id: int | None = None,
        disable_web_page_preview: bool = False,
    ) -> Any:
        def send(bot: Bot) -> Awaitable[Any]:
            from aiogram.types import LinkPreviewOptions, ReplyParameters

            reply = ReplyParameters(message_id=reply_to_message_id) if reply_to_message_id else None
            return bot.send_message(
                chat_id, text, parse_mode=parse_mode, disable_notification=disable_notification,
                reply_parameters=reply, request_timeout=SEND_TIMEOUT_S,
                link_preview_options=LinkPreviewOptions(is_disabled=True) if disable_web_page_preview else None,
            )

        return self.call(send)

    def delete_message(self, chat_id: int | str, message_id: int) -> Any:
        return self.call(lambda bot: bot.delete_message(chat_id, message_id, request_timeout=SEND_TIMEOUT_S))

    def send_photo(
        self, chat_id: int | str, photo: str | bytes | BinaryIO | Upload, caption: str | None = None, parse_mode: str | None = None,
        disable_notification: bool | None = None,
    ) -> Any:
        file = _input_file(photo, "photo.jpg")
        return self.call(lambda bot: bot.send_photo(
            chat_id, file(), caption=caption, parse_mode=parse_mode, disable_notification=disable_notification, request_timeout=UPLOAD_TIMEOUT_S))

    def send_document(
        self, chat_id: int | str, document: str | bytes | BinaryIO | Upload, caption: str | None = None, parse_mode: str | None = None,
        disable_notification: bool | None = None,
    ) -> Any:
        file = _input_file(document, "document")
        return self.call(lambda bot: bot.send_document(
            chat_id, file(), caption=caption, parse_mode=parse_mode, disable_notification=disable_notification, request_timeout=UPLOAD_TIMEOUT_S))

    def get_me(self) -> Any:
        return self.call(lambda bot: bot.get_me(request_timeout=SEND_TIMEOUT_S))

    def get_updates(self, limit: int = 100, offset: int = 0) -> Any:
        return self.call(lambda bot: bot.get_updates(limit=limit, offset=offset, request_timeout=SEND_TIMEOUT_S))


def _input_file(value: Any, default_name: str) -> Callable[[], Any]:
    source = value if isinstance(value, Upload) else read_upload(value, default_name)

    def build() -> Any:
        if isinstance(source, str):
            return source
        from aiogram.types import BufferedInputFile

        return BufferedInputFile(source.data, filename=source.filename)

    return build


__all__ = ["TelegramClient", "Upload", "read_upload"]
