"""Read the pinned country/state/city data distribution without importing its SDK."""

import csv
import json
from collections.abc import Iterator
from importlib.metadata import distribution
from importlib.resources import files


def installed_rows(filename: str, country_codes: set[str] | None = None) -> Iterator[dict]:
    dataset = distribution("countrystatecity-countries")
    if filename == "countries.json":
        nationalities = files("django_cfg.apps.tools.geo").joinpath("data", "nationalities.csv")
        with nationalities.open("r", encoding="utf-8") as source:
            names = dict(csv.reader(source))
        table = dataset.locate_file("countrystatecity_countries/data/countries.json")
        for country in json.loads(table.read_text(encoding="utf-8")):
            country["nationality"] = names[country["iso2"]]
            country["phonecode"] = country["phone_code"]
            for zone in country["timezones"]:
                zone["gmtOffset"] = int(zone["gmtOffset"])
            yield country
        return

    # RECORD lists both per-state city files and country-level files for
    # cities without a state. Only open the shards the project requested.
    entries = dataset.files
    if entries is None:
        raise RuntimeError("Installed Geo dataset is missing its file manifest")
    for path in entries:
        if path.name != filename or path.parts[:3] != ("countrystatecity_countries", "data", "by-country"):
            continue
        if country_codes and path.parts[3] not in country_codes:
            continue
        for row in json.loads(path.read_text(encoding="utf-8")):
            if filename == "states.json":
                row["iso2"] = row["state_code"]
            yield row
