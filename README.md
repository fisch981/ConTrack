# ConTrack

[Deutsch](#-deutsch) | [English](#-english)

![Platform](https://img.shields.io/badge/Platform-Docker%20%2B%20FastAPI%20%2B%20React-00F0FF?style=flat-square)

---

## 🇩🇪 Deutsch

**ConTrack** ist ein Live-Netzwerk-Topologie-Visualizer für laufende Docker-Container.

### ⚡ Funktionen
- **FastAPI Backend:** Liest über `/var/run/docker.sock:ro` Container, Netzwerke, Ports, Mounts und CPU/RAM-/Traffic-Statistiken aus und analysiert aktive TCP/UDP-Sockets über `/proc/<pid>/net/{tcp,tcp6,udp,udp6}`.
- **Asynchrones Reverse-DNS:** Löst externe Ziel-IPs nicht-blockierend mit TTL-Cache auf.
- **WebSocket-Live-Stream (`/ws/topology`):** Sendet alle 2 Sekunden den aktuellen Graph-Zustand.
- **React Flow Dashboard:** Dark-Mode-UI mit Netzwerk-/Stack-Gruppen, animierten internen & externen Verbindungen, 3-Wege-Filter, Netzwerk-Audit und Detail-Inspector.
- **Mock-Modus (`MOCK_MODE=true`):** Realistische Beispieldaten ohne Docker-Last.

### 🛠️ Entwicklung & Build
```bash
docker compose up -d --build
```
Anschließend erreichbar unter `http://localhost:8000`.

Lokale Entwicklung / Mock-Modus:
```bash
cd frontend
npm install
npm run mock-server   # Port 8000
npm run dev           # Port 5173
```

---

## 🇬🇧 English

**ConTrack** is a live network topology visualizer for running Docker containers.

### ⚡ Features
- **FastAPI Backend:** Reads containers, networks, ports, mounts, and CPU/RAM/traffic stats via `/var/run/docker.sock:ro` and inspects active TCP/UDP sockets via `/proc/<pid>/net/{tcp,tcp6,udp,udp6}`.
- **Asynchronous Reverse DNS:** Resolves external target IPs non-blocking with a TTL cache.
- **WebSocket Live Stream (`/ws/topology`):** Broadcasts the current graph state every 2 seconds.
- **React Flow Dashboard:** Dark-mode UI with network/stack groups, animated internal & external connections, 3-way filters, network audit, and detail inspector.
- **Mock Mode (`MOCK_MODE=true`):** Realistic sample data without Docker load.

### 🛠️ Development & Build
```bash
docker compose up -d --build
```
Available afterwards at `http://localhost:8000`.

Local development / mock mode:
```bash
cd frontend
npm install
npm run mock-server   # Port 8000
npm run dev           # Port 5173
```

---

## 📄 Lizenz / License

Private / Internal Use.
