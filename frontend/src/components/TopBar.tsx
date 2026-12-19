import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Activity,
  ChevronDown,
  Clock,
  Cpu,
  Download,
  Filter,
  Globe,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Search,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';
import { usePwaInstall } from '../hooks/usePwaInstall';
import type { ConnectionState } from '../hooks/useTopologySocket';
import type {
  FilterMode,
  GroupByMode,
  HistoryWindowSeconds,
  TopologySnapshot,
} from '../types/topology';
import { getPortServiceName } from '../utils/ports';

interface TopBarProps {
  snapshot: TopologySnapshot | null;
  connectionState: ConnectionState;
  lastUpdated: string;
  filterMode: FilterMode;
  onFilterChange: (mode: FilterMode) => void;
  groupBy: GroupByMode;
  onGroupByChange: (mode: GroupByMode) => void;
  historyWindow: HistoryWindowSeconds;
  onHistoryWindowChange: (seconds: HistoryWindowSeconds) => void;
  selectedPortProtos: Set<string>;
  onSelectedPortProtosChange: (next: Set<string>) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  groupInternet: boolean;
  onToggleGroupInternet: () => void;
  paused: boolean;
  onTogglePause: () => void;
  onResetLayout: () => void;
  onOpenAudit: () => void;
  onOpenAliases: () => void;
  searchInputRef?: RefObject<HTMLInputElement | null>;
}

const FILTERS: { id: FilterMode; label: string }[] = [
  { id: 'all', label: 'Alle Container' },
  { id: 'active', label: 'Nur aktive Verbindungen' },
  { id: 'internal', label: 'Nur interne' },
  { id: 'external', label: 'Externe Zugriffe' },
];

const GROUP_OPTIONS: { id: GroupByMode; label: string }[] = [
  { id: 'network', label: 'Netze' },
  { id: 'stack', label: 'Stacks' },
  { id: 'image', label: 'Images' },
  { id: 'none', label: 'Flach' },
];

const HISTORY_OPTIONS: { value: HistoryWindowSeconds; label: string }[] = [
  { value: 0, label: 'Nur Live' },
  { value: 60, label: '1 Min' },
  { value: 300, label: '5 Min' },
  { value: 900, label: '15 Min' },
  { value: 3600, label: '1 Std' },
  { value: 21600, label: '6 Std' },
  { value: 86400, label: '24 Std' },
  { value: 259200, label: '3 Tage' },
  { value: 604800, label: '7 Tage' },
];

interface PortProtoOption {
  key: string;
  protocol: string;
  port: number;
  serviceName: string | null;
  totalCount: number;
  hasActive: boolean;
}

export function TopBar({
  snapshot,
  connectionState,
  lastUpdated,
  filterMode,
  onFilterChange,
  groupBy,
  onGroupByChange,
  historyWindow,
  onHistoryWindowChange,
  selectedPortProtos,
  onSelectedPortProtosChange,
  searchQuery,
  onSearchChange,
  groupInternet,
  onToggleGroupInternet,
  paused,
  onTogglePause,
  onResetLayout,
  onOpenAudit,
  onOpenAliases,
  searchInputRef,
}: TopBarProps) {
  const summary = snapshot?.summary;
  const [portMenuOpen, setPortMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isInstallable, promptInstall } = usePwaInstall();
  const portMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!portMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (portMenuRef.current && !portMenuRef.current.contains(e.target as Node)) {
        setPortMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPortMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [portMenuOpen]);

  const portProtoOptions: PortProtoOption[] = useMemo(() => {
    const map = new Map<string, PortProtoOption>();
    for (const edge of snapshot?.edges ?? []) {
      const proto = edge.protocol.toLowerCase();
      const key = `${proto}:${edge.target_port}`;
      const existing = map.get(key);
      if (existing) {
        existing.totalCount += 1;
        if (edge.is_active !== false) existing.hasActive = true;
      } else {
        map.set(key, {
          key,
          protocol: proto,
          port: edge.target_port,
          serviceName: getPortServiceName(proto, edge.target_port),
          totalCount: 1,
          hasActive: edge.is_active !== false,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => a.protocol.localeCompare(b.protocol) || a.port - b.port,
    );
  }, [snapshot?.edges]);

  const searchMatchCount = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !snapshot) return null;
    let count = 0;
    for (const c of snapshot.containers) {
      const ips = c.networks.map((n) => n.ip_address).join(' ');
      if (
        c.name.toLowerCase().includes(q) ||
        c.image.toLowerCase().includes(q) ||
        c.primary_network.toLowerCase().includes(q) ||
        (c.stack ?? '').toLowerCase().includes(q) ||
        ips.toLowerCase().includes(q)
      ) {
        count += 1;
      }
    }
    for (const ext of snapshot.external_nodes) {
      if (
        ext.ip.toLowerCase().includes(q) ||
        (ext.hostname ?? '').toLowerCase().includes(q)
      ) {
        count += 1;
      }
    }
    return count;
  }, [searchQuery, snapshot]);

  const togglePortProto = (key: string) => {
    const next = new Set(selectedPortProtos);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    onSelectedPortProtosChange(next);
  };

  const selectProtocolOnly = (proto: 'tcp' | 'udp') => {
    const keys = portProtoOptions
      .filter((opt) => opt.protocol === proto)
      .map((opt) => opt.key);
    onSelectedPortProtosChange(new Set(keys));
  };

  const activeMobileFilterCount =
    (filterMode !== 'all' ? 1 : 0) +
    (selectedPortProtos.size > 0 ? 1 : 0) +
    (groupInternet ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  return (
    <header className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#080d17]/95 px-3 py-2 backdrop-blur-md md:gap-2.5 md:px-4 md:py-2.5">
      {/* Brand + Status + Mobile Filter Toggle */}
      <div className="flex w-full items-center justify-between gap-2 md:w-auto md:justify-start md:gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 shadow-[0_0_18px_rgba(0,240,255,0.18)] md:h-9 md:w-9">
            <Activity className="h-4 w-4 text-cyan-400 md:h-5 md:w-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 md:gap-2">
              <h1 className="text-sm font-bold tracking-wider text-slate-100 uppercase">
                ConTrack
              </h1>
              <span className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 font-mono-tech text-[10px] text-cyan-300">
                v{__APP_VERSION__}
              </span>
              {snapshot?.mock_mode && (
                <span className="rounded border border-amber-500/50 bg-amber-500/15 px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold text-amber-300">
                  MOCK
                </span>
              )}
            </div>
            <p className="hidden text-[11px] text-slate-400 sm:block">
              Live Container Network Topology
              {lastUpdated ? ` • ${lastUpdated}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* WS Status Pill */}
          <div
            className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium md:px-2.5 md:py-1 md:text-[11px] ${
              connectionState === 'live' && !paused
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : paused
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                connectionState === 'live' && !paused
                  ? 'animate-pulse bg-emerald-400'
                  : paused
                    ? 'bg-amber-400'
                    : 'animate-ping bg-rose-400'
              }`}
            />
            {paused
              ? 'PAUSED'
              : connectionState === 'live'
                ? 'LIVE 2s'
                : connectionState === 'connecting'
                  ? 'CONNECTING'
                  : 'RECONNECTING'}
          </div>

          {/* Mobile Controls Drawer Toggle */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-label="Filter und Steuerung umschalten"
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors md:hidden ${
              mobileMenuOpen || activeMobileFilterCount > 0
                ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-700/80 bg-slate-900/90 text-slate-200'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-cyan-400" />
            <span>Filter</span>
            {activeMobileFilterCount > 0 && (
              <span className="rounded-full bg-cyan-400/20 px-1.5 font-mono-tech text-[10px] text-cyan-200">
                {activeMobileFilterCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* KPI Badges (Desktop XL+) */}
      {summary && (
        <div className="hidden items-center gap-2 2xl:flex">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1 text-xs">
            <Server className="h-3.5 w-3.5 text-cyan-400" />
            <span className="text-slate-400">Container:</span>
            <span className="font-mono-tech font-semibold text-slate-100">
              {summary.total_containers}
            </span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/5 px-2.5 py-1 text-xs">
            <Cpu className="h-3.5 w-3.5 text-cyan-400" />
            <span className="text-slate-400">Intern:</span>
            <span className="font-mono-tech font-semibold text-cyan-300">
              {summary.internal_edges}
            </span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-pink-500/30 bg-pink-500/5 px-2.5 py-1 text-xs">
            <Globe className="h-3.5 w-3.5 text-pink-400" />
            <span className="text-slate-400">Extern:</span>
            <span className="font-mono-tech font-semibold text-pink-300">
              {summary.external_edges}
            </span>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/5 px-2.5 py-1 text-xs">
            <Clock className="h-3.5 w-3.5 text-indigo-400" />
            <span className="text-slate-400">Hist:</span>
            <span className="font-mono-tech font-semibold text-indigo-300">
              {summary.historical_edges ?? 0}
            </span>
          </div>
        </div>
      )}

      {/* Controls: always visible on md+, collapsible on mobile */}
      <div
        className={`${
          mobileMenuOpen ? 'flex' : 'hidden'
        } w-full flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2 md:flex md:w-auto md:border-t-0 md:pt-0`}
      >
        {/* GroupBy Selector */}
        <div
          role="group"
          aria-label="Gruppierung"
          className="flex items-center rounded-lg border border-slate-800 bg-slate-900/80 p-0.5"
        >
          <span className="hidden items-center gap-1 px-2 text-[11px] text-slate-400 lg:flex">
            <Layers className="h-3 w-3 text-indigo-400" />
          </span>
          {GROUP_OPTIONS.map((g) => {
            const active = groupBy === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onGroupByChange(g.id)}
                className={`cursor-pointer rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-indigo-500/25 text-indigo-200 shadow-[inset_0_0_0_1px_rgba(129,140,248,0.45)]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {g.label}
              </button>
            );
          })}
        </div>

        {/* History Time Window */}
        <label className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-xs text-slate-300">
          <Clock className="h-3.5 w-3.5 text-amber-400" />
          <select
            aria-label="Zeitraum vergangener Verbindungen"
            value={historyWindow}
            onChange={(e) =>
              onHistoryWindowChange(Number(e.target.value) as HistoryWindowSeconds)
            }
            className="cursor-pointer bg-transparent text-xs font-medium text-slate-100 outline-none"
          >
            {HISTORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#0d1320] text-slate-100">
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        {/* Filter Mode */}
        <div
          role="group"
          aria-label="Topologie-Filter"
          className="flex flex-wrap items-center rounded-lg border border-slate-800 bg-slate-900/80 p-0.5"
        >
          {FILTERS.map((f) => {
            const active = filterMode === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onFilterChange(f.id)}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? f.id === 'external'
                      ? 'bg-pink-500/20 text-pink-300 shadow-[inset_0_0_0_1px_rgba(255,62,138,0.45)]'
                      : 'bg-cyan-500/20 text-cyan-200 shadow-[inset_0_0_0_1px_rgba(0,240,255,0.45)]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {/* Dynamic Port/Protocol Filter Dropdown */}
        <div className="relative" ref={portMenuRef}>
          <button
            type="button"
            onClick={() => setPortMenuOpen((o) => !o)}
            aria-expanded={portMenuOpen}
            aria-label="Ports und Protokolle filtern"
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              selectedPortProtos.size > 0
                ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700 hover:text-white'
            }`}
          >
            <Filter className="h-3.5 w-3.5 text-cyan-400" />
            <span>
              {selectedPortProtos.size > 0
                ? `${selectedPortProtos.size} Ports`
                : 'Ports/Protokolle'}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {portMenuOpen && (
            <div className="absolute left-0 z-50 mt-1.5 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-700/90 bg-[#0b1220]/98 p-2.5 shadow-[0_18px_50px_rgba(0,0,0,0.75)] backdrop-blur-md md:right-0 md:left-auto">
              <div className="mb-2 flex items-center justify-between gap-1 border-b border-slate-800 pb-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSelectedPortProtosChange(new Set())}
                    className={`cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium ${
                      selectedPortProtos.size === 0
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    Alle
                  </button>
                  <button
                    type="button"
                    onClick={() => selectProtocolOnly('tcp')}
                    className="cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-cyan-200"
                  >
                    Nur TCP
                  </button>
                  <button
                    type="button"
                    onClick={() => selectProtocolOnly('udp')}
                    className="cursor-pointer rounded px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:bg-slate-800 hover:text-amber-200"
                  >
                    Nur UDP
                  </button>
                </div>
                {selectedPortProtos.size > 0 && (
                  <button
                    type="button"
                    onClick={() => onSelectedPortProtosChange(new Set())}
                    className="cursor-pointer text-[11px] text-rose-300 hover:text-rose-200"
                  >
                    Zurücksetzen
                  </button>
                )}
              </div>

              <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
                {portProtoOptions.length === 0 ? (
                  <div className="py-3 text-center text-xs text-slate-500">
                    Keine Ports/Protokolle erfasst
                  </div>
                ) : (
                  portProtoOptions.map((opt) => {
                    const checked = selectedPortProtos.has(opt.key);
                    return (
                      <label
                        key={opt.key}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs transition-colors ${
                          checked
                            ? 'bg-cyan-500/15 text-cyan-100'
                            : 'text-slate-300 hover:bg-slate-800/70'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePortProto(opt.key)}
                            className="h-3.5 w-3.5 shrink-0 cursor-pointer accent-cyan-400"
                          />
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              opt.hasActive ? 'bg-emerald-400' : 'bg-amber-400'
                            }`}
                            title={opt.hasActive ? 'Aktiv' : 'Nur historisch'}
                          />
                          <span className="font-mono-tech font-medium">
                            {opt.protocol.toUpperCase()} :{opt.port}
                          </span>
                          {opt.serviceName && (
                            <span className="truncate rounded border border-slate-700/80 bg-slate-800/90 px-1.5 py-0.5 font-mono-tech text-[10px] text-cyan-300">
                              {opt.serviceName}
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 rounded bg-slate-800/90 px-1.5 py-0.5 font-mono-tech text-[10px] text-slate-400">
                          {opt.totalCount}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          aria-pressed={groupInternet}
          onClick={onToggleGroupInternet}
          title="Alle öffentlichen Internet-Ziele zu einem Block zusammenfassen"
          className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            groupInternet
              ? 'border-pink-400/60 bg-pink-500/20 text-pink-200'
              : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700 hover:text-white'
          }`}
        >
          <Globe className={`h-3.5 w-3.5 ${groupInternet ? 'text-pink-300' : 'text-pink-400'}`} />
          <span>Internet bündeln</span>
        </button>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Container, Stack, IP... (/)"
            aria-label="Container oder Domain markieren"
            className="w-44 rounded-lg border border-slate-800 bg-slate-900/90 py-1.5 pr-9 pl-8 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-amber-400/70"
          />
          {searchMatchCount !== null && (
            <span
              data-testid="search-match-count"
              className={`pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded px-1.5 py-0.5 font-mono-tech text-[10px] font-semibold ${
                searchMatchCount > 0
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {searchMatchCount}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onTogglePause}
          title={paused ? 'Live-Stream fortsetzen' : 'Live-Stream pausieren'}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-300"
        >
          {paused ? (
            <Play className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Pause className="h-3.5 w-3.5 text-amber-400" />
          )}
          <span className="hidden sm:inline">{paused ? 'Resume' : 'Pause'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenAudit}
          title="Netzwerk- & Isolations-Audit öffnen"
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition-colors hover:border-cyan-400/70 hover:bg-cyan-500/20"
        >
          <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
          <span>Netze-Audit</span>
        </button>

        <button
          type="button"
          onClick={onOpenAliases}
          title="Eigene IP-Namen &amp; Aliase verwalten"
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-300"
        >
          <Tag className="h-3.5 w-3.5 text-cyan-400" />
          <span className="hidden md:inline">IP-Namen</span>
        </button>

        {isInstallable && (
          <button
            type="button"
            onClick={() => void promptInstall()}
            title="ConTrack als Web-App installieren"
            className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-200 transition-colors hover:border-emerald-400/70 hover:bg-emerald-500/20"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">App installieren</span>
          </button>
        )}

        <button
          type="button"
          onClick={onResetLayout}
          title="Auto-Layout zurücksetzen"
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-300"
        >
          <RotateCcw className="h-3.5 w-3.5 text-cyan-400" />
          <span className="hidden sm:inline">Layout</span>
        </button>
      </div>
    </header>
  );
}
