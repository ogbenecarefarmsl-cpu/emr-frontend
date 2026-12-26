import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { billingService, type TillSession } from '@/services/billingService';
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
import { LoadError } from '@/components/dashboard/LoadError';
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

function localDateKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Cash the till should hold at close (float + cash taken − cash paid out), as the server computes it. */
function tillDrawer(t: TillSession): number {
  return t.expectedInDrawer ?? round2(t.expected.cash - (t.cashExpenditures ?? 0));
}

/** counted − expected: positive = over, negative = short (same sign as the till close-out). */
function formatVariance(v: number): string {
  if (Math.abs(v) < 0.01) return 'Matches';
  return v > 0 ? `Le ${v.toLocaleString()} over` : `Le ${(-v).toLocaleString()} short`;
}

export default function DailyReconciliation() {
  const { profile } = useAuth();
  const [selectedDate, setSelectedDate] = useState(localDateKey());
  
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

  const { data: expected, isLoading: loadingExpectedPayments } = useExpectedAmounts(selectedDate);
  // The till close-outs are the single source of truth for what should be in hand.
  const tillDay = useQuery({
    queryKey: ['tills', 'day', selectedDate],
    queryFn: () => billingService.getTillDay(selectedDate),
    staleTime: 15_000,
  });
  const tills: TillSession[] = tillDay.data?.sessions ?? [];
  const openTills = tills.filter((t) => t.status === 'open');
  const loadingExpected = loadingExpectedPayments || tillDay.isLoading;
  const reconciliationsQuery = useReconciliations('all');
  const reconciliations = reconciliationsQuery.data;
  const createReconciliation = useCreateReconciliation();

  const { data: dailyIncome } = useDailyIncome(todayStart.toISOString(), todayEnd.toISOString());
  const todayData = Array.isArray(dailyIncome)
    ? dailyIncome.find((row: any) => {
        if (row?.dateKey) return row.dateKey === selectedDate;
        const id = row?._id;
        return id?.year
          ? `${id.year}-${String(id.month).padStart(2, '0')}-${String(id.day).padStart(2, '0')}` === selectedDate
          : false;
      }) ?? null
    : null;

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

  // Expected = the sum of the day's tills (what the server records on submit): cash is what
  // the drawers should hold (floats + cash taken − cash paid out), mobile money per method.
  const netExpectedCash = round2(tills.reduce((sum, t) => sum + tillDrawer(t), 0));
  const netExpectedOrange = round2(tillDay.data?.totals.orange_money ?? 0);
  const netExpectedAfri = round2(tillDay.data?.totals.afrimoney ?? 0);
  const netExpectedTotal = round2(netExpectedCash + netExpectedOrange + netExpectedAfri);
  const closedTills = tills.filter((t) => t.status === 'closed' && t.counted);
  const countedFromTills = {
    cash: round2(closedTills.reduce((s, t) => s + (t.counted?.cash ?? 0), 0)),
    orange_money: round2(closedTills.reduce((s, t) => s + (t.counted?.orange_money ?? 0), 0)),
    afrimoney: round2(closedTills.reduce((s, t) => s + (t.counted?.afrimoney ?? 0), 0)),
  };
  const applyShiftCounts = () => {
    setActualCash(String(countedFromTills.cash));
    setActualOrangeMoney(String(countedFromTills.orange_money));
    setActualAfrimoney(String(countedFromTills.afrimoney));
  };
  const walletDeposits = expected?.incomeWalletDeposits ?? todayData?.walletDeposits ?? 0;
  const treatmentPlanCollected = expected?.incomeTreatmentPlans ?? todayData?.treatmentPlanPayments ?? 0;

  // Variance = counted − expected: positive = over, negative = short (same as the till close-out)
  const cashVariance = round2(actualCashNum - netExpectedCash);
  const orangeVariance = round2(actualOrangeNum - netExpectedOrange);
  const afriVariance = round2(actualAfriNum - netExpectedAfri);
  const totalVariance = round2(actualTotal - netExpectedTotal);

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

      toast.success(rejectedReconciliation ? 'New count submitted for review' : 'Reconciliation submitted successfully');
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

  const todayReconciliation = reconciliations?.find((r: any) => localDateKey(new Date(r.reconciliationDate)) === selectedDate);
  // A rejected count may be done again; pending and approved days are closed.
  const rejectedReconciliation = todayReconciliation?.status === 'rejected' ? todayReconciliation : null;
  const dayClosed = !!todayReconciliation && !rejectedReconciliation;

  const statusVariant: Record<string, 'warning' | 'success' | 'critical'> = {
    pending: 'warning',
    approved: 'success',
    rejected: 'critical',
  };

  // short (negative) is the problem; over is flagged too but less severe
  const varianceClass = (v: number) => (v < -0.009 ? 'text-critical' : v > 0.009 ? 'text-warning' : '');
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
            max={localDateKey()}
            className="h-10 w-44 tabular-nums"
          />
        </div>

        {/* Summary */}
        <StatGrid className="xl:grid-cols-4">
          <StatTile
            label="Net expected total"
            icon={Calculator}
            value={`Le ${netExpectedTotal.toLocaleString()}`}
            hint={`From ${tills.length} shift${tills.length === 1 ? '' : 's'} · floats included, cash expenses taken out`}
          />
          <StatTile
            label="Collected today"
            icon={Banknote}
            value={`Le ${(todayData?.totalIncome || 0).toLocaleString()}`}
            hint={`From ${todayData?.paymentCount || 0} payments`}
          />
          <StatTile label="Expected cash in drawers" icon={Banknote} value={`Le ${netExpectedCash.toLocaleString()}`} hint="Floats + cash taken − cash paid out" />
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

        <Panel
          title="Shifts (tills) for this day"
          description="Each cashier counts their own till when they end their shift. This page adds them up."
          count={tills.length}
          flush
        >
          {tillDay.isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : tillDay.isError ? (
            <EmptyState
              icon={AlertTriangle}
              title="Shifts could not load"
              action={<Button variant="outline" className="h-10" onClick={() => tillDay.refetch()}>Try again</Button>}
            />
          ) : tills.length === 0 ? (
            <EmptyState icon={Banknote} title="No shifts on this day" description="A shift starts with the cashier's first payment." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-4 py-2 font-medium">Cashier</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                    <th className="px-4 py-2 text-right font-medium">Float</th>
                    <th className="px-4 py-2 text-right font-medium">Cash expected</th>
                    <th className="px-4 py-2 text-right font-medium">Mobile money</th>
                    <th className="px-4 py-2 text-right font-medium">Counted</th>
                    <th className="px-4 py-2 text-right font-medium">Difference</th>
                  </tr>
                </thead>
                <tbody>
                  {tills.map((t) => {
                    const counted = t.counted ? round2(t.counted.cash + t.counted.orange_money + t.counted.afrimoney) : null;
                    const v = t.variance?.total ?? null;
                    return (
                      <tr key={t._id} className="border-b last:border-b-0 tabular-nums">
                        <td className="px-4 py-2">
                          <span className="font-medium">{t.cashierName}</span>
                          <span className="block text-xs text-muted-foreground">
                            {format(new Date(t.openedAt), 'HH:mm')}
                            {t.closedAt ? `–${format(new Date(t.closedAt), 'HH:mm')}` : ''}
                          </span>
                        </td>
                        <td className="px-4 py-2">
                          <Badge variant={t.status === 'open' ? 'warning' : 'success'}>{t.status === 'open' ? 'Still open' : 'Closed'}</Badge>
                        </td>
                        <td className="px-4 py-2 text-right">Le {(t.openingFloat || 0).toLocaleString()}</td>
                        <td className="px-4 py-2 text-right">Le {tillDrawer(t).toLocaleString()}</td>
                        <td className="px-4 py-2 text-right">Le {round2(t.expected.orange_money + t.expected.afrimoney).toLocaleString()}</td>
                        <td className="px-4 py-2 text-right">{counted === null ? '—' : `Le ${counted.toLocaleString()}`}</td>
                        <td className={cn('px-4 py-2 text-right', v === null ? '' : varianceClass(v))}>{v === null ? '—' : formatVariance(v)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {openTills.length > 0 && (
            <p className="border-t px-4 py-2 text-xs text-warning">
              {openTills.length} shift{openTills.length === 1 ? ' is' : 's are'} still open. Ask {openTills.length === 1 ? 'that cashier' : 'those cashiers'} to count and end the shift before you sign off the day.
            </p>
          )}
        </Panel>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Expenditures Section */}
          <Panel
            title="Expenses"
            count={Array.isArray(expenditures) ? expenditures.length : undefined}
            flush
            actions={
              <Button variant="outline" className="h-10 gap-1.5" onClick={() => setShowAddExpenditure(true)} disabled={dayClosed}>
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
                          {!dayClosed && !exp.flagged && (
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
                description={dayClosed ? 'This day is already reconciled.' : 'Add anything paid out of the cash drawer today.'}
              />
            )}
          </Panel>

          {/* Reconciliation Form */}
          <Panel title="Drawer count">
            {reconciliationsQuery.isLoadingError ? (
              <LoadError
                title="Could not check whether this day was already submitted"
                error={reconciliationsQuery.error}
                onRetry={() => reconciliationsQuery.refetch()}
              />
            ) : dayClosed ? (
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
            ) : loadingExpected || reconciliationsQuery.isLoading ? (
              <div className="space-y-3">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : (
              <div className="space-y-4">
                {rejectedReconciliation && (
                  <div role="alert" className="rounded-lg border border-critical/30 bg-critical/10 p-4 text-sm">
                    <p className="font-medium text-critical">This count was rejected. Count again and submit a new one.</p>
                    <p className="mt-2 whitespace-pre-wrap">
                      <span className="font-medium">Reason:</span> {rejectedReconciliation.reviewNotes || 'No reason was given. Ask the admin.'}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Rejected by {rejectedReconciliation.reviewedBy?.fullName || 'an admin'}
                      {rejectedReconciliation.reviewedAt && ` on ${format(new Date(rejectedReconciliation.reviewedAt), 'MMM dd, yyyy HH:mm')}`}
                    </p>
                    <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                      You counted Le {Number(rejectedReconciliation.actualTotal || 0).toLocaleString()}: cash Le {Number(rejectedReconciliation.actualCash || 0).toLocaleString()},
                      {' '}Orange Money Le {Number(rejectedReconciliation.actualOrangeMoney || 0).toLocaleString()},
                      {' '}Afrimoney Le {Number(rejectedReconciliation.actualAfrimoney || 0).toLocaleString()}
                    </p>
                  </div>
                )}
                {/* Actual Amounts */}
                <div className="space-y-3">
                  <p className="text-sm text-muted-foreground">Enter what is in hand for the whole day (all drawers and phones), after expenses.</p>
                  {closedTills.length > 0 && (
                    <Button type="button" variant="outline" className="h-10 w-full" onClick={applyShiftCounts}>
                      Use the shift counts (Le {round2(countedFromTills.cash + countedFromTills.orange_money + countedFromTills.afrimoney).toLocaleString()} from {closedTills.length} closed shift{closedTills.length === 1 ? '' : 's'})
                    </Button>
                  )}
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
                          {formatVariance(cashVariance)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-muted-foreground">Orange Money</span>
                        <span className={cn('text-right font-medium', varianceClass(orangeVariance))}>
                          {formatVariance(orangeVariance)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3">
                        <span className="text-muted-foreground">Afrimoney</span>
                        <span className={cn('text-right font-medium', varianceClass(afriVariance))}>
                          {formatVariance(afriVariance)}
                        </span>
                      </div>
                      <div className="mt-2 flex justify-between gap-3 border-t pt-2 font-semibold">
                        <span>Total difference</span>
                        <span className={cn('text-right', varianceClass(totalVariance))}>
                          {formatVariance(totalVariance)}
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
                  {rejectedReconciliation ? 'Submit again' : 'Submit reconciliation'}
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
