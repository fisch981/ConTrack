import type {
  ConnectionEdgeData,
  ExternalNodeData,
  GroupedExternalTarget,
  TopologySnapshot,
} from '../types/topology';

export const INTERNET_NODE_ID = 'ext:internet';

/**
 * Returns true if the given IP belongs to Tailscale address space:
 * - IPv4 CGNAT / Tailscale: 100.64.0.0/10
 * - IPv6 Tailscale ULA: fd7a:115c:a1e0::/48
 */
export function isTailscaleIp(ip: string): boolean {
  const value = ip.trim().toLowerCase();
  if (!value) return false;
  if (value.includes(':')) {
    return value.startsWith('fd7a:115c:a1e0:');
  }
  const parts = value.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return nums[0] === 100 && nums[1] >= 64 && nums[1] <= 127;
}

export function isTailscaleNode(ext: Pick<ExternalNodeData, 'ip' | 'is_tailscale'>): boolean {
  return ext.is_tailscale === true || isTailscaleIp(ext.ip);
}

/**
 * Collapses all public internet external nodes (`!is_private && !isTailscaleNode`)
 * into a single aggregated "Internet" block while keeping private/LAN and Tailscale
 * external nodes separate.
 */
export function collapseInternetTargets(
  snapshot: TopologySnapshot,
): TopologySnapshot {
  const internetExts: ExternalNodeData[] = [];
  const separateExts: ExternalNodeData[] = [];
  const internetExtIds = new Set<string>();

  for (const ext of snapshot.external_nodes) {
    if (ext.is_private || isTailscaleNode(ext)) {
      separateExts.push(ext);
    } else {
      internetExts.push(ext);
      internetExtIds.add(ext.id);
    }
  }

  if (internetExts.length === 0) {
    return snapshot;
  }

  const portSet = new Set<number>();
  let totalConnections = 0;
  let anyActive = false;
  let latestSeen = '';

  for (const ext of internetExts) {
    for (const p of ext.ports) {
      portSet.add(p);
    }
    totalConnections += ext.connection_count;
    if (ext.is_active !== false) {
      anyActive = true;
    }
    if (ext.last_seen && (!latestSeen || ext.last_seen > latestSeen)) {
      latestSeen = ext.last_seen;
    }
  }

  const groupedTargets: GroupedExternalTarget[] = [...internetExts]
    .sort(
      (a, b) =>
        Number(b.is_active !== false) - Number(a.is_active !== false) ||
        b.connection_count - a.connection_count ||
        (a.hostname || a.ip).localeCompare(b.hostname || b.ip),
    )
    .map((ext) => ({
      ip: ext.ip,
      hostname: ext.hostname,
      ports: ext.ports,
      connection_count: ext.connection_count,
      is_active: ext.is_active !== false,
      last_seen: ext.last_seen,
    }));

  const aggregatedInternetNode: ExternalNodeData = {
    id: INTERNET_NODE_ID,
    ip: `${internetExts.length} ${internetExts.length === 1 ? 'Ziel' : 'Ziele'}`,
    hostname: 'Internet',
    is_private: false,
    ports: Array.from(portSet).sort((a, b) => a - b),
    connection_count: totalConnections,
    is_active: anyActive,
    last_seen: latestSeen,
    grouped_targets: groupedTargets,
  };

  const nonInternetEdges: ConnectionEdgeData[] = [];
  const aggEdgeMap = new Map<string, ConnectionEdgeData>();

  for (const edge of snapshot.edges) {
    if (!edge.is_external || !internetExtIds.has(edge.target)) {
      nonInternetEdges.push(edge);
      continue;
    }

    const key = `${edge.source}|${edge.protocol}|${edge.target_port}`;
    const existing = aggEdgeMap.get(key);
    if (!existing) {
      aggEdgeMap.set(key, {
        ...edge,
        id: `${edge.source.slice(0, 12)}->${INTERNET_NODE_ID}:${edge.target_port}/${edge.protocol}`,
        target: INTERNET_NODE_ID,
        target_ip: 'Internet',
        target_hostname: 'Internet',
      });
    } else {
      const mergedActive =
        existing.is_active !== false || edge.is_active !== false;
      const firstSeen =
        existing.first_seen && edge.first_seen
          ? existing.first_seen < edge.first_seen
            ? existing.first_seen
            : edge.first_seen
          : existing.first_seen || edge.first_seen;
      const lastSeen =
        existing.last_seen && edge.last_seen
          ? existing.last_seen > edge.last_seen
            ? existing.last_seen
            : edge.last_seen
          : existing.last_seen || edge.last_seen;

      aggEdgeMap.set(key, {
        ...existing,
        count: existing.count + edge.count,
        is_active: mergedActive,
        state: mergedActive ? 'ESTABLISHED' : existing.state,
        first_seen: firstSeen,
        last_seen: lastSeen,
      });
    }
  }

  return {
    ...snapshot,
    external_nodes: [...separateExts, aggregatedInternetNode],
    edges: [...nonInternetEdges, ...Array.from(aggEdgeMap.values())],
  };
}
