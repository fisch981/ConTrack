# ConTrack – Detailed User & Admin Guide (English)

> [Deutsche Anleitung](GUIDE_DE.md) | [Back to README](../README.md)

This guide covers installation, architecture, every Web UI feature, and practical networking topics (Docker gateways, NAT/Traefik behavior, custom IP aliases, troubleshooting) for **ConTrack**.

---

## 1. Overview & Architecture

**ConTrack** visualizes running Docker containers, Compose stacks, Docker networks, and active/historical TCP/UDP connections in real time — without installing agents or sidecars inside target containers.

- **Container & Network Metadata:** Read-only access via `/var/run/docker.sock`.
- **Socket & Traffic Inspection:** Using `pid: host` with `NET_ADMIN` and `SYS_PTRACE` capabilities, the backend reads kernel socket tables (`/proc/<pid>/net/tcp`, `tcp6`, `udp`, `udp6`) and SNMP counters (`OutNoRoutes`, `AttemptFails`).
- **Real-Time Updates:** A background loop polls every **2 seconds** (configurable) and pushes snapshots over WebSocket (`/ws/topology`) to all connected browsers and Android clients.

![Topology Overview](../screenshots/01-topology-overview.png)

---

## 2. Installation & Configuration

### 2.1 Docker Compose

```yaml
services:
  contrack:
    build: .
    image: contrack:latest
    container_name: contrack
    restart: unless-stopped
    pid: host
    cap_add:
      - NET_ADMIN
      - SYS_PTRACE
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
      - /etc/localtime:/etc/localtime:ro
      - ./data:/app/data
    environment:
      - TZ=Europe/Berlin
      - MOCK_MODE=false
      - POLL_INTERVAL_SECONDS=2
      - HISTORY_RETENTION_SECONDS=604800
      - HISTORY_FILE=/app/data/history.json
    ports:
      - "8000:8000"
```

### 2.2 Environment Variables

| Variable | Default | Description |
|---|---|---|
| `MOCK_MODE` | `false` | Set `true` to run with simulated demo containers (no Docker socket needed). |
| `POLL_INTERVAL_SECONDS` | `2` | Poll interval in seconds (minimum `1`). |
| `HISTORY_RETENTION_SECONDS` | `604800` | Retention for historical edges in seconds (`604800` = 7 days). |
| `HISTORY_FILE` | `/app/data/history.json` | Persistent storage file for connection history. |
| `CONTRACK_ALIASES_PATH` | `<HISTORY_FILE dir>/ip_aliases.json` | Persistent storage file for custom IP-to-name aliases. |
| `ALLOWED_ORIGINS` | `*` | Comma-separated list of allowed browser origins for CORS & WebSocket (e.g. `https://contrack.example.local`). Native clients (Android app) without an `Origin` header remain allowed. |

### 2.3 Reverse Proxy & TLS (e.g. Traefik)

Ensure your reverse proxy forwards WebSocket upgrades for `/ws/topology`. With Traefik:

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.contrack.rule=Host(`contrack.example.local`)"
  - "traefik.http.services.contrack.loadbalancer.server.port=8000"
```

> **Security Note:** Because ConTrack exposes container topologies, IPs, and mount paths, keep it on a private LAN/VPN (e.g. Tailscale) or behind authentication (e.g. Authelia/Authentik) rather than exposing it directly to the public internet.

---

## 3. Web UI Guide

### 3.1 TopBar: Grouping, History & Filters

- **Grouping (`Netze`, `Stacks`, `Images`, `Flach`):** Group containers by primary Docker network, Compose stack, image repository, or display them flat without group boxes.
- **History Window (`Nur Live` up to `7 Tage`):** Include recently closed connections (`HIST`) from the selected time window alongside live traffic.
- **Direction Filters:**
  - `Alle Container` – show all containers and edges.
  - `Nur aktive Verbindungen` – hide historical edges.
  - `Nur interne` – container-to-container traffic only.
  - `Externe Zugriffe` – external targets only (LAN, VPN, internet).
- **Ports/Protocols Filter:** Filter by specific ports and protocols (with automatic service names like `HTTPS`, `PostgreSQL`, `Redis`, `DNS`).

![Ports and Protocols Filter](../screenshots/04-ports-filter.png)

- **`Internet bündeln`:** Collapses many individual public internet IPs into a single summary node. Local **LAN** targets (amber) and **Tailscale** targets (`100.64.0.0/10` & `fd7a:115c:a1e0::/48`, violet) stay intentionally separate and visible.
- **`App installieren` (PWA):** When served over HTTPS or `localhost`, an **“App installieren”** button appears in the TopBar (alongside the browser address bar prompt) to install ConTrack as a standalone desktop or mobile web app. On iOS/Safari, use *Share → Add to Home Screen*.
- **Search:** Live filter by container name, stack, IP address, or image.
- **Pause / Live:** Freezes the graph for inspection.
- **`Layout`:** Resets manually dragged node positions back to the automatic layout.

### 3.2 Topology Graph & Routing

- **Edge Color Coding:**
  - **Cyan (animated):** Active internal container-to-container connection.
  - **Pink (animated):** Active external connection (LAN, VPN, gateway, or internet).
  - **Indigo (dashed):** Historical internal connection.
  - **Amber (dashed):** Historical external connection.
- **Parallel Connection Counter (`×N`):** A label like `TCP :6379 ×18` means the source container currently has **18 parallel TCP sockets** open to that target port (e.g. worker/connection pools). Single connections omit `×1`.
- **Automatic Obstacle-Avoiding Routing:** Cross-column and external edges automatically route around intermediate container and group boxes.
- **Interaction & Focus:**
  - **Click a node:** Highlights 1-hop neighbors and dims unrelated nodes.
  - **Multi-select (`Ctrl` / `Shift` + Click):** Isolates multiple selected nodes together.
  - **Drag & Drop:** Move nodes or groups freely; edge routing updates immediately when you release.

### 3.3 Detail Inspector

Click any container, edge, or external target to open the **Detail Inspector** on the right:

![Detail Inspector](../screenshots/02-container-inspector.png)

- **Container:** Status (`RUNNING`/`HEALTHY`), image, CPU/RAM usage, network throughput (`RX`/`TX`), all network IPs, published ports, mounts (`RO`/`RW`), and active/historical connections.
- **External Target:** Resolved hostname (or custom IP alias), IP address, target ports, and accessing containers.

### 3.4 Network & Isolation Audit

Click **`Netze-Audit`** to inspect network segmentation:

![Network & Isolation Audit](../screenshots/03-network-audit.png)

- **Isolatable Networks:** Networks where no container requires internet access and `internal: true` can be enabled.
- **Bridge Pairs:** Containers attached to multiple networks that bridge segments together.
- **Blocked Attempts:** Detects failed connection attempts (`OutNoRoutes`, `AttemptFails`, `SYN_SENT`).
- **Export:** Download audit results as **JSON** or **CSV**.

### 3.5 Custom IP Names & Aliases

Click **`IP-Namen`** in the TopBar to assign persistent names to external IPs (such as Tailscale clients or LAN devices):

![Custom IP Names & Aliases](../screenshots/05-ip-aliases.png)

- Aliases are stored persistently in `/app/data/ip_aliases.json` and **take precedence over reverse-DNS**.
- You can also manage aliases via REST API:
  - `GET /api/aliases`
  - `PUT /api/aliases` (`{"ip": "100.78.235.86", "name": "handy-thorsten"}`)
  - `DELETE /api/aliases/{ip}`

---

## 4. Practical FAQ & Troubleshooting

### Why do I see `Docker-Gateway (<network>)` (e.g. `172.25.0.1`)?
Every Docker bridge network has a gateway IP (usually `.1`) representing the Docker host itself. ConTrack automatically labels these IPs as `Docker-Gateway (<network>)` unless you override them with a custom IP alias.

### Why don't I see my real client/Tailscale IP behind Traefik or `docker-proxy`?
For published ports (`ports: "443:443"`), Docker's `docker-proxy` / NAT rewrites the incoming source IP to the bridge network's gateway IP. From inside the container's `/proc/net/tcp`, the peer appears as `172.25.0.1` rather than the original client IP. Only `host`-network containers or outbound connections from containers see the real remote IP.

### The canvas stays empty or stuck on `Verbinde mit ConTrack WebSocket...`
1. Check `GET /api/health` in your browser (should return `{"status":"ok", ...}`).
2. Verify your reverse proxy forwards WebSocket upgrades (`Upgrade: websocket`, `Connection: Upgrade`) for `/ws/topology`.
3. Check container logs (`docker logs contrack`) if `/var/run/docker.sock` or `pid: host` is missing.
