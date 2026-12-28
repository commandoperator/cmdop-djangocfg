from django.http import HttpResponseBadRequest

from .marks import HEADER, KNOWN, Probe


class FormCheckMiddleware:
    """Says in the answer that the endpoint read the mark. Without it a check would not know whether its lead would be stored as a real one."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if getattr(request, "form_check_known", False):
            response[HEADER] = KNOWN
            response["Cache-Control"] = "no-store"
        return response

    def process_exception(self, request, exception):
        """A probe is refused each day on purpose: one line in the log and no traceback, which would look like a fault."""
        return HttpResponseBadRequest(str(exception)) if isinstance(exception, Probe) else None
