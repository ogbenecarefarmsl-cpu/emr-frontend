import { useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import {
  useExpectedAmounts,
  useCreateReconciliation,
  useReconciliations,
} from '@/hooks/useReconciliation';
import { useDailyIncome, useOutstandingBalances } from '@/hooks/useOrders';
import { useExpenditures, useCreateExpenditure, useDeleteExpenditure } from '@/hooks/useExpenditures';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
  Calculator,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Banknote,
  Smartphone,
  TrendingDown,
  Receipt,
  Plus,
  Trash2,
  ShoppingCart,
  FlaskConical,
  Wrench,
  Zap,
  Truck,
  Users,
  Sparkles,
  HelpCircle,
  Wallet,
  CreditCard,
} from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';

const CATEGORIES = [
  { value: 'supplies', label: 'Supplies', icon: ShoppingCart },
  { value: 'reagents', label: 'Reagents', icon: FlaskConical },
  { value: 'equipment', label: 'Equipment', icon: Wrench },
  { value: 'utilities', label: 'Utilities', icon: Zap },
  { value: 'transport', label: 'Transport', icon: TransportIcon },
  { value: 'maintenance', label: 'Maintenance', icon: Wrench },
  { value: 'staff', label: 'Staff', icon: Users },
  { value: 'cleaning', label: 'Cleaning', icon: Sparkles },
  { value: 'other', label: 'Other', icon: HelpCircle },
];

function TransportIcon(props: any) {
  return <Truck {...props} />;
}

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'orange_money', label: 'Orange Money' },
  { value: 'afrimoney', label: 'Afrimoney' },
  { value: 'other', label: 'Other' },
];

export default function DailyReconciliation() {
  const { profile } = useAuth();
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().split('T')[0]
  );
  
  // Reconciliation Form State
  const [actualCash, setActualCash] = useState('');
  const [actualOrangeMoney, setActualOrangeMoney] = useState('');
  const [actualAfrimoney, setActualAfrimoney] = useState('');
  const [notes, setNotes] = useState('');

  // Expenditure Form State
  const [showAddExpenditure, setShowAddExpenditure] = useState(false);
  const [desc, setDesc] = useState('');
  const [amt, setAmt] = useState('');
  const [cat, setCat] = useState('supplies');
  const [payMethod, setPayMethod] = useState('cash');
  const [receiptNum, setReceiptNum] = useState('');
  const [vend, setVend] = useState('');
  const [expNotes, setExpNotes] = useState('');

  const todayStart = new Date(selectedDate);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(selectedDate);
  todayEnd.setHours(23, 59, 59, 999);

  const { data: expected, isLoading: loadingExpected } = useExpectedAmounts(selectedDate);
  const { data: reconciliations } = useReconciliations('all');
  const createReconciliation = useCreateReconciliation();

  const { data: dailyIncome } = useDailyIncome(todayStart.toISOString(), todayEnd.toISOString());
  const todayData = Array.isArray(dailyIncome) && dailyIncome.length > 0 ? dailyIncome[0] : null;

  const { data: outstandingData } = useOutstandingBalances();

  const { data: expenditures, isLoading: loadingExp } = useExpenditures({
    startDate: todayStart.toISOString(),
    endDate: todayEnd.toISOString(),
  });
  const createExpenditure = useCreateExpenditure();
  const deleteExpenditure = useDeleteExpenditure();

  const actualCashNum = parseFloat(actualCash) || 0;
  const actualOrangeNum = parseFloat(actualOrangeMoney) || 0;
  const actualAfriNum = parseFloat(actualAfrimoney) || 0;
  const actualTotal = actualCashNum + actualOrangeNum + actualAfriNum;

  // Expenditures per method — for display purposes only
  const cashExpendituresTotal = Array.isArray(expenditures) 
    ? expenditures.filter(e => e.paymentMethod === 'cash').reduce((sum, e) => sum + (e.amount || 0), 0)
    : 0;

  const orangeExpendituresTotal = Array.isArray(expenditures)
    ? expenditures.filter(e => e.paymentMethod === 'orange_money').reduce((sum, e) => sum + (e.amount || 0), 0)
    : 0;

  const afriExpendituresTotal = Array.isArray(expenditures)
    ? expenditures.filter(e => e.paymentMethod === 'afrimoney').reduce((sum, e) => sum + (e.amount || 0), 0)
    : 0;

  // Net expected cash at hand = backend already deducts per-method expenditures from income
  // Do NOT re-deduct here — that caused double-counting
  const netExpectedCash = expected?.expectedCash || 0;
  const netExpectedOrange = expected?.expectedOrangeMoney || 0;
  const netExpectedAfri = expected?.expectedAfrimoney || 0;
  const netExpectedTotal = netExpectedCash + netExpectedOrange + netExpectedAfri;
  const walletDeposits = expected?.incomeWalletDeposits ?? todayData?.walletDeposits ?? 0;
  const treatmentPlanCollected = expected?.incomeTreatmentPlans ?? todayData?.treatmentPlanPayments ?? 0;

  // Variance = expected − actual: positive = shortage, negative = surplus
  const cashVariance = netExpectedCash - actualCashNum;
  const orangeVariance = netExpectedOrange - actualOrangeNum;
  const afriVariance = netExpectedAfri - actualAfriNum;
  const totalVariance = netExpectedTotal - actualTotal;

  const hasVariance = Math.abs(totalVariance) > 0.01;

  const handleSubmitReconciliation = async () => {
    if (actualCash === '' || actualOrangeMoney === '' || actualAfrimoney === '') {
      toast.error('Please enter all actual amounts (enter 0 if none)');
      return;
    }

    if (hasVariance && !notes) {
      toast.error('Please provide notes explaining the variance');
      return;
    }

    try {
      await createReconciliation.mutateAsync({
        reconciliationDate: new Date(selectedDate),
        actualCash: actualCashNum,
        actualOrangeMoney: actualOrangeNum,
        actualAfrimoney: actualAfriNum,
        notes: notes || undefined,
      });

      toast.success('Reconciliation submitted successfully');
      setActualCash('');
      setActualOrangeMoney('');
      setActualAfrimoney('');
      setNotes('');
    } catch (error: unknown) {
      const axiosError = error as { response?: { data?: { message?: string } } };
      toast.error(axiosError.response?.data?.message || 'Failed to submit reconciliation');
    }
  };

  const handleAddExpenditure = async () => {
    if (!desc.trim()) {
      toast.error('Please enter a description');
      return;
    }
    if (!amt || parseFloat(amt) <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }
    
    try {
      await createExpenditure.mutateAsync({
        description: desc.trim(),
        amount: parseFloat(amt),
        category: cat,
        expenditureDate: new Date(selectedDate),
        paymentMethod: payMethod,
        receiptNumber: receiptNum || undefined,
        vendor: vend || undefined,
        notes: expNotes || undefined,
      });

      toast.success('Expenditure recorded successfully');
      setShowAddExpenditure(false);
      setDesc('');
      setAmt('');
      setCat('supplies');
      setPayMethod('cash');
      setReceiptNum('');
      setVend('');
      setExpNotes('');
    } catch (error: unknown) {
      const axiosError = error as { response?: { data?: { message?: string } } };
      toast.error(axiosError?.response?.data?.message || 'Failed to record expenditure');
    }
  };

  const handleDeleteExpenditure = async (id: string) => {
    if (!confirm('Are you sure you want to delete this expenditure?')) return;
    try {
      await deleteExpenditure.mutateAsync(id);
      toast.success('Expenditure deleted');
    } catch {
      toast.error('Failed to delete expenditure');
    }
  };

  const getCategoryIcon = (categoryVal: string) => {
    const found = CATEGORIES.find((c) => c.value === categoryVal);
    return found ? found.icon : HelpCircle;
  };

  const todayReconciliation = reconciliations?.find((r: any) => {
    const recDate = new Date(r.reconciliationDate).toISOString().split('T')[0];
    return recDate === selectedDate;
  });

  const statusVariant: Record<string, 'warning' | 'success' | 'critical'> = {
    pending: 'warning',
    approved: 'success',
    rejected: 'critical',
  };

  const varianceClass = (v: number) => (v > 0 ? 'text-critical' : v < 0 ? 'text-success' : '');
  const grossCollected = (expected?.incomeCash || 0) + (expected?.incomeOrangeMoney || 0) + (expected?.incomeAfrimoney || 0);
  const expensesTotal = cashExpendituresTotal + orangeExpendituresTotal + afriExpendituresTotal;
  const outstandingTotal = outstandingData?.summary?.totalOutstanding || 0;

  return (
    <RoleLayout
      title="Daily reconciliation"
      subtitle="Count the drawer at the end of the day and record expenses"
      role="receptionist"
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Label htmlFor="recon-date" className="text-sm text-muted-foreground">Date</Label>
          <Input
            id="recon-date"
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            max={new Date().toISOString().split('T')[0]}
            className="h-10 w-44 tabular-nums"
          />
        </div>

        {/* Summary */}
        <StatGrid className="xl:grid-cols-4">
          <StatTile
            label="Net expected total"
            icon={Calculator}
            value={`Le ${netExpectedTotal.toLocaleString()}`}
            hint={grossCollected > 0
              ? `Le ${grossCollected.toLocaleString()} collected − Le ${(expected?.totalExpenditures || expensesTotal).toLocaleString()} expenses`
              : 'Collected minus expenses'}
          />
          <StatTile
            label="Collected today"
            icon={Banknote}
            value={`Le ${(todayData?.totalIncome || 0).toLocaleString()}`}
            hint={`From ${todayData?.paymentCount || 0} payments`}
          />
          <StatTile label="Expected cash" icon={Banknote} value={`Le ${netExpectedCash.toLocaleString()}`} hint="After cash expenses" />
          <StatTile label="Expected mobile money" icon={Smartphone} value={`Le ${(netExpectedOrange + netExpectedAfri).toLocaleString()}`} hint="Orange Money and Afrimoney" />
        </StatGrid>

        <StatGrid className="xl:grid-cols-4">
          <StatTile
            label="Expenses"
            icon={Receipt}
            value={`Le ${expensesTotal.toLocaleString()}`}
            hint={`${Array.isArray(expenditures) ? expenditures.length : 0} items`}
          />
          <StatTile label="Wallet deposits" icon={Wallet} value={`Le ${walletDeposits.toLocaleString()}`} hint="Included by payment method" />
          <StatTile label="Treatment plans" icon={CreditCard} value={`Le ${treatmentPlanCollected.toLocaleString()}`} hint="Paid or partly paid today" />
          <StatTile
            label="Outstanding"
            icon={TrendingDown}
            value={`Le ${outstandingTotal.toLocaleString()}`}
            hint="All unpaid balances"
            tone={outstandingTotal > 0 ? 'warning' : 'default'}
          />
        </StatGrid>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Expenditures Section */}
          <Panel
            title="Expenses"
            count={Array.isArray(expenditures) ? expenditures.length : undefined}
            flush
            actions={
              <Button variant="outline" className="h-10 gap-1.5" onClick={() => setShowAddExpenditure(true)} disabled={!!todayReconciliation}>
                <Plus className="h-4 w-4" aria-hidden /> Add expense
              </Button>
            }
          >
            {loadingExp ? (
              <div className="space-y-2 p-4">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}
              </div>
            ) : Array.isArray(expenditures) && expenditures.length > 0 ? (
              <div>
                {expenditures.map((exp: any) => {
                  const CatIcon = getCategoryIcon(exp.category);
                  return (
                    <div key={exp._id || exp.id} className="border-b px-4 py-3 text-sm last:border-b-0">
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 font-medium">{exp.description}</p>
                        <p className="whitespace-nowrap font-semibold tabular-nums">Le {Number(exp.amount).toLocaleString()}</p>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1 capitalize"><CatIcon className="h-3.5 w-3.5" aria-hidden /> {exp.category}</span>
                          <span className="capitalize">{exp.paymentMethod?.replace(/_/g, ' ')}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {exp.flagged && (
                            <Badge variant="critical">Flagged</Badge>
                          )}
                          {!todayReconciliation && !exp.flagged && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteExpenditure(exp._id || exp.id)}
                              className="h-10 w-10 text-muted-foreground hover:text-critical"
                              aria-label={`Delete expense ${exp.description}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                      {exp.flagged && exp.flagReason && (
                        <p className="mt-2 w-full rounded-md bg-critical/10 p-2 text-xs text-critical">
                          <span className="font-semibold">Admin flag:</span> {exp.flagReason}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon={Receipt}
                title="No expenses recorded"
                description={todayReconciliation ? 'This day is already reconciled.' : 'Add anything paid out of the cash drawer today.'}
              />
            )}
          </Panel>

          {/* Reconciliation Form */}
          <Panel title="Drawer count">
            {todayReconciliation ? (
              <div className="rounded-lg border bg-muted/40 p-4">
                <div className="mb-2 flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-success" aria-hidden />
                  <p className="font-medium">Reconciliation already submitted</p>
                </div>
                <p className="mb-3 text-sm tabular-nums text-muted-foreground">
                  Submitted on {format(new Date(todayReconciliation.submittedAt), 'MMM dd, yyyy HH:mm')}
                </p>
                <div className="flex items-center justify-between gap-3">
                  <Badge variant={statusVariant[todayReconciliation.status] ?? 'neutral'} className="capitalize">
                    {todayReconciliation.status}
                  </Badge>
                  {todayReconciliation.reviewNotes && (
                    <span className="max-w-[200px] truncate text-right text-xs text-muted-foreground">
                      Notes: {todayReconciliation.reviewNotes}
                    </span>
                  )}
                </div>
              </div>
            ) : loadingExpected ? (
              <div className="space-y-3">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : (
              <div className="space-y-4">
                {/* Actual Amounts */}
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">Enter what is in the drawer now, after expenses.</p>
                  <div className="space-y-1.5">
                    <Label htmlFor="actual-cash">Cash (Le)</Label>
                    <Input
                      id="actual-cash"
                      type="number"
                      placeholder="0.00"
                      value={actualCash}
                      onChange={(e) => setActualCash(e.target.value)}
                      min="0"
                      step="0.01"
                      className="h-10 tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="actual-orange">Orange Money (Le)</Label>
                    <Input
                      id="actual-orange"
                      type="number"
                      placeholder="0.00"
                      value={actualOrangeMoney}
                      onChange={(e) => setActualOrangeMoney(e.target.value)}
                      min="0"
                      step="0.01"
                      className="h-10 tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="actual-afri">Afrimoney (Le)</Label>
                    <Input
                      id="actual-afri"
                      type="number"
                      placeholder="0.00"
                      value={actualAfrimoney}
                      onChange={(e) => setActualAfrimoney(e.target.value)}
                      min="0"
                      step="0.01"
                      className="h-10 tabular-nums"
                    />
                  </div>
                </div>

                {/* Variance Display */}
                {(actualCash || actualOrangeMoney || actualAfrimoney) && (
                  <div
                    className={cn(
                      'rounded-lg border p-4',
                      hasVariance ? 'border-warning/30 bg-warning/10' : 'border-success/30 bg-success/10'
                    )}
                  >
                    <div className="mb-3 flex items-center gap-2">
                      {hasVariance ? (
                        <>
                          <AlertTriangle className="h-5 w-5 text-warning" aria-hidden />
                          <h4 className="font-medium">Difference found</h4>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-5 w-5 text-success" aria-hidden />
                          <h4 className="font-medium">Balanced</h4>
                        </>
                      )}
                    </div>
                    <div className="space-y-2 text-sm tabular-nums">
                      <div className="flex justify-between gap-3">
                        <span className="text-muted-foreground">Cash</span>
                        <span className={cn('text-right font-medium', varianceClass(cashVariance))}>
                          {cashVariance > 0 ? '+' : ''}Le {cashVariance.toLocaleString()}
                          {cashVariance > 0 ? ' (shortage)' : cashVariance < 0 ? ' (surplus)' : ''}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-muted-foreground">Orange Money</span>
                        <span className={cn('text-right font-medium', varianceClass(orangeVariance))}>
                          {orangeVariance > 0 ? '+' : ''}Le {orangeVariance.toLocaleString()}
                          {orangeVariance > 0 ? ' (shortage)' : orangeVariance < 0 ? ' (surplus)' : ''}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-muted-foreground">Afrimoney</span>
                        <span className={cn('text-right font-medium', varianceClass(afriVariance))}>
                          {afriVariance > 0 ? '+' : ''}Le {afriVariance.toLocaleString()}
                          {afriVariance > 0 ? ' (shortage)' : afriVariance < 0 ? ' (surplus)' : ''}
                        </span>
                      </div>
                      <div className="mt-2 flex justify-between gap-3 border-t pt-2 font-semibold">
                        <span>Total difference</span>
                        <span className={cn('text-right', varianceClass(totalVariance))}>
                          {totalVariance > 0 ? '+' : ''}Le {totalVariance.toLocaleString()}
                          {totalVariance > 0 ? ' shortage' : totalVariance < 0 ? ' surplus' : ' balanced'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Notes */}
                {hasVariance && (
                  <div className="space-y-1.5">
                    <Label htmlFor="recon-notes">
                      Notes <span className="text-critical">*</span>
                    </Label>
                    <Textarea
                      id="recon-notes"
                      placeholder="Explain the difference (required)"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      rows={3}
                    />
                  </div>
                )}

                <Button
                  onClick={handleSubmitReconciliation}
                  disabled={createReconciliation.isPending}
                  className="h-11 w-full gap-2"
                >
                  {createReconciliation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Calculator className="h-4 w-4" aria-hidden />
                  )}
                  Submit reconciliation
                </Button>
              </div>
            )}
          </Panel>
        </div>
      </div>

      {/* Add Expenditure Dialog */}
      <Dialog open={showAddExpenditure} onOpenChange={setShowAddExpenditure}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-lg">Record an expense</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="exp-desc">Description</Label>
              <Input id="exp-desc" className="h-10" placeholder="What was bought or paid for?" value={desc} onChange={e => setDesc(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="exp-amount">Amount (Le)</Label>
                <Input id="exp-amount" className="h-10 tabular-nums" type="number" min="0" value={amt} onChange={e => setAmt(e.target.value)} placeholder="0" />
              </div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select value={cat} onValueChange={setCat}>
                  <SelectTrigger className="h-10"><SelectValue/></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Payment method</Label>
                <Select value={payMethod} onValueChange={setPayMethod}>
                  <SelectTrigger className="h-10"><SelectValue/></SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="exp-receipt">Receipt or invoice number</Label>
                <Input id="exp-receipt" className="h-10" value={receiptNum} onChange={e => setReceiptNum(e.target.value)} placeholder="Optional" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-vendor">Vendor</Label>
              <Input id="exp-vendor" className="h-10" value={vend} onChange={e => setVend(e.target.value)} placeholder="Optional" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-notes">Notes</Label>
              <Textarea id="exp-notes" value={expNotes} onChange={e => setExpNotes(e.target.value)} placeholder="Optional" rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setShowAddExpenditure(false)}>Cancel</Button>
            <Button className="h-10 gap-2" onClick={handleAddExpenditure} disabled={createExpenditure.isPending}>
              {createExpenditure.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              Save expense
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}
