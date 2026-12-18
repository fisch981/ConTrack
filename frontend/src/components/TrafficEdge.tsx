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
  routeGutterX?: number;
  routeLaneY?: number;
}

function buildRoundedOrthogonalPath(
  rawPoints: Array<{ x: number; y: number }>,
  radius = 12,
): string {
  const pts: Array<{ x: number; y: number }> = [];
  for (const p of rawPoints) {
    const prev = pts[pts.length - 1];
    if (!prev || Math.abs(prev.x - p.x) > 0.5 || Math.abs(prev.y - p.y) > 0.5) {
      pts.push(p);
    }
  }
  if (pts.length < 2) return '';
  if (pts.length === 2) {
    return `M ${pts[0].x} ${pts[0].y} L ${pts[1].x} ${pts[1].y}`;
  }

  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];

    const dx1 = p1.x - p0.x;
    const dy1 = p1.y - p0.y;
    const dx2 = p2.x - p1.x;
    const dy2 = p2.y - p1.y;

    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    if (len1 < 0.5 || len2 < 0.5) continue;

    // Skip collinear points
    if (Math.abs((dx1 * dy2) - (dy1 * dx2)) < 0.5) {
      continue;
    }

    const r = Math.min(radius, len1 / 2, len2 / 2);
    const sx = p1.x - (dx1 / len1) * r;
    const sy = p1.y - (dy1 / len1) * r;
    const ex = p1.x + (dx2 / len2) * r;
    const ey = p1.y + (dy2 / len2) * r;

    d += ` L ${sx} ${sy} Q ${p1.x} ${p1.y} ${ex} ${ey}`;
  }

  const last = pts[pts.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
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
  const routeGutterX = payload?.routeGutterX;
  const routeLaneY = payload?.routeLaneY;

  let edgePath: string;
  let labelX: number;
  let labelY: number;

  if (
    routeGutterX !== undefined &&
    routeLaneY !== undefined &&
    corridorCenterX !== undefined
  ) {
    edgePath = buildRoundedOrthogonalPath(
      [
        { x: sourceX, y: sourceY },
        { x: routeGutterX, y: sourceY },
        { x: routeGutterX, y: routeLaneY },
        { x: corridorCenterX, y: routeLaneY },
        { x: corridorCenterX, y: targetY },
        { x: targetX, y: targetY },
      ],
      12,
    );
    const span = corridorCenterX - routeGutterX;
    labelX =
      routeGutterX +
      Math.sign(span) * Math.min(120, Math.abs(span) / 2);
    labelY = routeLaneY;
  } else {
    [edgePath, labelX, labelY] = getSmoothStepPath({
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
  }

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
