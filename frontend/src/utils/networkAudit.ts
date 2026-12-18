import type {
  BlockedAttemptData,
  ConnectionEdgeData,
  ContainerBlockedCounterData,
  ContainerNodeData,
  NetworkGroup,
  TopologySnapshot,
} from '../types/topology';
import { isWithinHours } from './format';
import { getPortServiceName } from './ports';

export type NetworkIsolationStatus =
  | 'already_internal'
  | 'isolatable'
  | 'has_external_traffic'
  | 'host_or_ports'
  | 'shared_only';

export interface NetworkAuditReport {
  network: NetworkGroup;
  status: NetworkIsolationStatus;
  reason: string;
  totalContainers: number;
  exclusiveContainers: ContainerNodeData[];
  bridgeContainers: ContainerNodeData[];
  publishedPortContainers: string[];
  exclusiveExternalEdges: ConnectionEdgeData[];
  connectedNetworks: string[];
  blockedAttempts: BlockedAttemptData[];
  blockedCounters: ContainerBlockedCounterData[];
  hasBlockedAttempts: boolean;
  totalBlockedEvents: number;
}

export interface CrossNetworkPair {
  id: string;
  networkA: string;
  networkB: string;
  bridgeContainers: string[];
  directEdges: ConnectionEdgeData[];
  activeCount: number;
  historicalCount: number;
  ports: string[];
  containerIds: string[];
}

export interface NetworkAuditResult {
  reports: NetworkAuditReport[];
  pairs: CrossNetworkPair[];
  blockedAttempts: BlockedAttemptData[];
  blockedCounters: ContainerBlockedCounterData[];
  externalBlockedCount: number;
  newExternalEdges: ConnectionEdgeData[];
}

export function computeNetworkAudit(
  snapshot: TopologySnapshot,
  historyWindowSeconds: number = 259200,
  hideExternalBlocked: boolean = false,
): NetworkAuditResult {
  const snapshotNowMs = Date.parse(snapshot.timestamp) || Date.now();
  const scopedEdges = snapshot.edges.filter((e) => {
    if (e.is_active !== false) return true;
    if (historyWindowSeconds <= 0) return false;
    const lastMs = Date.parse(e.last_seen);
    if (Number.isNaN(lastMs)) return false;
    return snapshotNowMs - lastMs <= historyWindowSeconds * 1000;
  });

  const rawScopedBlockedAttempts = (snapshot.blocked_attempts ?? []).filter((a) => {
    if (historyWindowSeconds <= 0) return a.is_active;
    if (a.is_active) return true;
    const lastMs = Date.parse(a.last_seen);
    if (Number.isNaN(lastMs)) return false;
    return snapshotNowMs - lastMs <= historyWindowSeconds * 1000;
  });

  const externalBlockedCount = rawScopedBlockedAttempts.filter(
    (a) => !a.target_container_id && !a.target_network,
  ).length;

  const scopedBlockedAttempts = hideExternalBlocked
    ? rawScopedBlockedAttempts.filter(
        (a) => Boolean(a.target_container_id || a.target_network),
      )
    : rawScopedBlockedAttempts;

  const scopedBlockedCounters = (snapshot.blocked_counters ?? []).filter((c) => {
    const lastMs = Date.parse(c.last_seen);
    if (Number.isNaN(lastMs)) return false;
    if (historyWindowSeconds <= 0) {
      return snapshotNowMs - lastMs <= 10_000;
    }
    return snapshotNowMs - lastMs <= historyWindowSeconds * 1000;
  });

  const containerById = new Map<string, ContainerNodeData>();
  for (const c of snapshot.containers) {
    containerById.set(c.id, c);
  }

  // Build network -> containers map
  const netMembers = new Map<string, ContainerNodeData[]>();
  for (const net of snapshot.networks) {
    netMembers.set(net.name, []);
  }
  for (const c of snapshot.containers) {
    if (c.networks.length === 0) {
      const list = netMembers.get('host') ?? [];
      list.push(c);
      netMembers.set('host', list);
    } else {
      for (const m of c.networks) {
        const list = netMembers.get(m.network_name) ?? [];
        list.push(c);
        netMembers.set(m.network_name, list);
      }
    }
  }

  const reports: NetworkAuditReport[] = [];

  for (const net of snapshot.networks) {
    const members = netMembers.get(net.name) ?? [];
    if (members.length === 0) continue;

    const exclusive: ContainerNodeData[] = [];
    const bridges: ContainerNodeData[] = [];
    const connectedSet = new Set<string>();

    for (const c of members) {
      const otherNets = c.networks
        .map((n) => n.network_name)
        .filter((n) => n !== net.name);
      if (otherNets.length === 0) {
        exclusive.push(c);
      } else {
        bridges.push(c);
        otherNets.forEach((n) => connectedSet.add(n));
      }
    }

    const exclusiveIds = new Set(exclusive.map((c) => c.id));
    const exclusiveExternalEdges = scopedEdges.filter(
      (e) => e.is_external && exclusiveIds.has(e.source),
    );

    const publishedPortContainers = exclusive
      .filter((c) => c.ports.some((p) => p.host_port != null))
      .map((c) => c.name);

    const memberIds = new Set(members.map((c) => c.id));
    const netBlockedAttempts = scopedBlockedAttempts.filter(
      (a) => memberIds.has(a.source) || a.source_networks.includes(net.name),
    );
    const netBlockedCounters = scopedBlockedCounters.filter(
      (c) => memberIds.has(c.container_id) || c.networks.includes(net.name),
    );
    const totalBlockedEvents =
      netBlockedAttempts.reduce((sum, a) => sum + Math.max(1, a.count), 0) +
      netBlockedCounters.reduce(
        (sum, c) => sum + c.no_route_count + c.tcp_fail_count + c.icmp_unreach_count,
        0,
      );
    const hasBlockedAttempts =
      netBlockedAttempts.length > 0 || netBlockedCounters.length > 0;

    let status: NetworkIsolationStatus;
    let reason: string;

    if (net.internal) {
      status = 'already_internal';
      reason = hasBlockedAttempts
        ? `Achtung: Blockierte Verbindungsversuche in diesem internal: true-Netz erkannt (${totalBlockedEvents} Vorfälle). Prüfen, ob internal: true hier zurückgenommen werden muss.`
        : 'Dieses Netzwerk ist bereits mit internal: true isoliert.';
    } else if (net.driver === 'host' || net.name === 'host' || publishedPortContainers.length > 0) {
      status = 'host_or_ports';
      reason =
        net.driver === 'host' || net.name === 'host'
          ? 'Host-Netzwerkstack (kann nicht als internal Bridge isoliert werden).'
          : `Exklusive Container veröffentlichen Host-Ports (${publishedPortContainers.join(', ')}).`;
    } else if (exclusiveExternalEdges.length > 0) {
      status = 'has_external_traffic';
      reason = `${exclusiveExternalEdges.length} ausgehende externe Verbindung(en) von exklusiven Containern erkannt.`;
    } else if (exclusive.length === 0 && bridges.length > 0) {
      status = 'shared_only';
      reason = 'Alle Container hängen zusätzlich in einem anderen Netz (z. B. proxy).';
    } else {
      status = 'isolatable';
      reason =
        bridges.length > 0
          ? `${exclusive.length} Backend-Container ohne externen Traffic; Bridge über ${bridges.map((b) => b.name).join(', ')}.`
          : `${exclusive.length} Container ohne beobachteten externen Traffic.`;
    }

    reports.push({
      network: net,
      status,
      reason,
      totalContainers: members.length,
      exclusiveContainers: exclusive,
      bridgeContainers: bridges,
      publishedPortContainers,
      exclusiveExternalEdges,
      connectedNetworks: Array.from(connectedSet).sort(),
      blockedAttempts: netBlockedAttempts,
      blockedCounters: netBlockedCounters,
      hasBlockedAttempts,
      totalBlockedEvents,
    });
  }

  const statusOrder: Record<NetworkIsolationStatus, number> = {
    isolatable: 0,
    has_external_traffic: 1,
    shared_only: 2,
    host_or_ports: 3,
    already_internal: 4,
  };
  const reportPriority = (r: NetworkAuditReport) =>
    r.status === 'already_internal' && r.hasBlockedAttempts ? -1 : statusOrder[r.status];

  reports.sort(
    (a, b) =>
      reportPriority(a) - reportPriority(b) ||
      b.totalContainers - a.totalContainers ||
      a.network.name.localeCompare(b.network.name),
  );

  // Compute network-to-network communication pairs (via multi-network bridges & cross-network edges)
  const pairMap = new Map<
    string,
    {
      netA: string;
      netB: string;
      bridges: Set<string>;
      edges: Map<string, ConnectionEdgeData>;
      containerIds: Set<string>;
    }
  >();

  const ensurePair = (a: string, b: string) => {
    const [netA, netB] = a.localeCompare(b) <= 0 ? [a, b] : [b, a];
    const key = `${netA}<->${netB}`;
    let entry = pairMap.get(key);
    if (!entry) {
      entry = {
        netA,
        netB,
        bridges: new Set(),
        edges: new Map(),
        containerIds: new Set(),
      };
      pairMap.set(key, entry);
    }
    return entry;
  };

  // 1. Multi-network bridge containers
  for (const c of snapshot.containers) {
    const nets = Array.from(new Set(c.networks.map((n) => n.network_name))).sort();
    for (let i = 0; i < nets.length; i++) {
      for (let j = i + 1; j < nets.length; j++) {
        const entry = ensurePair(nets[i], nets[j]);
        entry.bridges.add(c.name);
        entry.containerIds.add(c.id);

        // Include internal edges involving this bridge container
        for (const e of scopedEdges) {
          if (e.is_external) continue;
          if (e.source === c.id || e.target === c.id) {
            const peerId = e.source === c.id ? e.target : e.source;
            const peer = containerById.get(peerId);
            const peerNets = peer?.networks.map((n) => n.network_name) ?? [];
            if (peerNets.includes(nets[i]) || peerNets.includes(nets[j])) {
              entry.edges.set(e.id, e);
              entry.containerIds.add(peerId);
            }
          }
        }
      }
    }
  }

  // 2. Direct cross-network edges (if any)
  for (const e of scopedEdges) {
    if (e.is_external) continue;
    const src = containerById.get(e.source);
    const dst = containerById.get(e.target);
    if (!src || !dst) continue;
    const srcNets = src.networks.map((n) => n.network_name);
    const dstNets = dst.networks.map((n) => n.network_name);
    const shared = srcNets.some((n) => dstNets.includes(n));
    if (!shared && srcNets.length > 0 && dstNets.length > 0) {
      const entry = ensurePair(srcNets[0], dstNets[0]);
      entry.edges.set(e.id, e);
      entry.containerIds.add(src.id);
      entry.containerIds.add(dst.id);
    }
  }

  const pairs: CrossNetworkPair[] = Array.from(pairMap.entries())
    .map(([id, entry]) => {
      const directEdges = Array.from(entry.edges.values());
      const portLabels = new Set<string>();
      for (const e of directEdges) {
        const svc = getPortServiceName(e.protocol, e.target_port);
        portLabels.add(
          `${e.protocol.toUpperCase()} :${e.target_port}${svc ? ` (${svc})` : ''}`,
        );
      }
      return {
        id,
        networkA: entry.netA,
        networkB: entry.netB,
        bridgeContainers: Array.from(entry.bridges).sort(),
        directEdges,
        activeCount: directEdges.filter((e) => e.is_active !== false).length,
        historicalCount: directEdges.filter((e) => e.is_active === false).length,
        ports: Array.from(portLabels).sort(),
        containerIds: Array.from(entry.containerIds),
      };
    })
    .sort((a, b) => a.networkA.localeCompare(b.networkA) || a.networkB.localeCompare(b.networkB));

  const newExternalEdges = scopedEdges.filter(
    (e) => e.is_external && isWithinHours(e.first_seen, 24, snapshotNowMs),
  );

  return {
    reports,
    pairs,
    blockedAttempts: scopedBlockedAttempts,
    blockedCounters: scopedBlockedCounters,
    externalBlockedCount,
    newExternalEdges,
  };
}
