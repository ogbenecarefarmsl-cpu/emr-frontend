import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';

/** YYYY-MM-DD in the device's local time zone. */
export function localDateString(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Complete a lab order (POST /orders/:id/complete). Idempotent on the server;
 * also syncs the visit. Replaces the old PATCH /orders/:id { status }.
 */
export async function completeLabOrder(orderId: string) {
  const response = await api.post(`/orders/${orderId}/complete`);
  return response.data;
}

export function useCompleteLabOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orderId: string) => completeLabOrder(orderId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['visits'] });
    },
  });
}

/** Today's lab orders (any status), for "completed today" and turnaround time. */
export function useTodayLabOrders() {
  return useQuery({
    queryKey: ['orders', 'today', 'lab'],
    queryFn: async () => {
      const response = await api.get('/orders', {
        params: { date: localDateString(), orderType: 'lab', limit: 500 },
      });
      const payload = response.data;
      return (Array.isArray(payload) ? payload : payload?.data || []) as any[];
    },
    staleTime: 60 * 1000,
  });
}

/**
 * Turnaround (minutes) for completed orders: sample collected -> completed.
 * Orders without a collection time are skipped (cannot be measured).
 */
export function computeLabTurnaround(orders: any[]): { completed: number; avgMinutes: number | null } {
  const completed = (orders || []).filter((o) => o?.status === 'completed');
  const measurable = completed.filter((o) => o.collectedAt && o.completedAt);
  if (measurable.length === 0) return { completed: completed.length, avgMinutes: null };
  const total = measurable.reduce((sum, o) => {
    const minutes = (new Date(o.completedAt).getTime() - new Date(o.collectedAt).getTime()) / 60000;
    return sum + Math.max(0, minutes);
  }, 0);
  return { completed: completed.length, avgMinutes: Math.round(total / measurable.length) };
}
