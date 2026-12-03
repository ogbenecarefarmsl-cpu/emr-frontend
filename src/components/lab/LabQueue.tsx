import { useLabQueue } from '@/hooks/useVisits';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Panel, EmptyState } from '@/components/dashboard/DashboardKit';
import {
  getCreatedAt,
  getGroupedTestsByPanel,
  getOrderId,
  getOrderNumber,
  getOrderStatus,
  getPatientAgeDisplay,
  getPatientId,
  getPatientName,
} from '@/utils/orderHelpers';
import { Loader2, FlaskConical, CheckCircle, Clock, ClipboardCheck } from 'lucide-react';

interface LabQueueProps {
  onStartTest?: (order: any) => void;
}

export function LabQueue({ onStartTest }: LabQueueProps) {
  const { data: queue = [], isLoading } = useLabQueue();

  const getActionLabel = (status: string) => {
    switch (status) {
      case 'paid':
      case 'pending_collection':
        return 'Collect Sample';
      case 'collected':
      case 'processing':
        return 'Enter Results';
      default:
        return 'Open Order';
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'paid':
        return <Badge variant="success">Paid</Badge>;
      case 'pending_collection':
        return <Badge variant="warning">Pending collection</Badge>;
      case 'collected':
        return <Badge variant="info">Collected</Badge>;
      case 'processing':
        return <Badge variant="info">Processing</Badge>;
      default:
        return <Badge variant="neutral">{status}</Badge>;
    }
  };

  const getPriorityBadge = (order: any) => {
    if (order.priority === 'stat') return <Badge variant="critical">STAT</Badge>;
    if (order.priority === 'urgent') return <Badge variant="warning">Urgent</Badge>;
    const p = order.priority as string | undefined;
    return <Badge variant="neutral">{p ? p.charAt(0).toUpperCase() + p.slice(1) : 'Routine'}</Badge>;
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <Panel title="Paid lab queue" icon={FlaskConical} count={queue.length} flush>
        {queue.length === 0 ? (
          <EmptyState
            icon={CheckCircle}
            title="No paid lab orders waiting"
            description="Doctor lab orders appear here after reception confirms payment."
          />
        ) : (
          <div>
            <div className="hidden md:grid grid-cols-[110px_1.2fr_1.4fr_160px_150px] gap-3 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
              <span>Time</span>
              <span>Patient</span>
              <span>Tests</span>
              <span>Status</span>
              <span className="text-right">Action</span>
            </div>

            {queue.map((order: any) => {
              const status = getOrderStatus(order);
              const ageDisplay = getPatientAgeDisplay(order.patient || order.patients || order.patientId);
              const createdTime = new Date(getCreatedAt(order)).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={getOrderId(order)}
                  className="grid grid-cols-1 md:grid-cols-[110px_1.2fr_1.4fr_160px_150px] gap-3 border-b px-4 py-3 last:border-b-0 hover:bg-muted/40"
                >
                  <div className="flex items-center gap-2 text-sm tabular-nums text-muted-foreground">
                    <Clock className="h-4 w-4" />
                    <span>{createdTime}</span>
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium truncate">{getPatientName(order)}</p>
                      {getPriorityBadge(order)}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {getPatientId(order)} {ageDisplay !== '-' ? `- ${ageDisplay}` : ''}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-sm truncate">{getGroupedTestsByPanel(order)}</p>
                    <p className="text-xs text-muted-foreground">{getOrderNumber(order)}</p>
                  </div>

                  <div className="flex items-center">{getStatusBadge(status)}</div>

                  <div className="flex items-center justify-start md:justify-end">
                    <Button
                      size="sm"
                      variant={status === 'processing' || status === 'collected' ? 'default' : 'outline'}
                      onClick={() => onStartTest?.(order)}
                      className="gap-1"
                    >
                      <ClipboardCheck className="h-4 w-4" />
                      {getActionLabel(status)}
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
