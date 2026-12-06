# Geo reference data

Installing Django-CFG installs the upstream `countrystatecity-countries==3.1.0` data distribution. Its `release.json` identifies Countries States Cities Database export `v5.2.0-export.1` at commit `9b255c45fc53e02a8dff547d88558d4fe91784d5`. The country file and country/state city shards cover 250 countries, 5,327 states and 156,169 cities. The upstream package carries its licence and source-specific notices. [Upstream distribution](https://pypi.org/project/countrystatecity-countries/3.1.0/) · [Source release](https://github.com/dr5hn/countries-states-cities-database/releases/tag/v5.2.0-export.1)

Django-CFG reads the installed JSON using package metadata. It keeps the upstream IDs and nullable state links, translates the package's phone and state code fields, and reads numeric time zone offsets as integers. The loader reads existing loose `countries.json`, `states.json` or `cities.json` files when available. A forced import bypasses those files. Clearing the cache removes only those three names.

## Nationality labels

Data by Countries States Cities Database and contributors. `nationalities.csv` contains the ISO2 code and nationality from each of the 250 country records in upstream v3.1. The corresponding country fields in the v5.2.0 export match those 250 pairs. The data is available under [ODbL 1.0](LICENSE-ODbL.txt) and the individual contents under [DbCL 1.0](LICENSE-DbCL.txt). [Pinned country table](https://raw.githubusercontent.com/dr5hn/countries-states-cities-database/45317db322374f1dd50a521d3a1b73b19b99e6f1/json/countries.json) · [Upstream attribution](https://github.com/dr5hn/countries-states-cities-database/blob/45317db322374f1dd50a521d3a1b73b19b99e6f1/README.md#-license)

To reproduce the CSV from that file, verify the input digest, sort the `(iso2, nationality)` pairs by ISO2, and write them using Python's `csv.writer` with UTF-8 encoding, LF line endings and no header. A dependency update should compare all model fields and IDs against the new export, check state-less cities, and recheck this projection and attribution.

| Resource | SHA-256 |
| --- | --- |
| Installed upstream 3.1.0 wheel | `6f1308c7d67ed99ec6b3a5d5f8cf00f54d0ee73748abef872a6fa87cd78f6f50` |
| Upstream 3.1.0 source distribution | `61908f7e10b93a0612e434e86b060726666b0f29eb303d4d0d37a1ec525256f2` |
| v5.2.0-export.1 countries.json | `43df689ce9303665de103f0643b2b633adb1dca8320bf49db5d1df4b30c3a182` |
| v5.2.0-export.1 states.json | `9ff8201f31e374ba2a1173cd3203d45fc72a365d87e446d3c66ea9d90bda34c7` |
| v5.2.0-export.1 json-cities.json.gz | `3d7e1a11440ae6eeaaa8ce2bbb8345ad5357085f93cbee2ad2d0f24680e7e87d` |
| Upstream v3.1 countries.json | `012eb116f1577e2016ec4b61c8c9e157675b69d9ccca0cc165f0d987dc3baa8d` |
| nationalities.csv | `c7669b415abab9d16cb32b41f5b5e438d72f8994c0458603b0d736e2d03a181a` |
| v3.1 LICENSE | `6042621cae96bbce3a10739b480a074e25b0ea23025c00d7874582ad2c47b780` |
| v3.1 .github/CONTENT_LICENSE | `a0bbc98a715ce64e0fba7adfb3ae79b0dc4e3214bd7b7c44680f3b064a242764` |
