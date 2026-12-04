"""robots.txt, /.well-known/tdmrep.json and the public policy JSON.

Mounted by ``add_django_cfg_urls`` after the project's own routes, so a
project that serves its own robots.txt keeps it. In allow mode robots.txt and
tdmrep.json answer 404, exactly as before the setting existed.
"""

from __future__ import annotations

from django.http import Http404, HttpRequest, HttpResponse, JsonResponse
from django.views.decorators.http import require_safe

from .policy import get_policy, render_robots_txt, resolve_policy_url, site_url_for, tdmrep_document


@require_safe
def robots_txt_view(request: HttpRequest) -> HttpResponse:
    policy = get_policy()
    if not policy.denies:
        raise Http404
    text = render_robots_txt(policy, policy_url=resolve_policy_url(policy, site_url_for(request)))
    return HttpResponse(text, content_type="text/plain; charset=utf-8")


@require_safe
def tdmrep_view(request: HttpRequest) -> HttpResponse:
    if not get_policy().denies:
        raise Http404
    return JsonResponse(tdmrep_document(), safe=False)


@require_safe
def policy_view(request: HttpRequest) -> HttpResponse:
    """What the frontend reads: mode, the absolute policy URL and the notice text.

    Public and harmless in either mode; in allow mode it says only ``{"mode": "allow"}``.
    """
    policy = get_policy()
    if not policy.denies:
        return JsonResponse({"mode": "allow"})
    return JsonResponse({
        "mode": policy.mode,
        "policy_url": resolve_policy_url(policy, site_url_for(request)),
        "notice": policy.notice_text(),
        "refuse_identified": policy.mode == "deny" and policy.refuse_identified,
    })
