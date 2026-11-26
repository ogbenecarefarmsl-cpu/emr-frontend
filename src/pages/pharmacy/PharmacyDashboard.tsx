import { useState, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { prescriptionService } from '@/services/prescriptionService';
import { medicationService } from '@/services/medicationService';
import { PrescriptionStatusEnum } from '@/types/prescription';
import { cn } from '@/lib/utils';

// UI
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { toast } from 'sonner';

// Icons
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  Loader2,
  Package,
  Pill,
  Search,
  User,
  ClipboardList,
  CreditCard,
  Send,
  ChevronRight,
  ArrowRight,
  Stethoscope,
  ShieldAlert,
  Printer,
  RefreshCw,
  ShoppingBag,
  PlugZap,
  SlidersHorizontal,
} from 'lucide-react';

const getId = (v: any) => v?._id || v?.id || v;
const patientName = (p: any) =>
  p ? `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Unknown Patient' : 'Unknown Patient';

export default function PharmacyDashboard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [dispensingNotes, setDispensingNotes] = useState('');

  const {
    data: prescriptions = [],
    isLoading,
    refetch: refetchPrescriptions,
    isFetching,
  } = useQuery({
    queryKey: ['prescriptions', 'pharmacy'],
    queryFn: () => prescriptionService.findAll(),
    refetchInterval: 15000,
    staleTime: 10000,
  });

  // Pull live CAF tenant + fallback medication catalog for real stock checks
  const {
    data: cafCatalog = [],
    refetch: refetchCatalog,
    isFetching: catalogFetching,
  } = useQuery({
    queryKey: ['medications', 'pharmacy-caf-catalog'],
    queryFn: () => medicationService.findAll(),
    refetchInterval: 60 * 1000,
    staleTime: 30 * 1000,
  });

  const { data: cafStatus } = useQuery({
    queryKey: ['medications', 'my-caf-status'],
    queryFn: () => medicationService.getMyCafStatus(),
    staleTime: 60 * 1000,
  });

  // Lookup map by CAF product ID / Mongo ID and normalized name
  const catalogLookup = useMemo(() => {
    const byId = new Map<string, any>();
    const byName = new Map<string, any>();
    for (const med of cafCatalog) {
      if (med._id) byId.set(String(med._id), med);
      if (med.cafProductId) byId.set(String(med.cafProductId), med);
      if (med.name) byName.set(String(med.name).toLowerCase().trim(), med);
    }
    return { byId, byName };
  }, [cafCatalog]);

  const lowStockItems = useMemo(() => {
    return cafCatalog.filter((m: any) => {
      const stock = Number(m.stockQuantity ?? 0);
      const threshold = typeof m.reorderLevel === 'number' && m.reorderLevel > 0 ? m.reorderLevel : 10;
      return stock > 0 && stock <= threshold;
    });
  }, [cafCatalog]);

  const outOfStockItems = useMemo(() => {
    return cafCatalog.filter((m: any) => Number(m.stockQuantity ?? 0) <= 0);
  }, [cafCatalog]);

  const dispense = useMutation({
    mutationFn: (id: string) => prescriptionService.dispense(id, dispensingNotes.trim() || undefined),
    onSuccess: (updatedRx: any) => {
      const cafRef = updatedRx?.cafReceiptNumber ? ` (CAF #${updatedRx.cafReceiptNumber})` : '';
      toast.success(`Prescription dispensed & deducted in CAF${cafRef}.`);
      setSelected(updatedRx || null);
      setConfirmOpen(false);
      setDispensingNotes('');
      queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
      queryClient.invalidateQueries({ queryKey: ['medications'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Failed to dispense prescription');
    },
  });

  // Filter prescriptions into buckets
  const paidWaiting = useMemo(
    () => prescriptions.filter((rx: any) => rx.status === PrescriptionStatusEnum.PENDING && rx.isPaid),
    [prescriptions],
  );
  const unpaid = useMemo(
    () => prescriptions.filter((rx: any) => rx.status === PrescriptionStatusEnum.PENDING && !rx.isPaid),
    [prescriptions],
  );
  const dispensedToday = useMemo(
    () =>
      prescriptions.filter((rx: any) => {
        if (rx.status !== PrescriptionStatusEnum.DISPENSED || !rx.dispensedAt) return false;
        return new Date(rx.dispensedAt).toDateString() === new Date().toDateString();
      }),
    [prescriptions],
  );

  const filter = (list: any[]) => {
    if (!searchTerm) return list;
    const q = searchTerm.toLowerCase();
    return list.filter(
      (rx: any) =>
        patientName(rx.patientId).toLowerCase().includes(q) ||
        rx.prescriptionNumber?.toLowerCase().includes(q),
    );
  };

  const filteredPaid = filter(paidWaiting);
  const filteredUnpaid = filter(unpaid);
  const filteredDispensed = filter(dispensedToday);

  const KNOWN_INTERACTIONS: Record<string, string> = {
    'warfarin,aspirin': 'Increased bleeding risk — monitor INR closely',
    'warfarin,ibuprofen': 'Increased bleeding risk — avoid NSAIDs',
    'metformin,contrast': 'Risk of lactic acidosis — hold metformin 48h',
    'lisinopril,potassium': 'Hyperkalemia risk — monitor K+ levels',
    'simvastatin,erythromycin': 'Rhabdomyolysis risk — avoid combination',
    'ciprofloxacin,theophylline': 'Increased theophylline levels — reduce dose',
    'methotrexate,nsaids': 'Methotrexate toxicity — avoid NSAIDs',
    'digoxin,amiodarone': 'Digoxin toxicity — reduce digoxin by 50%',
    'lithium,ibuprofen': 'Lithium toxicity — avoid NSAIDs',
    'ssri,maoi': 'Serotonin syndrome — contraindicated',
    'metronidazole,alcohol': 'Disulfiram-like reaction — avoid alcohol',
    'sildenafil,nitrates': 'Severe hypotension — contraindicated',
  };

  const checkInteractions = (items: any[]) => {
    if (!items || items.length < 2) return [];
    const names = items.map((i: any) => (i.medicationName || '').toLowerCase().trim());
    const interactions: string[] = [];
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        const keyA = `${names[i]},${names[j]}`;
        const keyB = `${names[j]},${names[i]}`;
        for (const [knownKey, warning] of Object.entries(KNOWN_INTERACTIONS)) {
          if (keyA.includes(knownKey) || keyB.includes(knownKey)) {
            interactions.push(warning);
          }
        }
      }
    }
    return [...new Set(interactions)];
  };

  return (
    <RoleLayout
      title="Pharmacy Dispensary (CAF Connected)"
      subtitle="Prescription fulfillment, CAF tenant stock deduction, pack/substitute dispensing, and patient counseling"
      role="pharmacist"
      userName={profile?.fullName}
    >
      {/* ───────── TOP HIGH-DENSITY STATUS STRIP ───────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 mb-5">
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Ready to Dispense</p>
            <p className="text-2xl font-bold text-primary mt-0.5">{paidWaiting.length}</p>
          </div>
          <div className="p-2.5 rounded-lg bg-primary/10 text-primary">
            <ClipboardList className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-xl border bg-card p-3 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Awaiting Payment</p>
            <p className="text-2xl font-bold text-amber-600 mt-0.5">{unpaid.length}</p>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/30">
            <CreditCard className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-xl border bg-card p-3 flex items-center justify-between shadow-xs">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Dispensed Today</p>
            <p className="text-2xl font-bold text-emerald-600 mt-0.5">{dispensedToday.length}</p>
          </div>
          <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30">
            <CheckCircle className="w-5 h-5" />
          </div>
        </div>

        <div
          onClick={() => navigate('/pharmacy/inventory')}
          className="cursor-pointer rounded-xl border bg-card p-3 flex items-center justify-between shadow-xs hover:border-amber-300 transition-colors"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">CAF Low Stock</p>
            <p className={cn('text-2xl font-bold mt-0.5', lowStockItems.length > 0 ? 'text-amber-600' : 'text-foreground')}>
              {lowStockItems.length}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/30">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div
          onClick={() => navigate('/pharmacy/inventory')}
          className="cursor-pointer rounded-xl border bg-card p-3 flex items-center justify-between shadow-xs hover:border-red-300 transition-colors"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">CAF Out of Stock</p>
            <p className={cn('text-2xl font-bold mt-0.5', outOfStockItems.length > 0 ? 'text-red-600' : 'text-foreground')}>
              {outOfStockItems.length}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-red-50 text-red-600 dark:bg-red-950/30">
            <Package className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* ───────── SEARCH & CAF TENANT TOOLBAR ───────── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4 bg-card border rounded-xl p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search patient name or prescription #..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 h-9 text-sm"
            />
          </div>

          {cafStatus && (
            <Badge
              variant="outline"
              title={cafStatus.hint}
              className={cn(
                'h-7 gap-1.5 px-2.5 text-[11px] font-medium',
                cafStatus.cafConfigured && cafStatus.cafConnected !== false && !cafStatus.userBranchMismatch && (cafStatus.cafProductCount ?? cafCatalog.length) > 0
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-800',
              )}
            >
              <PlugZap className="w-3.5 h-3.5" />
              {!cafStatus.cafConfigured
                ? 'CAF Not Configured'
                : cafStatus.cafConnected === false
                  ? 'CAF Connection Error'
                  : cafStatus.userBranchMismatch
                    ? 'CAF Branch Mismatch'
                    : (cafStatus.cafProductCount ?? cafCatalog.length) === 0
                      ? 'CAF Connected (0 SKUs in branch)'
                      : `CAF Live (${cafStatus.cafProductCount ?? cafCatalog.length} SKUs)`}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-9 text-xs gap-1"
            onClick={() => {
              refetchPrescriptions();
              refetchCatalog();
            }}
          >
            <RefreshCw className={cn('w-3.5 h-3.5', (isFetching || catalogFetching) && 'animate-spin')} />
            Sync CAF
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="h-9 text-xs gap-1.5"
            onClick={() => navigate('/pharmacy/inventory')}
          >
            <Package className="w-3.5 h-3.5" />
            CAF Catalog &amp; Stock
          </Button>

          <Button
            size="sm"
            className="h-9 text-xs gap-1.5"
            onClick={() => navigate('/reception/walk-in-receipt')}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Walk-in OTC
          </Button>
        </div>
      </div>

      {/* ───────── MAIN TWO-PANE DISPENSING CONSOLE ───────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT: Prescription queues (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-card border rounded-xl shadow-xs overflow-hidden">
            <Tabs defaultValue="paid">
              <div className="border-b px-3 pt-2 bg-muted/20">
                <TabsList className="bg-transparent h-auto p-0 gap-1">
                  <TabsTrigger
                    value="paid"
                    className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent rounded-none pb-2 text-xs"
                  >
                    Ready to Dispense
                    {paidWaiting.length > 0 && (
                      <Badge className="ml-1.5 h-4.5 min-w-4.5 text-[10px] bg-emerald-600">
                        {paidWaiting.length}
                      </Badge>
                    )}
                  </TabsTrigger>
                  <TabsTrigger
                    value="unpaid"
                    className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent rounded-none pb-2 text-xs"
                  >
                    Unpaid
                    {unpaid.length > 0 && (
                      <Badge variant="secondary" className="ml-1.5 h-4.5 min-w-4.5 text-[10px]">
                        {unpaid.length}
                      </Badge>
                    )}
                  </TabsTrigger>
                  <TabsTrigger
                    value="done"
                    className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent rounded-none pb-2 text-xs"
                  >
                    Dispensed Today
                    {dispensedToday.length > 0 && (
                      <span className="text-[10px] text-muted-foreground ml-1">({dispensedToday.length})</span>
                    )}
                  </TabsTrigger>
                </TabsList>
              </div>

              {/* Paid waiting list */}
              <TabsContent value="paid" className="mt-0">
                <ScrollArea className="max-h-[calc(100vh-320px)] min-h-[380px]">
                  {isLoading ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-2">
                      <Loader2 className="h-6 w-6 animate-spin text-primary" />
                      <p className="text-xs text-muted-foreground">Loading queue...</p>
                    </div>
                  ) : filteredPaid.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground text-sm space-y-2">
                      <ClipboardList className="w-8 h-8 mx-auto text-muted-foreground/40" />
                      <p className="font-medium">No prescriptions waiting for dispensing</p>
                      <p className="text-xs text-muted-foreground">
                        {searchTerm ? 'No matches found' : 'Orders paid at reception will appear here immediately'}
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y">
                      {filteredPaid.map((rx: any) => (
                        <PrescriptionRow
                          key={getId(rx)}
                          rx={rx}
                          selected={selected && getId(selected) === getId(rx)}
                          onClick={() => setSelected(rx)}
                          badge={<Badge className="bg-emerald-600 text-[10px] font-semibold">Paid • Ready</Badge>}
                        />
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </TabsContent>

              {/* Unpaid list */}
              <TabsContent value="unpaid" className="mt-0">
                <ScrollArea className="max-h-[calc(100vh-320px)] min-h-[380px]">
                  {filteredUnpaid.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground text-sm space-y-2">
                      <CreditCard className="w-8 h-8 mx-auto text-muted-foreground/40" />
                      <p className="font-medium">No unpaid prescriptions</p>
                      <p className="text-xs text-muted-foreground">All doctor orders have been paid or completed</p>
                    </div>
                  ) : (
                    <div className="divide-y">
                      {filteredUnpaid.map((rx: any) => (
                        <PrescriptionRow
                          key={getId(rx)}
                          rx={rx}
                          selected={selected && getId(selected) === getId(rx)}
                          onClick={() => setSelected(rx)}
                          badge={
                            <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-[10px]">
                              <Clock className="w-3 h-3 mr-0.5" />
                              Awaiting Payment
                            </Badge>
                          }
                        />
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </TabsContent>

              {/* Done today */}
              <TabsContent value="done" className="mt-0">
                <ScrollArea className="max-h-[calc(100vh-320px)] min-h-[380px]">
                  {filteredDispensed.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground text-sm space-y-2">
                      <CheckCircle className="w-8 h-8 mx-auto text-muted-foreground/40" />
                      <p className="font-medium">Nothing dispensed yet today</p>
                      <p className="text-xs text-muted-foreground">Fulfilled prescriptions will be logged here</p>
                    </div>
                  ) : (
                    <div className="divide-y">
                      {filteredDispensed.map((rx: any) => (
                        <PrescriptionRow
                          key={getId(rx)}
                          rx={rx}
                          selected={selected && getId(selected) === getId(rx)}
                          onClick={() => setSelected(rx)}
                          badge={
                            <Badge variant="outline" className="bg-slate-100 text-slate-700 text-[10px]">
                              <CheckCircle className="w-3 h-3 mr-0.5 text-emerald-600" />
                              {rx.cafReceiptNumber ? `CAF #${rx.cafReceiptNumber}` : 'Dispensed'}
                            </Badge>
                          }
                        />
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </TabsContent>
            </Tabs>
          </div>

          {/* CAF Low Stock Warning Card */}
          {lowStockItems.length > 0 && (
            <div className="bg-card border rounded-xl shadow-xs border-l-4 border-l-amber-500 overflow-hidden">
              <div className="px-4 py-2.5 border-b bg-muted/20 flex items-center justify-between">
                <h3 className="font-semibold text-xs flex items-center gap-1.5 text-amber-800 dark:text-amber-400">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  CAF Tenant Low Stock ({lowStockItems.length})
                </h3>
                <Button variant="ghost" size="sm" className="text-xs h-6 px-1.5" onClick={() => navigate('/pharmacy/inventory')}>
                  View catalog <ArrowRight className="w-3 h-3 ml-0.5" />
                </Button>
              </div>
              <div className="divide-y">
                {lowStockItems.slice(0, 4).map((m: any) => (
                  <div key={m._id} className="px-4 py-2 flex items-center justify-between text-xs">
                    <p className="font-medium truncate max-w-[200px]">{m.name}</p>
                    <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800 text-[10px] h-4.5">
                      {m.stockQuantity} {m.unit || 'left'}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: Prescription detail & dispensing console (7 cols) */}
        <div className="lg:col-span-7">
          {selected ? (
            <PrescriptionDetail
              rx={selected}
              catalogLookup={catalogLookup}
              onDispense={() => setConfirmOpen(true)}
              onAdvancedDispense={() => navigate(`/reception/dispense/${getId(selected)}`)}
              isPending={dispense.isPending}
              interactions={checkInteractions(selected.items || [])}
            />
          ) : (
            <div className="bg-card border rounded-xl shadow-xs flex flex-col items-center justify-center min-h-[460px] text-muted-foreground p-8 text-center">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mb-4">
                <Pill className="w-8 h-8" />
              </div>
              <p className="text-lg font-semibold text-foreground">Select Prescription to Dispense</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                Choose a patient order from the queue to check live CAF tenant stock, pack sizes, drug interactions, and deduct stock via CAF checkout.
              </p>
              {paidWaiting.length > 0 && (
                <div className="mt-4 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-800 text-xs font-medium border border-emerald-200">
                  {paidWaiting.length} prescription(s) paid and ready for immediate CAF dispensing
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ───────── DISPENSE CONFIRMATION MODAL ───────── */}
      <Dialog open={confirmOpen} onOpenChange={(open) => { setConfirmOpen(open); if (!open) setDispensingNotes(''); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pill className="w-5 h-5 text-primary" />
              Confirm CAF Dispense &amp; Checkout
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Confirming fulfills this prescription in EMR and runs an idempotent checkout against your branch&apos;s CAF tenant inventory.
            </p>

            <div className="border rounded-lg divide-y max-h-56 overflow-y-auto">
              {selected?.items?.map((item: any, i: number) => (
                <div key={i} className="p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground">{item.medicationName}</span>
                    <Badge variant="outline" className="font-mono">Qty {item.quantity}</Badge>
                  </div>
                  {item.instructions && (
                    <p className="text-xs text-muted-foreground mt-0.5 italic">
                      Label: {item.instructions}
                    </p>
                  )}
                  {item.dosage && (
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {item.dosage} • {item.frequency} • {item.duration}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div>
              <label className="text-xs font-semibold text-foreground block mb-1">
                Pharmacist Dispensing Notes &amp; Counseling Log (Optional)
              </label>
              <textarea
                className="w-full border rounded-lg p-2.5 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-primary"
                rows={2}
                placeholder="e.g. Counselled on taking with food. Patient informed of potential drowsiness."
                value={dispensingNotes}
                onChange={(e) => setDispensingNotes(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => { setConfirmOpen(false); setDispensingNotes(''); }}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="gap-1.5 font-medium"
              onClick={() => dispense.mutate(getId(selected))}
              disabled={dispense.isPending}
            >
              {dispense.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              Confirm &amp; Deduct in CAF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}

// ──────────── Helper Components ────────────

function PrescriptionRow({
  rx, selected, onClick, badge,
}: { rx: any; selected: boolean; onClick: () => void; badge: React.ReactNode }) {
  const p = rx.patientId;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'w-full text-left p-3.5 hover:bg-muted/50 transition-colors flex items-start justify-between gap-3',
        selected && 'bg-primary/5 border-l-4 border-l-primary',
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="font-semibold text-sm truncate text-foreground">{patientName(p)}</p>
          {p?.gender && (
            <span className="text-[10px] text-muted-foreground uppercase">({p.gender.charAt(0)})</span>
          )}
        </div>
        <p className="text-xs font-mono text-muted-foreground truncate mt-0.5">{rx.prescriptionNumber}</p>
        <p className="text-xs text-muted-foreground mt-1">
          {rx.items?.length || 0} prescribed medication{rx.items?.length === 1 ? '' : 's'}
        </p>
      </div>
      <div className="shrink-0 flex flex-col items-end gap-1.5">
        {badge}
        <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
      </div>
    </button>
  );
}

function PrescriptionDetail({
  rx,
  catalogLookup,
  onDispense,
  onAdvancedDispense,
  isPending,
  interactions,
}: {
  rx: any;
  catalogLookup: { byId: Map<string, any>; byName: Map<string, any> };
  onDispense: () => void;
  onAdvancedDispense: () => void;
  isPending: boolean;
  interactions: string[];
}) {
  const isDispensed = rx.status === 'dispensed';
  const isUnpaid = rx.status === 'pending' && !rx.isPaid;
  const canDispense = rx.status === 'pending' && rx.isPaid;
  const patient = rx.patientId;
  const total = rx.actualTotalAmount || rx.totalAmount || rx.items?.reduce((s: number, i: any) => s + (i.quantity * (i.unitPrice || 0)), 0) || 0;
  const patientAllergies = patient?.allergies || patient?.allergyDetails || [];
  const hasAlerts = interactions.length > 0 || patientAllergies.length > 0;

  return (
    <div className="bg-card border rounded-xl shadow-xs overflow-hidden">
      {/* Header Banner */}
      <div
        className={cn(
          'p-5 border-b',
          hasAlerts
            ? 'bg-gradient-to-r from-red-50/70 to-amber-50/70 dark:from-red-950/30 dark:to-amber-950/30 border-red-200'
            : 'bg-gradient-to-r from-primary/5 to-transparent',
        )}
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <User className="w-5 h-5 text-primary" />
              <h2 className="text-lg font-bold text-foreground">{patientName(patient)}</h2>
              <Badge variant="outline" className="font-mono text-xs">
                {rx.prescriptionNumber}
              </Badge>
              {rx.cafReceiptNumber && (
                <Badge variant="outline" className="border-purple-200 bg-purple-50 text-purple-800 font-mono text-[11px]">
                  CAF #{rx.cafReceiptNumber}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2.5 mt-1.5 text-xs text-muted-foreground flex-wrap">
              {patient?.patientId && <span className="font-mono">{patient.patientId}</span>}
              {patient?.gender && <span>• {patient.gender}</span>}
              {patient?.age && <span>• {patient.age} yrs</span>}
              {rx.createdAt && (
                <span>
                  • Prescribed {new Date(rx.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>

            {(rx.prescribedBy || rx.doctorId) && (
              <div className="flex items-center gap-1.5 mt-2 text-xs">
                <Stethoscope className="w-3.5 h-3.5 text-primary" />
                <span className="font-semibold text-foreground">
                  Prescriber: {rx.prescribedBy?.fullName || rx.doctorId?.fullName}
                </span>
                {rx.prescribedBy?.department && (
                  <span className="text-muted-foreground">({rx.prescribedBy.department})</span>
                )}
              </div>
            )}

            {patientAllergies.length > 0 && (
              <Alert variant="destructive" className="mt-3 py-2 px-3">
                <ShieldAlert className="w-4 h-4" />
                <AlertTitle className="text-xs font-bold uppercase tracking-wider">Patient Allergies</AlertTitle>
                <AlertDescription className="text-xs mt-0.5">
                  {Array.isArray(patientAllergies) ? patientAllergies.join(', ') : patientAllergies}
                </AlertDescription>
              </Alert>
            )}

            {interactions.length > 0 && (
              <Alert className="mt-3 py-2 px-3 border-amber-300 bg-amber-50 dark:bg-amber-950/30">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <AlertTitle className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  Drug Interaction Conflict Warning
                </AlertTitle>
                <AlertDescription className="text-xs mt-0.5 text-amber-700 dark:text-amber-400">
                  <ul className="list-disc list-inside space-y-0.5">
                    {interactions.map((warning, i) => (
                      <li key={i}>{warning}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
          </div>

          <div className="shrink-0 self-start">
            {isDispensed && (
              <Badge className="bg-emerald-600 gap-1 text-xs py-1">
                <CheckCircle className="w-3.5 h-3.5" />
                Fulfilled in CAF
              </Badge>
            )}
            {canDispense && (
              <Badge className="bg-primary text-xs py-1 font-semibold">
                Ready to Dispense
              </Badge>
            )}
            {isUnpaid && (
              <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 text-xs py-1">
                Awaiting Payment
              </Badge>
            )}
          </div>
        </div>
      </div>

      {/* Medications List */}
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Prescribed Items &amp; Live CAF Tenant Stock
          </h3>
          {canDispense && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs gap-1 text-primary"
              onClick={onAdvancedDispense}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Packs / Substitute
            </Button>
          )}
        </div>

        {rx.items?.length === 0 ? (
          <p className="text-sm text-muted-foreground">No prescription items found.</p>
        ) : (
          <div className="border rounded-xl overflow-hidden divide-y">
            {rx.items?.map((item: any, i: number) => {
              const populatedMed = typeof item.medicationId === 'object' ? item.medicationId : null;
              const rawMedId = populatedMed ? String(populatedMed._id || populatedMed.id) : String(item.medicationId || '');
              const catalogMed =
                catalogLookup.byId.get(rawMedId) ||
                catalogLookup.byName.get(String(item.medicationName || '').toLowerCase().trim()) ||
                populatedMed;

              const isCaf = Boolean(catalogMed?.__cafProduct || catalogMed?.isCafSourced || item.isCafSourced);
              const stock = typeof catalogMed?.stockQuantity === 'number' ? catalogMed.stockQuantity : undefined;
              const hasStockInfo = typeof stock === 'number';
              const enoughStock = hasStockInfo ? stock >= Number(item.quantity || 1) : true;
              const unitLabel = catalogMed?.baseUnit || catalogMed?.unit || '';
              const packHint = Array.isArray(catalogMed?.packSizes) && catalogMed.packSizes.length > 0
                ? catalogMed.packSizes.map((p: any) => `${p.name || 'Pack'} (${p.unitsPerPack || p.quantityPerPack || 1})`).join(', ')
                : null;

              return (
                <div key={i} className="p-4 hover:bg-muted/20 transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-bold text-sm text-foreground">{item.medicationName}</p>
                        {isCaf && (
                          <Badge variant="outline" className="border-purple-200 bg-purple-50 text-purple-700 text-[10px] h-5">
                            CAF
                          </Badge>
                        )}
                        {hasStockInfo && (
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px] h-5',
                              enoughStock
                                ? 'border-emerald-300 text-emerald-700 bg-emerald-50'
                                : 'border-red-300 text-red-700 bg-red-50',
                            )}
                          >
                            {enoughStock
                              ? `CAF Stock: ${stock} ${unitLabel}`.trim()
                              : `Insufficient in CAF (${stock} ${unitLabel} left)`.trim()}
                          </Badge>
                        )}
                      </div>

                      <p className="text-xs text-muted-foreground mt-1">
                        Regimen: <span className="text-foreground font-medium">{item.dosage}</span> •{' '}
                        <span className="text-foreground font-medium">{item.frequency}</span> •{' '}
                        <span className="text-foreground font-medium">{item.duration}</span>
                        {item.route && item.route !== 'oral' && ` • Route: ${item.route}`}
                      </p>

                      {packHint && (
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          CAF packs: {packHint}
                        </p>
                      )}

                      {item.instructions && (
                        <p className="text-xs italic text-muted-foreground mt-1.5 bg-muted/50 rounded-md px-2.5 py-1">
                          Label Instructions: {item.instructions}
                        </p>
                      )}

                      {item.pharmacistNote && (
                        <p className="text-xs text-amber-800 dark:text-amber-300 mt-1 bg-amber-50 dark:bg-amber-950/20 rounded-md px-2.5 py-1">
                          Pharmacist Note: {item.pharmacistNote}
                        </p>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <Badge variant={enoughStock ? 'outline' : 'destructive'} className="text-xs font-mono font-bold">
                        Qty {item.quantity}
                      </Badge>
                      {(item.unitPrice || catalogMed?.unitPrice) > 0 && (
                        <p className="text-xs text-muted-foreground mt-1">
                          @ Le {Number(item.unitPrice || catalogMed?.unitPrice || 0).toLocaleString()}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {rx.notes && (
          <div className="rounded-lg bg-muted/40 p-3 text-xs">
            <p className="font-semibold text-muted-foreground uppercase text-[10px] tracking-wider mb-1">
              Doctor&apos;s Clinical Notes
            </p>
            <p className="text-foreground">{rx.notes}</p>
          </div>
        )}

        {rx.dispensingNotes && (
          <div className="rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/50 p-3 text-xs">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300 uppercase text-[10px] tracking-wider mb-1">
              Pharmacist Dispensing Log
            </p>
            <p className="text-foreground">{rx.dispensingNotes}</p>
          </div>
        )}

        <Separator />

        {/* Footer actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div>
            <p className="text-xs text-muted-foreground">Prescription Total</p>
            <p className="text-2xl font-extrabold text-foreground">Le {Number(total || 0).toLocaleString()}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="text-xs gap-1"
              onClick={() => {
                toast.success(`Printing label for prescription ${rx.prescriptionNumber}`);
              }}
            >
              <Printer className="w-3.5 h-3.5" />
              Print Label
            </Button>

            {canDispense && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs gap-1"
                  onClick={onAdvancedDispense}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Adjust Packs / Substitute
                </Button>
                <Button size="default" className="font-bold gap-1.5 shadow-xs" onClick={onDispense} disabled={isPending}>
                  {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Pill className="w-4 h-4" />}
                  Quick Dispense (CAF)
                </Button>
              </>
            )}

            {isUnpaid && (
              <div className="px-3 py-1.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 text-amber-800 dark:text-amber-300 rounded-lg text-xs font-medium">
                Pending cashier payment at Reception
              </div>
            )}

            {isDispensed && (
              <div className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 text-emerald-800 dark:text-emerald-300 rounded-lg text-xs font-medium flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5" />
                Dispensed {new Date(rx.dispensedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                {rx.cafReceiptNumber ? ` • CAF #${rx.cafReceiptNumber}` : ''}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
