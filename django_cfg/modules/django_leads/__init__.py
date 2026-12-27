"""Hand a site's leads to a CRM that runs elsewhere: signed, once, and never lost on the way.

    from django_cfg.modules.django_leads import Lead, hand_over

    with transaction.atomic():
        row.save()
        hand_over(Lead(key=f"site-lead:{row.pk}", received_at=row.created_at, source="website", email=row.email))

``Lead(..., visit=visit_of(request, said))`` adds what the site knows about the visitor, for a receiver with ``visit=True``.
``erase(key)`` asks the receiver to erase the person. The signals are in ``signals.py``.
"""

from typing import TYPE_CHECKING

from .__cfg__ import LeadReceiver

if TYPE_CHECKING:
    from .delivery import erase, hand_over
    from .types import Lead
    from .visit import Airport, Visit, visit_of


def __getattr__(name):  # `import django_cfg` reads this package for the config: the lead and the table (which needs the app registry) wait
    if name == "Lead":
        from .types import Lead

        return Lead
    if name in ("Airport", "Visit", "visit_of"):
        from . import visit

        return getattr(visit, name)
    if name in ("hand_over", "erase"):
        from . import delivery

        return getattr(delivery, name)
    raise AttributeError(name)


__all__ = ["Airport", "Lead", "LeadReceiver", "Visit", "erase", "hand_over", "visit_of"]
