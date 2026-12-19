import { useEffect, useMemo, useState } from 'react';
import { format, isToday } from 'date-fns';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { StatusChip } from '@/components/clinical/StatusChip';
import { useBillingWorklist, useTodayAppointments } from '@/hooks/useBilling';
import { getVisitPatient, minutesSince, patientDisplayName } from '@/lib/visitStatus';
import { cn } from '@/lib/utils';
import type { BillingWorklistRow, TodayAppointment } from '@/services/billingService';
import { appointmentDoctorName, appointmentName, scheduledAppointments, useInClinic } from './deskData';
import { formatLe, kindMeta, sexLetter } from './format';

import type { DeskTab } from './deskData';

interface DeskWorklistProps {
  tab: DeskTab;
  onTab: (tab: DeskTab) => void;
  selectedPatientId: string | null;
  onOpenBill: (row: BillingWorklistRow) => void;
  onCheckIn: (appointment: TodayAppointment) => void;
  onNewPatient: () => void;
  onStartVisit: () => void;
}

function owesSince(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return isToday(d) ? `Billed at ${format(d, 'HH:mm')}` : `Unpaid since ${format(d, 'd MMM')}`;
}

/** Left column: To pay / Arrivals / In clinic. */
export function DeskWorklist({ tab, onTab, selectedPatientId, onOpenBill, onCheckIn, onNewPatient, onStartVisit }: DeskWorklistProps) {
  const worklist = useBillingWorklist();
  const appointments = useTodayAppointments();
  const clinic = useInClinic();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // People held at the door for a consultation fee come first; everyone else keeps the server's oldest-first order.
  const toPay = [...(worklist.data ?? [])].sort((a, b) => Number(b.hasConsultationDue) - Number(a.hasConsultationDue));
  const arrivals = scheduledAppointments(appointments.data);

  const tabs: Array<{ key: DeskTab; label: string; count: number; help: string }> = [
    { key: 'pay', label: 'To pay', count: toPay.length, help: 'Patients with something to pay. Click a name to take the money.' },
    { key: 'arrivals', label: 'Booked', count: arrivals.length, help: 'Appointments for today. Check them in when they arrive.' },
    { key: 'clinic', label: 'In clinic', count: clinic.rows.length, help: 'Everyone in the clinic now, and where they are.' },
  ];
  const help = tabs.find((t) => t.key === tab)?.help;

  return (
    <section aria-label="Worklist" className="flex flex-col border-b bg-card md:h-full md:min-h-0 md:w-[340px] md:shrink-0 md:border-b-0 md:border-r">
      <div className="space-y-3 p-4 pb-2">
        <div className="grid grid-cols-2 gap-2">
          <Button className="h-11 gap-1.5" onClick={onNewPatient}>
            <Plus className="h-4 w-4" aria-hidden="true" /> New patient
          </Button>
          <Button variant="outline" className="h-11" onClick={onStartVisit}>Returning patient</Button>
        </div>
        <div role="tablist" aria-label="Worklist" className="flex gap-1 rounded-lg bg-muted p-1">
          {tabs.map(({ key, label, count }) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`desk-tab-${key}`}
              aria-selected={tab === key}
              aria-controls="desk-tabpanel"
              onClick={() => onTab(key)}
              className={cn(
                'flex h-10 flex-1 items-center justify-center gap-1 rounded-md text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                tab === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
              <span className={cn('text-xs tabular-nums', tab === key ? 'text-primary' : 'text-muted-foreground')}>{count}</span>
            </button>
          ))}
        </div>
        {help && <p className="px-1 text-xs text-muted-foreground">{help}</p>}
      </div>

      <div id="desk-tabpanel" role="tabpanel" aria-labelledby={`desk-tab-${tab}`} className="space-y-1 px-2 pb-4 md:min-h-0 md:flex-1 md:overflow-y-auto">
        {tab === 'pay' && (
          <>
            {worklist.isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="mx-1 h-24 rounded-lg" />)}
            {worklist.isError && (
              <EmptyState
                title="Bills could not load"
                description="Check the connection, then try again."
                action={<Button variant="outline" className="h-10" onClick={() => worklist.refetch()}>Try again</Button>}
              />
            )}
            {!worklist.isLoading && !worklist.isError && toPay.length === 0 && (
              <EmptyState title="Nobody needs to pay" description="New bills appear here as soon as a doctor orders something." />
            )}
            {toPay.map((row) => {
              const selected = row.patientId === selectedPatientId;
              const meta = [row.age != null ? `${row.age} y` : '', sexLetter(row.sex), row.patientCode].filter(Boolean).join(' · ');
              return (
                <button
                  key={row.patientId}
                  type="button"
                  onClick={() => onOpenBill(row)}
                  aria-current={selected ? 'true' : undefined}
                  className={cn(
                    'flex w-full flex-col gap-1.5 rounded-lg border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    selected ? 'border-primary/50 bg-accent' : 'border-transparent hover:bg-muted/60',
                  )}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium">{row.name}</span>
                      {meta && <span className="text-xs text-muted-foreground">{meta}</span>}
                    </span>
                    <span className="whitespace-nowrap text-sm font-semibold tabular-nums">
                      {row.totalDue > 0 ? formatLe(row.totalDue) : 'Price at dispense'}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {row.kinds.map((k) => {
                      const m = kindMeta(k);
                      return (
                        <Badge key={k} variant={m.tone} className="whitespace-nowrap">
                          {m.label}
                        </Badge>
                      );
                    })}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {[row.hasConsultationDue ? 'Must pay before seeing the nurse' : '', owesSince(row.oldestAt), row.insured ? 'Has insurance' : ''].filter(Boolean).join(' · ')}
                  </span>
                </button>
              );
            })}
          </>
        )}

        {tab === 'arrivals' && (
          <>
            {appointments.isLoading && [0, 1].map((i) => <Skeleton key={i} className="mx-1 h-16 rounded-lg" />)}
            {appointments.isError && (
              <EmptyState
                title="Appointments could not load"
                description="Check the connection, then try again."
                action={<Button variant="outline" className="h-10" onClick={() => appointments.refetch()}>Try again</Button>}
              />
            )}
            {!appointments.isLoading && !appointments.isError && arrivals.length === 0 && (
              <EmptyState title="No bookings left today" description="Patients booked for today appear here until they are checked in." />
            )}
            {arrivals.map((a) => {
              const doctor = appointmentDoctorName(a);
              const meta = [a.time, doctor ? `with ${doctor}` : '', a.reason].filter(Boolean).join(' · ');
              return (
                <div key={a._id} className="flex items-center gap-2 rounded-lg p-3 hover:bg-muted/60">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{appointmentName(a)}</span>
                    {meta && <span className="text-xs text-muted-foreground">{meta}</span>}
                  </span>
                  <Button size="sm" className="h-10" onClick={() => onCheckIn(a)} aria-label={`Check in ${appointmentName(a)}`}>
                    Check in
                  </Button>
                </div>
              );
            })}
          </>
        )}

        {tab === 'clinic' && (
          <>
            {clinic.isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="mx-1 h-16 rounded-lg" />)}
            {clinic.isError && (
              <EmptyState
                title="Could not load the clinic"
                description="Check the connection, then try again."
                action={<Button variant="outline" className="h-10" onClick={() => clinic.refetch()}>Try again</Button>}
              />
            )}
            {!clinic.isLoading && !clinic.isError && clinic.rows.length === 0 && (
              <EmptyState title="Nobody in the clinic" description="Patients show up here once their visit starts." />
            )}
            {clinic.rows.map((v) => {
              const doctor = typeof v.doctorId === 'object' ? v.doctorId?.fullName : '';
              const waited = minutesSince(v.updatedAt ?? v.createdAt, now);
              const meta = [doctor, waited ? `waiting ${waited}` : ''].filter(Boolean).join(' · ');
              return (
                <div key={String(v._id ?? v.id)} className="flex items-start gap-2 rounded-lg p-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{patientDisplayName(getVisitPatient(v))}</span>
                    {meta && <span className="text-xs tabular-nums text-muted-foreground">{meta}</span>}
                  </span>
                  <StatusChip status={v.status} />
                </div>
              );
            })}
          </>
        )}
      </div>
    </section>
  );
}
