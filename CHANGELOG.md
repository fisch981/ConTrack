# Changelog

All notable changes to ConTrack will be documented in this file.

---

## [1.18.0] - 2026-12-19

### Deutsch
- **Neu:** Eigene Kategorie **`TAILSCALE`** für Ziele im Tailscale-Adressbereich (`100.64.0.0/10` und `fd7a:115c:a1e0::/48`) mit violetter Darstellung (`purple-400`/`#A855F7`), eigenem Badge und Inspector-Label.
- **Behoben:** Tailscale-IPs zählen nicht mehr als öffentliches Internet und werden bei aktivierter Option **„Internet bündeln“** nicht mehr in den `Internet`-Block zusammengefasst; historische Einträge in `history.py` werden automatisch nachklassifiziert.
- **Neu:** PWA-Installierbarkeit für die Web-Oberfläche (`manifest.webmanifest`, App-Icons, schlanker Network-First-Service-Worker ohne Caching von `/api/*` und `/ws/*`, iOS-Meta-Tags sowie Button **„App installieren“** in der TopBar).

### English
- **Added:** Dedicated **`TAILSCALE`** category for targets in Tailscale address ranges (`100.64.0.0/10` and `fd7a:115c:a1e0::/48`) with violet styling (`purple-400`/`#A855F7`), badge, and inspector label.
- **Fixed:** Tailscale IPs are no longer counted as public internet and remain ungrouped when **“Internet bündeln”** is enabled; historical entries in `history.py` are reclassified automatically.
- **Added:** PWA installability for the web UI (`manifest.webmanifest`, app icons, lightweight network-first service worker bypassing `/api/*` and `/ws/*`, iOS meta tags, and an **“App installieren”** button in the TopBar).

## [1.17.2] - 2026-12-18

### Deutsch
- **Verbessert:** Docker-Netzwerk-Gateways (z. B. `172.25.0.1`) werden automatisch als `Docker-Gateway (<Netzwerkname>)` beschriftet, solange kein eigener IP-Alias hinterlegt ist.

### English
- **Improved:** Docker network gateways (e.g. `172.25.0.1`) are automatically labeled as `Docker-Gateway (<network>)` unless overridden by a custom IP alias.

## [1.17.1] - 2026-12-18

### Deutsch
- **Behoben:** `AttributeError` in `history.py` (`net.ip_address` statt `net.ip`), der `/api/topology` und den WebSocket-Stream nach dem Update auf `1.17.0` blockierte.

### English
- **Fixed:** `AttributeError` in `history.py` (`net.ip_address` instead of `net.ip`) that caused `/api/topology` and the WebSocket stream to fail in `1.17.0`.

## [1.17.0] - 2026-12-18

### Deutsch
- **Neu:** Eigene IP-Namen & Aliase (`/api/aliases`, `IpAliasesModal` über den `IP-Namen`-Button in der TopBar), um externen IPs (z. B. Tailscale-Clients oder LAN-Geräten) feste Namen zuzuordnen (`ip_aliases.json`).
- **Behoben:** Historische `ext:<ip>`-Verbindungen und -Knoten werden in `history.py` automatisch in interne Container-Verbindungen umgewandelt, sobald die Ziel-IP wieder einem laufenden Container gehört.

### English
- **Added:** Custom IP names & aliases (`/api/aliases`, `IpAliasesModal` via the `IP-Namen` button in the TopBar) to assign persistent names to external IPs (e.g. Tailscale clients or LAN devices, stored in `ip_aliases.json`).
- **Fixed:** Historical `ext:<ip>` edges and nodes are automatically reclassified as internal container edges in `history.py` once the target IP matches a running container.

## [1.16.3] - 2026-12-18

### Deutsch
- **Verbessert:** Vertikale Korridor-Kollisionsvermeidung (`findClearVerticalX`) für spaltenübergreifende und historische Verbindungen sowie sofortiges Neu-Routing beim Loslassen verschobener Knoten (`onNodeDragStop`).

### English
- **Improved:** Vertical corridor obstacle avoidance (`findClearVerticalX`) for cross-column and historical edges, plus immediate re-routing on node drag stop (`onNodeDragStop`).

## [1.16.2] - 2026-12-18

### Deutsch
- **Verbessert:** Automatisches, hindernisvermeidendes Edge-Routing im Topologie-Graphen (`findClearHorizontalLane` + abgerundete orthogonale Umleitungs-Pfade), sodass Verbindungen zwischen Spalten bzw. zu externen Zielen nicht mehr hinter dazwischenliegenden Containern oder Gruppen hindurchlaufen.

### English
- **Improved:** Automatic obstacle-avoiding orthogonal edge routing in the topology graph (`findClearHorizontalLane` + rounded detour paths) so cross-column and external edges no longer run behind intermediate containers or groups.

## [1.16.1] - 2026-12-18

### Deutsch
- **Entfernt:** Der unbrauchbare SVG-Export der Topologie (`SVG`-Button in der TopBar sowie `exportTopologySvg`) wurde vollständig entfernt.

### English
- **Removed:** Removed the topology SVG export (`SVG` button in the TopBar and `exportTopologySvg`).

## [1.16.0] - 2026-12-18

### Deutsch
- Zentrale Versionierung über die `VERSION`-Datei (`1.16.0`) als Single Source of Truth für Frontend (`TopBar`, `package.json`) und Backend (`FastAPI`, `/api/health`) ohne Hardcoding.
- Umbenennung des Stacks und der Anwendung von **DockerNet** zu **ConTrack** inkl. zweisprachiger Dokumentation (`README.md`, `CHANGELOG.md`).
- Sicherheit & Performance im Backend optimiert: Path-Traversal-Schutz in `serve_spa`, nicht-blockierender History-Merge und paralleler WebSocket-Broadcast mit Timeout, optionaler `ALLOWED_ORIGINS`-Schutz, Thread-Safety für Stats/Caches sowie Filterung auf sichere Compose-/Stack-Labels.
- Effizienz im Frontend: Hintergrund-Tabs (`document.hidden`) verwerfen eingehende WebSocket-Frames, um unnötige Re-Renders zu vermeiden.

### English
- Centralized versioning via the `VERSION` file (`1.16.0`) as a single source of truth for frontend (`TopBar`, `package.json`) and backend (`FastAPI`, `/api/health`) without hardcoding.
- Renamed stack and application from **DockerNet** to **ConTrack** including bilingual documentation (`README.md`, `CHANGELOG.md`).
- Optimized backend security & performance: path traversal protection in `serve_spa`, non-blocking history merge and parallel WebSocket broadcast with timeout, optional `ALLOWED_ORIGINS` check, thread-safe stats/caches, and filtering to safe Compose/Stack labels.
- Improved frontend efficiency: background tabs (`document.hidden`) skip incoming WebSocket frames to avoid unnecessary re-renders.

## [1.15.0] - 2026-12-17

### Deutsch
- Durchsatz-Metriken (`rx_bytes_per_sec`, `tx_bytes_per_sec`), parallele Container-Statistiken, 1-Hop-Fokus, Persistenz, SVG-Export und Tastaturkürzel.
- Option zum Bündeln öffentlicher Internet-Ziele zu einem gemeinsamen Knoten (`Internet-Block`).
- SNMP-Rauschfilter und Zusammenfassung eingehender Ephemeral-Ports im Backend.
- MiniMap mit Panning/Zooming sowie Begrenzung von Canvas und MiniMap via `translateExtent`.
- Option im Netzwerk-Audit zum Ausblenden externer blockierter Verbindungsversuche sowie Entfernung redundanter Tab-Leisten.

### English
- Throughput metrics (`rx_bytes_per_sec`, `tx_bytes_per_sec`), parallel container stats, 1-hop focus, persistence, SVG export, and keyboard shortcuts.
- Toggle to collapse public internet targets into a single node.
- Filtered SNMP noise and collapsed inbound ephemeral ports in the backend.
- Made MiniMap pannable and zoomable and bounded canvas and MiniMap panning with `translateExtent`.
- Added toggle to hide external blocked attempts in the audit modal and removed redundant tab bar.

## [1.14.0] - 2026-12-17

### Deutsch
- Erkennung blockierter Verbindungsversuche (`SYN_SENT`, `OutNoRoutes`, `AttemptFails`) im Netzwerk-Audit.
- Audit-Zeitraum-Auswahl und klickbare KPI-Filterkarten im Netzwerk-Audit-Modal.
- Read-Only Netzwerk- & Isolations-Audit-Modal sowie Erweiterung der Verbindungs-Historie auf 7 Tage.

### English
- Detection of blocked connection attempts (`SYN_SENT`, `OutNoRoutes`, `AttemptFails`) in the network audit.
- Added audit time window selector and clickable KPI filter cards in the audit modal.
- Added read-only Network & Isolation Audit modal and extended connection history retention to 7 days.

## [1.13.0] - 2026-12-17

### Deutsch
- Sauberes Korridor-Routing für gruppenübergreifende und rückwärtsgerichtete Kanten außerhalb der Gruppengrenzen.
- Ausrichtung rein externer Stacks in der rechten Gruppenspalte direkt neben den externen Zielen sowie Platzierung isolierter Stacks am unteren Rand.

### English
- Routed same-column and backward cross-group edges cleanly through open corridors outside group borders.
- Placed external-only stacks in the rightmost group column adjacent to external targets and isolated stacks at the bottom.

## [1.12.0] - 2026-12-16

### Deutsch
- Persistente 24h-Verbindungshistorie auf Disk inkl. Erfassung von `TIME_WAIT`-Sockets.
- Standardmäßige Stack-Gruppierung, Well-Known-Port-Labels sowie Mobile-Layout- und Performance-Optimierungen.
- Nur-Intern-Filter, dynamische Port-/Protokoll-Filterliste und Hervorhebung gesuchter Knoten.
- Fixes für Reverse-DNS-Thread-Ausführung, Label-Hover-Zittern, Gruppen-Header-Drag-Grenzen und Outbound-Knoten-Platzierung.

### English
- Persisted 24h connection history to disk and captured `TIME_WAIT` sockets.
- Defaulted to stack grouping, added well-known port labels, and optimized mobile layout and performance.
- Added internal-only filter, dynamic port/protocol filter list, and search node highlighting.
- Fixed reverse-DNS lookup thread execution, edge label hover twitch, group header drag bounds, and outbound node placement.

## [1.0.0] - 2026-12-16

### Deutsch
- Erstes Release des Live-Docker-Netzwerk-Topologie-Stacks (FastAPI-Backend mit `/proc/<pid>/net` & `/var/run/docker.sock:ro` sowie React-Flow-Dashboard).
- Gruppierungsmodi (`Stacks`, `Netze`, `Images`, `Flach`), Mehrfachauswahl-Isolation, kreuzungsarmes Korridor-Layout und Anzeige historischer Verbindungen.

### English
- Initial release of the live Docker network topology stack (FastAPI backend using `/proc/<pid>/net` & `/var/run/docker.sock:ro`, plus React Flow dashboard).
- Grouping modes (`Stacks`, `Networks`, `Images`, `Flat`), multi-select edge isolation, crossing-minimized corridor layout, and historical connections.
