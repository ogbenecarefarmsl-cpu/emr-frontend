import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  billingService,
  type CheckoutRequest,
  type CountedAmounts,
  type NewPatientInput,
  type NewVisitInput,
} from '@/services/billingService';

export const billingKeys = {
  worklist: ['billing', 'worklist'] as const,
  bill: (patientId: string) => ['billing', 'patient', patientId] as const,
  till: ['tills', 'current'] as const,
  doctorsLoad: ['doctors', 'load'] as const,
  appointmentsToday: ['appointments', 'today', 'desk'] as const,
};

export function useBillingWorklist() {
  return useQuery({
    queryKey: billingKeys.worklist,
    queryFn: billingService.getWorklist,
    staleTime: 10_000,
    refetchInterval: 30_000,
  });
}

export function usePatientBill(patientId: string | null) {
  return useQuery({
    queryKey: billingKeys.bill(patientId ?? ''),
    queryFn: () => billingService.getPatientBill(patientId as string),
    enabled: !!patientId,
    staleTime: 5_000,
  });
}

/** One checkout. The caller owns the idempotency key so a retry of the same attempt reuses it. */
export function useCheckout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CheckoutRequest) => billingService.checkout(body),
    onSuccess: (_result, body) => {
      queryClient.invalidateQueries({ queryKey: billingKeys.worklist });
      queryClient.invalidateQueries({ queryKey: billingKeys.bill(body.patientId) });
      queryClient.invalidateQueries({ queryKey: billingKeys.till });
      queryClient.invalidateQueries({ queryKey: ['reception-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['visits'], exact: false });
    },
  });
}

export function useCurrentTill() {
  return useQuery({
    queryKey: billingKeys.till,
    queryFn: billingService.getCurrentTill,
    staleTime: 15_000,
    refetchInterval: 60_000,
  });
}

export function useOpenTill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (openingFloat: number) => billingService.openTill(openingFloat),
    onSuccess: (till) => queryClient.setQueryData(billingKeys.till, till),
  });
}

export function useCloseTill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, counted, note }: { id: string; counted: CountedAmounts; note?: string }) =>
      billingService.closeTill(id, counted, note),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: billingKeys.till }),
  });
}

export function useDoctorsLoad() {
  return useQuery({
    queryKey: billingKeys.doctorsLoad,
    queryFn: billingService.getDoctorsLoad,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

export function useTodayAppointments() {
  return useQuery({
    queryKey: billingKeys.appointmentsToday,
    queryFn: billingService.getTodayAppointments,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

/** Register (optional) + start visit, using the existing patient and visit endpoints. */
export function useStartVisit() {
  const queryClient = useQueryClient();
  return useMutation({
    // Never auto-retry: each attempt creates a patient record. The form reuses the saved record on a manual retry.
    retry: false,
    mutationFn: async ({
      newPatient,
      patientId,
      visit,
      appointmentId,
    }: {
      newPatient?: NewPatientInput;
      patientId?: string;
      visit: Omit<NewVisitInput, 'patientId'>;
      appointmentId?: string;
    }) => {
      let id = patientId;
      let patientCode: string | undefined;
      if (newPatient) {
        const created = await billingService.createPatient(newPatient);
        id = String(created._id ?? created.id ?? '');
        patientCode = created.patientId;
      }
      if (!id) throw new Error('No patient selected');
      let createdVisit: Record<string, unknown>;
      try {
        createdVisit = await billingService.createVisit({ ...visit, patientId: id });
      } catch (err) {
        // The patient is already saved: tell the form, so a retry reuses the record instead of making a duplicate.
        if (newPatient && err && typeof err === 'object') {
          Object.assign(err, { savedPatient: { id, code: patientCode, name: `${newPatient.firstName} ${newPatient.lastName}` } });
        }
        throw err;
      }
      let checkInFailed = false;
      if (appointmentId) {
        try {
          await billingService.checkInAppointment(appointmentId);
        } catch {
          checkInFailed = true;
        }
      }
      return { patientId: id, patientCode, visit: createdVisit, checkInFailed };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      queryClient.invalidateQueries({ queryKey: ['visits'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['reception-dashboard'] });
      queryClient.invalidateQueries({ queryKey: billingKeys.worklist });
      queryClient.invalidateQueries({ queryKey: billingKeys.doctorsLoad });
      queryClient.invalidateQueries({ queryKey: billingKeys.appointmentsToday });
    },
  });
}
