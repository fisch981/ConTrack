from __future__ import annotations

import ipaddress
import socket
from dataclasses import dataclass
from pathlib import Path

SOCKET_STATES: dict[str, str] = {
    "01": "ESTABLISHED",
    "02": "SYN_SENT",
    "03": "SYN_RECV",
    "04": "FIN_WAIT1",
    "05": "FIN_WAIT2",
    "06": "TIME_WAIT",
    "07": "CLOSE",
    "08": "CLOSE_WAIT",
    "09": "LAST_ACK",
    "0A": "LISTEN",
    "0B": "CLOSING",
}

ACTIVE_TCP_STATES = {"ESTABLISHED", "SYN_RECV", "CLOSE_WAIT"}
SYN_SENT_STATE = "SYN_SENT"
CLOSING_TCP_STATES = {"TIME_WAIT", "FIN_WAIT1", "FIN_WAIT2", "LAST_ACK", "CLOSING"}
TRACKED_TCP_STATES = ACTIVE_TCP_STATES | CLOSING_TCP_STATES | {SYN_SENT_STATE}


@dataclass(frozen=True)
class RawSocket:
    protocol: str
    local_ip: str
    local_port: int
    remote_ip: str
    remote_port: int
    state: str


@dataclass(frozen=True)
class SnmpCounters:
    out_no_routes: int = 0
    tcp_attempt_fails: int = 0
    icmp_in_dest_unreachs: int = 0


def read_proc_snmp(pid: int) -> SnmpCounters:
    """Parse /proc/<pid>/net/snmp for OutNoRoutes, AttemptFails, and InDestUnreachs."""
    if pid <= 0:
        return SnmpCounters()

    snmp_path = Path(f"/proc/{pid}/net/snmp")
    try:
        lines = snmp_path.read_text(encoding="utf-8", errors="ignore").splitlines()
    except OSError:
        return SnmpCounters()

    sections: dict[str, dict[str, int]] = {}
    i = 0
    while i + 1 < len(lines):
        header_parts = lines[i].split()
        value_parts = lines[i + 1].split()
        if (
            header_parts
            and value_parts
            and header_parts[0] == value_parts[0]
            and header_parts[0].endswith(":")
        ):
            section_name = header_parts[0][:-1]
            mapping: dict[str, int] = {}
            for col, raw_val in zip(header_parts[1:], value_parts[1:]):
                try:
                    mapping[col] = int(raw_val)
                except ValueError:
                    continue
            sections[section_name] = mapping
            i += 2
        else:
            i += 1

    ip_sec = sections.get("Ip", {})
    tcp_sec = sections.get("Tcp", {})
    icmp_sec = sections.get("Icmp", {})
    return SnmpCounters(
        out_no_routes=ip_sec.get("OutNoRoutes", 0),
        tcp_attempt_fails=tcp_sec.get("AttemptFails", 0),
        icmp_in_dest_unreachs=icmp_sec.get("InDestUnreachs", 0),
    )


def _decode_ipv4(hex_ip: str) -> str:
    raw = int(hex_ip, 16)
    return socket.inet_ntoa(raw.to_bytes(4, byteorder="little"))


def _decode_ipv6(hex_ip: str) -> str:
    # /proc/net/tcp6 stores IPv6 as 4 little-endian 32-bit words.
    words = [int(hex_ip[i : i + 8], 16).to_bytes(4, "little") for i in range(0, 32, 8)]
    addr = ipaddress.IPv6Address(b"".join(words))
    if addr.ipv4_mapped is not None:
        return str(addr.ipv4_mapped)
    return str(addr)


def _decode_endpoint(endpoint: str, is_v6: bool) -> tuple[str, int] | None:
    hex_ip, hex_port = endpoint.split(":", 1)
    port = int(hex_port, 16)
    if is_v6:
        if len(hex_ip) != 32:
            return None
        return _decode_ipv6(hex_ip), port
    if len(hex_ip) != 8:
        return None
    return _decode_ipv4(hex_ip), port


def _is_ignored_remote(ip: str, port: int) -> bool:
    if port == 0 or ip in ("0.0.0.0", "::", "*"):
        return True
    try:
        addr = ipaddress.ip_address(ip)
        return addr.is_loopback or addr.is_unspecified or addr.is_multicast
    except ValueError:
        return True


def read_proc_net(pid: int) -> tuple[set[str], list[RawSocket]]:
    """Parse /proc/<pid>/net/{tcp,tcp6,udp,udp6} for listening ports & active sockets."""
    listening_ports: set[str] = set()
    active_sockets: list[RawSocket] = []

    if pid <= 0:
        return listening_ports, active_sockets

    proc_net_dir = Path(f"/proc/{pid}/net")
    if not proc_net_dir.exists():
        return listening_ports, active_sockets

    tables = (
        ("tcp", "tcp", False),
        ("tcp6", "tcp", True),
        ("udp", "udp", False),
        ("udp6", "udp", True),
    )

    for filename, proto, is_v6 in tables:
        table_path = proc_net_dir / filename
        try:
            lines = table_path.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            continue

        for line in lines[1:]:
            parts = line.split()
            if len(parts) < 4:
                continue
            local_parsed = _decode_endpoint(parts[1], is_v6)
            remote_parsed = _decode_endpoint(parts[2], is_v6)
            if local_parsed is None or remote_parsed is None:
                continue

            local_ip, local_port = local_parsed
            remote_ip, remote_port = remote_parsed
            state = SOCKET_STATES.get(parts[3].upper(), parts[3].upper())

            if state == "LISTEN" or (proto == "udp" and remote_port == 0 and local_port > 0):
                listening_ports.add(f"{local_port}/{proto}")
                continue

            if _is_ignored_remote(remote_ip, remote_port):
                continue

            if proto == "tcp" and state not in TRACKED_TCP_STATES:
                continue

            active_sockets.append(
                RawSocket(
                    protocol=proto,
                    local_ip=local_ip,
                    local_port=local_port,
                    remote_ip=remote_ip,
                    remote_port=remote_port,
                    state=state,
                )
            )

    return listening_ports, active_sockets
