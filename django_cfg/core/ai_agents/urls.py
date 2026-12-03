"""URL patterns of the AI agent policy (included at the root by django_cfg.apps.urls)."""

from django.urls import path

from . import views

urlpatterns = [
    path("robots.txt", views.robots_txt_view, name="django_cfg_robots_txt"),
    path(".well-known/tdmrep.json", views.tdmrep_view, name="django_cfg_tdmrep"),
    path("cfg/ai-agents/", views.policy_view, name="django_cfg_ai_agents_policy"),
]
