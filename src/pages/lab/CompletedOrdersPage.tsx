import { useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useOrders, useUpdateOrder } from '@/hooks/useOrders';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Search, Printer, Loader2, FileText, Eye, PrinterIcon, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { format } from 'date-fns';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { getPatientName, getOrderId } from '@/utils/orderHelpers';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

const ITEMS_PER_PAGE = 10;

export default function CompletedOrdersPage() {
  const { profile, primaryRole } = useAuth();
  const navigate = useNavigate();
  const updateOrder = useUpdateOrder();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [undoOrderId, setUndoOrderId] = useState<string | null>(null);
  const [undoOrderNumber, setUndoOrderNumber] = useState<string>('');
  
  // Fetch orders with status 'completed' or 'processing' (orders with results)
  const { data: completedOrders, isLoading: loadingCompleted } = useOrders('completed');
  const { data: processingOrders, isLoading: loadingProcessing } = useOrders('processing');
  
  const isLoading = loadingCompleted || loadingProcessing;
  
  // Combine both completed and processing orders, sorted by newest first
  const allOrders = [
    ...(Array.isArray(completedOrders) ? completedOrders : []),
    ...(Array.isArray(processingOrders) ? processingOrders : [])
  ].filter((order: any) => {
    const type = String(order.orderType || order.order_type || 'lab').toLowerCase();
    return type === 'lab';
  }).sort((a, b) => {
    const dateA = new Date(a.createdAt || a.created_at || 0).getTime();
    const dateB = new Date(b.createdAt || b.created_at || 0).getTime();
    return dateB - dateA;
  });

  const filteredOrders = allOrders.filter(order => {
    if (!searchTerm) return true;
    const search = searchTerm.toLowerCase();
    const orderNum = (order.orderNumber || order.order_number || '').toLowerCase();
    const firstName = (order.patientId?.firstName || order.patients?.first_name || '').toLowerCase();
    const lastName = (order.patientId?.lastName || order.patients?.last_name || '').toLowerCase();
    const patientId = (order.patientId?.patientId || order.patients?.patient_id || '').toLowerCase();
    
    return (
      orderNum.includes(search) ||
      firstName.includes(search) ||
      lastName.includes(search) ||
      patientId.includes(search)
    );
  });

  // Pagination calculations
  const totalPages = Math.ceil(filteredOrders.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIndex = startIndex + ITEMS_PER_PAGE;
  const paginatedOrders = filteredOrders.slice(startIndex, endIndex);

  // Reset to page 1 when search changes
  const handleSearchChange = (value: string) => {
    setSearchTerm(value);
    setCurrentPage(1);
  };

  const handlePrintReport = (orderId: string) => {
    // Navigate to the appropriate route based on user role
    const reportPath = primaryRole === 'receptionist' 
      ? `/reception/reports/${orderId}` 
      : `/lab/reports/${orderId}`;
    navigate(reportPath);
  };

  // Undo completed order - move back to processing
  const handleUndoComplete = async () => {
    if (!undoOrderId) return;
    
    try {
      await updateOrder.mutateAsync({
        id: undoOrderId,
        updates: { status: 'processing' },
      });
      toast.success(`Order ${undoOrderNumber} moved back to processing`);
      setUndoOrderId(null);
      setUndoOrderNumber('');
    } catch (error: any) {
      toast.error((error as any)?.response?.data?.message || 'Failed to undo completion');
    }
  };

  const openUndoDialog = (orderId: string, orderNumber: string) => {
    setUndoOrderId(orderId);
    setUndoOrderNumber(orderNumber);
  };

  const handleSelectOrder = (orderId: string, checked: boolean) => {
    const newSelected = new Set(selectedOrders);
    if (checked) {
      newSelected.add(orderId);
    } else {
      newSelected.delete(orderId);
    }
    setSelectedOrders(newSelected);
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const allOrderIds = paginatedOrders.map(order => getOrderId(order));
      setSelectedOrders(new Set(allOrderIds));
    } else {
      setSelectedOrders(new Set());
    }
  };

  const handleBulkPrint = () => {
    if (selectedOrders.size === 0) return;
    
    // Open each selected report in a new tab for printing
    selectedOrders.forEach(orderId => {
      const reportPath = primaryRole === 'receptionist' 
        ? `/reception/reports/${orderId}` 
        : `/lab/reports/${orderId}`;
      window.open(reportPath, '_blank');
    });
    
    // Clear selection after printing
    setSelectedOrders(new Set());
  };

  const isAllSelected = paginatedOrders.length > 0 && selectedOrders.size === paginatedOrders.length;
  const isIndeterminate = selectedOrders.size > 0 && selectedOrders.size < paginatedOrders.length;

  return (
    <RoleLayout
      title={primaryRole === 'receptionist' ? 'Lab reports' : 'Print reports'}
      subtitle={primaryRole === 'receptionist' ? 'Print doctor-ordered lab results after the lab releases them' : 'View and print lab reports for orders with results (partial or complete)'}
      role={primaryRole || 'lab_tech'}
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        <Panel
          title="Orders with results"
          count={filteredOrders.length}
          flush
          actions={
            selectedOrders.size > 0 ? (
              <Button onClick={handleBulkPrint} className="h-10 gap-2">
                <PrinterIcon className="h-4 w-4" aria-hidden />
                Print selected ({selectedOrders.size})
              </Button>
            ) : undefined
          }
        >
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
            <div className="relative w-full sm:max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                placeholder="Filter by patient name or order number"
                className="h-10 pl-9"
                value={searchTerm}
                onChange={e => handleSearchChange(e.target.value)}
                aria-label="Filter orders"
              />
            </div>
            <p className="text-xs tabular-nums text-muted-foreground">
              {filteredOrders.length > 0
                ? `Showing ${startIndex + 1}–${Math.min(endIndex, filteredOrders.length)} of ${filteredOrders.length}`
                : 'No orders'}
              {selectedOrders.size === 0 && filteredOrders.length > 0 && ' · Tick orders to print several at once'}
            </p>
          </div>

          {isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : !paginatedOrders || paginatedOrders.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={searchTerm ? 'No matching orders' : 'No reports yet'}
              description={searchTerm ? 'Try another name or order number.' : 'Lab orders show up here once results are entered.'}
              action={searchTerm ? <Button variant="outline" className="h-10" onClick={() => handleSearchChange('')}>Clear filter</Button> : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-muted/50">
                  <tr className="border-b">
                    <th className="w-12 px-4 py-2.5 text-left">
                      <Checkbox
                        checked={isAllSelected ? true : isIndeterminate ? 'indeterminate' : false}
                        onCheckedChange={(checked) => handleSelectAll(checked === true)}
                        aria-label="Select all orders"
                      />
                    </th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Order</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Patient</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Tests</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Completed</th>
                    <th className="px-4 py-2.5 text-left text-xs font-medium text-muted-foreground">Results</th>
                    <th className="px-4 py-2.5 text-right text-xs font-medium text-muted-foreground">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedOrders.map(order => {
                    const orderId = getOrderId(order);
                    const patientName = getPatientName(order);
                    const patientId = order.patientId?.patientId || order.patients?.patient_id;
                    const orderNumber = order.orderNumber || order.order_number;
                    const completedAt = order.completedAt || order.completed_at || order.updatedAt || order.updated_at;
                    const testCount = order.order_tests?.length || order.tests?.length || 0;

                    return (
                      <tr key={orderId} className="border-b last:border-b-0 hover:bg-muted/40">
                        <td className="px-4 py-2.5">
                          <Checkbox
                            checked={selectedOrders.has(orderId)}
                            onCheckedChange={(checked) => handleSelectOrder(orderId, checked as boolean)}
                            aria-label={`Select order ${orderNumber}`}
                          />
                        </td>
                        <td className="px-4 py-2.5 font-mono text-sm font-medium">{orderNumber}</td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium">{patientName}</p>
                          <p className="text-xs text-muted-foreground">{patientId}</p>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium tabular-nums">{testCount} test(s)</p>
                          <p className="text-xs text-muted-foreground">
                            {(order.order_tests || order.tests || []).slice(0, 2).map((t: any) =>
                              t.testCode || t.test_code
                            ).join(', ')}
                            {testCount > 2 && ` +${testCount - 2} more`}
                          </p>
                        </td>
                        <td className="px-4 py-2.5 text-sm tabular-nums text-muted-foreground">
                          {completedAt ? format(new Date(completedAt), 'MMM dd, yyyy HH:mm') : '-'}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge variant={order.status === 'completed' ? 'success' : 'info'}>
                            {order.status === 'completed' ? 'Complete' : 'Partial'}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="outline"
                              onClick={() => handlePrintReport(orderId)}
                              className="h-10 gap-2"
                            >
                              <Printer className="h-4 w-4" aria-hidden />
                              Print report
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-10 w-10"
                              onClick={() => handlePrintReport(orderId)}
                              title="View report"
                              aria-label="View report"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            {order.status === 'completed' && primaryRole !== 'receptionist' && (
                              <Button
                                variant="ghost"
                                onClick={() => openUndoDialog(orderId, orderNumber)}
                                title="Undo completion - move back to processing"
                                className="h-10 gap-1.5 text-warning hover:text-warning"
                              >
                                <RotateCcw className="h-4 w-4" aria-hidden />
                                Undo
                              </Button>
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

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
              <p className="text-xs tabular-nums text-muted-foreground">
                Page {currentPage} of {totalPages}
              </p>
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  variant="outline"
                  className="h-10 gap-1"
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                  Previous
                </Button>

                {/* Page numbers */}
                <div className="hidden gap-1 sm:flex">
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    let pageNum;
                    if (totalPages <= 5) {
                      pageNum = i + 1;
                    } else if (currentPage <= 3) {
                      pageNum = i + 1;
                    } else if (currentPage >= totalPages - 2) {
                      pageNum = totalPages - 4 + i;
                    } else {
                      pageNum = currentPage - 2 + i;
                    }

                    return (
                      <Button
                        key={pageNum}
                        variant={currentPage === pageNum ? "default" : "outline"}
                        onClick={() => setCurrentPage(pageNum)}
                        className="h-10 w-10 tabular-nums"
                        aria-current={currentPage === pageNum ? 'page' : undefined}
                      >
                        {pageNum}
                      </Button>
                    );
                  })}
                </div>

                <Button
                  variant="outline"
                  className="h-10 gap-1"
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                >
                  Next
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            </div>
          )}
        </Panel>

        {/* Help */}
        <section className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-semibold">How to print reports</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Select "Print report" to open the printable lab report.</li>
            <li>Select the eye icon to preview the report before printing.</li>
            <li>Use the filter box to find a patient or order.</li>
            <li>Reports include all test results with age-specific reference ranges.</li>
          </ul>
        </section>
      </div>

      {/* Undo Confirmation Dialog */}
      <Dialog open={!!undoOrderId} onOpenChange={() => setUndoOrderId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-lg">Undo completion?</DialogTitle>
            <DialogDescription>
              Move order <span className="font-semibold text-foreground">{undoOrderNumber}</span> back to processing?
              You can then re-enter or change results.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              className="h-10"
              onClick={() => setUndoOrderId(null)}
            >
              Cancel
            </Button>
            <Button
              onClick={handleUndoComplete}
              disabled={updateOrder.isPending}
              className="h-10 gap-2"
            >
              {updateOrder.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Undoing…
                </>
              ) : (
                <>
                  <RotateCcw className="h-4 w-4" aria-hidden />
                  Undo completion
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}
