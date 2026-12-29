"""Object blocks: a tool shows things the site lists (a car, a listing, a plan) as rows in the reply, not as text or JSON.

Three ``ui_payload`` kinds the widget draws itself (``@djangocfg/widget-chat`` 0.1.79+, ``compare`` 0.1.81+):

* ``object``: one :class:`ObjectCard`;
* ``objects``: a list, at most five rows shown and a "Show all" link;
* ``compare``: two to four objects side by side, rows of values, the best value of a row marked (:func:`compare_payload`);
* ``breakdown``: a calculation (an order total, a quote, a mortgage) as lines and a total (:func:`breakdown_payload`, 0.1.82+);
* ``actions``: one to three buttons under the finished answer that lead to pages (:func:`actions_payload`, 0.1.106+).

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

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from django_cfg.modules.django_llm.agent.runtime.ui_payloads import UiPayload

OBJECT_KINDS: frozenset[str] = frozenset({"object", "objects", "compare", "breakdown", "actions"})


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


class CompareRow(_Strict):
    """One row: a label and one value per object, in the objects' order (``None`` is drawn "—").

    ``better`` ("low" for price or mileage, "high" for year or area) marks the row's best value; it needs ``numbers``, the
    values as numbers in the same order. A ``None`` number never wins.
    """

    label: str = Field(min_length=1, max_length=60)
    values: list[str | None] = Field(min_length=2, max_length=4)
    better: Literal["low", "high"] | None = None
    numbers: list[float | None] | None = Field(default=None, min_length=2, max_length=4)

    @model_validator(mode="after")
    def _numbers_match(self) -> CompareRow:
        if any(v is not None and len(v) > 80 for v in self.values):
            raise ValueError(f"compare row {self.label!r}: a value is longer than 80 characters")
        if self.better and self.numbers is None:
            raise ValueError(f"compare row {self.label!r}: better needs numbers")
        if self.numbers is not None and len(self.numbers) != len(self.values):
            raise ValueError(f"compare row {self.label!r}: numbers and values differ in length")
        return self


class CompareBlock(_Strict):
    title: str | None = Field(default=None, max_length=200)
    items: list[ObjectCard] | None = Field(default=None, min_length=2, max_length=4)
    ids: list[str] | None = Field(default=None, min_length=2, max_length=4)
    rows: list[CompareRow] = Field(min_length=1, max_length=12)
    more: ObjectsMore | None = None

    @model_validator(mode="after")
    def _aligned(self) -> CompareBlock:
        if (self.items is None) == (self.ids is None):
            raise ValueError("compare: give either items or ids")
        keys = self.ids if self.ids is not None else [card.id for card in self.items or []]
        if len(set(keys)) != len(keys):
            raise ValueError("compare: the objects must be distinct")
        for row in self.rows:
            if len(row.values) != len(keys):
                raise ValueError(f"compare row {row.label!r}: {len(row.values)} values for {len(keys)} objects")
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


def compare_payload(
    *,
    rows: list[CompareRow],
    items: list[ObjectCard] | None = None,
    ids: list[str] | None = None,
    title: str | None = None,
    more: ObjectsMore | None = None,
) -> UiPayload:
    """Two to four objects side by side, kind ``compare``. ``rows[i].values`` follow the objects' order.

    Send ``ids`` when the site has an API (the widget resolves them when the reply is drawn); the rows themselves are
    stored with the thread, so keep in them what does not go stale (year, fuel, area), and the price in the cards.
    """
    block = CompareBlock(title=title, items=items, ids=ids, rows=rows, more=more)
    data = model_dump_compare(block)
    return UiPayload("compare", data)


def model_dump_compare(block: CompareBlock) -> dict:
    data = block.model_dump(mode="json", exclude_none=True)
    # A `None` value or number is a position, not an absent field: keep it.
    data["rows"] = [
        {"label": row.label, "values": list(row.values), **({"better": row.better} if row.better else {}),
         **({"numbers": [None if n is None else (int(n) if float(n).is_integer() else n) for n in row.numbers]} if row.numbers is not None else {})}
        for row in block.rows
    ]
    for card in data.get("items") or []:
        if not card.get("facts"):
            card.pop("facts", None)
    return data


class BreakdownLine(_Strict):
    label: str = Field(min_length=1, max_length=80)
    amount: float  # negative for a discount or a refund
    note: str | None = Field(default=None, max_length=120)


class BreakdownBlock(_Strict):
    """A calculation the tool made. ``total`` is drawn as given: the tool owns the arithmetic, the widget never re-adds."""

    title: str = Field(min_length=1, max_length=120)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    total: float
    lines: list[BreakdownLine] = Field(min_length=1, max_length=12)
    note: str | None = Field(default=None, max_length=300)
    more: ObjectsMore | None = None


def _number(value: float) -> float | int:
    return int(value) if float(value).is_integer() else value


def breakdown_payload(
    *,
    title: str,
    currency: str,
    total: float,
    lines: list[BreakdownLine],
    note: str | None = None,
    more: ObjectsMore | None = None,
) -> UiPayload:
    """A calculation as lines and a total, kind ``breakdown``: an order (items, delivery, tax, a discount), a
    quote, a mortgage. ``more`` opens the site's full calculator. The reply's text comments on the numbers; it
    does not repeat them."""
    block = BreakdownBlock(title=title, currency=currency, total=total, lines=lines, note=note, more=more)
    data = block.model_dump(mode="json", exclude_none=True)
    data["total"] = _number(block.total)
    for line, model in zip(data["lines"], block.lines):
        line["amount"] = _number(model.amount)
    return UiPayload("breakdown", data)


Href = Annotated[str, StringConstraints(min_length=1, max_length=2048)]
Label = Annotated[str, StringConstraints(min_length=1, max_length=60)]
Note = Annotated[str, StringConstraints(min_length=1, max_length=160)]


class ActionLink(_Strict):
    """A button. The words are the tool's, never the model's: they promise what the page does."""

    href: Href | dict[str, Href]
    label: Label | dict[str, Label]


class ActionsBlock(_Strict):
    links: list[ActionLink] = Field(min_length=1, max_length=3)
    note: Note | dict[str, Note] | None = None


def _by_language(name: str, value: str | dict[str, str]) -> dict:
    """`label` for every reader and `labels` where the tool gave languages: the widget takes the page's, else the first."""
    if isinstance(value, str):
        return {name: value}
    if not value:
        raise ValueError(f"{name} has no language")
    return {name: next(iter(value.values())), f"{name}s": value}


def actions_payload(*links: ActionLink, note: str | dict[str, str] | None = None) -> UiPayload:
    """Where the reader can go after the answer, kind ``actions``: up to three buttons, the first one stands out, ``note`` is a line above them.

    The widget draws them under the finished answer, wherever in it the tool ran, and keeps the last set of an answer. For a choice that the
    assistant should answer to, send ``ask`` instead.

    ``href``, ``label`` and ``note`` take one text or one per language, ``{"en": "Prices", "de": "Preise"}``: the reader may have switched the page since."""
    block = ActionsBlock(links=list(links), note=note)
    return UiPayload("actions", {
        "links": [{**_by_language("href", link.href), **_by_language("label", link.label)} for link in block.links],
        **(_by_language("note", block.note) if block.note is not None else {}),
    })
