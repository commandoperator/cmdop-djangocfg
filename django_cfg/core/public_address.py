"""Whether a numeric address is one of the public internet: asked before the server requests a URL that somebody else chose.

``ipaddress.is_global`` alone is not enough: it calls an IPv6 address global that carries an inner IPv4 one, the old site-local range, and an address
that a cloud answers on from inside. So IPv6 is let through by what is handed out for the internet (``2000::/3``), and not by what is known to be inner.
"""

from __future__ import annotations

import ipaddress

_INTERNET_V6 = ipaddress.ip_network("2000::/3")
_NAT64 = ipaddress.ip_network("64:ff9b::/96")  # how a host with IPv6 only reaches an IPv4 one; judged by that one
_NEVER_V6 = (ipaddress.ip_network("3fff::/20"), ipaddress.ip_network("2001:20::/28"))  # documentation, names without a route
# Python before 3.12.4 calls some of the first public, and a cloud answers there from inside; the second is retired.
_NEVER_V4 = (ipaddress.ip_network("192.0.0.0/24"), ipaddress.ip_network("192.88.99.0/24"))
_ISATAP = (b"\x00\x00\x5e\xfe", b"\x02\x00\x5e\xfe")
_CLOUD = frozenset({ipaddress.ip_address("168.63.129.16")})  # Azure's own services, on a public address


def plain_address(address: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address:
    """The address that is meant: the IPv4 one inside a mapped or a NAT64 address. Raises ``ValueError`` for what is no numeric address."""
    ip = ipaddress.ip_address(address.split("%", 1)[0])
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped is not None:
            return ip.ipv4_mapped
        if ip in _NAT64:
            return ipaddress.IPv4Address(ip.packed[12:])
    return ip


def is_public_address(address: str) -> bool:
    """Raises ``ValueError`` for what is no numeric address. A name has to be resolved first, and every address of it asked."""
    ip = plain_address(address)
    if isinstance(ip, ipaddress.IPv6Address):
        if ip not in _INTERNET_V6 or any(ip in net for net in _NEVER_V6) or ip.sixtofour is not None or ip.teredo is not None or ip.packed[8:12] in _ISATAP:
            return False
    return ip.is_global and not ip.is_multicast and ip not in _CLOUD and not any(ip in net for net in _NEVER_V4)


__all__ = ["is_public_address", "plain_address"]
