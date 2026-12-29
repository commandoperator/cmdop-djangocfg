"""Whether an address is one of the servers this project runs on: `EdgeConfig.own_addresses`.

Asked before the server requests a URL that somebody else chose. A neighbour on the same machine may trust a request that comes from it, and a
container does not know the machine's public address: only the project can say it.
"""

from __future__ import annotations

import ipaddress

from .public_address import plain_address

HOW_TO_SAY_IT = 'edge = EdgeConfig(own_addresses=["<the server\'s IPv4>", "<its IPv6 network>/64"])'


def own_networks() -> tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...]:
    from .edge import get_edge_config

    return tuple(ipaddress.ip_network(item) for item in get_edge_config().own_addresses)


def is_own_address(address: str) -> bool:
    """In any spelling: mapped, NAT64, uncompressed. Raises ``ValueError`` for what is no numeric address."""
    ip = plain_address(address)
    return any(ip.version == network.version and ip in network for network in own_networks())


def own_addresses_missing() -> bool:
    """True in production when nobody has said the server's addresses: then no check of an address is a whole one."""
    from .state.registry import get_current_config

    return bool(getattr(get_current_config(), "is_production", False)) and not own_networks()


__all__ = ["HOW_TO_SAY_IT", "is_own_address", "own_addresses_missing", "own_networks"]
