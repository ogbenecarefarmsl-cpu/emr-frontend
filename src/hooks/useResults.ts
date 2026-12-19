import api, { resultsAPI } from '@/services/api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

interface Result {
  id: string;
  _id?: string;
  orderId: string;
  orderTestId?: string;
  testCode: string;
  testName: string;
  value: string;
  unit?: string;
  referenceRange?: string;
  reference_range?: string;
  flag?: 'normal' | 'high' | 'low' | 'critical_high' | 'critical_low';
  status: 'preliminary' | 'verified' | 'amended';
  enteredBy?: string;
  verifiedBy?: string;
  orders?: any;
  test_code?: string;
  test_name?: string;
  resulted_at?: string;
  createdAt: string;
  updatedAt: string;
}

interface ResultCreate {
  orderId: string;
  orderTestId?: string;
  testCode: string;
  testName: string;
  value: string;
  unit?: string;
  referenceRange?: string;
  flag?: 'normal' | 'high' | 'low' | 'critical_high' | 'critical_low';
}

interface ResultUpdate {
  value?: string;
  unit?: string;
  referenceRange?: string;
  flag?: 'normal' | 'high' | 'low' | 'critical_high' | 'critical_low';
  status?: 'preliminary' | 'verified' | 'amended';
}

export function useResults(orderId?: string) {
  return useQuery({
    queryKey: ['results', orderId],
    queryFn: async () => {
      const params: any = { limit: 1000 }; // Get all results for the order (no pagination)
      if (orderId) params.orderId = orderId;
      return await resultsAPI.getAll(params);
    },
    staleTime: 30 * 1000, // 30 seconds
    enabled: !!orderId, // Only fetch when orderId is provided
  });
}

export interface ResultWorklist {
  results: any[];
  total: number;
}

/** Large enough to show the whole queue; counts always come from `total`. */
const WORKLIST_LIMIT = 500;

async function fetchWorklist(path: string): Promise<ResultWorklist> {
  const response = await api.get(path, { params: { limit: WORKLIST_LIMIT } });
  const payload = response.data;
  if (Array.isArray(payload)) return { results: payload, total: payload.length };
  const results = Array.isArray(payload?.results)
    ? payload.results
    : Array.isArray(payload?.data)
    ? payload.data
    : [];
  return { results, total: typeof payload?.total === 'number' ? payload.total : results.length };
}

/** Unverified critical (panic) results. */
export function useCriticalResults() {
  return useQuery({
    queryKey: ['results', 'critical'],
    queryFn: () => fetchWorklist('/results/critical'),
    staleTime: 30 * 1000,
  });
}

/** Results waiting for verification (preliminary, or amended and not re-verified). */
export function usePendingVerificationResults() {
  return useQuery({
    queryKey: ['results', 'pending_verification'],
    queryFn: () => fetchWorklist('/results/pending-verification'),
    staleTime: 30 * 1000,
  });
}

export function useCreateResult() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (result: ResultCreate) => {
      return await resultsAPI.create({
        ...result,
        orderTestId: result.orderTestId,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['results'] });
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
    },
  });
}

export function useCreateBulkResults() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (results: ResultCreate[]) => {
      return await resultsAPI.createBulk(results);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['results'] });
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
    },
  });
}

export function useVerifyResult() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (payload: string | { id: string; notes?: string }) => {
      const id = typeof payload === 'string' ? payload : payload.id;
      const notes = typeof payload === 'string' ? undefined : payload.notes?.trim();
      // The backend completes the order and releases the visit when the last
      // result on the order is verified.
      const response = await api.post(`/results/${id}/verify`, notes ? { notes } : {});
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['results'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['visits'] });
    },
  });
}

export function useUpdateResult() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: ResultUpdate }) => {
      return await resultsAPI.update(id, updates);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['results'] });
    },
  });
}

export function useDeleteResult() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      return await resultsAPI.delete(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['results'] });
    },
  });
}

export function useAmendResult() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, newValue, reason }: { id: string; newValue: string; reason: string }) => {
      return await resultsAPI.amend(id, newValue, reason);
    },
    onSuccess: () => {
      // Amended results go back into the verification queue
      queryClient.invalidateQueries({ queryKey: ['results'] });
    },
  });
}