import { useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import {
  useExpenditures,
  useCreateExpenditure,
  useDeleteExpenditure,
} from '@/hooks/useExpenditures';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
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
  Plus,
  Loader2,
  Receipt,
  Banknote,
  Trash2,
  CheckCircle2,
  Clock,
  ShoppingCart,
  Wrench,
  Zap,
  Truck,
  Users,
  Sparkles,
  FlaskConical,
  HelpCircle,
  Calendar,
} from 'lucide-react';
import { format, subDays } from 'date-fns';

const CATEGORIES = [
  { value: 'supplies', label: 'Supplies', icon: ShoppingCart },
  { value: 'reagents', label: 'Reagents', icon: FlaskConical },
  { value: 'equipment', label: 'Equipment', icon: Wrench },
  { value: 'utilities', label: 'Utilities', icon: Zap },
  { value: 'transport', label: 'Transport', icon: Truck },
  { value: 'maintenance', label: 'Maintenance', icon: Wrench },
  { value: 'staff', label: 'Staff', icon: Users },
  { value: 'cleaning', label: 'Cleaning', icon: Sparkles },
  { value: 'other', label: 'Other', icon: HelpCircle },
];

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'mobile_money', label: 'Mobile money' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'other', label: 'Other' },
];

export default function ExpendituresPage() {
  const { profile, primaryRole } = useAuth();
  const currentRole = primaryRole === 'admin' ? 'admin' : 'receptionist';

  const [showAddDialog, setShowAddDialog] = useState(false);
  const [dateRange, setDateRange] = useState('today');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Form state
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('supplies');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [vendor, setVendor] = useState('');
  const [notes, setNotes] = useState('');
  const [expenditureDate, setExpenditureDate] = useState(
    new Date().toISOString().split('T')[0]
  );

  // Get date range
  const getDateRange = () => {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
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

    return {
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    };
  };

  const { startDate, endDate } = getDateRange();
  const { data: expenditures, isLoading } = useExpenditures({
    startDate,
    endDate,
    category: categoryFilter,
  });
  const createExpenditure = useCreateExpenditure();
  const deleteExpenditure = useDeleteExpenditure();

  const totalSpent = Array.isArray(expenditures)
    ? expenditures.reduce((sum: number, e: any) => sum + (e.amount || 0), 0)
    : 0;

  const approvedTotal = Array.isArray(expenditures)
    ? expenditures
        .filter((e: any) => e.approved)
        .reduce((sum: number, e: any) => sum + (e.amount || 0), 0)
    : 0;

  const pendingTotal = totalSpent - approvedTotal;

  const resetForm = () => {
    setDescription('');
    setAmount('');
    setCategory('supplies');
    setPaymentMethod('cash');
    setReceiptNumber('');
    setVendor('');
    setNotes('');
    setExpenditureDate(new Date().toISOString().split('T')[0]);
  };

  const handleSubmit = async () => {
    if (!description.trim()) {
      toast.error('Please enter a description');
      return;
    }
    if (!amount || parseFloat(amount) <= 0) {
      toast.error('Please enter a valid amount');
      return;
    }

    try {
      await createExpenditure.mutateAsync({
        description: description.trim(),
        amount: parseFloat(amount),
        category,
        expenditureDate: new Date(expenditureDate),
        paymentMethod,
        receiptNumber: receiptNumber || undefined,
        vendor: vendor || undefined,
        notes: notes || undefined,
      });

      toast.success('Expenditure recorded successfully');
      setShowAddDialog(false);
      resetForm();
    } catch (error: unknown) {
      const axiosError = error as { response?: { data?: { message?: string } } };
      toast.error(
        axiosError?.response?.data?.message || 'Failed to record expenditure'
      );
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this expenditure?')) return;
    try {
      await deleteExpenditure.mutateAsync(id);
      toast.success('Expenditure deleted');
    } catch {
      toast.error('Failed to delete expenditure');
    }
  };

  const getCategoryIcon = (cat: string) => {
    const found = CATEGORIES.find((c) => c.value === cat);
    return found ? found.icon : HelpCircle;
  };

  const getCategoryLabel = (cat: string) => {
    const found = CATEGORIES.find((c) => c.value === cat);
    return found ? found.label : cat;
  };

  return (
    <RoleLayout
      title="Expenditures"
      subtitle="Record and track daily expenses"
      role={currentRole as any}
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        <StatGrid className="md:grid-cols-2 xl:grid-cols-2">
          <StatTile
            label={`Total spent (${dateRange === 'today' ? 'today' : dateRange === 'week' ? '7 days' : '30 days'})`}
            value={`Le ${totalSpent.toLocaleString()}`}
            icon={Receipt}
            hint={`${Array.isArray(expenditures) ? expenditures.length : 0} expense(s) recorded`}
          />
          <StatTile
            label="Approved"
            value={`Le ${approvedTotal.toLocaleString()}`}
            icon={CheckCircle2}
            hint={`Le ${pendingTotal.toLocaleString()} pending approval`}
          />
        </StatGrid>

        {/* Filters & add */}
        <div className="flex flex-wrap items-center gap-3">
          <Calendar className="hidden h-4 w-4 text-muted-foreground sm:block" aria-hidden />
          <Select value={dateRange} onValueChange={setDateRange}>
            <SelectTrigger className="h-10 w-[calc(50%-0.375rem)] sm:w-40" aria-label="Date range">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="week">Last 7 days</SelectItem>
              <SelectItem value="month">Last 30 days</SelectItem>
            </SelectContent>
          </Select>

          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="h-10 w-[calc(50%-0.375rem)] sm:w-40" aria-label="Category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {CATEGORIES.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button className="h-10 w-full sm:ml-auto sm:w-auto" onClick={() => setShowAddDialog(true)}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Add expenditure
          </Button>
        </div>

        {/* Expenditures list */}
        <section className="overflow-hidden rounded-lg border bg-card">
          {isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : !Array.isArray(expenditures) || expenditures.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No expenditures for this period"
              description="Pick a longer date range, or record a new expense."
              action={
                <Button className="h-10" onClick={() => setShowAddDialog(true)}>
                  <Plus className="mr-2 h-4 w-4" aria-hidden />Add expenditure
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table min-w-[760px]">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Description</th>
                    <th>Category</th>
                    <th className="!text-right">Amount</th>
                    <th>Method</th>
                    <th>Vendor</th>
                    <th>Status</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {expenditures.map((exp: any) => {
                    const CatIcon = getCategoryIcon(exp.category);
                    return (
                      <tr key={exp._id || exp.id}>
                        <td className="whitespace-nowrap text-sm tabular-nums">
                          {format(new Date(exp.expenditureDate), 'MMM dd, yyyy')}
                        </td>
                        <td>
                          <div>
                            <p className="font-medium">{exp.description}</p>
                            {exp.receiptNumber && (
                              <p className="text-xs text-muted-foreground">
                                Rcpt: {exp.receiptNumber}
                              </p>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="inline-flex items-center gap-1 text-sm capitalize">
                            <CatIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                            {getCategoryLabel(exp.category)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap text-right font-semibold tabular-nums">
                          Le {Number(exp.amount).toLocaleString()}
                        </td>
                        <td className="text-sm capitalize text-muted-foreground">
                          {exp.paymentMethod?.replace(/_/g, ' ')}
                        </td>
                        <td className="text-sm text-muted-foreground">
                          {exp.vendor || '-'}
                        </td>
                        <td>
                          <Badge variant={exp.approved ? 'success' : 'warning'}>
                            {exp.approved ? (
                              <>
                                <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden />
                                Approved
                              </>
                            ) : (
                              <>
                                <Clock className="mr-1 h-3 w-3" aria-hidden />
                                Pending
                              </>
                            )}
                          </Badge>
                        </td>
                        <td>
                          {!exp.approved && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-critical hover:bg-critical/10 hover:text-critical"
                              aria-label="Delete expenditure"
                              onClick={() => handleDelete(exp._id || exp.id)}
                            >
                              <Trash2 className="h-4 w-4" aria-hidden />
                            </Button>
                          )}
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

      {/* Add Expenditure Dialog */}
      <Dialog
        open={showAddDialog}
        onOpenChange={(open) => {
          setShowAddDialog(open);
          if (!open) resetForm();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Record expenditure</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label>Description *</Label>
              <Input
                placeholder="e.g. Blood collection tubes, printer paper"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label>Amount (Le) *</Label>
                <Input
                  type="number"
                  placeholder="0.00"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div>
                <Label>Date</Label>
                <Input
                  type="date"
                  value={expenditureDate}
                  onChange={(e) => setExpenditureDate(e.target.value)}
                  max={new Date().toISOString().split('T')[0]}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label>Category</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Payment method</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map((m) => (
                      <SelectItem key={m.value} value={m.value}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label>Vendor / Supplier</Label>
                <Input
                  placeholder="Optional"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                />
              </div>
              <div>
                <Label>Receipt number</Label>
                <Input
                  placeholder="Optional"
                  value={receiptNumber}
                  onChange={(e) => setReceiptNumber(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label>Notes</Label>
              <Textarea
                placeholder="Any additional notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={createExpenditure.isPending}
            >
              {createExpenditure.isPending && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              )}
              <Banknote className="mr-2 h-4 w-4" aria-hidden />
              Record expenditure
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}

