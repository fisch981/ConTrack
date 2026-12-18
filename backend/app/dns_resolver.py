from __future__ import annotations

import socket
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from .ip_aliases import IpAliasStore


@dataclass
class _CacheEntry:
    hostname: str | None
    expires_at: float


class AsyncReverseDnsResolver:
    """Thread-safe non-blocking reverse-DNS resolver with TTL cache."""

    def __init__(
        self,
        positive_ttl: float = 300.0,
        negative_ttl: float = 60.0,
        timeout_seconds: float = 1.5,
        max_concurrent: int = 16,
        alias_store: IpAliasStore | None = None,
    ) -> None:
        self._positive_ttl = positive_ttl
        self._negative_ttl = negative_ttl
        self._timeout = timeout_seconds
        self._alias_store = alias_store
        self._lock = threading.Lock()
        self._cache: dict[str, _CacheEntry] = {}
        self._inflight: set[str] = set()
        self._executor = ThreadPoolExecutor(
            max_workers=max_concurrent,
            thread_name_prefix="contrack-rdns",
        )

    def get_cached_or_schedule(self, ip: str) -> str | None:
        """Return custom alias, cached hostname, or schedule background lookup."""
        if self._alias_store is not None:
            alias = self._alias_store.get(ip)
            if alias:
                return alias
        now = time.monotonic()
        with self._lock:
            entry = self._cache.get(ip)
            if entry is not None and entry.expires_at > now:
                return entry.hostname

            if ip not in self._inflight:
                self._inflight.add(ip)
                self._executor.submit(self._resolve_ip, ip)

            return entry.hostname if entry else None

    def _resolve_ip(self, ip: str) -> None:
        hostname: str | None = None
        prev_timeout = socket.getdefaulttimeout()
        try:
            socket.setdefaulttimeout(self._timeout)
            result = socket.gethostbyaddr(ip)
            if result and result[0]:
                hostname = result[0].rstrip(".")
        except Exception:
            hostname = None
        finally:
            socket.setdefaulttimeout(prev_timeout)
            ttl = self._positive_ttl if hostname else self._negative_ttl
            with self._lock:
                self._cache[ip] = _CacheEntry(
                    hostname=hostname,
                    expires_at=time.monotonic() + ttl,
                )
                self._inflight.discard(ip)

    def close(self) -> None:
        self._executor.shutdown(wait=False, cancel_futures=True)
