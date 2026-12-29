"""A recording as a file: what was said and when, without paying for silence.

    from django_cfg.modules.django_llm.features.transcribe.recording import (
        Options, Track, merge_tracks, plan_recording, transcribe_piece)

    options = Options(providers=("azure",), names=("Anna", "Acme"))     # private unless you say otherwise
    pieces = plan_recording("anna.ogg", options).pieces     # local: ffmpeg finds the speech
    done = [transcribe_piece("anna.ogg", piece, options, purpose="calls") for piece in pieces]   # one job each
    lines = merge_tracks([Track("Anna", 0.0, said_by_anna), Track("Ben", 4.2, said_by_ben)])

In a call with one track per person most of each track is silence. Silence is cut out before anything is sent, so the
price follows what was said and not how many people were there. Every time that comes back is on the file's own clock.

Store each ``TranscribedPiece`` under its ``key``: the same file, stretch and options give the same key, so a job that runs
twice finds the first answer and pays once. The key changes with the options and with the chain of models.

Needs the ``ffmpeg`` program. No queue and no table here: those belong to the project.
"""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
import tempfile
from dataclasses import asdict, dataclass, replace
from decimal import Decimal
from pathlib import Path
from typing import Any, Iterable, Optional, Sequence, Union

from .engines import Ask, make_ask
from .models import ChainEntry, Gap, Policy, Utterance, Word
from .runner import transcribe_range

#: Below this a sample is silence. Low on purpose: a quiet speaker who is sent costs a cent, one who is dropped is lost.
SILENCE_DB = -50
PAUSE_S = 0.4      # a place where a long talk may be cut
SILENCE_S = 1.5    # a pause that is not sent
PAD_S = 0.5        # kept on both sides of speech, so a second of quiet still parts two sentences
CLICK_S = 0.1      # shorter than any word
PIECE_S = 240.0    # providers give up after a minute of work; an hour of speech is some fifteen pieces
GRID_S = 0.01      # cuts lie on this grid, or their rounding would add up over a hundred of them
_VERSION = "1"

#: Fills holes in the time stamps (a muted microphone sends nothing) with silence, so that a sample's place is its time.
_CLOCK = "aresample=16000:async=1:first_pts=0,aformat=sample_fmts=s16:channel_layouts=mono"


class RecordingError(RuntimeError):
    """ffmpeg is missing or cannot read the file. ``code``: ``no_ffmpeg``, ``unreadable`` or ``too_slow``."""

    def __init__(self, code: str, message: str = ""):
        super().__init__(message or code)
        self.code = code


@dataclass(frozen=True)
class Options:
    """How a recording is asked for. Part of every piece's key."""

    #: Who may get the recording, by OpenRouter's name (``azure``, ``elevenlabs``). No default: people's voices go only where the
    #: project has decided. A model of the chain that none of them serves is skipped.
    providers: tuple[str, ...]
    #: ISO 639-1, when the whole track is in one language. Leave it out for mixed talk.
    language: str = ""
    #: Names and words to expect.
    names: tuple[str, ...] = ()
    #: Only endpoints that keep nothing and train on nothing.
    private: bool = True
    #: Speech models that give times; default: the task ``transcribe_timed``.
    models: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        if isinstance(self.providers, str) or not self.providers:
            raise ValueError('Name who may get the recording: Options(providers=("azure",))')

    def chain(self) -> tuple[ChainEntry, ...]:
        from ...catalog.tasks import get_task_models

        return tuple(ChainEntry(model, "stt", timed=True) for model in (self.models or get_task_models("transcribe_timed")))


@dataclass(frozen=True)
class Piece:
    """Stretches of speech that are sent together. ``spans``: ``(start, end)`` on the file's clock."""

    key: str
    spans: tuple[tuple[float, float], ...]

    @property
    def start_s(self) -> float:
        return self.spans[0][0]

    @property
    def end_s(self) -> float:
        return self.spans[-1][1]

    @property
    def speech_s(self) -> float:
        """What is sent, and paid for."""
        return round(sum(end - start for start, end in self.spans), 2)

    def as_dict(self) -> dict[str, Any]:
        return {"key": self.key, "spans": [list(span) for span in self.spans]}

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "Piece":
        return cls(data["key"], tuple((float(a), float(b)) for a, b in data["spans"]))


@dataclass(frozen=True)
class Recording:
    duration_s: float
    pieces: tuple[Piece, ...]

    @property
    def speech_s(self) -> float:
        return round(sum(piece.speech_s for piece in self.pieces), 2)


@dataclass(frozen=True)
class TranscribedPiece:
    """The answer for one piece, on the file's clock. ``as_dict`` is JSON."""

    key: str
    utterances: tuple[Utterance, ...]
    language: str
    models: tuple[str, ...]
    cost_usd: Decimal
    #: What nobody transcribed. ``gap.retryable``: a later run may; ``gap.code`` is safe to show, ``gap.detail`` is not.
    gaps: tuple[Gap, ...] = ()

    @property
    def text(self) -> str:
        return " ".join(one.text for one in self.utterances)

    def as_dict(self) -> dict[str, Any]:
        """For storing: without the provider's words about a gap, and without single words."""
        return {
            "key": self.key, "language": self.language, "models": list(self.models), "cost_usd": str(self.cost_usd),
            "utterances": [{"start_s": u.start_s, "end_s": u.end_s, "text": u.text} for u in self.utterances],
            "gaps": [{"start_s": g.start_s, "end_s": g.end_s, "reason": g.reason, "retryable": g.retryable, "cost_usd": str(g.cost_usd), "code": g.code}
                     for g in self.gaps],
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "TranscribedPiece":
        return cls(data["key"], tuple(Utterance(**one) for one in data["utterances"]), data["language"], tuple(data["models"]), Decimal(data["cost_usd"]),
                   tuple(Gap(**{**one, "cost_usd": Decimal(one["cost_usd"])}) for one in data["gaps"]))


@dataclass(frozen=True)
class Track:
    """One person's recording. ``offset_s``: when it began, on the clock of the call."""

    speaker: str
    offset_s: float
    utterances: Iterable[Utterance]


@dataclass(frozen=True)
class Line:
    speaker: str
    start_s: float
    end_s: float
    text: str


@dataclass(frozen=True)
class Clip:
    """A short recording that was held in memory. ``audio``: FLAC without the long silences; empty when nobody speaks or it is too long."""

    duration_s: float
    speech_s: float
    audio: bytes = b""


# -- planning: local, free ---------------------------------------------------------------

def plan_recording(path: Union[str, Path], options: Options, *, piece_s: float = PIECE_S, timeout_s: float = 600) -> Recording:
    """Find the speech and divide it. Nothing leaves the machine. A silent file has no pieces."""
    duration, quiet = _listen(path, timeout_s)
    spans = _speech(duration, quiet)
    print_ = _fingerprint(path, options)
    return Recording(duration, tuple(
        Piece(hashlib.sha256(f"{print_}{json.dumps(group)}".encode()).hexdigest(), tuple(group)) for group in _pack(spans, quiet, piece_s)
    ))


def read_clip(data: bytes, *, max_s: float, timeout_s: float = 10) -> Clip:
    """Listen to a short recording before it is paid for. Its length is measured: a browser's WebM does not name one.

    Send ``audio`` and not ``data``: then the provider hears, and bills, what was measured here. The file on disk goes with the block.
    """
    with tempfile.NamedTemporaryFile(prefix="django_cfg_clip_") as file:
        file.write(data)
        file.flush()
        duration, quiet = _listen(file.name, timeout_s)
        speech = round(duration - sum(end - start for start, end in quiet), 2)
        spans = _speech(duration, quiet)
        return Clip(duration, speech, _cut(file.name, spans, timeout_s) if spans and duration <= max_s else b"")


def _fingerprint(path: Union[str, Path], options: Options) -> str:
    with open(path, "rb") as stream:
        content = hashlib.file_digest(stream, "sha256").hexdigest()
    asked = {**asdict(options), "models": [entry.model for entry in options.chain()]}
    return json.dumps([_VERSION, content, asked], sort_keys=True)


def _listen(path: Union[str, Path], timeout_s: float) -> tuple[float, list[tuple[float, float]]]:
    """``(duration, silences)`` as ffmpeg hears them."""
    done = _ffmpeg(["-progress", "pipe:1", "-i", _source(path), "-map", "0:a:0", "-af", f"{_CLOCK},silencedetect=noise={SILENCE_DB}dB:d={PAUSE_S}", "-f", "null", "-"],
                   timeout_s, level="info")
    times = re.findall(rb"^out_time_us=(\d+)", done.stdout, re.M)
    if not times:
        raise RecordingError("unreadable")
    duration = _grid(int(times[-1]) / 1_000_000)
    quiet: list[tuple[float, float]] = []
    start: Optional[float] = None
    for name, value in re.findall(rb"silence_(start|end): (-?[\d.]+)", done.stderr):
        if name == b"start":
            start = max(0.0, float(value))
        elif start is not None:
            quiet.append((start, min(float(value), duration)))
            start = None
    if start is not None:  # older versions do not close the last one
        quiet.append((start, duration))
    return duration, quiet


def _speech(duration: float, quiet: Sequence[tuple[float, float]]) -> list[tuple[float, float]]:
    """What lies between the long silences, with its padding."""
    spans, at = [], 0.0
    for start, end in [*(one for one in quiet if one[1] - one[0] >= SILENCE_S), (duration, duration)]:
        if start - at >= CLICK_S:
            spans.append((_grid(max(0.0, at - PAD_S)), _grid(min(duration, start + PAD_S))))
        at = end
    return spans


def _pack(spans: Sequence[tuple[float, float]], quiet: Sequence[tuple[float, float]], piece_s: float) -> list[list[tuple[float, float]]]:
    """Fill each piece up to ``piece_s``; a longer talk is cut in a pause, and only without one in the middle of a word."""
    short: list[tuple[float, float]] = []
    pauses = [(start + end) / 2 for start, end in quiet]
    for start, end in spans:
        while end - start > piece_s:
            cut = _grid(max((p for p in pauses if start + piece_s / 2 <= p <= start + piece_s), default=start + piece_s))
            short.append((start, cut))
            start = cut
        short.append((start, end))
    groups: list[list[tuple[float, float]]] = []
    room = 0.0
    for span in short:
        length = span[1] - span[0]
        if not groups or length > room:
            groups.append([])
            room = piece_s
        groups[-1].append(span)
        room -= length
    return groups


# -- asking: one piece, one job ----------------------------------------------------------

def transcribe_piece(path: Union[str, Path], piece: Piece, options: Options, *, purpose: Optional[str] = None, ask: Optional[Ask] = None,
                     policy: Policy = Policy(rounds=3)) -> TranscribedPiece:
    """Ask for one piece. Waits between its attempts, so call it from a worker.

    What no model took is a gap in the answer. ``Fatal`` (no key, no credit) and the budget's errors are raised: nothing was
    transcribed, and the job may run again. ``ask`` replaces the network in a test.
    """
    if ask is None:
        from ...tasks.methods import _openrouter_call

        ask = make_ask(_openrouter_call(purpose), audio_format="flac", private=options.private, language=options.language, names=options.names,
                       providers=options.providers)
    result = transcribe_range(0.0, piece.speech_s, lambda offset, seconds: _cut(path, _part(piece.spans, offset, offset + seconds)), ask, options.chain(), policy=policy)
    said: list[Utterance] = []
    for segment in result.segments:
        # A model that gave no times still gave words: they stand for the whole stretch.
        for one in segment.utterances or ((Utterance(segment.start_s, segment.end_s, segment.text),) if segment.text else ()):
            said += _place(one, piece.spans)
    gaps = tuple(replace(gap, start_s=_on_file(gap.start_s, piece.spans), end_s=_on_file(gap.end_s, piece.spans, end=True)) for gap in result.gaps)
    return TranscribedPiece(piece.key, tuple(sorted(said, key=lambda one: one.start_s)), result.language or options.language, tuple(result.models), result.cost_usd, gaps)


def _part(spans: Sequence[tuple[float, float]], start: float, end: float) -> list[tuple[float, float]]:
    """The stretches of the file behind ``start..end`` of what was sent."""
    out, at = [], 0.0
    for a, b in spans:
        left, right = max(start, at), min(end, at + b - a)
        if right - left >= GRID_S / 2:
            out.append((_grid(a + left - at), _grid(a + right - at)))
        at += b - a
    return out


def _on_file(seconds: float, spans: Sequence[tuple[float, float]], *, end: bool = False) -> float:
    """A time in what was sent, on the file's clock. On a seam an end belongs to the stretch before it."""
    at = 0.0
    for a, b in spans:
        length = b - a
        if seconds < at + length - 1e-6 or (end and seconds <= at + length + 1e-6):
            return round(a + max(0.0, seconds - at), 2)
        at += length
    return spans[-1][1]


def _place(one: Utterance, spans: Sequence[tuple[float, float]]) -> list[Utterance]:
    """An utterance on the file's clock. One that runs over a silence that was cut out is divided there, if its words have times:
    else an answer from the other side of the silence would stand after it."""
    def where(seconds: float) -> int:
        at = 0.0
        for i, (a, b) in enumerate(spans):
            at += b - a
            if seconds < at:
                return i
        return len(spans) - 1

    groups: dict[int, list[Word]] = {}
    for word in one.words:
        groups.setdefault(where((word.start_s + word.end_s) / 2), []).append(word)
    if len(groups) < 2:
        return [Utterance(_on_file(one.start_s, spans), max(_on_file(one.end_s, spans, end=True), _on_file(one.start_s, spans)), one.text)]
    return [Utterance(_on_file(words[0].start_s, spans), _on_file(words[-1].end_s, spans, end=True), " ".join(word.text for word in words)) for _, words in sorted(groups.items())]


# -- one dialogue out of many tracks -----------------------------------------------------

def merge_tracks(tracks: Iterable[Track], *, pause_s: float = 2.0) -> list[Line]:
    """One dialogue on the clock of the call. What one person says without a longer pause, and without being answered, is one line."""
    said = sorted(((track.offset_s + one.start_s, track.offset_s + one.end_s, track.speaker, one.text) for track in tracks for one in track.utterances), key=lambda one: one[:3])
    lines: list[Line] = []
    for start, end, speaker, text in said:
        last = lines[-1] if lines else None
        if last and last.speaker == speaker and start - last.end_s <= pause_s:
            lines[-1] = replace(last, end_s=round(max(end, last.end_s), 2), text=f"{last.text} {text}")
        else:
            lines.append(Line(speaker, round(start, 2), round(end, 2), text))
    return lines


# -- ffmpeg ------------------------------------------------------------------------------

def _grid(seconds: float) -> float:
    return round(round(seconds / GRID_S) * GRID_S, 2)


def _source(path: Union[str, Path]) -> str:
    return "file:" + str(path)  # a name is never an option or an address


def _cut(path: Union[str, Path], spans: Sequence[tuple[float, float]], timeout_s: float = 300) -> bytes:
    """These stretches, one after the other, as FLAC: lossless, about a megabyte a minute, and in every ffmpeg."""
    first, last = spans[0][0], spans[-1][1]
    # Half a sample frame of tolerance: a cut on the grid must not fall on either side by a rounding of the time.
    wanted = "+".join(f"gte(t,{a - first - 0.004:.3f})*lt(t,{b - first - 0.004:.3f})" for a, b in spans)
    chain = f"{_CLOCK},asetnsamples=n={int(16000 * GRID_S)}:p=0,aselect='{wanted}',asetpts=N/SR/TB"
    done = _ffmpeg(["-ss", f"{first:.2f}", "-t", f"{last - first + 0.1:.2f}", "-i", _source(path), "-map", "0:a:0", "-af", chain, "-f", "flac", "pipe:1"], timeout_s)
    if not done.stdout:
        raise RecordingError("unreadable")
    return done.stdout


def _ffmpeg(args: list[str], timeout_s: float, level: str = "error") -> "subprocess.CompletedProcess[bytes]":
    try:
        # Only local files: a crafted playlist must not make this machine fetch something.
        done = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-nostats", "-v", level, "-protocol_whitelist", "file,pipe", *args], capture_output=True, timeout=timeout_s, check=False)
    except FileNotFoundError:
        raise RecordingError("no_ffmpeg", "the program ffmpeg is not installed here") from None
    except subprocess.TimeoutExpired:
        raise RecordingError("too_slow", f"ffmpeg did not finish in {timeout_s:g} s") from None
    if done.returncode:
        raise RecordingError("unreadable", f"ffmpeg cannot read the recording (exit {done.returncode})")
    return done
