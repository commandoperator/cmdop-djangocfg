"""Wrong guesses of others must not shut out the right code of an account with a fixed one for a day.

Everybody's limit counts by account: fifteen wrong codes a day, whoever typed them. Any other person asks for a new code tomorrow and
loses little. A store's reviewer has one code and one day, and others of the store type wrong ones before them.

So such an account has two more rules:

* A network from which it has signed in rightly has a few tries of its own, whatever the others have used up. A stranger gains nothing:
  to have such a network they must have known the code.
* A project may raise the day's total for the time of a review (``test_accounts.wrong_tries_a_day``, until ``wrong_tries_until``). Then no single network may use more
  than a few of them. Off by default: with four digits each hundred tries a day are one chance in a hundred that somebody gets in.
"""

from __future__ import annotations

from datetime import timedelta

from django.utils import timezone

from .brute_force_service import CodeGuessLimit, DayTries, OTPVerifyThrottle, _hash_identifier, _hash_mailbox

#: As long as sign-ins are kept with their address.
KNOWN_FOR_DAYS = 90
#: The latest ones only: each has tries of its own, so their number is part of what a guesser may use.
MOST_NETWORKS = 5
TRIES_OF_A_NETWORK = 5


def rules(email: str, ip_address: str | None) -> tuple[DayTries, ...]:
    """What a try on this account from this network is counted by, the account's own total last. Empty for every ordinary account: then
    ``CodeGuessLimit`` and the lock of fifteen minutes hold. Asks the settings first, so an ordinary account costs no query."""
    from django_cfg.core.state import get_current_config

    from ..models import CustomUser
    from .fixed_codes import fixed_code

    settings = getattr(get_current_config(), "test_accounts", None)
    if settings is None or settings.code_for(email) is None:
        return ()
    user = CustomUser.objects.by_email(email)
    if fixed_code(user) is None:
        return ()
    network = _network_of(ip_address)
    of_the_network = DayTries(f"otp:verify_day_net:{_hash_mailbox(email)}:{_hash_identifier(network)}", TRIES_OF_A_NETWORK)
    if network and network in _known_networks(user):
        return (of_the_network,)
    raised = settings.raised_total(timezone.now().date())
    return (of_the_network, DayTries(CodeGuessLimit._key(email), raised)) if raised else ()


def _known_networks(user) -> list[str]:
    from ..models import UserActivity
    from ..models.choices import ActivityType

    addresses = UserActivity.objects.filter(
        user=user, activity_type=ActivityType.LOGIN, created_at__gte=timezone.now() - timedelta(days=KNOWN_FOR_DAYS),
    ).order_by("-created_at").values_list("ip_address", flat=True)[:200]
    return list(dict.fromkeys(filter(None, map(_network_of, addresses))))[:MOST_NETWORKS]


def _network_of(ip_address: str | None) -> str:
    """IPv4 /24, IPv6 /48; "" for an address that says nothing about the person: an inner one, or a server of this project."""
    from django_cfg.core.own_address import is_own_address

    from .registration import _network

    network = _network(ip_address or "", 24, 48)  # "" for what is no address at all
    return "" if not network or is_own_address(ip_address) else network


def take(tries: tuple[DayTries, ...]) -> int:
    """One try of each; its number in the last, or 0 when one of them has none left. Then the others get theirs back."""
    number = 0
    for n, one in enumerate(tries):
        number = one.take()
        if not number:
            for taken in tries[:n]:
                taken.give_back()
            return 0
    return number


def closed(email: str, ip_address: str | None) -> tuple[bool, int]:
    """(no code is taken for this address now, seconds until there is again)"""
    tries = rules(email, ip_address)
    if tries:
        return _any(tries)
    locked, retry_after = OTPVerifyThrottle.is_locked(email)
    paused, until_tomorrow = CodeGuessLimit.used_up(email)
    return locked or paused, max(retry_after, until_tomorrow)


def day_used_up(email: str, ip_address: str | None) -> tuple[bool, int]:
    """(a code asked for now could not be used today, seconds until it could)"""
    return _any(rules(email, ip_address) or (CodeGuessLimit.of(email),))


def _any(tries: tuple[DayTries, ...]) -> tuple[bool, int]:
    states = [one.used_up() for one in tries]
    return any(state for state, _ in states), max(seconds for _, seconds in states)


__all__ = ["closed", "day_used_up", "rules", "take"]
