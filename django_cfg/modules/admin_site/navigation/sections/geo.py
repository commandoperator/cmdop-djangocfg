from django_cfg.core.state import get_current_config
from django_cfg.icons import Icons
from django_cfg.modules.admin_site.models.navigation import NavigationSection
from django_cfg.modules.admin_site.navigation.builder import NavBuilder


def build_geo_section() -> NavigationSection:
    items = [
        NavBuilder.item("Countries", Icons.PUBLIC, "cfg_geo", "country"),
        NavBuilder.item("States", Icons.MAP, "cfg_geo", "state"),
        NavBuilder.item("Cities", Icons.LOCATION_CITY, "cfg_geo", "city"),
    ]
    geo = getattr(get_current_config(), "geo", None)
    if geo and (geo.sources or getattr(geo, "own_places", None)):
        items.append(NavBuilder.item("Places", Icons.PLACE, "cfg_geo", "place"))
    if geo and getattr(geo, "map", None):
        items.append(NavBuilder.item("Map answers", Icons.PIN_DROP, "cfg_geo", "mapanswer"))
        items.append(NavBuilder.item("Map queue", Icons.PENDING_ACTIONS, "cfg_geo", "maprequest"))
    return NavigationSection(
        title="Geo",
        separator=True,
        collapsible=True,
        items=items,
    )
