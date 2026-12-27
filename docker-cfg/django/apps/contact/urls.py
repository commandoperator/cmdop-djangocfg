"""Mounted by its OpenAPIGroupConfig, not by api/urls.py."""

from django.urls import path

from .api import ContactView

urlpatterns = [path("requests/", ContactView.as_view(), name="contact-requests")]
