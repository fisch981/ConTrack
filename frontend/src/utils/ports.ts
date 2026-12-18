const WELL_KNOWN_PORTS: Record<number, string> = {
  22: 'SSH',
  25: 'SMTP',
  53: 'DNS',
  80: 'HTTP',
  110: 'POP3',
  123: 'NTP',
  143: 'IMAP',
  443: 'HTTPS',
  465: 'SMTPS',
  587: 'SMTP',
  853: 'DoT',
  993: 'IMAPS',
  1883: 'MQTT',
  2283: 'Immich',
  3000: 'HTTP/App',
  3306: 'MySQL',
  4443: 'WebDAV',
  5000: 'HTTP/API',
  5353: 'mDNS',
  5432: 'PostgreSQL',
  5672: 'AMQP',
  5678: 'n8n',
  6379: 'Redis',
  8000: 'HTTP-Alt',
  8080: 'HTTP-Alt',
  8443: 'HTTPS-Alt',
  9000: 'Portainer',
  9090: 'Prometheus',
  25565: 'Minecraft',
  27017: 'MongoDB',
  51820: 'WireGuard',
};

export function getPortServiceName(protocol: string, port: number): string | null {
  const proto = protocol.toLowerCase();
  if (proto === 'udp' && port === 443) {
    return 'QUIC';
  }
  return WELL_KNOWN_PORTS[port] ?? null;
}
