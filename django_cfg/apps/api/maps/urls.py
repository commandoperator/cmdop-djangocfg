from django.urls import path

from .views import AppleMapsTokenView

urlpatterns = [
    path("apple/token/", AppleMapsTokenView.as_view(), name="cfg_maps_apple_token"),
]
