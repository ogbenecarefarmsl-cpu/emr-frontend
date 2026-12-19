import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { MarDialog } from '@/components/nurse/MarDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { prescriptionService } from '@/services/prescriptionService';
import { AlertCircle, Clock, Pill, Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const ROUTE_LABEL: Record<string, string> = {
  oral: 'Oral',
  intravenous: 'IV',
  intramuscular: 'IM',
  subcutaneous: 'Subcut',
  topical: 'Topical',
  inhalation: 'Inhaled',
  rectal: 'Rectal',
  sublingual: 'Sublingual',
};

const routeLabel = (route: string) => ROUTE_LABEL[route] ?? route.charAt(0).toUpperCase() + route.slice(1).replace(/_/g, ' ');

export default function NurseMarPage() {
  const { profile } = useAuth();
  const [marOpen, setMarOpen] = useState(false);
  const [selectedPrescription, setSelectedPrescription] = useState<any>(null);

  const { data: marWorklist = [], isLoading } = useQuery({
    queryKey: ['prescriptions', 'mar-worklist'],
    queryFn: () => prescriptionService.getMarWorklist(),
    refetchInterval: 15_000,
    staleTime: 10_000,
  });

  const dueNow = marWorklist.filter((rx: any) => rx.nextDueAt && new Date(rx.nextDueAt) <= new Date());
  const upcoming = marWorklist.filter((rx: any) => rx.nextDueAt && new Date(rx.nextDueAt) > new Date());
  // The MAR worklist only returns courses still being given, so a "Completed" list could never
  // fill. Instead, show any course with no next due time so it is never silently hidden.
  const noDueTime = marWorklist.filter((rx: any) => !rx.nextDueAt);

  const open = (rx: any) => {
    setSelectedPrescription(rx);
    setMarOpen(true);
  };

  const sections = [
    { key: 'due', title: 'Due now', icon: AlertCircle, list: dueNow },
    { key: 'upcoming', title: 'Upcoming', icon: Clock, list: upcoming },
    { key: 'no-due-time', title: 'No due time set (as needed or check the order)', icon: Check, list: noDueTime },
  ].filter((section) => section.list.length > 0);

  return (
    <RoleLayout
      title="Medication rounds"
      subtitle="Medication administration record for all patients"
      role="nurse"
      userName={profile?.fullName}
    >
      <div className="mx-auto max-w-5xl space-y-4">
        <StatGrid className="grid-cols-3 md:grid-cols-3 xl:grid-cols-3">
          <StatTile label="Due now" value={dueNow.length} tone={dueNow.length > 0 ? 'critical' : 'default'} />
          <StatTile label="Upcoming" value={upcoming.length} />
          <StatTile label="No due time" value={noDueTime.length} />
        </StatGrid>

        {isLoading ? (
          <Panel title="Medicines" flush>
            <div className="space-y-4 p-4" aria-busy="true" aria-label="Loading medicines">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between gap-3">
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                  <Skeleton className="h-10 w-24" />
                </div>
              ))}
            </div>
          </Panel>
        ) : marWorklist.length === 0 ? (
          <Panel>
            <EmptyState
              icon={Pill}
              title="No medicines to give"
              description="All prescriptions are up to date. New doses appear here when a doctor prescribes."
            />
          </Panel>
        ) : (
          sections.map((section) => (
            <Panel key={section.key} icon={section.icon} title={section.title} count={section.list.length} flush>
              {section.list.map((rx: any) => (
                <MarWorklistRow key={rx._id} rx={rx} onAdminister={() => open(rx)} />
              ))}
            </Panel>
          ))
        )}
      </div>

      <MarDialog
        prescription={selectedPrescription}
        open={marOpen}
        onOpenChange={setMarOpen}
      />
    </RoleLayout>
  );
}

function MarWorklistRow({ rx, onAdminister }: { rx: any; onAdminister: () => void }) {
  const patient = rx.patientId;
  const firstItem = rx.items?.[0];
  const route = firstItem?.route || 'oral';
  const progress = rx.totalDoses > 0 ? Math.round((rx.dosesGiven / rx.totalDoses) * 100) : 0;
  const isCompleted = rx.status === 'completed';
  const isDue = rx.nextDueAt && new Date(rx.nextDueAt) <= new Date();

  const lastAdmin = rx.administrationLog?.[rx.administrationLog.length - 1];

  return (
    <div className="relative flex flex-col gap-3 border-b px-4 py-3 last:border-b-0 sm:flex-row sm:items-start">
      {isDue && !isCompleted && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-critical" aria-hidden />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{patient?.firstName} {patient?.lastName}</span>
          <span className="text-xs tabular-nums text-muted-foreground">{patient?.patientId}</span>
          {rx.isAdmitted && <Badge variant="info">{rx.admissionNumber || 'Admitted'}</Badge>}
          <Badge variant="neutral">{routeLabel(route)}</Badge>
          {isDue && !isCompleted && (
            <Badge variant="critical">
              <AlertCircle className="mr-1 h-3 w-3" aria-hidden="true" />
              Due now
            </Badge>
          )}
        </div>
        <p className="mt-1 text-sm font-medium">
          {firstItem?.medicationName}
          {firstItem?.strengthPerDose && <span className="tabular-nums"> · {firstItem.strengthPerDose}</span>}
        </p>
        <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
          {firstItem?.dosesPerDay} times a day for {firstItem?.durationDays} days
        </p>

        <div className="mt-2 flex items-center gap-2">
          <div
            className="h-1.5 max-w-xs flex-1 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Doses given"
          >
            <div
              className={cn('h-full rounded-full transition-all', isCompleted ? 'bg-success' : 'bg-primary')}
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {rx.dosesGiven} of {rx.totalDoses} doses
          </span>
        </div>

        {lastAdmin && (
          <p className={cn('mt-1.5 text-xs tabular-nums', lastAdmin.refused ? 'font-medium text-warning' : 'text-muted-foreground')}>
            {lastAdmin.refused ? 'Refused' : 'Last given'}: {new Date(lastAdmin.administeredAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
            {lastAdmin.administeredByName && ` by ${lastAdmin.administeredByName}`}
          </p>
        )}
      </div>

      <div className="shrink-0">
        {isCompleted ? (
          <Badge variant="success">
            <Check className="mr-1 h-3 w-3" aria-hidden="true" /> Done
          </Badge>
        ) : (
          <Button className="h-10 w-full sm:w-auto" variant={isDue ? 'default' : 'outline'} onClick={onAdminister}>
            {isDue ? 'Give now' : 'Record dose'}
          </Button>
        )}
      </div>
    </div>
  );
}
