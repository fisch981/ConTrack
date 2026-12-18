import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type EdgeProps,
} from '@xyflow/react';
import type { ConnectionEdgeData } from '../types/topology';

interface EdgePayload {
  edge: ConnectionEdgeData;
  corridorOffset?: number;
  corridorCenterX?: number;
}

export function formatRelativeAge(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d`;
}

export function TrafficEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps) {
  const payload = data as unknown as EdgePayload | undefined;
  const edge = payload?.edge;
  const corridorOffset = payload?.corridorOffset ?? 28;
  const corridorCenterX = payload?.corridorCenterX;

  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 14,
    offset: corridorOffset,
    centerX: corridorCenterX,
  });

  const isExternal = Boolean(edge?.is_external);
  const isActive = edge?.is_active !== false;

  let strokeColor: string;
  if (isActive) {
    strokeColor = isExternal
      ? selected
        ? '#ff6ba6'
        : '#ff3e8a'
      : selected
        ? '#5ef7ff'
        : '#00f0ff';
  } else {
    strokeColor = isExternal
      ? selected
        ? '#fbbf24'
        : '#f59e0b'
      : selected
        ? '#a5b4fc'
        : '#818cf8';
  }

  const age = !isActive && edge?.last_seen ? ` • ${formatRelativeAge(edge.last_seen)}` : '';
  const labelText = edge
    ? `${edge.protocol.toUpperCase()} :${edge.target_port}${edge.count > 1 ? ` ×${edge.count}` : ''}${age}`
    : '';

  const glowClass = isActive
    ? isExternal
      ? 'edge-flow-external edge-glow-external'
      : 'edge-flow-animated edge-glow-internal'
    : undefined;

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        className={glowClass}
        style={{
          stroke: strokeColor,
          strokeWidth: selected ? 2.8 : isActive ? 1.9 : 1.6,
          strokeDasharray: isActive ? undefined : '3 5',
          opacity: isActive ? 1 : 0.76,
        }}
      />
      {labelText && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
            }}
            className={`nodrag nopan cursor-pointer rounded-md border px-1.5 py-0.5 font-mono-tech text-[10px] font-medium backdrop-blur-sm transition-colors hover:brightness-125 ${
              isActive
                ? isExternal
                  ? 'border-pink-500/50 bg-[#1a0d1e]/90 text-pink-200'
                  : 'border-cyan-500/45 bg-[#091524]/90 text-cyan-200'
                : isExternal
                  ? 'border-amber-500/45 bg-[#1b1409]/90 text-amber-200'
                  : 'border-indigo-400/45 bg-[#111326]/90 text-indigo-200'
            }`}
          >
            {labelText}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
