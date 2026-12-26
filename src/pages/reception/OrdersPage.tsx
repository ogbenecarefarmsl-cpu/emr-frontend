import { useEffect, useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useOrdersPage, useDeleteOrder } from '@/hooks/useOrders';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { LoadError } from '@/components/dashboard/LoadError';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Search, CreditCard, Loader2, Eye, Trash2, FlaskConical, Pill, Stethoscope, ClipboardList, BedDouble, ReceiptText, RefreshCw, Cloud } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import type { OrderWithDetails } from '@/hooks/useOrders';
import { getPatientName, getGroupedTestsByPanel, getPanelTestCount } from '@/utils/orderHelpers';
import { PaymentDialog } from '@/components/orders/PaymentDialog';
import { toast } from 'sonner';
import { ordersAPI } from '@/services/api';
import { apiErrorMessage } from '@/lib/apiError';
import { showLisSyncResult } from '@/utils/lisSyncResult';

export default function OrdersPage() {
  const { profile, primaryRole } = useAuth();
  const currentRole = primaryRole === 'admin' ? 'admin' : 'receptionist';
  const isAdmin = primaryRole === 'admin';
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<OrderWithDetails | null>(null);
  const [viewOrder, setViewOrder] = useState<OrderWithDetails | null>(null);
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteConfirmNum, setDeleteConfirmNum] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  
  const search = useDebouncedValue(searchTerm.trim());
  const { data, isLoading, isLoadingError, error, refetch } = useOrdersPage({
    page: currentPage,
    limit: pageSize,
    status: statusFilter !== 'all' ? statusFilter : undefined,
    orderType: typeFilter !== 'all' ? typeFilter : undefined,
    search: search || undefined,
  });
  const deleteOrder = useDeleteOrder();
  const queryClient = useQueryClient();
  const syncToLis = useMutation({
    mutationFn: (orderId: string) => ordersAPI.syncToLis(orderId),
    onSuccess: (result) => {
      showLisSyncResult(result);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
    onError: (syncError) => toast.error(apiErrorMessage(syncError, 'Could not send the order to the lab system (LIS)')),
  });

  const handleDeleteOrder = async () => {
    if (!deleteConfirmId) return;
    try {
      await deleteOrder.mutateAsync(deleteConfirmId);
      toast.success('Order deleted');
      setDeleteConfirmId(null);
    } catch (deleteError) {
      toast.error(apiErrorMessage(deleteError, 'Failed to delete order'));
    }
  };

  const paginatedOrders: any[] = data?.orders ?? [];
  const totalOrders = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalOrders / pageSize));
  // Deleting the last row of the last page would otherwise leave an empty page.
  useEffect(() => {
    if (data && currentPage > totalPages) setCurrentPage(totalPages);
  }, [data, currentPage, totalPages]);
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;

  type BadgeTone = 'neutral' | 'success' | 'warning' | 'critical' | 'info';

  const statusTone: Record<string, BadgeTone> = {
    awaiting_payment: 'warning',
    paid: 'success',
    pending_collection: 'info',
    collected: 'info',
    processing: 'info',
    completed: 'success',
    cancelled: 'neutral',
  };

  const priorityTone: Record<string, BadgeTone> = {
    routine: 'neutral',
    urgent: 'warning',
    stat: 'critical',
  };

  const getOrderTypeBadge = (order: any) => {
    const type = order.orderType || 'lab';
    const config: Record<string, { label: string; icon: any }> = {
      consultation: { label: 'Consultation', icon: Stethoscope },
      lab: { label: 'Test', icon: FlaskConical },
      pharmacy: { label: 'Pharmacy', icon: Pill },
      procedure: { label: 'Procedure', icon: ClipboardList },
      admission: { label: 'Admission', icon: BedDouble },
      other: { label: 'Other', icon: ReceiptText },
    };
    const item = config[type] || config.other;
    const Icon = item.icon;
    return (
      <Badge variant="neutral" className="gap-1 whitespace-nowrap">
        <Icon className="h-3 w-3" aria-hidden />
        {item.label}
      </Badge>
    );
  };

  const getClinicalItems = (order: any) => {
    const type = order.orderType || 'lab';
    const tests = order.order_tests || order.tests || [];

    if (type === 'lab' && tests.length > 0) {
      const testCount = getPanelTestCount(order);
      const groupedTests = getGroupedTestsByPanel(order, true);
      const displayItems = groupedTests.split(', ').filter(Boolean).slice(0, 2);
      const totalItems = groupedTests.split(', ').filter(Boolean).length;
      return {
        title: `${testCount} test${testCount !== 1 ? 's' : ''}`,
        detail: `${displayItems.join(', ')}${totalItems > 2 ? ` +${totalItems - 2} more` : ''}`,
        receiptItems: tests.map((test: any) => ({
          code: test.testCode || test.test_code || '',
          name: test.testName || test.test_name || '',
          price: test.price || 0,
        })),
      };
    }

    const fallbackLabel = {
      consultation: 'Consultation fee',
      pharmacy: 'Medication order',
      procedure: 'Procedure charge',
      admission: 'Admission charge',
      other: 'Clinical service',
    }[type] || 'Clinical service';

    return {
      title: fallbackLabel,
      detail: order.notes || order.referredByDoctor || 'Created from clinical workflow',
      receiptItems: [{
        code: String(type).toUpperCase(),
        name: fallbackLabel,
        price: order.total || order.totalAmount || 0,
      }],
    };
  };

  const getDestinationLabel = (order: any) => {
    const type = order.orderType || 'lab';
    if (order.status === 'awaiting_payment') return 'Awaiting reception payment';
    if (type === 'lab' && order.status === 'pending_collection') return 'Test queue';
    if (type === 'pharmacy' && order.status === 'paid') return 'Pharmacy queue';
    if (type === 'consultation' && order.status === 'paid') return 'Nurse vitals / doctor flow';
    if (order.status === 'completed') return 'Completed';
    return order.status?.replace(/_/g, ' ') || 'Pending';
  };

  const getLisBadge = (order: any) => {
    if ((order.orderType || 'lab') !== 'lab') return null;
    const status = order.lisSyncStatus || 'not_synced';
    const variant: BadgeTone = status === 'synced' ? 'success' : status === 'failed' ? 'critical' : 'neutral';

    return (
      <Badge variant={variant} className="gap-1 whitespace-nowrap" title={order.lisSyncError || undefined}>
        <Cloud className="h-3 w-3" aria-hidden />
        LIS {status.replace('_', ' ')}
      </Badge>
    );
  };

  return (
    <RoleLayout 
      title="Clinical orders" 
      subtitle="Confirm payments for doctor-created services and route patients to the right department"
      role={currentRole}
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-0 flex-1 basis-full sm:basis-auto sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              placeholder="Order number or patient"
              aria-label="Search orders"
              className="h-10 pl-10"
              value={searchTerm}
              onChange={e => { setSearchTerm(e.target.value); setCurrentPage(1); }}
            />
          </div>
          <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value); setCurrentPage(1); }}>
            <SelectTrigger className="h-10 w-[calc(50%-0.375rem)] sm:w-44" aria-label="Status">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="awaiting_payment">Awaiting payment</SelectItem>
              <SelectItem value="paid">Paid</SelectItem>
              <SelectItem value="pending_collection">Test queue</SelectItem>
              <SelectItem value="collected">Collected</SelectItem>
              <SelectItem value="processing">Processing</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={(value) => { setTypeFilter(value); setCurrentPage(1); }}>
            <SelectTrigger className="h-10 w-[calc(50%-0.375rem)] sm:w-40" aria-label="Type">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="consultation">Consultation</SelectItem>
              <SelectItem value="lab">Test</SelectItem>
              <SelectItem value="pharmacy">Pharmacy</SelectItem>
              <SelectItem value="procedure">Procedure</SelectItem>
              <SelectItem value="admission">Admission</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={String(pageSize)}
            onValueChange={(value) => {
              setPageSize(Number(value));
              setCurrentPage(1);
            }}
          >
            <SelectTrigger className="h-10 w-32 sm:ml-auto" aria-label="Rows per page">
              <SelectValue placeholder="Rows" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="10">10 / page</SelectItem>
              <SelectItem value="15">15 / page</SelectItem>
              <SelectItem value="25">25 / page</SelectItem>
              <SelectItem value="50">50 / page</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Orders table */}
        <section className="overflow-hidden rounded-lg border bg-card">
          {isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : isLoadingError ? (
            <LoadError title="Orders could not be loaded" error={error} onRetry={() => refetch()} />
          ) : paginatedOrders.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title="No clinical orders found"
              description={searchTerm || statusFilter !== 'all' || typeFilter !== 'all'
                ? 'Clear the filters to see all orders.'
                : 'Orders created by doctors and nurses show up here.'}
              action={searchTerm || statusFilter !== 'all' || typeFilter !== 'all' ? (
                <Button
                  variant="outline"
                  className="h-10"
                  onClick={() => { setSearchTerm(''); setStatusFilter('all'); setTypeFilter('all'); setCurrentPage(1); }}
                >
                  Clear filters
                </Button>
              ) : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table min-w-[1100px]">
                <thead>
                  <tr>
                    <th>Order #</th>
                    <th>Type</th>
                    <th>Patient</th>
                    <th>Service / items</th>
                    <th className="!text-right">Amount</th>
                    <th>Priority</th>
                    <th>Payment</th>
                    <th>Department status</th>
                    <th>LIS</th>
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedOrders.map(order => {
                    const clinicalItems = getClinicalItems(order);
                    const paymentStatus = order.paymentStatus || order.payment_status;
                    return (
                    <tr key={order.id || order._id}>
                      <td>
                        <div>
                          <p className="font-mono text-sm">{order.orderNumber || order.order_number}</p>
                          {order.visitId && <p className="text-xs text-muted-foreground">Visit attached</p>}
                        </div>
                      </td>
                      <td>{getOrderTypeBadge(order)}</td>
                      <td>
                        <div>
                          <p className="font-medium">
                            {getPatientName(order)}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {order.patientId?.patientId || order.patients?.patient_id}
                          </p>
                        </div>
                      </td>
                      <td>
                        <div>
                          <p className="font-medium">{clinicalItems.title}</p>
                          <p className="line-clamp-1 text-xs text-muted-foreground">{clinicalItems.detail}</p>
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-right font-medium tabular-nums">Le {Number(order.total || order.totalAmount).toLocaleString()}</td>
                      <td>
                        <Badge variant={priorityTone[order.priority] ?? 'neutral'} className="capitalize">
                          {order.priority}
                        </Badge>
                      </td>
                      <td>
                        <Badge variant={paymentStatus === 'paid' ? 'success' : paymentStatus === 'pending' ? 'warning' : 'neutral'} className="capitalize">
                          {paymentStatus}
                        </Badge>
                      </td>
                      <td>
                        <Badge variant={statusTone[order.status] ?? 'neutral'} className="capitalize">
                          {getDestinationLabel(order)}
                        </Badge>
                      </td>
                      <td>
                        <div className="space-y-1">
                          {getLisBadge(order)}
                          {order.lisOrderNumber && (
                            <p className="font-mono text-xs text-muted-foreground">{order.lisOrderNumber}</p>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-sm text-muted-foreground tabular-nums">
                        {format(new Date(order.createdAt || order.created_at), 'MMM dd, HH:mm')}
                      </td>
                      <td>
                        <div className="flex gap-1">
                          <Button variant="ghost" size="sm" aria-label="View order" onClick={() => setViewOrder(order)}>
                            <Eye className="h-4 w-4" aria-hidden />
                          </Button>
                          {paymentStatus !== 'paid' && order.status !== 'cancelled' && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedOrder(order);
                                setShowPaymentDialog(true);
                              }}
                            >
                              <CreditCard className="mr-1 h-4 w-4" aria-hidden />
                              Pay
                            </Button>
                          )}
                          {isAdmin && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-critical hover:bg-critical/10 hover:text-critical"
                              aria-label="Delete order"
                              onClick={() => {
                                setDeleteConfirmId(order.id || (order as any)._id);
                                setDeleteConfirmNum(order.orderNumber || '');
                              }}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden />
                            </Button>
                          )}
                          {(order.orderType || 'lab') === 'lab' && order.lisSyncStatus !== 'synced' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => syncToLis.mutate(order.id || (order as any)._id)}
                              disabled={syncToLis.isPending}
                              title={order.lisSyncError || 'Sync to LIS'}
                              aria-label="Sync to LIS"
                            >
                              <RefreshCw className={cn('h-4 w-4', syncToLis.isPending && 'animate-spin')} aria-hidden />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )})}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {totalOrders > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground tabular-nums">
              Showing {startIndex + 1}-{Math.min(startIndex + pageSize, totalOrders)} of {totalOrders.toLocaleString()} orders
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                className="h-10"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
              >
                Previous
              </Button>
              <span className="px-2 text-sm text-muted-foreground tabular-nums">
                Page {safePage} of {totalPages}
              </span>
              <Button
                variant="outline"
                className="h-10"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Payment Dialog */}
      {selectedOrder && (
        <PaymentDialog
          open={showPaymentDialog}
          onOpenChange={(open) => {
            setShowPaymentDialog(open);
            if (!open) setSelectedOrder(null);
          }}
          order={{
            id: selectedOrder.id || (selectedOrder as any)._id || '',
            orderNumber: selectedOrder.orderNumber || selectedOrder.order_number || '',
            patientName: getPatientName(selectedOrder),
            patientId: selectedOrder.patient?.patientId || selectedOrder.patients?.patient_id || '',
            patientObjectId:
              typeof selectedOrder.patientId === 'object'
                ? selectedOrder.patientId?._id || selectedOrder.patientId?.id
                : selectedOrder.patientId || selectedOrder.patient?.id || selectedOrder.patient?._id || selectedOrder.patients?.id || selectedOrder.patients?._id,
            patientPhone: selectedOrder.patient?.phone || selectedOrder.patients?.phone,
            tests: (() => {
              return getClinicalItems(selectedOrder).receiptItems;
            })(),
            subtotal: selectedOrder.subtotal || selectedOrder.total || selectedOrder.totalAmount || 0,
            discount: selectedOrder.discount || 0,
            discountType: (selectedOrder.discountType || 'fixed') as 'percentage' | 'fixed',
            total: selectedOrder.total || selectedOrder.totalAmount || 0,
            amountPaid: selectedOrder.amountPaid || 0,
          }}
          cashierName={profile?.fullName || 'Receptionist'}
        />
      )}
      <Dialog open={!!viewOrder} onOpenChange={(open) => !open && setViewOrder(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Clinical order details</DialogTitle>
            <DialogDescription>
              {viewOrder?.orderNumber || viewOrder?.order_number} - {viewOrder ? getPatientName(viewOrder) : ''}
            </DialogDescription>
          </DialogHeader>
          {viewOrder && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-muted-foreground">Type</p>
                  <div className="mt-1">{getOrderTypeBadge(viewOrder)}</div>
                </div>
                <div>
                  <p className="text-muted-foreground">Payment</p>
                  <p className="font-medium capitalize">{viewOrder.paymentStatus || viewOrder.payment_status}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Destination</p>
                  <p className="font-medium capitalize">{getDestinationLabel(viewOrder)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Amount</p>
                  <p className="font-medium tabular-nums">Le {Number(viewOrder.total || viewOrder.totalAmount || 0).toLocaleString()}</p>
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <p className="mb-2 text-sm font-medium">Items</p>
                <div className="space-y-2">
                  {getClinicalItems(viewOrder).receiptItems.map((item, index) => (
                    <div key={`${item.code}-${index}`} className="flex items-center justify-between gap-3 text-sm">
                      <span>{item.code ? `${item.code} - ` : ''}{item.name}</span>
                      <span className="whitespace-nowrap font-medium tabular-nums">Le {Number(item.price || 0).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
              {viewOrder.orderedBy?.fullName && (
                <p className="text-sm text-muted-foreground">Ordered by {viewOrder.orderedBy.fullName}</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setViewOrder(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Delete Order Confirmation */}
      <Dialog open={!!deleteConfirmId} onOpenChange={(open) => !open && setDeleteConfirmId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete order</DialogTitle>
            <DialogDescription>
              Permanently delete clinical order <strong>{deleteConfirmNum}</strong> and its items? Only orders with no payments can be deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmId(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={handleDeleteOrder}
              disabled={deleteOrder.isPending}
            >
              {deleteOrder.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Delete order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </RoleLayout>
  );
}

