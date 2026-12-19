from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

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


class MockTopologyGenerator:
    """Generates realistic homelab.local container & network topology for MOCK_MODE=true."""

    def __init__(self) -> None:
        self._tick = 0

    def next_snapshot(self) -> TopologySnapshot:
        self._tick += 1
        t = self._tick
        now = datetime.now(timezone.utc)
        now_iso = now.isoformat()

        def ago_iso(seconds: int) -> str:
            return (now - timedelta(seconds=seconds)).isoformat()

        def jitter(base: float, amp: float, phase: float) -> float:
            return round(max(0.1, base + math.sin(t * 0.7 + phase) * amp), 1)

        networks = [
            NetworkGroup(
                id="net-proxy",
                name="proxy",
                driver="bridge",
                subnet="172.20.0.0/16",
                gateway="172.20.0.1",
                container_ids=[
                    "c-traefik",
                    "c-contrack",
                    "c-dozzle",
                    "c-sidereal",
                    "c-immich",
                    "c-n8n",
                    "c-ntfy",
                    "c-watchtower",
                    "c-paperless",
                ],
            ),
            NetworkGroup(
                id="net-sidereal",
                name="sidereal",
                driver="bridge",
                subnet="172.21.0.0/16",
                gateway="172.21.0.1",
                internal=True,
                container_ids=["c-sidereal-db"],
            ),
            NetworkGroup(
                id="net-immich",
                name="immich",
                driver="bridge",
                subnet="172.22.0.0/16",
                gateway="172.22.0.1",
                internal=True,
                container_ids=["c-immich-pg", "c-immich-redis"],
            ),
        ]

        containers = [
            ContainerNode(
                id="c-traefik",
                short_id="a1b2c3d4e5f0",
                name="traefik",
                image="traefik:latest",
                status="Up 14 days (healthy)",
                state="running",
                health_status="healthy",
                restart_count=0,
                pid=1042,
                primary_network="proxy",
                stack="traefik",
                networks=[
                    NetworkMembership(
                        network_id="net-proxy",
                        network_name="proxy",
                        ip_address="172.20.0.2",
                        gateway="172.20.0.1",
                        aliases=["traefik"],
                    )
                ],
                ports=[
                    PortMapping(container_port=80, protocol="tcp", host_ip="0.0.0.0", host_port=80),
                    PortMapping(container_port=443, protocol="tcp", host_ip="0.0.0.0", host_port=443),
                ],
                listening_ports=["80/tcp", "443/tcp", "8080/tcp"],
                mounts=[
                    MountInfo(type="bind", source="/var/run/docker.sock", destination="/var/run/docker.sock", mode="ro", rw=False),
                    MountInfo(type="bind", source="/opt/docker/stacks/traefik/traefik.yml", destination="/traefik.yml", mode="ro", rw=False),
                ],
                stats=ContainerStats(cpu_percent=jitter(4.2, 2.1, 0.2), memory_mb=jitter(142, 6, 0.4), memory_limit_mb=4096, memory_percent=3.5, rx_bytes_per_sec=jitter(128000, 42000, 0.1), tx_bytes_per_sec=jitter(96000, 31000, 0.6)),
            ),
            ContainerNode(
                id="c-contrack",
                short_id="f8e7d6c5b4a3",
                name="contrack",
                image="contrack:latest",
                status="Up 2 hours",
                state="running",
                pid=4812,
                primary_network="proxy",
                stack="contrack",
                networks=[
                    NetworkMembership(
                        network_id="net-proxy",
                        network_name="proxy",
                        ip_address="172.20.0.12",
                        gateway="172.20.0.1",
                        aliases=["contrack"],
                    )
                ],
                ports=[PortMapping(container_port=8000, protocol="tcp")],
                listening_ports=["8000/tcp"],
                mounts=[
                    MountInfo(type="bind", source="/var/run/docker.sock", destination="/var/run/docker.sock", mode="ro", rw=False),
                ],
                stats=ContainerStats(cpu_percent=jitter(1.8, 0.8, 1.1), memory_mb=jitter(78, 3, 0.8), memory_limit_mb=4096, memory_percent=1.9),
            ),
            ContainerNode(
                id="c-dozzle",
                short_id="99aa11bb22cc",
                name="dozzle",
                image="amir20/dozzle:latest",
                status="Up 14 days",
                state="running",
                pid=1188,
                primary_network="proxy",
                stack="dozzle",
                networks=[
                    NetworkMembership(
                        network_id="net-proxy",
                        network_name="proxy",
                        ip_address="172.20.0.5",
                        gateway="172.20.0.1",
                        aliases=["dozzle"],
                    )
                ],
                ports=[PortMapping(container_port=8080, protocol="tcp")],
                listening_ports=["8080/tcp"],
                mounts=[
                    MountInfo(type="bind", source="/var/run/docker.sock", destination="/var/run/docker.sock", mode="ro", rw=False),
                    MountInfo(type="bind", source="/opt/docker/stacks/dozzle/data", destination="/data", mode="rw", rw=True),
                ],
                stats=ContainerStats(cpu_percent=jitter(0.9, 0.4, 2.0), memory_mb=jitter(48, 2, 1.2), memory_limit_mb=4096, memory_percent=1.2),
            ),
            ContainerNode(
                id="c-sidereal",
                short_id="77cc88dd99ee",
                name="sidereal",
                image="ghcr.io/sidereal-io/sidereal:latest",
                status="Up 6 days",
                state="running",
                pid=2210,
                primary_network="proxy",
                stack="sidereal",
                networks=[
                    NetworkMembership(network_id="net-proxy", network_name="proxy", ip_address="172.20.0.8", gateway="172.20.0.1", aliases=["sidereal"]),
                    NetworkMembership(network_id="net-sidereal", network_name="sidereal", ip_address="172.21.0.3", gateway="172.21.0.1", aliases=["sidereal"]),
                ],
                ports=[PortMapping(container_port=5000, protocol="tcp")],
                listening_ports=["5000/tcp"],
                mounts=[
                    MountInfo(type="bind", source="/opt/docker/stacks/sidereal/data", destination="/app/data", mode="rw", rw=True),
                    MountInfo(type="bind", source="/opt/docker/stacks/sidereal/config", destination="/app/config", mode="rw", rw=True),
                ],
                stats=ContainerStats(cpu_percent=jitter(6.4, 3.0, 0.9), memory_mb=jitter(312, 14, 0.3), memory_limit_mb=4096, memory_percent=7.6),
            ),
            ContainerNode(
                id="c-sidereal-db",
                short_id="66bb77cc88dd",
                name="sidereal-db",
                image="postgres:16-alpine",
                status="Up 6 days (healthy)",
                state="running",
                pid=2190,
                primary_network="sidereal",
                stack="sidereal",
                networks=[
                    NetworkMembership(network_id="net-sidereal", network_name="sidereal", ip_address="172.21.0.2", gateway="172.21.0.1", aliases=["sidereal-db"]),
                ],
                ports=[PortMapping(container_port=5432, protocol="tcp")],
                listening_ports=["5432/tcp"],
                mounts=[
                    MountInfo(type="bind", source="/opt/docker/stacks/sidereal/postgres", destination="/var/lib/postgresql/data", mode="rw", rw=True),
                ],
                stats=ContainerStats(cpu_percent=jitter(2.3, 1.1, 1.5), memory_mb=jitter(196, 8, 2.2), memory_limit_mb=4096, memory_percent=4.8),
            ),
            ContainerNode(
                id="c-immich",
                short_id="55aa66bb77cc",
                name="immich-server",
                image="ghcr.io/immich-app/immich-server:release",
                status="Up 10 days (healthy)",
                state="running",
                pid=3004,
                primary_network="proxy",
                stack="immich",
                networks=[
                    NetworkMembership(network_id="net-proxy", network_name="proxy", ip_address="172.20.0.14", gateway="172.20.0.1", aliases=["immich-server"]),
                    NetworkMembership(network_id="net-immich", network_name="immich", ip_address="172.22.0.4", gateway="172.22.0.1", aliases=["immich-server"]),
                ],
                ports=[PortMapping(container_port=2283, protocol="tcp")],
                listening_ports=["2283/tcp"],
                mounts=[
                    MountInfo(type="bind", source="/mnt/media/photos", destination="/usr/src/app/upload", mode="rw", rw=True),
                ],
                stats=ContainerStats(cpu_percent=jitter(14.5, 6.2, 0.5), memory_mb=jitter(680, 28, 1.0), memory_limit_mb=8192, memory_percent=8.3, rx_bytes_per_sec=jitter(540000, 120000, 0.8), tx_bytes_per_sec=jitter(85000, 24000, 1.2)),
            ),
            ContainerNode(
                id="c-immich-pg",
                short_id="44ff55ee66dd",
                name="immich-postgres",
                image="tensorchord/pgvecto-rs:pg14-v0.2.0",
                status="Up 10 days (healthy)",
                state="running",
                pid=2980,
                primary_network="immich",
                stack="immich",
                networks=[
                    NetworkMembership(network_id="net-immich", network_name="immich", ip_address="172.22.0.2", gateway="172.22.0.1", aliases=["immich-postgres"]),
                ],
                ports=[PortMapping(container_port=5432, protocol="tcp")],
                listening_ports=["5432/tcp"],
                mounts=[
                    MountInfo(type="bind", source="/opt/docker/stacks/immich/pgdata", destination="/var/lib/postgresql/data", mode="rw", rw=True),
                ],
                stats=ContainerStats(cpu_percent=jitter(3.4, 1.4, 2.7), memory_mb=jitter(410, 12, 0.6), memory_limit_mb=4096, memory_percent=10.0),
            ),
            ContainerNode(
                id="c-immich-redis",
                short_id="33ee44dd55cc",
                name="immich-redis",
                image="redis:7-alpine",
                status="Up 10 days (healthy)",
                state="running",
                pid=2955,
                primary_network="immich",
                stack="immich",
                networks=[
                    NetworkMembership(network_id="net-immich", network_name="immich", ip_address="172.22.0.3", gateway="172.22.0.1", aliases=["immich-redis"]),
                ],
                ports=[PortMapping(container_port=6379, protocol="tcp")],
                listening_ports=["6379/tcp"],
                mounts=[],
                stats=ContainerStats(cpu_percent=jitter(0.7, 0.3, 1.9), memory_mb=jitter(34, 2, 1.1), memory_limit_mb=2048, memory_percent=1.7),
            ),
            ContainerNode(
                id="c-n8n",
                short_id="22dd33cc44bb",
                name="n8n",
                image="n8nio/n8n:latest",
                status="Up 8 days",
                state="running",
                health_status="unhealthy",
                restart_count=2,
                pid=3512,
                primary_network="proxy",
                stack="n8n",
                networks=[
                    NetworkMembership(network_id="net-proxy", network_name="proxy", ip_address="172.20.0.19", gateway="172.20.0.1", aliases=["n8n"]),
                ],
                ports=[PortMapping(container_port=5678, protocol="tcp")],
                listening_ports=["5678/tcp"],
                mounts=[
                    MountInfo(type="bind", source="/opt/docker/stacks/n8n/data", destination="/home/node/.n8n", mode="rw", rw=True),
                ],
                stats=ContainerStats(cpu_percent=jitter(5.1, 2.8, 3.1), memory_mb=jitter(355, 18, 2.4), memory_limit_mb=4096, memory_percent=8.7),
            ),
            ContainerNode(
                id="c-ntfy",
                short_id="11cc22bb33aa",
                name="ntfy",
                image="binwiederhier/ntfy:latest",
                status="Up 14 days (healthy)",
                state="running",
                pid=1402,
                primary_network="proxy",
                stack="ntfy",
                networks=[
                    NetworkMembership(network_id="net-proxy", network_name="proxy", ip_address="172.20.0.22", gateway="172.20.0.1", aliases=["ntfy"]),
                ],
                ports=[PortMapping(container_port=80, protocol="tcp")],
                listening_ports=["80/tcp"],
                mounts=[
                    MountInfo(type="bind", source="/opt/docker/stacks/ntfy/cache", destination="/var/cache/ntfy", mode="rw", rw=True),
                ],
                stats=ContainerStats(cpu_percent=jitter(0.4, 0.2, 0.7), memory_mb=jitter(29, 1, 0.5), memory_limit_mb=2048, memory_percent=1.4),
            ),
            ContainerNode(
                id="c-watchtower",
                short_id="00bb11aa2299",
                name="watchtower",
                image="containrrr/watchtower:latest",
                status="Up 14 days",
                state="running",
                pid=1620,
                primary_network="proxy",
                stack="watchtower",
                networks=[
                    NetworkMembership(network_id="net-proxy", network_name="proxy", ip_address="172.20.0.25", gateway="172.20.0.1", aliases=["watchtower"]),
                ],
                ports=[],
                listening_ports=[],
                mounts=[
                    MountInfo(type="bind", source="/var/run/docker.sock", destination="/var/run/docker.sock", mode="ro", rw=False),
                ],
                stats=ContainerStats(cpu_percent=jitter(0.5, 0.3, 1.3), memory_mb=jitter(26, 2, 1.6), memory_limit_mb=2048, memory_percent=1.3),
            ),
            ContainerNode(
                id="c-paperless",
                short_id="8899aabbccdd",
                name="paperless-idle",
                image="ghcr.io/paperless-ngx/paperless-ngx:latest",
                status="Up 14 days (idle)",
                state="running",
                pid=3901,
                primary_network="proxy",
                stack="paperless",
                networks=[
                    NetworkMembership(network_id="net-proxy", network_name="proxy", ip_address="172.20.0.31", gateway="172.20.0.1", aliases=["paperless"]),
                ],
                ports=[PortMapping(container_port=8000, protocol="tcp")],
                listening_ports=["8000/tcp"],
                mounts=[
                    MountInfo(type="bind", source="/opt/docker/stacks/paperless/media", destination="/usr/src/paperless/media", mode="rw", rw=True),
                ],
                stats=ContainerStats(cpu_percent=0.2, memory_mb=248.0, memory_limit_mb=4096, memory_percent=6.1),
            ),
        ]

        edges: list[ConnectionEdge] = [
            ConnectionEdge(
                id="e-traefik-dozzle",
                source="c-traefik",
                target="c-dozzle",
                source_ip="172.20.0.2",
                source_port=48210,
                target_ip="172.20.0.5",
                target_port=8080,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=False,
                network_name="proxy",
                count=2,
            ),
            ConnectionEdge(
                id="e-traefik-sidereal",
                source="c-traefik",
                target="c-sidereal",
                source_ip="172.20.0.2",
                source_port=49102,
                target_ip="172.20.0.8",
                target_port=5000,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=False,
                network_name="proxy",
                count=3,
            ),
            ConnectionEdge(
                id="e-traefik-immich",
                source="c-traefik",
                target="c-immich",
                source_ip="172.20.0.2",
                source_port=51044,
                target_ip="172.20.0.14",
                target_port=2283,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=False,
                network_name="proxy",
                count=4,
            ),
            ConnectionEdge(
                id="e-traefik-contrack",
                source="c-traefik",
                target="c-contrack",
                source_ip="172.20.0.2",
                source_port=52310,
                target_ip="172.20.0.12",
                target_port=8000,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=False,
                network_name="proxy",
                count=1,
            ),
            ConnectionEdge(
                id="e-sidereal-db",
                source="c-sidereal",
                target="c-sidereal-db",
                source_ip="172.21.0.3",
                source_port=39200,
                target_ip="172.21.0.2",
                target_port=5432,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=False,
                network_name="sidereal",
                count=5,
            ),
            ConnectionEdge(
                id="e-immich-pg",
                source="c-immich",
                target="c-immich-pg",
                source_ip="172.22.0.4",
                source_port=44112,
                target_ip="172.22.0.2",
                target_port=5432,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=False,
                network_name="immich",
                count=6,
            ),
            ConnectionEdge(
                id="e-immich-redis",
                source="c-immich",
                target="c-immich-redis",
                source_ip="172.22.0.4",
                source_port=44201,
                target_ip="172.22.0.3",
                target_port=6379,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=False,
                network_name="immich",
                count=3,
            ),
            ConnectionEdge(
                id="e-n8n-ntfy",
                source="c-n8n",
                target="c-ntfy",
                source_ip="172.20.0.19",
                source_port=41200,
                target_ip="172.20.0.22",
                target_port=80,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=False,
                network_name="proxy",
                count=1,
            ),
            ConnectionEdge(
                id="e-watchtower-ntfy",
                source="c-watchtower",
                target="c-ntfy",
                source_ip="172.20.0.25",
                source_port=46710,
                target_ip="172.20.0.22",
                target_port=80,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=False,
                network_name="proxy",
                count=1,
            ),
            # External connections
            ConnectionEdge(
                id="e-n8n-github",
                source="c-n8n",
                target="ext:140.82.121.6",
                source_ip="172.20.0.19",
                source_port=53412,
                target_ip="140.82.121.6",
                target_port=443,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=True,
                target_hostname="api.github.com",
                count=2,
            ),
            ConnectionEdge(
                id="e-watchtower-docker",
                source="c-watchtower",
                target="ext:54.236.113.205",
                source_ip="172.20.0.25",
                source_port=58921,
                target_ip="54.236.113.205",
                target_port=443,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=True,
                target_hostname="registry-1.docker.io",
                count=1 if t % 3 != 0 else 2,
            ),
            ConnectionEdge(
                id="e-traefik-dns",
                source="c-traefik",
                target="ext:192.168.1.1",
                source_ip="172.20.0.2",
                source_port=45120,
                target_ip="192.168.1.1",
                target_port=53,
                protocol="udp",
                state="ESTABLISHED",
                is_external=True,
                target_hostname="router.local",
                count=1,
            ),
        ]

        if t % 2 == 0:
            edges.append(
                ConnectionEdge(
                    id="e-n8n-openai",
                    source="c-n8n",
                    target="ext:104.18.7.192",
                    source_ip="172.20.0.19",
                    source_port=59102,
                    target_ip="104.18.7.192",
                    target_port=443,
                    protocol="tcp",
                    state="ESTABLISHED",
                    is_external=True,
                    target_hostname="api.openai.com",
                    count=1,
                )
            )
        else:
            edges.append(
                ConnectionEdge(
                    id="e-immich-cf",
                    source="c-immich",
                    target="ext:1.1.1.1",
                    source_ip="172.20.0.14",
                    source_port=57011,
                    target_ip="1.1.1.1",
                    target_port=443,
                    protocol="tcp",
                    state="ESTABLISHED",
                    is_external=True,
                    target_hostname="one.one.one.one",
                    count=1,
                )
            )

        edges.append(
            ConnectionEdge(
                id="e-paperless-tailscale",
                source="c-paperless",
                target="ext:100.64.0.12",
                source_ip="172.20.0.31",
                source_port=53420,
                target_ip="100.64.0.12",
                target_port=445,
                protocol="tcp",
                state="ESTABLISHED",
                is_external=True,
                target_hostname="nas.tailnet.ts.net",
                count=1,
            )
        )

        external_nodes = [
            ExternalNode(id="ext:140.82.121.6", ip="140.82.121.6", hostname="api.github.com", is_private=False, ports=[443], connection_count=2),
            ExternalNode(id="ext:54.236.113.205", ip="54.236.113.205", hostname="registry-1.docker.io", is_private=False, ports=[443], connection_count=1 if t % 3 != 0 else 2),
            ExternalNode(id="ext:192.168.1.1", ip="192.168.1.1", hostname="router.local", is_private=True, ports=[53], connection_count=1),
            ExternalNode(id="ext:100.64.0.12", ip="100.64.0.12", hostname="nas.tailnet.ts.net", is_private=False, is_tailscale=True, ports=[445], connection_count=1),
        ]
        if t % 2 == 0:
            external_nodes.append(
                ExternalNode(id="ext:104.18.7.192", ip="104.18.7.192", hostname="api.openai.com", is_private=False, ports=[443], connection_count=1)
            )
        else:
            external_nodes.append(
                ExternalNode(id="ext:1.1.1.1", ip="1.1.1.1", hostname="one.one.one.one", is_private=False, ports=[443], connection_count=1)
            )

        # Staggered historical edges (inactive) across different time windows
        historical_edges: list[ConnectionEdge] = [
            ConnectionEdge(
                id="hist-paperless-redis",
                source="c-paperless",
                target="c-immich-redis",
                source_ip="172.20.0.31",
                source_port=41982,
                target_ip="172.22.0.3",
                target_port=6379,
                protocol="tcp",
                state="TIME_WAIT",
                is_external=False,
                network_name="proxy",
                count=1,
                is_active=False,
                first_seen=ago_iso(120),
                last_seen=ago_iso(35),
            ),
            ConnectionEdge(
                id="hist-dozzle-traefik",
                source="c-dozzle",
                target="c-traefik",
                source_ip="172.20.0.5",
                source_port=51204,
                target_ip="172.20.0.2",
                target_port=8080,
                protocol="tcp",
                state="TIME_WAIT",
                is_external=False,
                network_name="proxy",
                count=1,
                is_active=False,
                first_seen=ago_iso(480),
                last_seen=ago_iso(180),
            ),
            ConnectionEdge(
                id="hist-immich-github",
                source="c-immich",
                target="ext:140.82.121.6",
                source_ip="172.20.0.14",
                source_port=54210,
                target_ip="140.82.121.6",
                target_port=443,
                protocol="tcp",
                state="TIME_WAIT",
                is_external=True,
                target_hostname="api.github.com",
                count=1,
                is_active=False,
                first_seen=ago_iso(900),
                last_seen=ago_iso(720),
            ),
            ConnectionEdge(
                id="hist-sidereal-openai",
                source="c-sidereal",
                target="ext:104.18.7.192",
                source_ip="172.20.0.8",
                source_port=55880,
                target_ip="104.18.7.192",
                target_port=443,
                protocol="tcp",
                state="TIME_WAIT",
                is_external=True,
                target_hostname="api.openai.com",
                count=2,
                is_active=False,
                first_seen=ago_iso(3200),
                last_seen=ago_iso(2700),
            ),
            ConnectionEdge(
                id="hist-watchtower-cf",
                source="c-watchtower",
                target="ext:1.1.1.1",
                source_ip="172.20.0.25",
                source_port=56122,
                target_ip="1.1.1.1",
                target_port=443,
                protocol="tcp",
                state="TIME_WAIT",
                is_external=True,
                target_hostname="one.one.one.one",
                count=1,
                is_active=False,
                first_seen=ago_iso(15000),
                last_seen=ago_iso(14400),
            ),
        ]

        for edge in edges:
            edge.is_active = True
            edge.first_seen = now_iso
            edge.last_seen = now_iso

        for ext in external_nodes:
            ext.is_active = True
            ext.last_seen = now_iso

        ext_ids = {ext.id for ext in external_nodes}
        if "ext:104.18.7.192" not in ext_ids:
            external_nodes.append(
                ExternalNode(
                    id="ext:104.18.7.192",
                    ip="104.18.7.192",
                    hostname="api.openai.com",
                    is_private=False,
                    ports=[443],
                    connection_count=2,
                    is_active=False,
                    last_seen=ago_iso(2700),
                )
            )
        if "ext:1.1.1.1" not in ext_ids:
            external_nodes.append(
                ExternalNode(
                    id="ext:1.1.1.1",
                    ip="1.1.1.1",
                    hostname="one.one.one.one",
                    is_private=False,
                    ports=[443],
                    connection_count=1,
                    is_active=False,
                    last_seen=ago_iso(14400),
                )
            )

        active_ids = set()
        for e in edges:
            active_ids.add(e.source)
            if not e.is_external:
                active_ids.add(e.target)

        all_edges = edges + historical_edges

        blocked_attempts = [
            BlockedAttempt(
                id="blk:c-sidereal-db->172.22.0.3:6379/tcp",
                source="c-sidereal-db",
                source_name="sidereal-db",
                source_networks=["sidereal"],
                target_ip="172.22.0.3",
                target_port=6379,
                protocol="tcp",
                target_container_id="c-immich-redis",
                target_container_name="immich-redis",
                target_network="immich",
                reason="syn_timeout",
                count=4,
                is_active=True,
                first_seen=ago_iso(600),
                last_seen=ago_iso(20),
            ),
            BlockedAttempt(
                id="blk:c-immich-redis->1.1.1.1:443/tcp",
                source="c-immich-redis",
                source_name="immich-redis",
                source_networks=["immich"],
                target_ip="1.1.1.1",
                target_port=443,
                protocol="tcp",
                target_hostname="one.one.one.one",
                reason="syn_timeout",
                count=2,
                is_active=False,
                first_seen=ago_iso(1800),
                last_seen=ago_iso(900),
            ),
        ]

        blocked_counters = [
            ContainerBlockedCounter(
                container_id="c-sidereal-db",
                container_name="sidereal-db",
                networks=["sidereal"],
                no_route_count=14,
                tcp_fail_count=3,
                icmp_unreach_count=0,
                first_seen=ago_iso(7200),
                last_seen=ago_iso(30),
            ),
        ]

        return TopologySnapshot(
            timestamp=now_iso,
            mock_mode=True,
            summary=TopologySummary(
                total_containers=len(containers),
                active_containers=len(active_ids),
                total_networks=len(networks),
                internal_edges=sum(1 for e in edges if not e.is_external),
                external_edges=sum(1 for e in edges if e.is_external),
                external_targets=len(external_nodes),
                historical_edges=len(historical_edges),
            ),
            networks=networks,
            containers=containers,
            external_nodes=external_nodes,
            edges=all_edges,
            blocked_attempts=blocked_attempts,
            blocked_counters=blocked_counters,
        )
