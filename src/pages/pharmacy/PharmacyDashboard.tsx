import { useState, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { prescriptionService } from '@/services/prescriptionService';
import { medicationService } from '@/services/medicationService';
import { PrescriptionStatusEnum } from '@/types/prescription';
import { cn } from '@/lib/utils';
import { StatGrid, StatTile, Panel, ListRow, EmptyState } from '@/components/dashboard/DashboardKit';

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

  const stockAlertCount = lowStockItems.length + outOfStockItems.length;
  const cafSkuCount = cafStatus?.cafProductCount ?? cafCatalog.length;
  const cafHealthy = Boolean(
    cafStatus && cafStatus.cafConfigured && cafStatus.cafConnected !== false && !cafStatus.userBranchMismatch && cafSkuCount > 0,
  );

  return (
    <RoleLayout
      title="Dispensary"
      subtitle="Prescriptions to dispense and stock at a glance"
      role="pharmacist"
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        {/* Status strip */}
        <StatGrid>
          <StatTile label="Ready to dispense" value={paidWaiting.length} icon={ClipboardList} />
          <StatTile
            label="Awaiting payment"
            value={unpaid.length}
            icon={CreditCard}
            tone={unpaid.length > 0 ? 'warning' : 'default'}
          />
          <StatTile label="Dispensed today" value={dispensedToday.length} icon={CheckCircle} />
          <StatTile
            label="Stock alerts"
            value={stockAlertCount}
            icon={AlertTriangle}
            tone={stockAlertCount > 0 ? 'critical' : 'default'}
            hint={`${lowStockItems.length} low · ${outOfStockItems.length} out`}
            onClick={() => navigate('/pharmacy/inventory')}
          />
        </StatGrid>

        {/* Toolbar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] max-w-md flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Filter by patient or prescription #"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 pl-8 text-sm"
              />
            </div>

            {cafStatus && (
              <Badge variant={cafHealthy ? 'neutral' : 'warning'} title={cafStatus.hint} className="gap-1.5">
                <PlugZap className="h-3.5 w-3.5" />
                {!cafStatus.cafConfigured
                  ? 'Stock system not set up'
                  : cafStatus.cafConnected === false
                    ? 'Stock system offline'
                    : cafStatus.userBranchMismatch
                      ? 'Stock system: wrong branch'
                      : cafSkuCount === 0
                        ? 'No stock items in branch'
                        : `Stock live · ${cafSkuCount} items`}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="h-9 gap-1.5"
              onClick={() => {
                refetchPrescriptions();
                refetchCatalog();
              }}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', (isFetching || catalogFetching) && 'animate-spin')} />
              Refresh
            </Button>

            <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => navigate('/pharmacy/inventory')}>
              <Package className="h-3.5 w-3.5" />
              Stock
            </Button>

            <Button size="sm" className="h-9 gap-1.5" onClick={() => navigate('/reception/walk-in-receipt')}>
              <ShoppingBag className="h-3.5 w-3.5" />
              Walk-in sale
            </Button>
          </div>
        </div>

        {/* Two-pane console */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: queues */}
          <div className="space-y-4 lg:col-span-5">
            <section className="overflow-hidden rounded-lg border bg-card">
              <Tabs defaultValue="paid">
                <div className="border-b px-3 pt-2">
                  <TabsList className="h-auto gap-1 bg-transparent p-0">
                    <TabsTrigger
                      value="paid"
                      className="rounded-none pb-2 text-sm data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
                    >
                      Ready
                      {paidWaiting.length > 0 && (
                        <Badge variant="neutral" className="ml-1.5 px-1.5 tabular-nums">
                          {paidWaiting.length}
                        </Badge>
                      )}
                    </TabsTrigger>
                    <TabsTrigger
                      value="unpaid"
                      className="rounded-none pb-2 text-sm data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
                    >
                      Unpaid
                      {unpaid.length > 0 && (
                        <Badge variant="neutral" className="ml-1.5 px-1.5 tabular-nums">
                          {unpaid.length}
                        </Badge>
                      )}
                    </TabsTrigger>
                    <TabsTrigger
                      value="done"
                      className="rounded-none pb-2 text-sm data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
                    >
                      Dispensed today
                      {dispensedToday.length > 0 && (
                        <Badge variant="neutral" className="ml-1.5 px-1.5 tabular-nums">
                          {dispensedToday.length}
                        </Badge>
                      )}
                    </TabsTrigger>
                  </TabsList>
                </div>

                {/* Paid waiting list */}
                <TabsContent value="paid" className="mt-0">
                  <ScrollArea className="max-h-[calc(100vh-320px)] min-h-[380px]">
                    {isLoading ? (
                      <div className="flex flex-col items-center justify-center gap-2 py-12">
                        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                        <p className="text-xs text-muted-foreground">Loading queue…</p>
                      </div>
                    ) : filteredPaid.length === 0 ? (
                      <EmptyState
                        icon={ClipboardList}
                        title="Nothing to dispense"
                        description={searchTerm ? 'No matches found' : 'Prescriptions paid at reception appear here.'}
                      />
                    ) : (
                      <div className="divide-y">
                        {filteredPaid.map((rx: any) => (
                          <PrescriptionRow
                            key={getId(rx)}
                            rx={rx}
                            selected={selected && getId(selected) === getId(rx)}
                            onClick={() => setSelected(rx)}
                            badge={<Badge variant="success">Paid</Badge>}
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
                      <EmptyState
                        icon={CreditCard}
                        title="No unpaid prescriptions"
                        description="All prescriptions have been paid or completed."
                      />
                    ) : (
                      <div className="divide-y">
                        {filteredUnpaid.map((rx: any) => (
                          <PrescriptionRow
                            key={getId(rx)}
                            rx={rx}
                            selected={selected && getId(selected) === getId(rx)}
                            onClick={() => setSelected(rx)}
                            badge={
                              <Badge variant="warning" className="gap-1">
                                <Clock className="h-3 w-3" />
                                Awaiting payment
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
                      <EmptyState
                        icon={CheckCircle}
                        title="Nothing dispensed yet today"
                        description="Dispensed prescriptions are listed here."
                      />
                    ) : (
                      <div className="divide-y">
                        {filteredDispensed.map((rx: any) => (
                          <PrescriptionRow
                            key={getId(rx)}
                            rx={rx}
                            selected={selected && getId(selected) === getId(rx)}
                            onClick={() => setSelected(rx)}
                            badge={
                              <Badge variant="neutral" className="font-mono">
                                {rx.cafReceiptNumber ? `#${rx.cafReceiptNumber}` : 'Dispensed'}
                              </Badge>
                            }
                          />
                        ))}
                      </div>
                    )}
                  </ScrollArea>
                </TabsContent>
              </Tabs>
            </section>

            {/* Low stock */}
            {lowStockItems.length > 0 && (
              <Panel
                title="Low stock"
                count={lowStockItems.length}
                flush
                actions={
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => navigate('/pharmacy/inventory')}>
                    View stock <ArrowRight className="ml-1 h-3 w-3" />
                  </Button>
                }
              >
                {lowStockItems.slice(0, 4).map((m: any) => (
                  <ListRow
                    key={m._id}
                    title={m.name}
                    trailing={
                      <Badge variant="warning" className="tabular-nums">
                        {m.stockQuantity} {m.unit || 'left'}
                      </Badge>
                    }
                  />
                ))}
              </Panel>
            )}
          </div>

          {/* Right: detail & dispensing */}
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
              <div className="flex min-h-[460px] items-center justify-center rounded-lg border bg-card">
                <EmptyState
                  icon={Pill}
                  title="Select a prescription"
                  description={
                    paidWaiting.length > 0
                      ? `${paidWaiting.length} paid and ready to dispense. Pick one from the queue to check stock, interactions and allergies.`
                      : 'Pick one from the queue to check stock, interactions and allergies.'
                  }
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dispense confirmation */}
      <Dialog open={confirmOpen} onOpenChange={(open) => { setConfirmOpen(open); if (!open) setDispensingNotes(''); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirm dispense</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              This marks the prescription as dispensed and deducts the quantities from branch stock (CAF).
            </p>

            <div className="max-h-56 divide-y overflow-y-auto rounded-lg border">
              {selected?.items?.map((item: any, i: number) => (
                <div key={i} className="p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">{item.medicationName}</span>
                    <Badge variant="neutral" className="tabular-nums">Qty {item.quantity}</Badge>
                  </div>
                  {item.instructions && (
                    <p className="mt-0.5 text-xs text-muted-foreground">Label: {item.instructions}</p>
                  )}
                  {item.dosage && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.dosage} · {item.frequency} · {item.duration}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-foreground">
                Dispensing and counselling notes (optional)
              </label>
              <textarea
                className="w-full resize-none rounded-md border bg-background p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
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
              className="gap-1.5"
              onClick={() => dispense.mutate(getId(selected))}
              disabled={dispense.isPending}
            >
              {dispense.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Dispense and deduct stock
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
        'flex w-full items-start justify-between gap-3 border-l-2 border-l-transparent px-4 py-3 text-left transition-colors hover:bg-muted/50',
        selected && 'border-l-primary bg-primary/5',
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-foreground">{patientName(p)}</p>
          {p?.gender && (
            <span className="text-xs text-muted-foreground">({p.gender.charAt(0).toUpperCase()})</span>
          )}
        </div>
        <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">{rx.prescriptionNumber}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {rx.items?.length || 0} medication{rx.items?.length === 1 ? '' : 's'}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1.5">
        {badge}
        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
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

  return (
    <section className="overflow-hidden rounded-lg border bg-card">
      {/* Header */}
      <div className="border-b p-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <User className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-base font-semibold text-foreground">{patientName(patient)}</h2>
              <Badge variant="neutral" className="font-mono">
                {rx.prescriptionNumber}
              </Badge>
              {rx.cafReceiptNumber && (
                <Badge variant="neutral" className="font-mono">
                  Receipt #{rx.cafReceiptNumber}
                </Badge>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-xs text-muted-foreground">
              {patient?.patientId && <span className="font-mono">{patient.patientId}</span>}
              {patient?.gender && <span>· {patient.gender}</span>}
              {patient?.age && <span>· {patient.age} yrs</span>}
              {rx.createdAt && (
                <span>
                  · Prescribed {new Date(rx.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>

            {(rx.prescribedBy || rx.doctorId) && (
              <div className="mt-2 flex items-center gap-1.5 text-xs">
                <Stethoscope className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="font-medium text-foreground">
                  Prescriber: {rx.prescribedBy?.fullName || rx.doctorId?.fullName}
                </span>
                {rx.prescribedBy?.department && (
                  <span className="text-muted-foreground">({rx.prescribedBy.department})</span>
                )}
              </div>
            )}
          </div>

          <div className="shrink-0 self-start">
            {isDispensed && (
              <Badge variant="success" className="gap-1">
                <CheckCircle className="h-3.5 w-3.5" />
                Dispensed
              </Badge>
            )}
            {canDispense && <Badge variant="success">Ready to dispense</Badge>}
            {isUnpaid && <Badge variant="warning">Awaiting payment</Badge>}
          </div>
        </div>

        {patientAllergies.length > 0 && (
          <Alert className="mt-3 border-critical/30 bg-critical/10 px-3 py-2 [&>svg]:text-critical">
            <ShieldAlert className="h-4 w-4" />
            <AlertTitle className="text-sm font-semibold text-critical">Allergies</AlertTitle>
            <AlertDescription className="mt-0.5 text-sm text-foreground">
              {Array.isArray(patientAllergies) ? patientAllergies.join(', ') : patientAllergies}
            </AlertDescription>
          </Alert>
        )}

        {interactions.length > 0 && (
          <Alert className="mt-3 border-warning/30 bg-warning/10 px-3 py-2 [&>svg]:text-warning">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle className="text-sm font-semibold text-warning">Drug interaction</AlertTitle>
            <AlertDescription className="mt-0.5 text-sm text-foreground">
              <ul className="list-inside list-disc space-y-0.5">
                {interactions.map((warning, i) => (
                  <li key={i}>{warning}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
      </div>

      {/* Items */}
      <div className="space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">Items and stock</h3>
          {canDispense && (
            <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={onAdvancedDispense}>
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Packs / substitute
            </Button>
          )}
        </div>

        {rx.items?.length === 0 ? (
          <p className="text-sm text-muted-foreground">No prescription items found.</p>
        ) : (
          <div className="divide-y overflow-hidden rounded-lg border">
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
                <div key={i} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-foreground">{item.medicationName}</p>
                        {isCaf && <Badge variant="neutral">CAF</Badge>}
                        {hasStockInfo && (
                          <Badge variant={enoughStock ? 'neutral' : 'critical'} className="tabular-nums">
                            {enoughStock
                              ? `In stock: ${stock} ${unitLabel}`.trim()
                              : `Insufficient stock (${stock} ${unitLabel} left)`.trim()}
                          </Badge>
                        )}
                      </div>

                      <p className="mt-1 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">{item.dosage}</span> ·{' '}
                        <span className="font-medium text-foreground">{item.frequency}</span> ·{' '}
                        <span className="font-medium text-foreground">{item.duration}</span>
                        {item.route && item.route !== 'oral' && ` · Route: ${item.route}`}
                      </p>

                      {packHint && <p className="mt-0.5 text-xs text-muted-foreground">Packs: {packHint}</p>}

                      {item.instructions && (
                        <p className="mt-1.5 rounded-md bg-muted/50 px-2.5 py-1 text-xs text-muted-foreground">
                          Label: {item.instructions}
                        </p>
                      )}

                      {item.pharmacistNote && (
                        <p className="mt-1 rounded-md border border-warning/30 bg-warning/10 px-2.5 py-1 text-xs text-foreground">
                          Pharmacist note: {item.pharmacistNote}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 text-right">
                      <Badge variant={enoughStock ? 'neutral' : 'critical'} className="tabular-nums">
                        Qty {item.quantity}
                      </Badge>
                      {(item.unitPrice || catalogMed?.unitPrice) > 0 && (
                        <p className="mt-1 text-xs tabular-nums text-muted-foreground">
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
          <div className="rounded-lg bg-muted/40 p-3 text-sm">
            <p className="mb-1 text-xs font-medium text-muted-foreground">Doctor&apos;s notes</p>
            <p className="text-foreground">{rx.notes}</p>
          </div>
        )}

        {rx.dispensingNotes && (
          <div className="rounded-lg border p-3 text-sm">
            <p className="mb-1 text-xs font-medium text-muted-foreground">Dispensing notes</p>
            <p className="text-foreground">{rx.dispensingNotes}</p>
          </div>
        )}

        <Separator />

        {/* Footer actions */}
        <div className="flex flex-col justify-between gap-3 pt-1 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs text-muted-foreground">Total</p>
            <p className="text-xl font-semibold tabular-nums text-foreground">Le {Number(total || 0).toLocaleString()}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1"
              onClick={() => {
                toast.success(`Printing label for prescription ${rx.prescriptionNumber}`);
              }}
            >
              <Printer className="h-3.5 w-3.5" />
              Print label
            </Button>

            {canDispense && (
              <>
                <Button variant="outline" size="sm" className="gap-1" onClick={onAdvancedDispense}>
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Adjust packs / substitute
                </Button>
                <Button size="sm" className="gap-1.5" onClick={onDispense} disabled={isPending}>
                  {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pill className="h-4 w-4" />}
                  Dispense
                </Button>
              </>
            )}

            {isUnpaid && <Badge variant="warning">Pay at reception first</Badge>}

            {isDispensed && (
              <Badge variant="success" className="gap-1.5">
                <CheckCircle className="h-3.5 w-3.5" />
                Dispensed {new Date(rx.dispensedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                {rx.cafReceiptNumber ? ` · #${rx.cafReceiptNumber}` : ''}
              </Badge>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
