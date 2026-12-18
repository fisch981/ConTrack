import type { Edge, Node, XYPosition } from '@xyflow/react';
import type {
  ConnectionEdgeData,
  ContainerNodeData,
  ExternalNodeData,
  FilterMode,
  GroupByMode,
  NetworkGroup,
  TopologySnapshot,
} from '../types/topology';
import type { LayoutStabilityTracker } from './stability';

const CONTAINER_W = 248;
const CONTAINER_H = 122;
const COL_GAP = 120;
const ROW_GAP = 42;
const GROUP_PAD_X = 32;
const GROUP_PAD_TOP = 58;
const GROUP_PAD_BOTTOM = 30;
const GROUP_HEADER_MIN_Y = 52;
const GROUP_INNER_PAD = 12;
const GROUP_GAP_X = 170;
const GROUP_GAP_Y = 64;

const EXTERNAL_W = 232;
const EXTERNAL_H = 92;
const EXTERNAL_GAP_Y = 26;

interface ObstacleBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

function findClearHorizontalLane(
  sourceX: number,
  sourceY: number,
  targetY: number,
  corridorCenterX: number,
  srcBox: ObstacleBox,
  preferredGutterX: number | undefined,
  excludeIds: Set<string>,
  obstacleBoxes: ObstacleBox[],
  laneStagger: number,
): { routeGutterX: number; routeLaneY: number } | undefined {
  const minX = Math.min(sourceX, corridorCenterX);
  const maxX = Math.max(sourceX, corridorCenterX);

  const blocking = obstacleBoxes.filter(
    (b) => !excludeIds.has(b.id) && b.x - 8 <= maxX && b.x + b.w + 8 >= minX,
  );
  if (blocking.length === 0) return undefined;

  const isSourceBlocked = blocking.some(
    (b) => sourceY >= b.y - 12 && sourceY <= b.y + b.h + 12,
  );
  if (!isSourceBlocked) return undefined;

  const intervals = blocking
    .map((b) => ({ top: b.y, bottom: b.y + b.h }))
    .sort((a, b) => a.top - b.top);

  const merged: Array<{ top: number; bottom: number }> = [];
  for (const iv of intervals) {
    const last = merged[merged.length - 1];
    if (!last || iv.top > last.bottom + 4) {
      merged.push({ ...iv });
    } else {
      last.bottom = Math.max(last.bottom, iv.bottom);
    }
  }

  const candidates: Array<{ y: number; minY: number; maxY: number }> = [
    {
      y: merged[0].top - 26,
      minY: -Infinity,
      maxY: merged[0].top - 14,
    },
  ];

  for (let i = 0; i < merged.length - 1; i++) {
    const gap = merged[i + 1].top - merged[i].bottom;
    if (gap >= 28) {
      candidates.push({
        y: (merged[i].bottom + merged[i + 1].top) / 2,
        minY: merged[i].bottom + 14,
        maxY: merged[i + 1].top - 14,
      });
    }
  }

  const last = merged[merged.length - 1];
  candidates.push({
    y: last.bottom + 26,
    minY: last.bottom + 14,
    maxY: Infinity,
  });

  let best = candidates[0];
  let bestScore = Infinity;
  for (const c of candidates) {
    const score = Math.abs(c.y - sourceY) + 0.15 * Math.abs(c.y - targetY);
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }

  const routeLaneY = Math.max(best.minY, Math.min(best.maxY, best.y + laneStagger));

  let routeGutterX: number;
  if (corridorCenterX > sourceX) {
    const raw = preferredGutterX ?? srcBox.x + srcBox.w + 26;
    const lo = srcBox.x + srcBox.w + 14;
    const hi = corridorCenterX - 14;
    routeGutterX = lo <= hi ? Math.max(lo, Math.min(hi, raw)) : (sourceX + corridorCenterX) / 2;
  } else {
    const raw = preferredGutterX ?? srcBox.x - 26;
    const lo = corridorCenterX + 14;
    const hi = srcBox.x - 14;
    routeGutterX = lo <= hi ? Math.max(lo, Math.min(hi, raw)) : (sourceX + corridorCenterX) / 2;
  }

  return { routeGutterX, routeLaneY };
}

function findClearVerticalX(
  baseX: number,
  y1: number,
  y2: number,
  excludeIds: Set<string>,
  obstacleBoxes: ObstacleBox[],
  xStagger: number,
): number {
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  const blocking = obstacleBoxes.filter(
    (b) => !excludeIds.has(b.id) && b.y - 8 <= maxY && b.y + b.h + 8 >= minY,
  );
  if (blocking.length === 0) return baseX;

  const isBlocked = blocking.some(
    (b) => baseX >= b.x - 14 && baseX <= b.x + b.w + 14,
  );
  if (!isBlocked) return baseX;

  const intervals = blocking
    .map((b) => ({ left: b.x, right: b.x + b.w }))
    .sort((a, b) => a.left - b.left);

  const merged: Array<{ left: number; right: number }> = [];
  for (const iv of intervals) {
    const last = merged[merged.length - 1];
    if (!last || iv.left > last.right + 4) {
      merged.push({ ...iv });
    } else {
      last.right = Math.max(last.right, iv.right);
    }
  }

  const candidates: Array<{ x: number; minX: number; maxX: number }> = [
    {
      x: merged[0].left - 26,
      minX: -Infinity,
      maxX: merged[0].left - 14,
    },
  ];

  for (let i = 0; i < merged.length - 1; i++) {
    const gap = merged[i + 1].left - merged[i].right;
    if (gap >= 28) {
      candidates.push({
        x: (merged[i].right + merged[i + 1].left) / 2,
        minX: merged[i].right + 14,
        maxX: merged[i + 1].left - 14,
      });
    }
  }

  const last = merged[merged.length - 1];
  candidates.push({
    x: last.right + 26,
    minX: last.right + 14,
    maxX: Infinity,
  });

  let best = candidates[0];
  let bestDist = Infinity;
  for (const c of candidates) {
    const dist = Math.abs(c.x - baseX);
    if (dist < bestDist) {
      bestDist = dist;
      best = c;
    }
  }

  return Math.max(best.minX, Math.min(best.maxX, best.x + xStagger));
}

export interface LayoutResult {
  nodes: Node[];
  edges: Edge[];
  topologyKey: string;
}

export interface LayoutCache {
  lastTopologyKey: string;
  lastGroupBy: GroupByMode | null;
  lastFilterMode: FilterMode | null;
  lastPortProtoKey: string;
  lastLayoutVersion: number;
  autoPositions: Map<string, XYPosition>;
  groupSizes: Map<string, { width: number; height: number }>;
  groupColByName: Map<string, number>;
  corridorXAfterCol: Map<number, number>;
  externalCorridorX: number;
}

export function createEmptyLayoutCache(): LayoutCache {
  return {
    lastTopologyKey: '',
    lastGroupBy: null,
    lastFilterMode: null,
    lastPortProtoKey: '',
    lastLayoutVersion: -1,
    autoPositions: new Map(),
    groupSizes: new Map(),
    groupColByName: new Map(),
    corridorXAfterCol: new Map(),
    externalCorridorX: 900,
  };
}

function getImageGroupName(image: string): string {
  const withoutTag = image.split(':')[0] || image;
  const parts = withoutTag.split('/');
  return parts.length >= 2 ? parts.slice(0, 2).join('/') : parts[0] || 'other';
}

function getGroupKey(c: ContainerNodeData, groupBy: GroupByMode): string {
  if (groupBy === 'stack') return c.stack || 'standalone';
  if (groupBy === 'image') return getImageGroupName(c.image);
  return c.primary_network || 'host';
}

/**
 * Assign topological layers (0, 1, 2...) to a subset of container IDs
 * based on internal directed edges, breaking any cycles deterministically.
 */
function assignTopologicalLayers(
  nodeIds: string[],
  edges: ConnectionEdgeData[],
): { layers: Map<string, number>; isolated: Set<string> } {
  const idSet = new Set(nodeIds);
  const outMap = new Map<string, Set<string>>();
  const inMap = new Map<string, Set<string>>();
  for (const id of nodeIds) {
    outMap.set(id, new Set());
    inMap.set(id, new Set());
  }

  for (const e of edges) {
    if (e.is_external) continue;
    if (e.source === e.target) continue;
    if (!idSet.has(e.source) || !idSet.has(e.target)) continue;
    outMap.get(e.source)!.add(e.target);
    inMap.get(e.target)!.add(e.source);
  }

  const isolated = new Set<string>();
  const connected: string[] = [];
  for (const id of nodeIds) {
    if (outMap.get(id)!.size === 0 && inMap.get(id)!.size === 0) {
      isolated.add(id);
    } else {
      connected.push(id);
    }
  }

  // Kahn-like longest-path layering with cycle fallback
  const layers = new Map<string, number>();
  const remaining = new Set(connected);
  const resolvedIn = new Map<string, number>();
  for (const id of connected) {
    resolvedIn.set(id, inMap.get(id)!.size);
  }

  let safety = connected.length + 2;
  while (remaining.size > 0 && safety-- > 0) {
    let roots = Array.from(remaining).filter((id) => (resolvedIn.get(id) ?? 0) <= 0);
    if (roots.length === 0) {
      // Break cycle: pick node with highest (outDegree - inDegree)
      const best = Array.from(remaining).sort((a, b) => {
        const scoreA = outMap.get(a)!.size - (resolvedIn.get(a) ?? 0);
        const scoreB = outMap.get(b)!.size - (resolvedIn.get(b) ?? 0);
        return scoreB - scoreA || a.localeCompare(b);
      })[0];
      roots = [best];
    }

    for (const r of roots) {
      remaining.delete(r);
      let maxParentLayer = -1;
      for (const p of inMap.get(r)!) {
        const pl = layers.get(p);
        if (pl !== undefined && pl > maxParentLayer) {
          maxParentLayer = pl;
        }
      }
      layers.set(r, maxParentLayer + 1);
      for (const child of outMap.get(r)!) {
        if (remaining.has(child)) {
          resolvedIn.set(child, (resolvedIn.get(child) ?? 1) - 1);
        }
      }
    }
  }

  return { layers, isolated };
}

/**
 * Order nodes within each layer column using 4 barycenter sweeps
 * to minimize edge crossings.
 */
function orderLayersByBarycenter(
  nodeIds: string[],
  layers: Map<string, number>,
  edges: ConnectionEdgeData[],
): string[][] {
  let maxLayer = 0;
  for (const l of layers.values()) {
    if (l > maxLayer) maxLayer = l;
  }

  const columns: string[][] = Array.from({ length: maxLayer + 1 }, () => []);
  for (const id of nodeIds) {
    const l = layers.get(id);
    if (l !== undefined) columns[l].push(id);
  }
  for (const col of columns) {
    col.sort();
  }

  const neighbors = new Map<string, string[]>();
  for (const id of nodeIds) neighbors.set(id, []);
  for (const e of edges) {
    if (e.is_external) continue;
    if (layers.has(e.source) && layers.has(e.target)) {
      neighbors.get(e.source)!.push(e.target);
      neighbors.get(e.target)!.push(e.source);
    }
  }

  const indexOf = new Map<string, number>();
  const refreshIndices = () => {
    indexOf.clear();
    for (const col of columns) {
      col.forEach((id, idx) => indexOf.set(id, idx));
    }
  };
  refreshIndices();

  for (let sweep = 0; sweep < 4; sweep++) {
    const forward = sweep % 2 === 0;
    const start = forward ? 1 : columns.length - 2;
    const end = forward ? columns.length : -1;
    const step = forward ? 1 : -1;

    for (let l = start; l !== end; l += step) {
      const adjLayer = l - step;
      const col = columns[l];
      if (!col || col.length <= 1) continue;

      col.sort((a, b) => {
        const avg = (id: string) => {
          const adj = (neighbors.get(id) ?? []).filter((n) => layers.get(n) === adjLayer);
          if (adj.length === 0) return indexOf.get(id) ?? 0;
          const sum = adj.reduce((acc, n) => acc + (indexOf.get(n) ?? 0), 0);
          return sum / adj.length;
        };
        const diff = avg(a) - avg(b);
        return Math.abs(diff) > 0.001 ? diff : a.localeCompare(b);
      });
      refreshIndices();
    }
  }

  return columns;
}

export function buildFlowGraph(
  snapshot: TopologySnapshot,
  filterMode: FilterMode,
  groupBy: GroupByMode,
  historyWindowSeconds: number,
  selectedPortProtos: Set<string>,
  searchQuery: string,
  stabilityTracker: LayoutStabilityTracker,
  layoutCache: LayoutCache,
  userDraggedPositions: Map<string, XYPosition>,
  selectedNodeIds: Set<string>,
  selectedEdgeId: string | null,
  isolateSelected: boolean,
  layoutVersion: number,
  focusSingleNode: boolean = false,
): LayoutResult {
  const query = searchQuery.trim().toLowerCase();
  const snapshotNowMs = Date.parse(snapshot.timestamp) || Date.now();
  const wallNowMs = Date.now();
  const portProtoKey = Array.from(selectedPortProtos).sort().join(',');

  // 1. Filter edges by active / historical time window, internal/external & port/protocol
  let filteredEdges: ConnectionEdgeData[] = snapshot.edges.filter((e) => {
    if (e.is_active) return true;
    if (historyWindowSeconds <= 0) return false;
    const lastMs = Date.parse(e.last_seen);
    if (Number.isNaN(lastMs)) return false;
    return snapshotNowMs - lastMs <= historyWindowSeconds * 1000;
  });

  if (filterMode === 'external') {
    filteredEdges = filteredEdges.filter((e) => e.is_external);
  } else if (filterMode === 'internal') {
    filteredEdges = filteredEdges.filter((e) => !e.is_external);
  }

  if (selectedPortProtos.size > 0) {
    filteredEdges = filteredEdges.filter((e) =>
      selectedPortProtos.has(`${e.protocol.toLowerCase()}:${e.target_port}`),
    );
  }

  // 2. Determine participating containers & externals
  const activeContainerIds = new Set<string>();
  for (const edge of filteredEdges) {
    activeContainerIds.add(edge.source);
    if (!edge.is_external) {
      activeContainerIds.add(edge.target);
    }
  }

  const matchesSearch = (c: ContainerNodeData): boolean => {
    if (!query) return true;
    const ips = c.networks.map((n) => n.ip_address).join(' ');
    return (
      c.name.toLowerCase().includes(query) ||
      c.image.toLowerCase().includes(query) ||
      c.primary_network.toLowerCase().includes(query) ||
      (c.stack ?? '').toLowerCase().includes(query) ||
      ips.toLowerCase().includes(query)
    );
  };

  const visibleContainers = snapshot.containers.filter((c) => {
    if (
      filterMode === 'active' ||
      filterMode === 'internal' ||
      filterMode === 'external'
    ) {
      if (!activeContainerIds.has(c.id)) return false;
    }
    return true;
  });

  const visibleContainerIds = new Set(visibleContainers.map((c) => c.id));

  const visibleExternalNodes: ExternalNodeData[] =
    filterMode === 'internal'
      ? []
      : snapshot.external_nodes.filter((ext) => {
          const hasRetainedEdge = filteredEdges.some(
            (e) => e.is_external && e.target === ext.id && visibleContainerIds.has(e.source),
          );
          if (
            filterMode === 'active' ||
            filterMode === 'external' ||
            selectedPortProtos.size > 0
          ) {
            return hasRetainedEdge;
          }
          return ext.is_active || hasRetainedEdge;
        });

  const searchMatchedIds = new Set<string>();
  if (query.length > 0) {
    for (const c of visibleContainers) {
      if (matchesSearch(c)) searchMatchedIds.add(c.id);
    }
    for (const ext of visibleExternalNodes) {
      if (
        ext.ip.toLowerCase().includes(query) ||
        (ext.hostname ?? '').toLowerCase().includes(query)
      ) {
        searchMatchedIds.add(ext.id);
      }
    }
  }
  const hasSearch = query.length > 0;

  const extIdSet = new Set(visibleExternalNodes.map((ext) => ext.id));
  filteredEdges = filteredEdges.filter(
    (e) =>
      visibleContainerIds.has(e.source) &&
      (e.is_external ? extIdSet.has(e.target) : visibleContainerIds.has(e.target)),
  );

  // 3. Multi-select edge isolation & 1-hop single-node focus
  const isIsolating = isolateSelected && selectedNodeIds.size >= 2;
  const isSingleFocusing = focusSingleNode && selectedNodeIds.size === 1;
  const singleFocusId = isSingleFocusing ? Array.from(selectedNodeIds)[0] : null;
  const singleFocusIds = new Set<string>();
  if (singleFocusId) {
    singleFocusIds.add(singleFocusId);
    for (const e of filteredEdges) {
      if (e.source === singleFocusId || e.target === singleFocusId) {
        singleFocusIds.add(e.source);
        singleFocusIds.add(e.target);
      }
    }
  }

  if (isIsolating) {
    filteredEdges = filteredEdges.filter(
      (e) => selectedNodeIds.has(e.source) && selectedNodeIds.has(e.target),
    );
  } else if (singleFocusId) {
    filteredEdges = filteredEdges.filter(
      (e) => e.source === singleFocusId || e.target === singleFocusId,
    );
  }

  // 4. Stability check: only recompute automatic layout when stable topology changes
  const allVisibleNodeIds = [
    ...visibleContainers.map((c) => c.id),
    ...visibleExternalNodes.map((x) => x.id),
  ];
  const { stableEdges, topologyKey } = stabilityTracker.update(
    filteredEdges,
    allVisibleNodeIds,
    wallNowMs,
  );

  const needsRecompute =
    layoutCache.lastGroupBy !== groupBy ||
    layoutCache.lastFilterMode !== filterMode ||
    layoutCache.lastPortProtoKey !== portProtoKey ||
    layoutCache.lastLayoutVersion !== layoutVersion ||
    layoutCache.lastTopologyKey !== topologyKey;

  const containerById = new Map(visibleContainers.map((c) => [c.id, c]));
  const networkByName = new Map<string, NetworkGroup>(
    snapshot.networks.map((n) => [n.name, n]),
  );

  // Helper to compute auto layout when needed
  if (needsRecompute) {
    layoutCache.autoPositions.clear();
    layoutCache.groupSizes.clear();
    layoutCache.groupColByName.clear();
    layoutCache.corridorXAfterCol.clear();
    layoutCache.lastTopologyKey = topologyKey;
    layoutCache.lastGroupBy = groupBy;
    layoutCache.lastFilterMode = filterMode;
    layoutCache.lastPortProtoKey = portProtoKey;
    layoutCache.lastLayoutVersion = layoutVersion;

    const layoutEdges = stableEdges.length > 0 ? stableEdges : filteredEdges;
    let maxRightX = 520;

    if (groupBy === 'none') {
      const { layers, isolated } = assignTopologicalLayers(
        visibleContainers.map((c) => c.id),
        layoutEdges,
      );
      const columns = orderLayersByBarycenter(
        visibleContainers.map((c) => c.id),
        layers,
        layoutEdges,
      );

      let maxColHeight = 0;
      columns.forEach((col, colIdx) => {
        const x = 36 + colIdx * (CONTAINER_W + COL_GAP);
        maxRightX = Math.max(maxRightX, x + CONTAINER_W);
        col.forEach((cid, rowIdx) => {
          const y = 32 + rowIdx * (CONTAINER_H + ROW_GAP);
          layoutCache.autoPositions.set(cid, { x, y });
          maxColHeight = Math.max(maxColHeight, y + CONTAINER_H);
        });
      });

      const isoList = Array.from(isolated).sort();
      const isoCols = Math.max(1, Math.min(4, columns.length || 3));
      const isoBaseY = maxColHeight > 0 ? maxColHeight + ROW_GAP + 16 : 32;
      isoList.forEach((cid, idx) => {
        const col = idx % isoCols;
        const row = Math.floor(idx / isoCols);
        const x = 36 + col * (CONTAINER_W + COL_GAP);
        const y = isoBaseY + row * (CONTAINER_H + ROW_GAP);
        maxRightX = Math.max(maxRightX, x + CONTAINER_W);
        layoutCache.autoPositions.set(cid, { x, y });
      });
    } else {
      // Group containers by groupBy key
      const grouped = new Map<string, ContainerNodeData[]>();
      for (const c of visibleContainers) {
        const key = getGroupKey(c, groupBy);
        const list = grouped.get(key) ?? [];
        list.push(c);
        grouped.set(key, list);
      }

      // Compute internal layout of each group first to know its exact width & height
      const groupInternalPositions = new Map<string, Map<string, XYPosition>>();
      for (const [gName, members] of grouped.entries()) {
        const memberIds = members.map((m) => m.id);
        const internalEdges = layoutEdges.filter(
          (e) =>
            !e.is_external &&
            memberIds.includes(e.source) &&
            memberIds.includes(e.target),
        );
        const { layers, isolated } = assignTopologicalLayers(memberIds, internalEdges);
        const columns = orderLayersByBarycenter(memberIds, layers, internalEdges);

        const posMap = new Map<string, XYPosition>();
        let colCount = columns.length;
        let maxActiveY = GROUP_PAD_TOP;

        if (columns.some((c) => c.length > 0)) {
          columns.forEach((col, colIdx) => {
            col.forEach((cid, rowIdx) => {
              const x = GROUP_PAD_X + colIdx * (CONTAINER_W + COL_GAP);
              const y = GROUP_PAD_TOP + rowIdx * (CONTAINER_H + ROW_GAP);
              posMap.set(cid, { x, y });
              maxActiveY = Math.max(maxActiveY, y + CONTAINER_H);
            });
          });
        } else {
          colCount = 0;
        }

        const rightwardOut = new Map<string, number>();
        const leftwardIn = new Map<string, number>();
        for (const m of members) {
          rightwardOut.set(m.id, 0);
          leftwardIn.set(m.id, 0);
        }
        for (const e of layoutEdges) {
          if (memberIds.includes(e.source) && (e.is_external || !memberIds.includes(e.target))) {
            rightwardOut.set(e.source, (rightwardOut.get(e.source) ?? 0) + 1);
          }
          if (!e.is_external && memberIds.includes(e.target) && !memberIds.includes(e.source)) {
            leftwardIn.set(e.target, (leftwardIn.get(e.target) ?? 0) + 1);
          }
        }

        const isoList = Array.from(isolated).sort((a, b) => {
          const outA = rightwardOut.get(a) ?? 0;
          const outB = rightwardOut.get(b) ?? 0;
          const hasOutDiff = (outA > 0 ? 1 : 0) - (outB > 0 ? 1 : 0);
          if (hasOutDiff !== 0) return hasOutDiff;
          if (outA !== outB) return outA - outB;
          const inDiff = (leftwardIn.get(b) ?? 0) - (leftwardIn.get(a) ?? 0);
          if (inDiff !== 0) return inDiff;
          const nameA = containerById.get(a)?.name ?? a;
          const nameB = containerById.get(b)?.name ?? b;
          return nameA.localeCompare(nameB);
        });

        const isoCols = Math.max(
          colCount,
          isoList.length <= 2 ? isoList.length : 3,
        );
        const isoStartY =
          colCount > 0 ? maxActiveY + ROW_GAP : GROUP_PAD_TOP;
        let maxBottomY = maxActiveY;

        isoList.forEach((cid, idx) => {
          const col = idx % Math.max(1, isoCols);
          const row = Math.floor(idx / Math.max(1, isoCols));
          const x = GROUP_PAD_X + col * (CONTAINER_W + COL_GAP);
          const y = isoStartY + row * (CONTAINER_H + ROW_GAP);
          posMap.set(cid, { x, y });
          maxBottomY = Math.max(maxBottomY, y + CONTAINER_H);
        });

        const totalCols = Math.max(1, isoCols);
        const width =
          GROUP_PAD_X * 2 +
          totalCols * CONTAINER_W +
          Math.max(0, totalCols - 1) * COL_GAP;
        const height = maxBottomY + GROUP_PAD_BOTTOM;

        groupInternalPositions.set(gName, posMap);
        layoutCache.groupSizes.set(`group:${groupBy}:${gName}`, { width, height });
        for (const [cid, p] of posMap.entries()) {
          layoutCache.autoPositions.set(cid, p);
        }
      }

      // Build condensed Group-level DAG from cross-group edges
      const groupNames = Array.from(grouped.keys());
      const groupOut = new Map<string, Set<string>>();
      const groupIn = new Map<string, Set<string>>();
      for (const g of groupNames) {
        groupOut.set(g, new Set());
        groupIn.set(g, new Set());
      }
      for (const e of layoutEdges) {
        if (e.is_external) continue;
        const srcC = containerById.get(e.source);
        const dstC = containerById.get(e.target);
        if (!srcC || !dstC) continue;
        const gSrc = getGroupKey(srcC, groupBy);
        const gDst = getGroupKey(dstC, groupBy);
        if (gSrc !== gDst) {
          groupOut.get(gSrc)?.add(gDst);
          groupIn.get(gDst)?.add(gSrc);
        }
      }

      // Assign group columns (left-to-right: upstream groups left, downstream groups right)
      const groupCol = new Map<string, number>();
      const remGroups = new Set(groupNames);
      const remIn = new Map<string, number>();
      for (const g of groupNames) remIn.set(g, groupIn.get(g)!.size);

      let gSafety = groupNames.length + 2;
      while (remGroups.size > 0 && gSafety-- > 0) {
        let roots = Array.from(remGroups).filter((g) => (remIn.get(g) ?? 0) <= 0);
        if (roots.length === 0) {
          roots = [
            Array.from(remGroups).sort(
              (a, b) =>
                (grouped.get(b)?.length ?? 0) - (grouped.get(a)?.length ?? 0),
            )[0],
          ];
        }
        for (const r of roots) {
          remGroups.delete(r);
          let maxP = -1;
          for (const p of groupIn.get(r)!) {
            const pl = groupCol.get(p);
            if (pl !== undefined && pl > maxP) maxP = pl;
          }
          groupCol.set(r, maxP + 1);
          for (const child of groupOut.get(r)!) {
            if (remGroups.has(child)) {
              remIn.set(child, (remIn.get(child) ?? 1) - 1);
            }
          }
        }
      }

      let maxGroupCol = 0;
      for (const c of groupCol.values()) {
        if (c > maxGroupCol) maxGroupCol = c;
      }

      // Move groups that only talk to external targets (no downstream internal groups) to the rightmost group column
      const groupHasExternal = (gName: string): boolean => {
        const mIds = new Set((grouped.get(gName) ?? []).map((m) => m.id));
        return layoutEdges.some((e) => e.is_external && mIds.has(e.source));
      };
      if (maxGroupCol >= 1) {
        for (const g of groupNames) {
          if (groupOut.get(g)!.size === 0 && groupHasExternal(g)) {
            groupCol.set(g, maxGroupCol);
          }
        }
      }

      const groupCols: string[][] = Array.from({ length: maxGroupCol + 1 }, () => []);
      for (const g of groupNames) {
        groupCols[groupCol.get(g) ?? 0].push(g);
      }

      // Place Column 0 largest first, then order Column 1+ by upstream caller Y-barycenter
      let cursorX = 28;
      for (let colIdx = 0; colIdx < groupCols.length; colIdx++) {
        const colGroups = groupCols[colIdx];
        if (colIdx === 0) {
          const crossOrExtCount = (gName: string) => {
            const members = grouped.get(gName) ?? [];
            const mIds = new Set(members.map((m) => m.id));
            let count = 0;
            for (const e of layoutEdges) {
              if (mIds.has(e.source)) {
                if (e.is_external || !mIds.has(e.target)) count += 1;
              } else if (!e.is_external && mIds.has(e.target)) {
                count += 1;
              }
            }
            return count;
          };
          colGroups.sort((a, b) => {
            const cA = crossOrExtCount(a);
            const cB = crossOrExtCount(b);
            // Active cross-group/external stacks first, self-contained/isolated stacks at the bottom
            const activeDiff = (cB > 0 ? 1 : 0) - (cA > 0 ? 1 : 0);
            if (activeDiff !== 0) return activeDiff;
            if (cB !== cA) return cB - cA;
            const diff = (grouped.get(b)?.length ?? 0) - (grouped.get(a)?.length ?? 0);
            return diff !== 0 ? diff : a.localeCompare(b);
          });
        } else {
          colGroups.sort((a, b) => {
            const callerAvgY = (gName: string) => {
              const ys: number[] = [];
              for (const e of layoutEdges) {
                if (e.is_external) continue;
                const srcC = containerById.get(e.source);
                const dstC = containerById.get(e.target);
                if (!srcC || !dstC) continue;
                if (getGroupKey(dstC, groupBy) === gName) {
                  const gSrc = getGroupKey(srcC, groupBy);
                  const gPos = layoutCache.autoPositions.get(`group:${groupBy}:${gSrc}`);
                  const cPos = layoutCache.autoPositions.get(srcC.id);
                  if (gPos && cPos) ys.push(gPos.y + cPos.y);
                }
              }
              if (ys.length === 0) return 99999;
              return ys.reduce((s, v) => s + v, 0) / ys.length;
            };
            return callerAvgY(a) - callerAvgY(b) || a.localeCompare(b);
          });
        }

        let cursorY = 24;
        let colMaxWidth = 0;
        for (const gName of colGroups) {
          const gNodeId = `group:${groupBy}:${gName}`;
          const size = layoutCache.groupSizes.get(gNodeId) ?? { width: 320, height: 200 };
          colMaxWidth = Math.max(colMaxWidth, size.width);
        }

        for (const gName of colGroups) {
          const gNodeId = `group:${groupBy}:${gName}`;
          const size = layoutCache.groupSizes.get(gNodeId) ?? { width: 320, height: 200 };
          // Right-align Column 0 groups, and also right-align external-only groups in the rightmost column
          const alignRight =
            colIdx === 0 || (colIdx === maxGroupCol && maxGroupCol >= 1 && groupIn.get(gName)!.size === 0);
          const xPos = alignRight ? cursorX + (colMaxWidth - size.width) : cursorX;
          layoutCache.autoPositions.set(gNodeId, { x: xPos, y: cursorY });
          layoutCache.groupColByName.set(gName, colIdx);
          cursorY += size.height + GROUP_GAP_Y;
        }

        // Open horizontal lanes between Column 1 groups for Column 0 groups that have external edges
        if (colIdx === 1 && groupCols[0].length > 0 && colGroups.length > 0) {
          const col0ExtGroups = groupCols[0].filter((g) => groupHasExternal(g));
          if (col0ExtGroups.length > 0) {
            // Re-place Column 0 & Column 1 together so each Column-0 external group's card center
            // sits in an open horizontal lane above or between Column-1 groups.
            const laneCenters: number[] = [];
            let col0Y = 24;
            let col1Y = 24;

            // First external Column-0 group sits above Column 1's first group
            const first0 = col0ExtGroups[0];
            const first0Size = layoutCache.groupSizes.get(`group:${groupBy}:${first0}`) ?? { width: 320, height: 200 };
            const first0CardCenter = col0Y + GROUP_PAD_TOP + CONTAINER_H / 2;
            col1Y = Math.max(col1Y, first0CardCenter + 44);
            laneCenters.push(first0CardCenter);
            col0Y += first0Size.height + GROUP_GAP_Y;

            // Place Column-1 groups with gaps aligned to remaining Column-0 external groups
            for (let i = 0; i < colGroups.length; i++) {
              const g1 = colGroups[i];
              const g1NodeId = `group:${groupBy}:${g1}`;
              const g1Pos = layoutCache.autoPositions.get(g1NodeId)!;
              const g1Size = layoutCache.groupSizes.get(g1NodeId) ?? { width: 320, height: 200 };
              layoutCache.autoPositions.set(g1NodeId, { x: g1Pos.x, y: col1Y });
              const gapMid = col1Y + g1Size.height + GROUP_GAP_Y / 2;

              if (i + 1 < col0ExtGroups.length) {
                const g0 = col0ExtGroups[i + 1];
                const g0Size = layoutCache.groupSizes.get(`group:${groupBy}:${g0}`) ?? { width: 320, height: 200 };
                const minCenter = col0Y + GROUP_PAD_TOP + CONTAINER_H / 2;
                const targetCenter = Math.max(minCenter, gapMid);
                laneCenters.push(targetCenter);
                col0Y = targetCenter - GROUP_PAD_TOP - CONTAINER_H / 2 + g0Size.height + GROUP_GAP_Y;
                col1Y = Math.max(col1Y + g1Size.height + GROUP_GAP_Y, targetCenter + GROUP_GAP_Y / 2 + 12);
              } else {
                col1Y += g1Size.height + GROUP_GAP_Y;
              }
            }

            // Apply updated Y positions for Column 0 groups (external groups in lanes, others below)
            let next0Y = 24;
            let extIdx = 0;
            for (const g0 of groupCols[0]) {
              const g0NodeId = `group:${groupBy}:${g0}`;
              const g0Pos = layoutCache.autoPositions.get(g0NodeId)!;
              const g0Size = layoutCache.groupSizes.get(g0NodeId) ?? { width: 320, height: 200 };
              if (groupHasExternal(g0) && extIdx < laneCenters.length) {
                const laneY = Math.max(next0Y, laneCenters[extIdx] - GROUP_PAD_TOP - CONTAINER_H / 2);
                layoutCache.autoPositions.set(g0NodeId, { x: g0Pos.x, y: laneY });
                next0Y = laneY + g0Size.height + GROUP_GAP_Y;
                extIdx += 1;
              } else {
                layoutCache.autoPositions.set(g0NodeId, { x: g0Pos.x, y: next0Y });
                next0Y += g0Size.height + GROUP_GAP_Y;
              }
            }
          }
        }

        const colRightX = cursorX + colMaxWidth;
        layoutCache.corridorXAfterCol.set(colIdx, colRightX + GROUP_GAP_X / 2);
        maxRightX = Math.max(maxRightX, colRightX);
        cursorX += colMaxWidth + GROUP_GAP_X;
      }
    }

    // Order External nodes vertically by caller Y-barycenter
    const absY = (cid: string): number => {
      const c = containerById.get(cid);
      const cPos = layoutCache.autoPositions.get(cid);
      if (!c || !cPos) return 0;
      if (groupBy === 'none') return cPos.y;
      const gPos = layoutCache.autoPositions.get(
        `group:${groupBy}:${getGroupKey(c, groupBy)}`,
      );
      return (gPos?.y ?? 0) + cPos.y;
    };

    const sortedExternal = [...visibleExternalNodes].sort((a, b) => {
      const avgCallerY = (extId: string) => {
        const callers = layoutEdges
          .filter((e) => e.is_external && e.target === extId)
          .map((e) => absY(e.source));
        if (callers.length === 0) {
          const fallback = filteredEdges
            .filter((e) => e.is_external && e.target === extId)
            .map((e) => absY(e.source));
          if (fallback.length === 0) return 99999;
          return fallback.reduce((s, v) => s + v, 0) / fallback.length;
        }
        return callers.reduce((s, v) => s + v, 0) / callers.length;
      };
      return avgCallerY(a.id) - avgCallerY(b.id) || a.id.localeCompare(b.id);
    });

    const externalX = maxRightX + 180;
    layoutCache.externalCorridorX = maxRightX + 95;
    let extY = 36;
    for (const ext of sortedExternal) {
      layoutCache.autoPositions.set(ext.id, { x: externalX, y: extY });
      extY += EXTERNAL_H + EXTERNAL_GAP_Y;
    }
  }

  // Ensure any newly arrived transient external node gets a clean position without reshuffling others
  let fallbackExtX = 900;
  let fallbackExtMaxY = 36;
  for (const [id, pos] of layoutCache.autoPositions.entries()) {
    if (id.startsWith('ext:')) {
      fallbackExtX = pos.x;
      fallbackExtMaxY = Math.max(fallbackExtMaxY, pos.y + EXTERNAL_H + EXTERNAL_GAP_Y);
    }
  }
  for (const ext of visibleExternalNodes) {
    if (!layoutCache.autoPositions.has(ext.id)) {
      layoutCache.autoPositions.set(ext.id, { x: fallbackExtX, y: fallbackExtMaxY });
      fallbackExtMaxY += EXTERNAL_H + EXTERNAL_GAP_Y;
    }
  }

  // 5. Build React Flow nodes (respecting user-dragged overrides)
  const nodes: Node[] = [];
  const absCenters = new Map<string, { cx: number; cy: number }>();
  const absBoxes = new Map<string, ObstacleBox>();
  const obstacleBoxes: ObstacleBox[] = [];

  const getPos = (id: string): XYPosition =>
    userDraggedPositions.get(id) ?? layoutCache.autoPositions.get(id) ?? { x: 40, y: 40 };

  if (groupBy !== 'none') {
    const grouped = new Map<string, ContainerNodeData[]>();
    for (const c of visibleContainers) {
      const key = getGroupKey(c, groupBy);
      const list = grouped.get(key) ?? [];
      list.push(c);
      grouped.set(key, list);
    }

    for (const [gName, members] of grouped.entries()) {
      const gNodeId = `group:${groupBy}:${gName}`;
      const gPos = getPos(gNodeId);
      const size = layoutCache.groupSizes.get(gNodeId) ?? { width: 320, height: 220 };
      const netMeta = groupBy === 'network' ? networkByName.get(gName) : undefined;
      const gBox: ObstacleBox = {
        id: gNodeId,
        x: gPos.x,
        y: gPos.y,
        w: size.width,
        h: size.height,
      };
      absBoxes.set(gNodeId, gBox);
      obstacleBoxes.push(gBox);

      nodes.push({
        id: gNodeId,
        type: 'networkGroup',
        position: gPos,
        style: { width: size.width, height: size.height },
        zIndex: -1,
        selectable: false,
        data: {
          name: gName,
          groupKind: groupBy,
          driver:
            groupBy === 'network'
              ? netMeta?.driver ?? 'bridge'
              : groupBy === 'stack'
                ? 'stack'
                : 'image',
          subtitle:
            groupBy === 'network'
              ? netMeta?.subnet ?? ''
              : groupBy === 'stack'
                ? 'Compose Stack'
                : 'Image-Gruppe',
          internal: netMeta?.internal ?? false,
          containerCount: members.length,
        },
      });

      for (const container of members) {
        const cPos = getPos(container.id);
        absCenters.set(container.id, {
          cx: gPos.x + cPos.x + CONTAINER_W / 2,
          cy: gPos.y + cPos.y + CONTAINER_H / 2,
        });
        const activeEdgeCount = filteredEdges.filter(
          (e) => e.source === container.id || e.target === container.id,
        ).length;
        nodes.push({
          id: container.id,
          type: 'containerNode',
          parentId: gNodeId,
          extent: [
            [GROUP_INNER_PAD, GROUP_HEADER_MIN_Y],
            [size.width - GROUP_INNER_PAD, size.height - GROUP_INNER_PAD],
          ],
          position: cPos,
          selected: selectedNodeIds.has(container.id),
          data: {
            container,
            activeEdgeCount,
            searchMatch: hasSearch && searchMatchedIds.has(container.id),
            dimmed:
              (isIsolating && !selectedNodeIds.has(container.id)) ||
              (isSingleFocusing && !singleFocusIds.has(container.id)) ||
              (hasSearch && !searchMatchedIds.has(container.id)),
          },
        });
      }
    }
  } else {
    for (const container of visibleContainers) {
      const cPos = getPos(container.id);
      absCenters.set(container.id, {
        cx: cPos.x + CONTAINER_W / 2,
        cy: cPos.y + CONTAINER_H / 2,
      });
      const cBox: ObstacleBox = {
        id: container.id,
        x: cPos.x,
        y: cPos.y,
        w: CONTAINER_W,
        h: CONTAINER_H,
      };
      absBoxes.set(container.id, cBox);
      obstacleBoxes.push(cBox);
      const activeEdgeCount = filteredEdges.filter(
        (e) => e.source === container.id || e.target === container.id,
      ).length;
      nodes.push({
        id: container.id,
        type: 'containerNode',
        position: cPos,
        selected: selectedNodeIds.has(container.id),
        data: {
          container,
          activeEdgeCount,
          searchMatch: hasSearch && searchMatchedIds.has(container.id),
          dimmed:
            (isIsolating && !selectedNodeIds.has(container.id)) ||
            (isSingleFocusing && !singleFocusIds.has(container.id)) ||
            (hasSearch && !searchMatchedIds.has(container.id)),
        },
      });
    }
  }

  for (const ext of visibleExternalNodes) {
    const ePos = getPos(ext.id);
    absCenters.set(ext.id, {
      cx: ePos.x + EXTERNAL_W / 2,
      cy: ePos.y + EXTERNAL_H / 2,
    });
    nodes.push({
      id: ext.id,
      type: 'externalNode',
      position: ePos,
      selected: selectedNodeIds.has(ext.id),
      data: {
        external: ext,
        searchMatch: hasSearch && searchMatchedIds.has(ext.id),
        dimmed:
          (isIsolating && !selectedNodeIds.has(ext.id)) ||
          (isSingleFocusing && !singleFocusIds.has(ext.id)) ||
          (hasSearch && !searchMatchedIds.has(ext.id)),
      },
    });
  }

  // 6. Smart handle routing + staggered corridor offsets
  const sourceFanIndex = new Map<string, number>();
  const edges: Edge[] = filteredEdges.map((edge) => {
    const src = absCenters.get(edge.source);
    const dst = absCenters.get(edge.target);

    const fanIdx = sourceFanIndex.get(edge.source) ?? 0;
    sourceFanIndex.set(edge.source, fanIdx + 1);
    let corridorOffset = 22 + (fanIdx % 4) * 14;

    const srcContainer = containerById.get(edge.source);
    const dstContainer = edge.is_external ? undefined : containerById.get(edge.target);
    const srcGroup = srcContainer ? getGroupKey(srcContainer, groupBy) : undefined;
    const dstGroup = dstContainer ? getGroupKey(dstContainer, groupBy) : undefined;
    const isSameGroup =
      groupBy === 'none' || (srcGroup !== undefined && srcGroup === dstGroup);

    let sourceHandle = 'right';
    let targetHandle = 'left';
    let corridorCenterX: number | undefined;

    if (!isSameGroup) {
      const stagger = ((fanIdx % 5) - 2) * 12;
      if (edge.is_external) {
        sourceHandle = 'right';
        targetHandle = 'left';
        corridorCenterX = layoutCache.externalCorridorX + stagger;
      } else {
        const srcCol = srcGroup ? (layoutCache.groupColByName.get(srcGroup) ?? 0) : 0;
        const dstCol = dstGroup ? (layoutCache.groupColByName.get(dstGroup) ?? 0) : 0;

        if (dstCol > srcCol || (src && dst && dst.cx - src.cx > 60)) {
          sourceHandle = 'right';
          targetHandle = 'left';
          const gutter = layoutCache.corridorXAfterCol.get(srcCol);
          if (gutter !== undefined) corridorCenterX = gutter + stagger;
        } else if (srcCol === dstCol) {
          // Same-column cross-group edge: push offset past GROUP_PAD_X so vertical turn sits cleanly outside the group border
          sourceHandle = 'right';
          targetHandle = 'right';
          corridorOffset = GROUP_PAD_X + 48 + (fanIdx % 4) * 18;
        } else {
          // Backward cross-group edge: route through the open corridor between dstCol and srcCol
          sourceHandle = 'left';
          targetHandle = 'right';
          const gutter = layoutCache.corridorXAfterCol.get(dstCol);
          if (gutter !== undefined) corridorCenterX = gutter + stagger;
        }
      }
    } else if (src && dst) {
      const dx = dst.cx - src.cx;
      const dy = dst.cy - src.cy;

      if (dx > 60) {
        sourceHandle = 'right';
        targetHandle = 'left';
      } else if (Math.abs(dx) <= 60) {
        if (dy >= 0) {
          sourceHandle = 'bottom';
          targetHandle = 'top';
        } else {
          sourceHandle = 'top';
          targetHandle = 'bottom';
        }
      } else {
        sourceHandle = 'top';
        targetHandle = 'top';
      }
    }

    let routeGutterX: number | undefined;
    let routeLaneY: number | undefined;
    if (
      corridorCenterX !== undefined &&
      src &&
      dst &&
      ((sourceHandle === 'right' && targetHandle === 'left') ||
        (sourceHandle === 'left' && targetHandle === 'right'))
    ) {
      const srcObstacleId =
        groupBy !== 'none' && srcGroup ? `group:${groupBy}:${srcGroup}` : edge.source;
      const dstObstacleId =
        groupBy !== 'none' && dstGroup ? `group:${groupBy}:${dstGroup}` : edge.target;
      const srcBox = absBoxes.get(srcObstacleId);
      if (srcBox) {
        const excludeIds = new Set([srcObstacleId, dstObstacleId]);
        const sourceX =
          sourceHandle === 'right' ? src.cx + CONTAINER_W / 2 : src.cx - CONTAINER_W / 2;
        const srcCol = srcGroup ? (layoutCache.groupColByName.get(srcGroup) ?? 0) : 0;
        const stagger = ((fanIdx % 5) - 2) * 12;
        const preferredGutterX =
          groupBy !== 'none'
            ? corridorCenterX > sourceX
              ? (layoutCache.corridorXAfterCol.get(srcCol) ?? srcBox.x + srcBox.w + 30) + stagger
              : (layoutCache.corridorXAfterCol.get(srcCol - 1) ?? srcBox.x - 30) + stagger
            : undefined;
        const laneStagger = ((fanIdx % 5) - 2) * 7;
        const detour = findClearHorizontalLane(
          sourceX,
          src.cy,
          dst.cy,
          corridorCenterX,
          srcBox,
          preferredGutterX,
          excludeIds,
          obstacleBoxes,
          laneStagger,
        );
        if (detour) {
          routeLaneY = detour.routeLaneY;
          routeGutterX = findClearVerticalX(
            detour.routeGutterX,
            src.cy,
            routeLaneY,
            excludeIds,
            obstacleBoxes,
            laneStagger,
          );
        }
        corridorCenterX = findClearVerticalX(
          corridorCenterX,
          routeLaneY ?? src.cy,
          dst.cy,
          excludeIds,
          obstacleBoxes,
          laneStagger,
        );
      }
    }

    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle,
      targetHandle,
      type: 'trafficEdge',
      selected: selectedEdgeId === edge.id,
      data: {
        edge,
        corridorOffset,
        corridorCenterX,
        routeGutterX,
        routeLaneY,
      },
    };
  });

  return { nodes, edges, topologyKey };
}
