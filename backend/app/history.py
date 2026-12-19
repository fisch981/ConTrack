from __future__ import annotations

import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path

from .dns_resolver import AsyncReverseDnsResolver
from .docker_collector import _is_private_ip, is_tailscale_ip
from .models import (
    BlockedAttempt,
    ConnectionEdge,
    ContainerBlockedCounter,
    ExternalNode,
    TopologySnapshot,
)


def _parse_iso(ts: str) -> float:
    if not ts:
        return 0.0
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0.0


class ConnectionHistoryStore:
    """Persistent retention store preserving recently seen edges across restarts."""

    def __init__(
        self,
        max_retention_seconds: int = 604800,
        max_edges: int = 5000,
        storage_path: Path | None = None,
        dns_resolver: AsyncReverseDnsResolver | None = None,
        alias_store=None,
    ) -> None:
        self._max_retention = max(60, max_retention_seconds)
        self._max_edges = max(100, max_edges)
        self._storage_path = storage_path
        self._dns = dns_resolver
        self._alias_store = alias_store
        self._edges: dict[str, ConnectionEdge] = {}
        self._externals: dict[str, ExternalNode] = {}
        self._blocked_attempts: dict[str, BlockedAttempt] = {}
        self._blocked_counters: dict[str, ContainerBlockedCounter] = {}
        self._container_names: dict[str, str] = {}
        self._dirty = False
        self._last_save_mono = 0.0
        self._load()

    def _load(self) -> None:
        if self._storage_path is None or not self._storage_path.exists():
            return
        try:
            raw = json.loads(self._storage_path.read_text(encoding="utf-8"))
            now_ts = datetime.now(timezone.utc).timestamp()

            names = raw.get("container_names") or {}
            if isinstance(names, dict):
                self._container_names = {str(k): str(v) for k, v in names.items()}

            for item in raw.get("edges") or []:
                edge = ConnectionEdge.model_validate(item)
                last_ts = _parse_iso(edge.last_seen)
                if now_ts - last_ts <= self._max_retention:
                    self._edges[edge.id] = edge.model_copy(update={"is_active": False})

            for item in raw.get("externals") or []:
                ext = ExternalNode.model_validate(item)
                last_ts = _parse_iso(ext.last_seen)
                if not ext.last_seen or now_ts - last_ts <= self._max_retention:
                    self._externals[ext.id] = ext.model_copy(update={"is_active": False})

            for item in raw.get("blocked_attempts") or []:
                blk = BlockedAttempt.model_validate(item)
                last_ts = _parse_iso(blk.last_seen)
                if now_ts - last_ts <= self._max_retention:
                    self._blocked_attempts[blk.id] = blk.model_copy(update={"is_active": False})

            for item in raw.get("blocked_counters") or []:
                cnt = ContainerBlockedCounter.model_validate(item)
                if "host" in cnt.networks or (cnt.no_route_count == 0 and cnt.tcp_fail_count == 0):
                    continue
                last_ts = _parse_iso(cnt.last_seen)
                if now_ts - last_ts <= self._max_retention:
                    self._blocked_counters[cnt.container_id] = cnt
        except Exception:
            # Corrupt or incompatible cache file should not prevent startup
            self._edges.clear()
            self._externals.clear()
            self._blocked_attempts.clear()
            self._blocked_counters.clear()
            self._container_names.clear()

    def save(self) -> None:
        if self._storage_path is None or not self._dirty:
            return
        try:
            self._storage_path.parent.mkdir(parents=True, exist_ok=True)
            payload = {
                "container_names": self._container_names,
                "edges": [e.model_dump() for e in self._edges.values()],
                "externals": [ext.model_dump() for ext in self._externals.values()],
                "blocked_attempts": [b.model_dump() for b in self._blocked_attempts.values()],
                "blocked_counters": [c.model_dump() for c in self._blocked_counters.values()],
            }
            tmp_path = self._storage_path.with_suffix(".tmp")
            tmp_path.write_text(json.dumps(payload), encoding="utf-8")
            os.replace(tmp_path, self._storage_path)
            self._dirty = False
            self._last_save_mono = time.monotonic()
        except Exception:
            pass

    def merge(self, snapshot: TopologySnapshot) -> TopologySnapshot:
        now_iso = snapshot.timestamp
        now_ts = _parse_iso(now_iso) or datetime.now(timezone.utc).timestamp()

        # Track current container ID <-> name & IP mapping so recreated containers keep history
        name_to_current_id: dict[str, str] = {}
        ip_to_container_id: dict[str, str] = {}
        current_ids: set[str] = set()
        for c in snapshot.containers:
            current_ids.add(c.id)
            name_to_current_id[c.name] = c.id
            for net in c.networks:
                if net.ip_address:
                    ip_to_container_id[net.ip_address] = c.id
            if self._container_names.get(c.id) != c.name:
                self._container_names[c.id] = c.name
                self._dirty = True

        # Remap stored historical edges if a container was recreated or an external IP now belongs to a container
        if self._edges:
            remapped: dict[str, ConnectionEdge] = {}
            for edge_id, edge in self._edges.items():
                new_src = edge.source
                new_dst = edge.target
                new_is_external = edge.is_external
                new_hostname = edge.target_hostname
                changed = False
                if new_src not in current_ids:
                    old_name = self._container_names.get(new_src)
                    if old_name and old_name in name_to_current_id:
                        new_src = name_to_current_id[old_name]
                        changed = True
                if new_is_external and edge.target_ip in ip_to_container_id:
                    new_dst = ip_to_container_id[edge.target_ip]
                    new_is_external = False
                    new_hostname = None
                    changed = True
                elif not new_is_external and new_dst not in current_ids:
                    old_name = self._container_names.get(new_dst)
                    if old_name and old_name in name_to_current_id:
                        new_dst = name_to_current_id[old_name]
                        changed = True
                if changed:
                    dst_part = new_dst if new_is_external else new_dst[:12]
                    new_id = f"{new_src[:12]}->{dst_part}:{edge.target_port}/{edge.protocol}"
                    updated = edge.model_copy(
                        update={
                            "id": new_id,
                            "source": new_src,
                            "target": new_dst,
                            "is_external": new_is_external,
                            "target_hostname": new_hostname,
                        }
                    )
                    existing = remapped.get(new_id)
                    if existing is not None:
                        remapped[new_id] = existing.model_copy(
                            update={
                                "is_active": existing.is_active or updated.is_active,
                                "first_seen": min(existing.first_seen, updated.first_seen)
                                if existing.first_seen and updated.first_seen
                                else (existing.first_seen or updated.first_seen),
                                "last_seen": max(existing.last_seen, updated.last_seen)
                                if existing.last_seen and updated.last_seen
                                else (existing.last_seen or updated.last_seen),
                                "count": max(existing.count, updated.count),
                            }
                        )
                    else:
                        remapped[new_id] = updated
                    self._dirty = True
                else:
                    remapped[edge_id] = edge
            self._edges = remapped

        # Remove any external nodes whose IP now belongs to a running container
        for ext_id, ext in list(self._externals.items()):
            if ext.ip in ip_to_container_id:
                self._externals.pop(ext_id, None)
                self._dirty = True

        seen_edge_ids: set[str] = set()
        for edge in snapshot.edges:
            seen_edge_ids.add(edge.id)
            prev = self._edges.get(edge.id)
            first_seen = (
                (prev.first_seen if prev and prev.first_seen else None)
                or edge.first_seen
                or now_iso
            )
            if edge.is_active:
                last_seen = edge.last_seen or now_iso
                self._edges[edge.id] = edge.model_copy(
                    update={
                        "is_active": True,
                        "first_seen": first_seen,
                        "last_seen": last_seen,
                    }
                )
                self._dirty = True
            else:
                # TIME_WAIT / closing socket: only bump last_seen if new or previously active
                if prev is None or prev.is_active:
                    last_seen = edge.last_seen or now_iso
                    self._edges[edge.id] = edge.model_copy(
                        update={
                            "is_active": False,
                            "first_seen": first_seen,
                            "last_seen": last_seen,
                        }
                    )
                    self._dirty = True

        live_ext_ids: set[str] = set()
        for ext in snapshot.external_nodes:
            live_ext_ids.add(ext.id)
            prev_ext = self._externals.get(ext.id)
            if ext.is_active or prev_ext is None or prev_ext.is_active:
                self._externals[ext.id] = ext.model_copy(
                    update={
                        "is_active": ext.is_active,
                        "last_seen": ext.last_seen or now_iso,
                    }
                )
                self._dirty = True

        # Mark non-seen edges as historical and prune expired entries
        expired_ids: list[str] = []
        for edge_id, stored in self._edges.items():
            if edge_id in seen_edge_ids:
                continue
            last_ts = _parse_iso(stored.last_seen)
            if now_ts - last_ts > self._max_retention:
                expired_ids.append(edge_id)
            elif stored.is_active:
                self._edges[edge_id] = stored.model_copy(update={"is_active": False})
                self._dirty = True

        for edge_id in expired_ids:
            self._edges.pop(edge_id, None)
            self._dirty = True

        # Enforce max_edges cap by evicting oldest historical edges first
        if len(self._edges) > self._max_edges:
            historical = [
                (eid, _parse_iso(e.last_seen))
                for eid, e in self._edges.items()
                if not e.is_active
            ]
            historical.sort(key=lambda item: item[1])
            excess = len(self._edges) - self._max_edges
            for eid, _ in historical[:excess]:
                self._edges.pop(eid, None)
            self._dirty = True

        # Enrich historical external edges & nodes with custom aliases, gateway labels, or reverse-DNS
        gateway_labels: dict[str, str] = {}
        for net in snapshot.networks:
            if net.gateway:
                gateway_labels[net.gateway] = f"Docker-Gateway ({net.name})"

        for eid, e in list(self._edges.items()):
            if not e.is_external:
                continue
            alias = self._alias_store.get(e.target_ip) if self._alias_store is not None else None
            preferred = alias or gateway_labels.get(e.target_ip)
            if preferred and e.target_hostname != preferred:
                self._edges[eid] = e.model_copy(update={"target_hostname": preferred})
                self._dirty = True
            elif not e.target_hostname and self._dns is not None:
                resolved = self._dns.get_cached_or_schedule(e.target_ip)
                if resolved:
                    self._edges[eid] = e.model_copy(update={"target_hostname": resolved})
                    self._dirty = True
        for ext_id, ext in list(self._externals.items()):
            updates: dict[str, object] = {}
            expected_ts = is_tailscale_ip(ext.ip)
            expected_priv = False if expected_ts else _is_private_ip(ext.ip)
            if ext.is_tailscale != expected_ts:
                updates["is_tailscale"] = expected_ts
            if ext.is_private != expected_priv:
                updates["is_private"] = expected_priv

            alias = self._alias_store.get(ext.ip) if self._alias_store is not None else None
            preferred = alias or gateway_labels.get(ext.ip)
            if preferred and ext.hostname != preferred:
                updates["hostname"] = preferred
            elif not ext.hostname and self._dns is not None:
                resolved = self._dns.get_cached_or_schedule(ext.ip)
                if resolved:
                    updates["hostname"] = resolved
            if updates:
                self._externals[ext_id] = ext.model_copy(update=updates)
                self._dirty = True

        # Remap, merge & prune blocked_attempts
        if self._blocked_attempts:
            remapped_blk: dict[str, BlockedAttempt] = {}
            for blk_id, blk in self._blocked_attempts.items():
                new_src = blk.source
                new_dst = blk.target_container_id
                changed = False
                if new_src not in current_ids:
                    old_name = self._container_names.get(new_src)
                    if old_name and old_name in name_to_current_id:
                        new_src = name_to_current_id[old_name]
                        changed = True
                if new_dst and new_dst not in current_ids:
                    old_name = self._container_names.get(new_dst)
                    if old_name and old_name in name_to_current_id:
                        new_dst = name_to_current_id[old_name]
                        changed = True
                if changed:
                    new_id = f"blk:{new_src[:12]}->{blk.target_ip}:{blk.target_port}/{blk.protocol}"
                    remapped_blk[new_id] = blk.model_copy(
                        update={"id": new_id, "source": new_src, "target_container_id": new_dst}
                    )
                    self._dirty = True
                else:
                    remapped_blk[blk_id] = blk
            self._blocked_attempts = remapped_blk

        seen_blk_ids: set[str] = set()
        for blk in snapshot.blocked_attempts:
            seen_blk_ids.add(blk.id)
            prev_blk = self._blocked_attempts.get(blk.id)
            first_seen = (
                (prev_blk.first_seen if prev_blk and prev_blk.first_seen else None)
                or blk.first_seen
                or now_iso
            )
            if prev_blk is None:
                self._blocked_attempts[blk.id] = blk.model_copy(
                    update={"is_active": True, "first_seen": first_seen, "last_seen": now_iso}
                )
            elif not prev_blk.is_active:
                self._blocked_attempts[blk.id] = blk.model_copy(
                    update={
                        "count": prev_blk.count + 1,
                        "is_active": True,
                        "first_seen": first_seen,
                        "last_seen": now_iso,
                    }
                )
            else:
                self._blocked_attempts[blk.id] = blk.model_copy(
                    update={
                        "count": prev_blk.count,
                        "is_active": True,
                        "first_seen": first_seen,
                        "last_seen": now_iso,
                    }
                )
            self._dirty = True

        for blk_id in list(self._blocked_attempts.keys()):
            if blk_id in seen_blk_ids:
                continue
            stored_blk = self._blocked_attempts[blk_id]
            if now_ts - _parse_iso(stored_blk.last_seen) > self._max_retention:
                self._blocked_attempts.pop(blk_id, None)
                self._dirty = True
            elif stored_blk.is_active:
                self._blocked_attempts[blk_id] = stored_blk.model_copy(update={"is_active": False})
                self._dirty = True

        if self._dns is not None:
            for blk_id, blk in list(self._blocked_attempts.items()):
                if not blk.target_network and not blk.target_container_id and not blk.target_hostname:
                    resolved = self._dns.get_cached_or_schedule(blk.target_ip)
                    if resolved:
                        self._blocked_attempts[blk_id] = blk.model_copy(
                            update={"target_hostname": resolved}
                        )
                        self._dirty = True

        # Remap, accumulate & prune blocked_counters
        if self._blocked_counters:
            remapped_cnt: dict[str, ContainerBlockedCounter] = {}
            for cid, cnt in self._blocked_counters.items():
                if "host" in cnt.networks or (cnt.no_route_count == 0 and cnt.tcp_fail_count == 0):
                    self._dirty = True
                    continue
                if cid not in current_ids:
                    old_name = self._container_names.get(cid)
                    if old_name and old_name in name_to_current_id:
                        new_cid = name_to_current_id[old_name]
                        remapped_cnt[new_cid] = cnt.model_copy(update={"container_id": new_cid})
                        self._dirty = True
                        continue
                remapped_cnt[cid] = cnt
            self._blocked_counters = remapped_cnt

        for cnt in snapshot.blocked_counters:
            if "host" in cnt.networks or (cnt.no_route_count == 0 and cnt.tcp_fail_count == 0):
                continue
            prev_cnt = self._blocked_counters.get(cnt.container_id)
            if prev_cnt is None:
                self._blocked_counters[cnt.container_id] = cnt.model_copy(
                    update={"first_seen": cnt.first_seen or now_iso, "last_seen": now_iso}
                )
            else:
                self._blocked_counters[cnt.container_id] = prev_cnt.model_copy(
                    update={
                        "container_name": cnt.container_name,
                        "networks": cnt.networks,
                        "no_route_count": prev_cnt.no_route_count + cnt.no_route_count,
                        "tcp_fail_count": prev_cnt.tcp_fail_count + cnt.tcp_fail_count,
                        "icmp_unreach_count": prev_cnt.icmp_unreach_count + cnt.icmp_unreach_count,
                        "last_seen": now_iso,
                    }
                )
            self._dirty = True

        for cid in list(self._blocked_counters.keys()):
            if now_ts - _parse_iso(self._blocked_counters[cid].last_seen) > self._max_retention:
                self._blocked_counters.pop(cid, None)
                self._dirty = True

        referenced_cids = set(current_ids)
        for e in self._edges.values():
            referenced_cids.add(e.source)
            if not e.is_external:
                referenced_cids.add(e.target)
        for b in self._blocked_attempts.values():
            referenced_cids.add(b.source)
            if b.target_container_id:
                referenced_cids.add(b.target_container_id)
        for cid in self._blocked_counters:
            referenced_cids.add(cid)
        for stale_cid in [cid for cid in self._container_names if cid not in referenced_cids]:
            self._container_names.pop(stale_cid, None)
            self._dirty = True

        # Collapse any legacy persisted inbound ephemeral external edges onto service port
        if self._edges:
            collapsed_edges: dict[str, ConnectionEdge] = {}
            for edge_id, edge in self._edges.items():
                if edge.is_external and edge.target_port >= 32768 and 0 < edge.source_port < 32768:
                    canon_port = edge.source_port
                    canon_id = f"{edge.source[:12]}->{edge.target}:{canon_port}/{edge.protocol}"
                    existing = collapsed_edges.get(canon_id)
                    if existing is None:
                        collapsed_edges[canon_id] = edge.model_copy(
                            update={"id": canon_id, "target_port": canon_port}
                        )
                    else:
                        collapsed_edges[canon_id] = existing.model_copy(
                            update={
                                "count": existing.count + edge.count,
                                "is_active": existing.is_active or edge.is_active,
                                "first_seen": min(existing.first_seen, edge.first_seen)
                                if existing.first_seen and edge.first_seen
                                else (existing.first_seen or edge.first_seen),
                                "last_seen": max(existing.last_seen, edge.last_seen),
                            }
                        )
                    self._dirty = True
                else:
                    collapsed_edges[edge_id] = edge
            self._edges = collapsed_edges

        merged_edges = list(self._edges.values())
        referenced_ext_ids = {e.target for e in merged_edges if e.is_external}
        ext_ports_map: dict[str, set[int]] = {}
        for e in merged_edges:
            if e.is_external:
                ext_ports_map.setdefault(e.target, set()).add(e.target_port)

        merged_externals: list[ExternalNode] = []
        for ext_id, ext in list(self._externals.items()):
            synced_ports = sorted(ext_ports_map.get(ext_id, set()))
            if ext_id in live_ext_ids:
                updated_ext = ext.model_copy(update={"ports": synced_ports})
                self._externals[ext_id] = updated_ext
                merged_externals.append(updated_ext)
            elif ext_id in referenced_ext_ids:
                updated_ext = ext.model_copy(update={"is_active": False, "ports": synced_ports})
                self._externals[ext_id] = updated_ext
                merged_externals.append(updated_ext)
            else:
                self._externals.pop(ext_id, None)
                self._dirty = True

        if self._dirty and (time.monotonic() - self._last_save_mono >= 10.0):
            self.save()

        historical_count = sum(1 for e in merged_edges if not e.is_active)
        updated_summary = snapshot.summary.model_copy(
            update={
                "internal_edges": sum(1 for e in merged_edges if e.is_active and not e.is_external),
                "external_edges": sum(1 for e in merged_edges if e.is_active and e.is_external),
                "external_targets": len(merged_externals),
                "historical_edges": historical_count,
            }
        )

        return snapshot.model_copy(
            update={
                "summary": updated_summary,
                "external_nodes": merged_externals,
                "edges": merged_edges,
                "blocked_attempts": list(self._blocked_attempts.values()),
                "blocked_counters": list(self._blocked_counters.values()),
            }
        )
