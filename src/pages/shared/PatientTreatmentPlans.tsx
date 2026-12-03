import { useQuery } from '@tanstack/react-query';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { treatmentPlanService } from '@/services/treatmentPlanService';
import type { TreatmentPlan } from '@/types/treatment-plan';
import { Pill, FlaskConical, Beaker, Scissors, FileText } from 'lucide-react';

const STATUS_CONFIG: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  draft: { label: 'Draft, not sent', variant: 'neutral' },
  sent_to_reception: { label: 'Sent to reception', variant: 'info' },
  paid: { label: 'Paid', variant: 'success' },
  completed: { label: 'Completed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

const PAYMENT_STATUS_CONFIG: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  unpaid: { label: 'Unpaid', variant: 'warning' },
  partial: { label: 'Part paid', variant: 'warning' },
  paid: { label: 'Paid', variant: 'success' },
};

const TYPE_ICONS: Record<string, any> = {
  drug: Pill,
  iv: FlaskConical,
  lab: Beaker,
  procedure: Scissors,
  other: FileText,
};

interface PatientTreatmentPlansProps {
  patientId: string;
}

export function PatientTreatmentPlans({ patientId }: PatientTreatmentPlansProps) {
  const { data: plans = [], isLoading } = useQuery({
    queryKey: ['treatment-plans', 'patient', patientId],
    queryFn: () => treatmentPlanService.getForPatient(patientId),
    enabled: !!patientId,
    staleTime: 15_000,
  });

  if (isLoading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading treatment plans">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="space-y-2 rounded-lg border bg-card p-4">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
    );
  }

  if (plans.length === 0) {
    return (
      <div className="rounded-lg border bg-card">
        <EmptyState icon={FileText} title="No treatment plans" description="Plans a doctor or nurse writes for this patient appear here." />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {plans.map((plan: TreatmentPlan) => {
        const status = STATUS_CONFIG[plan.status] || STATUS_CONFIG.draft;
        const payStatus = PAYMENT_STATUS_CONFIG[plan.paymentStatus || 'unpaid'];
        const creator = typeof plan.createdBy === 'object' ? plan.createdBy : null;
        const remaining = (plan.totalAmount || 0) - (plan.amountPaid || 0);
        return (
          <section key={plan._id} className="space-y-3 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums">{plan.planNumber}</span>
                  <Badge variant={status.variant}>{status.label}</Badge>
                  {payStatus && <Badge variant={payStatus.variant}>{payStatus.label}</Badge>}
                </div>
                {creator && <p className="mt-0.5 text-xs text-muted-foreground">Created by {creator.fullName}</p>}
              </div>
              <span className="text-xs tabular-nums text-muted-foreground">
                {new Date(plan.createdAt).toLocaleDateString()}
              </span>
            </div>

            {/* Items */}
            <div className="overflow-hidden rounded-md border">
              {plan.items.map((item, idx) => {
                const Icon = TYPE_ICONS[item.type] || FileText;
                return (
                  <div key={idx} className="flex items-center justify-between gap-3 border-b px-3 py-2 text-sm last:border-b-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="truncate">{item.description}</span>
                    </div>
                    <span className="shrink-0 tabular-nums text-muted-foreground">Le {item.amount.toLocaleString()}</span>
                  </div>
                );
              })}
            </div>

            {/* Financial summary */}
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between font-medium">
                <dt>Total</dt>
                <dd className="tabular-nums">Le {(plan.totalAmount || 0).toLocaleString()}</dd>
              </div>
              {plan.amountPaid > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <dt>Paid</dt>
                  <dd className="tabular-nums">Le {plan.amountPaid.toLocaleString()}</dd>
                </div>
              )}
              {remaining > 0 && plan.amountPaid > 0 && (
                <div className="flex justify-between font-medium text-warning">
                  <dt>Balance due</dt>
                  <dd className="tabular-nums">Le {remaining.toLocaleString()}</dd>
                </div>
              )}
            </dl>

            {plan.notes && (
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Notes:</span> {plan.notes}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
