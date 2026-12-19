export interface PortMapping {
  container_port: number;
  protocol: string;
  host_ip?: string | null;
  host_port?: number | null;
}

export interface MountInfo {
  type: string;
  source: string;
  destination: string;
  mode: string;
  rw: boolean;
}

export interface NetworkMembership {
  network_id: string;
  network_name: string;
  ip_address: string;
  gateway: string;
  mac_address: string;
  aliases: string[];
}

export interface ContainerStats {
  cpu_percent: number;
  memory_mb: number;
  memory_limit_mb: number;
  memory_percent: number;
  rx_bytes_per_sec?: number;
  tx_bytes_per_sec?: number;
}

export interface NetworkGroup {
  id: string;
  name: string;
  driver: string;
  subnet: string;
  gateway: string;
  internal: boolean;
  container_ids: string[];
}

export interface ContainerNodeData {
  id: string;
  short_id: string;
  name: string;
  image: string;
  status: string;
  state: string;
  health_status?: string | null;
  restart_count?: number;
  pid: number;
  created: string;
  primary_network: string;
  stack: string;
  networks: NetworkMembership[];
  ports: PortMapping[];
  listening_ports: string[];
  mounts: MountInfo[];
  stats: ContainerStats;
  labels: Record<string, string>;
}

export interface GroupedExternalTarget {
  ip: string;
  hostname?: string | null;
  ports: number[];
  connection_count: number;
  is_active: boolean;
  last_seen: string;
}

export interface ExternalNodeData {
  id: string;
  ip: string;
  hostname?: string | null;
  is_private: boolean;
  is_tailscale?: boolean;
  ports: number[];
  connection_count: number;
  is_active: boolean;
  last_seen: string;
  grouped_targets?: GroupedExternalTarget[];
}

export interface ConnectionEdgeData {
  id: string;
  source: string;
  target: string;
  source_ip: string;
  source_port: number;
  target_ip: string;
  target_port: number;
  protocol: string;
  state: string;
  is_external: boolean;
  network_name?: string | null;
  target_hostname?: string | null;
  count: number;
  is_active: boolean;
  first_seen: string;
  last_seen: string;
}

export interface BlockedAttemptData {
  id: string;
  source: string;
  source_name: string;
  source_networks: string[];
  target_ip: string;
  target_port: number;
  protocol: string;
  target_container_id?: string | null;
  target_container_name?: string | null;
  target_network?: string | null;
  target_hostname?: string | null;
  reason: string;
  count: number;
  is_active: boolean;
  first_seen: string;
  last_seen: string;
}

export interface ContainerBlockedCounterData {
  container_id: string;
  container_name: string;
  networks: string[];
  no_route_count: number;
  tcp_fail_count: number;
  icmp_unreach_count: number;
  first_seen: string;
  last_seen: string;
}

export interface TopologySummary {
  total_containers: number;
  active_containers: number;
  total_networks: number;
  internal_edges: number;
  external_edges: number;
  external_targets: number;
  historical_edges: number;
}

export interface TopologySnapshot {
  timestamp: string;
  mock_mode: boolean;
  summary: TopologySummary;
  networks: NetworkGroup[];
  containers: ContainerNodeData[];
  external_nodes: ExternalNodeData[];
  edges: ConnectionEdgeData[];
  blocked_attempts?: BlockedAttemptData[];
  blocked_counters?: ContainerBlockedCounterData[];
}

export type FilterMode = 'all' | 'active' | 'internal' | 'external';
export type GroupByMode = 'network' | 'stack' | 'image' | 'none';
export type HistoryWindowSeconds = 0 | 60 | 300 | 900 | 3600 | 21600 | 86400 | 259200 | 604800;

export type SelectedItem =
  | { kind: 'container'; container: ContainerNodeData }
  | { kind: 'edge'; edge: ConnectionEdgeData }
  | { kind: 'external'; external: ExternalNodeData }
  | null;
