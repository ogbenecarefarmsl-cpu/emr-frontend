import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useOrders, useAddPayment, usePaymentHistory, usePaymentStats, useDailyIncome } from '@/hooks/useOrders';
import { paymentsAPI } from '@/services/api';
import { paymentService } from '@/services/paymentService';
import { prescriptionService } from '@/services/prescriptionService';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Search, CreditCard, Banknote, Smartphone, Check, Loader2, Receipt, TrendingUp, Calendar, History, Plus, X } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { format, subDays } from 'date-fns';
import { cn } from '@/lib/utils';
import type { OrderWithDetails } from '@/hooks/useOrders';
import { PendingOrders } from '@/components/reception/PendingOrders';

export default function PaymentsPage() {
  const navigate = useNavigate();
  const { profile, primaryRole } = useAuth();
  const queryClient = useQueryClient();
  const currentRole = primaryRole === 'admin' ? 'admin' : 'receptionist';
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [searchParams] = useSearchParams();
  // ?search= (e.g. the debtor "Collect" link passes the patient code) pre-fills the filter.
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get('search') ?? '');
  const [selectedOrder, setSelectedOrder] = useState<OrderWithDetails | null>(null);
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [splitRows, setSplitRows] = useState<Array<{ method: string; amount: string }>>([
    { method: 'cash', amount: '' },
  ]);
  const [showHistoryDialog, setShowHistoryDialog] = useState(false);
  const [historyOrderId, setHistoryOrderId] = useState<string>('');
  const [historyPrescriptionId, setHistoryPrescriptionId] = useState<string>('');
  const [dateRange, setDateRange] = useState<string>('today');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  
  const { data: orders, isLoading } = useOrders('all');
  const { data: allPayments = [] } = useQuery({
    queryKey: ['payments'],
    queryFn: () => paymentsAPI.getAll(),
  });
  const { data: pendingPrescriptions = [] } = useQuery({
    queryKey: ['prescriptions', 'pending-payment'],
    queryFn: () => prescriptionService.findPendingPayment(),
  });
  const addPayment = useAddPayment();
  const { data: orderPaymentHistory, isLoading: orderHistoryLoading } = usePaymentHistory(historyOrderId);
  const { data: prescriptionPaymentHistory, isLoading: prescriptionHistoryLoading } = useQuery({
    queryKey: ['payment-history', 'prescription', historyPrescriptionId],
    queryFn: () => paymentService.findByPrescription(historyPrescriptionId),
    enabled: !!historyPrescriptionId,
  });
  const paymentHistory = historyPrescriptionId ? prescriptionPaymentHistory : orderPaymentHistory;
  const historyLoading = historyPrescriptionId ? prescriptionHistoryLoading : orderHistoryLoading;
  
  // Get date range for stats
  const getDateRange = () => {
    const end = new Date().toISOString();
    let start = new Date();
    
    switch (dateRange) {
      case 'today':
        start.setHours(0, 0, 0, 0);
        break;
      case 'week':
        start = subDays(start, 7);
        break;
      case 'month':
        start = subDays(start, 30);
        break;
      default:
        start.setHours(0, 0, 0, 0);
    }
    
    return { start: start.toISOString(), end };
  };
  
  const { start, end } = getDateRange();
  const { data: paymentStats } = usePaymentStats(start, end);
  const { data: dailyIncome } = useDailyIncome(start, end);

  // Merge clinical orders with standalone prescription bills.
  const allItems = Array.isArray(orders) ? [...orders] : [];
  if (Array.isArray(pendingPrescriptions)) {
    for (const rx of pendingPrescriptions) {
      allItems.push({
        _id: `rx-pending-${rx._id || rx.id}`,
        _prescriptionId: rx._id || rx.id,
        orderNumber: rx.prescriptionNumber,
        patientId: rx.patientId || {},
        total: Number(rx.totalAmount || 0),
        amountPaid: 0,
        balance: Number(rx.totalAmount || 0),
        paymentStatus: 'pending',
        createdAt: rx.createdAt,
        orderType: 'prescription',
        _isPrescriptionPayment: true,
        _isPendingPrescription: true,
      });
    }
  }
  if (Array.isArray(allPayments)) {
    for (const p of allPayments) {
      if (p.paymentType === 'prescription' && p.prescriptionId && !p.orderId) {
        const rx = p.prescriptionId;
        const items = Array.isArray(rx?.items) ? rx.items : [];
        const rxTotal = Number(rx?.totalAmount || items.reduce((sum: number, item: any) => sum + Number(item.totalPrice || item.price || 0), 0));
        allItems.push({
          _id: `rx-${p._id}`,
          _prescriptionId: rx?._id,
          orderNumber: rx?.prescriptionNumber || `RX-${(rx?.createdAt ? format(new Date(rx.createdAt), 'yyMM') : '0000')}-${String(p._id).slice(-4).toUpperCase()}`,
          patientId: rx?.patientId || p.visitId?.patientId || {},
          total: rxTotal || p.amount,
          amountPaid: p.amount,
          balance: Math.max(0, (rxTotal || p.amount) - p.amount),
          paymentMethod: p.paymentMethod,
          paymentStatus: p.amount >= (rxTotal || p.amount) ? 'paid' : 'partial',
          createdAt: p.createdAt,
          orderType: 'prescription',
          _isPrescriptionPayment: true,
          _paymentId: p._id,
        });
      }
      if (p.paymentType === 'consultation') {
        const patient = p.visitId?.patientId || {};
        const visitId = typeof p.visitId === 'object' ? p.visitId?._id : p.visitId;
        allItems.push({
          _id: `consult-${p._id}`,
          _visitId: visitId,
          orderNumber: `CONSULT-${p.createdAt ? format(new Date(p.createdAt), 'yyMMdd') : '000000'}-${String(p._id).slice(-4).toUpperCase()}`,
          patientId: patient,
          total: p.amount,
          amountPaid: p.amount,
          balance: 0,
          paymentMethod: p.paymentMethod,
          paymentStatus: 'paid',
          createdAt: p.createdAt,
          orderType: 'consultation',
          _isConsultationPayment: true,
          _paymentId: p._id,
        });
      }
    }
  }

  const filteredOrders = Array.isArray(allItems) ? allItems.filter((order: any) => {
    // Filter by payment status
    const paymentStatus = order.paymentStatus || order.payment_status;
    if (paymentFilter !== 'all' && paymentStatus !== paymentFilter) return false;
    
    // Filter by search
    if (!searchTerm) return true;
    const search = searchTerm.toLowerCase();
    const orderNum = (order.orderNumber || order.order_number || '').toLowerCase();
    const firstName = (order.patientId?.firstName || order.patients?.first_name || '').toLowerCase();
    const lastName = (order.patientId?.lastName || order.patients?.last_name || '').toLowerCase();
    const patientCode = String(order.patientId?.patientId || order.patients?.patient_id || order.patientCode || '').toLowerCase();

    return (
      orderNum.includes(search) ||
      firstName.includes(search) ||
      lastName.includes(search) ||
      `${firstName} ${lastName}`.includes(search) ||
      (patientCode !== '' && patientCode.includes(search))
    );
  }) : [];

  const pendingTotal = Array.isArray(allItems) ? allItems
    .filter((o: any) => ['pending', 'partial'].includes(o.paymentStatus || o.payment_status || ''))
    .reduce((sum: number, o: any) => sum + Number(o.balance ?? (Number(o.total || o.totalAmount || 0) - Number(o.amountPaid || 0))), 0) : 0;

  const paidTodayTotal = Array.isArray(allItems) ? allItems
    .filter((o: any) => {
      const paymentStatus = o.paymentStatus || o.payment_status;
      if (paymentStatus !== 'paid') return false;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return new Date(o.createdAt || o.created_at) >= today;
    })
    .reduce((sum: number, o: any) => sum + Number(o.amountPaid || o.total || o.totalAmount || 0), 0) : 0;

  const handleProcessPayment = async () => {
    if (!selectedOrder || isProcessingPayment || addPayment.isPending) return;
    setIsProcessingPayment(true);

    const orderId = selectedOrder.id || selectedOrder._id;
    const orderTotal = Number(selectedOrder.total || selectedOrder.totalAmount || 0);
    const alreadyPaid = Number(selectedOrder.amountPaid ?? selectedOrder.paidAmount ?? 0);
    const remaining = orderTotal - alreadyPaid;

    if ((selectedOrder as any)._isPendingPrescription) {
      setIsProcessingPayment(false);
      setShowPaymentDialog(false);
      setSelectedOrder(null);
      setSplitRows([{ method: 'cash', amount: '' }]);
      navigate(`/reception/dispense/${(selectedOrder as any)._prescriptionId}`);
      return;
    }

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
      const axiosError = error as { response?: { data?: { message?: string } } };
      toast.error(axiosError?.response?.data?.message || 'Failed to process payment');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const pendingOrderCount = (Array.isArray(allItems) ? allItems.filter((o: any) => ['pending', 'partial'].includes(o.paymentStatus || o.payment_status || '')).length : 0);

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
      <StatGrid className="xl:grid-cols-3">
        <StatTile
          label="Outstanding balance"
          value={`Le ${pendingTotal.toLocaleString()}`}
          icon={CreditCard}
          tone={pendingTotal > 0 ? 'warning' : 'default'}
          hint="From pending and partly paid orders"
        />
        <StatTile
          label={`Collected (${dateRange === 'today' ? 'today' : dateRange === 'week' ? '7 days' : '30 days'})`}
          value={`Le ${(paymentStats?.paidRevenue || 0).toLocaleString()}`}
          icon={Banknote}
          hint={`${paymentStats?.paidOrders || 0} fully paid orders`}
        />
        <StatTile
          label="Total revenue"
          value={`Le ${(paymentStats?.totalRevenue || 0).toLocaleString()}`}
          hint={`${paymentStats?.totalOrders || 0} orders`}
        />
        <StatTile
          label="Average daily income"
          icon={TrendingUp}
          value={`Le ${dailyIncome && dailyIncome.length > 0
            ? Math.round(dailyIncome.reduce((sum: number, day: any) => sum + day.totalIncome, 0) / dailyIncome.length).toLocaleString()
            : '0'}`}
          hint={`${dailyIncome?.length || 0} day(s) sampled`}
        />
        <StatTile
          label="Paid today"
          value={`Le ${paidTodayTotal.toLocaleString()}`}
          hint="Today's collections only"
        />
        <StatTile
          label="Pending orders"
          value={pendingOrderCount}
          tone={pendingOrderCount > 0 ? 'warning' : 'default'}
          hint="Awaiting full payment"
        />
      </StatGrid>

      {/* Daily income breakdown */}
      {dailyIncome && dailyIncome.length > 0 && (
        <Panel title="Daily income" description={`Last ${dailyIncome.length} day(s)`} flush>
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
            placeholder="Filter orders or prescriptions"
            aria-label="Filter payments"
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
          </SelectContent>
        </Select>
      </div>

      {/* Payments table */}
      <section className="overflow-hidden rounded-lg border bg-card">
        {isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : !filteredOrders || filteredOrders.length === 0 ? (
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
              {filteredOrders.map((order: any) => {
                const orderNum = order.orderNumber || order.order_number;
                const firstName = order.patientId?.firstName || order.patients?.first_name;
                const lastName = order.patientId?.lastName || order.patients?.last_name;
                const createdAt = order.createdAt || order.created_at;
                const total = order.total || order.totalAmount || 0;
                const paymentMethod = order.paymentMethod || order.payment_method;
                const paymentStatus = order.paymentStatus || order.payment_status;
                const amountPaid = Number(order.amountPaid || 0);
                const balance = Number(order.balance ?? (Number(total) - amountPaid));
                const orderType = order.orderType || order.order_type || '';

                return (
                  <tr key={order.id || order._id}>
                    <td className="font-mono text-sm">{orderNum}</td>
                    <td>
                      <div>
                        <p className="font-medium">{firstName} {lastName}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {format(new Date(createdAt), 'MMM dd, HH:mm')}
                        </p>
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-col gap-1">
                        <Badge variant="neutral" className="w-fit whitespace-nowrap">
                          {order._isConsultationPayment ? 'Consultation' : order._isPrescriptionPayment ? 'Prescription' : orderType === 'lab' ? 'Test' : orderType === 'pharmacy' ? 'Pharmacy order' : orderType || '-'}
                        </Badge>
                        {!order.visitId && !order._visitId && (
                          <Badge variant="warning" className="w-fit whitespace-nowrap">No visit</Badge>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap text-right font-semibold tabular-nums">Le {Number(total).toLocaleString()}</td>
                    <td className="whitespace-nowrap text-right tabular-nums">Le {amountPaid.toLocaleString()}</td>
                    <td className={cn('whitespace-nowrap text-right tabular-nums', balance > 0 ? 'font-medium text-warning' : 'text-muted-foreground')}>
                      {balance > 0 ? `Le ${balance.toLocaleString()}` : '-'}
                    </td>
                    <td className="capitalize text-muted-foreground">
                      {paymentMethod?.replace(/_/g, ' ') || '-'}
                    </td>
                    <td>
                      <Badge variant={paymentStatus === 'paid' ? 'success' : 'warning'} className="capitalize">
                        {paymentStatus}
                      </Badge>
                    </td>
                    <td>
                      <div className="flex gap-1">
                        {paymentStatus !== 'paid' && (
                          <Button
                            size="sm"
                            onClick={() => {
                              if (order._isPendingPrescription) {
                                navigate(`/reception/dispense/${order._prescriptionId}`);
                                return;
                              }
                              setSelectedOrder(order);
                              setSplitRows([{ method: 'cash', amount: '' }]);
                              setShowPaymentDialog(true);
                            }}
                          >
                            <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />
                            {order._isPendingPrescription ? 'Cost and dispense' : 'Pay'}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          title="Reprint receipt (2 copies)"
                          onClick={() => {
                            if (order._isPrescriptionPayment) {
                              navigate(`/reception/prescription-receipt/${order._prescriptionId || order.id || order._id}`);
                              return;
                            }
                            if (order._isConsultationPayment && order._visitId) {
                              navigate(`/reception/visit-receipt?visitId=${order._visitId}`);
                              return;
                            }
                            navigate(`/reception/receipt/${order.id || order._id}`);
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
                          onClick={() => {
                            if (order._isPrescriptionPayment) {
                              setHistoryPrescriptionId(order._prescriptionId || '');
                              setHistoryOrderId('');
                            } else {
                              setHistoryOrderId(order.id || order._id || '');
                              setHistoryPrescriptionId('');
                            }
                            setShowHistoryDialog(true);
                          }}
                        >
                          <History className="h-4 w-4" aria-hidden />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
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
                  <span className="text-muted-foreground">{(selectedOrder as any)._isPendingPrescription ? 'Prescription' : 'Order'}</span>
                  <span className="font-mono">{selectedOrder.orderNumber || selectedOrder.order_number}</span>
                </div>
                <div className="mb-2 flex justify-between gap-3">
                  <span className="text-muted-foreground">Patient</span>
                  <span className="text-right">
                    {selectedOrder.patientId?.firstName || selectedOrder.patients?.first_name}{' '}
                    {selectedOrder.patientId?.lastName || selectedOrder.patients?.last_name}
                  </span>
                </div>
                <div className="mb-2 flex justify-between gap-3">
                  <span className="text-muted-foreground">Order total</span>
                  <span className="font-semibold">Le {Number(selectedOrder.total || selectedOrder.totalAmount || 0).toLocaleString()}</span>
                </div>
                {Number(selectedOrder.amountPaid || 0) > 0 && (
                  <div className="mb-2 flex justify-between gap-3 text-success">
                    <span>Already paid</span>
                    <span>Le {Number(selectedOrder.amountPaid ?? selectedOrder.paidAmount ?? 0).toLocaleString()}</span>
                  </div>
                )}
                <div className="mt-2 flex justify-between gap-3 border-t pt-2 text-lg font-semibold text-warning">
                  <span>Remaining balance</span>
                  <span>Le {(Number(selectedOrder.total || selectedOrder.totalAmount || 0) - Number(selectedOrder.amountPaid ?? selectedOrder.paidAmount ?? 0)).toLocaleString()}</span>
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
                      {!(selectedOrder as any)._isPendingPrescription && <option value="wallet">Wallet</option>}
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
                  const remaining = Number(selectedOrder?.total || selectedOrder?.totalAmount || 0) - Number(selectedOrder?.amountPaid ?? selectedOrder?.paidAmount ?? 0);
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
      <Dialog open={showHistoryDialog} onOpenChange={open => {
        setShowHistoryDialog(open);
        if (!open) {
          setHistoryOrderId('');
          setHistoryPrescriptionId('');
        }
      }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Payment history</DialogTitle>
          </DialogHeader>
          <div className="py-2">
            {historyLoading ? (
              <div className="space-y-2">
                {[0, 1, 2].map(i => <Skeleton key={i} className="h-14 w-full" />)}
              </div>
            ) : !paymentHistory || paymentHistory.length === 0 ? (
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
                      {p.notes && <p className="text-xs text-muted-foreground italic">{p.notes}</p>}
                    </div>
                    <span className="whitespace-nowrap font-semibold tabular-nums">Le {Number(p.amount).toLocaleString()}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t pt-3 font-semibold tabular-nums">
                  <span>Total paid</span>
                  <span>Le {paymentHistory.reduce((s: number, p: any) => s + Number(p.amount), 0).toLocaleString()}</span>
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setShowHistoryDialog(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}

