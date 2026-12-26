import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { apiErrorMessage } from '@/lib/apiError';
import { treatmentPlanService } from '@/services/treatmentPlanService';
import { patientsAPI } from '@/services/api';
import { useMyBranch } from '@/hooks/useBranch';
import { buildTreatmentPlanESCPOS } from '@/utils/escpos';
import { usbPrinterService } from '@/services/usbPrinterService';
import { btPrinterService } from '@/services/bluetoothPrinterService';
import type { TreatmentPlan } from '@/types/treatment-plan';
import { Printer, Eye, Loader2, Send, DollarSign, Wallet, Banknote, Plus, X } from 'lucide-react';

type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'critical';

const STATUS_CONFIG: Record<string, { label: string; tone: BadgeTone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  sent_to_reception: { label: 'Sent', tone: 'info' },
  paid: { label: 'Paid', tone: 'success' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

const PAYMENT_STATUS_CONFIG: Record<string, { label: string; tone: BadgeTone }> = {
  unpaid: { label: 'Unpaid', tone: 'warning' },
  partial: { label: 'Partial', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
};

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash', icon: Banknote },
  { value: 'orange_money', label: 'Orange Money', icon: Wallet },
  { value: 'afrimoney', label: 'Afrimoney', icon: Wallet },
  { value: 'wallet', label: 'Wallet balance', icon: Wallet },
];

export default function ReceptionTreatmentPlans() {
  const queryClient = useQueryClient();
  const { data: branch } = useMyBranch();
  const [viewPlan, setViewPlan] = useState<TreatmentPlan | null>(null);
  const [payPlan, setPayPlan] = useState<TreatmentPlan | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payNotes, setPayNotes] = useState('');
  const [cancelPlan, setCancelPlan] = useState<TreatmentPlan | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [splits, setSplits] = useState<{ amount: string; method: string }[]>([]);

  const { data: plans = [], isLoading } = useQuery({
    queryKey: ['treatment-plans', 'reception'],
    queryFn: () => treatmentPlanService.findAll(),
    staleTime: 10_000,
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => treatmentPlanService.cancel(id),
    onSuccess: () => toast.success('Plan cancelled'),
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not cancel the plan')),
    onSettled: () => {
      for (const key of ['treatment-plans', 'orders', 'prescriptions', 'billing']) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });

  const markPrintedMutation = useMutation({
    mutationFn: (id: string) => treatmentPlanService.markPrinted(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['treatment-plans'] });
    },
  });

  const payMutation = useMutation({
    mutationFn: ({ id, amount, paymentMethod, payments, notes }: { id: string; amount?: number; paymentMethod?: string; payments?: { amount: number; paymentMethod: string }[]; notes?: string }) =>
      treatmentPlanService.pay(id, payments ? { payments, notes } : { amount, paymentMethod, notes }),
    onSuccess: async (updatedPlan) => {
      queryClient.invalidateQueries({ queryKey: ['treatment-plans'] });
      setPayPlan(null);
      setPayAmount('');
      setPayNotes('');
      toast.success(`Payment received · Le ${updatedPlan.amountPaid.toLocaleString()}`);

      // Auto-print treatment plan receipt after payment
      try {
        const patient = typeof updatedPlan.patientId === 'object' ? updatedPlan.patientId : null;
        const visit = typeof updatedPlan.visitId === 'object' ? updatedPlan.visitId : null;
        const bytes = buildTreatmentPlanESCPOS(
          {
            planNumber: updatedPlan.planNumber,
            patientName: patient ? `${patient.firstName} ${patient.lastName}` : 'Unknown',
            patientId: patient?.patientId || '',
            patientAge: patient?.age?.toString(),
            patientGender: patient?.gender,
            patientPhone: patient?.phone,
            visitNumber: visit?.visitNumber,
            items: updatedPlan.items.map((i) => ({ type: i.type, description: i.description, amount: i.amount })),
            totalAmount: updatedPlan.totalAmount,
            amountPaid: updatedPlan.amountPaid,
            balance: updatedPlan.balance,
            paymentStatus: updatedPlan.paymentStatus,
            notes: updatedPlan.notes,
          },
          branch
        );

        let printed = false;
        if (usbPrinterService.isConnected) {
          try { await usbPrinterService.print(bytes); printed = true; } catch {}
        }
        if (!printed && btPrinterService.isConnected) {
          try { await btPrinterService.print(bytes); printed = true; } catch {}
        }
        if (!printed && !usbPrinterService.isConnected) {
          try { if (await usbPrinterService.autoConnect()) { await usbPrinterService.print(bytes); printed = true; } } catch {}
        }
        if (!printed && !btPrinterService.isConnected) {
          try { if (await btPrinterService.autoConnect()) { await btPrinterService.print(bytes); printed = true; } } catch {}
        }
        if (printed) toast.success('Treatment plan receipt printed');
      } catch {
        // Silent — payment succeeded, print is best-effort
      }
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Payment failed');
    },
  });

  const handlePrint = async (plan: TreatmentPlan) => {
    setIsPrinting(true);
    try {
      const freshPlan = await treatmentPlanService.findById(plan._id);
      const patient = typeof freshPlan.patientId === 'object' ? freshPlan.patientId : null;
      const visit = typeof freshPlan.visitId === 'object' ? freshPlan.visitId : null;
      const bytes = buildTreatmentPlanESCPOS(
        {
          planNumber: freshPlan.planNumber,
          patientName: patient ? `${patient.firstName} ${patient.lastName}` : 'Unknown',
          patientId: patient?.patientId || '',
          patientAge: patient?.age?.toString(),
          patientGender: patient?.gender,
          patientPhone: patient?.phone,
          visitNumber: visit?.visitNumber,
          items: freshPlan.items.map((i) => ({ type: i.type, description: i.description, amount: i.amount })),
          totalAmount: freshPlan.totalAmount,
          amountPaid: freshPlan.amountPaid,
          balance: freshPlan.balance,
          paymentStatus: freshPlan.paymentStatus,
          notes: freshPlan.notes,
        },
        branch
      );

      const isPaid = freshPlan.paymentStatus === 'paid' || (freshPlan.balance || 0) <= 0;
      let printed = false;

      // Try USB first
      if (usbPrinterService.isConnected) {
        try { await usbPrinterService.print(bytes); printed = true; } catch {}
      }
      // Try Bluetooth
      if (!printed && btPrinterService.isConnected) {
        try { await btPrinterService.print(bytes); printed = true; } catch {}
      }
      // Try USB auto-connect
      if (!printed && !usbPrinterService.isConnected) {
        try { if (await usbPrinterService.autoConnect()) { await usbPrinterService.print(bytes); printed = true; } } catch {}
      }
      // Try BT auto-connect
      if (!printed && !btPrinterService.isConnected) {
        try { if (await btPrinterService.autoConnect()) { await btPrinterService.print(bytes); printed = true; } } catch {}
      }

      if (printed) {
        // If paid, print second copy
        if (isPaid) {
          await new Promise(r => setTimeout(r, 1000));
          if (usbPrinterService.isConnected) {
            try { await usbPrinterService.print(bytes); } catch {}
          } else if (btPrinterService.isConnected) {
            try { await btPrinterService.print(bytes); } catch {}
          } else {
            // Try reconnect and print second copy
            try {
              if (await btPrinterService.autoConnect()) {
                await btPrinterService.print(bytes);
              } else if (await usbPrinterService.autoConnect()) {
                await usbPrinterService.print(bytes);
              }
            } catch {}
          }
          toast.success('Treatment plan printed (2 copies)');
        } else {
          toast.success('Treatment plan printed (1 copy)');
        }
        markPrintedMutation.mutate(plan._id);
        setViewPlan(null);
        return;
      }

      // No thermal printer available — skip browser print dialog (background only)
      toast.error('No printer connected. Connect a USB or Bluetooth thermal printer.');
    } catch (err: any) {
      toast.error(`Print failed: ${err.message}`);
    } finally {
      setIsPrinting(false);
    }
  };

  const handlePay = () => {
    if (!payPlan) return;

    // Check if split payments are being used
    const validSplits = splits.filter(s => parseFloat(s.amount) > 0 && s.method);
    if (validSplits.length > 0) {
      const payments = validSplits.map(s => ({ amount: parseFloat(s.amount), paymentMethod: s.method }));
      const totalPayment = payments.reduce((sum, p) => sum + p.amount, 0);
      const remaining = (payPlan.totalAmount || 0) - (payPlan.amountPaid || 0);
      if (totalPayment > remaining + 0.01) {
        toast.error(`Total payment (Le ${totalPayment.toLocaleString()}) exceeds remaining balance (Le ${remaining.toLocaleString()})`);
        return;
      }
      payMutation.mutate({ id: payPlan._id, payments, notes: payNotes || undefined });
      return;
    }

    // Single payment fallback
    if (!payAmount) return;
    const amount = parseFloat(payAmount);
    if (isNaN(amount) || amount <= 0) {
      toast.error('Enter a valid amount');
      return;
    }
    const remaining = (payPlan.totalAmount || 0) - (payPlan.amountPaid || 0);
    if (amount > remaining + 0.01) {
      toast.error(`Amount exceeds remaining balance of Le ${remaining.toLocaleString()}`);
      return;
    }
    payMutation.mutate({ id: payPlan._id, amount, paymentMethod: payMethod, notes: payNotes || undefined });
  };

  const addSplit = () => {
    setSplits([...splits, { amount: '', method: 'cash' }]);
  };

  const removeSplit = (index: number) => {
    setSplits(splits.filter((_, i) => i !== index));
  };

  const updateSplit = (index: number, field: 'amount' | 'method', value: string) => {
    const updated = [...splits];
    updated[index] = { ...updated[index], [field]: value };
    setSplits(updated);
  };

  const totalSplitAmount = splits.reduce((sum, s) => sum + (parseFloat(s.amount) || 0), 0);

  const openPayDialog = async (plan: TreatmentPlan) => {
    setPayPlan(plan);
    const remaining = (plan.totalAmount || 0) - (plan.amountPaid || 0);
    setPayAmount(remaining > 0 ? remaining.toString() : '');
    setPayMethod('cash');
    setPayNotes('');
    setSplits([]);
    // Fetch wallet balance for the patient
    const patientId = typeof plan.patientId === 'object' ? plan.patientId?._id || plan.patientId?.id : plan.patientId;
    if (patientId) {
      try {
        const wallet = await patientsAPI.getWallet(patientId);
        setWalletBalance(wallet?.balance || 0);
      } catch {
        setWalletBalance(0);
      }
    } else {
      setWalletBalance(null);
    }
  };

  const sentPlans = useMemo(
    () => plans.filter((p: TreatmentPlan) => p.status === 'sent_to_reception'),
    [plans]
  );
  const otherPlans = useMemo(
    () => plans.filter((p: TreatmentPlan) => p.status !== 'sent_to_reception'),
    [plans]
  );

  const renderPlanRow = (plan: TreatmentPlan, showPayButton = false) => {
    const status = STATUS_CONFIG[plan.status] || STATUS_CONFIG.draft;
    const payStatus = PAYMENT_STATUS_CONFIG[plan.paymentStatus || 'unpaid'];
    const patient = typeof plan.patientId === 'object' ? plan.patientId : null;
    const creator = typeof plan.createdBy === 'object' ? plan.createdBy : null;
    const remaining = (plan.totalAmount || 0) - (plan.amountPaid || 0);

    return (
      <div key={plan._id} className="flex flex-col gap-3 border-b px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-medium">
              {patient ? `${patient.firstName} ${patient.lastName}` : 'Unknown'}
            </span>
            <Badge variant={status.tone}>{status.label}</Badge>
            {payStatus && <Badge variant={payStatus.tone}>{payStatus.label}</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums text-muted-foreground">
            <span className="font-mono">{plan.planNumber}</span>
            <span>{plan.items.length} items · Le {plan.totalAmount.toLocaleString()}</span>
            {plan.amountPaid > 0 && <span>Paid Le {plan.amountPaid.toLocaleString()}</span>}
            {remaining > 0 && plan.amountPaid > 0 && <span className="text-warning">Balance Le {remaining.toLocaleString()}</span>}
            {creator && <span>by {creator.fullName}</span>}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button variant="ghost" className="h-10 gap-1.5" onClick={() => setViewPlan(plan)}>
            <Eye className="h-4 w-4" aria-hidden /> View
          </Button>
          <Button
            variant="outline"
            className="h-10 gap-1.5"
            disabled={isPrinting}
            onClick={() => handlePrint(plan)}
          >
            {isPrinting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Printer className="h-4 w-4" aria-hidden />
            )}
            Print
          </Button>
          {['draft', 'sent_to_reception'].includes(plan.status) && !plan.amountPaid && (
            <Button variant="ghost" className="h-10 text-critical" disabled={cancelMutation.isPending} onClick={() => setCancelPlan(plan)}>
              Cancel plan
            </Button>
          )}
          {showPayButton && remaining > 0.01 && (
            <Button className="h-10 gap-1.5" onClick={() => openPayDialog(plan)}>
              <DollarSign className="h-4 w-4" aria-hidden /> Collect
            </Button>
          )}
        </div>
      </div>
    );
  };

  const balanceDue = payPlan ? (payPlan.totalAmount || 0) - (payPlan.amountPaid || 0) : 0;
  const closePay = () => { setPayPlan(null); setSplits([]); };

  return (
    <RoleLayout title="Old treatment plans" subtitle="Doctors no longer make plans. Collect payment for, print or cancel the ones already made." role="receptionist">
      <div className="space-y-4">
        {/* Sent plans queue */}
        <Panel title="Waiting for payment" icon={Send} count={sentPlans.length} flush>
          {isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}
            </div>
          ) : sentPlans.length === 0 ? (
            <EmptyState title="No plans waiting" description="Everything doctors order now appears under Payments." />
          ) : (
            <div>{sentPlans.map((plan) => renderPlanRow(plan, true))}</div>
          )}
        </Panel>

        {/* Other plans */}
        {otherPlans.length > 0 && (
          <Panel title="Other plans" count={otherPlans.length} flush>
            <div>
              {otherPlans.map((plan) => renderPlanRow(plan, plan.status === 'paid' || plan.paymentStatus === 'partial'))}
            </div>
          </Panel>
        )}

        <AlertDialog open={!!cancelPlan} onOpenChange={(open) => !open && setCancelPlan(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancel plan {cancelPlan?.planNumber}?</AlertDialogTitle>
              <AlertDialogDescription>
                Its unpaid medicines and orders (Le {(cancelPlan?.totalAmount || 0).toLocaleString()}) are cancelled too. This cannot be undone, but the plan stays in the patient's history.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep plan</AlertDialogCancel>
              <AlertDialogAction onClick={() => cancelPlan && cancelMutation.mutate(cancelPlan._id)}>Cancel plan</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* View plan dialog */}
        <Dialog open={!!viewPlan} onOpenChange={(open) => { if (!open) setViewPlan(null); }}>
          <DialogContent className="max-w-lg">
            {viewPlan && (
              <>
                <DialogHeader>
                  <DialogTitle className="font-mono text-lg">{viewPlan.planNumber}</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={STATUS_CONFIG[viewPlan.status]?.tone ?? 'neutral'}>
                      {STATUS_CONFIG[viewPlan.status]?.label}
                    </Badge>
                    {PAYMENT_STATUS_CONFIG[viewPlan.paymentStatus || 'unpaid'] && (
                      <Badge variant={PAYMENT_STATUS_CONFIG[viewPlan.paymentStatus || 'unpaid'].tone}>
                        {PAYMENT_STATUS_CONFIG[viewPlan.paymentStatus || 'unpaid'].label}
                      </Badge>
                    )}
                    {typeof viewPlan.createdBy === 'object' && (
                      <span className="text-sm text-muted-foreground">
                        by {viewPlan.createdBy.fullName}
                      </span>
                    )}
                  </div>

                  {typeof viewPlan.patientId === 'object' && (
                    <div className="text-sm">
                      <span className="text-muted-foreground">Patient: </span>
                      {viewPlan.patientId.firstName} {viewPlan.patientId.lastName} ({viewPlan.patientId.patientId})
                    </div>
                  )}

                  <div className="divide-y rounded-lg border">
                    {viewPlan.items.map((item, idx) => (
                      <div key={idx} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                        <span className="min-w-0">
                          <Badge variant="neutral" className="mr-1.5 capitalize">{item.type}</Badge>
                          {item.description}
                        </span>
                        <span className="whitespace-nowrap tabular-nums">Le {item.amount.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1 border-t pt-2 text-sm tabular-nums">
                    <div className="flex justify-between">
                      <span>Total</span>
                      <span className="font-semibold">Le {(viewPlan.totalAmount || 0).toLocaleString()}</span>
                    </div>
                    {viewPlan.amountPaid > 0 && (
                      <div className="flex justify-between text-success">
                        <span>Paid</span>
                        <span>Le {viewPlan.amountPaid.toLocaleString()}</span>
                      </div>
                    )}
                    {(viewPlan.balance || 0) > 0 && (
                      <div className="flex justify-between text-warning">
                        <span>Balance</span>
                        <span className="font-semibold">Le {viewPlan.balance.toLocaleString()}</span>
                      </div>
                    )}
                  </div>

                  {viewPlan.notes && (
                    <p className="text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">Notes:</span> {viewPlan.notes}
                    </p>
                  )}
                </div>
                <DialogFooter>
                  <Button
                    variant="outline"
                    className="h-10 gap-1.5"
                    disabled={isPrinting}
                    onClick={() => handlePrint(viewPlan)}
                  >
                    {isPrinting ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <Printer className="h-4 w-4" aria-hidden />
                    )}
                    Print treatment plan
                  </Button>
                  {(viewPlan.balance || 0) > 0.01 && (
                    <Button
                      className="h-10 gap-1.5"
                      onClick={() => { setViewPlan(null); openPayDialog(viewPlan); }}
                    >
                      <DollarSign className="h-4 w-4" aria-hidden /> Collect payment
                    </Button>
                  )}
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>

        {/* Payment dialog */}
        <Dialog open={!!payPlan} onOpenChange={(open) => { if (!open) closePay(); }}>
          <DialogContent className="max-w-md">
            {payPlan && (
              <>
                <DialogHeader>
                  <DialogTitle className="text-lg">Collect payment</DialogTitle>
                  <DialogDescription className="font-mono">{payPlan.planNumber}</DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  {typeof payPlan.patientId === 'object' && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span>{payPlan.patientId.firstName} {payPlan.patientId.lastName}</span>
                      {walletBalance !== null && (
                        <Badge variant="neutral" className="gap-1 tabular-nums">
                          <Wallet className="h-3 w-3" aria-hidden />Wallet Le {walletBalance.toLocaleString()}
                        </Badge>
                      )}
                    </div>
                  )}

                  <div className="space-y-1 rounded-lg border bg-muted/40 p-3 text-sm tabular-nums">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Total</span>
                      <span>Le {(payPlan.totalAmount || 0).toLocaleString()}</span>
                    </div>
                    {payPlan.amountPaid > 0 && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Already paid</span>
                        <span>Le {payPlan.amountPaid.toLocaleString()}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-semibold">
                      <span>Balance due</span>
                      <span>Le {balanceDue.toLocaleString()}</span>
                    </div>
                  </div>

                  {/* Split Payments */}
                  {splits.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <Label>Split payment</Label>
                        <span className="text-xs tabular-nums text-muted-foreground">
                          Le {totalSplitAmount.toLocaleString()} of Le {balanceDue.toLocaleString()}
                        </span>
                      </div>
                      {splits.map((split, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <Input
                            type="number"
                            min="1"
                            step="100"
                            placeholder="Amount"
                            value={split.amount}
                            onChange={(e) => updateSplit(idx, 'amount', e.target.value)}
                            className="h-10 min-w-0 flex-1 tabular-nums"
                            aria-label={`Split ${idx + 1} amount`}
                          />
                          <Select value={split.method} onValueChange={(v) => updateSplit(idx, 'method', v)}>
                            <SelectTrigger className="h-10 w-[130px] shrink-0" aria-label={`Split ${idx + 1} method`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {PAYMENT_METHODS.map((m) => (
                                <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0" onClick={() => removeSplit(idx)} aria-label={`Remove split ${idx + 1}`}>
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Single payment (when no splits) */}
                  {splits.length === 0 && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="pay-amount">Amount (Le)</Label>
                        <Input
                          id="pay-amount"
                          type="number"
                          min="1"
                          step="100"
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          placeholder="Enter amount"
                          className="h-10 tabular-nums"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="pay-method">Payment method</Label>
                        <Select value={payMethod} onValueChange={setPayMethod}>
                          <SelectTrigger id="pay-method" className="h-10">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PAYMENT_METHODS.map((m) => (
                              <SelectItem key={m.value} value={m.value}>
                                {m.label}
                                {m.value === 'wallet' && walletBalance !== null && walletBalance > 0 && (
                                  <span className="ml-1 text-xs text-muted-foreground">(Le {walletBalance.toLocaleString()})</span>
                                )}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  {splits.length === 0 && (
                    <Button variant="outline" className="h-10 gap-1.5" onClick={addSplit}>
                      <Plus className="h-4 w-4" aria-hidden />Split across methods
                    </Button>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="pay-notes">Notes (optional)</Label>
                    <Input
                      id="pay-notes"
                      value={payNotes}
                      onChange={(e) => setPayNotes(e.target.value)}
                      placeholder="Payment notes"
                      className="h-10"
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" className="h-10" onClick={closePay}>
                    Cancel
                  </Button>
                  <Button
                    className="h-10 gap-1.5"
                    disabled={payMutation.isPending || (splits.length === 0 && !payAmount)}
                    onClick={handlePay}
                  >
                    {payMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                    {splits.length > 0 ? `Collect Le ${totalSplitAmount.toLocaleString()}` : (payMethod === 'wallet' ? 'Pay from wallet' : 'Collect payment')}
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </RoleLayout>
  );
}
