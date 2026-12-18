import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Box } from 'lucide-react';
import type { ContainerNodeData } from '../types/topology';
import { formatByteRate } from '../utils/format';

interface NodePayload {
  container: ContainerNodeData;
  activeEdgeCount: number;
  dimmed?: boolean;
  searchMatch?: boolean;
}

export function ContainerNode({ data, selected }: NodeProps) {
  const { container, activeEdgeCount, dimmed, searchMatch } = data as unknown as NodePayload;
  const isRunning = container.state.toLowerCase() === 'running';
  const primaryNet = container.networks.find(
    (n) => n.network_name === container.primary_network,
  );
  const ip = primaryNet?.ip_address || container.networks[0]?.ip_address || 'host';
  const cpuPct = Math.min(100, Math.max(0, container.stats.cpu_percent));
  const memPct = Math.min(100, Math.max(0, container.stats.memory_percent));
  const rxRate = container.stats.rx_bytes_per_sec ?? 0;
  const txRate = container.stats.tx_bytes_per_sec ?? 0;
  const hasNetIo = rxRate > 0 || txRate > 0;
  const isUnhealthy = container.health_status === 'unhealthy';
  const restartCount = container.restart_count ?? 0;

  return (
    <div
      className={`group relative w-[248px] rounded-xl border px-3 py-2.5 transition-all ${
        dimmed ? 'opacity-25' : 'opacity-100'
      } ${
        searchMatch
          ? 'border-amber-300 bg-[#191620] shadow-[0_0_28px_rgba(251,191,36,0.45)] ring-2 ring-amber-400/80'
          : selected
            ? 'border-cyan-300 bg-[#10203a] shadow-[0_0_26px_rgba(0,240,255,0.38)] ring-1 ring-cyan-400/50'
            : 'border-slate-700/80 bg-[#0c1322]/95 hover:border-cyan-500/60 hover:bg-[#101a2e]'
      }`}
    >
      <Handle
        id="left"
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !border-2 !border-[#06090f] !bg-cyan-400"
      />
      <Handle
        id="right"
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border-2 !border-[#06090f] !bg-cyan-400"
      />
      <Handle
        id="top"
        type="source"
        position={Position.Top}
        className="!h-2 !w-2 !border !border-[#06090f] !bg-cyan-400/80"
      />
      <Handle
        id="bottom"
        type="source"
        position={Position.Bottom}
        className="!h-2 !w-2 !border !border-[#06090f] !bg-cyan-400/80"
      />

      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              isUnhealthy
                ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]'
                : isRunning
                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(0,230,118,0.8)]'
                  : 'bg-amber-400'
            }`}
          />
          <span className="truncate text-[13px] font-semibold text-slate-100">
            {container.name}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {restartCount > 0 && (
            <span
              title={`${restartCount} Container-Neustart(s)`}
              className="rounded border border-amber-500/40 bg-amber-500/15 px-1 py-0.5 font-mono-tech text-[9px] font-semibold text-amber-300"
            >
              ↻{restartCount}
            </span>
          )}
          <span
            className={`rounded px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold uppercase ${
              isUnhealthy
                ? 'border border-rose-500/45 bg-rose-500/15 text-rose-300'
                : isRunning
                  ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border border-amber-500/30 bg-amber-500/10 text-amber-300'
            }`}
          >
            {isUnhealthy ? 'unhealthy' : container.state}
          </span>
        </div>
      </div>

      {/* Image */}
      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
        <Box className="h-3 w-3 shrink-0 text-slate-500" />
        <span className="truncate font-mono-tech">{container.image}</span>
      </div>

      {/* IP + Stack + Active Links */}
      <div className="mt-1.5 flex items-center justify-between gap-2 font-mono-tech text-[10px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-cyan-300/90">{ip}</span>
          {container.stack && container.stack !== 'standalone' && (
            <span className="truncate rounded bg-indigo-500/15 px-1 py-0.5 text-[9px] text-indigo-300">
              {container.stack}
            </span>
          )}
        </div>
        <span className="shrink-0 text-slate-400">
          {activeEdgeCount} {activeEdgeCount === 1 ? 'link' : 'links'}
        </span>
      </div>

      {/* CPU / RAM mini bars */}
      <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-800/80 pt-2">
        <div>
          <div className="flex justify-between font-mono-tech text-[10px] text-slate-400">
            <span>CPU</span>
            <span className="text-slate-200">{container.stats.cpu_percent.toFixed(1)}%</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-sky-400 transition-all duration-500"
              style={{ width: `${Math.max(4, cpuPct)}%` }}
            />
          </div>
        </div>
        <div>
          <div className="flex justify-between font-mono-tech text-[10px] text-slate-400">
            <span>RAM</span>
            <span className="text-slate-200">{Math.round(container.stats.memory_mb)} MB</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-purple-400 transition-all duration-500"
              style={{ width: `${Math.max(4, memPct)}%` }}
            />
          </div>
        </div>
      </div>

      {hasNetIo && (
        <div className="mt-1.5 flex items-center justify-between font-mono-tech text-[9px] text-slate-400">
          <span className="text-cyan-300/90">↓ {formatByteRate(rxRate)}</span>
          <span className="text-pink-300/90">↑ {formatByteRate(txRate)}</span>
        </div>
      )}
    </div>
  );
}
