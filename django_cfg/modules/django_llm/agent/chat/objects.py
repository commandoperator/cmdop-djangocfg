"""Object blocks: a tool shows things the site lists (a car, a listing, a plan) as rows in the reply, not as text or JSON.

Two ``ui_payload`` kinds the widget draws itself (``@djangocfg/widget-chat`` 0.1.79+):

* ``object``: one :class:`ObjectCard`;
* ``objects``: a list, at most five rows shown and a "Show all" link.

Send ``ids`` rather than ``items`` when the site has an API: a payload is stored with the thread, and inline items keep
the price and photo of the moment. The widget asks the host's ``objects.resolve(ids)`` at draw time and drops an id it
does not get back (sold, unpublished).

Usage in a kind::

    from django_cfg.modules.django_llm.agent.chat.objects import OBJECT_KINDS, ObjectCard, objects_payload

    kind = ChatKind(..., payload_kinds=frozenset({*OBJECT_KINDS}))

    def search(ctx, query: str) -> ToolReturn:
        cards = [ObjectCard(id=str(v.pk), title=v.title, href=v.path, price=ObjectPrice(amount=v.price, currency="USD")) for v in found]
        return ToolReturn(return_value=summary_for_the_model, metadata=objects_payload(items=cards, title="Matching cars"))

The text of the answer comments on the cards; it never repeats their fields as a list or as JSON.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from django_cfg.modules.django_llm.agent.runtime.ui_payloads import UiPayload

OBJECT_KINDS: frozenset[str] = frozenset({"object", "objects"})


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ObjectPrice(_Strict):
    amount: float = Field(gt=0)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    usd: float | None = Field(default=None, gt=0)
    period: Literal["month", "year"] | None = None
    text: str | None = Field(default=None, max_length=60)


class ObjectFact(_Strict):
    label: str = Field(min_length=1, max_length=60)
    value: str = Field(min_length=1, max_length=80)


class ObjectBadge(_Strict):
    label: str = Field(min_length=1, max_length=40)
    tone: Literal["good", "neutral", "warn"] | None = None


class ObjectImage(_Strict):
    src: str = Field(min_length=1, max_length=2048)
    alt: str | None = None


class ObjectCard(_Strict):
    id: str = Field(min_length=1, max_length=128)
    title: str = Field(min_length=1, max_length=200)
    subtitle: str | None = Field(default=None, max_length=200)
    href: str | None = Field(default=None, max_length=2048)
    image: ObjectImage | None = None
    price: ObjectPrice | None = None  # absent: "price on request", said with a badge
    facts: list[ObjectFact] = Field(default_factory=list, max_length=6)
    badge: ObjectBadge | None = None


class ObjectsMore(_Strict):
    href: str = Field(min_length=1, max_length=2048)
    label: str | None = Field(default=None, max_length=60)


class ObjectsBlock(_Strict):
    title: str | None = Field(default=None, max_length=200)
    items: list[ObjectCard] | None = Field(default=None, max_length=50)
    ids: list[str] | None = Field(default=None, max_length=50)
    more: ObjectsMore | None = None

    @model_validator(mode="after")
    def _one_source(self) -> ObjectsBlock:
        if (self.items is None) == (self.ids is None):
            raise ValueError("objects: give either items or ids")
        if not (self.items or self.ids):
            raise ValueError("objects: nothing to show")
        return self


def _dump(model: BaseModel) -> dict:
    return model.model_dump(mode="json", exclude_none=True, exclude_defaults=False)


def object_payload(card: ObjectCard) -> UiPayload:
    """One card, kind ``object``."""
    data = _dump(card)
    if not data.get("facts"):
        data.pop("facts", None)
    return UiPayload("object", data)


def objects_payload(
    *, items: list[ObjectCard] | None = None, ids: list[str] | None = None, title: str | None = None, more: ObjectsMore | None = None
) -> UiPayload:
    """A list, kind ``objects``: ``items`` drawn as sent, or ``ids`` the site resolves when the reply is drawn."""
    block = ObjectsBlock(title=title, items=items, ids=ids, more=more)
    data = _dump(block)
    for card in data.get("items") or []:
        if not card.get("facts"):
            card.pop("facts", None)
    return UiPayload("objects", data)
