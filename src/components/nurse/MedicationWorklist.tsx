import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Check, Pill } from 'lucide-react';
import { cn } from '@/lib/utils';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';

interface MedicationWorklistProps {
  prescriptions: any[];
  onOpenMar: (prescription: any) => void;
  maxHeightClassName?: string;
}

export function getDueNow(prescriptions: any[]) {
  return prescriptions.filter((rx) => rx.nextDueAt && new Date(rx.nextDueAt) <= new Date() && rx.status !== 'completed');
}

export function MedicationWorklist({
  prescriptions,
  onOpenMar,
  maxHeightClassName = 'max-h-[calc(100vh-340px)]',
}: MedicationWorklistProps) {
  const dueNow = getDueNow(prescriptions);
  const upcoming = prescriptions.filter((rx) => rx.nextDueAt && new Date(rx.nextDueAt) > new Date() && rx.status !== 'completed');
  const completed = prescriptions.filter((rx) => rx.status === 'completed');

  return (
    <Panel
      icon={Pill}
      title="Medication administration"
      flush
      className="overflow-hidden"
      actions={
        (dueNow.length > 0 || completed.length > 0) && (
          <>
            {dueNow.length > 0 && <Badge variant="critical">{dueNow.length} due</Badge>}
            {completed.length > 0 && <Badge variant="success">{completed.length} done</Badge>}
          </>
        )
      }
    >
      <ScrollArea className={maxHeightClassName}>
        {prescriptions.length === 0 ? (
          <EmptyState title="No medications to administer" />
        ) : (
          <div className="divide-y">
            {prescriptions.map((rx) => {
              const patient = rx.patientId;
              const firstItem = rx.items?.[0];
              const route = firstItem?.route || 'oral';
              const progress = rx.totalDoses > 0 ? Math.round((rx.dosesGiven / rx.totalDoses) * 100) : 0;
              const isCompleted = rx.status === 'completed';
              const isDue = rx.nextDueAt && new Date(rx.nextDueAt) <= new Date();
              const lastAdmin = rx.administrationLog?.[rx.administrationLog.length - 1];

              return (
                <div key={rx._id} className="relative px-4 py-3">
                  {isDue && !isCompleted && (
                    <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-critical" aria-hidden />
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {patient?.firstName} {patient?.lastName}
                        </p>
                        {rx.isAdmitted && <Badge variant="neutral">Admitted</Badge>}
                        <Badge variant="neutral" className="capitalize">
                          {route}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {firstItem?.medicationName} — {firstItem?.strengthPerDose}
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 max-w-[120px] flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn('h-full rounded-full', isCompleted ? 'bg-success' : 'bg-muted-foreground/50')}
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          {rx.dosesGiven}/{rx.totalDoses}
                        </span>
                      </div>
                      {lastAdmin && (
                        <p
                          className={cn(
                            'mt-0.5 text-xs tabular-nums',
                            lastAdmin.refused ? 'font-medium text-critical' : 'text-muted-foreground',
                          )}
                        >
                          {lastAdmin.refused ? 'Refused' : 'Last'}:{' '}
                          {new Date(lastAdmin.administeredAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      )}
                    </div>
                    <div className="flex-shrink-0">
                      {isCompleted ? (
                        <Badge variant="success" className="gap-1">
                          <Check className="h-3 w-3" /> Done
                        </Badge>
                      ) : (
                        <Button
                          size="sm"
                          variant={isDue ? 'default' : 'outline'}
                          className="h-8 text-xs"
                          onClick={() => onOpenMar(rx)}
                        >
                          {isDue ? 'Give' : 'View'}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ScrollArea>
    </Panel>
  );
}

export function MedicationDueBadge({ medications }: { medications: any[] }) {
  const dueNow = getDueNow(medications);
  if (dueNow.length === 0) return null;
  return <Badge variant="critical">{dueNow.length} due</Badge>;
}
