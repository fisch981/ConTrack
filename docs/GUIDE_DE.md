# ConTrack – Ausführliches Benutzer- & Admin-Handbuch (Deutsch)

> [English Guide](GUIDE_EN.md) | [Zurück zur README](../README.md)

Dieses Handbuch beschreibt Installation, Architektur, alle Funktionen der Web-Oberfläche sowie typische Praxisfragen (Docker-Gateways, NAT/Traefik, IP-Namen, Troubleshooting) für **ConTrack**.

---

## 1. Überblick & Funktionsweise

**ConTrack** visualisiert laufende Docker-Container, Compose-Stacks, Docker-Netzwerke sowie aktive und historische TCP/UDP-Verbindungen in Echtzeit – ohne Agenten oder Sidecars in den Ziel-Containern.

- **Container- & Netzwerk-Metadaten:** Liest ConTrack schreibgeschützt über `/var/run/docker.sock`.
- **Socket- & Traffic-Analyse:** Über `pid: host` und die Capabilities `NET_ADMIN` + `SYS_PTRACE` liest das Backend direkt die Kernel-Socket-Tabellen (`/proc/<pid>/net/tcp`, `tcp6`, `udp`, `udp6`) sowie SNMP-Fehlerzähler (`OutNoRoutes`, `AttemptFails`).
- **Echtzeit-Push:** Ein Hintergrund-Loop pollt standardmäßig alle **2 Sekunden** und pusht den aktualisierten Snapshot per WebSocket (`/ws/topology`) an alle verbundenen Browser und Android-Clients.

![Topologie-Übersicht](../screenshots/01-topology-overview.png)

---

## 2. Installation & Konfiguration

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

### 2.2 Umgebungsvariablen

| Variable | Standard | Beschreibung |
|---|---|---|
| `MOCK_MODE` | `false` | `true` startet ConTrack mit simulierten Demo-Containern (ohne Docker-Socket). |
| `POLL_INTERVAL_SECONDS` | `2` | Abfrageintervall in Sekunden (Minimum `1`). |
| `HISTORY_RETENTION_SECONDS` | `604800` | Aufbewahrungsdauer historischer Verbindungen in Sekunden (`604800` = 7 Tage). |
| `HISTORY_FILE` | `/app/data/history.json` | Speicherort für die persistente Verbindungshistorie. |
| `CONTRACK_ALIASES_PATH` | `<HISTORY_FILE-Ordner>/ip_aliases.json` | Speicherort für eigene IP-Namen / Aliase. |
| `ALLOWED_ORIGINS` | `*` | Kommagetrennte Liste erlaubter Browser-Origins für CORS & WebSocket (z. B. `https://contrack.example.local`). Native Clients (Android-App) ohne `Origin`-Header bleiben erlaubt. |

### 2.3 Reverse Proxy & TLS (z. B. Traefik)

Hinter einem Reverse Proxy müssen WebSocket-Upgrades (`/ws/topology`) durchgeleitet werden. Bei Traefik genügt in der Regel:

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.contrack.rule=Host(`contrack.example.local`)"
  - "traefik.http.services.contrack.loadbalancer.server.port=8000"
```

> **Sicherheitshinweis:** Da ConTrack Container-Topologien, IPs und Mount-Pfade anzeigt, sollte die Web-Oberfläche nicht ungeschützt im öffentlichen Internet stehen, sondern nur im LAN/VPN (z. B. Tailscale) oder hinter einer Authentifizierung (z. B. Authelia/Authentik) betrieben werden.

---

## 3. Bedienung der Web-Oberfläche

### 3.1 TopBar: Ansicht, Historie & Filter

In der oberen Leiste steuerst du Darstellung und Filterung:

- **Gruppierung (`Netze`, `Stacks`, `Images`, `Flach`):** Gruppiert Container wahlweise nach ihrem primären Docker-Netzwerk, ihrem Compose-Stack, ihrem Image-Repository oder stellt alle Knoten flach ohne Gruppenrahmen dar.
- **Historien-Zeitfenster (`Nur Live` bis `7 Tage`):** Blendet zusätzlich zu aktiven Verbindungen auch bereits beendete Verbindungen aus dem gewählten Zeitraum ein (`HIST`).
- **Richtungsfilter:**
  - `Alle Container` – zeigt alle Container und Verbindungen.
  - `Nur aktive Verbindungen` – blendet historische Kanten aus.
  - `Nur interne` – zeigt ausschließlich Container-zu-Container-Verbindungen.
  - `Externe Zugriffe` – zeigt ausschließlich Verbindungen zu externen Zielen (LAN, VPN, Internet).
- **Ports/Protokolle-Filter:** Filtert gezielt nach einzelnen Ports und Protokollen (inkl. erkannter Dienstnamen wie `HTTPS`, `PostgreSQL`, `Redis`, `DNS`).

![Ports- und Protokoll-Filter](../screenshots/04-ports-filter.png)

- **`Internet bündeln`:** Fasst viele einzelne öffentliche Internet-IPs zu einem übersichtlichen Sammel-Knoten zusammen. Lokale **LAN**-Ziele (Amber) sowie **Tailscale**-Ziele (`100.64.0.0/10` & `fd7a:115c:a1e0::/48`, Violett) bleiben dabei bewusst separat sichtbar.
- **`App installieren` (PWA):** Bei Auslieferung über HTTPS oder `localhost` erscheint der Button **„App installieren“** in der TopBar (sowie im Browser-Menü / der Adressleiste), um ConTrack als eigenständige Desktop- oder Mobile-Web-App zu installieren. Auf iOS/Safari erfolgt die Installation über *Teilen → Zum Home-Bildschirm*.
- **Suche:** Filtert live nach Container-Name, Stack, IP-Adresse oder Image.
- **Pause / Live:** Friert den aktuellen Graphen ein, um Verbindungen in Ruhe zu analysieren.
- **`Layout`:** Setzt manuell verschobene Knoten wieder auf das automatische Layout zurück.

### 3.2 Topologie-Graph & Routing

- **Farbcodierung der Verbindungen:**
  - **Cyan (animiert):** Aktive interne Container-zu-Container-Verbindung.
  - **Pink (animiert):** Aktive externe Verbindung (LAN, VPN, Gateway oder Internet).
  - **Indigo (gestrichelt):** Historische interne Verbindung.
  - **Amber (gestrichelt):** Historische externe Verbindung.
- **Verbindungszähler (`×N`):** Steht z. B. `TCP :6379 ×18` auf einer Linie, hält der Quell-Container aktuell **18 parallele TCP-Sockets** zum Ziel-Port offen (z. B. durch Worker-Pools). Bei nur einer Verbindung wird kein `×1` angezeigt.
- **Automatisches Hindernis-Routing:** Spaltenübergreifende und externe Verbindungen weichen automatisch um Container- und Gruppen-Boxen herum aus, sodass Linien nicht hinter Knoten hindurchlaufen.
- **Interaktion & Fokus:**
  - **Klick auf Knoten:** Wählt den Knoten aus und blendet nicht verbundene Knoten leicht ab (1-Hop-Fokus).
  - **Mehrfachauswahl (`Strg` / `Shift` + Klick):** Isoliert mehrere gewählte Knoten gemeinsam.
  - **Drag & Drop:** Knoten und Gruppen lassen sich frei verschieben; das Edge-Routing passt sich beim Loslassen sofort an.

### 3.3 Detail-Inspector

Ein Klick auf einen Container, eine Verbindung oder ein externes Ziel öffnet rechts den **Detail-Inspector**:

![Detail-Inspector](../screenshots/02-container-inspector.png)

- **Container:** Status (`RUNNING`/`HEALTHY`), Image, CPU/RAM-Auslastung, Netzwerk-Durchsatz (`RX`/`TX`), alle Netzwerk-IPs, veröffentlichte Ports, Mounts (`RO`/`RW`) sowie aktive und historische Verbindungen.
- **Externes Ziel:** Aufgelöster Hostname (oder eigener IP-Alias), IP-Adresse, Ziel-Ports und zugreifende Container.

### 3.4 Netzwerk- & Isolations-Audit

Über **`Netze-Audit`** prüfst du die Netzwerk-Segmentierung deines Hosts:

![Netzwerk- & Isolations-Audit](../screenshots/03-network-audit.png)

- **Isolierbar:** Netze, in denen kein Container Internet-Zugriff benötigt und die per `internal: true` abgeschottet werden können.
- **Bridge-Paare:** Container, die in mehreren Netzen hängen und dadurch als Brücke zwischen Segmenten wirken.
- **Blockierte Verbindungen:** Erkennt fehlgeschlagene Verbindungsversuche (`OutNoRoutes`, `AttemptFails`, `SYN_SENT`).
- **Export:** Ergebnisse lassen sich als **JSON** oder **CSV** herunterladen.

### 3.5 Eigene IP-Namen & Aliase

Über **`IP-Namen`** in der TopBar kannst du externen IPs (z. B. Tailscale-Clients oder NAS/Router-IPs) feste Namen zuweisen:

![Eigene IP-Namen & Aliase](../screenshots/05-ip-aliases.png)

- Eigene Aliase werden persistent in `/app/data/ip_aliases.json` gespeichert und haben **Vorrang vor Reverse-DNS**.
- Alternativ lassen sich Aliase auch per REST-API verwalten:
  - `GET /api/aliases`
  - `PUT /api/aliases` (`{"ip": "100.78.235.86", "name": "handy-thorsten"}`)
  - `DELETE /api/aliases/{ip}`

---

## 4. Praxis-FAQ & Troubleshooting

### Warum sehe ich `Docker-Gateway (<Netzwerk>)` (z. B. `172.25.0.1`)?
Jedes Docker-Bridge-Netzwerk hat eine Gateway-IP (meist `.1`), über die der Docker-Host selbst mit den Containern kommuniziert. ConTrack beschriftet diese IPs automatisch als `Docker-Gateway (<Netzwerkname>)`, solange kein eigener IP-Alias gesetzt wurde.

### Warum sehe ich hinter Traefik oder `docker-proxy` nicht meine echte Client-/Tailscale-IP?
Bei veröffentlichten Ports (`ports: "443:443"`) maskiert Docker eingehende Pakete per NAT (`docker-proxy`) auf die Gateway-IP des jeweiligen Bridge-Netzes. Aus Sicht des Container-Sockets (`/proc/net/tcp`) ist die Gegenstelle daher `172.25.0.1` und nicht die ursprüngliche Client-IP. Nur Container im `host`-Netzwerk (z. B. AdGuard, rclone) oder ausgehende Verbindungen sehen die echte Gegenstelle.

### Die Ansicht bleibt leer oder zeigt `Verbinde mit ConTrack WebSocket...`
1. Prüfe `GET /api/health` im Browser (muss `{"status":"ok", ...}` liefern).
2. Stelle sicher, dass dein Reverse Proxy WebSocket-Upgrades (`Upgrade: websocket`, `Connection: Upgrade`) für `/ws/topology` weiterleitet.
3. Prüfe die Container-Logs (`docker logs contrack`), falls `/var/run/docker.sock` oder `pid: host` fehlen.
