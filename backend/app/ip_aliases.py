from __future__ import annotations

import ipaddress
import json
import os
import threading
from pathlib import Path


class IpAliasStore:
    """Thread-safe persistent store for custom IP-to-name aliases."""

    def __init__(self, storage_path: Path | None = None) -> None:
        self._storage_path = storage_path
        self._lock = threading.Lock()
        self._aliases: dict[str, str] = {}
        self._load()

    def _load(self) -> None:
        if self._storage_path is None or not self._storage_path.exists():
            return
        try:
            raw = json.loads(self._storage_path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                loaded: dict[str, str] = {}
                for k, v in raw.items():
                    if isinstance(k, str) and isinstance(v, str) and v.strip():
                        try:
                            norm_ip = str(ipaddress.ip_address(k.strip()))
                            loaded[norm_ip] = v.strip()[:80]
                        except ValueError:
                            continue
                self._aliases = loaded
        except Exception:
            self._aliases = {}

    def _save_locked(self) -> None:
        if self._storage_path is None:
            return
        self._storage_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = self._storage_path.with_suffix(".tmp")
        tmp_path.write_text(
            json.dumps(self._aliases, indent=2, sort_keys=True),
            encoding="utf-8",
        )
        os.replace(tmp_path, self._storage_path)

    def get(self, ip: str) -> str | None:
        with self._lock:
            return self._aliases.get(ip)

    def list_all(self) -> dict[str, str]:
        with self._lock:
            return dict(sorted(self._aliases.items()))

    def set(self, ip: str, name: str) -> dict[str, str]:
        try:
            norm_ip = str(ipaddress.ip_address(ip.strip()))
        except ValueError as exc:
            raise ValueError("Ungültige IP-Adresse") from exc

        cleaned_name = name.strip()
        if not cleaned_name or len(cleaned_name) > 80:
            raise ValueError("Name muss zwischen 1 und 80 Zeichen lang sein")

        with self._lock:
            self._aliases[norm_ip] = cleaned_name
            self._save_locked()
            return dict(sorted(self._aliases.items()))

    def delete(self, ip: str) -> dict[str, str]:
        try:
            norm_ip = str(ipaddress.ip_address(ip.strip()))
        except ValueError:
            norm_ip = ip.strip()

        with self._lock:
            if norm_ip in self._aliases:
                del self._aliases[norm_ip]
                self._save_locked()
            return dict(sorted(self._aliases.items()))
