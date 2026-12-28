"""The one address surface of payments. Views resolve who asks and hand over; the services decide."""

from __future__ import annotations

import logging

from django.db import transaction
from django.http import HttpRequest, JsonResponse
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from drf_spectacular.utils import extend_schema
from rest_framework import generics
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django_cfg.apps.system.accounts.services.fixed_codes import fixed_code

from . import events
from .charges import services as charges
from .charges.models import Payment
from .config import get_handler, get_payments_config
from .contract import BadSignature, Environment, PayerError, PayerNotConfigured
from .gateway.payers import UnknownPayer, get_payer
from .handler import SubscriptionOffer, UnknownOffer
from .serializers import (
    OneTimePaymentSerializer,
    PaymentsCheckoutRequestSerializer,
    PaymentsCheckoutResponseSerializer,
    PaymentsInvoiceSerializer,
    PaymentsPortalSerializer,
    PaymentsProblemSerializer,
    PaymentsSubscriptionSerializer,
)
from .subscriptions import services as subscriptions
from .subscriptions.models import Subscription

logger = logging.getLogger(__name__)


# A payer is asked over the network here, which must not happen inside a transaction: ATOMIC_REQUESTS is on by default.
@csrf_exempt
@transaction.non_atomic_requests
@require_POST
def webhook(request: HttpRequest, provider: str) -> JsonResponse:
    """A payer's events. Only the signature says who asks. 200 means done; anything else makes the payer send it again."""
    try:
        payer = get_payer(provider)
        inbound = payer.read_event(request.body, request.headers)
    except UnknownPayer:
        return JsonResponse({"code": "unknown_payer"}, status=404)
    except BadSignature as exc:
        logger.warning("payments: %s event refused: %s", provider, exc)
        return JsonResponse({"code": "bad_signature"}, status=400)
    except PayerNotConfigured as exc:
        logger.error("payments: %s events cannot be read: %s", provider, exc)
        return JsonResponse({"code": "not_configured"}, status=503)
    try:
        return JsonResponse({"result": events.receive(payer, inbound)})
    except Exception:
        logger.exception("payments: %s event %s failed and will be sent again", provider, inbound.event_id)
        return JsonResponse({"code": "try_again"}, status=500)


class SharedAccountError(Exception):
    """Several people know the fixed code of this account (a store's reviewer): the card that one of them leaves here would pay for the next."""


class PaymentsView(APIView):
    """A signed-in request, and who pays for it."""

    permission_classes = [IsAuthenticated]

    def owner(self):
        owner = get_handler().owner(self.request)
        if owner is None:
            raise PermissionDenied("You cannot see or make payments here.")
        return owner

    def one_person_pays(self) -> None:
        if fixed_code(self.request.user) is not None and get_payer().environment == Environment.LIVE:
            raise SharedAccountError

    def handle_exception(self, exc):
        if isinstance(exc, SharedAccountError):
            return Response({"code": "fixed_code_account", "detail": "This account signs in with a fixed code and makes no real payments."}, status=403)
        if isinstance(exc, (subscriptions.PurchaseRefused, charges.ChargeRefused)):
            return Response({"code": exc.code, "detail": str(exc)}, status=409)
        if isinstance(exc, UnknownOffer):
            return Response({"code": "unknown_offer", "detail": "There is nothing to buy under this code."}, status=400)
        if isinstance(exc, PayerError):
            logger.error("payments: %s %s: %s", self.request.method, self.request.path, exc)
            return Response({"code": "payer_unavailable", "detail": "Payments are not available right now."}, status=503)
        return super().handle_exception(exc)


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class CheckoutView(PaymentsView):
    @extend_schema(
        tags=["Payments"], summary="Begin a purchase", request=PaymentsCheckoutRequestSerializer,
        responses={
            200: PaymentsCheckoutResponseSerializer, 400: PaymentsProblemSerializer, 409: PaymentsProblemSerializer,
            503: PaymentsProblemSerializer,
        },
    )
    def post(self, request):
        body = PaymentsCheckoutRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        self.one_person_pays()
        owner = self.owner()
        offer = get_handler().offer(owner, body.validated_data["code"])
        answer = {"url": "", "payment_id": "", "client_secret": "", "publishable_key": ""}
        if isinstance(offer, SubscriptionOffer):
            answer["url"] = subscriptions.start_checkout(owner, offer)
        else:
            begun = charges.begin_charge(owner, offer, created_by=request.user)
            answer.update(
                payment_id=str(begun.payment.pk), client_secret=begun.client_secret,
                publishable_key=get_payments_config().stripe.publishable_key,
            )
        return Response(PaymentsCheckoutResponseSerializer(answer).data)


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class PortalView(PaymentsView):
    @extend_schema(
        tags=["Payments"], summary="Open the payer's page for cards, invoices and cancelling", request=None,
        responses={200: PaymentsPortalSerializer, 409: PaymentsProblemSerializer, 503: PaymentsProblemSerializer},
    )
    def post(self, request):
        self.one_person_pays()
        return Response({"url": subscriptions.portal_url(self.owner())})


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class InvoicesView(PaymentsView):
    @extend_schema(
        tags=["Payments"], summary="List invoices", responses={200: PaymentsInvoiceSerializer(many=True), 503: PaymentsProblemSerializer},
    )
    def get(self, request):
        return Response(PaymentsInvoiceSerializer(subscriptions.invoices(self.owner()), many=True).data)


@extend_schema(tags=["Payments"], summary="List subscriptions, ended ones too")
class SubscriptionsView(PaymentsView, generics.ListAPIView):
    serializer_class = PaymentsSubscriptionSerializer
    queryset = Subscription.objects.none()

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return self.queryset
        return Subscription.objects.filter(account__owner=self.owner()).order_by("-pk")


@extend_schema(tags=["Payments"], summary="List one-time payments")
class PaymentsListView(PaymentsView, generics.ListAPIView):
    serializer_class = OneTimePaymentSerializer
    queryset = Payment.objects.none()

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return self.queryset
        return Payment.objects.filter(account__owner=self.owner())
