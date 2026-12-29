"""A package whose exports are loaded when the first of them is asked for: they stand in its `_facade.py`, `__getattr__` calls `resolve`."""

from __future__ import annotations

import sys
from importlib import import_module
from importlib.util import find_spec
from typing import Any


def resolve(package: str, name: str) -> Any:
    """`package.name`: a submodule, or a name of `package._facade`. Kept on the package, so it is asked for once."""
    if name.startswith("__"):
        raise AttributeError(f"module {package!r} has no attribute {name!r}")
    # A submodule first and alone: loading the facade for it would import a module that is itself waiting for this one.
    if find_spec(f"{package}.{name}") is not None:
        return import_module(f"{package}.{name}")
    facade = import_module(f"{package}._facade")
    try:
        value = getattr(facade, name)
    except AttributeError:
        raise AttributeError(f"module {package!r} has no attribute {name!r}") from None
    setattr(sys.modules[package], name, value)
    return value
