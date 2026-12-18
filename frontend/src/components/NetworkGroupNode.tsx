import type { NodeProps } from '@xyflow/react';
import { Layers, Network, Package } from 'lucide-react';

interface NetworkGroupData {
  name: string;
  groupKind?: 'network' | 'stack' | 'image';
  driver: string;
  subtitle?: string;
  internal: boolean;
  containerCount: number;
}

export function NetworkGroupNode({ data }: NodeProps) {
  const d = data as unknown as NetworkGroupData;
  const kind = d.groupKind ?? 'network';

  return (
    <div className="h-full w-full rounded-2xl border border-slate-700/70 bg-slate-900/35 shadow-[inset_0_0_40px_rgba(15,23,42,0.55)] backdrop-blur-xs">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5">
        <div className="flex items-center gap-2">
          {kind === 'stack' ? (
            <Layers className="h-4 w-4 text-indigo-400" />
          ) : kind === 'image' ? (
            <Package className="h-4 w-4 text-emerald-400" />
          ) : (
            <Network className="h-4 w-4 text-cyan-400" />
          )}
          <span className="font-mono-tech text-xs font-semibold tracking-wide text-slate-100">
            {d.name}
          </span>
          <span className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono-tech text-[10px] text-slate-400">
            {d.driver}
          </span>
          {d.internal && (
            <span className="rounded border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 font-mono-tech text-[10px] text-indigo-300">
              internal
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {d.subtitle && (
            <span className="font-mono-tech text-[11px] text-slate-400">{d.subtitle}</span>
          )}
          <span className="rounded-full border border-slate-700 bg-slate-800/80 px-2 py-0.5 font-mono-tech text-[10px] text-cyan-300">
            {d.containerCount}
          </span>
        </div>
      </div>
    </div>
  );
}
