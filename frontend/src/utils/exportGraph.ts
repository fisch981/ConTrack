import type { Edge, Node } from '@xyflow/react';
import type { ConnectionEdgeData } from '../types/topology';
import type { NetworkAuditResult } from './networkAudit';

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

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

export function exportTopologySvg(nodes: Node[], edges: Edge[]): void {
  if (nodes.length === 0) return;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const absPos = new Map<string, { x: number; y: number; w: number; h: number }>();

  for (const n of nodes) {
    const parent = n.parentId ? nodeMap.get(n.parentId) : undefined;
    const x = n.position.x + (parent ? parent.position.x : 0);
    const y = n.position.y + (parent ? parent.position.y : 0);
    const w =
      n.measured?.width ??
      (typeof n.style?.width === 'number'
        ? n.style.width
        : n.type === 'externalNode'
          ? 232
          : 248);
    const h =
      n.measured?.height ??
      (typeof n.style?.height === 'number'
        ? n.style.height
        : n.type === 'externalNode'
          ? 92
          : 122);
    absPos.set(n.id, { x, y, w, h });
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const box of absPos.values()) {
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.w);
    maxY = Math.max(maxY, box.y + box.h);
  }

  const pad = 40;
  const width = Math.max(400, Math.round(maxX - minX + pad * 2));
  const height = Math.max(300, Math.round(maxY - minY + pad * 2));
  const ox = -minX + pad;
  const oy = -minY + pad;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">`,
    `<rect width="100%" height="100%" fill="#06090f"/>`,
  ];

  // Groups first
  for (const n of nodes) {
    if (n.type !== 'networkGroup') continue;
    const box = absPos.get(n.id);
    if (!box) continue;
    const data = n.data as { name?: string; subtitle?: string };
    parts.push(
      `<rect x="${box.x + ox}" y="${box.y + oy}" width="${box.w}" height="${box.h}" rx="16" fill="#0b1220" fill-opacity="0.72" stroke="#1e293b" stroke-width="1.5"/>`,
      `<text x="${box.x + ox + 16}" y="${box.y + oy + 26}" fill="#e2e8f0" font-size="13" font-weight="700">${escapeXml(data.name ?? n.id)}</text>`,
    );
  }

  // Edges
  for (const e of edges) {
    const src = absPos.get(e.source);
    const dst = absPos.get(e.target);
    if (!src || !dst) continue;
    const x1 = src.x + ox + src.w / 2;
    const y1 = src.y + oy + src.h / 2;
    const x2 = dst.x + ox + dst.w / 2;
    const y2 = dst.y + oy + dst.h / 2;
    const edgeData = (e.data as { edge?: ConnectionEdgeData } | undefined)?.edge;
    const isExt = Boolean(edgeData?.is_external);
    const isActive = edgeData?.is_active !== false;
    const color = isActive
      ? isExt
        ? '#ff3e8a'
        : '#00f0ff'
      : isExt
        ? '#f59e0b'
        : '#818cf8';
    const dash = isActive ? '' : ' stroke-dasharray="5 4"';
    parts.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.6" stroke-opacity="0.75"${dash}/>`,
    );
  }

  // Nodes
  for (const n of nodes) {
    if (n.type === 'networkGroup') continue;
    const box = absPos.get(n.id);
    if (!box) continue;
    if (n.type === 'containerNode') {
      const c = (n.data as { container?: { name: string; image: string } }).container;
      parts.push(
        `<rect x="${box.x + ox}" y="${box.y + oy}" width="${box.w}" height="${box.h}" rx="12" fill="#0c1322" stroke="#334155" stroke-width="1.4"/>`,
        `<text x="${box.x + ox + 12}" y="${box.y + oy + 24}" fill="#f1f5f9" font-size="12" font-weight="700">${escapeXml(c?.name ?? n.id)}</text>`,
        `<text x="${box.x + ox + 12}" y="${box.y + oy + 44}" fill="#94a3b8" font-size="10">${escapeXml((c?.image ?? '').slice(0, 32))}</text>`,
      );
    } else if (n.type === 'externalNode') {
      const ext = (n.data as { external?: { hostname?: string | null; ip: string } }).external;
      parts.push(
        `<rect x="${box.x + ox}" y="${box.y + oy}" width="${box.w}" height="${box.h}" rx="12" fill="#150e1c" stroke="#ec4899" stroke-opacity="0.6" stroke-width="1.4"/>`,
        `<text x="${box.x + ox + 12}" y="${box.y + oy + 26}" fill="#f8fafc" font-size="12" font-weight="700">${escapeXml(ext?.hostname || ext?.ip || n.id)}</text>`,
        `<text x="${box.x + ox + 12}" y="${box.y + oy + 46}" fill="#94a3b8" font-size="10">${escapeXml(ext?.ip ?? '')}</text>`,
      );
    }
  }

  parts.push('</svg>');
  const dateTag = new Date().toISOString().slice(0, 10);
  downloadTextFile(
    `contrack-topology-${dateTag}.svg`,
    parts.join('\n'),
    'image/svg+xml;charset=utf-8',
  );
}
