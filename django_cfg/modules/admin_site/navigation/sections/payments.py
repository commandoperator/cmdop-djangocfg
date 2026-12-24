from django_cfg.icons import Icons
from django_cfg.modules.admin_site.models.navigation import NavigationSection
from django_cfg.modules.admin_site.navigation.builder import NavBuilder


def build_payments_section() -> NavigationSection:
    return NavigationSection(
        title="Payments",
        separator=True,
        collapsible=True,
        items=[
            NavBuilder.item("Subscriptions", Icons.PAYMENTS, "cfg_payments_subscriptions", "subscription"),
            NavBuilder.item("Payments", Icons.PAYMENTS, "cfg_payments_charges", "payment"),
            NavBuilder.item("Events", Icons.WEBHOOK, "cfg_payments_gateway", "providerevent"),
        ],
    )
