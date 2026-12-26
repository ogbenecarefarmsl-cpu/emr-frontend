import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useAddPayment, useDailyIncome, useOrdersPage, useOutstandingBalances, usePaymentHistory, usePaymentStats } from '@/hooks/useOrders';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { paymentsAPI } from '@/services/api';
import { paymentService } from '@/services/paymentService';
import { prescriptionService } from '@/services/prescriptionService';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Search, CreditCard, Banknote, Smartphone, Check, Loader2, Receipt, TrendingUp, Calendar, History, Plus, X } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { LoadError } from '@/components/dashboard/LoadError';
import { endOfDay, format, startOfDay, subDays } from 'date-fns';
import { cn } from '@/lib/utils';
import { apiErrorMessage } from '@/lib/apiError';
import { buildPaymentRows, type PaymentRow, type PaymentRowStatus } from '@/utils/paymentRows';
import { PendingOrders } from '@/components/reception/PendingOrders';

const ORDERS_LIMIT = 100;
/** GET /payments returns at most this many rows. */
const PAYMENTS_LIMIT = 200;

const STATUS_BADGE: Record<PaymentRowStatus, { label: string; variant: 'success' | 'warning' | 'info' | 'neutral' }> = {
  pending: { label: 'Pending', variant: 'warning' },
  partial: { label: 'Partial', variant: 'warning' },
  paid: { label: 'Paid', variant: 'success' },
  insurance: { label: 'Billed to insurance', variant: 'info' },
  refunded: { label: 'Refunded', variant: 'neutral' },
  part_refunded: { label: 'Part refunded', variant: 'neutral' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

/** Money received by any other method, e.g. a settled insurance claim. */
const otherIncome = (day: any) =>
  Math.round((day.totalIncome - (day.cashPayments || 0) - (day.orangeMoneyPayments || 0) - (day.afrimoneyPayments || 0)) * 100) / 100;

const TYPE_LABEL: Record<string, string> = { lab: 'Test', pharmacy: 'Pharmacy order' };

export default function PaymentsPage() {
  const navigate = useNavigate();
  const { profile, primaryRole } = useAuth();
  const currentRole = primaryRole === 'admin' ? 'admin' : 'receptionist';
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [searchParams] = useSearchParams();
  // ?search= (e.g. the debtor "Collect" link passes the patient code) pre-fills the filter.
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('search') ?? '');
  const [selectedOrder, setSelectedOrder] = useState<PaymentRow | null>(null);
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [splitRows, setSplitRows] = useState<Array<{ method: string; amount: string }>>([
    { method: 'cash', amount: '' },
  ]);
  const [historyRow, setHistoryRow] = useState<PaymentRow | null>(null);
  const [dateRange, setDateRange] = useState<string>('today');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  
  const search = useDebouncedValue(searchTerm.trim());
  const ordersQuery = useOrdersPage({
    page: 1,
    limit: ORDERS_LIMIT,
    search: search || undefined,
    paymentStatus: ['pending', 'partial', 'paid'].includes(paymentFilter) ? paymentFilter : undefined,
  });
  const paymentsQuery = useQuery({
    queryKey: ['payments'],
    queryFn: () => paymentsAPI.getAll(),
  });
  const pendingRxQuery = useQuery({
    queryKey: ['prescriptions', 'pending-payment'],
    queryFn: () => prescriptionService.findPendingPayment(),
  });
  const listQueries = [ordersQuery, paymentsQuery, pendingRxQuery];
  const isLoading = listQueries.some((q) => q.isLoading);
  const failedList = listQueries.find((q) => q.isLoadingError);
  const addPayment = useAddPayment();

  const orderHistory = usePaymentHistory(historyRow?.kind === 'order' ? historyRow.id : '');
  const billHistory = useQuery({
    queryKey: ['payment-history', historyRow?.kind, historyRow?.id],
    queryFn: async () => {
      if (historyRow!.kind === 'prescription') return paymentService.findByPrescription(historyRow!.id);
      const visitPayments = await paymentService.findByVisit(historyRow!.visitId!);
      return visitPayments.filter((p) => p.paymentType === 'consultation');
    },
    enabled: historyRow?.kind === 'prescription' || (historyRow?.kind === 'consultation' && !!historyRow.visitId),
  });
  const history = historyRow?.kind === 'order' ? orderHistory : billHistory;
  const paymentHistory: any[] = Array.isArray(history.data) ? history.data : [];

  // Get date range for stats
  const getDateRange = () => {
    // Whole-day bounds: a live timestamp here changes the query key on every render and refetches nonstop.
    const end = endOfDay(new Date()).toISOString();
    let start = startOfDay(new Date());
    
    switch (dateRange) {
      case 'week':
        start = subDays(start, 6);
        break;
      case 'month':
        start = subDays(start, 29);
        break;
    }
    
    return { start: start.toISOString(), end };
  };
  
  const { start, end } = getDateRange();
  const todayStart = startOfDay(new Date()).toISOString();
  const rangeStats = usePaymentStats(start, end);
  const todayStats = usePaymentStats(todayStart, end);
  const dailyQuery = useDailyIncome(start, end);
  const outstandingQuery = useOutstandingBalances();
  const statQueries = [rangeStats, todayStats, dailyQuery, outstandingQuery];
  const failedStat = statQueries.find((q) => q.isLoadingError);
  const dailyIncome: any[] = Array.isArray(dailyQuery.data) ? dailyQuery.data : [];
  const outstanding = outstandingQuery.data?.summary;
  const unpaidOrderCount = (outstanding?.pendingCount || 0) + (outstanding?.partialCount || 0);
  const rangeLabel = dateRange === 'today' ? 'today' : dateRange === 'week' ? '7 days' : '30 days';
  const rangePaymentCount = dailyIncome.reduce((sum, day) => sum + (day.paymentCount || 0), 0);
  const money = (query: { isLoading: boolean }, value: number | undefined) =>
    query.isLoading ? '…' : `Le ${Number(value || 0).toLocaleString()}`;

  const rows = buildPaymentRows({
    orders: ordersQuery.data?.orders,
    payments: Array.isArray(paymentsQuery.data) ? paymentsQuery.data : [],
    pendingPrescriptions: Array.isArray(pendingRxQuery.data) ? pendingRxQuery.data : [],
  });
  const filteredRows = rows.filter((row) => {
    if (paymentFilter === 'refunded') {
      if (row.status !== 'refunded' && row.status !== 'part_refunded') return false;
    } else if (paymentFilter !== 'all' && row.status !== paymentFilter) {
      return false;
    }
    // The server already searched the orders, including ones older than this list.
    if (!search || row.kind === 'order') return true;
    const haystack = [row.number, row.patient.firstName, row.patient.lastName, row.patient.patientId].join(' ').toLowerCase();
    return search.toLowerCase().split(/\s+/).every((word) => haystack.includes(word));
  });
  const ordersTotal = ordersQuery.data?.total ?? 0;

  const handleProcessPayment = async () => {
    if (!selectedOrder || isProcessingPayment || addPayment.isPending) return;
    setIsProcessingPayment(true);

    const orderId = selectedOrder.id;
    const orderTotal = selectedOrder.total;
    const alreadyPaid = selectedOrder.paid;
    const remaining = selectedOrder.balance;

    const validRows = splitRows.filter(r => r.method && parseFloat(r.amount) > 0);
    if (validRows.length === 0) {
      toast.error('Enter at least one payment amount');
      setIsProcessingPayment(false);
      return;
    }
    const splitTotal = validRows.reduce((s, r) => s + parseFloat(r.amount), 0);
    if (splitTotal > remaining + 0.001) {
      toast.error(`Total Le ${splitTotal.toLocaleString()} exceeds remaining balance Le ${remaining.toLocaleString()}`);
      setIsProcessingPayment(false);
      return;
    }

    try {
      for (const row of validRows) {
        await addPayment.mutateAsync({
          orderId,
          data: { amount: parseFloat(row.amount), paymentMethod: row.method },
        });
      }
      
      const newTotalPaid = alreadyPaid + splitTotal;
      const isFullyPaid = newTotalPaid >= orderTotal - 0.001;
      
      toast.success(`Payment of Le ${splitTotal.toLocaleString()} recorded`);
      setShowPaymentDialog(false);
      setSelectedOrder(null);
      setSplitRows([{ method: 'cash', amount: '' }]);
      
      // Navigate to receipt page if fully paid
      if (isFullyPaid) {
        setTimeout(() => {
          navigate(`/reception/receipt/${orderId}`);
        }, 500);
      }
    } catch (error: unknown) {
      toast.error(apiErrorMessage(error, 'Failed to process payment'));
    } finally {
      setIsProcessingPayment(false);
    }
  };

  return (
    <RoleLayout 
      title="Payments" 
      subtitle="Pending clinical payments, wallet collections, receipts and daily income"
      role={currentRole as any}
      userName={profile?.fullName}
    >
      <div className="space-y-4">
      <PendingOrders />

      {/* Date range */}
      <div className="flex flex-wrap items-center gap-3">
        <Calendar className="h-4 w-4 text-muted-foreground" aria-hidden />
        <Select value={dateRange} onValueChange={setDateRange}>
          <SelectTrigger className="h-10 w-48" aria-label="Date range">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="week">Last 7 days</SelectItem>
            <SelectItem value="month">Last 30 days</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Financial summary */}
      {failedStat ? (
        <section className="rounded-lg border bg-card">
          <LoadError
            title="Payment totals could not be loaded"
            error={failedStat.error}
            onRetry={() => statQueries.filter((q) => q.isError).forEach((q) => q.refetch())}
          />
        </section>
      ) : (
      <StatGrid className="xl:grid-cols-4">
        <StatTile
          label="Paid today"
          value={money(todayStats, todayStats.data?.paidRevenue)}
          icon={Banknote}
          hint="Money received today, all services"
        />
        {dateRange !== 'today' && (
          <StatTile
            label={`Collected (${rangeLabel})`}
            value={money(rangeStats, rangeStats.data?.paidRevenue)}
            icon={Banknote}
            hint={`${rangePaymentCount} payment${rangePaymentCount === 1 ? '' : 's'}`}
          />
        )}
        {dateRange !== 'today' && (
          <StatTile
            label="Average daily income"
            icon={TrendingUp}
            value={money(dailyQuery, dailyIncome.length > 0
              ? Math.round(dailyIncome.reduce((sum, day) => sum + day.totalIncome, 0) / dailyIncome.length)
              : 0)}
            hint={`Over ${dailyIncome.length} day${dailyIncome.length === 1 ? '' : 's'} with payments`}
          />
        )}
        <StatTile
          label="Unpaid orders"
          value={money(outstandingQuery, outstanding?.totalOutstanding)}
          icon={CreditCard}
          tone={unpaidOrderCount > 0 ? 'warning' : 'default'}
          hint={`${unpaidOrderCount} unpaid or part-paid, any date. Orders only`}
        />
      </StatGrid>
      )}

      {/* Daily income breakdown */}
      {!failedStat && dailyIncome.length > 0 && (
        <Panel title="Daily income" description={dailyIncome.length > 7 ? `Latest 7 of ${dailyIncome.length} days with payments` : 'Days with payments'} flush>
          <div className="divide-y">
            {dailyIncome.slice(0, 7).map((day: any, index: number) => (
              <div key={index} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium tabular-nums">{format(new Date(day.date), 'EEE, MMM dd')}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">{day.paymentCount} payment{day.paymentCount !== 1 ? 's' : ''}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end sm:gap-4">
                  <div className="flex flex-wrap gap-2">
                    {day.cashPayments > 0 && (
                      <Badge variant="neutral" className="gap-1 tabular-nums">
                        <Banknote className="h-3 w-3" aria-hidden />
                        Cash Le {day.cashPayments.toLocaleString()}
                      </Badge>
                    )}
                    {day.orangeMoneyPayments > 0 && (
                      <Badge variant="neutral" className="gap-1 tabular-nums">
                        <Smartphone className="h-3 w-3" aria-hidden />
                        Orange Le {day.orangeMoneyPayments.toLocaleString()}
                      </Badge>
                    )}
                    {day.afrimoneyPayments > 0 && (
                      <Badge variant="neutral" className="gap-1 tabular-nums">
                        <Smartphone className="h-3 w-3" aria-hidden />
                        Afrimoney Le {day.afrimoneyPayments.toLocaleString()}
                      </Badge>
                    )}
                    {otherIncome(day) > 0 && (
                      <Badge variant="neutral" className="tabular-nums">Other Le {otherIncome(day).toLocaleString()}</Badge>
                    )}
                  </div>
                  <p className="min-w-[100px] text-right text-sm font-semibold tabular-nums">
                    Le {day.totalIncome.toLocaleString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 basis-full sm:basis-auto sm:max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            placeholder="Patient name, code or bill number"
            aria-label="Search payments"
            className="h-10 pl-10"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>
        <Select value={paymentFilter} onValueChange={setPaymentFilter}>
          <SelectTrigger className="h-10 w-48" aria-label="Payment status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All payments</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
            <SelectItem value="partial">Partial</SelectItem>
            <SelectItem value="insurance">Billed to insurance</SelectItem>
            <SelectItem value="refunded">Refunded</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Payments table */}
      <section className="overflow-hidden rounded-lg border bg-card">
        {isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : failedList ? (
          <LoadError
            title="Payments could not be loaded"
            error={failedList.error}
            onRetry={() => listQueries.filter((q) => q.isError).forEach((q) => q.refetch())}
          />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No payments found"
            description={searchTerm || paymentFilter !== 'all' ? 'Clear the filters to see all bills.' : 'Bills show up here once services are ordered.'}
            action={searchTerm || paymentFilter !== 'all' ? (
              <Button variant="outline" className="h-10" onClick={() => { setSearchTerm(''); setPaymentFilter('all'); }}>
                Clear filters
              </Button>
            ) : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
          <table className="data-table min-w-[1000px]">
            <thead>
              <tr>
                <th>Bill #</th>
                <th>Patient</th>
                <th>Type</th>
                <th className="!text-right">Total</th>
                <th className="!text-right">Paid</th>
                <th className="!text-right">Balance</th>
                <th>Last method</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => {
                const badge = STATUS_BADGE[row.status] ?? { label: row.status, variant: 'neutral' as const };
                return (
                  <tr key={row.key}>
                    <td className="font-mono text-sm">{row.number}</td>
                    <td>
                      <div>
                        <p className="font-medium">{row.patient.firstName} {row.patient.lastName}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {format(new Date(row.createdAt), 'MMM dd, HH:mm')}
                        </p>
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-col gap-1">
                        <Badge variant="neutral" className="w-fit whitespace-nowrap capitalize">
                          {row.kind === 'order' ? TYPE_LABEL[row.orderType || ''] || row.orderType || '-' : row.kind}
                        </Badge>
                        {!row.visitId && (
                          <Badge variant="warning" className="w-fit whitespace-nowrap">No visit</Badge>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap text-right font-semibold tabular-nums">Le {row.total.toLocaleString()}</td>
                    <td className="whitespace-nowrap text-right tabular-nums">Le {row.paid.toLocaleString()}</td>
                    <td className={cn('whitespace-nowrap text-right tabular-nums', row.balance > 0 ? 'font-medium text-warning' : 'text-muted-foreground')}>
                      {row.balance > 0 ? `Le ${row.balance.toLocaleString()}` : '-'}
                    </td>
                    <td className="capitalize text-muted-foreground">
                      {row.method?.replace(/_/g, ' ') || '-'}
                    </td>
                    <td>
                      <Badge variant={badge.variant} className="whitespace-nowrap">{badge.label}</Badge>
                    </td>
                    <td>
                      <div className="flex gap-1">
                        {row.kind === 'order' && row.balance > 0 && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setSelectedOrder(row);
                              setSplitRows([{ method: 'cash', amount: '' }]);
                              setShowPaymentDialog(true);
                            }}
                          >
                            <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />
                            Pay
                          </Button>
                        )}
                        {row.canDispense && (
                          <Button size="sm" onClick={() => navigate(`/reception/dispense/${row.id}`)}>
                            <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />
                            Cost and dispense
                          </Button>
                        )}
                        {(row.kind !== 'consultation' || row.visitId) && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              title="Reprint receipt (2 copies)"
                              onClick={() => {
                                if (row.kind === 'prescription') navigate(`/reception/prescription-receipt/${row.id}`);
                                else if (row.kind === 'consultation') navigate(`/reception/visit-receipt?visitId=${row.visitId}`);
                                else navigate(`/reception/receipt/${row.id}`);
                              }}
                            >
                              <Receipt className="mr-1 h-3.5 w-3.5" aria-hidden />
                              Reprint
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Payment history"
                              aria-label="Payment history"
                              onClick={() => setHistoryRow(row)}
                            >
                              <History className="h-4 w-4" aria-hidden />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
        {!isLoading && !failedList && (
          <p className="border-t px-4 py-2 text-xs text-muted-foreground tabular-nums">
            {ordersTotal > ORDERS_LIMIT
              ? `Showing the latest ${ORDERS_LIMIT} of ${ordersTotal.toLocaleString()} orders. Search to find older ones. `
              : ''}
            Consultations and paid prescriptions come from the latest {PAYMENTS_LIMIT} payments.
          </p>
        )}
      </section>
      </div>

      {/* Payment Dialog */}
      <Dialog open={showPaymentDialog} onOpenChange={open => { setShowPaymentDialog(open); if (!open) { setSplitRows([{ method: 'cash', amount: '' }]); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record payment</DialogTitle>
          </DialogHeader>
          
          {selectedOrder && (
            <div>
              <div className="mb-4 rounded-lg border bg-muted/50 p-4 text-sm tabular-nums">
                <div className="mb-2 flex justify-between gap-3">
                  <span className="text-muted-foreground">Order</span>
                  <span className="font-mono">{selectedOrder.number}</span>
                </div>
                <div className="mb-2 flex justify-between gap-3">
                  <span className="text-muted-foreground">Patient</span>
                  <span className="text-right">
                    {selectedOrder.patient.firstName} {selectedOrder.patient.lastName}
                  </span>
                </div>
                <div className="mb-2 flex justify-between gap-3">
                  <span className="text-muted-foreground">Order total</span>
                  <span className="font-semibold">Le {selectedOrder.total.toLocaleString()}</span>
                </div>
                {selectedOrder.paid > 0 && (
                  <div className="mb-2 flex justify-between gap-3 text-success">
                    <span>Already paid</span>
                    <span>Le {selectedOrder.paid.toLocaleString()}</span>
                  </div>
                )}
                <div className="mt-2 flex justify-between gap-3 border-t pt-2 text-lg font-semibold text-warning">
                  <span>Remaining balance</span>
                  <span>Le {selectedOrder.balance.toLocaleString()}</span>
                </div>
              </div>

              <div className="space-y-3">
                {splitRows.map((row, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={row.method}
                      onChange={e => setSplitRows(rows => rows.map((r, i) => i === idx ? { ...r, method: e.target.value } : r))}
                      aria-label="Payment method"
                      className="flex h-10 rounded-md border border-input bg-background px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="cash">Cash</option>
                      <option value="orange_money">Orange money</option>
                      <option value="afrimoney">Afrimoney</option>
                      <option value="wallet">Wallet</option>
                    </select>
                    <Input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="Amount"
                      value={row.amount}
                      onChange={e => setSplitRows(rows => rows.map((r, i) => i === idx ? { ...r, amount: e.target.value } : r))}
                      className="h-10 flex-1 tabular-nums"
                    />
                    {splitRows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setSplitRows(rows => rows.filter((_, i) => i !== idx))}
                        className="flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-critical/10 hover:text-critical"
                        aria-label="Remove row"
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    )}
                  </div>
                ))}

                {splitRows.length < 3 && (
                  <button
                    type="button"
                    onClick={() => setSplitRows(rows => [...rows, { method: 'cash', amount: '' }])}
                    className="flex h-10 items-center gap-1 text-sm font-medium text-primary hover:underline"
                  >
                    <Plus className="h-4 w-4" aria-hidden /> Add method
                  </button>
                )}

                {(() => {
                  const splitTotal = splitRows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
                  const remaining = selectedOrder.balance;
                  const diff = remaining - splitTotal;
                  if (splitTotal <= 0) return null;
                  return (
                    <div className={cn('flex flex-wrap justify-between gap-2 border-t pt-2 text-sm font-semibold tabular-nums', diff < -0.001 ? 'text-critical' : diff > 0.001 ? 'text-warning' : 'text-success')}>
                      <span>Total paying</span>
                      <span>Le {splitTotal.toLocaleString()} / Le {remaining.toLocaleString()}{diff < -0.001 ? ' (more than the balance)' : diff > 0.001 ? ` (Le ${diff.toLocaleString()} remaining)` : ' (exact)'}</span>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setShowPaymentDialog(false)}>Cancel</Button>
            <Button
              className="h-10"
              onClick={handleProcessPayment}
              disabled={isProcessingPayment || addPayment.isPending || splitRows.every(r => !(parseFloat(r.amount) > 0))}
            >
              {(isProcessingPayment || addPayment.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <Check className="mr-2 h-4 w-4" aria-hidden />
              Confirm payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Payment History Dialog */}
      <Dialog open={!!historyRow} onOpenChange={open => { if (!open) setHistoryRow(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Payment history</DialogTitle>
          </DialogHeader>
          <div className="py-2">
            {history.isLoading ? (
              <div className="space-y-2">
                {[0, 1, 2].map(i => <Skeleton key={i} className="h-14 w-full" />)}
              </div>
            ) : history.isLoadingError ? (
              <LoadError title="Payment history could not be loaded" error={history.error} onRetry={() => history.refetch()} />
            ) : paymentHistory.length === 0 ? (
              <EmptyState icon={History} title="No payments recorded yet" description="Payments for this bill show up here once collected." />
            ) : (
              <div className="space-y-3">
                {paymentHistory.map((p: any, i: number) => (
                  <div key={p._id || i} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                    <div>
                      <p className="font-medium capitalize">{p.paymentMethod?.replace(/_/g, ' ')}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {format(new Date(p.createdAt), 'MMM dd, yyyy HH:mm')}
                        {p.receivedBy?.fullName && ` · ${p.receivedBy.fullName}`}
                      </p>
                      {(p.isRefunded || p.isReceivable) && (
                        <Badge variant={p.isRefunded ? 'neutral' : 'info'} className="mt-1">
                          {p.isRefunded ? 'Refunded' : 'Billed to insurance'}
                        </Badge>
                      )}
                      {p.notes && <p className="text-xs text-muted-foreground italic">{p.notes}</p>}
                    </div>
                    <span className={cn('whitespace-nowrap font-semibold tabular-nums', p.isRefunded && 'text-muted-foreground line-through')}>Le {Number(p.amount).toLocaleString()}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t pt-3 font-semibold tabular-nums">
                  <span>Total paid</span>
                  <span>Le {paymentHistory.filter((p) => !p.isRefunded && !p.isReceivable).reduce((s: number, p: any) => s + Number(p.amount), 0).toLocaleString()}</span>
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setHistoryRow(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}

