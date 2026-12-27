"""Does Google One Tap reach Django on each site? Asked from outside, as the page does it. For ``oauth_check --one-tap``."""

from __future__ import annotations

from dataclasses import dataclass
from importlib.metadata import version

import httpx

from django_cfg.core import egress

PATH = "/cfg/accounts/oauth/google/one-tap/"


@dataclass(frozen=True)
class Answer:
    ok: bool | None  # None: not decided, a person looks
    detail: str


def ask(origin: str, client_id: str, transport: httpx.BaseTransport | None = None) -> Answer:
    """Both paths of one site. Starts one attempt that expires by itself; signs nobody in."""
    headers = {"Origin": origin, "X-CFG-One-Tap": "1", "Accept": "application/json", "User-Agent": f"django-cfg-oauth-check/{version('django-cfg')}"}
    options = {"transport": transport} if transport is not None else egress.httpx_kwargs(origin)
    try:
        # No redirect is followed: the page's own call would not reach Django either.
        with httpx.Client(timeout=10, follow_redirects=False, headers=headers, **options) as client:
            for name, wanted in (("challenge/", 200), ("exchange/", 400)):
                answer = client.post(origin + PATH + name, json={})
                found = _read(answer, name, wanted, client_id)
                if found is not None:
                    return found
    except httpx.HTTPError as exc:
        return Answer(False, f"no answer ({type(exc).__name__})")
    return Answer(True, "both paths reach Django, with this client id")


def _read(answer: httpx.Response, name: str, wanted: int, client_id: str) -> Answer | None:
    if answer.headers.get("cf-mitigated") == "challenge":
        return Answer(None, "the edge shows a challenge to scripts: not asked further, look with a browser")
    if answer.status_code == 429:
        return Answer(None, "too many requests just now: ask again in a minute")
    try:
        body = answer.json()
    except ValueError:
        body = None
    if not isinstance(body, dict) or answer.is_redirect:
        return Answer(False, f"{PATH}{name} answers {answer.status_code} and not Django: route the two one-tap paths of this host to Django")
    error = body.get("error")
    if error == "origin_not_allowed":
        return Answer(False, "Django does not know this address: declare it as a site, and let the proxy pass the host and https on")
    if error == "oauth_disabled":
        return Answer(False, "the running server has One Tap off")
    if answer.status_code != wanted:
        return Answer(False, f"{PATH}{name} answers {answer.status_code} {error or ''}".rstrip())
    if name == "challenge/" and body.get("client_id") != client_id:
        return Answer(False, "the running server uses another client id than this configuration")
    return None
