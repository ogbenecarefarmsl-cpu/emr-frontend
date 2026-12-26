import { useQuery, useQueryClient } from '@tanstack/react-query';
import { careTaskService } from '@/services/careTaskService';

/** Open nurse instructions and unfinished procedures for the branch. */
export function useNurseTasks() {
  return useQuery({
    queryKey: ['care-tasks', 'worklist'],
    queryFn: careTaskService.worklist,
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
}

export function useVisitInstructions(visitId?: string) {
  return useQuery({
    queryKey: ['care-tasks', 'visit', visitId],
    queryFn: () => careTaskService.instructionsForVisit(visitId!),
    enabled: !!visitId,
    staleTime: 10_000,
  });
}

/** Refresh every list a procedure or nurse instruction shows up in. */
export function useRefreshCareTasks() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ['care-tasks', 'orders', 'patient-chart', 'billing']) queryClient.invalidateQueries({ queryKey: [key] });
  };
}
