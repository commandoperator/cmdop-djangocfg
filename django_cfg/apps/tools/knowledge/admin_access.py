"""Private operator scope, separate from both internal chat and MCP."""

from dataclasses import dataclass

from .access import KnowledgeAccess, group_access
from .models import Collection
from .services import primary_alias
from .settings import knowledge_config


@dataclass(frozen=True)
class KnowledgeAdminPrincipal:
    user_id: object


def _staff_user(request):
    """Reload current staff identity and permission source, never a cached role."""
    from django.contrib.auth import get_user_model
    from django.contrib.auth.models import Group, Permission
    from django.db import router

    actor = getattr(request, "user", None)
    cfg = knowledge_config()
    if not cfg.enabled or not getattr(actor, "is_authenticated", False):
        return None
    User = get_user_model()
    alias = router.db_for_write(User)
    if any(router.db_for_read(model) != alias or router.db_for_write(model) != alias
           for model in (User, Group, Permission)):
        return None
    user = User._default_manager.using(alias).filter(pk=actor.pk, is_active=True, is_staff=True).first()
    if user is None or getattr(user, "is_deleted", False):
        return None
    return user


def operator_has_perm(request, permission):
    user = _staff_user(request)
    return user is not None and user.has_perm(permission)


def operator_access(request) -> KnowledgeAccess:
    """Staff with standard model permissions sees the library by default.

    A tenant-aware host can explicitly narrow admin_binding. Neither chat
    groups nor MCP permissions are implicitly inherited by the admin.
    """
    from django.utils.module_loading import import_string

    user = _staff_user(request)
    if user is None:
        return KnowledgeAccess()
    cfg = knowledge_config()
    User = type(user)
    principal = f"{User._meta.label_lower}:{user.pk}"
    binding = cfg.admin_binding
    if binding is None:
        ids = frozenset(Collection.objects.using(primary_alias()).values_list("pk", flat=True))
        scope = KnowledgeAccess(principal, read=ids, author=ids, review=ids)
    elif binding.access_resolver:
        scope = import_string(binding.access_resolver)(KnowledgeAdminPrincipal(user.pk))
    else:
        scope = group_access(user.pk, binding, editing=True)
    if type(scope) is not KnowledgeAccess:
        return KnowledgeAccess()
    can_author = user.has_perms((
        "cfg_knowledge.view_document", "cfg_knowledge.view_revision",
        "cfg_knowledge.add_document", "cfg_knowledge.change_document", "cfg_knowledge.add_revision",
    ))
    can_review = user.has_perms((
        "cfg_knowledge.view_document", "cfg_knowledge.view_revision",
        "cfg_knowledge.change_document", "cfg_knowledge.publish_revision",
    ))
    return KnowledgeAccess(
        principal, read=scope.read,
        author=scope.read & scope.author if can_author else frozenset(),
        review=scope.read & scope.review if can_review else frozenset(),
    )


def can_see(request, model_name):
    """Navigation and model access must both respect the current staff scope."""
    try:
        if not operator_has_perm(request, f"cfg_knowledge.view_{model_name}"):
            return False
        cfg = knowledge_config()
        grant = operator_access(request)
        # An empty library must still offer the Collections menu to the
        # explicitly privileged administrator who will provision it.
        return bool(grant.principal and (grant.read or cfg.admin_binding is None))
    except Exception:
        return False
