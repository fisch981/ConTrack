# ConTrack

Live-Netzwerk-Topologie-Visualizer für laufende Docker-Container.

## Features
- **FastAPI Backend**: Liest über `/var/run/docker.sock:ro` Container, Netzwerke, Ports, Mounts und CPU/RAM-Statistiken aus und analysiert aktive TCP/UDP-Sockets über `/proc/<pid>/net/{tcp,tcp6,udp,udp6}`.
- **Asynchrones Reverse-DNS**: Löst externe Ziel-IPs nicht-blockierend mit TTL-Cache auf.
- **WebSocket-Live-Stream (`/ws/topology`)**: Sendet alle 2 Sekunden den aktuellen Graph-Zustand.
- **React Flow Dashboard**: Dark-Mode Cyberpunk/DevOps-UI mit Netzwerk-Gruppen, animierten internen (Cyan) & externen (Magenta/Amber) Verbindungen, 3-Wege-Filter und Detail-Inspector.
- **Mock-Modus (`MOCK_MODE=true`)**: Realistische `server1.lokal`-Beispieldaten ohne Docker-Last.

## Deployment (Docker Compose)
```bash
docker compose up -d --build
```
Anschließend erreichbar unter `http://localhost:8000`.

## Lokale Entwicklung / Mock-Modus
```bash
cd frontend
npm install
npm run mock-server   # Port 8000
npm run dev           # Port 5173
```
