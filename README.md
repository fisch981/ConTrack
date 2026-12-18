# ConTrack

[Deutsch](#-deutsch) | [English](#-english) | [Screenshots](#-screenshots)

![Platform](https://img.shields.io/badge/Platform-Docker%20%2B%20FastAPI%20%2B%20React-00F0FF?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-00E676?style=flat-square)

---

## 🇩🇪 Deutsch

**ConTrack** ist ein Live-Netzwerk-Topologie-Visualizer für laufende Docker-Container.

📖 **[Ausführliche Anleitung & Handbuch (Deutsch)](docs/GUIDE_DE.md)**

> **Sicherheitshinweis:** ConTrack benötigt Zugriff auf `/var/run/docker.sock:ro`, `pid: host` sowie die Capabilities `NET_ADMIN` und `SYS_PTRACE`, um aktive und historische Sockets über `/proc/<pid>/net` auszulesen. Die Anwendung besitzt **keine eingebaute Authentifizierung**. Betreibe ConTrack ausschließlich in einem vertrauenswürdigen Heimnetz/VPN oder hinter einem Reverse Proxy mit vorgeschalteter Authentifizierung (z. B. Traefik ForwardAuth / BasicAuth).

### ⚡ Funktionen
- **FastAPI Backend:** Liest über `/var/run/docker.sock:ro` Container, Netzwerke, Ports, Mounts und CPU/RAM-/Traffic-Statistiken aus und analysiert aktive TCP/UDP-Sockets über `/proc/<pid>/net/{tcp,tcp6,udp,udp6}`.
- **Asynchrones Reverse-DNS:** Löst externe Ziel-IPs nicht-blockierend mit TTL-Cache auf.
- **WebSocket-Live-Stream (`/ws/topology`):** Sendet alle 2 Sekunden den aktuellen Graph-Zustand.
- **React Flow Dashboard:** Dark-Mode-UI mit Netzwerk-/Stack-Gruppen, animierten internen & externen Verbindungen, 3-Wege-Filter, Netzwerk-Audit und Detail-Inspector.
- **Mock-Modus (`MOCK_MODE=true`):** Realistische Beispieldaten ohne Docker-Last.
- **Android Companion-App:** Nativer Jetpack-Compose-Client unter [fisch981/ConTrackAndroid](https://github.com/fisch981/ConTrackAndroid).

### ⚙️ Umgebungsvariablen

| Variable | Standard | Beschreibung |
|---|---|---|
| `POLL_INTERVAL_SECONDS` | `2` | Abfrage- und Broadcast-Intervall in Sekunden |
| `HISTORY_RETENTION_SECONDS` | `604800` | Aufbewahrungsdauer historischer Verbindungen (Standard: 7 Tage) |
| `HISTORY_FILE` | `/app/data/history.json` | Speicherort der persistenten Verbindungs-Historie |
| `MOCK_MODE` | `false` | `true` für Demo-Daten ohne Docker-Socket |
| `ALLOWED_ORIGINS` | `*` | Komma-separierte Origin-Whitelist für CORS & Browser-WebSockets |
| `TZ` | `Europe/Berlin` | Zeitzone für Zeitstempel |

### 🛠️ Installation & Betrieb

```bash
docker compose up -d --build
```
Anschließend erreichbar unter `http://localhost:8000`.

#### Beispiel hinter Traefik (Reverse Proxy)
```yaml
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.contrack.rule=Host(`contrack.example.com`)"
      - "traefik.http.services.contrack.loadbalancer.server.port=8000"
```

#### Lokale Entwicklung / Mock-Modus
```bash
cd frontend
npm install
npm run mock-server   # Port 8000
npm run dev           # Port 5173
```

---

## 🇬🇧 English

**ConTrack** is a live network topology visualizer for running Docker containers.

📖 **[Detailed User & Admin Guide (English)](docs/GUIDE_EN.md)**

> **Security Notice:** ConTrack requires `/var/run/docker.sock:ro`, `pid: host`, and the `NET_ADMIN` / `SYS_PTRACE` capabilities to inspect active and historical sockets via `/proc/<pid>/net`. It has **no built-in authentication**. Run ConTrack only inside a trusted LAN/VPN or behind a reverse proxy with authentication (e.g. Traefik ForwardAuth / BasicAuth).

### ⚡ Features
- **FastAPI Backend:** Reads containers, networks, ports, mounts, and CPU/RAM/traffic stats via `/var/run/docker.sock:ro` and inspects active TCP/UDP sockets via `/proc/<pid>/net/{tcp,tcp6,udp,udp6}`.
- **Asynchronous Reverse DNS:** Resolves external target IPs non-blocking with a TTL cache.
- **WebSocket Live Stream (`/ws/topology`):** Broadcasts the current graph state every 2 seconds.
- **React Flow Dashboard:** Dark-mode UI with network/stack groups, animated internal & external connections, 3-way filters, network audit, and detail inspector.
- **Mock Mode (`MOCK_MODE=true`):** Realistic sample data without Docker load.
- **Android Companion App:** Native Jetpack Compose client at [fisch981/ConTrackAndroid](https://github.com/fisch981/ConTrackAndroid).

### ⚙️ Environment Variables

| Variable | Default | Description |
|---|---|---|
| `POLL_INTERVAL_SECONDS` | `2` | Polling and broadcast interval in seconds |
| `HISTORY_RETENTION_SECONDS` | `604800` | Retention window for historical connections (default: 7 days) |
| `HISTORY_FILE` | `/app/data/history.json` | Path for persisted connection history |
| `MOCK_MODE` | `false` | `true` for demo data without a Docker socket |
| `ALLOWED_ORIGINS` | `*` | Comma-separated origin whitelist for CORS & browser WebSockets |
| `TZ` | `Europe/Berlin` | Timezone for timestamps |

### 🛠️ Installation & Setup

```bash
docker compose up -d --build
```
Available afterwards at `http://localhost:8000`.

#### Reverse Proxy Example (Traefik)
```yaml
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.contrack.rule=Host(`contrack.example.com`)"
      - "traefik.http.services.contrack.loadbalancer.server.port=8000"
```

#### Local Development / Mock Mode
```bash
cd frontend
npm install
npm run mock-server   # Port 8000
npm run dev           # Port 5173
```

---

## 📸 Screenshots

| Topologie-Graph / *Topology Graph* | Detail-Inspector / *Detail Inspector* | Netzwerk-Audit / *Network Audit* |
| :---: | :---: | :---: |
| <img src="screenshots/01-topology-overview.png" width="320" alt="Topology Graph" /> | <img src="screenshots/02-container-inspector.png" width="320" alt="Detail Inspector" /> | <img src="screenshots/03-network-audit.png" width="320" alt="Network Audit" /> |
| Live-Topologie mit Stack-Gruppen und Verbindungen<br>*Live topology with stack groups and connections* | Container-Details, Ports, Mounts und Ziel-Domains<br>*Container details, ports, mounts, and target domains* | Netzwerk- & Isolations-Audit inkl. blockierter Versuche<br>*Network & isolation audit including blocked attempts* |

---

## 📄 Lizenz / License

MIT License — see [LICENSE](LICENSE).
