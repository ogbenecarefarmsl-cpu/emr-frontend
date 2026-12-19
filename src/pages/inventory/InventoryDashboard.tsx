import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { StatGrid, StatTile, Panel, ListRow, EmptyState } from '@/components/dashboard/DashboardKit';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { inventoryAPI } from '@/services/api';
import { medicationService } from '@/services/medicationService';

// UI
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

// Icons
import {
  Package, AlertTriangle, Clock, TrendingUp, Plus, Save,
  Boxes, Building2, ArrowUpCircle, ArrowDownCircle, Loader2, Search, Calendar,
  Trash2, RotateCcw, ShoppingCart,
} from 'lucide-react';

const serverMessage = (error: any, fallback: string) => {
  const msg = error?.response?.data?.message || error?.message;
  return (Array.isArray(msg) ? msg.join(', ') : msg) || fallback;
};

export default function InventoryDashboard() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const { data: dashboard, isLoading } = useQuery({
    queryKey: ['inventory', 'dashboard'],
    queryFn: () => inventoryAPI.getDashboard(),
    refetchInterval: 60 * 1000,
  });

  const { data: lowStock = [] } = useQuery({
    queryKey: ['inventory', 'low-stock'],
    queryFn: () => inventoryAPI.getLowStock(),
    refetchInterval: 60 * 1000,
  });

  const { data: expiring = [] } = useQuery({
    queryKey: ['inventory', 'expiring'],
    queryFn: () => inventoryAPI.getExpiringSoon(90),
    refetchInterval: 5 * 60 * 1000,
  });

  const { data: expired = [] } = useQuery({
    queryKey: ['inventory', 'expired'],
    queryFn: () => inventoryAPI.getExpiringSoon(0),
    refetchInterval: 5 * 60 * 1000,
  });

  const { data: movements = [] } = useQuery({
    queryKey: ['inventory', 'movements'],
    queryFn: () => inventoryAPI.getMovements({ limit: 50 }),
    refetchInterval: 30 * 1000,
  });

  // Only local, active medicines can be received/adjusted here; CAF products are
  // stocked in CAF and the server rejects them.
  const { data: allMedications = [] } = useQuery({
    queryKey: ['medications', 'local-inventory'],
    queryFn: async () =>
      (await medicationService.findAll()).filter(
        (m: any) => !m?.isCafSourced && !m?.__cafProduct && m?.isActive !== false,
      ),
    staleTime: 5 * 60 * 1000,
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => inventoryAPI.listSuppliers(),
    staleTime: 5 * 60 * 1000,
  });

  // Receive stock modal
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receiveForm, setReceiveForm] = useState({
    medicationId: '',
    quantity: '',
    batchNumber: '',
    expiryDate: '',
    unitCost: '',
    supplierId: '',
    invoiceNumber: '',
    notes: '',
  });
  const [medSearch, setMedSearch] = useState('');

  // Adjust stock modal
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustForm, setAdjustForm] = useState({
    medicationId: '',
    quantity: '',
    reason: '',
    notes: '',
  });

  // Supplier modal
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [supplierForm, setSupplierForm] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
  });

  const filteredMeds = useMemo(() => {
    if (!medSearch) return allMedications.slice(0, 50);
    return allMedications
      .filter((m: any) => m.name?.toLowerCase().includes(medSearch.toLowerCase()) || m.genericName?.toLowerCase().includes(medSearch.toLowerCase()))
      .slice(0, 50);
  }, [allMedications, medSearch]);

  const reorderList = useMemo(() => {
    if (!Array.isArray(lowStock)) return [];
    return lowStock
      .filter((m: any) => m.reorderLevel && m.stockQuantity <= m.reorderLevel)
      .map((m: any) => ({
        ...m,
        suggestedOrderQty: Math.max((m.reorderLevel * 2) - m.stockQuantity, m.reorderLevel),
      }));
  }, [lowStock]);

  const expiredItems = useMemo(() => {
    if (!Array.isArray(expired)) return [];
    return expired.filter((m: any) => m.expiryDate && new Date(m.expiryDate) < new Date());
  }, [expired]);

  const receiveStock = useMutation({
    mutationFn: () =>
      inventoryAPI.receiveStock({
        medicationId: receiveForm.medicationId,
        quantity: Math.max(1, parseInt(receiveForm.quantity) || 1),
        batchNumber: receiveForm.batchNumber || undefined,
        expiryDate: receiveForm.expiryDate || undefined,
        unitCost: receiveForm.unitCost ? parseFloat(receiveForm.unitCost) : undefined,
        supplierId: receiveForm.supplierId || undefined,
        invoiceNumber: receiveForm.invoiceNumber || undefined,
        notes: receiveForm.notes || undefined,
      }),
    onSuccess: () => {
      toast.success('Stock received successfully');
      setReceiveOpen(false);
      setReceiveForm({ medicationId: '', quantity: '', batchNumber: '', expiryDate: '', unitCost: '', supplierId: '', invoiceNumber: '', notes: '' });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['medications'] });
    },
    onError: (error: any) => toast.error(serverMessage(error, 'Failed to receive stock')),
  });

  const adjustStock = useMutation({
    mutationFn: () =>
      inventoryAPI.adjustStock({
        medicationId: adjustForm.medicationId,
        quantity: parseInt(adjustForm.quantity),
        reason: adjustForm.reason,
        notes: adjustForm.notes || undefined,
      }),
    onSuccess: () => {
      toast.success('Stock adjusted');
      setAdjustOpen(false);
      setAdjustForm({ medicationId: '', quantity: '', reason: '', notes: '' });
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['medications'] });
    },
    onError: (error: any) => toast.error(serverMessage(error, 'Failed to adjust stock')),
  });

  const createSupplier = useMutation({
    mutationFn: () => inventoryAPI.createSupplier(supplierForm),
    onSuccess: () => {
      toast.success('Supplier added');
      setSupplierOpen(false);
      setSupplierForm({ name: '', contactPerson: '', phone: '', email: '', address: '' });
      queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (error: any) => toast.error(serverMessage(error, 'Failed to add supplier')),
  });

  const formatCurrency = (n: number) => `Le ${Number(n || 0).toLocaleString()}`;
  const tabTriggerClass =
    'rounded-none text-sm data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none';

  return (
    <RoleLayout
      title="Inventory"
      subtitle="Stock levels, expiry and suppliers"
      role="inventory_manager"
      userName={profile?.fullName}
    >
      <div className="mb-4 space-y-4">
        {/* Metrics */}
        <StatGrid>
          <StatTile label="Total items" value={dashboard?.totalMedications || 0} icon={Package} />
          <StatTile
            label="Low stock"
            value={dashboard?.lowStockCount || 0}
            icon={AlertTriangle}
            tone={(dashboard?.lowStockCount || 0) > 0 ? 'warning' : 'default'}
          />
          <StatTile
            label="Expiring in 90 days"
            value={dashboard?.expiringSoonCount || 0}
            icon={Clock}
            tone={(dashboard?.expiringSoonCount || 0) > 0 ? 'warning' : 'default'}
          />
          <StatTile
            label="Expired"
            value={expiredItems.length}
            icon={Trash2}
            tone={expiredItems.length > 0 ? 'critical' : 'default'}
          />
          <StatTile label="Stock value" value={formatCurrency(dashboard?.stockValue || 0)} icon={TrendingUp} />
        </StatGrid>

        {/* Quick actions */}
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setReceiveOpen(true)} className="gap-1.5">
            <ArrowUpCircle className="h-4 w-4" />
            Receive stock
          </Button>
          <Button variant="outline" onClick={() => setAdjustOpen(true)} className="gap-1.5">
            <Boxes className="h-4 w-4" />
            Adjust stock
          </Button>
          <Button variant="outline" onClick={() => setSupplierOpen(true)} className="gap-1.5">
            <Building2 className="h-4 w-4" />
            Add supplier
          </Button>
        </div>
      </div>

      <Tabs defaultValue="low-stock" className="w-full">
        <TabsList className="h-auto w-full justify-start overflow-x-auto rounded-none border-b bg-transparent p-0">
          <TabsTrigger value="low-stock" className={tabTriggerClass}>
            Low stock
            {lowStock.length > 0 && <Badge variant="neutral" className="ml-1.5 px-1.5 tabular-nums">{lowStock.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="reorder" className={tabTriggerClass}>
            Reorder list
            {reorderList.length > 0 && <Badge variant="neutral" className="ml-1.5 px-1.5 tabular-nums">{reorderList.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="expiring" className={tabTriggerClass}>
            Expiring soon
            {expiring.length > 0 && <Badge variant="neutral" className="ml-1.5 px-1.5 tabular-nums">{expiring.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="expired" className={tabTriggerClass}>
            Expired
            {expiredItems.length > 0 && <Badge variant="neutral" className="ml-1.5 px-1.5 tabular-nums">{expiredItems.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="movements" className={tabTriggerClass}>
            Movements
          </TabsTrigger>
          <TabsTrigger value="suppliers" className={tabTriggerClass}>
            Suppliers
          </TabsTrigger>
        </TabsList>

        {/* Low Stock Tab */}
        <TabsContent value="low-stock" className="mt-4">
          <Panel title="At or below reorder level" count={lowStock.length} flush>
            {lowStock.length === 0 ? (
              <EmptyState icon={Package} title="All items are well stocked" />
            ) : (
              lowStock.map((m: any) => (
                <ListRow
                  key={m._id}
                  title={m.name}
                  meta={`${m.medicationCode} · ${m.dosageForm || 'N/A'}${m.strength ? ` · ${m.strength}` : ''}`}
                  trailing={
                    <>
                      <div className="text-right">
                        <p className="text-sm font-semibold tabular-nums text-warning">{m.stockQuantity} in stock</p>
                        <p className="text-xs tabular-nums text-muted-foreground">reorder at {m.reorderLevel}</p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setReceiveForm({ ...receiveForm, medicationId: m._id });
                          setMedSearch(m.name);
                          setReceiveOpen(true);
                        }}
                      >
                        <Plus className="mr-1 h-3.5 w-3.5" />
                        Restock
                      </Button>
                    </>
                  }
                />
              ))
            )}
          </Panel>
        </TabsContent>

        {/* Reorder List Tab */}
        <TabsContent value="reorder" className="mt-4">
          <Panel title="Reorder list" icon={ShoppingCart} count={reorderList.length} flush>
            {reorderList.length === 0 ? (
              <EmptyState icon={ShoppingCart} title="Nothing to reorder" description="All stock levels are adequate." />
            ) : (
              reorderList.map((m: any) => (
                <ListRow
                  key={m._id}
                  title={m.name}
                  meta={
                    <>
                      {m.medicationCode} · Current: {m.stockQuantity} · Reorder at: {m.reorderLevel} · Suggested:{' '}
                      <span className="font-medium text-foreground">
                        {m.suggestedOrderQty} {m.unit || 'units'}
                      </span>
                    </>
                  }
                  trailing={
                    <>
                      <Badge variant="neutral">{m.supplierId?.name || m.supplier || 'No supplier'}</Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setReceiveForm({ ...receiveForm, medicationId: m._id, quantity: String(m.suggestedOrderQty) });
                          setMedSearch(m.name);
                          setReceiveOpen(true);
                        }}
                      >
                        <RotateCcw className="mr-1 h-3.5 w-3.5" />
                        Reorder
                      </Button>
                    </>
                  }
                />
              ))
            )}
          </Panel>
        </TabsContent>

        {/* Expiring Tab */}
        <TabsContent value="expiring" className="mt-4">
          <Panel title="Expiring within 90 days" icon={Calendar} count={expiring.length} flush>
            {expiring.length === 0 ? (
              <EmptyState icon={Calendar} title="Nothing expiring in the next 90 days" />
            ) : (
              expiring.map((m: any) => {
                const daysLeft = m.expiryDate
                  ? Math.ceil((new Date(m.expiryDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
                  : null;
                return (
                  <ListRow
                    key={m._id}
                    title={m.name}
                    meta={`Batch: ${m.batchNumber || 'N/A'} · Stock: ${m.stockQuantity}`}
                    tone={daysLeft && daysLeft < 30 ? 'warning' : 'default'}
                    trailing={
                      <div className="text-right">
                        <p className="text-sm font-medium tabular-nums">
                          {m.expiryDate ? new Date(m.expiryDate).toLocaleDateString() : 'N/A'}
                        </p>
                        <p className={cn('text-xs tabular-nums', daysLeft && daysLeft < 30 ? 'text-warning' : 'text-muted-foreground')}>
                          {daysLeft ? `${daysLeft} days left` : ''}
                        </p>
                      </div>
                    }
                  />
                );
              })
            )}
          </Panel>
        </TabsContent>

        {/* Expired Tab */}
        <TabsContent value="expired" className="mt-4">
          <Panel
            title="Expired medications"
            icon={Trash2}
            count={expiredItems.length}
            flush
            actions={
              expiredItems.length > 0 ? (
                <Badge variant="critical">Remove {expiredItems.length} expired batch{expiredItems.length === 1 ? '' : 'es'}</Badge>
              ) : undefined
            }
          >
            {expiredItems.length === 0 ? (
              <EmptyState icon={Trash2} title="No expired medications" description="All batches are within expiry date." />
            ) : (
              expiredItems.map((m: any) => {
                const daysExpired = m.expiryDate
                  ? Math.ceil((Date.now() - new Date(m.expiryDate).getTime()) / (1000 * 60 * 60 * 24))
                  : null;
                return (
                  <ListRow
                    key={m._id}
                    title={m.name}
                    tone="critical"
                    meta={`Batch: ${m.batchNumber || 'N/A'} · Stock: ${m.stockQuantity} · Supplier: ${m.supplierId?.name || 'N/A'}`}
                    trailing={
                      <>
                        <div className="text-right">
                          <p className="text-sm font-medium tabular-nums text-critical">
                            Expired {m.expiryDate ? new Date(m.expiryDate).toLocaleDateString() : 'N/A'}
                          </p>
                          <p className="text-xs tabular-nums text-muted-foreground">
                            {daysExpired ? `${daysExpired} days ago` : ''}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            setAdjustForm({ ...adjustForm, medicationId: m._id, quantity: `-${m.stockQuantity}`, reason: 'Expired - removal from inventory' });
                            setAdjustOpen(true);
                          }}
                        >
                          <Trash2 className="mr-1 h-3.5 w-3.5" />
                          Remove
                        </Button>
                      </>
                    }
                  />
                );
              })
            )}
          </Panel>
        </TabsContent>

        {/* Movements Tab */}
        <TabsContent value="movements" className="mt-4">
          <Panel title="Recent stock movements" count={movements.length} flush>
            {movements.length === 0 ? (
              <EmptyState title="No movements recorded yet" />
            ) : (
              movements.map((m: any) => (
                <ListRow
                  key={m._id}
                  leading={
                    m.quantity > 0 ? (
                      <ArrowUpCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <ArrowDownCircle className="h-4 w-4 shrink-0 text-muted-foreground" />
                    )
                  }
                  title={m.medicationId?.name || 'Unknown medication'}
                  meta={`${m.movementType} · ${new Date(m.createdAt).toLocaleString()}${m.reason ? ` · ${m.reason}` : ''}`}
                  trailing={
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular-nums text-foreground">
                        {m.quantity > 0 ? '+' : ''}{m.quantity}
                      </p>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {m.stockBefore} → {m.stockAfter}
                      </p>
                    </div>
                  }
                />
              ))
            )}
          </Panel>
        </TabsContent>

        {/* Suppliers Tab */}
        <TabsContent value="suppliers" className="mt-4">
          <Panel
            title="Suppliers"
            count={suppliers.length}
            flush
            actions={
              <Button size="sm" variant="outline" onClick={() => setSupplierOpen(true)}>
                <Plus className="mr-1 h-3.5 w-3.5" />
                Add supplier
              </Button>
            }
          >
            {suppliers.length === 0 ? (
              <EmptyState icon={Building2} title="No suppliers yet" description="Add a supplier to link it to stock receipts." />
            ) : (
              suppliers.map((s: any) => (
                <ListRow
                  key={s._id}
                  title={s.name}
                  meta={s.contactPerson ? `Contact: ${s.contactPerson}` : undefined}
                  trailing={
                    <div className="text-right text-xs text-muted-foreground">
                      {s.phone && <p>{s.phone}</p>}
                      {s.email && <p>{s.email}</p>}
                    </div>
                  }
                />
              ))
            )}
          </Panel>
        </TabsContent>
      </Tabs>

      {/* Receive Stock Modal */}
      <Dialog open={receiveOpen} onOpenChange={setReceiveOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Receive Stock</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Medication</Label>
              <div className="relative mt-1">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={medSearch}
                  onChange={(e) => setMedSearch(e.target.value)}
                  placeholder="Search medication..."
                  className="pl-8"
                />
              </div>
              <div className="mt-2 border rounded-lg max-h-40 overflow-y-auto">
                {filteredMeds.map((m: any) => (
                  <div
                    key={m._id}
                    className={`p-2 hover:bg-muted/50 cursor-pointer border-b last:border-b-0 ${receiveForm.medicationId === m._id ? 'bg-primary/10' : ''}`}
                    onClick={() => {
                      setReceiveForm({ ...receiveForm, medicationId: m._id });
                      setMedSearch(m.name);
                    }}
                  >
                    <p className="text-sm font-medium">{m.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {m.medicationCode} - stock: {m.stockQuantity}
                    </p>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Quantity</Label>
                <Input
                  type="number"
                  min={1}
                  value={receiveForm.quantity}
                  onChange={(e) => setReceiveForm({ ...receiveForm, quantity: e.target.value })}
                />
              </div>
              <div>
                <Label>Unit Cost</Label>
                <Input
                  type="number"
                  value={receiveForm.unitCost}
                  onChange={(e) => setReceiveForm({ ...receiveForm, unitCost: e.target.value })}
                />
              </div>
              <div>
                <Label>Batch Number</Label>
                <Input value={receiveForm.batchNumber} onChange={(e) => setReceiveForm({ ...receiveForm, batchNumber: e.target.value })} />
              </div>
              <div>
                <Label>Expiry Date</Label>
                <Input type="date" value={receiveForm.expiryDate} onChange={(e) => setReceiveForm({ ...receiveForm, expiryDate: e.target.value })} />
              </div>
              <div>
                <Label>Supplier</Label>
                <Select value={receiveForm.supplierId} onValueChange={(v) => setReceiveForm({ ...receiveForm, supplierId: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select supplier" />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers.map((s: any) => (
                      <SelectItem key={s._id} value={s._id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Invoice Number</Label>
                <Input value={receiveForm.invoiceNumber} onChange={(e) => setReceiveForm({ ...receiveForm, invoiceNumber: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea value={receiveForm.notes} onChange={(e) => setReceiveForm({ ...receiveForm, notes: e.target.value })} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiveOpen(false)}>Cancel</Button>
            <Button
              onClick={() => receiveStock.mutate()}
              disabled={receiveStock.isPending || !receiveForm.medicationId || !receiveForm.quantity}
            >
              {receiveStock.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              Record Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Adjust Stock Modal */}
      <Dialog open={adjustOpen} onOpenChange={setAdjustOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Adjust Stock</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Medication</Label>
              <Select value={adjustForm.medicationId} onValueChange={(v) => setAdjustForm({ ...adjustForm, medicationId: v })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select medication" />
                </SelectTrigger>
                <SelectContent>
                  {allMedications.slice(0, 100).map((m: any) => (
                    <SelectItem key={m._id} value={m._id}>
                      {m.name} (stock: {m.stockQuantity})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Adjustment Quantity (use negative for decrease)</Label>
              <Input
                type="number"
                value={adjustForm.quantity}
                onChange={(e) => setAdjustForm({ ...adjustForm, quantity: e.target.value })}
                placeholder="e.g., -5 or 10"
              />
            </div>
            <div>
              <Label>Reason</Label>
              <Input
                value={adjustForm.reason}
                onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
                placeholder="e.g., Count correction, damaged"
              />
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea value={adjustForm.notes} onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdjustOpen(false)}>Cancel</Button>
            <Button
              onClick={() => adjustStock.mutate()}
              disabled={adjustStock.isPending || !adjustForm.medicationId || !adjustForm.quantity || !adjustForm.reason}
            >
              {adjustStock.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              Save Adjustment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Supplier Modal */}
      <Dialog open={supplierOpen} onOpenChange={setSupplierOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Supplier</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Name *</Label>
              <Input value={supplierForm.name} onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })} />
            </div>
            <div>
              <Label>Contact Person</Label>
              <Input value={supplierForm.contactPerson} onChange={(e) => setSupplierForm({ ...supplierForm, contactPerson: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Phone</Label>
                <Input value={supplierForm.phone} onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })} />
              </div>
              <div>
                <Label>Email</Label>
                <Input type="email" value={supplierForm.email} onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Address</Label>
              <Textarea value={supplierForm.address} onChange={(e) => setSupplierForm({ ...supplierForm, address: e.target.value })} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSupplierOpen(false)}>Cancel</Button>
            <Button
              onClick={() => createSupplier.mutate()}
              disabled={createSupplier.isPending || !supplierForm.name}
            >
              {createSupplier.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              Add Supplier
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}

