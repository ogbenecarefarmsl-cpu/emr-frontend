import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ListRow, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { useBillingWorklist, useCurrentTill, useDoctorsLoad, useTodayAppointments } from '@/hooks/useBilling';
import { doctorLoadMeta, formatLe } from './format';
import { scheduledAppointments, type DeskTab } from './deskData';

interface DeskHomeProps {
  onTab: (tab: DeskTab) => void;
  onOpenTill: () => void;
}

/** Workspace start screen: stat tiles and doctors on duty with their queues. */
export function DeskHome({ onTab, onOpenTill }: DeskHomeProps) {
  const worklist = useBillingWorklist();
  const appointments = useTodayAppointments();
  const till = useCurrentTill();
  const doctors = useDoctorsLoad();

  const toPay = worklist.data ?? [];
  const owed = toPay.reduce((sum, r) => sum + (Number(r.totalDue) || 0), 0);
  const due = scheduledAppointments(appointments.data).length;

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-lg font-semibold">Front desk</h1>
        <span className="text-sm text-muted-foreground">{format(new Date(), 'EEEE d MMMM')}</span>
      </div>

      <StatGrid className="md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-4">
        <StatTile
          label="Patients to pay"
          value={worklist.isLoading ? '…' : toPay.length}
          tone={toPay.length > 0 ? 'warning' : 'default'}
          onClick={() => onTab('pay')}
        />
        <StatTile label="Waiting to be collected" value={worklist.isLoading ? '…' : formatLe(owed)} onClick={() => onTab('pay')} />
        <StatTile label="Appointments due" value={appointments.isLoading ? '…' : due} onClick={() => onTab('arrivals')} />
        <StatTile
          label="In my till today"
          value={till.isLoading ? '…' : till.data ? formatLe(till.data.expected.total) : 'Not open'}
          onClick={onOpenTill}
        />
      </StatGrid>

      <Panel title="Doctors on duty" description="Send new visits to whoever is free" flush>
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
          <EmptyState title="No doctors on duty" description="Doctors show up here when they sign in." />
        )}
        {(doctors.data ?? []).map((d) => {
          const load = doctorLoadMeta(d);
          const meta = [d.room, d.specialty, d.inConsultation > 0 ? 'with a patient now' : ''].filter(Boolean).join(' · ');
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
  );
}
