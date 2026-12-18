import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Globe,
  Network,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { HistoryWindowSeconds, TopologySnapshot } from '../types/topology';
import { exportAuditCsv, exportAuditJson } from '../utils/exportGraph';
import { isWithinHours, readStoredJson, writeStoredJson } from '../utils/format';
import {
  computeNetworkAudit,
  type NetworkIsolationStatus,
} from '../utils/networkAudit';
import { getPortServiceName } from '../utils/ports';

interface NetworkAuditModalProps {
  open: boolean;
  snapshot: TopologySnapshot | null;
  onClose: () => void;
  onShowInGraph: (containerIds: string[]) => void;
}

const AUDIT_WINDOW_OPTIONS: { value: HistoryWindowSeconds; label: string }[] = [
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

const STATUS_META: Record<
  NetworkIsolationStatus,
  { label: string; badgeClass: string; borderClass: string }
> = {
  isolatable: {
    label: 'Isolierbar (internal: true)',
    badgeClass: 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200',
    borderClass: 'border-cyan-500/40',
  },
  already_internal: {
    label: 'Bereits isoliert',
    badgeClass: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
    borderClass: 'border-emerald-500/35',
  },
  has_external_traffic: {
    label: 'Externer Traffic',
    badgeClass: 'border-pink-400/50 bg-pink-500/15 text-pink-200',
    borderClass: 'border-pink-500/40',
  },
  host_or_ports: {
    label: 'Ports / Host',
    badgeClass: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
    borderClass: 'border-slate-700/80',
  },
  shared_only: {
    label: 'Nur Bridge-Container',
    badgeClass: 'border-indigo-400/50 bg-indigo-500/15 text-indigo-200',
    borderClass: 'border-slate-700/80',
  },
};

function formatRelativeTime(iso: string, nowMs: number): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'unbekannt';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return `vor ${diffSec}s`;
  if (diffSec < 3600) return `vor ${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `vor ${Math.floor(diffSec / 3600)}h`;
  return `vor ${Math.floor(diffSec / 86400)}d`;
}

export function NetworkAuditModal({
  open,
  snapshot,
  onClose,
  onShowInGraph,
}: NetworkAuditModalProps) {
  const [activeTab, setActiveTab] = useState<'isolation' | 'pairs' | 'blocked'>('isolation');
  const [statusFilter, setStatusFilter] = useState<'all' | 'isolatable' | 'already_internal'>('all');
  const [auditWindow, setAuditWindow] = useState<HistoryWindowSeconds>(() =>
    readStoredJson<HistoryWindowSeconds>(
      'contrack.v1.auditWindow',
      259200,
      (v): v is HistoryWindowSeconds =>
        typeof v === 'number' &&
        [0, 60, 300, 900, 3600, 21600, 86400, 259200, 604800].includes(v),
      'dockernet.v1.auditWindow',
    ),
  );
  const [hideExternalBlocked, setHideExternalBlocked] = useState(() =>
    readStoredJson<boolean>(
      'contrack.v1.hideExternalBlocked',
      false,
      (v): v is boolean => typeof v === 'boolean',
      'dockernet.v1.hideExternalBlocked',
    ),
  );

  useEffect(() => {
    writeStoredJson('contrack.v1.auditWindow', auditWindow);
  }, [auditWindow]);

  useEffect(() => {
    writeStoredJson('contrack.v1.hideExternalBlocked', hideExternalBlocked);
  }, [hideExternalBlocked]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const audit = useMemo(
    () =>
      snapshot
        ? computeNetworkAudit(snapshot, auditWindow, hideExternalBlocked)
        : {
            reports: [],
            pairs: [],
            blockedAttempts: [],
            blockedCounters: [],
            externalBlockedCount: 0,
            newExternalEdges: [],
          },
    [snapshot, auditWindow, hideExternalBlocked],
  );

  if (!open) return null;

  const nowMs = snapshot ? Date.parse(snapshot.timestamp) || Date.now() : Date.now();
  const internalNetNames = new Set(
    (snapshot?.networks ?? []).filter((n) => n.internal).map((n) => n.name),
  );
  const isolatableCount = audit.reports.filter((r) => r.status === 'isolatable').length;
  const alreadyInternalCount = audit.reports.filter(
    (r) => r.status === 'already_internal',
  ).length;
  const externalBlockedCount = audit.reports.filter(
    (r) => r.status === 'has_external_traffic',
  ).length;
  const blockedItemCount = audit.blockedAttempts.length + audit.blockedCounters.length;

  const visibleReports =
    statusFilter === 'all'
      ? audit.reports
      : audit.reports.filter((r) => r.status === statusFilter);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Docker Netzwerk-Audit"
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/90 bg-[#09101d] shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/10">
              <ShieldCheck className="h-5 w-5 text-cyan-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">
                Netzwerk- &amp; Isolations-Audit
              </h2>
              <p className="text-xs text-slate-400">
                Auswertung der aktuellen &amp; gespeicherten Verlaufsdaten
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-300">
              <Clock className="h-3.5 w-3.5 text-amber-400" />
              <select
                aria-label="Audit-Zeitraum"
                value={auditWindow}
                onChange={(e) =>
                  setAuditWindow(Number(e.target.value) as HistoryWindowSeconds)
                }
                className="cursor-pointer bg-transparent text-xs font-medium text-slate-100 outline-none"
              >
                {AUDIT_WINDOW_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-[#0d1320] text-slate-100">
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => exportAuditCsv(audit)}
              title="Audit-Bericht als CSV exportieren"
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-300"
            >
              <Download className="h-3 w-3 text-cyan-400" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={() =>
                exportAuditJson(
                  audit,
                  AUDIT_WINDOW_OPTIONS.find((o) => o.value === auditWindow)?.label ??
                    String(auditWindow),
                )
              }
              title="Audit-Bericht als JSON exportieren"
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-indigo-500/50 hover:text-indigo-300"
            >
              <Download className="h-3 w-3 text-indigo-400" />
              <span>JSON</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Audit schließen"
              className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Clickable Filter & Navigation KPI Strip */}
        <div className="grid grid-cols-2 gap-2 border-b border-slate-800/80 bg-[#070c16] px-5 py-3 sm:grid-cols-5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('isolation');
              setStatusFilter('all');
            }}
            className={`cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors ${
              activeTab === 'isolation' && statusFilter === 'all'
                ? 'border-slate-400 bg-slate-800/80 ring-1 ring-slate-400/50'
                : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Network className="h-3 w-3 shrink-0" />
              <span>Netze gesamt</span>
            </div>
            <div className="font-mono-tech text-base font-bold text-slate-100">
              {audit.reports.length}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('isolation');
              setStatusFilter((prev) => (prev === 'isolatable' ? 'all' : 'isolatable'));
            }}
            className={`cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors ${
              activeTab === 'isolation' && statusFilter === 'isolatable'
                ? 'border-cyan-400 bg-cyan-500/15 ring-1 ring-cyan-400/60'
                : 'border-cyan-500/30 bg-cyan-500/5 hover:border-cyan-400/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] text-cyan-300/80">
              <ShieldCheck className="h-3 w-3 shrink-0" />
              <span>Isolierbar</span>
            </div>
            <div className="font-mono-tech text-base font-bold text-cyan-300">
              {isolatableCount}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('isolation');
              setStatusFilter((prev) =>
                prev === 'already_internal' ? 'all' : 'already_internal',
              );
            }}
            className={`cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors ${
              activeTab === 'isolation' && statusFilter === 'already_internal'
                ? 'border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400/60'
                : 'border-emerald-500/30 bg-emerald-500/5 hover:border-emerald-400/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-300/80">
              <CheckCircle2 className="h-3 w-3 shrink-0" />
              <span>Bereits internal</span>
            </div>
            <div className="font-mono-tech text-base font-bold text-emerald-300">
              {alreadyInternalCount}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pairs')}
            className={`cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors ${
              activeTab === 'pairs'
                ? 'border-pink-400 bg-pink-500/15 ring-1 ring-pink-400/60'
                : 'border-pink-500/30 bg-pink-500/5 hover:border-pink-400/60'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] text-pink-300/80">
              <ArrowLeftRight className="h-3 w-3 shrink-0" />
              <span>Netz-Paare</span>
            </div>
            <div className="font-mono-tech text-base font-bold text-pink-300">
              {audit.pairs.length}
              {externalBlockedCount > 0 ? ` (${externalBlockedCount} ext)` : ''}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('blocked')}
            className={`col-span-2 cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors sm:col-span-1 ${
              activeTab === 'blocked'
                ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/60'
                : blockedItemCount > 0
                  ? 'border-amber-500/40 bg-amber-500/10 hover:border-amber-400/70'
                  : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
            }`}
          >
            <div
              className={`flex items-center gap-1.5 text-[11px] ${
                blockedItemCount > 0 ? 'text-amber-300/90' : 'text-slate-400'
              }`}
            >
              <Ban className="h-3 w-3 shrink-0" />
              <span>Blockierte Versuche</span>
            </div>
            <div
              className={`font-mono-tech text-base font-bold ${
                blockedItemCount > 0 ? 'text-amber-300' : 'text-slate-300'
              }`}
            >
              {blockedItemCount}
            </div>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {activeTab === 'isolation' && audit.newExternalEdges.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
              <span>
                <strong>{audit.newExternalEdges.length}</strong> neue externe{' '}
                {audit.newExternalEdges.length === 1 ? 'Verbindung' : 'Verbindungen'} in
                den letzten 24 Std erstmals beobachtet.
              </span>
            </div>
          )}
          {activeTab === 'isolation' ? (
            visibleReports.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Keine passenden Docker-Netzwerke für diesen Filter.
              </p>
            ) : (
              visibleReports.map((report) => {
                const meta = STATUS_META[report.status];
                const allMemberIds = [
                  ...report.exclusiveContainers.map((c) => c.id),
                  ...report.bridgeContainers.map((c) => c.id),
                ];

                return (
                  <div
                    key={report.network.name}
                    className={`rounded-xl border bg-slate-900/55 p-4 ${
                      report.hasBlockedAttempts && report.network.internal
                        ? 'border-amber-500/60'
                        : meta.borderClass
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Network className="h-4 w-4 text-cyan-400" />
                        <span className="font-mono-tech text-sm font-bold text-slate-100">
                          {report.network.name}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono-tech text-[10px] text-slate-400">
                          {report.network.driver}
                        </span>
                        {report.network.subnet && (
                          <span className="font-mono-tech text-[11px] text-slate-400">
                            {report.network.subnet}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {report.hasBlockedAttempts && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('blocked')}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-amber-400/60 bg-amber-500/15 px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-amber-200 transition-colors hover:bg-amber-500/25"
                          >
                            <AlertTriangle className="h-3 w-3 text-amber-300" />
                            {report.network.internal
                              ? 'Blockierte Versuche – internal: true prüfen'
                              : 'Blockierte Versuche'}
                          </button>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono-tech text-[10px] font-semibold ${meta.badgeClass}`}
                        >
                          {report.status === 'already_internal' && (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          {report.status === 'isolatable' && (
                            <ShieldCheck className="h-3 w-3" />
                          )}
                          {report.status === 'has_external_traffic' && (
                            <ShieldAlert className="h-3 w-3" />
                          )}
                          {report.status === 'host_or_ports' && (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {meta.label}
                        </span>

                        <button
                          type="button"
                          onClick={() => onShowInGraph(allMemberIds)}
                          className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-300"
                        >
                          <Eye className="h-3 w-3" />
                          Im Graph zeigen
                        </button>
                      </div>
                    </div>

                    <p
                      className={`mt-2 text-xs ${
                        report.hasBlockedAttempts && report.network.internal
                          ? 'text-amber-200'
                          : 'text-slate-300'
                      }`}
                    >
                      {report.reason}
                    </p>

                    {report.hasBlockedAttempts && (
                      <div className="mt-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-xs">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                          <Ban className="h-3.5 w-3.5 text-amber-300" />
                          Erkannte Blockaden ({report.totalBlockedEvents} Vorfälle)
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {report.blockedCounters.map((c) => (
                            <span
                              key={`cnt-${c.container_id}`}
                              className="rounded border border-amber-500/40 bg-slate-950/70 px-1.5 py-0.5 font-mono-tech text-[10px] text-amber-200"
                            >
                              {c.container_name}: {c.no_route_count}× NoRoute /{' '}
                              {c.tcp_fail_count}× Fail
                            </span>
                          ))}
                          {report.blockedAttempts.slice(0, 6).map((a) => (
                            <span
                              key={a.id}
                              className="rounded border border-rose-500/40 bg-slate-950/70 px-1.5 py-0.5 font-mono-tech text-[10px] text-rose-200"
                            >
                              {a.source_name} →{' '}
                              {a.target_container_name || a.target_hostname || a.target_ip}:
                              {a.target_port} ({a.count}×)
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-slate-800/90 bg-[#070b14] p-2.5 text-xs">
                        <div className="text-[11px] font-semibold text-slate-400">
                          Exklusive Container ({report.exclusiveContainers.length})
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {report.exclusiveContainers.length === 0 ? (
                            <span className="text-[11px] text-slate-500">Keine</span>
                          ) : (
                            report.exclusiveContainers.map((c) => (
                              <span
                                key={c.id}
                                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono-tech text-[10px] text-slate-200"
                              >
                                {c.name}
                              </span>
                            ))
                          )}
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-800/90 bg-[#070b14] p-2.5 text-xs">
                        <div className="text-[11px] font-semibold text-slate-400">
                          Bridge-Container ({report.bridgeContainers.length})
                          {report.connectedNetworks.length > 0
                            ? ` → ${report.connectedNetworks.join(', ')}`
                            : ''}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {report.bridgeContainers.length === 0 ? (
                            <span className="text-[11px] text-slate-500">Keine</span>
                          ) : (
                            report.bridgeContainers.map((c) => (
                              <span
                                key={c.id}
                                className="rounded border border-indigo-500/40 bg-indigo-500/10 px-1.5 py-0.5 font-mono-tech text-[10px] text-indigo-200"
                              >
                                {c.name}
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    </div>

                    {report.exclusiveExternalEdges.length > 0 && (
                      <div className="mt-2.5 rounded-lg border border-pink-500/30 bg-pink-500/5 p-2.5 text-xs">
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-pink-200">
                          <Globe className="h-3.5 w-3.5 text-pink-400" />
                          Externe Ziele exklusiver Container (
                          {report.exclusiveExternalEdges.length})
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {report.exclusiveExternalEdges.slice(0, 8).map((e) => (
                            <span
                              key={e.id}
                              className="inline-flex items-center gap-1 rounded border border-pink-500/30 bg-slate-950/70 px-1.5 py-0.5 font-mono-tech text-[10px] text-pink-200"
                            >
                              {isWithinHours(e.first_seen, 24, nowMs) && (
                                <span className="rounded bg-amber-500/20 px-1 text-[9px] font-semibold text-amber-300">
                                  NEU
                                </span>
                              )}
                              {e.target_hostname || e.target_ip}:{e.target_port}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )
          ) : activeTab === 'pairs' ? (
            audit.pairs.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                Keine netzwerkübergreifenden Verbindungen oder Bridge-Container gefunden.
              </p>
            ) : (
              audit.pairs.map((pair) => (
                <div
                  key={pair.id}
                  className="rounded-xl border border-indigo-500/35 bg-slate-900/55 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono-tech text-sm font-bold text-slate-100">
                      <span className="text-cyan-300">{pair.networkA}</span>
                      <ArrowLeftRight className="h-4 w-4 text-indigo-400" />
                      <span className="text-cyan-300">{pair.networkB}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono-tech text-[10px] text-cyan-200">
                        {pair.activeCount} aktiv
                      </span>
                      {pair.historicalCount > 0 && (
                        <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-mono-tech text-[10px] text-indigo-200">
                          {pair.historicalCount} hist
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onShowInGraph(pair.containerIds)}
                        className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-300"
                      >
                        <Eye className="h-3 w-3" />
                        Im Graph zeigen
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-slate-400">Bridge-Container:</span>
                    {pair.bridgeContainers.length === 0 ? (
                      <span className="text-slate-500">Direktes Routing</span>
                    ) : (
                      pair.bridgeContainers.map((name) => (
                        <span
                          key={name}
                          className="rounded border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 font-mono-tech text-[10px] text-indigo-200"
                        >
                          {name}
                        </span>
                      ))
                    )}
                  </div>

                  {pair.ports.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-slate-400">Genutzte Ports:</span>
                      {pair.ports.map((p) => (
                        <span
                          key={p}
                          className="rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 font-mono-tech text-[10px] text-cyan-200"
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-[#070b14] px-3.5 py-2.5">
                <span className="text-xs text-slate-400">
                  Filter für blockierte Verbindungsversuche
                </span>
                <button
                  type="button"
                  aria-pressed={hideExternalBlocked}
                  onClick={() => setHideExternalBlocked((prev) => !prev)}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    hideExternalBlocked
                      ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>
                    Externe Ziele ausblenden
                    {audit.externalBlockedCount > 0
                      ? ` (${audit.externalBlockedCount})`
                      : ''}
                  </span>
                </button>
              </div>

              {blockedItemCount === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">
                  {hideExternalBlocked && audit.externalBlockedCount > 0
                    ? `Keine internen blockierten Verbindungsversuche (${audit.externalBlockedCount} externe ausgeblendet).`
                    : 'Keine blockierten Verbindungsversuche im gewählten Zeitraum erkannt.'}
                </p>
              ) : (
                <>
                  {audit.blockedCounters.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-amber-200">
                    Blockierte Routen (internal: true / OutNoRoutes &amp; AttemptFails)
                  </div>
                  {audit.blockedCounters.map((cnt) => (
                    <div
                      key={cnt.container_id}
                      className="rounded-xl border border-amber-500/40 bg-slate-900/55 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Ban className="h-4 w-4 text-amber-400" />
                          <span className="font-mono-tech text-sm font-bold text-slate-100">
                            {cnt.container_name}
                          </span>
                          {cnt.networks.map((netName) => (
                            <span
                              key={netName}
                              className={`rounded border px-1.5 py-0.5 font-mono-tech text-[10px] ${
                                internalNetNames.has(netName)
                                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                                  : 'border-slate-700 bg-slate-800 text-slate-300'
                              }`}
                            >
                              {netName}
                              {internalNetNames.has(netName) ? ' (internal: true)' : ''}
                            </span>
                          ))}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="font-mono-tech text-[11px] text-slate-400">
                            {formatRelativeTime(cnt.last_seen, nowMs)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onShowInGraph([cnt.container_id])}
                            className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-300"
                          >
                            <Eye className="h-3 w-3" />
                            Im Graph zeigen
                          </button>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
                        <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono-tech text-[11px] text-amber-200">
                          OutNoRoutes: {cnt.no_route_count}
                        </span>
                        <span className="rounded border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 font-mono-tech text-[11px] text-rose-200">
                          AttemptFails: {cnt.tcp_fail_count}
                        </span>
                        {cnt.icmp_unreach_count > 0 && (
                          <span className="rounded border border-slate-600 bg-slate-800 px-2 py-0.5 font-mono-tech text-[11px] text-slate-200">
                            ICMP Unreach: {cnt.icmp_unreach_count}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {audit.blockedAttempts.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-rose-200">
                    Blockierte Verbindungsziele (SYN_SENT Timeout)
                  </div>
                  {audit.blockedAttempts.map((attempt) => {
                    const svc = getPortServiceName(attempt.protocol, attempt.target_port);
                    const targetLabel =
                      attempt.target_container_name ||
                      attempt.target_hostname ||
                      attempt.target_ip;
                    const graphIds = attempt.target_container_id
                      ? [attempt.source, attempt.target_container_id]
                      : [attempt.source];

                    return (
                      <div
                        key={attempt.id}
                        className="rounded-xl border border-rose-500/40 bg-slate-900/55 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 font-mono-tech text-sm font-bold text-slate-100">
                            <span className="text-amber-300">{attempt.source_name}</span>
                            <ArrowRight className="h-4 w-4 text-rose-400" />
                            <span className="text-rose-200">
                              {targetLabel}:{attempt.target_port}
                            </span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-normal text-slate-300">
                              {attempt.protocol.toUpperCase()}
                              {svc ? ` (${svc})` : ''}
                            </span>
                            {attempt.target_network && (
                              <span className="rounded border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-normal text-indigo-200">
                                Netz: {attempt.target_network}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded px-2 py-0.5 font-mono-tech text-[10px] ${
                                attempt.is_active
                                  ? 'bg-rose-500/20 text-rose-200'
                                  : 'bg-slate-800 text-slate-300'
                              }`}
                            >
                              {attempt.count}× • {formatRelativeTime(attempt.last_seen, nowMs)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onShowInGraph(graphIds)}
                              className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-300"
                            >
                              <Eye className="h-3 w-3" />
                              Im Graph zeigen
                            </button>
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                          <span>Quell-Netz: {attempt.source_networks.join(', ')}</span>
                          <span>•</span>
                          <span className="font-mono-tech">Ziel-IP: {attempt.target_ip}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
