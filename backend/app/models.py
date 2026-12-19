from __future__ import annotations

from pydantic import BaseModel, Field


class PortMapping(BaseModel):
    container_port: int
    protocol: str = "tcp"
    host_ip: str | None = None
    host_port: int | None = None


class MountInfo(BaseModel):
    type: str
    source: str
    destination: str
    mode: str = ""
    rw: bool = True


class NetworkMembership(BaseModel):
    network_id: str
    network_name: str
    ip_address: str
    gateway: str = ""
    mac_address: str = ""
    aliases: list[str] = Field(default_factory=list)


class ContainerStats(BaseModel):
    cpu_percent: float = 0.0
    memory_mb: float = 0.0
    memory_limit_mb: float = 0.0
    memory_percent: float = 0.0
    rx_bytes_per_sec: float = 0.0
    tx_bytes_per_sec: float = 0.0


class NetworkGroup(BaseModel):
    id: str
    name: str
    driver: str = "bridge"
    subnet: str = ""
    gateway: str = ""
    internal: bool = False
    container_ids: list[str] = Field(default_factory=list)


class ContainerNode(BaseModel):
    id: str
    short_id: str
    name: str
    image: str
    status: str
    state: str
    health_status: str | None = None
    restart_count: int = 0
    pid: int = 0
    created: str = ""
    primary_network: str = "host"
    stack: str = "standalone"
    networks: list[NetworkMembership] = Field(default_factory=list)
    ports: list[PortMapping] = Field(default_factory=list)
    listening_ports: list[str] = Field(default_factory=list)
    mounts: list[MountInfo] = Field(default_factory=list)
    stats: ContainerStats = Field(default_factory=ContainerStats)
    labels: dict[str, str] = Field(default_factory=dict)


class ExternalNode(BaseModel):
    id: str
    ip: str
    hostname: str | None = None
    is_private: bool = False
    is_tailscale: bool = False
    ports: list[int] = Field(default_factory=list)
    connection_count: int = 0
    is_active: bool = True
    last_seen: str = ""


class ConnectionEdge(BaseModel):
    id: str
    source: str
    target: str
    source_ip: str
    source_port: int
    target_ip: str
    target_port: int
    protocol: str
    state: str
    is_external: bool
    network_name: str | None = None
    target_hostname: str | None = None
    count: int = 1
    is_active: bool = True
    first_seen: str = ""
    last_seen: str = ""


class BlockedAttempt(BaseModel):
    id: str
    source: str
    source_name: str
    source_networks: list[str] = Field(default_factory=list)
    target_ip: str
    target_port: int
    protocol: str = "tcp"
    target_container_id: str | None = None
    target_container_name: str | None = None
    target_network: str | None = None
    target_hostname: str | None = None
    reason: str = "syn_timeout"
    count: int = 1
    is_active: bool = True
    first_seen: str = ""
    last_seen: str = ""


class ContainerBlockedCounter(BaseModel):
    container_id: str
    container_name: str
    networks: list[str] = Field(default_factory=list)
    no_route_count: int = 0
    tcp_fail_count: int = 0
    icmp_unreach_count: int = 0
    first_seen: str = ""
    last_seen: str = ""


class TopologySummary(BaseModel):
    total_containers: int
    active_containers: int
    total_networks: int
    internal_edges: int
    external_edges: int
    external_targets: int
    historical_edges: int = 0


class TopologySnapshot(BaseModel):
    timestamp: str
    mock_mode: bool
    summary: TopologySummary
    networks: list[NetworkGroup] = Field(default_factory=list)
    containers: list[ContainerNode] = Field(default_factory=list)
    external_nodes: list[ExternalNode] = Field(default_factory=list)
    edges: list[ConnectionEdge] = Field(default_factory=list)
    blocked_attempts: list[BlockedAttempt] = Field(default_factory=list)
    blocked_counters: list[ContainerBlockedCounter] = Field(default_factory=list)
