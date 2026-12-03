import { useEffect, useRef } from 'react';
import { useWebSocket } from '@/context/WebSocketContext';
import type { PresenceChangedEvent, ResultsReadyEvent } from '@/services/encounterService';

interface Handlers {
  onPresenceChanged?: (event: PresenceChangedEvent) => void;
  onResultsReady?: (event: ResultsReadyEvent) => void;
  onCriticalResult?: (event: Record<string, any>) => void;
}

/** Doctor-room socket events for the encounter workspace. Handlers can change every render. */
export function useEncounterSocket(handlers: Handlers) {
  const { socket } = useWebSocket();
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (!socket) return;
    const presence = (event: PresenceChangedEvent) => ref.current.onPresenceChanged?.(event);
    const results = (event: ResultsReadyEvent) => ref.current.onResultsReady?.(event);
    const critical = (event: Record<string, any>) => ref.current.onCriticalResult?.(event);
    socket.on('encounter:presence_changed', presence);
    socket.on('encounter:results_ready', results);
    socket.on('result:critical', critical);
    return () => {
      socket.off('encounter:presence_changed', presence);
      socket.off('encounter:results_ready', results);
      socket.off('result:critical', critical);
    };
  }, [socket]);
}
