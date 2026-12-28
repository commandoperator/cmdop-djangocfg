"""Server-derived grants. A UUID, a tool argument or a client value is not a grant."""

from dataclasses import dataclass, field
from uuid import UUID


@dataclass(frozen=True)
class KnowledgeAccess:
    """A trusted host policy derives these sets from the current actor.

    Re-resolve grants per operation; constructing this value is not authentication.
    No implicit staff/public/owner grant. Authoring and reviewing are distinct.
    """

    principal: str = ""
    read: frozenset[UUID] = field(default_factory=frozenset)
    author: frozenset[UUID] = field(default_factory=frozenset)
    review: frozenset[UUID] = field(default_factory=frozenset)
    #: May make new collections. It says nothing about any that exists.
    create: bool = False

    @classmethod
    def from_keys(cls, principal: str, *, read=(), author=(), review=()):
        """Resolve stable collection names selected by trusted server role policy.

        Never pass browser/model values as grants. Unknown keys fail closed.
        One query resolves the union; permissions stay independent.
        """
        from .models import Collection
        from .services import primary_alias
        from django_cfg.modules.django_llm.agent.chat.knowledge.base import KbError

        groups = {}
        for name, values in (("read", read), ("author", author), ("review", review)):
            if isinstance(values, (str, bytes)):
                raise KbError("Knowledge collection grants require a sequence of keys.")
            keys = frozenset(values)
            if len(keys) > 1000 or any(type(k) is not str or not 1 <= len(k) <= 100 for k in keys):
                raise KbError("Invalid knowledge collection keys.")
            groups[name] = keys
        all_keys = frozenset().union(*groups.values())
        if not all_keys:
            return cls(principal)
        found = dict(Collection.objects.using(primary_alias()).filter(key__in=all_keys).values_list("key", "pk"))
        if set(found) != all_keys:
            raise KbError("Knowledge collection grants are unavailable.")
        return cls(principal, **{name: frozenset(found[k] for k in keys) for name, keys in groups.items()})

    def __post_init__(self):
        if not isinstance(self.principal, str) or len(self.principal) > 128:
            raise ValueError("Invalid knowledge principal.")
        for name in ("read", "author", "review"):
            value = getattr(self, name)
            if type(value) is not frozenset or any(type(item) is not UUID for item in value):
                raise ValueError("Knowledge grants must be immutable collection UUIDs.")
        if type(self.create) is not bool:
            raise ValueError("The right to create collections is a plain yes or no.")
        if (self.author or self.review or self.create) and not self.principal.strip():
            raise ValueError("Knowledge mutations require a server-derived principal.")


def group_access(user_id, binding, *, editing: bool = False) -> KnowledgeAccess:
    """Resolve current Django group membership from the auth write database.

    Chat bindings are read-only. Trusted server/operator entrypoints may
    request editing grants, then standard Django permissions apply within
    mapped groups (never the common authenticated collections alone).
    A host with additional org/object rules supplies its own resolver.
    """
    from django.contrib.auth import get_user_model
    from django.contrib.auth.models import Group, Permission
    from django.db import router
    from django_cfg.modules.django_llm.agent.chat.knowledge.base import KbError

    if binding.access_resolver:
        raise KbError("Use the configured host grant resolver.")
    User = get_user_model()
    if user_id is None:
        return KnowledgeAccess()
    alias = router.db_for_write(User)
    user = User._default_manager.using(alias).filter(pk=user_id, is_active=True).first()
    if user is None or not user.is_authenticated or getattr(user, "is_deleted", False):
        return KnowledgeAccess()
    # The default Django Group through relation uses the same auth database.
    # A project's custom auth schema needs its own resolver instead.
    groups = user.groups.using(alias).filter(name__in=binding.group_collections).values_list("name", flat=True)
    mapped = set()
    for name in groups:
        mapped.update(binding.group_collections[name])
    keys = mapped | set(binding.authenticated_collections)
    author, review = (), ()
    if editing and mapped:
        # Native permission checks must not use a stale auth replica. Hosts
        # with a custom auth routing/tenant policy use their own resolver.
        if any(router.db_for_read(model) != alias or router.db_for_write(model) != alias
               for model in (User, Group, Permission)):
            raise KbError("Knowledge edit permissions require the auth primary or a host resolver.")
        if user.has_perms(("cfg_knowledge.add_document", "cfg_knowledge.change_document", "cfg_knowledge.add_revision")):
            author = mapped
        if user.has_perms(("cfg_knowledge.change_document", "cfg_knowledge.publish_revision")):
            review = mapped
    return KnowledgeAccess.from_keys(f"{User._meta.label_lower}:{user.pk}", read=keys, author=author, review=review)
