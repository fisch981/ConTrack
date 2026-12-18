import { useEffect, useRef, useState } from 'react';
import { IpAliasesModal } from './components/IpAliasesModal';
import { NetworkAuditModal } from './components/NetworkAuditModal';
import { TopBar } from './components/TopBar';
import { TopologyCanvas } from './components/TopologyCanvas';
import { useTopologySocket } from './hooks/useTopologySocket';
import type {
  FilterMode,
  GroupByMode,
  HistoryWindowSeconds,
} from './types/topology';
import { readStoredJson, writeStoredJson } from './utils/format';

export function App() {
  const [paused, setPaused] = useState(false);
  const [filterMode, setFilterMode] = useState<FilterMode>(() =>
    readStoredJson<FilterMode>(
      'contrack.v1.filterMode',
      'all',
      (v): v is FilterMode =>
        v === 'all' || v === 'active' || v === 'internal' || v === 'external',
      'dockernet.v1.filterMode',
    ),
  );
  const [groupBy, setGroupBy] = useState<GroupByMode>(() =>
    readStoredJson<GroupByMode>(
      'contrack.v1.groupBy',
      'stack',
      (v): v is GroupByMode =>
        v === 'network' || v === 'stack' || v === 'image' || v === 'none',
      'dockernet.v1.groupBy',
    ),
  );
  const [historyWindow, setHistoryWindow] = useState<HistoryWindowSeconds>(() =>
    readStoredJson<HistoryWindowSeconds>(
      'contrack.v1.historyWindow',
      300,
      (v): v is HistoryWindowSeconds =>
        typeof v === 'number' &&
        [0, 60, 300, 900, 3600, 21600, 86400, 259200, 604800].includes(v),
      'dockernet.v1.historyWindow',
    ),
  );
  const [selectedPortProtos, setSelectedPortProtos] = useState<Set<string>>(
    () => new Set(),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [groupInternet, setGroupInternet] = useState(() =>
    readStoredJson<boolean>(
      'contrack.v1.groupInternet',
      false,
      (v): v is boolean => typeof v === 'boolean',
      'dockernet.v1.groupInternet',
    ),
  );
  const [layoutVersion, setLayoutVersion] = useState(0);
  const [auditOpen, setAuditOpen] = useState(false);
  const [aliasesOpen, setAliasesOpen] = useState(false);
  const [focusSelection, setFocusSelection] = useState<{
    ids: string[];
    version: number;
  } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    writeStoredJson('contrack.v1.filterMode', filterMode);
  }, [filterMode]);

  useEffect(() => {
    writeStoredJson('contrack.v1.groupBy', groupBy);
  }, [groupBy]);

  useEffect(() => {
    writeStoredJson('contrack.v1.historyWindow', historyWindow);
  }, [historyWindow]);

  useEffect(() => {
    writeStoredJson('contrack.v1.groupInternet', groupInternet);
  }, [groupInternet]);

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
      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (
        (e.key === 'a' || e.key === 'A') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        setAuditOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const { snapshot, connectionState, lastUpdated } = useTopologySocket(paused);

  return (
    <div className="flex h-screen h-[100dvh] w-screen flex-col overflow-hidden bg-[#06090f] text-slate-100">
      <TopBar
        snapshot={snapshot}
        connectionState={connectionState}
        lastUpdated={lastUpdated}
        filterMode={filterMode}
        onFilterChange={setFilterMode}
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
        historyWindow={historyWindow}
        onHistoryWindowChange={setHistoryWindow}
        selectedPortProtos={selectedPortProtos}
        onSelectedPortProtosChange={setSelectedPortProtos}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        groupInternet={groupInternet}
        onToggleGroupInternet={() => setGroupInternet((v) => !v)}
        paused={paused}
        onTogglePause={() => setPaused((p) => !p)}
        onResetLayout={() => setLayoutVersion((v) => v + 1)}
        onOpenAudit={() => setAuditOpen(true)}
        onOpenAliases={() => setAliasesOpen(true)}
        searchInputRef={searchInputRef}
      />
      <TopologyCanvas
        snapshot={snapshot}
        filterMode={filterMode}
        groupBy={groupBy}
        historyWindow={historyWindow}
        selectedPortProtos={selectedPortProtos}
        searchQuery={searchQuery}
        groupInternet={groupInternet}
        layoutVersion={layoutVersion}
        focusSelection={focusSelection}
      />
      <IpAliasesModal
        open={aliasesOpen}
        onClose={() => setAliasesOpen(false)}
      />
      <NetworkAuditModal
        open={auditOpen}
        snapshot={snapshot}
        onClose={() => setAuditOpen(false)}
        onShowInGraph={(ids) => {
          setAuditOpen(false);
          setGroupBy('network');
          setFocusSelection((prev) => ({
            ids,
            version: (prev?.version ?? 0) + 1,
          }));
        }}
      />
    </div>
  );
}

export default App;
