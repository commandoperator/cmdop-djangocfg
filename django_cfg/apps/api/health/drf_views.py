"""
Django CFG Health Check DRF Views

DRF browsable API views with Tailwind theme support.
"""

from typing import Dict

from django.db import transaction
from django.urls import reverse
from django.utils import timezone
from django.utils.decorators import method_decorator
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .checks import readiness
from .serializers import HealthCheckSerializer, LiveHealthSerializer
from .views import _base_health_payload


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class DRFHealthCheckView(APIView):
    """
    Django CFG comprehensive health check endpoint with DRF Browsable API.

    Auto-discovers configuration from DjangoConfig and checks:
    - All configured databases
    - Cache connectivity
    - System resources
    - Configuration status

    This endpoint uses DRF Browsable API with Tailwind CSS theme! 🎨
    """

    permission_classes = [AllowAny]  # Public endpoint
    serializer_class = HealthCheckSerializer  # For schema generation

    def get(self, request):
        """Return comprehensive health check data."""
        payload, code = readiness()
        base = _base_health_payload()
        health_data = {key: base[key] for key in ("service", "version")} | {"timestamp": timezone.now(), **payload}

        # Add useful links using reverse()
        health_data["links"] = {
            "urls_list": request.build_absolute_uri(reverse('urls_list')),
            "urls_list_compact": request.build_absolute_uri(reverse('urls_list_compact')),
            "endpoints_status": request.build_absolute_uri(reverse('endpoints_status_drf')),
            "health": request.build_absolute_uri(reverse('django_cfg_drf_health')),
            "ready_health": request.build_absolute_uri(reverse('django_cfg_drf_ready_health')),
        }

        # Add OpenAPI schema links
        health_data["links"]["openapi_schemas"] = self._get_openapi_schema_links(request)

        return Response(health_data, status=code)

    def _get_openapi_schema_links(self, request) -> Dict[str, str]:
        """Get OpenAPI schema links for all configured groups."""
        try:
            from django_cfg.modules.django_generator.openapi.pipeline import get_openapi_service

            service = get_openapi_service()

            if not service.config or not service.is_enabled():
                return {}

            schema_links = {}
            for group_name in service.get_group_names():
                try:
                    schema_url_name = f'openapi-schema-{group_name}'
                    schema_links[group_name] = request.build_absolute_uri(reverse(schema_url_name))
                except Exception:
                    # Skip if URL name doesn't exist
                    continue

            return schema_links

        except Exception:
            return {}


@method_decorator(transaction.non_atomic_requests, name="dispatch")
class DRFLiveHealthView(APIView):
    """
    Dependency-free process liveness endpoint with DRF Browsable API.

    This endpoint uses DRF Browsable API with Tailwind CSS theme! 🎨
    """

    permission_classes = [AllowAny]  # Public endpoint
    serializer_class = LiveHealthSerializer  # For schema generation

    def get(self, request):
        """Return minimal health status."""
        return Response(_base_health_payload())
