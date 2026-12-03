import { usePharmacyQueue } from '@/hooks/useVisits';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2, Pill, CheckCircle, Clock } from 'lucide-react';
import { InsuranceStatusBadge } from '@/components/insurance/InsuranceStatusBadge';
import { Panel, EmptyState } from '@/components/dashboard/DashboardKit';

interface PharmacyQueueProps {
  onDispense?: (order: any) => void;
}

export function PharmacyQueue({ onDispense }: PharmacyQueueProps) {
  const { data: queue = [], isLoading } = usePharmacyQueue();

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'paid':
        return <Badge variant="success">Paid</Badge>;
      case 'processing':
        return <Badge variant="info">Processing</Badge>;
      default:
        return <Badge variant="neutral">{status}</Badge>;
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <Panel title="Pharmacy queue" icon={Pill} count={queue.length} flush>
      {queue.length === 0 ? (
        <EmptyState
          icon={CheckCircle}
          title="No prescriptions in queue"
          description="Paid prescriptions will appear here."
        />
      ) : (
        <div>
          {queue.map((order: any) => {
            const patient = order.patientId;
            const patientName = patient
              ? `${patient.firstName} ${patient.lastName}`
              : 'Unknown Patient';

            return (
              <div
                key={order._id || order.id}
                className="flex items-center justify-between gap-4 border-b px-4 py-3 last:border-b-0 hover:bg-muted/50"
              >
                <div className="flex min-w-0 items-center gap-4">
                  <div className="flex shrink-0 flex-col items-center">
                    <Clock className="h-4 w-4 text-muted-foreground" />
                    <span className="mt-1 text-xs tabular-nums text-muted-foreground">
                      {new Date(order.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                      {patientName}
                      <InsuranceStatusBadge
                        insurance={order.visitId?.insurance}
                        coverageType={order.visitId?.consultationCoverageType}
                        compact
                        className="h-5 px-1.5 py-0 text-xs"
                      />
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {patient?.patientId} · {patient?.age}y · {patient?.gender === 'M' ? 'Male' : 'Female'}
                    </div>
                    <div className="text-xs text-muted-foreground">Order: {order.orderNumber}</div>
                    {order.notes && (
                      <div className="mt-1 text-xs text-muted-foreground">Notes: {order.notes}</div>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {getStatusBadge(order.status)}
                  <Button size="sm" onClick={() => onDispense?.(order)}>
                    <Pill className="mr-1 h-4 w-4" />
                    Dispense
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
