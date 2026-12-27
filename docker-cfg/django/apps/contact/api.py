"""POST /apix/contact/requests/"""

from django.db import transaction
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from django_cfg.core.cache_outage import is_cache_outage
from django_cfg.modules import django_form_check as form_check

from .models import ContactRequest
from .tasks import tell_the_team


class ContactRequestSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContactRequest
        fields = ["name", "email", "message"]


class ContactReceivedSerializer(serializers.Serializer):
    received = serializers.BooleanField()


class ContactThrottle(AnonRateThrottle):
    scope = "contact"
    rate = "5/min"

    def allow_request(self, request, view):
        try:
            allowed = super().allow_request(request, view)
        except Exception as exc:
            if not is_cache_outage(exc):
                raise
            return True  # a lead is worth more than its limit while Redis is away
        # The limit runs for a check as well, only its refusal does not count: skipped, it could break unseen.
        return allowed or form_check.signed(request)


class ContactView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ContactThrottle]

    @extend_schema(
        summary="Send a contact request", description="Stores it and mails it to the team.", tags=["contact"],
        operation_id="contact_requests_create", request=ContactRequestSerializer, responses={201: ContactReceivedSerializer},
    )
    def post(self, request):
        check = form_check.mark(request)  # first: before the body is parsed. None for a visitor
        body = ContactRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        with transaction.atomic():
            row = body.save(form_check=check and check.id)
            form_check.prove(check, "row")
            # robust: the request is stored, so a queue that is away does not show the person an error. The check turns red.
            transaction.on_commit(lambda: tell_the_team.delay(row.pk), robust=True)
        return Response({"received": True}, status=status.HTTP_201_CREATED)
