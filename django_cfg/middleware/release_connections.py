"""The first middleware: give the thread's database connections back when the request's own work is over.

Under ASGI a visitor who leaves early makes Django cancel the request and send ``request_finished``, which closes the
connections. The view's thread is not stopped by that: it may take a connection a moment later, and nobody closes it
then. The pool counts such a connection as given out for ever. Measured on uvicorn with a pool of 40: 600 aborted
requests lost 19. The site stops answering when the last one is gone, without an error of its own.

Here the release runs in that thread, after everything inside has finished, so it must stay the outermost middleware.
"""

from __future__ import annotations

from django.core.handlers.asgi import ASGIRequest

from django_cfg.core.utils.background import release_connections
from django_cfg.utils.open_files import raise_limit
from django_cfg.utils.pool_watch import watch_pools
from django_cfg.utils.url_table import build_url_table_once


class ReleaseConnectionsMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response
        raise_limit()  # built once, when a server loads its application: before the first request, and not in a command

    def __call__(self, request):
        build_url_table_once()  # the outermost place: whoever asks for a URL first, further in, finds the table
        if not isinstance(request, ASGIRequest):  # under WSGI request_finished comes from the same thread, after the body
            return self.get_response(request)
        watch_pools()
        try:
            return self.get_response(request)
        finally:
            release_connections()
