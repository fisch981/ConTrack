import type { NetworkAuditResult } from './networkAudit';

function escapeCsv(value: string | number | boolean): string {
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportAuditJson(
  audit: NetworkAuditResult,
  windowLabel: string,
): void {
  const dateTag = new Date().toISOString().slice(0, 10);
  const payload = {
    exported_at: new Date().toISOString(),
    window: windowLabel,
    reports: audit.reports,
    pairs: audit.pairs,
    blocked_attempts: audit.blockedAttempts,
    blocked_counters: audit.blockedCounters,
    new_external_edges_24h: audit.newExternalEdges,
  };
  downloadTextFile(
    `contrack-audit-${dateTag}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8',
  );
}

export function exportAuditCsv(audit: NetworkAuditResult): void {
  const dateTag = new Date().toISOString().slice(0, 10);
  const lines: string[] = [
    [
      'Netzwerk',
      'Treiber',
      'Subnetz',
      'Status',
      'Internal',
      'Container_Gesamt',
      'Exklusive_Container',
      'Bridge_Container',
      'Blockierte_Vorfaelle',
      'Begruendung',
    ].join(','),
  ];

  for (const r of audit.reports) {
    lines.push(
      [
        escapeCsv(r.network.name),
        escapeCsv(r.network.driver),
        escapeCsv(r.network.subnet),
        escapeCsv(r.status),
        escapeCsv(r.network.internal),
        escapeCsv(r.totalContainers),
        escapeCsv(r.exclusiveContainers.map((c) => c.name).join(' ')),
        escapeCsv(r.bridgeContainers.map((c) => c.name).join(' ')),
        escapeCsv(r.totalBlockedEvents),
        escapeCsv(r.reason),
      ].join(','),
    );
  }

  downloadTextFile(
    `contrack-audit-${dateTag}.csv`,
    lines.join('\n'),
    'text/csv;charset=utf-8',
  );
}
