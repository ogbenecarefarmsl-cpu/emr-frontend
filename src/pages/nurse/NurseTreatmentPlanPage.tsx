import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { TreatmentPlanBuilder } from '@/pages/shared/TreatmentPlanBuilder';
import { treatmentPlanService } from '@/services/treatmentPlanService';
import { useAuth } from '@/context/AuthContext';
import type { TreatmentPlan } from '@/types/treatment-plan';
import { Send, FileText, Eye } from 'lucide-react';

const STATUS_CONFIG: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  draft: { label: 'Draft, not sent', variant: 'warning' },
  sent_to_reception: { label: 'Sent to reception', variant: 'info' },
  paid: { label: 'Paid', variant: 'success' },
  completed: { label: 'Completed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

const ITEM_TYPE_LABEL: Record<string, string> = { drug: 'Drug', iv: 'IV', lab: 'Lab', procedure: 'Procedure', other: 'Other' };
const itemTypeLabel = (type: string) => ITEM_TYPE_LABEL[type] ?? type.charAt(0).toUpperCase() + type.slice(1);

export default function NurseTreatmentPlanPage() {
  const queryClient = useQueryClient();
  const [viewPlan, setViewPlan] = useState<TreatmentPlan | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<TreatmentPlan | null>(null);
  const { user } = useAuth();
  const myId = user?.id ? String(user.id) : '';

  const { data: allPlans = [], isLoading } = useQuery({
    queryKey: ['treatment-plans', 'nurse'],
    queryFn: () => treatmentPlanService.findAll(),
    staleTime: 15_000,
  });
  // "My treatment plans": only plans this nurse created.
  const creatorId = (plan: TreatmentPlan) =>
    String(typeof plan.createdBy === 'object' && plan.createdBy ? plan.createdBy._id : (plan.createdBy as unknown as string) ?? '');
  const plans = myId ? allPlans.filter((plan: TreatmentPlan) => creatorId(plan) === myId) : [];

  const sendMutation = useMutation({
    mutationFn: (id: string) => treatmentPlanService.sendToReception(id),
    onSuccess: () => {
      toast.success('Treatment plan sent to reception');
      queryClient.invalidateQueries({ queryKey: ['treatment-plans'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Could not send the plan. Try again.');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => treatmentPlanService.cancel(id),
    onSuccess: () => {
      toast.success('Treatment plan cancelled');
      queryClient.invalidateQueries({ queryKey: ['treatment-plans'] });
      setViewPlan(null);
      setConfirmCancel(null);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Could not cancel the plan. Try again.');
    },
  });

  const viewStatus = viewPlan ? STATUS_CONFIG[viewPlan.status] || STATUS_CONFIG.draft : null;

  return (
    <RoleLayout title="Treatment plans" subtitle="Create and manage treatment plans" role="nurse">
      <div className="space-y-4">
        {/* Create form */}
        <TreatmentPlanBuilder onPlanCreated={() => queryClient.invalidateQueries({ queryKey: ['treatment-plans'] })} />

        {/* Plans list */}
        <Panel icon={FileText} title="My treatment plans" count={isLoading ? undefined : plans.length} flush>
          {isLoading ? (
            <div className="space-y-4 p-4" aria-busy="true" aria-label="Loading treatment plans">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="space-y-1.5">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              ))}
            </div>
          ) : plans.length === 0 ? (
            <EmptyState icon={FileText} title="No treatment plans yet" description="Build a plan with the form above, then send it to reception." />
          ) : (
            <div>
              {plans.map((plan: TreatmentPlan) => {
                const status = STATUS_CONFIG[plan.status] || STATUS_CONFIG.draft;
                const patient = typeof plan.patientId === 'object' ? plan.patientId : null;
                return (
                  <div key={plan._id} className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 last:border-b-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">
                          {patient ? `${patient.firstName} ${patient.lastName}` : 'Unknown patient'}
                        </span>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </div>
                      <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                        {plan.planNumber} · {plan.items.length} items · Le {plan.totalAmount.toLocaleString()}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button variant="ghost" className="h-10" onClick={() => setViewPlan(plan)}>
                        <Eye className="mr-1.5 h-4 w-4" aria-hidden="true" />
                        View
                      </Button>
                      {plan.status === 'draft' && (
                        <>
                          <Button
                            variant="outline"
                            className="h-10"
                            disabled={sendMutation.isPending}
                            onClick={() => sendMutation.mutate(plan._id)}
                          >
                            <Send className="mr-1.5 h-4 w-4" aria-hidden="true" />
                            Send
                          </Button>
                          <Button
                            variant="ghost"
                            className="h-10 text-critical hover:text-critical"
                            disabled={cancelMutation.isPending}
                            onClick={() => setConfirmCancel(plan)}
                          >
                            Cancel
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        {/* View plan dialog */}
        <Dialog open={!!viewPlan} onOpenChange={(open) => !open && setViewPlan(null)}>
          <DialogContent className="max-h-[90dvh] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="tabular-nums">{viewPlan?.planNumber}</DialogTitle>
              <DialogDescription>
                {viewPlan ? `Created by ${typeof viewPlan.createdBy === 'object' ? viewPlan.createdBy.fullName : viewPlan.createdByName}` : ''}
              </DialogDescription>
            </DialogHeader>
            {viewPlan && viewStatus && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={viewStatus.variant}>{viewStatus.label}</Badge>
                  {typeof viewPlan.patientId === 'object' && (
                    <span className="text-sm">
                      {viewPlan.patientId.firstName} {viewPlan.patientId.lastName}{' '}
                      <span className="tabular-nums text-muted-foreground">{viewPlan.patientId.patientId}</span>
                    </span>
                  )}
                </div>

                <div className="overflow-hidden rounded-md border">
                  {viewPlan.items.map((item, idx) => (
                    <div key={idx} className="flex items-start justify-between gap-3 border-b px-3 py-2 text-sm last:border-b-0">
                      <span className="flex min-w-0 items-start gap-2">
                        <Badge variant="neutral" className="shrink-0">{itemTypeLabel(item.type)}</Badge>
                        <span className="min-w-0">{item.description}</span>
                      </span>
                      <span className="shrink-0 tabular-nums">Le {item.amount.toLocaleString()}</span>
                    </div>
                  ))}
                  <div className="flex justify-between bg-muted/40 px-3 py-2 text-sm font-semibold">
                    <span>Total</span>
                    <span className="tabular-nums">Le {viewPlan.totalAmount.toLocaleString()}</span>
                  </div>
                </div>

                {viewPlan.notes && (
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">Notes:</span> {viewPlan.notes}
                  </p>
                )}
              </div>
            )}
            <DialogFooter className="gap-2 sm:gap-2">
              {viewPlan?.status === 'draft' ? (
                <>
                  <Button
                    variant="outline"
                    className="h-10 text-critical hover:text-critical"
                    disabled={cancelMutation.isPending}
                    onClick={() => viewPlan && setConfirmCancel(viewPlan)}
                  >
                    Cancel plan
                  </Button>
                  <Button
                    className="h-10"
                    disabled={sendMutation.isPending}
                    onClick={() => {
                      if (!viewPlan) return;
                      sendMutation.mutate(viewPlan._id);
                      setViewPlan(null);
                    }}
                  >
                    <Send className="mr-1.5 h-4 w-4" aria-hidden="true" /> Send to reception
                  </Button>
                </>
              ) : (
                <Button variant="outline" className="h-10" onClick={() => setViewPlan(null)}>
                  Close
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Confirm cancel */}
        <Dialog open={!!confirmCancel} onOpenChange={(open) => !open && setConfirmCancel(null)}>
          <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
            <DialogHeader>
              <DialogTitle>Cancel this treatment plan?</DialogTitle>
              <DialogDescription>
                {confirmCancel
                  ? `${confirmCancel.planNumber} for ${typeof confirmCancel.patientId === 'object' ? `${confirmCancel.patientId.firstName} ${confirmCancel.patientId.lastName}` : 'this patient'} (${confirmCancel.items.length} items, Le ${confirmCancel.totalAmount.toLocaleString()}) will be cancelled. This cannot be undone.`
                  : ''}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button variant="outline" className="h-10" onClick={() => setConfirmCancel(null)}>
                Keep plan
              </Button>
              <Button
                variant="destructive"
                className="h-10"
                disabled={cancelMutation.isPending}
                onClick={() => confirmCancel && cancelMutation.mutate(confirmCancel._id)}
              >
                Cancel plan
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </RoleLayout>
  );
}
