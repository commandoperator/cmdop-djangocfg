"""
Reading the files of GeoNames: from its server, or from a folder where they already are.

A file is data from outside. It is read line by line, never unpacked to the disk, and anything that is not as the readme of
GeoNames says (https://download.geonames.org/export/dump/readme.txt) stops the country it belongs to.
"""

from __future__ import annotations

import tempfile
import time
import zipfile
import zlib
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import BinaryIO, NamedTuple

import httpx

from django_cfg.core import egress

from .utils import validate_coordinates

URL = "https://download.geonames.org/export/dump/"
ADMIN1_FILE = "admin1CodesASCII.txt"

#: The largest country is about 70 MB packed and 400 MB unpacked.
MAX_DOWNLOAD_BYTES = 200 * 1024 * 1024
MAX_UNPACKED_BYTES = 1024 * 1024 * 1024
#: 10,000 letters of other names and the rest of the columns.
MAX_LINE_BYTES = 64 * 1024
#: For each answer of the server, and for one whole file.
TIMEOUT_SECONDS = 30
MAX_SECONDS = 15 * 60

_COLUMNS = 19
_MAX_NAME = 200
#: A place with so many people is a town also where it is the seat of nothing.
_TOWN_POPULATION = 5_000
_SEATS = ("PPLA", "PPLC", "PPLG")
_NOT_LOADED = {"PPLH", "PPLQ", "PPLW"}  # not there any more: historical, abandoned, destroyed
_KINDS = {
    "T.ISL": "island", "T.ISLS": "island", "T.BCH": "beach", "T.BCHS": "beach",
    "H.BAY": "bay", "H.COVE": "bay", "H.MRNA": "marina", "S.RSRT": "resort", "P.PPLX": "district", "A.ADM2": "division",
}


class GeoNamesError(Exception):
    """A file of GeoNames that cannot be fetched or is not what it should be."""


class Feature(NamedTuple):
    """One line of a country file, as far as we use it."""

    id: int
    name: str
    ascii_name: str
    other_names: tuple[str, ...]
    latitude: float
    longitude: float
    feature: str  # class and code, "P.PPL"
    admin1: str
    admin2: str
    population: int

    @property
    def kind(self) -> str | None:
        """What `Place` calls it; None for what is never loaded."""
        feature_class, code = self.feature.split(".", 1)
        if feature_class != "P" or code == "PPLX":
            return _KINDS.get(self.feature)
        if code in _NOT_LOADED:
            return None
        return "town" if code.startswith(_SEATS) or self.population >= _TOWN_POPULATION else "village"


class Admin1(NamedTuple):
    """A division of the first level: a province, a parish, sometimes an island."""

    code: str
    name: str
    ascii_name: str
    id: int


class GeoNamesFiles:
    """The files of one run. Without `folder` they are fetched, and each is thrown away when its country is done."""

    def __init__(self, folder: Path | None = None) -> None:
        self._folder = folder
        self._admin1: dict[str, dict[str, Admin1]] | None = None

    @contextmanager
    def country(self, code: str) -> Iterator[CountryFile]:
        admin1 = self._all_admin1().get(code, {})
        if self._folder:
            yield CountryFile(code, self._in_folder(f"{code}.zip", f"{code}.txt"), admin1)
            return
        with tempfile.TemporaryDirectory(prefix="geonames-") as folder:
            yield CountryFile(code, _download(f"{code}.zip", Path(folder)), admin1)

    def _in_folder(self, *names: str) -> Path:
        for name in names:
            if (path := self._folder / name).is_file():
                return path
        raise GeoNamesError(f"There is no {' or '.join(names)} in {self._folder}.")

    def _all_admin1(self) -> dict[str, dict[str, Admin1]]:
        """By country and code."""
        if self._admin1 is None:
            if self._folder:
                self._admin1 = _read_admin1(self._in_folder(ADMIN1_FILE))
            else:
                with tempfile.TemporaryDirectory(prefix="geonames-") as folder:
                    self._admin1 = _read_admin1(_download(ADMIN1_FILE, Path(folder)))
        return self._admin1


class CountryFile:
    """The places of one country. `features` reads the file anew each time and holds one line in memory."""

    def __init__(self, code: str, path: Path, admin1: dict[str, Admin1]) -> None:
        self.code = code
        self.admin1 = admin1
        self._path = path

    def features(self) -> Iterator[Feature]:
        with self._open() as source:
            empty = True
            for number, line in _lines(source, self._path.name):
                empty = False
                try:
                    yield _feature(line, self.code)
                except ValueError as error:
                    raise GeoNamesError(f"{self._path.name}, line {number}: {error}") from error
        if empty:
            raise GeoNamesError(f"{self._path.name} is empty.")

    @contextmanager
    def _open(self) -> Iterator[BinaryIO]:
        if self._path.suffix != ".zip":
            with self._path.open("rb") as source:
                yield source
            return
        try:
            with zipfile.ZipFile(self._path) as archive, archive.open(self._member(archive)) as source:
                yield source
        except (zipfile.BadZipFile, zlib.error, EOFError, RuntimeError, NotImplementedError) as error:
            raise GeoNamesError(f"{self._path.name} is not a sound zip: {error}") from error

    def _member(self, archive: zipfile.ZipFile) -> zipfile.ZipInfo:
        """The one file we expect. Nothing else in the archive is opened, and no name in it is used as a path."""
        expected = [info for info in archive.infolist() if info.filename == f"{self.code}.txt"]
        others = [info for info in archive.infolist() if info.filename not in (f"{self.code}.txt", "readme.txt")]
        if len(expected) != 1 or others:
            raise GeoNamesError(f"{self._path.name} should hold {self.code}.txt and nothing but a readme beside it.")
        if expected[0].file_size > MAX_UNPACKED_BYTES:
            raise GeoNamesError(f"{self._path.name} unpacks to more than {MAX_UNPACKED_BYTES // 1024 ** 2} MB.")
        return expected[0]


def _download(name: str, folder: Path) -> Path:
    """Fetch one file. No redirect is followed: the address is a fixed one."""
    path, size, started = folder / name, 0, time.monotonic()
    try:
        with httpx.stream("GET", URL + name, timeout=TIMEOUT_SECONDS, **egress.httpx_kwargs(URL)) as answer, path.open("wb") as target:
            if answer.status_code != 200:
                raise GeoNamesError(f"{URL}{name} answered {answer.status_code}.")
            for chunk in answer.iter_bytes():
                size += len(chunk)
                if size > MAX_DOWNLOAD_BYTES:
                    raise GeoNamesError(f"{URL}{name} is larger than {MAX_DOWNLOAD_BYTES // 1024 ** 2} MB.")
                if time.monotonic() - started > MAX_SECONDS:
                    raise GeoNamesError(f"{URL}{name} took longer than {MAX_SECONDS // 60} minutes.")
                target.write(chunk)
    except httpx.HTTPError as error:
        raise GeoNamesError(f"{URL}{name} could not be fetched: {error or type(error).__name__}") from error
    return path


def _lines(source: BinaryIO, name: str) -> Iterator[tuple[int, str]]:
    size = number = 0
    while line := source.readline(MAX_LINE_BYTES):
        number += 1
        size += len(line)
        if len(line) == MAX_LINE_BYTES or size > MAX_UNPACKED_BYTES:
            raise GeoNamesError(f"{name}, line {number}: too long.")
        try:
            text = line.decode("utf-8").rstrip("\r\n")
        except UnicodeDecodeError as error:
            raise GeoNamesError(f"{name}, line {number}: not UTF-8.") from error
        if "\0" in text:
            raise GeoNamesError(f"{name}, line {number}: not text.")
        if text:
            yield number, text


def _feature(line: str, country: str) -> Feature:
    columns = line.split("\t")
    if len(columns) != _COLUMNS:
        raise ValueError(f"{len(columns)} columns instead of {_COLUMNS}")
    if columns[8] != country:
        raise ValueError(f"the place is in {columns[8]!r} and not in {country}")
    latitude, longitude = float(columns[4]), float(columns[5])
    if not validate_coordinates(latitude, longitude):
        raise ValueError("no such point")
    population = int(columns[14] or 0)
    if not 0 <= population < 10 ** 11:
        raise ValueError("no such population")
    name = columns[1].strip()
    if not name or len(name) > _MAX_NAME:
        raise ValueError("no usable name")
    return Feature(
        id=int(columns[0]), name=name, ascii_name=columns[2].strip(), other_names=tuple(filter(None, map(str.strip, columns[3].split(",")))),
        latitude=latitude, longitude=longitude, feature=f"{columns[6]}.{columns[7]}", admin1=columns[10], admin2=columns[11], population=population,
    )


def _read_admin1(path: Path) -> dict[str, dict[str, Admin1]]:
    found: dict[str, dict[str, Admin1]] = {}
    with path.open("rb") as source:
        for number, line in _lines(source, path.name):
            columns = line.split("\t")
            country, _, code = columns[0].partition(".")
            if len(columns) != 4 or not code or not columns[1].strip() or len(columns[1]) > _MAX_NAME or not columns[3].isdecimal():
                raise GeoNamesError(f"{path.name}, line {number}: not a code, a name, its ASCII form and a number.")
            found.setdefault(country, {})[code] = Admin1(code, columns[1].strip(), columns[2].strip(), int(columns[3]))
    return found


__all__ = ["Admin1", "CountryFile", "Feature", "GeoNamesError", "GeoNamesFiles"]
