"""Mounted at `cfg/payments/`. The umbrella owns every address; the children have no `urls.py`."""

from django.urls import path

from . import views

app_name = "cfg_payments"

urlpatterns = [
    path("webhook/<slug:provider>/", views.webhook, name="webhook"),
    path("checkout/", views.CheckoutView.as_view(), name="checkout"),
    path("portal/", views.PortalView.as_view(), name="portal"),
    path("invoices/", views.InvoicesView.as_view(), name="invoices"),
    path("subscriptions/", views.SubscriptionsView.as_view(), name="subscriptions"),
    path("payments/", views.PaymentsListView.as_view(), name="payments"),
]
