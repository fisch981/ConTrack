import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Globe, History, Network, Router } from 'lucide-react';
import type { ExternalNodeData } from '../types/topology';
import { isTailscaleNode } from '../utils/groupInternet';

interface ExternalPayload {
  external: ExternalNodeData;
  dimmed?: boolean;
  searchMatch?: boolean;
}

export function ExternalNode({ data, selected }: NodeProps) {
  const { external, dimmed, searchMatch } = data as unknown as ExternalPayload;
  const isTailscale = isTailscaleNode(external);
  const isLan = !isTailscale && external.is_private;
  const isActive = external.is_active !== false;

  return (
    <div
      className={`w-[232px] rounded-xl border px-3 py-2.5 transition-all ${
        dimmed ? 'opacity-25' : isActive ? 'opacity-100' : 'opacity-80'
      } ${
        searchMatch
          ? 'border-amber-300 bg-[#1c1812] shadow-[0_0_28px_rgba(251,191,36,0.45)] ring-2 ring-amber-400/80'
          : selected
          ? isTailscale
            ? 'border-purple-400 bg-[#191026] shadow-[0_0_22px_rgba(168,85,247,0.35)] ring-1 ring-purple-400/50'
            : isLan
              ? 'border-amber-400 bg-[#1c1610] shadow-[0_0_22px_rgba(255,159,28,0.35)] ring-1 ring-amber-400/50'
              : 'border-pink-400 bg-[#1e1022] shadow-[0_0_22px_rgba(255,62,138,0.35)] ring-1 ring-pink-400/50'
          : !isActive
            ? 'border-amber-500/35 border-dashed bg-[#121018]/90 hover:border-amber-400/70'
            : isTailscale
              ? 'border-purple-500/45 bg-[#130e1f]/95 hover:border-purple-400/80'
              : isLan
                ? 'border-amber-500/45 bg-[#131118]/95 hover:border-amber-400/80'
                : 'border-pink-500/45 bg-[#150e1c]/95 hover:border-pink-400/80'
      }`}
    >
      <Handle
        id="left"
        type="target"
        position={Position.Left}
        className={`!h-2.5 !w-2.5 !border-2 !border-[#06090f] ${
          !isActive ? '!bg-amber-400' : isTailscale ? '!bg-purple-400' : isLan ? '!bg-amber-400' : '!bg-pink-400'
        }`}
      />
      <Handle
        id="top"
        type="target"
        position={Position.Top}
        className={`!h-2 !w-2 !border !border-[#06090f] ${
          !isActive ? '!bg-amber-400/80' : isTailscale ? '!bg-purple-400/80' : isLan ? '!bg-amber-400/80' : '!bg-pink-400/80'
        }`}
      />

      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {!isActive ? (
            <History className="h-4 w-4 shrink-0 text-amber-400" />
          ) : isTailscale ? (
            <Network className="h-4 w-4 shrink-0 text-purple-400" />
          ) : isLan ? (
            <Router className="h-4 w-4 shrink-0 text-amber-400" />
          ) : (
            <Globe className="h-4 w-4 shrink-0 text-pink-400" />
          )}
          <span className="truncate text-xs font-semibold text-slate-100">
            {external.hostname || external.ip}
          </span>
        </div>
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold uppercase ${
            !isActive
              ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
              : isTailscale
                ? 'border border-purple-500/40 bg-purple-500/15 text-purple-300'
                : isLan
                  ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border border-pink-500/40 bg-pink-500/15 text-pink-300'
          }`}
        >
          {!isActive ? 'HIST' : isTailscale ? 'TAILSCALE' : isLan ? 'LAN' : 'INTERNET'}
        </span>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 font-mono-tech text-[10px]">
        <span className="shrink-0 text-slate-400">{external.ip}</span>
        <span
          className={`truncate max-w-[125px] text-right ${
            !isActive || isLan ? 'text-amber-300' : isTailscale ? 'text-purple-300' : 'text-pink-300'
          }`}
        >
          {external.ports.slice(0, 4).map((p) => `:${p}`).join(', ')}
          {external.ports.length > 4 ? ` +${external.ports.length - 4}` : ''}
        </span>
      </div>

      <div className="mt-1.5 text-[10px] text-slate-400">
        {external.connection_count} {isActive ? 'aktive' : 'letzte'}{' '}
        {external.connection_count === 1 ? 'Verbindung' : 'Verbindungen'}
      </div>
    </div>
  );
}
