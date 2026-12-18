import { useEffect, useRef, useState } from 'react';
import type { TopologySnapshot } from '../types/topology';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting';

export function useTopologySocket(paused: boolean) {
  const [snapshot, setSnapshot] = useState<TopologySnapshot | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [lastUpdated, setLastUpdated] = useState<string>('');
  const pausedRef = useRef(paused);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closedByEffect = false;
    let backoffMs = 1000;

    const connect = () => {
      if (closedByEffect) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws/topology`;

      ws = new WebSocket(url);

      ws.onopen = () => {
        backoffMs = 1000;
        setConnectionState('live');
      };

      ws.onmessage = (event) => {
        if (pausedRef.current || document.hidden) return;
        try {
          const data = JSON.parse(event.data) as TopologySnapshot;
          setSnapshot(data);
          setLastUpdated(new Date().toLocaleTimeString('de-DE'));
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (closedByEffect) return;
        setConnectionState('reconnecting');
        reconnectTimer = window.setTimeout(connect, backoffMs);
        backoffMs = Math.min(5000, Math.round(backoffMs * 1.5));
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  return { snapshot, connectionState, lastUpdated };
}
