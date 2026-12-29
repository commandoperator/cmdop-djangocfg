"""Dictation that finds the language by itself: one recording in, its text and its language out.

    urls(service, ..., dictation=True)                         # or dictation=Dictation(user_day=100)
    chat = ChatConfig(dictation=True)                          # the ready chat

The browser asks until the same language was confirmed a few times (`sure`), and listens by itself from then on. The provider is paid, so everything
that can be refused is refused before it: the type, the size, the length, silence, the shares. The chat's own connection is used (`ChatPolicy.provider`,
OpenRouter only), without one the project's OpenRouter key, and only endpoints that keep nothing. Neither the sound nor the text is stored or logged. The models: the task `dictate` (`catalog/tasks.py`).
"""

from __future__ import annotations

import logging
import time
from contextlib import nullcontext
from dataclasses import dataclass
from typing import Any, Optional

from django.core.cache import cache

from django_cfg.modules.django_llm import money
from django_cfg.modules.django_llm._integration import get_api_keys
from django_cfg.modules.django_llm.agent.chat import answering
from django_cfg.modules.django_llm.agent.chat.actor import ChatActor, as_actor, legacy_pk
from django_cfg.modules.django_llm.agent.chat.attachments.sniff import sniff
from django_cfg.modules.django_llm.agent.chat.errors import DictationRefused, QuotaExceeded, ServiceUnavailable, SignInRequired
from django_cfg.modules.django_llm.agent.chat.service import CHAT_PURPOSE, VISITOR_PURPOSE, ChatService
from django_cfg.modules.django_llm.agent.runtime.model_builder import connection_client
from django_cfg.modules.django_llm.catalog.tasks import get_task_models
from django_cfg.modules.django_llm.core.errors import LLMBudgetError
from django_cfg.modules.django_llm.features.transcribe.engines import make_ask
from django_cfg.modules.django_llm.features.transcribe.errors import Fatal, TranscribeError
from django_cfg.modules.django_llm.features.transcribe.languages import may_be_written, two_letters
from django_cfg.modules.django_llm.features.transcribe.models import Answer, ChainEntry
from django_cfg.modules.django_llm.features.transcribe.recording import Clip, RecordingError, read_clip
from django_cfg.modules.django_llm.governance import current_purpose

logger = logging.getLogger("django_cfg.modules.django_llm.chat")

#: From this probability on an answer counts as a confirmation of the language. Chosen, not measured.
SURE_FROM = 0.8
#: Shorter speech is a word or two: too little to know a language by.
SURE_SPEECH_S = 1.5
#: A provider that names the language without a probability is believed from this much speech on; the browser asks for several such answers.
UNSCORED_SPEECH_S = 3.0

MAX_BYTES = 10 * 1024 * 1024
#: Without ffmpeg nobody knows the length. A minute of a browser's compressed sound is about 1 MB, so more than this is no minute.
UNMEASURED_BYTES = 2 * 1024 * 1024
#: The fields around the file.
FORM_BYTES = 64 * 1024
#: A recorder that stops at the limit ends a little after it.
GRACE_S = 2.0
#: One model gets this long, and no other is begun after `PATIENCE_S`: proxies often give up after a minute.
TIMEOUT_S = 25.0
PATIENCE_S = 30.0

_TYPES = ("audio/webm", "audio/mp4", "audio/ogg", "audio/wav")
#: What the first bytes say -> the provider's name for it. A playlist or a script never gets as far as ffmpeg.
_FORMATS = {"video/webm": "webm", "audio/mp4": "m4a", "video/mp4": "m4a", "audio/ogg": "ogg", "audio/wav": "wav"}
_NOTE = ":dictation"  # in `answering`, beside the kinds; no kind can have this name
_MINUTE, _DAY = 60, 86400


@dataclass(frozen=True)
class _Share:
    """One counter in the cache: at most `limit` in the running minute or UTC day."""

    who: str
    limit: int
    window: int

    @property
    def key(self) -> str:
        return f"cfg_chat:dictation:{self.window}:{int(time.time() // self.window)}:{self.who}"

    def refuse(self) -> None:
        raise QuotaExceeded("dictation", retry_after=self.window - int(time.time() % self.window))

    def check(self) -> None:
        if int(cache.get(self.key) or 0) >= self.limit:
            self.refuse()

    def take(self) -> None:
        key = self.key
        cache.add(key, 0, 2 * self.window)
        try:
            used = cache.incr(key)
        except ValueError:  # it expired in between
            cache.set(key, 1, 2 * self.window)
            used = 1
        if used > self.limit:
            self.give_back(key)
            self.refuse()

    def give_back(self, key: str) -> None:
        try:
            cache.decr(key)
        except Exception:  # noqa: BLE001 - the person loses one of the day; the answer must not
            logger.warning("chat: a share of dictation could not be given back")


@dataclass(frozen=True)
class Dictation:
    """The numbers of a mount. `models`: empty = the task `dictate`."""

    models: tuple[str, ...] = ()
    max_seconds: int = 60
    person_minute: int = 5
    visitor_day: int = 6
    user_day: int = 40
    address_minute: int = 15
    address_day: int = 60

    def works(self, service: ChatService, *, visitor: bool) -> bool:
        """For `status/`: is there a key, money and a provider that did not refuse the account a moment ago?"""
        try:
            self._ensure(service, visitor)
        except ServiceUnavailable:
            return False
        return not answering.cannot(_NOTE, visitor)

    def check_length(self, content_length: Any) -> None:
        if str(content_length or "").isdigit() and int(content_length) > MAX_BYTES + FORM_BYTES:
            raise DictationRefused("too_large")

    def write_down(self, service: ChatService, who: Any, upload: Any, *, language: str = "") -> dict[str, Any]:
        """`{"text", "language", "sure"}`, or a chat error. `language` is an ISO 639-1 code or empty."""
        actor = as_actor(who)
        visitor = actor is not None and actor.is_visitor
        person_day, others = self._shares(who, actor)
        purpose = self._ensure(service, visitor)
        for share in (person_day, *others):
            _counting(share.check)
        data, fmt = _read(upload)
        clip = self._listen(data, fmt)
        if clip is not None:
            data, fmt = clip.audio, "flac"

        day_key = person_day.key
        _counting(person_day.take)
        written = False
        try:
            for share in others:
                _counting(share.take)
            answer = self._ask(service.policy.provider, purpose, visitor, data, fmt, language, measured=clip is not None)
            written = bool(answer.text)
        finally:
            # The day is counted for what was written down. The minute and the address stay counted, or noise could be sent, and paid for, without end.
            if not written:
                person_day.give_back(day_key)
        if not written:
            raise DictationRefused("no_speech")
        if language:  # chosen by the person: nothing was guessed
            return {"text": answer.text, "language": language, "sure": True}
        found = two_letters(answer.language) or None
        speech_s = clip.speech_s if clip is not None else answer.seconds
        enough = speech_s >= UNSCORED_SPEECH_S if answer.confidence is None else speech_s >= SURE_SPEECH_S and answer.confidence >= SURE_FROM
        sure = bool(found) and enough and may_be_written(answer.text, found)
        return {"text": answer.text, "language": found, "sure": sure}

    def _shares(self, who: Any, actor: Optional[ChatActor]) -> tuple[_Share, list[_Share]]:
        """The person's day, and the other counters. Without a known address the address's limits hold for the person."""
        if actor is None:
            person = f"host:{legacy_pk(who)}" if legacy_pk(who) is not None else ""
        else:
            person = f"user:{actor.user.pk}" if actor.is_user else actor.visitor and f"visitor:{actor.visitor}"
        if not person:
            raise SignInRequired()
        address = f"ip:{actor.ip_key}" if actor is not None and actor.ip_key else f"ip-of:{person}"
        day = self.visitor_day if actor is not None and actor.is_visitor else self.user_day
        return _Share(person, day, _DAY), [_Share(address, self.address_day, _DAY), _Share(person, self.person_minute, _MINUTE), _Share(address, self.address_minute, _MINUTE)]

    def _ensure(self, service: ChatService, visitor: bool) -> str:
        """The purpose the call is booked to: below the chat's, so the chat's pause and daily budget hold for it too."""
        purpose = (VISITOR_PURPOSE if visitor else CHAT_PURPOSE) + ".dictation"
        service.ensure_available(purpose)
        policy = service.policy
        if policy.provider is None:
            if not get_api_keys()["openrouter"]:
                raise ServiceUnavailable()
        elif policy.provider.name != "openrouter" or policy.spend is not None:  # no speech there; or money that this call would not be booked to
            raise ServiceUnavailable()
        return current_purpose(default=purpose)

    def _listen(self, data: bytes, fmt: str) -> Optional[Clip]:
        """Refuse what is too long or silent. None where ffmpeg is missing: then the size stands for the length and the provider judges the rest."""
        try:
            clip = read_clip(data, max_s=self.max_seconds + GRACE_S)
        except RecordingError as err:
            if err.code != "no_ffmpeg":
                # A minute is read in a fraction of a second: a file that keeps ffmpeg busy for ten is far longer.
                raise DictationRefused("too_long" if err.code == "too_slow" else "unreadable") from None
            if fmt != "wav" and len(data) > UNMEASURED_BYTES:
                raise DictationRefused("too_long") from None
            return None
        if clip.duration_s > self.max_seconds + GRACE_S:
            raise DictationRefused("too_long")
        if not clip.audio:
            raise DictationRefused("no_speech")
        return clip

    def _ask(self, provider: Any, purpose: str, visitor: bool, audio: bytes, fmt: str, language: str, *, measured: bool) -> Answer:
        """The first model that answers. Logs the model and a code, never what was said nor the provider's words."""
        from django_cfg.modules.django_llm.tasks import methods

        # No likely languages are sent along: OpenRouter takes `secondary_language_codes` only beside a `language`, else it answers 400 (measured 2026-12-29).
        options = {"elevenlabs": {"tag_audio_events": False}}
        started, unreadable = time.monotonic(), False
        try:
            with nullcontext() if provider is None else connection_client(provider) as client:
                ask = make_ask(methods._openrouter_call(purpose, timeout_s=TIMEOUT_S, client=client), audio_format=fmt, private=True, language=language, options=options)
                for model in self.models or get_task_models("dictate"):
                    if time.monotonic() - started > PATIENCE_S:
                        break
                    try:
                        answer = ask(ChainEntry(model, "stt", detect=True), audio, "")
                    except Fatal:
                        answering.learn(_NOTE, visitor, works=False)
                        raise
                    except TranscribeError as err:
                        logger.warning("chat: dictation: %s did not answer (%s)", model, err.code)
                        unreadable = unreadable or getattr(err.__cause__, "status", 0) in (400, 415, 422)
                        continue
                    answering.learn(_NOTE, visitor, works=True)
                    money.works(model)
                    return answer
        except (Fatal, LLMBudgetError, ValueError) as err:  # no key, no credit, a budget spent since the check, a chain that is not valid
            logger.warning("chat: dictation is not available (%s)", getattr(err, "code", type(err).__name__))
            raise ServiceUnavailable() from None
        if unreadable and not measured:
            raise DictationRefused("unreadable")
        raise ServiceUnavailable()


def _read(upload: Any) -> tuple[bytes, str]:
    if upload.size > MAX_BYTES:
        raise DictationRefused("too_large")
    if (upload.content_type or "").split(";")[0].strip().lower() not in _TYPES:
        raise DictationRefused("unreadable")
    data = upload.read()
    fmt = _FORMATS.get((sniff(data) or ("",))[0])
    if fmt is None:
        raise DictationRefused("unreadable")
    return data, fmt


def _counting(step: Any) -> None:
    """Without the cache nobody counts, and what nobody counts is not paid for."""
    try:
        step()
    except QuotaExceeded:
        raise
    except Exception:  # noqa: BLE001
        logger.warning("chat: dictation cannot be counted, so it is refused", exc_info=True)
        raise ServiceUnavailable() from None


__all__ = ["Dictation", "SURE_FROM", "SURE_SPEECH_S"]
