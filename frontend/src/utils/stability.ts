import type { ConnectionEdgeData } from '../types/topology';

export interface StabilityResult {
  stableEdges: ConnectionEdgeData[];
  topologyKey: string;
}

/**
 * Prevents short-lived/transient connections from reshuffling the graph layout.
 * New active edges render immediately, but only influence the automatic layout
 * once they have persisted for at least `minPersistenceMs` (default: 10s).
 */
export class LayoutStabilityTracker {
  private readonly minPersistenceMs: number;
  private readonly graceMs = 6000;
  private initialized = false;
  private seenSince = new Map<string, number>();
  private lastSeen = new Map<string, number>();

  constructor(minPersistenceMs = 10_000) {
    this.minPersistenceMs = minPersistenceMs;
  }

  reset(): void {
    this.initialized = false;
    this.seenSince.clear();
    this.lastSeen.clear();
  }

  update(
    visibleEdges: ConnectionEdgeData[],
    visibleNodeIds: string[],
    nowMs: number,
  ): StabilityResult {
    const activePairKeys = new Set<string>();
    for (const edge of visibleEdges) {
      if (!edge.is_active) continue;
      activePairKeys.add(`${edge.source}->${edge.target}`);
    }

    if (!this.initialized && visibleNodeIds.length > 0) {
      this.initialized = true;
      for (const key of activePairKeys) {
        this.seenSince.set(key, nowMs - this.minPersistenceMs);
        this.lastSeen.set(key, nowMs);
      }
    } else {
      for (const key of activePairKeys) {
        if (!this.seenSince.has(key)) {
          this.seenSince.set(key, nowMs);
        }
        this.lastSeen.set(key, nowMs);
      }
      for (const [key, last] of this.lastSeen.entries()) {
        if (!activePairKeys.has(key) && nowMs - last > this.graceMs) {
          this.seenSince.delete(key);
          this.lastSeen.delete(key);
        }
      }
    }

    const stableEdges = visibleEdges.filter((edge) => {
      if (!edge.is_active) return false;
      const key = `${edge.source}->${edge.target}`;
      const first = this.seenSince.get(key);
      return first !== undefined && nowMs - first >= this.minPersistenceMs;
    });

    const stablePairs = Array.from(
      new Set(stableEdges.map((e) => `${e.source}->${e.target}`)),
    ).sort();
    const sortedNodes = [...visibleNodeIds].sort();
    const topologyKey = `${sortedNodes.join(',')}||${stablePairs.join(',')}`;

    return { stableEdges, topologyKey };
  }
}
