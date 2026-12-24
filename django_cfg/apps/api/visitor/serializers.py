"""What a page may know about its visitor's place: enough for the first view of a map, a currency or a clock."""

from rest_framework import serializers


class VisitorPlaceSerializer(serializers.Serializer):
    country = serializers.CharField(help_text="ISO 3166-1 alpha-2; empty when unknown", allow_blank=True)
    country_name = serializers.CharField(help_text="English name of the country; empty when unknown", allow_blank=True)
    region = serializers.CharField(help_text="Region or state; empty below level=region or when unknown", allow_blank=True)
    city = serializers.CharField(help_text="City; empty below level=city or when unknown", allow_blank=True)
    timezone = serializers.CharField(help_text="IANA time zone; empty below level=region or when unknown", allow_blank=True)
    latitude = serializers.FloatField(help_text="Rounded degrees; null below level=city or when unknown", allow_null=True)
    longitude = serializers.FloatField(help_text="Rounded degrees; null below level=city or when unknown", allow_null=True)
