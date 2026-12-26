import { useState, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { usePendingClinicalOrders, useMarkOrderPaid } from '@/hooks/useVisits';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { Loader2, CreditCard, FlaskConical, Syringe, Pill, CheckCircle, ArrowRight, User, Shield } from 'lucide-react';
import { prescriptionService } from '@/services/prescriptionService';
import { insuranceClaimsAPI, insuranceBlocksAPI } from '@/services/api';
import { InsuranceStatusBadge } from '@/components/insurance/InsuranceStatusBadge';
import { Panel, EmptyState, SectionHeading } from '@/components/dashboard/DashboardKit';

type PatientGroup = {
  patientId: string;
  patient: any;
  prescriptions: any[];
  totalAmount: number;
  drugNames: string[];
};

export function PendingOrders() {
  const [activeTab, setActiveTab] = useState('all');
  const [selectedMethods, setSelectedMethods] = useState<Record<string, string>>({});
  const [insuranceOrder, setInsuranceOrder] = useState<any>(null);
  const [insuranceAmount, setInsuranceAmount] = useState('');
  const [insuranceReference, setInsuranceReference] = useState('');
  const [insuranceNotes, setInsuranceNotes] = useState('');
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: allOrders = [], isLoading, refetch } = usePendingClinicalOrders();
  const { data: labOrders = [] } = usePendingClinicalOrders('lab');
  const { data: pharmacyOrders = [] } = usePendingClinicalOrders('pharmacy');
  const procedureOrders = (allOrders as any[]).filter((o) => o.orderType === 'procedure');
  const { data: pendingPrescriptions = [], isLoading: prescriptionsLoading } = useQuery({
    queryKey: ['prescriptions', 'pending-payment'],
    queryFn: () => prescriptionService.findPendingPayment(),
    staleTime: 15 * 1000,
  });
  const markPaid = useMarkOrderPaid();
  const markOrderInsuranceMutation = useMutation({
    mutationFn: ({ orderId, amount, reference, notes }: { orderId: string; amount: number; reference?: string; notes?: string }) =>
      insuranceClaimsAPI.markOrderInsurance(orderId, amount, reference, notes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['payment-stats'] });
      queryClient.invalidateQueries({ queryKey: ['daily-income'] });
    },
  });

  // Fetch active blocks to check if patients are blocked from insurance
  const { data: activeBlocks = [] } = useQuery({
    queryKey: ['insurance-blocks-active'],
    queryFn: () => insuranceBlocksAPI.list({ isActive: 'true' }),
    staleTime: 30000,
  });

  // Create a lookup set of blocked patient IDs
  const blockedPatientIds = useMemo(() => {
    const ids = new Set<string>();
    for (const block of activeBlocks) {
      if (block.patientId?._id) ids.add(block.patientId._id);
    }
    return ids;
  }, [activeBlocks]);

  const blockedInsuranceKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const block of activeBlocks) {
      if (block.memberNumber && block.programCode) {
        keys.add(`${String(block.programCode).toUpperCase()}::${block.memberNumber}`);
      }
    }
    return keys;
  }, [activeBlocks]);

  const patientGroups = useMemo(() => {
    const groups: Record<string, PatientGroup> = {};
    for (const rx of pendingPrescriptions) {
      const patient = (rx as any).patientId;
      const pid = patient?._id || patient?.patientId || (rx as any).patientId?.toString() || 'unknown';
      if (!groups[pid]) {
        groups[pid] = {
          patientId: pid,
          patient,
          prescriptions: [],
          totalAmount: 0,
          drugNames: [],
        };
      }
      groups[pid].prescriptions.push(rx);
      groups[pid].totalAmount += Number((rx as any).totalAmount || 0);
      for (const item of ((rx as any).items || [])) {
        if (item.medicationName && !groups[pid].drugNames.includes(item.medicationName)) {
          groups[pid].drugNames.push(item.medicationName);
        }
      }
    }
    return Object.values(groups).sort((a, b) => b.prescriptions.length - a.prescriptions.length);
  }, [pendingPrescriptions]);

  const handleMarkPaid = async (orderId: string, paymentMethod: string = 'cash') => {
    try {
      await markPaid.mutateAsync({ orderId, paymentMethod });
      toast.success('Payment confirmed');
      refetch();
      // The payment is now counted on this cashier's till.
      queryClient.invalidateQueries({ queryKey: ['tills'] });
    } catch {
      // useMarkOrderPaid already shows the error toast.
    }
  };

  const handleMarkInsurance = async () => {
    if (!insuranceOrder) return;
    const amount = Number(insuranceAmount);
    const balance = Number(insuranceOrder.balance ?? insuranceOrder.total ?? 0);
    if (!Number.isFinite(amount) || amount <= 0 || amount > balance) {
      toast.error(`Enter an insurance amount between Le 0.01 and Le ${balance.toLocaleString()}`);
      return;
    }
    try {
      const result = await markOrderInsuranceMutation.mutateAsync({
        orderId: insuranceOrder._id || insuranceOrder.id,
        amount,
        reference: insuranceReference.trim() || undefined,
        notes: insuranceNotes.trim() || undefined,
      });
      const patientBalance = Number(result.patientBalance || 0);
      toast.success(patientBalance > 0
        ? `Insurance recorded. Patient balance: Le ${patientBalance.toLocaleString()}`
        : 'Insurance coverage recorded for this order');
      setInsuranceOrder(null);
      setInsuranceAmount('');
      setInsuranceReference('');
      setInsuranceNotes('');
      refetch();
    } catch (error: any) {
      toast.error(error.message || 'Failed to record insurance coverage');
    }
  };

  const navigateToDispense = (group: PatientGroup) => {
    const primaryRx = group.prescriptions[0];
    const rxIds = group.prescriptions.map((rx: any) => rx._id).join(',');
    navigate(`/reception/dispense/${primaryRx._id}?rxIds=${encodeURIComponent(rxIds)}`);
  };

  const getOrderTypeBadge = (orderType: string) => {
    switch (orderType) {
      case 'lab':
        return (
          <Badge variant="neutral" className="gap-1">
            <FlaskConical className="h-3 w-3" />
            Lab test
          </Badge>
        );
      case 'pharmacy':
        return (
          <Badge variant="neutral" className="gap-1">
            <Pill className="h-3 w-3" />
            Pharmacy order
          </Badge>
        );
      case 'procedure':
        return (
          <Badge variant="neutral" className="gap-1">
            <Syringe className="h-3 w-3" />
            Procedure
          </Badge>
        );
      default:
        return <Badge variant="neutral">{orderType}</Badge>;
    }
  };

  const paymentMethodSelect = (item: any) => (
    <select
      value={selectedMethods[item._id || item.id] || 'cash'}
      onChange={(e) => setSelectedMethods((prev) => ({ ...prev, [item._id || item.id]: e.target.value }))}
      aria-label="Payment method"
      className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      <option value="cash">Cash</option>
      <option value="orange_money">Orange Money</option>
      <option value="afrimoney">Afrimoney</option>
      <option value="wallet">Wallet</option>
    </select>
  );

  const collectButton = (item: any) => (
    <Button
      size="sm"
      onClick={() => handleMarkPaid(item._id || item.id, selectedMethods[item._id || item.id] || 'cash')}
      disabled={markPaid.isPending}
    >
      {markPaid.isPending ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <>
          <CreditCard className="h-4 w-4" />
          Collect payment
        </>
      )}
    </Button>
  );

  const renderPatientGroups = (groups: PatientGroup[]) => {
    if (groups.length === 0) {
      return (
        <EmptyState
          icon={CheckCircle}
          title="No medicine payments waiting"
          description="Prescribed medicines that need payment appear here."
        />
      );
    }

    return (
      <div className="rounded-lg border">
        {groups.map((group) => (
          <div
            key={group.patientId}
            role="button"
            tabIndex={0}
            onClick={() => navigateToDispense(group)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigateToDispense(group);
              }
            }}
            className="flex cursor-pointer flex-wrap items-center gap-3 border-b px-4 py-3 last:border-b-0 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted">
              <User className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                <span className="truncate">
                  {group.patient?.firstName} {group.patient?.lastName}
                </span>
                <span className="font-mono text-xs font-normal text-muted-foreground">
                  {group.patient?.patientId || group.patientId}
                </span>
                <Badge variant="neutral" className="gap-1">
                  <Pill className="h-3 w-3" />
                  {group.prescriptions.length} Rx
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {group.drugNames.slice(0, 4).join(', ')}
                {group.drugNames.length > 4 && ` +${group.drugNames.length - 4} more`}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {group.prescriptions.map((rx: any) => rx.prescriptionNumber).join(', ')}
                {' · By '}
                {[...new Set(group.prescriptions.map((rx: any) => rx.prescribedBy?.fullName || rx.doctorId?.fullName || 'Unknown'))].join(', ')}
                {group.patient?.phone && ` · ${group.patient.phone}`}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <span className="text-sm font-semibold tabular-nums text-foreground">
                {group.totalAmount > 0 ? `Le ${group.totalAmount.toLocaleString()}` : 'Price at dispense'}
              </span>
              <Button
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  navigateToDispense(group);
                }}
              >
                Open bill
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderOrderList = (items: any[]) => {
    if (items.length === 0) {
      return (
        <EmptyState
          icon={CheckCircle}
          title="No order payments waiting"
          description="Lab tests and pharmacy orders that need payment appear here."
        />
      );
    }

    return (
      <div className="rounded-lg border">
        {items.map((item: any) => {
          const patient = item.patientId;
          const patientName = patient
            ? `${patient.firstName} ${patient.lastName}`
            : 'Unknown Patient';
          const total = Number(item.total || 0);
          // What the patient still owes (after insurance / partial payments): this is what
          // "Collect payment" charges, so it is what we show.
          const due = Math.max(0, Math.round((total - Number(item.amountPaid || 0)) * 100) / 100);
          const isInsurancePatient = !!item.visitId?.insurance?.programCode;
          const insuranceKey = item.visitId?.insurance?.memberNumber && item.visitId?.insurance?.programCode
            ? `${String(item.visitId.insurance.programCode).toUpperCase()}::${item.visitId.insurance.memberNumber}`
            : '';
          const isBlocked = blockedPatientIds.has(item.patientId?._id) || (insuranceKey ? blockedInsuranceKeys.has(insuranceKey) : false);

          return (
            <div
              key={item._id || item.id}
              className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 last:border-b-0"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                  <span className="truncate">{patientName}</span>
                  {getOrderTypeBadge(item.orderType)}
                  {isInsurancePatient && (
                    <InsuranceStatusBadge
                      insurance={item.visitId.insurance}
                      eligibility={isBlocked ? { status: 'blocked' } as any : undefined}
                      patientBalance={item.paymentStatus === 'partial' ? Number(item.balance || 0) : 0}
                      compact
                    />
                  )}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {patient?.patientId} · Order {item.orderNumber} · By {item.orderedBy?.fullName || 'Unknown'}
                </p>
                {item.order_tests && item.order_tests.length > 0 && (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {item.orderType === 'procedure' ? 'Procedures' : 'Tests'}:{' '}
                    <span className="text-foreground">
                      {item.order_tests.map((test: any) => test.testName).join(', ')}
                    </span>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <p className="text-sm font-semibold tabular-nums text-foreground">
                    Le {due.toLocaleString()}
                  </p>
                  {due !== total && (
                    <p className="text-xs tabular-nums text-muted-foreground">of Le {total.toLocaleString()}</p>
                  )}
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {new Date(item.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {isInsurancePatient && !isBlocked && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setInsuranceOrder(item);
                        setInsuranceAmount(String(Number(item.balance ?? item.total ?? 0)));
                        setInsuranceReference('');
                        setInsuranceNotes('');
                      }}
                      disabled={markOrderInsuranceMutation.isPending}
                    >
                      {markOrderInsuranceMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <Shield className="h-4 w-4" />
                          Cover by insurance
                        </>
                      )}
                    </Button>
                  )}
                  {paymentMethodSelect(item)}
                  {collectButton(item)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // Everyone with something to pay, whether for medicines or for an order
  const payingPatients = new Set(
    [...(pendingPrescriptions as any[]), ...(allOrders as any[])].map((bill) => String(bill.patientId?._id ?? bill.patientId)),
  ).size;

  if (isLoading || prescriptionsLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <>
    <Panel
      title="Payments to collect"
      description={`${payingPatients} patient${payingPatients !== 1 ? 's' : ''}, ${pendingPrescriptions.length + allOrders.length} items`}
    >
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-5 h-auto">
          <TabsTrigger value="all">
            All ({pendingPrescriptions.length + allOrders.length})
          </TabsTrigger>
          <TabsTrigger value="lab">
            Lab tests ({labOrders.length})
          </TabsTrigger>
          <TabsTrigger value="prescription">
            Medicines ({pendingPrescriptions.length})
          </TabsTrigger>
          <TabsTrigger value="procedure">
            Procedures ({procedureOrders.length})
          </TabsTrigger>
          <TabsTrigger value="pharmacy">
            Pharmacy orders ({pharmacyOrders.length})
          </TabsTrigger>
        </TabsList>
        <TabsContent value="all" className="mt-4 space-y-4">
          {patientGroups.length > 0 && (
            <div className="space-y-2">
              <SectionHeading title="Medicine bills by patient" />
              {renderPatientGroups(patientGroups)}
            </div>
          )}
          {allOrders.length > 0 && (
            <div className="space-y-2">
              <SectionHeading title="Tests, procedures and pharmacy orders" />
              {renderOrderList(allOrders)}
            </div>
          )}
          {patientGroups.length === 0 && allOrders.length === 0 && (
            <EmptyState icon={CheckCircle} title="No payments waiting" />
          )}
        </TabsContent>
        <TabsContent value="lab" className="mt-4">
          {renderOrderList(labOrders)}
        </TabsContent>
        <TabsContent value="prescription" className="mt-4">
          {renderPatientGroups(patientGroups)}
        </TabsContent>
        <TabsContent value="procedure" className="mt-4">
          {renderOrderList(procedureOrders)}
        </TabsContent>
        <TabsContent value="pharmacy" className="mt-4">
          {renderOrderList(pharmacyOrders)}
        </TabsContent>
      </Tabs>
    </Panel>
    <Dialog open={!!insuranceOrder} onOpenChange={(open) => !open && setInsuranceOrder(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Apply insurance cover</DialogTitle>
          <DialogDescription>
            Enter the amount insurance will cover. The patient pays any remaining balance.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-md border bg-muted/30 p-3 text-sm">
            <div className="flex justify-between"><span>Order total</span><span className="font-semibold tabular-nums">Le {Number(insuranceOrder?.total || 0).toLocaleString()}</span></div>
            <div className="mt-1 flex justify-between"><span>Current balance</span><span className="font-semibold tabular-nums">Le {Number(insuranceOrder?.balance ?? insuranceOrder?.total ?? 0).toLocaleString()}</span></div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="insurance-amount">Insurance will pay (Le)</Label>
            <Input
              id="insurance-amount"
              type="number"
              min="0.01"
              step="0.01"
              max={Number(insuranceOrder?.balance ?? insuranceOrder?.total ?? 0)}
              value={insuranceAmount}
              onChange={(event) => setInsuranceAmount(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="insurance-reference">How did you verify it? (optional)</Label>
            <Input
              id="insurance-reference"
              value={insuranceReference}
              onChange={(event) => setInsuranceReference(event.target.value)}
              placeholder="Card checked, phone authorization, letter or reference number"
            />
            <p className="text-xs text-muted-foreground">Use the card, phone confirmation, letter, or any reasonable check available today.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="insurance-notes">Notes for Admin (optional)</Label>
            <Input
              id="insurance-notes"
              value={insuranceNotes}
              onChange={(event) => setInsuranceNotes(event.target.value)}
              placeholder="Who was contacted or what was checked"
            />
          </div>
          {Number(insuranceAmount) > 0 ? (
            <div className="flex items-center justify-between rounded-md border border-warning/30 bg-warning/10 p-3 text-sm text-foreground">
              <span>Patient pays</span>
              <span className="font-semibold tabular-nums">Le {Math.max(0, Number(insuranceOrder?.balance ?? insuranceOrder?.total ?? 0) - Number(insuranceAmount)).toLocaleString()}</span>
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setInsuranceOrder(null)}>Cancel</Button>
          <Button onClick={handleMarkInsurance} disabled={markOrderInsuranceMutation.isPending}>
            {markOrderInsuranceMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shield className="h-4 w-4" />}
            Apply insurance cover
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
