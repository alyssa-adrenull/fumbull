#!/usr/bin/env python3
"""Exit 0 if an IP address really belongs to a search engine's crawler, so fail2ban leaves it alone.

Uses the check the search engines document: the address's name must be on their domain, and that name must
point back to the same address. A bot that only claims to be Googlebot fails it.
"""
import socket
import sys

DOMAINS = (".googlebot.com", ".google.com", ".search.msn.com", ".applebot.apple.com")


def is_crawler(ip):
    try:
        name = socket.gethostbyaddr(ip)[0].rstrip(".").lower()
        return name.endswith(DOMAINS) and ip in {a[4][0] for a in socket.getaddrinfo(name, None)}
    except OSError:
        return False


if __name__ == "__main__":
    sys.exit(0 if len(sys.argv) == 2 and is_crawler(sys.argv[1]) else 1)
