"""How one entry of the chain is asked. Transport is injected: ``call(path, payload)``
returns the decoded JSON body, or raises an exception carrying ``.status`` (int)."""

from __future__ import annotations

import base64
from typing import Any, Callable, Mapping, Sequence

from .classify import parse_chat, parse_stt, status_to_error
from .errors import TranscribeError
from .models import Answer, ChainEntry
from ...core.errors import LLMBudgetError

Call = Callable[[str, dict], Any]
#: ``ask(entry, audio, context) -> Answer``; raises a ``TranscribeError``.
Ask = Callable[[ChainEntry, bytes, str], Answer]

INSTRUCTION = """Transcribe this audio exactly as spoken, in the language spoken.
- Leave out only sounds that are not speech. Write [inaudible] where words cannot be made out; never guess them.
- Start a new paragraph when the speaker or the subject changes. No speaker labels, no timestamps, no headings, no markdown, no remarks of your own.
- Output format: the first line is the ISO 639-1 code of the main spoken language (for example en, ru, de, es). Then one empty line. Then the transcript.
- If nothing is spoken, output only one line: none"""

MAX_TOKENS = 16000

#: Models that take a list of expected words (``keyterms``); every other one answers 400 to it.
#: OpenRouter's list of speech models, 2026-12-28.
TAKES_NAMES = ("microsoft/mai-transcribe-2", "elevenlabs/scribe-")
MAX_NAMES = 200

#: Provider options that switch speaker labels on, by model prefix (OpenRouter: ``provider.options.<slug>``).
#: Measured 2026-11-12 on 8 minutes of a two-voice Russian call: microsoft/mai-transcribe-2 returned two
#: speakers, 50 segments, $0.10 per audio hour, in 3 s; x-ai/grok-stt-1.0 returned one unlabelled segment.
DIARIZATION: dict[str, dict] = {
    "microsoft/": {"azure": {"diarization": {"enabled": True}}},
}


def make_ask(call: Call, *, audio_format: str = "mp3", instruction: str = INSTRUCTION,
             max_tokens: int = MAX_TOKENS, private: bool = False, language: str = "", names: Sequence[str] = (),
             providers: Sequence[str] = (), options: Mapping[str, Mapping[str, Any]] | None = None) -> Ask:
    """The default ``ask``: ``chat`` entries go to ``/chat/completions`` with an
    ``input_audio`` part; ``stt`` entries to ``/audio/transcriptions``.

    The ``stt`` payload follows OpenRouter's documented shape (``input_audio`` with
    base64 ``data`` and ``format``); whether a given gateway exposes the route is
    something to probe, not assume.

    ``private``: only endpoints that keep nothing and train on nothing are asked; a model without one is skipped.
    ``providers``: OpenRouter's names of the companies that may get the audio (``azure``); no other one is asked, also not as a fallback.
    ``language``: an ISO 639-1 code for ``stt`` entries, when it is known; leave it out for mixed talk.
    ``options``: settings of single companies for ``stt`` entries, ``{"elevenlabs": {"secondary_language_codes": ["ru"]}}``; the router hands each only its own.
    ``names``: words to expect (people, products), for the models that take them. A provider may charge for them.
    """
    terms = list(dict.fromkeys(name.strip()[:100] for name in names if name.strip()))[:MAX_NAMES]
    routing: dict[str, Any] = {"zdr": True, "data_collection": "deny"} if private else {}
    if providers:
        routing["only"] = list(providers)

    def ask(entry: ChainEntry, audio: bytes, context: str = "") -> Answer:
        data = base64.b64encode(audio).decode()
        try:
            if entry.engine == "stt":
                body: dict = {"model": entry.model, "input_audio": {"data": data, "format": audio_format}}
                labels = next((o for prefix, o in DIARIZATION.items() if entry.model.startswith(prefix)), None)
                asked = {**(options or {}), **(labels if entry.diarize and labels else {})}
                if asked:
                    body["provider"] = {"options": asked}
                if entry.detect or (entry.diarize and labels):
                    body["response_format"] = "verbose_json"
                if entry.timed:
                    body["response_format"] = "verbose_json"
                    body["timestamp_granularities"] = ["segment", "word"]
                if language:
                    body["language"] = language
                if terms and entry.model.startswith(TAKES_NAMES):
                    body["keyterms"] = terms
                if routing:
                    body["provider"] = {**body.get("provider", {}), **routing}
                return parse_stt(entry.model, call("/audio/transcriptions", body))
            text = instruction
            if context:
                text += (f'\n- This audio continues a talk whose text so far ends: "{context}". '
                         "Transcribe only the new audio; do not repeat those words.")
            content = [{"type": "text", "text": text},
                       {"type": "input_audio", "input_audio": {"data": data, "format": audio_format}}]
            body = {"model": entry.model, "messages": [{"role": "user", "content": content}],
                    "max_tokens": max_tokens, "temperature": 0, "usage": {"include": True}}
            resp = call("/chat/completions", {**body, "provider": routing} if routing else body)
            return parse_chat(entry.model, resp)
        except (TranscribeError, LLMBudgetError):
            raise  # a paused purpose is not a model failure: no next model, no gap
        except Exception as exc:  # a transport failure: classify by status
            status = getattr(exc, "status", None)
            if not isinstance(status, int):
                status = 0
            if status == 0 and isinstance(exc, (OSError, TimeoutError)):
                status = 599  # network: treated as transient
            raise status_to_error(entry.model, status, str(exc)) from exc

    return ask
