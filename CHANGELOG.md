# Changelog

All notable changes to ConTrack will be documented in this file.

---

## [1.16.0] - 2026-12-18

### Deutsch
- Zentrale Versionierung über die `VERSION`-Datei (`1.16.0`) als Single Source of Truth für Frontend (`TopBar`, `package.json`) und Backend (`FastAPI`, `/api/health`) ohne Hardcoding.
- Sicherheit & Performance im Backend optimiert: Path-Traversal-Schutz in `serve_spa`, nicht-blockierender History-Merge und paralleler WebSocket-Broadcast mit Timeout, optionaler `ALLOWED_ORIGINS`-Schutz, Thread-Safety für Stats/Caches sowie Filterung auf sichere Compose-/Stack-Labels.
- Effizienz im Frontend: Hintergrund-Tabs (`document.hidden`) verwerfen eingehende WebSocket-Frames, um unnötige Re-Renders zu vermeiden.

### English
- Centralized versioning via the `VERSION` file (`1.16.0`) as a single source of truth for frontend (`TopBar`, `package.json`) and backend (`FastAPI`, `/api/health`) without hardcoding.
- Optimized backend security & performance: path traversal protection in `serve_spa`, non-blocking history merge and parallel WebSocket broadcast with timeout, optional `ALLOWED_ORIGINS` check, thread-safe stats/caches, and filtering to safe Compose/Stack labels.
- Improved frontend efficiency: background tabs (`document.hidden`) skip incoming WebSocket frames to avoid unnecessary re-renders.

## [1.15.0] - 2026-12-17

### Deutsch
- Durchsatz-Metriken (`rx_bytes_per_sec`, `tx_bytes_per_sec`), parallele Container-Statistiken, 1-Hop-Fokus, Persistenz, SVG-Export und Tastaturkürzel.
- Option zum Bündeln öffentlicher Internet-Ziele zu einem gemeinsamen Knoten sowie Netzwerk- & Isolations-Audit.

### English
- Throughput metrics (`rx_bytes_per_sec`, `tx_bytes_per_sec`), parallel container stats, 1-hop focus, persistence, SVG export, and keyboard shortcuts.
- Toggle to collapse public internet targets into a single node and network/isolation audit.
