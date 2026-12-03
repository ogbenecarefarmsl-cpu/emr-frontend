import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { TreatmentPlanBuilder } from '@/pages/shared/TreatmentPlanBuilder';
import { treatmentPlanService } from '@/services/treatmentPlanService';
import type { TreatmentPlan } from '@/types/treatment-plan';
import { LayoutDashboard, Send, Eye, Plus, Trash2, FileText } from 'lucide-react';

const STATUS_CONFIG: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  draft: { label: 'Draft, not sent', variant: 'warning' },
  sent_to_reception: { label: 'Sent to reception', variant: 'info' },
  paid: { label: 'Paid', variant: 'success' },
  completed: { label: 'Completed', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

const ITEM_TYPE_LABEL: Record<string, string> = { drug: 'Drug', iv: 'IV', lab: 'Lab', procedure: 'Procedure', other: 'Other' };
const itemTypeLabel = (type: string) => ITEM_TYPE_LABEL[type] ?? type.charAt(0).toUpperCase() + type.slice(1);

export default function DoctorTreatmentPlanPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user, exitDoctorMode } = useAuth();
  const [viewPlan, setViewPlan] = useState<TreatmentPlan | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [cancelConfirmPlan, setCancelConfirmPlan] = useState<TreatmentPlan | null>(null);

  const { data: plans = [], isLoading } = useQuery({
    queryKey: ['treatment-plans', 'doctor'],
    queryFn: () => treatmentPlanService.findAll(),
    staleTime: 15_000,
  });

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
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Could not cancel the plan. Try again.');
    },
  });

  const handleExitDoctorMode = async () => {
    const { error } = await exitDoctorMode();
    if (error) {
      toast.error(typeof error === 'string' ? error : 'Failed to exit doctor mode');
      return;
    }
    toast.success('Exited doctor mode');
    navigate('/admin');
  };

  const viewStatus = viewPlan ? STATUS_CONFIG[viewPlan.status] || STATUS_CONFIG.draft : null;

  return (
    <RoleLayout
      title="Treatment plans"
      subtitle="Create and manage treatment plans"
      role="doctor"
      doctorMode={!!user?.doctorMode}
      onExitDoctorMode={user?.doctorMode ? handleExitDoctorMode : undefined}
    >
      <div className="space-y-4">
        {/* Plans list */}
        <Panel
          icon={FileText}
          title="Treatment plans"
          count={isLoading ? undefined : plans.length}
          flush
          actions={
            <>
              <Button variant="ghost" onClick={() => navigate('/doctor')} className="hidden h-10 gap-2 sm:inline-flex">
                <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> Doctor home
              </Button>
              <Button onClick={() => setBuilderOpen(true)} className="h-10 gap-2">
                <Plus className="h-4 w-4" aria-hidden="true" /> New plan
              </Button>
            </>
          }
        >
          {isLoading ? (
            <div className="space-y-4 p-4" aria-busy="true" aria-label="Loading treatment plans">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-1.5">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              ))}
            </div>
          ) : plans.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No treatment plans yet"
              description="Build a plan of drugs, IVs, labs and procedures, then send it to reception."
              action={
                <Button className="h-10 gap-2" onClick={() => setBuilderOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> New plan
                </Button>
              }
            />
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
                            size="icon"
                            className="h-10 w-10 text-critical hover:text-critical"
                            aria-label={`Cancel plan ${plan.planNumber}`}
                            title="Cancel plan"
                            disabled={cancelMutation.isPending}
                            onClick={() => setCancelConfirmPlan(plan)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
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

        {/* Create dialog */}
        <Dialog open={builderOpen} onOpenChange={setBuilderOpen}>
          <DialogContent className="max-h-[90dvh] w-[calc(100vw-2rem)] max-w-4xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>New treatment plan</DialogTitle>
              <DialogDescription>Build a plan of drugs, IVs, labs and procedures for the patient.</DialogDescription>
            </DialogHeader>
            <div className="py-2">
              <TreatmentPlanBuilder
                onPlanCreated={() => {
                  setBuilderOpen(false);
                  queryClient.invalidateQueries({ queryKey: ['treatment-plans'] });
                }}
                inline
              />
            </div>
          </DialogContent>
        </Dialog>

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

                {viewPlan.status === 'draft' && (
                  <DialogFooter className="gap-2 sm:gap-2">
                    <Button
                      variant="outline"
                      className="h-10 text-critical hover:text-critical"
                      disabled={cancelMutation.isPending}
                      onClick={() => setCancelConfirmPlan(viewPlan)}
                    >
                      Cancel plan
                    </Button>
                    <Button
                      className="h-10"
                      disabled={sendMutation.isPending}
                      onClick={() => {
                        sendMutation.mutate(viewPlan._id, {
                          onSuccess: () => setViewPlan(null),
                        });
                      }}
                    >
                      <Send className="mr-1.5 h-4 w-4" aria-hidden="true" /> Send to reception
                    </Button>
                  </DialogFooter>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
        {/* Cancel confirmation dialog */}
        <AlertDialog open={!!cancelConfirmPlan} onOpenChange={(open) => !open && setCancelConfirmPlan(null)}>
          <AlertDialogContent className="w-[calc(100vw-2rem)]">
            <AlertDialogHeader>
              <AlertDialogTitle>Cancel treatment plan?</AlertDialogTitle>
              <AlertDialogDescription>
                Plan <span className="font-medium text-foreground tabular-nums">{cancelConfirmPlan?.planNumber}</span> will be cancelled. Its prescriptions are deleted and its orders are marked cancelled. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="h-10">Keep plan</AlertDialogCancel>
              <AlertDialogAction
                className="h-10 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  if (cancelConfirmPlan) {
                    cancelMutation.mutate(cancelConfirmPlan._id);
                    if (viewPlan?._id === cancelConfirmPlan._id) setViewPlan(null);
                    setCancelConfirmPlan(null);
                  }
                }}
              >
                Cancel plan
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </RoleLayout>
  );
}
