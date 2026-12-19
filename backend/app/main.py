from __future__ import annotations

import asyncio
import contextlib
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .dns_resolver import AsyncReverseDnsResolver
from .docker_collector import DockerTopologyCollector
from .history import ConnectionHistoryStore
from .ip_aliases import IpAliasStore
from .mock_data import MockTopologyGenerator
from .models import TopologySnapshot

logger = logging.getLogger("contrack")

MOCK_MODE = os.getenv("MOCK_MODE", "false").strip().lower() in ("1", "true", "yes", "on")
POLL_INTERVAL_SECONDS = max(1.0, float(os.getenv("POLL_INTERVAL_SECONDS", "2")))
HISTORY_RETENTION_SECONDS = int(os.getenv("HISTORY_RETENTION_SECONDS", "604800"))
HISTORY_FILE = Path(os.getenv("HISTORY_FILE", "/app/data/history.json"))
ALIASES_FILE = Path(os.getenv("CONTRACK_ALIASES_PATH", str(HISTORY_FILE.parent / "ip_aliases.json")))
STATIC_DIR = Path(os.getenv("STATIC_DIR", "/app/static"))
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "*").split(",")
    if origin.strip()
] or ["*"]


class TopologyBroadcaster:
    """Computes snapshots at a fixed interval and broadcasts to all WS clients."""

    def __init__(self) -> None:
        self._clients: set[WebSocket] = set()
        self._latest_snapshot: TopologySnapshot | None = None
        self._latest_payload: str | None = None
        self._aliases = IpAliasStore(storage_path=ALIASES_FILE)
        self._dns = AsyncReverseDnsResolver(alias_store=self._aliases)
        self._history = ConnectionHistoryStore(
            max_retention_seconds=HISTORY_RETENTION_SECONDS,
            storage_path=HISTORY_FILE,
            dns_resolver=self._dns,
            alias_store=self._aliases,
        )
        self._mock = MockTopologyGenerator() if MOCK_MODE else None
        self._collector = None if MOCK_MODE else DockerTopologyCollector(self._dns)

    @property
    def aliases(self) -> IpAliasStore:
        return self._aliases

    @property
    def client_count(self) -> int:
        return len(self._clients)

    @property
    def latest_snapshot(self) -> TopologySnapshot | None:
        return self._latest_snapshot

    def _collect_and_merge(self) -> TopologySnapshot:
        assert self._collector is not None
        raw_snapshot = self._collector.collect_snapshot()
        return self._history.merge(raw_snapshot)

    async def compute_once(self) -> str:
        if self._mock is not None:
            snapshot = self._mock.next_snapshot()
        else:
            snapshot = await asyncio.to_thread(self._collect_and_merge)
        self._latest_snapshot = snapshot
        self._latest_payload = snapshot.model_dump_json()
        return self._latest_payload

    async def _send_with_timeout(self, ws: WebSocket, payload: str) -> WebSocket | None:
        try:
            await asyncio.wait_for(ws.send_text(payload), timeout=5.0)
            return None
        except Exception:
            return ws

    async def run_loop(self) -> None:
        while True:
            try:
                payload = await self.compute_once()
                if self._clients:
                    clients = list(self._clients)
                    results = await asyncio.gather(
                        *(self._send_with_timeout(ws, payload) for ws in clients),
                        return_exceptions=False,
                    )
                    for stale_ws in results:
                        if stale_ws is not None:
                            self._clients.discard(stale_ws)
            except Exception as exc:
                logger.warning("Topology broadcast loop error: %s", exc)
            await asyncio.sleep(POLL_INTERVAL_SECONDS)

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self._clients.add(websocket)
        if self._latest_payload is None:
            await self.compute_once()
        if self._latest_payload is not None:
            await websocket.send_text(self._latest_payload)

    def disconnect(self, websocket: WebSocket) -> None:
        self._clients.discard(websocket)

    def shutdown(self) -> None:
        self._history.save()
        if self._collector is not None:
            self._collector.close()
        self._dns.close()


broadcaster = TopologyBroadcaster()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(broadcaster.run_loop())
    try:
        yield
    finally:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task
        broadcaster.shutdown()


def _load_version() -> str:
    base = Path(__file__).resolve()
    for candidate in (base.parent.parent / "VERSION", base.parent.parent.parent / "VERSION"):
        if candidate.is_file():
            text = candidate.read_text(encoding="utf-8").strip()
            if text:
                return text
    return "0.0.0"


APP_VERSION = _load_version()

app = FastAPI(title="ConTrack API", version=APP_VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health() -> JSONResponse:
    snap = broadcaster.latest_snapshot
    return JSONResponse(
        {
            "status": "ok",
            "version": APP_VERSION,
            "mock_mode": MOCK_MODE,
            "poll_interval_seconds": POLL_INTERVAL_SECONDS,
            "clients": broadcaster.client_count,
            "containers": snap.summary.total_containers if snap else 0,
            "edges": len(snap.edges) if snap else 0,
        }
    )


@app.get("/api/topology")
async def get_topology() -> JSONResponse:
    if broadcaster.latest_snapshot is None:
        await broadcaster.compute_once()
    assert broadcaster.latest_snapshot is not None
    return JSONResponse(broadcaster.latest_snapshot.model_dump())


class IpAliasRequest(BaseModel):
    ip: str
    name: str


@app.get("/api/aliases")
async def list_aliases() -> JSONResponse:
    return JSONResponse({"aliases": broadcaster.aliases.list_all()})


@app.put("/api/aliases")
async def set_alias(req: IpAliasRequest) -> JSONResponse:
    try:
        aliases = broadcaster.aliases.set(req.ip, req.name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return JSONResponse({"aliases": aliases})


@app.delete("/api/aliases/{ip:path}")
async def delete_alias(ip: str) -> JSONResponse:
    aliases = broadcaster.aliases.delete(ip)
    return JSONResponse({"aliases": aliases})


@app.websocket("/ws/topology")
async def ws_topology(websocket: WebSocket) -> None:
    if ALLOWED_ORIGINS != ["*"]:
        origin = websocket.headers.get("origin")
        if origin is not None and origin not in ALLOWED_ORIGINS:
            await websocket.close(code=1008)
            return
    await broadcaster.connect(websocket)
    try:
        while True:
            # Keep socket alive and ignore/handle optional client pings
            await websocket.receive_text()
    except WebSocketDisconnect:
        broadcaster.disconnect(websocket)
    except Exception:
        broadcaster.disconnect(websocket)


assets_dir = STATIC_DIR / "assets"
if assets_dir.exists():
    app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")


@app.get("/{full_path:path}")
async def serve_spa(full_path: str):
    if full_path.startswith("api/") or full_path.startswith("ws/"):
        return JSONResponse({"detail": "Not found"}, status_code=404)
    index_file = STATIC_DIR / "index.html"
    if index_file.exists():
        static_root = STATIC_DIR.resolve()
        candidate = (STATIC_DIR / full_path).resolve()
        if full_path and candidate.is_relative_to(static_root) and candidate.is_file():
            if candidate.suffix == ".webmanifest":
                return FileResponse(candidate, media_type="application/manifest+json")
            if candidate.name == "sw.js":
                return FileResponse(candidate, headers={"Cache-Control": "no-cache"})
            return FileResponse(candidate)
        return FileResponse(index_file)
    return JSONResponse(
        {"service": "contrack", "status": "api-only", "mock_mode": MOCK_MODE}
    )
