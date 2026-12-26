import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ListRow, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { useBillingWorklist, useCurrentTill, useDoctorsLoad, useTodayAppointments } from '@/hooks/useBilling';
import { doctorLoadMeta, formatLe } from './format';
import { scheduledAppointments, type DeskTab } from './deskData';
import { collectedThisShift } from './TillButton';

interface DeskHomeProps {
  onTab: (tab: DeskTab) => void;
  /** Opens the shift panel in the top bar (a "till" in the code) */
  onOpenTill: () => void;
}

const STEPS = [
  { title: 'Register or find the patient', text: 'New patient for first-timers. Returning patient for anyone with a patient number.' },
  { title: 'Take the consultation fee', text: 'Once paid, the patient goes to the nurse for vitals. The nurse sends them to a doctor. Insured patients skip the fee.' },
  { title: 'Take payment for tests, procedures and medicines', text: 'When the doctor orders them, the patient appears under To pay again.' },
];

/** Workspace start screen: what is waiting, how the desk works, and which doctor is free. */
export function DeskHome({ onTab, onOpenTill }: DeskHomeProps) {
  const worklist = useBillingWorklist();
  const appointments = useTodayAppointments();
  const shift = useCurrentTill();
  const doctors = useDoctorsLoad();

  const toPay = worklist.data ?? [];
  const owed = toPay.reduce((sum, r) => sum + (Number(r.totalDue) || 0), 0);
  const booked = scheduledAppointments(appointments.data).length;

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Front desk</h1>
          <p className="text-sm text-muted-foreground">Choose a patient on the left, or register someone new.</p>
        </div>
        <span className="text-sm text-muted-foreground">{format(new Date(), 'EEEE d MMMM')}</span>
      </div>

      <StatGrid className="md:grid-cols-3 xl:grid-cols-3">
        <StatTile
          label="Waiting to pay"
          value={worklist.isLoading ? '…' : toPay.length}
          hint={toPay.length > 0 ? `${formatLe(owed)} in total` : 'Nobody right now'}
          tone={toPay.length > 0 ? 'warning' : 'default'}
          onClick={() => onTab('pay')}
        />
        <StatTile
          label="Booked for today"
          value={appointments.isLoading ? '…' : booked}
          hint={booked > 0 ? 'Not checked in yet' : 'All checked in'}
          onClick={() => onTab('arrivals')}
        />
        <StatTile
          label="Collected this shift"
          value={shift.isLoading ? '…' : shift.data ? formatLe(collectedThisShift(shift.data)) : formatLe(0)}
          hint={
            shift.data
              ? [
                  `Since ${format(new Date(shift.data.openedAt), 'HH:mm')} · ${shift.data.receiptCount} receipts`,
                  shift.data.openingFloat > 0 ? `plus ${formatLe(shift.data.openingFloat)} float` : '',
                  shift.data.expected.wallet > 0 ? `${formatLe(shift.data.expected.wallet)} from wallets` : '',
                ].filter(Boolean).join(' · ')
              : 'Starts with your first payment'
          }
          onClick={onOpenTill}
        />
      </StatGrid>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="How the front desk works">
          <ol className="space-y-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{s.title}</span>
                  <span className="block text-xs text-muted-foreground">{s.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel title="Doctors on duty" description="How busy each doctor is. The nurse assigns the doctor at triage." flush>
          {doctors.isLoading && (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}
            </div>
          )}
          {doctors.isError && (
            <EmptyState
              title="Doctor queues could not load"
              action={<Button variant="outline" className="h-10" onClick={() => doctors.refetch()}>Try again</Button>}
            />
          )}
          {!doctors.isLoading && !doctors.isError && (doctors.data ?? []).length === 0 && (
            <EmptyState title="No doctors on duty" description="Doctors appear here when they sign in." />
          )}
          {(doctors.data ?? []).map((d) => {
            const load = doctorLoadMeta(d);
            const meta = [d.room, d.specialty, d.inConsultation > 0 ? 'seeing a patient now' : ''].filter(Boolean).join(' · ');
            return (
              <ListRow
                key={d.doctorId}
                title={d.name}
                meta={meta || undefined}
                trailing={<Badge variant={load.tone} className="whitespace-nowrap tabular-nums">{load.label}</Badge>}
              />
            );
          })}
        </Panel>
      </div>
    </div>
  );
}
