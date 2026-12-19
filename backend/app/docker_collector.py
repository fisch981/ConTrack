from __future__ import annotations

import ipaddress
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import docker
from docker.errors import DockerException

from .dns_resolver import AsyncReverseDnsResolver
from .models import (
    BlockedAttempt,
    ConnectionEdge,
    ContainerBlockedCounter,
    ContainerNode,
    ContainerStats,
    ExternalNode,
    MountInfo,
    NetworkGroup,
    NetworkMembership,
    PortMapping,
    TopologySnapshot,
    TopologySummary,
)
from .proc_net import (
    ACTIVE_TCP_STATES,
    SYN_SENT_STATE,
    RawSocket,
    SnmpCounters,
    read_proc_net,
    read_proc_snmp,
)


def _calc_cpu_percent(raw: dict) -> float:
    cpu_stats = raw.get("cpu_stats") or {}
    precpu_stats = raw.get("precpu_stats") or {}
    cpu_delta = (cpu_stats.get("cpu_usage") or {}).get("total_usage", 0) - (
        precpu_stats.get("cpu_usage") or {}
    ).get("total_usage", 0)
    system_delta = cpu_stats.get("system_cpu_usage", 0) - precpu_stats.get("system_cpu_usage", 0)
    if cpu_delta <= 0 or system_delta <= 0:
        return 0.0
    online_cpus = cpu_stats.get("online_cpus") or len(
        (cpu_stats.get("cpu_usage") or {}).get("percpu_usage") or []
    ) or 1
    return round((cpu_delta / system_delta) * online_cpus * 100.0, 2)


def _calc_memory_stats(raw: dict) -> tuple[float, float, float]:
    mem = raw.get("memory_stats") or {}
    usage = mem.get("usage", 0)
    cache = (mem.get("stats") or {}).get("cache", 0) or (mem.get("stats") or {}).get(
        "inactive_file", 0
    )
    used_bytes = max(0, usage - cache)
    limit_bytes = mem.get("limit", 0) or 0
    used_mb = round(used_bytes / (1024 * 1024), 1)
    limit_mb = round(limit_bytes / (1024 * 1024), 1)
    pct = round((used_bytes / limit_bytes) * 100.0, 1) if limit_bytes > 0 else 0.0
    return used_mb, limit_mb, pct


def _extract_net_bytes(raw: dict) -> tuple[int, int]:
    networks = raw.get("networks") or {}
    rx_total = 0
    tx_total = 0
    if isinstance(networks, dict):
        for iface in networks.values():
            if isinstance(iface, dict):
                rx_total += int(iface.get("rx_bytes") or 0)
                tx_total += int(iface.get("tx_bytes") or 0)
    return rx_total, tx_total


_SAFE_LABEL_KEYS = (
    "com.docker.compose.project",
    "com.docker.compose.service",
    "com.docker.stack.namespace",
)


_TAILSCALE_NETWORKS = (
    ipaddress.ip_network("100.64.0.0/10"),
    ipaddress.ip_network("fd7a:115c:a1e0::/48"),
)


def is_tailscale_ip(ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
        return any(addr in net for net in _TAILSCALE_NETWORKS)
    except ValueError:
        return False


def _is_private_ip(ip: str) -> bool:
    try:
        if is_tailscale_ip(ip):
            return False
        return ipaddress.ip_address(ip).is_private
    except ValueError:
        return False


class DockerTopologyCollector:
    """Collects containers, networks, stats, and live /proc socket connections."""

    def __init__(self, dns_resolver: AsyncReverseDnsResolver) -> None:
        self._dns = dns_resolver
        self._client: docker.DockerClient | None = None
        self._stats_lock = threading.Lock()
        self._stats_cache: dict[str, ContainerStats] = {}
        self._prev_net_io: dict[str, tuple[float, int, int]] = {}
        self._prev_snmp: dict[tuple[str, int], SnmpCounters] = {}
        self._pending_syn: dict[tuple[str, str, int, str], float] = {}
        self._stop_event = threading.Event()
        self._stats_executor = ThreadPoolExecutor(
            max_workers=6,
            thread_name_prefix="contrack-stats",
        )
        self._stats_thread = threading.Thread(
            target=self._stats_poll_loop,
            name="contrack-stats-poller",
            daemon=True,
        )
        self._stats_thread.start()

    def _ensure_client(self) -> docker.DockerClient:
        if self._client is None:
            self._client = docker.from_env()
        return self._client

    def close(self) -> None:
        self._stop_event.set()
        self._stats_executor.shutdown(wait=False, cancel_futures=True)
        if self._client is not None:
            try:
                self._client.close()
            except Exception:
                pass

    def _fetch_single_stat(self, container) -> tuple[str, ContainerStats] | None:
        if self._stop_event.is_set():
            return None
        try:
            raw = container.stats(stream=False)
            used_mb, limit_mb, mem_pct = _calc_memory_stats(raw)
            rx_bytes, tx_bytes = _extract_net_bytes(raw)
            now_mono = time.monotonic()
            rx_rate = 0.0
            tx_rate = 0.0
            with self._stats_lock:
                prev = self._prev_net_io.get(container.id)
                if prev is not None:
                    dt = now_mono - prev[0]
                    if dt > 0.2:
                        rx_rate = round(max(0.0, (rx_bytes - prev[1]) / dt), 1)
                        tx_rate = round(max(0.0, (tx_bytes - prev[2]) / dt), 1)
                self._prev_net_io[container.id] = (now_mono, rx_bytes, tx_bytes)
            return (
                container.id,
                ContainerStats(
                    cpu_percent=_calc_cpu_percent(raw),
                    memory_mb=used_mb,
                    memory_limit_mb=limit_mb,
                    memory_percent=mem_pct,
                    rx_bytes_per_sec=rx_rate,
                    tx_bytes_per_sec=tx_rate,
                ),
            )
        except Exception:
            return None

    def _stats_poll_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                client = self._ensure_client()
                containers = client.containers.list()
                live_ids = {c.id for c in containers}
                with self._stats_lock:
                    for stale_id in [cid for cid in self._prev_net_io if cid not in live_ids]:
                        self._prev_net_io.pop(stale_id, None)
                    for stale_id in [cid for cid in self._stats_cache if cid not in live_ids]:
                        self._stats_cache.pop(stale_id, None)

                next_cache: dict[str, ContainerStats] = {}
                futures = [
                    self._stats_executor.submit(self._fetch_single_stat, c)
                    for c in containers
                ]
                for fut in futures:
                    if self._stop_event.is_set():
                        break
                    res = fut.result()
                    if res is not None:
                        next_cache[res[0]] = res[1]
                with self._stats_lock:
                    self._stats_cache.update(next_cache)
            except DockerException:
                self._client = None
            except Exception:
                pass
            self._stop_event.wait(4.0)

    def collect_snapshot(self) -> TopologySnapshot:
        client = self._ensure_client()
        raw_networks = client.networks.list()
        raw_containers = client.containers.list()

        network_map: dict[str, NetworkGroup] = {}
        for net in raw_networks:
            attrs = net.attrs or {}
            ipam_configs = (attrs.get("IPAM") or {}).get("Config") or []
            subnet = ""
            gateway = ""
            if ipam_configs and isinstance(ipam_configs[0], dict):
                subnet = ipam_configs[0].get("Subnet", "") or ""
                gateway = ipam_configs[0].get("Gateway", "") or ""
            network_map[net.name] = NetworkGroup(
                id=net.id[:12],
                name=net.name,
                driver=attrs.get("Driver", "bridge") or "bridge",
                subnet=subnet,
                gateway=gateway,
                internal=bool(attrs.get("Internal", False)),
                container_ids=[],
            )

        now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        network_subnets: list[tuple[str, ipaddress.IPv4Network | ipaddress.IPv6Network]] = []
        for net in network_map.values():
            if net.subnet:
                try:
                    network_subnets.append((net.name, ipaddress.ip_network(net.subnet, strict=False)))
                except ValueError:
                    pass

        ip_to_container: dict[str, str] = {}
        ip_to_network: dict[str, str] = {}
        container_nodes: list[ContainerNode] = []
        container_by_id: dict[str, ContainerNode] = {}
        container_sockets: dict[str, tuple[set[str], list[RawSocket]]] = {}
        blocked_counters: list[ContainerBlockedCounter] = []

        with self._stats_lock:
            stats_snapshot = dict(self._stats_cache)

        for container in raw_containers:
            attrs = container.attrs or {}
            state_obj = attrs.get("State") or {}
            pid = int(state_obj.get("Pid") or 0)
            net_settings = attrs.get("NetworkSettings") or {}
            nets_raw = net_settings.get("Networks") or {}

            memberships: list[NetworkMembership] = []
            for net_name, net_cfg in nets_raw.items():
                ip_addr = (net_cfg or {}).get("IPAddress") or ""
                net_id = ((net_cfg or {}).get("NetworkID") or net_name)[:12]
                memberships.append(
                    NetworkMembership(
                        network_id=net_id,
                        network_name=net_name,
                        ip_address=ip_addr,
                        gateway=(net_cfg or {}).get("Gateway") or "",
                        mac_address=(net_cfg or {}).get("MacAddress") or "",
                        aliases=(net_cfg or {}).get("Aliases") or [],
                    )
                )
                if ip_addr:
                    ip_to_container[ip_addr] = container.id
                    ip_to_network[ip_addr] = net_name
                if net_name not in network_map:
                    network_map[net_name] = NetworkGroup(
                        id=net_id,
                        name=net_name,
                        driver="bridge",
                    )
                if container.id not in network_map[net_name].container_ids:
                    network_map[net_name].container_ids.append(container.id)

            primary_network = memberships[0].network_name if memberships else "host"
            if primary_network not in network_map:
                network_map[primary_network] = NetworkGroup(
                    id=primary_network,
                    name=primary_network,
                    driver="host" if primary_network == "host" else "bridge",
                )
            if container.id not in network_map[primary_network].container_ids:
                network_map[primary_network].container_ids.append(container.id)

            ports: list[PortMapping] = []
            raw_ports = net_settings.get("Ports") or {}
            for port_proto, bindings in raw_ports.items():
                port_str, _, proto = port_proto.partition("/")
                try:
                    c_port = int(port_str)
                except ValueError:
                    continue
                if bindings:
                    for b in bindings:
                        h_port = None
                        if b.get("HostPort"):
                            try:
                                h_port = int(b["HostPort"])
                            except ValueError:
                                h_port = None
                        ports.append(
                            PortMapping(
                                container_port=c_port,
                                protocol=proto or "tcp",
                                host_ip=b.get("HostIp") or None,
                                host_port=h_port,
                            )
                        )
                else:
                    ports.append(PortMapping(container_port=c_port, protocol=proto or "tcp"))

            mounts = [
                MountInfo(
                    type=m.get("Type", "bind"),
                    source=m.get("Source", ""),
                    destination=m.get("Destination", ""),
                    mode=m.get("Mode", ""),
                    rw=bool(m.get("RW", True)),
                )
                for m in (attrs.get("Mounts") or [])
            ]

            listening_ports, active_sockets = read_proc_net(pid)
            container_sockets[container.id] = (listening_ports, active_sockets)

            image_tags = container.image.tags if container.image else []
            image_name = image_tags[0] if image_tags else (
                (attrs.get("Config") or {}).get("Image") or "unknown"
            )

            raw_labels = (attrs.get("Config") or {}).get("Labels") or {}
            labels = {
                k: str(raw_labels[k])
                for k in _SAFE_LABEL_KEYS
                if k in raw_labels and raw_labels[k] is not None
            }
            stack = (
                labels.get("com.docker.compose.project")
                or labels.get("com.docker.stack.namespace")
                or "standalone"
            )

            health_status = (state_obj.get("Health") or {}).get("Status")
            restart_count = int(attrs.get("RestartCount") or 0)

            node = ContainerNode(
                id=container.id,
                short_id=container.short_id,
                name=container.name.lstrip("/"),
                image=image_name,
                status=container.status or "running",
                state=str(state_obj.get("Status") or container.status or "running"),
                health_status=str(health_status) if health_status else None,
                restart_count=restart_count,
                pid=pid,
                created=str(attrs.get("Created") or ""),
                primary_network=primary_network,
                stack=stack,
                networks=memberships,
                ports=ports,
                listening_ports=sorted(listening_ports),
                mounts=mounts,
                stats=stats_snapshot.get(container.id, ContainerStats()),
                labels=labels,
            )
            container_nodes.append(node)
            container_by_id[container.id] = node

            c_nets = [m.network_name for m in memberships] or [primary_network]
            if pid > 0 and primary_network != "host" and "host" not in c_nets:
                cur_snmp = read_proc_snmp(pid)
                snmp_key = (container.id, pid)
                prev_snmp = self._prev_snmp.get(snmp_key)
                self._prev_snmp[snmp_key] = cur_snmp
                if prev_snmp is not None:
                    d_no_route = max(0, cur_snmp.out_no_routes - prev_snmp.out_no_routes)
                    d_tcp_fail = max(0, cur_snmp.tcp_attempt_fails - prev_snmp.tcp_attempt_fails)
                    d_icmp = max(0, cur_snmp.icmp_in_dest_unreachs - prev_snmp.icmp_in_dest_unreachs)
                    if d_no_route > 0 or d_tcp_fail > 0:
                        blocked_counters.append(
                            ContainerBlockedCounter(
                                container_id=container.id,
                                container_name=node.name,
                                networks=c_nets,
                                no_route_count=d_no_route,
                                tcp_fail_count=d_tcp_fail,
                                icmp_unreach_count=d_icmp,
                                first_seen=now_iso,
                                last_seen=now_iso,
                            )
                        )

        for stale_key in [k for k in self._prev_snmp if k[0] not in container_by_id]:
            self._prev_snmp.pop(stale_key, None)

        # Build deduplicated edges and collect SYN_SENT candidates
        edge_agg: dict[tuple[str, str, int, str, bool], ConnectionEdge] = {}
        external_agg: dict[str, dict[str, object]] = {}
        current_syn_keys: dict[tuple[str, str, int, str], RawSocket] = {}
        succeeded_keys: set[tuple[str, str, int, str]] = set()

        for c_id, (listening, sockets) in container_sockets.items():
            for sock in sockets:
                if sock.protocol == "tcp" and sock.state == SYN_SENT_STATE:
                    current_syn_keys[(c_id, sock.remote_ip, sock.remote_port, sock.protocol)] = sock
                    continue

                succeeded_key = (c_id, sock.remote_ip, sock.remote_port, sock.protocol)
                succeeded_keys.add(succeeded_key)
                self._pending_syn.pop(succeeded_key, None)

                sock_is_active = (sock.protocol != "tcp") or (sock.state in ACTIVE_TCP_STATES)
                peer_id = ip_to_container.get(sock.remote_ip)
                if peer_id is not None:
                    if peer_id == c_id:
                        continue
                    peer_listening = container_sockets.get(peer_id, (set(), []))[0]
                    local_is_server = f"{sock.local_port}/{sock.protocol}" in listening
                    remote_is_server = f"{sock.remote_port}/{sock.protocol}" in peer_listening

                    if local_is_server and not remote_is_server:
                        src_id, dst_id = peer_id, c_id
                        src_ip, src_port = sock.remote_ip, sock.remote_port
                        dst_ip, dst_port = sock.local_ip, sock.local_port
                    elif not local_is_server and remote_is_server:
                        src_id, dst_id = c_id, peer_id
                        src_ip, src_port = sock.local_ip, sock.local_port
                        dst_ip, dst_port = sock.remote_ip, sock.remote_port
                    elif sock.local_port < sock.remote_port:
                        src_id, dst_id = peer_id, c_id
                        src_ip, src_port = sock.remote_ip, sock.remote_port
                        dst_ip, dst_port = sock.local_ip, sock.local_port
                    else:
                        src_id, dst_id = c_id, peer_id
                        src_ip, src_port = sock.local_ip, sock.local_port
                        dst_ip, dst_port = sock.remote_ip, sock.remote_port

                    key = (src_id, dst_id, dst_port, sock.protocol, False)
                    if key in edge_agg:
                        edge_agg[key].count += 1
                        if sock_is_active and not edge_agg[key].is_active:
                            edge_agg[key].is_active = True
                            edge_agg[key].state = sock.state
                    else:
                        edge_id = f"{src_id[:12]}->{dst_id[:12]}:{dst_port}/{sock.protocol}"
                        edge_agg[key] = ConnectionEdge(
                            id=edge_id,
                            source=src_id,
                            target=dst_id,
                            source_ip=src_ip,
                            source_port=src_port,
                            target_ip=dst_ip,
                            target_port=dst_port,
                            protocol=sock.protocol,
                            state=sock.state,
                            is_external=False,
                            network_name=ip_to_network.get(dst_ip) or ip_to_network.get(src_ip),
                            count=1,
                            is_active=sock_is_active,
                            first_seen=now_iso,
                            last_seen=now_iso,
                        )
                else:
                    local_is_server = (
                        f"{sock.local_port}/{sock.protocol}" in listening
                        or (sock.local_port < 32768 and sock.remote_port >= 32768)
                    )
                    service_port = sock.local_port if local_is_server else sock.remote_port

                    ext_id = f"ext:{sock.remote_ip}"
                    hostname = self._dns.get_cached_or_schedule(sock.remote_ip)
                    is_ts = is_tailscale_ip(sock.remote_ip)
                    is_priv = False if is_ts else _is_private_ip(sock.remote_ip)
                    if ext_id not in external_agg:
                        external_agg[ext_id] = {
                            "ip": sock.remote_ip,
                            "hostname": hostname,
                            "is_private": is_priv,
                            "is_tailscale": is_ts,
                            "ports": set(),
                            "count": 0,
                            "is_active": False,
                        }
                    external_agg[ext_id]["ports"].add(service_port)  # type: ignore[union-attr]
                    external_agg[ext_id]["count"] = int(external_agg[ext_id]["count"]) + 1  # type: ignore[arg-type]
                    if sock_is_active:
                        external_agg[ext_id]["is_active"] = True

                    key = (c_id, ext_id, service_port, sock.protocol, True)
                    if key in edge_agg:
                        edge_agg[key].count += 1
                        if sock_is_active and not edge_agg[key].is_active:
                            edge_agg[key].is_active = True
                            edge_agg[key].state = sock.state
                    else:
                        edge_id = f"{c_id[:12]}->{ext_id}:{service_port}/{sock.protocol}"
                        edge_agg[key] = ConnectionEdge(
                            id=edge_id,
                            source=c_id,
                            target=ext_id,
                            source_ip=sock.local_ip,
                            source_port=sock.local_port,
                            target_ip=sock.remote_ip,
                            target_port=service_port,
                            protocol=sock.protocol,
                            state=sock.state,
                            is_external=True,
                            target_hostname=hostname,
                            count=1,
                            is_active=sock_is_active,
                            first_seen=now_iso,
                            last_seen=now_iso,
                        )

        # Detect stalled SYN_SENT sockets (dropped by firewall / DOCKER-ISOLATION)
        now_mono = time.monotonic()
        blocked_attempts_map: dict[str, BlockedAttempt] = {}
        for syn_key in current_syn_keys:
            if syn_key in succeeded_keys:
                continue
            first_mono = self._pending_syn.get(syn_key)
            if first_mono is None:
                self._pending_syn[syn_key] = now_mono
                continue
            if now_mono - first_mono < 1.5:
                continue

            c_id, remote_ip, remote_port, proto = syn_key
            src_node = container_by_id.get(c_id)
            if src_node is None:
                continue
            src_nets = [m.network_name for m in src_node.networks] or [src_node.primary_network]
            target_cid = ip_to_container.get(remote_ip)
            target_cnode = container_by_id.get(target_cid) if target_cid else None
            target_net = ip_to_network.get(remote_ip)
            if not target_net:
                try:
                    remote_addr = ipaddress.ip_address(remote_ip)
                    for net_name, subnet in network_subnets:
                        if remote_addr in subnet:
                            target_net = net_name
                            break
                except ValueError:
                    pass
            target_hostname = (
                None
                if (target_cid or target_net)
                else self._dns.get_cached_or_schedule(remote_ip)
            )
            blk_id = f"blk:{c_id[:12]}->{remote_ip}:{remote_port}/{proto}"
            if blk_id not in blocked_attempts_map:
                blocked_attempts_map[blk_id] = BlockedAttempt(
                    id=blk_id,
                    source=c_id,
                    source_name=src_node.name,
                    source_networks=src_nets,
                    target_ip=remote_ip,
                    target_port=remote_port,
                    protocol=proto,
                    target_container_id=target_cid,
                    target_container_name=target_cnode.name if target_cnode else None,
                    target_network=target_net,
                    target_hostname=target_hostname,
                    reason="syn_timeout",
                    count=1,
                    is_active=True,
                    first_seen=now_iso,
                    last_seen=now_iso,
                )

        self._pending_syn = {
            k: ts
            for k, ts in self._pending_syn.items()
            if k in current_syn_keys and k not in succeeded_keys
        }

        external_nodes = [
            ExternalNode(
                id=ext_id,
                ip=str(meta["ip"]),
                hostname=meta["hostname"],  # type: ignore[arg-type]
                is_private=bool(meta["is_private"]),
                is_tailscale=bool(meta["is_tailscale"]),
                ports=sorted(meta["ports"]),  # type: ignore[arg-type]
                connection_count=int(meta["count"]),  # type: ignore[arg-type]
                is_active=bool(meta["is_active"]),
                last_seen=now_iso,
            )
            for ext_id, meta in external_agg.items()
        ]

        edges = list(edge_agg.values())
        active_ids = set()
        for e in edges:
            active_ids.add(e.source)
            if not e.is_external:
                active_ids.add(e.target)

        networks = [n for n in network_map.values() if n.container_ids]
        summary = TopologySummary(
            total_containers=len(container_nodes),
            active_containers=len(active_ids),
            total_networks=len(networks),
            internal_edges=sum(1 for e in edges if not e.is_external),
            external_edges=sum(1 for e in edges if e.is_external),
            external_targets=len(external_nodes),
        )

        return TopologySnapshot(
            timestamp=now_iso,
            mock_mode=False,
            summary=summary,
            networks=networks,
            containers=container_nodes,
            external_nodes=external_nodes,
            edges=edges,
            blocked_attempts=list(blocked_attempts_map.values()),
            blocked_counters=blocked_counters,
        )
