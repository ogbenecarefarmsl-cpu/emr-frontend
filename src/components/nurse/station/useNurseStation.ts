import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAwaitingTriage, useDoctorQueue } from '@/hooks/useVisits';
import { useAdmissionsDashboard } from '@/hooks/useAdmissions';
import { useDoctors } from '@/hooks/useDoctors';
import { prescriptionService } from '@/services/prescriptionService';
import {
  bedsFrom,
  currentShift,
  doseTasksFrom,
  dueEntriesFrom,
  idOf,
  scoreOf,
  sortTriage,
  type AnyRec,
} from './stationModel';

export interface DoctorLoad {
  id: string;
  name: string;
  room: string;
  waiting: number;
}

/** All nurse station data from the existing endpoints, with live refresh (same keys as the classic screen). */
export function useNurseStation() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const triageQuery = useAwaitingTriage();
  const admissionsQuery = useAdmissionsDashboard(false);
  const marQuery = useQuery({
    queryKey: ['prescriptions', 'mar-worklist'],
    queryFn: () => prescriptionService.getMarWorklist(),
    refetchInterval: 15_000,
    staleTime: 10_000,
  });
  const doctorsQuery = useDoctors();
  const doctorQueueQuery = useDoctorQueue();

  const shift = useMemo(() => currentShift(now), [now]);

  const triage = useMemo(() => sortTriage(Array.isArray(triageQuery.data) ? triageQuery.data : []), [triageQuery.data]);
  const doses = useMemo(() => doseTasksFrom(Array.isArray(marQuery.data) ? marQuery.data : [], now), [marQuery.data, now]);
  const beds = useMemo(
    () => bedsFrom((admissionsQuery.data as AnyRec | undefined)?.activeAdmissions ?? [], doses, now, shift.start),
    [admissionsQuery.data, doses, now, shift.start],
  );
  const due = useMemo(() => dueEntriesFrom(beds, doses, now), [beds, doses, now]);

  const doctors: DoctorLoad[] = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const v of (Array.isArray(doctorQueueQuery.data) ? doctorQueueQuery.data : []) as AnyRec[]) {
      const id = idOf(v.doctorId);
      if (id) counts[id] = (counts[id] ?? 0) + 1;
    }
    return ((Array.isArray(doctorsQuery.data) ? doctorsQuery.data : []) as AnyRec[])
      .filter((d) => d.isActive !== false)
      .map((d) => ({
        id: idOf(d),
        name: d.fullName || 'Doctor',
        room: [d.department, d.specialty].filter(Boolean).join(' · '),
        waiting: counts[idOf(d)] ?? 0,
      }))
      .sort((a, b) => a.waiting - b.waiting || a.name.localeCompare(b.name));
  }, [doctorsQuery.data, doctorQueueQuery.data]);

  const overdue = due.filter((d) => d.dueAt < now);
  const nextHour = due.filter((d) => d.dueAt >= now && d.dueAt - now <= 60 * 60 * 1000);
  const highBeds = beds.filter((b) => scoreOf(b) >= 5);

  return {
    now,
    shift,
    triage,
    doses,
    beds,
    due,
    doctors,
    overdue,
    nextHour,
    highBeds,
    loading: {
      triage: triageQuery.isLoading,
      due: marQuery.isLoading || admissionsQuery.isLoading,
      beds: admissionsQuery.isLoading,
      doctors: doctorsQuery.isLoading,
    },
    errors: {
      triage: triageQuery.isError,
      due: marQuery.isError || admissionsQuery.isError,
      beds: admissionsQuery.isError,
      doctors: doctorsQuery.isError,
    },
    refetchDoctors: () => {
      void doctorsQuery.refetch();
      void doctorQueueQuery.refetch();
    },
    refetch: () => {
      void triageQuery.refetch();
      void admissionsQuery.refetch();
      void marQuery.refetch();
    },
  };
}

export type NurseStation = ReturnType<typeof useNurseStation>;
