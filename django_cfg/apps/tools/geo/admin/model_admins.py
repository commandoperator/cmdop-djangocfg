"""
Admin configuration for geo models.

Uses django_cfg declarative admin (PydanticAdmin).
"""

from django.contrib import admin

from django_cfg.modules.django_admin import (
    AdminConfig,
    BadgeField,
    DateTimeField,
    DecimalField,
    DocumentationConfig,
    FieldsetConfig,
    TextField,
)
from django_cfg.modules.django_admin.base import PydanticAdmin

from ..models import City, Country, MapAnswer, MapRequest, Place, State

# ╔══════════════════════════════════════════════════════════════════════════╗
# ║                              COUNTRY                                      ║
# ╚══════════════════════════════════════════════════════════════════════════╝

country_config = AdminConfig(
    model=Country,

    # ========== LIST VIEW ==========
    list_display=[
        "name",
        "iso2",
        "iso3",
        "currency",
        "region",
        "is_active",
    ],

    # ========== DISPLAY FIELDS ==========
    display_fields=[
        TextField(name="name", title="Country", truncate=50),
        TextField(name="iso2", title="ISO2"),
        TextField(name="iso3", title="ISO3"),
        TextField(name="currency", title="Currency"),
        TextField(name="region", title="Region"),
        BadgeField(
            name="is_active",
            title="Active",
            label_map={True: "success", False: "danger"},
        ),
    ],

    # ========== LIST OPTIONS ==========
    list_filter=["region", "subregion", "is_active"],
    search_fields=["name", "iso2", "iso3", "native"],
    ordering=["name"],

    # ========== FORM OPTIONS ==========
    readonly_fields=["id"],

    # ========== FIELDSETS ==========
    fieldsets=[
        FieldsetConfig(
            title="Basic Info",
            fields=["name", "native", "iso2", "iso3", "numeric_code"],
        ),
        FieldsetConfig(
            title="Details",
            fields=["capital", "currency", "currency_name", "currency_symbol", "phonecode", "emoji"],
        ),
        FieldsetConfig(
            title="Geography",
            fields=["region", "subregion", "latitude", "longitude"],
        ),
        FieldsetConfig(
            title="Timezone",
            fields=["timezones", "tld"],
            collapsed=True,
        ),
        FieldsetConfig(
            title="Status",
            fields=["is_active"],
        ),
    ],

    # ========== DOCUMENTATION ==========
    documentation=DocumentationConfig(
        source_dir="apps/tools/geo/@docs",
        title="Geo Documentation",
        show_management_commands=False,
        enable_plugins=True,
    ),
)


@admin.register(Country)
class CountryAdmin(PydanticAdmin):
    """Admin for Country model."""
    config = country_config


# ╔══════════════════════════════════════════════════════════════════════════╗
# ║                               STATE                                       ║
# ╚══════════════════════════════════════════════════════════════════════════╝

state_config = AdminConfig(
    model=State,

    # ========== PERFORMANCE ==========
    select_related=["country"],

    # ========== LIST VIEW ==========
    list_display=[
        "name",
        "iso2",
        "country",
        "type",
        "is_active",
    ],

    # ========== DISPLAY FIELDS ==========
    display_fields=[
        TextField(name="name", title="State", truncate=50),
        TextField(name="iso2", title="Code"),
        TextField(name="country", title="Country"),
        TextField(name="type", title="Type"),
        BadgeField(
            name="is_active",
            title="Active",
            label_map={True: "success", False: "danger"},
        ),
    ],

    # ========== LIST OPTIONS ==========
    list_filter=["country", "type", "is_active"],
    search_fields=["name", "iso2"],
    ordering=["country__name", "name"],

    # ========== FORM OPTIONS ==========
    autocomplete_fields=["country"],
    readonly_fields=["id"],

    # ========== FIELDSETS ==========
    fieldsets=[
        FieldsetConfig(
            title="Basic Info",
            fields=["name", "iso2", "type", "country"],
        ),
        FieldsetConfig(
            title="Geography",
            fields=["latitude", "longitude"],
        ),
        FieldsetConfig(
            title="Status",
            fields=["is_active"],
        ),
    ],
)


@admin.register(State)
class StateAdmin(PydanticAdmin):
    """Admin for State model."""
    config = state_config


# ╔══════════════════════════════════════════════════════════════════════════╗
# ║                                CITY                                       ║
# ╚══════════════════════════════════════════════════════════════════════════╝

city_config = AdminConfig(
    model=City,

    # ========== PERFORMANCE ==========
    select_related=["country", "state"],

    # ========== LIST VIEW ==========
    list_display=[
        "name",
        "state",
        "country",
        "latitude",
        "longitude",
        "is_active",
    ],

    # ========== DISPLAY FIELDS ==========
    display_fields=[
        TextField(name="name", title="City", truncate=50),
        TextField(name="state", title="State"),
        TextField(name="country", title="Country"),
        DecimalField(name="latitude", title="Lat", decimal_places=4),
        DecimalField(name="longitude", title="Lng", decimal_places=4),
        BadgeField(
            name="is_active",
            title="Active",
            label_map={True: "success", False: "danger"},
        ),
    ],

    # ========== LIST OPTIONS ==========
    list_filter=["country", "is_active"],
    search_fields=["name"],
    ordering=["country__name", "name"],

    # ========== FORM OPTIONS ==========
    autocomplete_fields=["country", "state"],
    readonly_fields=["id"],

    # ========== FIELDSETS ==========
    fieldsets=[
        FieldsetConfig(
            title="Basic Info",
            fields=["name", "country", "state"],
        ),
        FieldsetConfig(
            title="Geography",
            fields=["latitude", "longitude"],
        ),
        FieldsetConfig(
            title="Status",
            fields=["is_active"],
        ),
    ],
)


@admin.register(City)
class CityAdmin(PydanticAdmin):
    """Admin for City model."""
    config = city_config


# ╔══════════════════════════════════════════════════════════════════════════╗
# ║                                PLACE                                      ║
# ╚══════════════════════════════════════════════════════════════════════════╝

place_config = AdminConfig(
    model=Place,

    # ========== PERFORMANCE ==========
    select_related=["country", "state"],

    # ========== LIST VIEW ==========
    list_display=[
        "name",
        "kind",
        "state",
        "country",
        "radius_km",
        "source",
        "is_active",
    ],

    # ========== DISPLAY FIELDS ==========
    display_fields=[
        TextField(name="name", title="Place", truncate=50),
        TextField(name="kind", title="Kind"),
        TextField(name="state", title="State"),
        TextField(name="country", title="Country"),
        DecimalField(name="radius_km", title="Circle, km", decimal_places=1),
        TextField(name="source", title="Source"),
        BadgeField(
            name="is_active",
            title="Active",
            label_map={True: "success", False: "danger"},
        ),
    ],

    # ========== LIST OPTIONS ==========
    list_filter=["kind", ("country", admin.RelatedOnlyFieldListFilter), "source", "is_active"],
    search_fields=["name"],
    ordering=["name"],

    # ========== FIELDSETS ==========
    fieldsets=[
        FieldsetConfig(
            title="Basic Info",
            fields=["name", "kind", "country", "state", "parent", "city"],
        ),
        FieldsetConfig(
            title="Geography",
            fields=["latitude", "longitude", "radius_km", "population"],
        ),
        FieldsetConfig(
            title="Source",
            fields=["source", "source_id", "is_active"],
        ),
    ],
)


@admin.register(Place)
class PlaceAdmin(PydanticAdmin):
    """The places of a source and the project's own, to look at: the next load would undo what is changed here."""
    config = place_config

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


# ╔══════════════════════════════════════════════════════════════════════════╗
# ║                            THE OUTSIDE MAP                                ║
# ╚══════════════════════════════════════════════════════════════════════════╝

map_answer_config = AdminConfig(
    model=MapAnswer,

    list_display=["text", "country", "status", "precision", "verdict", "source", "asked_at", "ask_at"],
    display_fields=[
        TextField(name="text", title="Asked", truncate=80),
        TextField(name="country", title="Country"),
        BadgeField(name="status", title="Status", label_map={"found": "success", "not_found": "secondary", "failed": "danger", "asking": "info"}),
        TextField(name="precision", title="Precision"),
        TextField(name="verdict", title="Fits the address"),
        TextField(name="source", title="Map"),
        DateTimeField(name="asked_at", title="Asked at"),
        DateTimeField(name="ask_at", title="Again from"),
    ],
    list_filter=["status", "precision", "verdict", "source", "kind"],
    search_fields=["text"],
    ordering=["-asked_at"],
    fieldsets=[
        FieldsetConfig(title="Asked", fields=["text", "country", "kind", "asked_at", "ask_at", "used_at", "misses", "failures"]),
        FieldsetConfig(title="Answer", fields=["status", "source", "precision", "verdict", "reason", "km", "answer", "missed_by"]),
    ],
)


class _OnlyToLookAt:
    """To look at and to delete: what is deleted is asked for again when somebody needs it."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(MapAnswer)
class MapAnswerAdmin(_OnlyToLookAt, PydanticAdmin):
    """What went out to the map, and what came back."""
    config = map_answer_config


map_request_config = AdminConfig(
    model=MapRequest,

    list_display=["key", "address", "country", "wanted", "is_open", "next_at"],
    display_fields=[
        TextField(name="key", title="Key", truncate=50),
        TextField(name="address", title="Address", truncate=80),
        TextField(name="country", title="Country"),
        TextField(name="wanted", title="Wanted"),
        BadgeField(name="is_open", title="Waits", label_map={True: "info", False: "secondary"}),
        DateTimeField(name="next_at", title="Its turn from"),
    ],
    list_filter=["is_open"],
    search_fields=["key", "address"],
    ordering=["-is_open", "next_at"],
    fieldsets=[FieldsetConfig(title="Address", fields=["key", "address", "country", "wanted", "is_open", "next_at", "used_at"])],
)


@admin.register(MapRequest)
class MapRequestAdmin(_OnlyToLookAt, PydanticAdmin):
    """The queue to the map."""
    config = map_request_config
