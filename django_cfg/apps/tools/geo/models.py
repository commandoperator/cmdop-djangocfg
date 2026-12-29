"""
Geographic data models.

Country, State, City models using PostgreSQL with Django ORM.
Data sourced from dr5hn/countries-states-cities-database.
Place and PlaceName stand beside them, empty until a project names a source in ``GeoConfig(sources=[...])`` or places of its own.
"""

from django.db import models


class Country(models.Model):
    """
    Country with ISO codes and metadata.

    Fields include ISO2/ISO3 codes, currency info, timezone data,
    coordinates, and flag emoji.
    """

    id = models.IntegerField(primary_key=True)  # dr5hn ID
    name = models.CharField(max_length=100, db_index=True)
    iso2 = models.CharField(max_length=2, unique=True, db_index=True)
    iso3 = models.CharField(max_length=3, null=True, blank=True)
    numeric_code = models.CharField(max_length=3, null=True, blank=True)
    phonecode = models.CharField(max_length=20, null=True, blank=True)
    capital = models.CharField(max_length=100, null=True, blank=True)
    currency = models.CharField(max_length=3, null=True, blank=True)
    currency_name = models.CharField(max_length=100, null=True, blank=True)
    currency_symbol = models.CharField(max_length=10, null=True, blank=True)
    tld = models.CharField(max_length=10, null=True, blank=True)
    native = models.CharField(max_length=100, null=True, blank=True)
    region = models.CharField(max_length=50, null=True, blank=True)
    subregion = models.CharField(max_length=100, null=True, blank=True)
    nationality = models.CharField(max_length=100, null=True, blank=True)
    timezones = models.JSONField(null=True, blank=True)
    translations = models.JSONField(null=True, blank=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    emoji = models.CharField(max_length=10, null=True, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        db_table = "cfg_geo_country"
        verbose_name = "Country"
        verbose_name_plural = "Countries"
        ordering = ["name"]

    def __str__(self) -> str:
        if self.emoji:
            return f"{self.emoji} {self.name}"
        return self.name

    @property
    def display_name(self) -> str:
        """Format: 'South Korea (KR)'"""
        return f"{self.name} ({self.iso2})" if self.iso2 else self.name


class State(models.Model):
    """
    State/Province/Region within a country.

    Includes state/province code, type, and coordinates.
    """

    id = models.IntegerField(primary_key=True)  # dr5hn ID
    name = models.CharField(max_length=200, db_index=True)
    country = models.ForeignKey(
        Country,
        on_delete=models.CASCADE,
        related_name="states"
    )
    iso2 = models.CharField(max_length=10, null=True, blank=True)
    type = models.CharField(max_length=50, null=True, blank=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        db_table = "cfg_geo_state"
        verbose_name = "State"
        verbose_name_plural = "States"
        ordering = ["name"]
        indexes = [
            models.Index(fields=["country", "name"]),
        ]

    def __str__(self) -> str:
        return f"{self.name}, {self.country.iso2}"

    @property
    def display_name(self) -> str:
        """Format: 'California, US'"""
        return f"{self.name}, {self.country.iso2}"


class City(models.Model):
    """
    City with coordinates.

    Linked to Country and optionally to State.
    Includes latitude/longitude for proximity searches.
    """

    id = models.IntegerField(primary_key=True)  # dr5hn ID
    name = models.CharField(max_length=200, db_index=True)
    state = models.ForeignKey(
        State,
        on_delete=models.CASCADE,
        related_name="cities",
        null=True,
        blank=True
    )
    country = models.ForeignKey(
        Country,
        on_delete=models.CASCADE,
        related_name="cities"
    )
    latitude = models.FloatField(db_index=True)
    longitude = models.FloatField(db_index=True)
    is_active = models.BooleanField(default=True, db_index=True)

    class Meta:
        db_table = "cfg_geo_city"
        verbose_name = "City"
        verbose_name_plural = "Cities"
        ordering = ["name"]
        indexes = [
            models.Index(fields=["country", "name"]),
            models.Index(fields=["state", "name"]),
            models.Index(fields=["latitude", "longitude"]),
        ]

    def __str__(self) -> str:
        if self.state:
            return f"{self.name}, {self.state.iso2 or self.state.name}, {self.country.iso2}"
        return f"{self.name}, {self.country.iso2}"

    @property
    def display_name(self) -> str:
        """Format: 'Seoul, 11, KR' or 'Singapore, SG'"""
        parts = [self.name]
        if self.state and self.state.iso2:
            parts.append(self.state.iso2)
        parts.append(self.country.iso2)
        return ", ".join(parts)

    @property
    def coordinates(self) -> tuple[float, float]:
        """Return (latitude, longitude) tuple."""
        return (self.latitude, self.longitude)


class Place(models.Model):
    """
    A place that a source knows and City does not, or knows more about: an island, a village, a beach.

    The project's own list is a source too (``source="own"``, `source_id` its key). There a row with a `city` holds the right point of
    that city. The middle of an area is no point to draw a home at, like the middle of a province.

    The rows belong to the source. What it no longer has is switched off and never deleted, because a project may point at it,
    and a run switches it on again when the source has it again.
    """

    class Kind(models.TextChoices):
        ISLAND = "island", "Island"
        TOWN = "town", "Town"
        VILLAGE = "village", "Village"
        DISTRICT = "district", "District"
        RESORT = "resort", "Resort"
        MARINA = "marina", "Marina"
        BEACH = "beach", "Beach"
        BAY = "bay", "Bay"
        AREA = "area", "Area"  # only of the project's own: it answers by itself, a district with its town
        DIVISION = "division", "Division of a province"  # always loaded, and never an answer: see addresses.py

    name = models.CharField(max_length=200)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    country = models.ForeignKey(Country, on_delete=models.CASCADE, related_name="places")
    state = models.ForeignKey(State, on_delete=models.SET_NULL, related_name="places", null=True, blank=True)
    parent = models.ForeignKey(
        "self", on_delete=models.SET_NULL, related_name="children", null=True, blank=True,
        help_text="The place it lies in, where somebody knows it: GeoNames says it of the seat of a division.",
    )
    city = models.ForeignKey(
        City, on_delete=models.SET_NULL, related_name="places", null=True, blank=True,
        help_text="The city that is the same place. It then answers instead of this row; of the project's own rows it answers with their point.",
    )
    latitude = models.FloatField()
    longitude = models.FloatField()
    radius_km = models.FloatField(null=True, blank=True, help_text="The circle that holds all of it. Only the project's own places have one.")
    population = models.PositiveBigIntegerField(default=0)
    source = models.CharField(max_length=20)
    source_id = models.CharField(max_length=40)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = "cfg_geo_place"
        verbose_name = "Place"
        verbose_name_plural = "Places"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["source", "source_id"], name="cfg_geo_place_source_uniq"),
        ]

    def __str__(self) -> str:
        return f"{self.name}, {self.country.iso2}"


class PlaceName(models.Model):
    """
    One spelling of a place, a province or a country, its own name included.

    With neither `place` nor `state` it is a spelling of the country itself. A city has its spellings through the Place that is linked to it.
    """

    plain = models.CharField(max_length=200, help_text="The form that names are compared in: no case, accents or punctuation.")
    name = models.CharField(max_length=200, help_text="As the source writes it.")
    country = models.ForeignKey(Country, on_delete=models.CASCADE, related_name="spellings")
    state = models.ForeignKey(State, on_delete=models.CASCADE, related_name="spellings", null=True, blank=True)
    place = models.ForeignKey(Place, on_delete=models.CASCADE, related_name="spellings", null=True, blank=True)

    class Meta:
        db_table = "cfg_geo_place_name"
        verbose_name = "Spelling"
        verbose_name_plural = "Spellings"
        indexes = [
            models.Index(fields=["plain", "country"], name="cfg_geo_place_name_plain_idx"),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(state=None) | models.Q(place=None), name="cfg_geo_place_name_one_owner"),
        ]

    def __str__(self) -> str:
        return self.name


class MapAnswer(models.Model):
    """
    What an outside map said to one question, also that it knows nothing. Written by `services/map_memory.py`.

    A table and not the cache: a cleared cache would ask everything anew. The question is kept as it was sent, for a person has to see what
    went out, and an address can be personal: rows may be deleted, in the admin or by age, and are then asked for again when somebody needs them.
    """

    class Kind(models.TextChoices):
        ADDRESS = "address", "Address"
        ANYWHERE = "anywhere", "Address, not only in its country"
        POINT = "point", "Point"

    class Status(models.TextChoices):
        FOUND = "found", "Found"
        NOT_FOUND = "not_found", "Not found"
        FAILED = "failed", "The map failed"
        ASKING = "asking", "Not all maps asked yet"

    key = models.CharField(max_length=64, unique=True, help_text="Hash of the question: kind, text without case, country.")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    text = models.TextField(help_text="The question as it was sent.")
    country = models.CharField(max_length=2, blank=True, help_text="ISO code of the country that the address lies in.")
    status = models.CharField(max_length=10, choices=Status.choices)
    source = models.CharField(max_length=20, blank=True, help_text="The map that answered.")
    precision = models.CharField(max_length=10, blank=True, help_text="What the map found: a building, a street, or the middle of a place.")
    verdict = models.CharField(max_length=12, blank=True, help_text="Whether the point fits what the address names.")
    reason = models.CharField(max_length=40, blank=True)
    km = models.FloatField(null=True, blank=True, help_text="From what the address names.")
    answer = models.JSONField(default=dict, blank=True)
    missed_by = models.JSONField(default=list, blank=True, help_text="The maps that knew nothing, while others are still to be asked.")
    misses = models.PositiveSmallIntegerField(default=0)
    failures = models.PositiveSmallIntegerField(default=0)
    asked_at = models.DateTimeField()
    ask_at = models.DateTimeField(null=True, blank=True, help_text="From when on it may be asked again, if somebody needs it. Empty: never by itself.")
    used_at = models.DateTimeField(db_index=True, help_text="When somebody last needed it, to the day. Deletion by age goes by this.")

    class Meta:
        db_table = "cfg_geo_map_answer"
        verbose_name = "Answer of the map"
        verbose_name_plural = "Answers of the map"
        ordering = ["-asked_at"]

    def __str__(self) -> str:
        return self.text


class MapRequest(models.Model):
    """
    An address that somebody wants looked up, under the key of who wants it. While it is open, the scheduled task works on it.

    Beside MapAnswer, for several keys can have one address, and one address can take several questions.
    """

    key = models.CharField(max_length=200, unique=True)
    address = models.TextField()
    country = models.CharField(max_length=100, blank=True)
    wanted = models.CharField(max_length=10, blank=True)
    is_open = models.BooleanField(default=True)
    next_at = models.DateTimeField()
    used_at = models.DateTimeField(db_index=True)

    class Meta:
        db_table = "cfg_geo_map_request"
        verbose_name = "Address for the map"
        verbose_name_plural = "Addresses for the map"
        ordering = ["next_at", "id"]
        indexes = [
            models.Index(fields=["next_at", "id"], condition=models.Q(is_open=True), name="cfg_geo_map_request_open_idx"),
        ]

    def __str__(self) -> str:
        return self.address


__all__ = ["Country", "State", "City", "Place", "PlaceName", "MapAnswer", "MapRequest"]
