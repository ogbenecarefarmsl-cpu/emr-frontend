import { useMutation, useQueryClient } from '@tanstack/react-query';
import { prescriptionService } from '@/services/prescriptionService';
import type { DoseTask } from './stationModel';

export const NOT_GIVEN_REASONS = ['Patient refused', 'Asleep or nil by mouth', 'Not in stock', 'Vomited dose', 'Doctor stopped it'];

export interface AdministerArgs {
  dose: DoseTask;
  given: boolean;
  reason?: string;
  overrideReason?: string;
}

/** POST /prescriptions/:id/administer for one item; invalidates the MAR worklist. Errors are returned to the caller. */
export function useAdministerDose() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ dose, given, reason, overrideReason }: AdministerArgs) =>
      prescriptionService.administer(dose.rxId, {
        medicationName: dose.item.medicationName || dose.medication,
        itemIndex: dose.itemIndex,
        dosage: String(dose.item.strengthPerDose || dose.item.dosage || '1 dose'),
        route: dose.item.route || 'oral',
        given,
        refused: !given || undefined,
        refusalReason: !given ? reason : undefined,
        override: overrideReason ? true : undefined,
        overrideReason: overrideReason || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['prescriptions', 'mar-worklist'] });
      qc.invalidateQueries({ queryKey: ['admissions'] });
    },
  });
}
