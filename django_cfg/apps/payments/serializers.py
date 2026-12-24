"""What the addresses take and answer. Names are long on purpose: a project has an `Invoice` of its own."""

from rest_framework import serializers

from .charges.models import Payment
from .subscriptions.models import Subscription


class PaymentsCheckoutRequestSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=128, help_text="What to buy, by your own code. The price is the server's")


class PaymentsCheckoutResponseSerializer(serializers.Serializer):
    """A subscription answers `url`, the payer's page. A one-time charge answers the other three."""

    url = serializers.CharField(allow_blank=True)
    payment_id = serializers.CharField(allow_blank=True)
    client_secret = serializers.CharField(allow_blank=True)
    publishable_key = serializers.CharField(allow_blank=True)


class PaymentsProblemSerializer(serializers.Serializer):
    code = serializers.CharField(help_text="unknown_offer, already_subscribed, on_hold, in_progress, already_paid, no_customer, payer_unavailable")
    detail = serializers.CharField()


class PaymentsPortalSerializer(serializers.Serializer):
    url = serializers.CharField()


class PaymentsSubscriptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Subscription
        fields = [
            "id", "provider", "environment", "product_id", "quantity", "status", "access_until", "auto_renews",
            "planned_product_id", "planned_at", "created_at",
        ]
        read_only_fields = fields


class OneTimePaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = ["id", "reference_kind", "reference_id", "status", "amount", "currency", "amount_refunded", "created_at"]
        read_only_fields = fields


class PaymentsInvoiceSerializer(serializers.Serializer):
    number = serializers.CharField()
    created_at = serializers.DateTimeField()
    amount = serializers.IntegerField(help_text="Minor units")
    currency = serializers.CharField()
    status = serializers.CharField()
    url = serializers.CharField()
