"""Knowledge menu: private operator permissions, not chat/MCP membership."""

from django_cfg.icons import Icons
from django_cfg.modules.admin_site.models.navigation import NavigationSection
from django_cfg.modules.admin_site.navigation.builder import NavBuilder


def build_knowledge_section() -> NavigationSection:
    from django_cfg.apps.tools.knowledge.admin_access import can_see

    items = []
    for title, icon, model in (
        ("Collections", Icons.FOLDER, "collection"),
        ("Documents", Icons.ARTICLE, "document"),
        ("Revisions", Icons.HISTORY, "revision"),
    ):
        item = NavBuilder.item(title, icon, "cfg_knowledge", model)
        item.permission = lambda request, model=model: can_see(request, model)
        items.append(item)
    return NavigationSection(title="Knowledge Base", separator=True, collapsible=True, items=items)
