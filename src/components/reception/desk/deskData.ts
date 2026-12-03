import { useMemo } from 'react';
import { useReceptionDashboard } from '@/hooks/useVisits';
import type { TodayAppointment } from '@/services/billingService';

export type DeskTab = 'pay' | 'arrivals' | 'clinic';

type AnyVisit = Record<string, any>;

/** Everyone in the clinic right now, from the reception snapshot (read-only). */
export function useInClinic() {
  const query = useReceptionDashboard();
  const rows = useMemo(() => {
    const d = query.data as Record<string, AnyVisit[]> | undefined;
    if (!d) return [] as AnyVisit[];
    const seen = new Set<string>();
    const out: AnyVisit[] = [];
    for (const list of [d.pendingConsultationPayments, d.awaitingTriage, d.doctorQueue, d.pendingLabPayments, d.pendingPharmacyPayments]) {
      for (const v of list ?? []) {
        const id = String(v?._id ?? v?.id ?? '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push(v);
      }
    }
    return out;
  }, [query.data]);
  return { ...query, rows };
}

export function scheduledAppointments(list: TodayAppointment[] | undefined) {
  return (list ?? []).filter((a) => a.status === 'scheduled');
}

function apptPatient(a: TodayAppointment) {
  return a.patientId && typeof a.patientId === 'object' ? a.patientId : null;
}

export function appointmentName(a: TodayAppointment) {
  const p = apptPatient(a);
  return [p?.firstName, p?.lastName].filter(Boolean).join(' ') || 'Patient';
}

export function appointmentDoctorName(a: TodayAppointment) {
  return a.doctorId && typeof a.doctorId === 'object' ? a.doctorId.fullName ?? '' : '';
}

