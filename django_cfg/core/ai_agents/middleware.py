"""Policy headers on every response, and the optional refusal for identified agents.

Listed right after CorsMiddleware: a 403 for an identified agent still carries
CORS headers and passes NoIndexMiddleware (outer), which merges its ``noindex``
into the ``X-Robots-Tag`` set here. The builder adds it only in deny mode.
"""

from __future__ import annotations

import html
from typing import Callable

from django.http import HttpRequest, HttpResponse, JsonResponse

from .policy import (
    apply_headers,
    get_policy,
    identified_agent,
    is_exempt,
    notice_sentence_text,
    resolve_policy_url,
    site_url_for,
)


def refusal_response(request: HttpRequest, notice: str, policy_url: str | None) -> HttpResponse:
    """403 with the plain sentence: JSON for API callers, a minimal page for browsers."""
    sentence = notice_sentence_text(notice, policy_url)
    if "text/html" in request.META.get("HTTP_ACCEPT", ""):
        see = ""
        if policy_url:
            url = html.escape(policy_url)
            see = f' See <a href="{url}">{url}</a>'
        body = (
            '<!doctype html><html lang="en"><head><meta charset="utf-8">'
            '<meta name="robots" content="noindex, noai, noimageai">'
            "<title>Automated access not permitted</title></head>"
            f"<body><p>{html.escape(notice)}{see}</p></body></html>"
        )
        return HttpResponse(body, status=403, content_type="text/html; charset=utf-8")
    return JsonResponse({"detail": sentence, "policy_url": policy_url}, status=403)


class AIAgentPolicyMiddleware:
    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]):
        self.get_response = get_response

    def __call__(self, request: HttpRequest) -> HttpResponse:
        policy = get_policy()
        if not policy.denies:
            return self.get_response(request)
        policy_url = resolve_policy_url(policy, site_url_for(request))
        if (
            policy.mode == "deny"
            and policy.refuse_identified
            and not is_exempt(request.path, policy)
            and identified_agent(request, policy)
        ):
            response = refusal_response(request, policy.notice_text(), policy_url)
        else:
            response = self.get_response(request)
        apply_headers(response, policy_url, commercial=policy.mode == "protect-commercial")
        return response
