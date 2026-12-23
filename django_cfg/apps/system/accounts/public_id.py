"""The two names of a user that may be shown outside: ``public_id`` for machines, ``short_code`` for people.

Neither proves anything: never sign in, grant a right or accept a claim by them.
"""

from __future__ import annotations

import secrets

#: No 0/O and no 1/I, so a code survives being read aloud or copied from a screenshot.
ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
LENGTH = 5


def short_code() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(LENGTH))


def free_short_code(users) -> str:
    """A code that no row of ``users`` has. 32 ** 5 is 33 million, so a second try is rare; the unique index has the last word."""
    for _ in range(20):
        code = short_code()
        if not users.filter(short_code=code).exists():
            return code
    raise RuntimeError("No free short code after 20 tries")
