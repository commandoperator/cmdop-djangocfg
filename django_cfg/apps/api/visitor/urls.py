from django.urls import path

from .views import VisitorView

urlpatterns = [
    path("", VisitorView.as_view(), name="cfg_visitor"),
]
