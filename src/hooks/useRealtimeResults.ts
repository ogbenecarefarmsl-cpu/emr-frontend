import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useWebSocket } from '../context/WebSocketContext';

/**
 * Page-scoped lab/RDT result cache listener.
 * Uses named handler references so unmounting never removes global WebSocketContext listeners.
 */
export function useRealtimeResults() {
  const { socket, isConnected } = useWebSocket();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleResultSync = () => {
      queryClient.invalidateQueries({ queryKey: ['results'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
    };

    socket.on('result:created', handleResultSync);
    socket.on('result:critical', handleResultSync);
    socket.on('result:verified', handleResultSync);
    socket.on('visit:results_ready', handleResultSync);
    socket.on('visit:rapid_test_result_added', handleResultSync);

    return () => {
      socket.off('result:created', handleResultSync);
      socket.off('result:critical', handleResultSync);
      socket.off('result:verified', handleResultSync);
      socket.off('visit:results_ready', handleResultSync);
      socket.off('visit:rapid_test_result_added', handleResultSync);
    };
  }, [socket, isConnected, queryClient]);
}
