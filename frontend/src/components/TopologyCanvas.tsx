import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MiniMap,
  ReactFlow,
  applyNodeChanges,
  useReactFlow,
  type CoordinateExtent,
  type Edge,
  type Node,
  type NodeChange,
  type XYPosition,
} from '@xyflow/react';
import { Crosshair, Filter, Layers, X } from 'lucide-react';
import type {
  FilterMode,
  GroupByMode,
  HistoryWindowSeconds,
  SelectedItem,
  TopologySnapshot,
} from '../types/topology';
import { exportTopologySvg } from '../utils/exportGraph';
import { collapseInternetTargets } from '../utils/groupInternet';
import { buildFlowGraph, createEmptyLayoutCache } from '../utils/layout';
import { LayoutStabilityTracker } from '../utils/stability';
import { ContainerNode } from './ContainerNode';
import { ExternalNode } from './ExternalNode';
import { InspectorPanel } from './InspectorPanel';
import { NetworkGroupNode } from './NetworkGroupNode';
import { TrafficEdge } from './TrafficEdge';

function ViewportShortcutController() {
  const { fitView } = useReactFlow();
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        fitView({ padding: 0.18, duration: 250 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fitView]);
  return null;
}

interface TopologyCanvasProps {
  snapshot: TopologySnapshot | null;
  filterMode: FilterMode;
  groupBy: GroupByMode;
  historyWindow: HistoryWindowSeconds;
  selectedPortProtos: Set<string>;
  searchQuery: string;
  groupInternet: boolean;
  layoutVersion: number;
  exportSvgTrigger?: number;
  focusSelection?: { ids: string[]; version: number } | null;
}

const nodeTypes = {
  networkGroup: NetworkGroupNode,
  containerNode: ContainerNode,
  externalNode: ExternalNode,
};

const edgeTypes = {
  trafficEdge: TrafficEdge,
};

export function TopologyCanvas({
  snapshot,
  filterMode,
  groupBy,
  historyWindow,
  selectedPortProtos,
  searchQuery,
  groupInternet,
  layoutVersion,
  exportSvgTrigger = 0,
  focusSelection,
}: TopologyCanvasProps) {
  const userDraggedPositions = useRef<Map<string, XYPosition>>(new Map());
  const stabilityTracker = useRef<LayoutStabilityTracker>(new LayoutStabilityTracker(10_000));
  const layoutCache = useRef(createEmptyLayoutCache());
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [isolateSelected, setIsolateSelected] = useState(true);
  const [focusSingleNode, setFocusSingleNode] = useState(false);
  const [touchMultiSelect, setTouchMultiSelect] = useState(false);

  const effectiveSnapshot = useMemo(
    () => (snapshot && groupInternet ? collapseInternetTargets(snapshot) : snapshot),
    [snapshot, groupInternet],
  );

  useEffect(() => {
    userDraggedPositions.current.clear();
    stabilityTracker.current.reset();
    layoutCache.current = createEmptyLayoutCache();
  }, [layoutVersion, filterMode, groupBy, selectedPortProtos, groupInternet]);

  useEffect(() => {
    if (!focusSelection || focusSelection.ids.length === 0) return;
    setSelectedEdgeId(null);
    setSelectedNodeIds(new Set(focusSelection.ids));
    setIsolateSelected(focusSelection.ids.length >= 2);
  }, [focusSelection]);

  useEffect(() => {
    if (selectedNodeIds.size !== 1) {
      setFocusSingleNode(false);
    }
  }, [selectedNodeIds]);

  useEffect(() => {
    if (exportSvgTrigger > 0) {
      exportTopologySvg(nodes, edges);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exportSvgTrigger]);

  useEffect(() => {
    if (!effectiveSnapshot) return;
    const graph = buildFlowGraph(
      effectiveSnapshot,
      filterMode,
      groupBy,
      historyWindow,
      selectedPortProtos,
      searchQuery,
      stabilityTracker.current,
      layoutCache.current,
      userDraggedPositions.current,
      selectedNodeIds,
      selectedEdgeId,
      isolateSelected,
      layoutVersion,
      focusSingleNode,
    );
    setNodes(graph.nodes);
    setEdges(graph.edges);
  }, [
    effectiveSnapshot,
    filterMode,
    groupBy,
    historyWindow,
    selectedPortProtos,
    searchQuery,
    layoutVersion,
    selectedNodeIds,
    selectedEdgeId,
    isolateSelected,
    focusSingleNode,
  ]);

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    setNodes((prev) => {
      const clampedChanges = changes.map((ch) => {
        if (ch.type === 'position' && ch.position) {
          const targetNode = prev.find((n) => n.id === ch.id);
          if (targetNode?.parentId) {
            return {
              ...ch,
              position: {
                x: Math.max(12, ch.position.x),
                y: Math.max(52, ch.position.y),
              },
            };
          }
        }
        return ch;
      });
      const next = applyNodeChanges(clampedChanges, prev);
      for (const ch of clampedChanges) {
        if (ch.type === 'position' && ch.position) {
          userDraggedPositions.current.set(ch.id, ch.position);
        }
      }
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedNodeIds(new Set());
    setSelectedEdgeId(null);
  }, []);

  // Show Inspector for single node or single edge selection
  const selectedItem: SelectedItem = useMemo(() => {
    if (!effectiveSnapshot) return null;
    if (selectedEdgeId) {
      const edge = effectiveSnapshot.edges.find((e) => e.id === selectedEdgeId);
      if (edge) return { kind: 'edge', edge };
    }
    if (selectedNodeIds.size === 1) {
      const singleId = Array.from(selectedNodeIds)[0];
      const container = effectiveSnapshot.containers.find((c) => c.id === singleId);
      if (container) return { kind: 'container', container };
      const ext = effectiveSnapshot.external_nodes.find((x) => x.id === singleId);
      if (ext) return { kind: 'external', external: ext };
    }
    return null;
  }, [selectedNodeIds, selectedEdgeId, effectiveSnapshot]);

  // Restrict panning (canvas & MiniMap) to a bounded margin around the topology
  const translateExtent = useMemo<CoordinateExtent | undefined>(() => {
    const topLevel = nodes.filter((n) => !n.parentId);
    if (topLevel.length === 0) return undefined;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of topLevel) {
      const w =
        n.measured?.width ??
        (typeof n.style?.width === 'number' ? n.style.width : 280);
      const h =
        n.measured?.height ??
        (typeof n.style?.height === 'number' ? n.style.height : 150);
      minX = Math.min(minX, n.position.x);
      minY = Math.min(minY, n.position.y);
      maxX = Math.max(maxX, n.position.x + w);
      maxY = Math.max(maxY, n.position.y + h);
    }
    const pad = 400;
    return [
      [minX - pad, minY - pad],
      [maxX + pad, maxY + pad],
    ];
  }, [nodes]);

  return (
    <div className="relative flex-1 overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        connectionMode={ConnectionMode.Loose}
        onNodesChange={onNodesChange}
        multiSelectionKeyCode={['Meta', 'Control', 'Shift']}
        onNodeClick={(evt, node) => {
          if (node.type === 'networkGroup') return;
          setSelectedEdgeId(null);
          if (touchMultiSelect || evt.ctrlKey || evt.metaKey || evt.shiftKey) {
            setSelectedNodeIds((prev) => {
              const next = new Set(prev);
              if (next.has(node.id)) {
                next.delete(node.id);
              } else {
                next.add(node.id);
              }
              if (next.size >= 2) setIsolateSelected(true);
              return next;
            });
          } else {
            setSelectedNodeIds(new Set([node.id]));
          }
        }}
        onNodeDoubleClick={(_evt, node) => {
          if (node.type === 'networkGroup') return;
          setSelectedEdgeId(null);
          setSelectedNodeIds(new Set([node.id]));
          setFocusSingleNode((prev) =>
            selectedNodeIds.size === 1 && selectedNodeIds.has(node.id) ? !prev : true,
          );
        }}
        onEdgeClick={(_evt, edge) => {
          setSelectedNodeIds(new Set());
          setSelectedEdgeId(edge.id);
        }}
        onPaneClick={clearSelection}
        fitView
        fitViewOptions={{ padding: 0.18 }}
        translateExtent={translateExtent}
        minZoom={0.2}
        maxZoom={1.8}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.2}
          color="#1e293b"
        />
        <Controls position="bottom-left" />
        <ViewportShortcutController />
        <MiniMap
          position="bottom-right"
          className="hidden md:block"
          pannable
          zoomable
          nodeColor={(n) => {
            if (n.type === 'externalNode') return '#ff3e8a';
            if (n.type === 'networkGroup') return '#1e293b';
            return '#00f0ff';
          }}
          maskColor="rgba(6, 9, 15, 0.75)"
        />
      </ReactFlow>

      {/* Mobile Touch Multi-Select Toggle */}
      <button
        type="button"
        onClick={() => setTouchMultiSelect((v) => !v)}
        aria-pressed={touchMultiSelect}
        aria-label="Mehrfachauswahl per Tippen"
        className={`absolute right-3 bottom-3 z-20 flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium shadow-lg backdrop-blur-md transition-colors md:hidden ${
          touchMultiSelect
            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
            : 'border-slate-700/80 bg-[#080d17]/90 text-slate-300'
        }`}
      >
        <Layers className="h-3.5 w-3.5 text-cyan-400" />
        <span>Mehrfach</span>
      </button>

      {/* Single-Node 1-Hop Focus Banner */}
      {focusSingleNode && selectedNodeIds.size === 1 && (
        <div className="absolute top-3 left-1/2 z-30 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-xl border border-cyan-500/50 bg-[#0b1424]/95 px-3 py-2 text-xs shadow-[0_10px_30px_rgba(0,240,255,0.2)] backdrop-blur-md sm:gap-3 sm:px-3.5">
          <span className="flex items-center gap-1.5 font-mono-tech font-semibold text-cyan-200">
            <Crosshair className="h-3.5 w-3.5 text-cyan-400" />
            1-Hop-Fokus aktiv
          </span>
          <button
            type="button"
            onClick={() => setFocusSingleNode(false)}
            className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/90 px-2 py-1 text-slate-300 transition-colors hover:border-cyan-500/50 hover:text-cyan-200"
          >
            <X className="h-3 w-3" />
            Alle anzeigen
          </button>
        </div>
      )}

      {/* Multi-Selection Isolation Banner */}
      {selectedNodeIds.size >= 2 && (
        <div className="absolute top-3 left-1/2 z-30 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-xl border border-cyan-500/50 bg-[#0b1424]/95 px-3 py-2 text-xs shadow-[0_10px_30px_rgba(0,240,255,0.2)] backdrop-blur-md sm:gap-3 sm:px-3.5">
          <span className="font-mono-tech font-semibold text-cyan-200">
            {selectedNodeIds.size} Elemente ausgewählt
          </span>
          <button
            type="button"
            onClick={() => setIsolateSelected((v) => !v)}
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition-colors ${
              isolateSelected
                ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white'
            }`}
          >
            <Filter className="h-3 w-3" />
            Nur Verbindungen dazwischen
          </button>
          <button
            type="button"
            onClick={clearSelection}
            className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/90 px-2 py-1 text-slate-300 transition-colors hover:border-rose-500/50 hover:text-rose-300"
          >
            <X className="h-3 w-3" />
            Auswahl aufheben
          </button>
        </div>
      )}

      {/* Legend */}
      <div className="pointer-events-none absolute bottom-3 left-14 z-20 hidden flex-wrap items-center gap-3.5 rounded-xl border border-slate-800/90 bg-[#080d17]/90 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur-sm sm:flex">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(0,240,255,0.8)]" />
          Aktiv Intern
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-full bg-pink-500 shadow-[0_0_8px_rgba(255,62,138,0.8)]" />
          Aktiv Extern
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dotted border-indigo-400" />
          Historisch Intern
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dotted border-amber-400" />
          Historisch Extern
        </span>
        <span className="border-l border-slate-700 pl-3 text-[10px] text-slate-400">
          Ctrl/Shift+Klick: Mehrfach • Doppelklick: 1-Hop • / Suche • Space Pause • F Fit
        </span>
      </div>

      {/* Empty state while connecting */}
      {!snapshot && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-xl border border-cyan-500/30 bg-[#0d1320]/90 px-5 py-3 text-sm text-cyan-200 shadow-lg">
            Verbinde mit ConTrack WebSocket (/ws/topology)...
          </div>
        </div>
      )}

      <InspectorPanel
        selected={selectedItem}
        snapshot={effectiveSnapshot}
        focusSingleNode={focusSingleNode}
        onToggleFocusSingleNode={() => setFocusSingleNode((v) => !v)}
        onClose={clearSelection}
        onSelectContainer={(id) => {
          setSelectedEdgeId(null);
          setSelectedNodeIds(new Set([id]));
        }}
        onSelectEdge={(id) => {
          setSelectedNodeIds(new Set());
          setSelectedEdgeId(id);
        }}
      />
    </div>
  );
}
