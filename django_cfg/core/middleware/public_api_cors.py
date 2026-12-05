"""Credential-free CORS for selected public paths, before corsheaders.

The host owns route permissions, CSRF, authentication and abuse limits.
Matching a public prefix does not admit a credentialed browser origin.
Explicitly trusted origins continue through the existing CORS stack.
"""

import re
from typing import Callable

from corsheaders.conf import conf
from django.conf import settings
from django.http import HttpRequest, HttpResponse
from django.utils.cache import patch_cache_control, patch_vary_headers


class PublicAPICORSMiddleware:
    """Open CORS on PUBLIC_API_CORS_PATHS / PUBLIC_API_CORS_REGEX.

    Unlisted origins receive wildcard, credential-free CORS. An explicit
    trusted origin may retain the ordinary corsheaders credential policy.
    The fixed public header list is not a trusted ingress or auth policy.
    """

    CORS_HEADERS = {
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": (
            "Content-Type, Authorization, X-Requested-With, Accept, Origin, "
            "X-CSRFToken, X-Forwarded-For, User-Agent, Referer, "
            "sec-ch-ua, sec-ch-ua-mobile, sec-ch-ua-platform"
        ),
        "Access-Control-Max-Age": "86400",
    }

    def __init__(self, get_response: Callable[[HttpRequest], HttpResponse]):
        self.get_response = get_response
        self.public_paths = getattr(settings, "PUBLIC_API_CORS_PATHS", ["/cfg/leads/"])
        self.public_regex = getattr(settings, "PUBLIC_API_CORS_REGEX", None)
        self._compiled_regex = re.compile(self.public_regex) if self.public_regex else None

    @staticmethod
    def _trusted_origin(origin: str) -> bool:
        # Deliberately not the global allow-all flag or a path-based CORS
        # signal. A public path cannot confer cookie access to arbitrary sites.
        return bool(origin and (
            origin in conf.CORS_ALLOWED_ORIGINS
            or any(re.fullmatch(pattern, origin) for pattern in conf.CORS_ALLOWED_ORIGIN_REGEXES)
        ))

    @staticmethod
    def _clear_cors_headers(response: HttpResponse) -> None:
        for name in list(response.headers):
            if name.lower().startswith("access-control-"):
                del response[name]

    def __call__(self, request: HttpRequest) -> HttpResponse:
        if not self._is_public_api_path(request.path):
            return self.get_response(request)

        origin = request.headers.get("Origin", "")
        requested_method = request.headers.get("Access-Control-Request-Method")
        preflight = request.method == "OPTIONS" and bool(origin and requested_method)
        trusted = self._trusted_origin(origin)
        configured_methods = tuple(conf.CORS_ALLOW_METHODS)
        # Preserve the existing fixed public-method contract, constrained by
        # the host's CORS method policy. The actual view still owns HTTP 405.
        public_methods = [
            method.strip()
            for method in self.CORS_HEADERS["Access-Control-Allow-Methods"].split(",")
            if method.strip() in configured_methods
        ]
        admitted_method = requested_method in (configured_methods if trusted else public_methods)

        if preflight and not admitted_method:
            response = HttpResponse(status=200)
        elif preflight and (
            not trusted or not re.match(conf.CORS_URLS_REGEX, request.path_info)
        ):
            response = HttpResponse(status=200)
        else:
            response = self.get_response(request)

        patch_vary_headers(response, ["Origin"])
        if preflight:
            patch_vary_headers(response, ["Access-Control-Request-Method", "Access-Control-Request-Headers"])
            patch_cache_control(response, no_store=True, private=True)

        if preflight and not admitted_method:
            self._clear_cors_headers(response)
            return response

        if trusted and response.get("Access-Control-Allow-Origin") == origin:
            if not conf.CORS_ALLOW_CREDENTIALS:
                response.headers.pop("Access-Control-Allow-Credentials", None)
            return response

        # Strip any downstream reflection/credential/private-network policy.
        # A wildcard does not permit a browser to read credentialed responses.
        self._clear_cors_headers(response)
        response["Access-Control-Allow-Origin"] = "*"
        if preflight:
            response["Access-Control-Allow-Methods"] = ", ".join(public_methods)
            response["Access-Control-Allow-Headers"] = self.CORS_HEADERS["Access-Control-Allow-Headers"]
            response["Access-Control-Max-Age"] = self.CORS_HEADERS["Access-Control-Max-Age"]
        return response

    def _is_public_api_path(self, path: str) -> bool:
        if any(path.startswith(prefix) for prefix in self.public_paths):
            return True
        return bool(self._compiled_regex and self._compiled_regex.match(path))
