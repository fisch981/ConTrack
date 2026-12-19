import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Box,
  Cpu,
  Crosshair,
  Globe,
  HardDrive,
  Network,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { SelectedItem, TopologySnapshot } from '../types/topology';
import { formatByteRate, isWithinHours } from '../utils/format';
import { isTailscaleNode } from '../utils/groupInternet';
import { formatRelativeAge } from './TrafficEdge';

interface InspectorPanelProps {
  selected: SelectedItem;
  snapshot: TopologySnapshot | null;
  focusSingleNode?: boolean;
  onToggleFocusSingleNode?: () => void;
  onClose: () => void;
  onSelectContainer: (id: string) => void;
  onSelectEdge: (id: string) => void;
}

export function InspectorPanel({
  selected,
  snapshot,
  focusSingleNode = false,
  onToggleFocusSingleNode,
  onClose,
  onSelectContainer,
  onSelectEdge,
}: InspectorPanelProps) {
  const [groupedSearch, setGroupedSearch] = useState('');

  useEffect(() => {
    setGroupedSearch('');
  }, [selected]);
  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, onClose]);

  if (!selected) return null;

  const containerNameById = new Map(
    (snapshot?.containers ?? []).map((c) => [c.id, c.name]),
  );

  return (
    <aside
      aria-label="Topologie-Inspector"
      className="fixed inset-x-0 bottom-0 top-auto z-30 flex max-h-[68dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-slate-700/80 bg-[#0a101d]/96 shadow-[0_-12px_40px_rgba(0,0,0,0.75)] backdrop-blur-md md:absolute md:inset-x-auto md:top-3 md:right-3 md:bottom-3 md:max-h-none md:w-[360px] md:rounded-2xl md:border md:shadow-[0_20px_60px_rgba(0,0,0,0.75)]"
    >
      {/* Mobile drag handle indicator */}
      <div className="flex justify-center pt-2 pb-0.5 md:hidden">
        <span className="h-1 w-10 rounded-full bg-slate-700" />
      </div>
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2">
          {selected.kind === 'container' && <Box className="h-4 w-4 text-cyan-400" />}
          {selected.kind === 'edge' && (
            <ArrowRight
              className={`h-4 w-4 ${
                selected.edge.is_external ? 'text-pink-400' : 'text-cyan-400'
              }`}
            />
          )}
          {selected.kind === 'external' && <Globe className="h-4 w-4 text-pink-400" />}
          <h2 className="text-sm font-semibold text-slate-100">
            {selected.kind === 'container'
              ? selected.container.name
              : selected.kind === 'edge'
                ? 'Verbindungsdetails'
                : selected.external.hostname || selected.external.ip}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Inspector schließen"
          className="cursor-pointer rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100 md:p-1"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {selected.kind === 'container' && (() => {
          const c = selected.container;
          const relatedEdges = (snapshot?.edges ?? []).filter(
            (e) => e.source === c.id || e.target === c.id,
          );
          const externalTargets = relatedEdges.filter((e) => e.is_external);

          return (
            <>
              {/* Overview */}
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Image</span>
                  <span className="max-w-[210px] truncate font-mono-tech text-slate-100">
                    {c.image}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Stack</span>
                  <span className="font-mono-tech text-indigo-300">
                    {c.stack || 'standalone'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Status</span>
                  <span className="font-mono-tech text-emerald-300">{c.status}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Container ID / PID</span>
                  <span className="font-mono-tech text-slate-300">
                    {c.short_id} / {c.pid}
                  </span>
                </div>
                {c.health_status && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Healthcheck</span>
                    <span
                      className={`font-mono-tech font-semibold ${
                        c.health_status === 'healthy'
                          ? 'text-emerald-300'
                          : c.health_status === 'unhealthy'
                            ? 'text-rose-300'
                            : 'text-amber-300'
                      }`}
                    >
                      {c.health_status}
                    </span>
                  </div>
                )}
                {(c.restart_count ?? 0) > 0 && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Neustarts</span>
                    <span className="font-mono-tech font-semibold text-amber-300">
                      {c.restart_count}
                    </span>
                  </div>
                )}
                {onToggleFocusSingleNode && (
                  <button
                    type="button"
                    onClick={onToggleFocusSingleNode}
                    className={`mt-1 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                      focusSingleNode
                        ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                        : 'border-slate-700 bg-slate-800/70 text-slate-200 hover:border-cyan-500/50 hover:text-cyan-300'
                    }`}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>
                      {focusSingleNode ? '1-Hop-Fokus aufheben' : 'Nur Nachbarn zeigen'}
                    </span>
                  </button>
                )}
              </div>

              {/* CPU & RAM & Net I/O */}
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <Cpu className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Ressourcen</span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="text-slate-400">CPU Last</div>
                    <div className="font-mono-tech text-sm font-semibold text-cyan-300">
                      {c.stats.cpu_percent.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Arbeitsspeicher</div>
                    <div className="font-mono-tech text-sm font-semibold text-indigo-300">
                      {Math.round(c.stats.memory_mb)} MB
                    </div>
                  </div>
                </div>
                {((c.stats.rx_bytes_per_sec ?? 0) > 0 ||
                  (c.stats.tx_bytes_per_sec ?? 0) > 0) && (
                  <div className="flex items-center justify-between border-t border-slate-800/80 pt-2 font-mono-tech text-[11px]">
                    <span className="text-slate-400">Netzwerk I/O</span>
                    <span>
                      <span className="text-cyan-300">
                        ↓ {formatByteRate(c.stats.rx_bytes_per_sec)}
                      </span>
                      <span className="mx-1.5 text-slate-600">/</span>
                      <span className="text-pink-300">
                        ↑ {formatByteRate(c.stats.tx_bytes_per_sec)}
                      </span>
                    </span>
                  </div>
                )}
              </div>

              {/* Networks */}
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <Network className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Docker-Netzwerke ({c.networks.length})</span>
                </div>
                <div className="space-y-1.5">
                  {c.networks.map((n) => (
                    <div
                      key={n.network_name}
                      className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/60 px-2.5 py-1.5 font-mono-tech"
                    >
                      <span className="text-slate-200">{n.network_name}</span>
                      <span className="text-cyan-300">{n.ip_address || '—'}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Ports */}
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="font-semibold text-slate-200">
                  Offene Ports & Sockets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {c.ports.length === 0 && c.listening_ports.length === 0 && (
                    <span className="text-slate-500">Keine exponierten Ports</span>
                  )}
                  {c.ports.map((p, idx) => (
                    <span
                      key={`${p.container_port}-${idx}`}
                      className="rounded border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 font-mono-tech text-[11px] text-cyan-200"
                    >
                      {p.host_port ? `${p.host_port}→` : ''}
                      {p.container_port}/{p.protocol}
                    </span>
                  ))}
                  {c.listening_ports.map((lp) => (
                    <span
                      key={lp}
                      className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono-tech text-[11px] text-emerald-200"
                    >
                      LISTEN {lp}
                    </span>
                  ))}
                </div>
              </div>

              {/* External Domains */}
              {externalTargets.length > 0 && (
                <div className="space-y-2 rounded-xl border border-pink-500/30 bg-pink-500/5 p-3">
                  <div className="flex items-center gap-1.5 font-semibold text-pink-200">
                    <Globe className="h-3.5 w-3.5 text-pink-400" />
                    <span>Ziel-Domains ({externalTargets.length})</span>
                  </div>
                  <div className="space-y-1.5">
                    {externalTargets.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => onSelectEdge(e.id)}
                        className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-pink-500/25 bg-slate-950/60 px-2.5 py-1.5 text-left transition-colors hover:border-pink-400/60"
                      >
                        <span className="flex min-w-0 items-center gap-1.5 truncate font-mono-tech text-pink-200">
                          {isWithinHours(e.first_seen, 24) && (
                            <span className="shrink-0 rounded border border-amber-400/50 bg-amber-500/15 px-1 py-0.5 text-[9px] font-semibold text-amber-300">
                              NEU
                            </span>
                          )}
                          <span className="truncate">{e.target_hostname || e.target_ip}</span>
                        </span>
                        <span className="font-mono-tech text-slate-400">
                          :{e.target_port}/{e.protocol}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Mounts */}
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="flex items-center gap-1.5 font-semibold text-slate-200">
                  <HardDrive className="h-3.5 w-3.5 text-indigo-400" />
                  <span>Mounts ({c.mounts.length})</span>
                </div>
                {c.mounts.length === 0 ? (
                  <p className="text-slate-500">Keine Mounts konfiguriert</p>
                ) : (
                  <div className="space-y-1.5">
                    {c.mounts.map((m, idx) => (
                      <div
                        key={`${m.destination}-${idx}`}
                        className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2 font-mono-tech text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-slate-200">{m.destination}</span>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                              m.rw
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {m.rw ? 'RW' : 'RO'}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-slate-500">
                          ← {m.source}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Active & Historical Connections */}
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="font-semibold text-slate-200">
                  Verbindungen ({relatedEdges.length})
                </div>
                {relatedEdges.length === 0 ? (
                  <p className="text-slate-500">Keine Socket-Verbindungen</p>
                ) : (
                  <div className="space-y-1.5">
                    {relatedEdges.map((e) => {
                      const peerLabel = e.is_external
                        ? e.target_hostname || e.target_ip
                        : e.source === c.id
                          ? containerNameById.get(e.target) ?? e.target
                          : containerNameById.get(e.source) ?? e.source;
                      const direction = e.source === c.id ? '→' : '←';
                      const isActive = e.is_active !== false;
                      return (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => onSelectEdge(e.id)}
                          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-left transition-colors hover:border-cyan-500/50"
                        >
                          <span className="truncate font-mono-tech text-slate-200">
                            {direction} {peerLabel}
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5 font-mono-tech">
                            <span
                              className={
                                isActive
                                  ? e.is_external
                                    ? 'text-pink-300'
                                    : 'text-cyan-300'
                                  : e.is_external
                                    ? 'text-amber-300'
                                    : 'text-indigo-300'
                              }
                            >
                              :{e.target_port}/{e.protocol}
                            </span>
                            {!isActive && e.last_seen && (
                              <span className="rounded bg-slate-800 px-1 py-0.5 text-[9px] text-slate-400">
                                vor {formatRelativeAge(e.last_seen)}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          );
        })()}

        {selected.kind === 'edge' && (() => {
          const e = selected.edge;
          const srcName = containerNameById.get(e.source) ?? e.source;
          const dstName = e.is_external
            ? e.target_hostname || e.target_ip
            : containerNameById.get(e.target) ?? e.target;

          return (
            <div className="space-y-3">
              <div
                className={`rounded-xl border p-3 ${
                  e.is_active === false
                    ? e.is_external
                      ? 'border-amber-500/40 bg-amber-500/10'
                      : 'border-indigo-500/40 bg-indigo-500/10'
                    : e.is_external
                      ? 'border-pink-500/40 bg-pink-500/10'
                      : 'border-cyan-500/40 bg-cyan-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold tracking-wider uppercase text-slate-300">
                    {e.is_external ? 'Ausgehende Verbindung' : 'Interne Container-Verbindung'}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold ${
                      e.is_active === false
                        ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {e.is_active === false ? 'HISTORISCH' : 'AKTIV'}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-2 font-mono-tech text-sm font-semibold text-white">
                  <button
                    type="button"
                    onClick={() => onSelectContainer(e.source)}
                    className="cursor-pointer underline decoration-cyan-500/50 underline-offset-4 hover:text-cyan-300"
                  >
                    {srcName}
                  </button>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  {e.is_external ? (
                    <span className="truncate text-pink-200">{dstName}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectContainer(e.target)}
                      className="cursor-pointer underline decoration-cyan-500/50 underline-offset-4 hover:text-cyan-300"
                    >
                      {dstName}
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="flex justify-between">
                  <span className="text-slate-400">Protokoll / Status</span>
                  <span className="font-mono-tech text-emerald-300">
                    {e.protocol.toUpperCase()} • {e.state}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Quelle</span>
                  <span className="font-mono-tech text-slate-200">
                    {e.source_ip}:{e.source_port}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Ziel-IP & Port</span>
                  <span className="font-mono-tech text-slate-200">
                    {e.target_ip}:{e.target_port}
                  </span>
                </div>
                {e.target_hostname && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Ziel-Domain (rDNS)</span>
                    <span className="font-mono-tech text-pink-300">{e.target_hostname}</span>
                  </div>
                )}
                {e.network_name && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Docker-Netzwerk</span>
                    <span className="font-mono-tech text-cyan-300">{e.network_name}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-400">Aktive Sockets</span>
                  <span className="font-mono-tech text-slate-100">{e.count}</span>
                </div>
                {e.first_seen && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Erstmals gesehen</span>
                    <span className="font-mono-tech text-slate-300">
                      {new Date(e.first_seen).toLocaleTimeString('de-DE')}
                    </span>
                  </div>
                )}
                {e.last_seen && (
                  <div className="flex justify-between">
                    <span className="text-slate-400">Zuletzt aktiv</span>
                    <span className="font-mono-tech text-slate-300">
                      {new Date(e.last_seen).toLocaleTimeString('de-DE')}
                      {e.is_active === false ? ` (vor ${formatRelativeAge(e.last_seen)})` : ''}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {selected.kind === 'external' && (() => {
          const ext = selected.external;
          const isTailscale = isTailscaleNode(ext);
          const inbound = (snapshot?.edges ?? []).filter((e) => e.target === ext.id);
          const q = groupedSearch.trim().toLowerCase();
          const groupedTargets = (ext.grouped_targets ?? []).filter(
            (t) =>
              !q ||
              t.ip.toLowerCase().includes(q) ||
              (t.hostname ?? '').toLowerCase().includes(q),
          );
          return (
            <div className="space-y-3">
              <div
                className={`space-y-2 rounded-xl border p-3 ${
                  isTailscale
                    ? 'border-purple-500/30 bg-purple-500/5'
                    : 'border-pink-500/30 bg-pink-500/5'
                }`}
              >
                <div
                  className={`flex items-center gap-2 font-semibold ${
                    isTailscale ? 'text-purple-200' : 'text-pink-200'
                  }`}
                >
                  {isTailscale ? (
                    <Network className="h-4 w-4 text-purple-400" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-pink-400" />
                  )}
                  <span>
                    {isTailscale
                      ? 'Tailscale-Ziel'
                      : ext.is_private
                        ? 'Lokales LAN-Ziel'
                        : 'Externes Internet-Ziel'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Reverse-DNS Domain</span>
                  <span
                    className={`font-mono-tech ${
                      isTailscale ? 'text-purple-200' : 'text-pink-200'
                    }`}
                  >
                    {ext.hostname || 'Nicht aufgelöst'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">IP-Adresse</span>
                  <span className="font-mono-tech text-slate-200">{ext.ip}</span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="shrink-0 text-slate-400">Ziel-Ports</span>
                  <span className="max-w-[200px] text-right font-mono-tech text-slate-200">
                    {ext.ports.slice(0, 20).map((p) => `:${p}`).join(', ')}
                    {ext.ports.length > 20 ? ` (+${ext.ports.length - 20} weitere)` : ''}
                  </span>
                </div>
              </div>

              {ext.grouped_targets && ext.grouped_targets.length > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-200">
                      Gebündelte Internet-Ziele ({ext.grouped_targets.length})
                    </span>
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-slate-500" />
                    <input
                      type="search"
                      value={groupedSearch}
                      onChange={(e) => setGroupedSearch(e.target.value)}
                      placeholder="Domain oder IP filtern..."
                      className="w-full rounded-lg border border-slate-800 bg-slate-950/80 py-1 pr-2.5 pl-7 text-[11px] text-slate-100 placeholder-slate-500 outline-none focus:border-pink-400/60"
                    />
                  </div>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {groupedTargets.map((t) => (
                      <div
                        key={t.ip}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono-tech text-[11px] text-slate-100">
                            {t.hostname || t.ip}
                          </div>
                          {t.hostname && (
                            <div className="font-mono-tech text-[10px] text-slate-400">
                              {t.ip}
                            </div>
                          )}
                        </div>
                        <div className="shrink-0 text-right font-mono-tech text-[10px]">
                          <div className={t.is_active ? 'text-pink-300' : 'text-amber-300'}>
                            {t.ports.slice(0, 3).map((p) => `:${p}`).join(', ')}
                            {t.ports.length > 3 ? ` +${t.ports.length - 3}` : ''}
                          </div>
                          <div className="text-slate-400">
                            {t.connection_count}× • {t.is_active ? 'aktiv' : 'hist'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="font-semibold text-slate-200">
                  Zugreifende Container ({inbound.length})
                </div>
                <div className="space-y-1.5">
                  {inbound.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => onSelectContainer(e.source)}
                      className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-left transition-colors hover:border-cyan-500/50"
                    >
                      <span className="font-mono-tech text-slate-200">
                        {containerNameById.get(e.source) ?? e.source}
                      </span>
                      <span
                        className={`font-mono-tech ${
                          isTailscale ? 'text-purple-300' : 'text-pink-300'
                        }`}
                      >
                        :{e.target_port}/{e.protocol}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </aside>
  );
}
