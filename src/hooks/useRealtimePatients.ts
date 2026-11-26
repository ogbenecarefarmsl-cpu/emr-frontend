import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useWebSocket } from '../context/WebSocketContext';

/**
 * Page-scoped patient cache listener using named handler cleanup.
 */
export function useRealtimePatients() {
  const { socket, isConnected } = useWebSocket();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!socket || !isConnected) return;

    const handlePatientCreated = () => {
      queryClient.invalidateQueries({ queryKey: ['patients'], exact: false });
    };

    socket.on('patient:created', handlePatientCreated);

    return () => {
      socket.off('patient:created', handlePatientCreated);
    };
  }, [socket, isConnected, queryClient]);
}
