"""Does a site's form still bring its lead to a person? One signed lead a day follows the whole way and asks each step for its proof.

    from django_cfg.modules import django_form_check as form_check

    check = form_check.mark(request)            # first line of the form's view: None for a visitor
    form_check.prove(check, "mail", "250 ok")   # from the worker that really sent it

See README.md.
"""

from typing import TYPE_CHECKING

from .__cfg__ import FormCheck

if TYPE_CHECKING:
    from .marks import BadMark, Mark, mark, signed
    from .rest import CheckedThrottle, SignedMark
    from .rows import FormCheckQuerySet, FormCheckRow, person_or_check
    from .runs import answer, cannot, fail, prove, recipients

__all__ = ["BadMark", "CheckedThrottle", "FormCheck", "FormCheckQuerySet", "FormCheckRow", "Mark", "SignedMark", "answer", "cannot", "fail", "mark", "person_or_check", "prove",
           "recipients", "signed"]


def __getattr__(name):  # `import django_cfg` reads this package for the config; the rest needs the app registry
    from importlib import import_module

    if name in ("BadMark", "Mark", "signed"):
        return getattr(import_module(f"{__name__}.marks"), name)
    if name in ("CheckedThrottle", "SignedMark"):
        return getattr(import_module(f"{__name__}.rest"), name)
    if name in ("FormCheckQuerySet", "FormCheckRow", "person_or_check"):
        return getattr(import_module(f"{__name__}.rows"), name)
    if name == "mark":
        return import_module(f"{__name__}.marks").mark
    if name in ("answer", "cannot", "fail", "prove", "recipients"):
        return getattr(import_module(f"{__name__}.runs"), name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
