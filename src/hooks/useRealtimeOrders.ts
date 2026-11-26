import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useWebSocket } from '../context/WebSocketContext';

/**
 * Page-scoped order cache listener.
 * Uses named handler references so unmounting a page never strips WebSocketContext's global listeners,
 * and avoids duplicate toasts since WebSocketContext handles role-targeted notifications.
 */
export function useRealtimeOrders() {
  const { socket, isConnected } = useWebSocket();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleOrderCreated = () => {
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
    };

    const handleOrderUpdated = (order: any) => {
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      if (order?._id) {
        queryClient.invalidateQueries({ queryKey: ['orders', order._id] });
      }
    };

    const handleOrderStatusChanged = ({ orderId }: { orderId?: string }) => {
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      if (orderId) {
        queryClient.invalidateQueries({ queryKey: ['orders', orderId] });
      }
    };

    socket.on('order:created', handleOrderCreated);
    socket.on('order:updated', handleOrderUpdated);
    socket.on('order:status_changed', handleOrderStatusChanged);

    return () => {
      socket.off('order:created', handleOrderCreated);
      socket.off('order:updated', handleOrderUpdated);
      socket.off('order:status_changed', handleOrderStatusChanged);
    };
  }, [socket, isConnected, queryClient]);
}
