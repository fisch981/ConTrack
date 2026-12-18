import http from 'node:http';
import { WebSocketServer } from 'ws';

let tick = 0;

function jitter(base, amp, phase) {
  return Math.round(Math.max(0.1, base + Math.sin(tick * 0.7 + phase) * amp) * 10) / 10;
}

function buildMockSnapshot() {
  tick += 1;
  const t = tick;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const agoIso = (seconds) => new Date(nowMs - seconds * 1000).toISOString();

  const networks = [
    {
      id: 'net-proxy',
      name: 'proxy',
      driver: 'bridge',
      subnet: '172.20.0.0/16',
      gateway: '172.20.0.1',
      internal: false,
      container_ids: [
        'c-traefik',
        'c-contrack',
        'c-dozzle',
        'c-sidereal',
        'c-immich',
        'c-n8n',
        'c-ntfy',
        'c-watchtower',
        'c-paperless',
      ],
    },
    {
      id: 'net-sidereal',
      name: 'sidereal',
      driver: 'bridge',
      subnet: '172.21.0.0/16',
      gateway: '172.21.0.1',
      internal: true,
      container_ids: ['c-sidereal-db'],
    },
    {
      id: 'net-immich',
      name: 'immich',
      driver: 'bridge',
      subnet: '172.22.0.0/16',
      gateway: '172.22.0.1',
      internal: true,
      container_ids: ['c-immich-pg', 'c-immich-redis'],
    },
  ];

  const containers = [
    {
      id: 'c-traefik',
      short_id: 'a1b2c3d4e5f0',
      name: 'traefik',
      image: 'traefik:latest',
      status: 'Up 14 days (healthy)',
      state: 'running',
      health_status: 'healthy',
      restart_count: 0,
      pid: 1042,
      created: '',
      primary_network: 'proxy',
      stack: 'traefik',
      networks: [{ network_id: 'net-proxy', network_name: 'proxy', ip_address: '172.20.0.2', gateway: '172.20.0.1', mac_address: '', aliases: ['traefik'] }],
      ports: [
        { container_port: 80, protocol: 'tcp', host_ip: '0.0.0.0', host_port: 80 },
        { container_port: 443, protocol: 'tcp', host_ip: '0.0.0.0', host_port: 443 },
      ],
      listening_ports: ['80/tcp', '443/tcp', '8080/tcp'],
      mounts: [
        { type: 'bind', source: '/var/run/docker.sock', destination: '/var/run/docker.sock', mode: 'ro', rw: false },
        { type: 'bind', source: '/opt/docker/stacks/traefik/traefik.yml', destination: '/traefik.yml', mode: 'ro', rw: false },
      ],
      stats: { cpu_percent: jitter(4.2, 2.1, 0.2), memory_mb: jitter(142, 6, 0.4), memory_limit_mb: 4096, memory_percent: 3.5, rx_bytes_per_sec: jitter(128000, 42000, 0.1), tx_bytes_per_sec: jitter(96000, 31000, 0.6) },
      labels: {},
    },
    {
      id: 'c-contrack',
      short_id: 'f8e7d6c5b4a3',
      name: 'contrack',
      image: 'contrack:latest',
      status: 'Up 2 hours',
      state: 'running',
      pid: 4812,
      created: '',
      primary_network: 'proxy',
      stack: 'contrack',
      networks: [{ network_id: 'net-proxy', network_name: 'proxy', ip_address: '172.20.0.12', gateway: '172.20.0.1', mac_address: '', aliases: ['contrack'] }],
      ports: [{ container_port: 8000, protocol: 'tcp' }],
      listening_ports: ['8000/tcp'],
      mounts: [{ type: 'bind', source: '/var/run/docker.sock', destination: '/var/run/docker.sock', mode: 'ro', rw: false }],
      stats: { cpu_percent: jitter(1.8, 0.8, 1.1), memory_mb: jitter(78, 3, 0.8), memory_limit_mb: 4096, memory_percent: 1.9 },
      labels: {},
    },
    {
      id: 'c-dozzle',
      short_id: '99aa11bb22cc',
      name: 'dozzle',
      image: 'amir20/dozzle:latest',
      status: 'Up 14 days',
      state: 'running',
      pid: 1188,
      created: '',
      primary_network: 'proxy',
      stack: 'dozzle',
      networks: [{ network_id: 'net-proxy', network_name: 'proxy', ip_address: '172.20.0.5', gateway: '172.20.0.1', mac_address: '', aliases: ['dozzle'] }],
      ports: [{ container_port: 8080, protocol: 'tcp' }],
      listening_ports: ['8080/tcp'],
      mounts: [
        { type: 'bind', source: '/var/run/docker.sock', destination: '/var/run/docker.sock', mode: 'ro', rw: false },
        { type: 'bind', source: '/opt/docker/stacks/dozzle/data', destination: '/data', mode: 'rw', rw: true },
      ],
      stats: { cpu_percent: jitter(0.9, 0.4, 2.0), memory_mb: jitter(48, 2, 1.2), memory_limit_mb: 4096, memory_percent: 1.2 },
      labels: {},
    },
    {
      id: 'c-sidereal',
      short_id: '77cc88dd99ee',
      name: 'sidereal',
      image: 'ghcr.io/sidereal-io/sidereal:latest',
      status: 'Up 6 days',
      state: 'running',
      pid: 2210,
      created: '',
      primary_network: 'proxy',
      stack: 'sidereal',
      networks: [
        { network_id: 'net-proxy', network_name: 'proxy', ip_address: '172.20.0.8', gateway: '172.20.0.1', mac_address: '', aliases: ['sidereal'] },
        { network_id: 'net-sidereal', network_name: 'sidereal', ip_address: '172.21.0.3', gateway: '172.21.0.1', mac_address: '', aliases: ['sidereal'] },
      ],
      ports: [{ container_port: 5000, protocol: 'tcp' }],
      listening_ports: ['5000/tcp'],
      mounts: [
        { type: 'bind', source: '/opt/docker/stacks/sidereal/data', destination: '/app/data', mode: 'rw', rw: true },
        { type: 'bind', source: '/opt/docker/stacks/sidereal/config', destination: '/app/config', mode: 'rw', rw: true },
      ],
      stats: { cpu_percent: jitter(6.4, 3.0, 0.9), memory_mb: jitter(312, 14, 0.3), memory_limit_mb: 4096, memory_percent: 7.6 },
      labels: {},
    },
    {
      id: 'c-sidereal-db',
      short_id: '66bb77cc88dd',
      name: 'sidereal-db',
      image: 'postgres:16-alpine',
      status: 'Up 6 days (healthy)',
      state: 'running',
      pid: 2190,
      created: '',
      primary_network: 'sidereal',
      stack: 'sidereal',
      networks: [{ network_id: 'net-sidereal', network_name: 'sidereal', ip_address: '172.21.0.2', gateway: '172.21.0.1', mac_address: '', aliases: ['sidereal-db'] }],
      ports: [{ container_port: 5432, protocol: 'tcp' }],
      listening_ports: ['5432/tcp'],
      mounts: [{ type: 'bind', source: '/opt/docker/stacks/sidereal/postgres', destination: '/var/lib/postgresql/data', mode: 'rw', rw: true }],
      stats: { cpu_percent: jitter(2.3, 1.1, 1.5), memory_mb: jitter(196, 8, 2.2), memory_limit_mb: 4096, memory_percent: 4.8 },
      labels: {},
    },
    {
      id: 'c-immich',
      short_id: '55aa66bb77cc',
      name: 'immich-server',
      image: 'ghcr.io/immich-app/immich-server:release',
      status: 'Up 10 days (healthy)',
      state: 'running',
      pid: 3004,
      created: '',
      primary_network: 'proxy',
      stack: 'immich',
      networks: [
        { network_id: 'net-proxy', network_name: 'proxy', ip_address: '172.20.0.14', gateway: '172.20.0.1', mac_address: '', aliases: ['immich-server'] },
        { network_id: 'net-immich', network_name: 'immich', ip_address: '172.22.0.4', gateway: '172.22.0.1', mac_address: '', aliases: ['immich-server'] },
      ],
      ports: [{ container_port: 2283, protocol: 'tcp' }],
      listening_ports: ['2283/tcp'],
      mounts: [{ type: 'bind', source: '/mnt/media/photos', destination: '/usr/src/app/upload', mode: 'rw', rw: true }],
      stats: { cpu_percent: jitter(14.5, 6.2, 0.5), memory_mb: jitter(680, 28, 1.0), memory_limit_mb: 8192, memory_percent: 8.3, rx_bytes_per_sec: jitter(540000, 120000, 0.8), tx_bytes_per_sec: jitter(85000, 24000, 1.2) },
      labels: {},
    },
    {
      id: 'c-immich-pg',
      short_id: '44ff55ee66dd',
      name: 'immich-postgres',
      image: 'tensorchord/pgvecto-rs:pg14-v0.2.0',
      status: 'Up 10 days (healthy)',
      state: 'running',
      pid: 2980,
      created: '',
      primary_network: 'immich',
      stack: 'immich',
      networks: [{ network_id: 'net-immich', network_name: 'immich', ip_address: '172.22.0.2', gateway: '172.22.0.1', mac_address: '', aliases: ['immich-postgres'] }],
      ports: [{ container_port: 5432, protocol: 'tcp' }],
      listening_ports: ['5432/tcp'],
      mounts: [{ type: 'bind', source: '/opt/docker/stacks/immich/pgdata', destination: '/var/lib/postgresql/data', mode: 'rw', rw: true }],
      stats: { cpu_percent: jitter(3.4, 1.4, 2.7), memory_mb: jitter(410, 12, 0.6), memory_limit_mb: 4096, memory_percent: 10.0 },
      labels: {},
    },
    {
      id: 'c-immich-redis',
      short_id: '33ee44dd55cc',
      name: 'immich-redis',
      image: 'redis:7-alpine',
      status: 'Up 10 days (healthy)',
      state: 'running',
      pid: 2955,
      created: '',
      primary_network: 'immich',
      stack: 'immich',
      networks: [{ network_id: 'net-immich', network_name: 'immich', ip_address: '172.22.0.3', gateway: '172.22.0.1', mac_address: '', aliases: ['immich-redis'] }],
      ports: [{ container_port: 6379, protocol: 'tcp' }],
      listening_ports: ['6379/tcp'],
      mounts: [],
      stats: { cpu_percent: jitter(0.7, 0.3, 1.9), memory_mb: jitter(34, 2, 1.1), memory_limit_mb: 2048, memory_percent: 1.7 },
      labels: {},
    },
    {
      id: 'c-n8n',
      short_id: '22dd33cc44bb',
      name: 'n8n',
      image: 'n8nio/n8n:latest',
      status: 'Up 8 days',
      state: 'running',
      health_status: 'unhealthy',
      restart_count: 2,
      pid: 3512,
      created: '',
      primary_network: 'proxy',
      stack: 'n8n',
      networks: [{ network_id: 'net-proxy', network_name: 'proxy', ip_address: '172.20.0.19', gateway: '172.20.0.1', mac_address: '', aliases: ['n8n'] }],
      ports: [{ container_port: 5678, protocol: 'tcp' }],
      listening_ports: ['5678/tcp'],
      mounts: [{ type: 'bind', source: '/opt/docker/stacks/n8n/data', destination: '/home/node/.n8n', mode: 'rw', rw: true }],
      stats: { cpu_percent: jitter(5.1, 2.8, 3.1), memory_mb: jitter(355, 18, 2.4), memory_limit_mb: 4096, memory_percent: 8.7 },
      labels: {},
    },
    {
      id: 'c-ntfy',
      short_id: '11cc22bb33aa',
      name: 'ntfy',
      image: 'binwiederhier/ntfy:latest',
      status: 'Up 14 days (healthy)',
      state: 'running',
      pid: 1402,
      created: '',
      primary_network: 'proxy',
      stack: 'ntfy',
      networks: [{ network_id: 'net-proxy', network_name: 'proxy', ip_address: '172.20.0.22', gateway: '172.20.0.1', mac_address: '', aliases: ['ntfy'] }],
      ports: [{ container_port: 80, protocol: 'tcp' }],
      listening_ports: ['80/tcp'],
      mounts: [{ type: 'bind', source: '/opt/docker/stacks/ntfy/cache', destination: '/var/cache/ntfy', mode: 'rw', rw: true }],
      stats: { cpu_percent: jitter(0.4, 0.2, 0.7), memory_mb: jitter(29, 1, 0.5), memory_limit_mb: 2048, memory_percent: 1.4 },
      labels: {},
    },
    {
      id: 'c-watchtower',
      short_id: '00bb11aa2299',
      name: 'watchtower',
      image: 'containrrr/watchtower:latest',
      status: 'Up 14 days',
      state: 'running',
      pid: 1620,
      created: '',
      primary_network: 'proxy',
      stack: 'watchtower',
      networks: [{ network_id: 'net-proxy', network_name: 'proxy', ip_address: '172.20.0.25', gateway: '172.20.0.1', mac_address: '', aliases: ['watchtower'] }],
      ports: [],
      listening_ports: [],
      mounts: [{ type: 'bind', source: '/var/run/docker.sock', destination: '/var/run/docker.sock', mode: 'ro', rw: false }],
      stats: { cpu_percent: jitter(0.5, 0.3, 1.3), memory_mb: jitter(26, 2, 1.6), memory_limit_mb: 2048, memory_percent: 1.3 },
      labels: {},
    },
    {
      id: 'c-paperless',
      short_id: '8899aabbccdd',
      name: 'paperless-idle',
      image: 'ghcr.io/paperless-ngx/paperless-ngx:latest',
      status: 'Up 14 days (idle)',
      state: 'running',
      pid: 3901,
      created: '',
      primary_network: 'proxy',
      stack: 'paperless',
      networks: [{ network_id: 'net-proxy', network_name: 'proxy', ip_address: '172.20.0.31', gateway: '172.20.0.1', mac_address: '', aliases: ['paperless'] }],
      ports: [{ container_port: 8000, protocol: 'tcp' }],
      listening_ports: ['8000/tcp'],
      mounts: [{ type: 'bind', source: '/opt/docker/stacks/paperless/media', destination: '/usr/src/paperless/media', mode: 'rw', rw: true }],
      stats: { cpu_percent: 0.2, memory_mb: 248.0, memory_limit_mb: 4096, memory_percent: 6.1 },
      labels: {},
    },
  ];

  const edges = [
    { id: 'e-traefik-dozzle', source: 'c-traefik', target: 'c-dozzle', source_ip: '172.20.0.2', source_port: 48210, target_ip: '172.20.0.5', target_port: 8080, protocol: 'tcp', state: 'ESTABLISHED', is_external: false, network_name: 'proxy', count: 2 },
    { id: 'e-traefik-sidereal', source: 'c-traefik', target: 'c-sidereal', source_ip: '172.20.0.2', source_port: 49102, target_ip: '172.20.0.8', target_port: 5000, protocol: 'tcp', state: 'ESTABLISHED', is_external: false, network_name: 'proxy', count: 3 },
    { id: 'e-traefik-immich', source: 'c-traefik', target: 'c-immich', source_ip: '172.20.0.2', source_port: 51044, target_ip: '172.20.0.14', target_port: 2283, protocol: 'tcp', state: 'ESTABLISHED', is_external: false, network_name: 'proxy', count: 4 },
    { id: 'e-traefik-contrack', source: 'c-traefik', target: 'c-contrack', source_ip: '172.20.0.2', source_port: 52310, target_ip: '172.20.0.12', target_port: 8000, protocol: 'tcp', state: 'ESTABLISHED', is_external: false, network_name: 'proxy', count: 1 },
    { id: 'e-sidereal-db', source: 'c-sidereal', target: 'c-sidereal-db', source_ip: '172.21.0.3', source_port: 39200, target_ip: '172.21.0.2', target_port: 5432, protocol: 'tcp', state: 'ESTABLISHED', is_external: false, network_name: 'sidereal', count: 5 },
    { id: 'e-immich-pg', source: 'c-immich', target: 'c-immich-pg', source_ip: '172.22.0.4', source_port: 44112, target_ip: '172.22.0.2', target_port: 5432, protocol: 'tcp', state: 'ESTABLISHED', is_external: false, network_name: 'immich', count: 6 },
    { id: 'e-immich-redis', source: 'c-immich', target: 'c-immich-redis', source_ip: '172.22.0.4', source_port: 44201, target_ip: '172.22.0.3', target_port: 6379, protocol: 'tcp', state: 'ESTABLISHED', is_external: false, network_name: 'immich', count: 3 },
    { id: 'e-n8n-ntfy', source: 'c-n8n', target: 'c-ntfy', source_ip: '172.20.0.19', source_port: 41200, target_ip: '172.20.0.22', target_port: 80, protocol: 'tcp', state: 'ESTABLISHED', is_external: false, network_name: 'proxy', count: 1 },
    { id: 'e-watchtower-ntfy', source: 'c-watchtower', target: 'c-ntfy', source_ip: '172.20.0.25', source_port: 46710, target_ip: '172.20.0.22', target_port: 80, protocol: 'tcp', state: 'ESTABLISHED', is_external: false, network_name: 'proxy', count: 1 },
    { id: 'e-n8n-github', source: 'c-n8n', target: 'ext:140.82.121.6', source_ip: '172.20.0.19', source_port: 53412, target_ip: '140.82.121.6', target_port: 443, protocol: 'tcp', state: 'ESTABLISHED', is_external: true, target_hostname: 'api.github.com', count: 2 },
    { id: 'e-watchtower-docker', source: 'c-watchtower', target: 'ext:54.236.113.205', source_ip: '172.20.0.25', source_port: 58921, target_ip: '54.236.113.205', target_port: 443, protocol: 'tcp', state: 'ESTABLISHED', is_external: true, target_hostname: 'registry-1.docker.io', count: t % 3 !== 0 ? 1 : 2 },
    { id: 'e-traefik-dns', source: 'c-traefik', target: 'ext:192.168.178.1', source_ip: '172.20.0.2', source_port: 45120, target_ip: '192.168.178.1', target_port: 53, protocol: 'udp', state: 'ESTABLISHED', is_external: true, target_hostname: 'fritz.box', count: 1 },
  ];

  const external_nodes = [
    { id: 'ext:140.82.121.6', ip: '140.82.121.6', hostname: 'api.github.com', is_private: false, ports: [443], connection_count: 2 },
    { id: 'ext:54.236.113.205', ip: '54.236.113.205', hostname: 'registry-1.docker.io', is_private: false, ports: [443], connection_count: t % 3 !== 0 ? 1 : 2 },
    { id: 'ext:192.168.178.1', ip: '192.168.178.1', hostname: 'fritz.box', is_private: true, ports: [53], connection_count: 1 },
  ];

  if (t % 2 === 0) {
    edges.push({ id: 'e-n8n-openai', source: 'c-n8n', target: 'ext:104.18.7.192', source_ip: '172.20.0.19', source_port: 59102, target_ip: '104.18.7.192', target_port: 443, protocol: 'tcp', state: 'ESTABLISHED', is_external: true, target_hostname: 'api.openai.com', count: 1 });
    external_nodes.push({ id: 'ext:104.18.7.192', ip: '104.18.7.192', hostname: 'api.openai.com', is_private: false, ports: [443], connection_count: 1 });
  } else {
    edges.push({ id: 'e-immich-cf', source: 'c-immich', target: 'ext:1.1.1.1', source_ip: '172.20.0.14', source_port: 57011, target_ip: '1.1.1.1', target_port: 443, protocol: 'tcp', state: 'ESTABLISHED', is_external: true, target_hostname: 'one.one.one.one', count: 1 });
    external_nodes.push({ id: 'ext:1.1.1.1', ip: '1.1.1.1', hostname: 'one.one.one.one', is_private: false, ports: [443], connection_count: 1 });
  }

  const historicalEdges = [
    { id: 'hist-paperless-redis', source: 'c-paperless', target: 'c-immich-redis', source_ip: '172.20.0.31', source_port: 41982, target_ip: '172.22.0.3', target_port: 6379, protocol: 'tcp', state: 'TIME_WAIT', is_external: false, network_name: 'proxy', count: 1, is_active: false, first_seen: agoIso(120), last_seen: agoIso(35) },
    { id: 'hist-dozzle-traefik', source: 'c-dozzle', target: 'c-traefik', source_ip: '172.20.0.5', source_port: 51204, target_ip: '172.20.0.2', target_port: 8080, protocol: 'tcp', state: 'TIME_WAIT', is_external: false, network_name: 'proxy', count: 1, is_active: false, first_seen: agoIso(480), last_seen: agoIso(180) },
    { id: 'hist-immich-github', source: 'c-immich', target: 'ext:140.82.121.6', source_ip: '172.20.0.14', source_port: 54210, target_ip: '140.82.121.6', target_port: 443, protocol: 'tcp', state: 'TIME_WAIT', is_external: true, target_hostname: 'api.github.com', count: 1, is_active: false, first_seen: agoIso(900), last_seen: agoIso(720) },
    { id: 'hist-sidereal-openai', source: 'c-sidereal', target: 'ext:104.18.7.192', source_ip: '172.20.0.8', source_port: 55880, target_ip: '104.18.7.192', target_port: 443, protocol: 'tcp', state: 'TIME_WAIT', is_external: true, target_hostname: 'api.openai.com', count: 2, is_active: false, first_seen: agoIso(3200), last_seen: agoIso(2700) },
    { id: 'hist-watchtower-cf', source: 'c-watchtower', target: 'ext:1.1.1.1', source_ip: '172.20.0.25', source_port: 56122, target_ip: '1.1.1.1', target_port: 443, protocol: 'tcp', state: 'TIME_WAIT', is_external: true, target_hostname: 'one.one.one.one', count: 1, is_active: false, first_seen: agoIso(15000), last_seen: agoIso(14400) },
  ];

  for (const e of edges) {
    e.is_active = true;
    e.first_seen = nowIso;
    e.last_seen = nowIso;
  }
  for (const ext of external_nodes) {
    ext.is_active = true;
    ext.last_seen = nowIso;
  }

  const extIds = new Set(external_nodes.map((x) => x.id));
  if (!extIds.has('ext:104.18.7.192')) {
    external_nodes.push({ id: 'ext:104.18.7.192', ip: '104.18.7.192', hostname: 'api.openai.com', is_private: false, ports: [443], connection_count: 2, is_active: false, last_seen: agoIso(2700) });
  }
  if (!extIds.has('ext:1.1.1.1')) {
    external_nodes.push({ id: 'ext:1.1.1.1', ip: '1.1.1.1', hostname: 'one.one.one.one', is_private: false, ports: [443], connection_count: 1, is_active: false, last_seen: agoIso(14400) });
  }

  const activeIds = new Set();
  for (const e of edges) {
    activeIds.add(e.source);
    if (!e.is_external) activeIds.add(e.target);
  }

  const blocked_attempts = [
    {
      id: 'blk:c-sidereal-db->172.22.0.3:6379/tcp',
      source: 'c-sidereal-db',
      source_name: 'sidereal-db',
      source_networks: ['sidereal'],
      target_ip: '172.22.0.3',
      target_port: 6379,
      protocol: 'tcp',
      target_container_id: 'c-immich-redis',
      target_container_name: 'immich-redis',
      target_network: 'immich',
      target_hostname: null,
      reason: 'syn_timeout',
      count: 4,
      is_active: true,
      first_seen: agoIso(600),
      last_seen: agoIso(20),
    },
    {
      id: 'blk:c-immich-redis->1.1.1.1:443/tcp',
      source: 'c-immich-redis',
      source_name: 'immich-redis',
      source_networks: ['immich'],
      target_ip: '1.1.1.1',
      target_port: 443,
      protocol: 'tcp',
      target_container_id: null,
      target_container_name: null,
      target_network: null,
      target_hostname: 'one.one.one.one',
      reason: 'syn_timeout',
      count: 2,
      is_active: false,
      first_seen: agoIso(1800),
      last_seen: agoIso(900),
    },
  ];

  const blocked_counters = [
    {
      container_id: 'c-sidereal-db',
      container_name: 'sidereal-db',
      networks: ['sidereal'],
      no_route_count: 14,
      tcp_fail_count: 3,
      icmp_unreach_count: 0,
      first_seen: agoIso(7200),
      last_seen: agoIso(30),
    },
  ];

  return {
    timestamp: nowIso,
    mock_mode: true,
    summary: {
      total_containers: containers.length,
      active_containers: activeIds.size,
      total_networks: networks.length,
      internal_edges: edges.filter((e) => !e.is_external).length,
      external_edges: edges.filter((e) => e.is_external).length,
      external_targets: external_nodes.length,
      historical_edges: historicalEdges.length,
    },
    networks,
    containers,
    external_nodes,
    edges: [...edges, ...historicalEdges],
    blocked_attempts,
    blocked_counters,
  };
}

const server = http.createServer((req, res) => {
  if (req.url === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', mock_mode: true }));
    return;
  }
  if (req.url === '/api/topology') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(buildMockSnapshot()));
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({ server, path: '/ws/topology' });

wss.on('connection', (ws) => {
  ws.send(JSON.stringify(buildMockSnapshot()));
});

setInterval(() => {
  const payload = JSON.stringify(buildMockSnapshot());
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(payload);
    }
  }
}, 2000);

server.listen(8000, '127.0.0.1', () => {
  console.log('Mock ConTrack WS server listening on http://127.0.0.1:8000');
});
