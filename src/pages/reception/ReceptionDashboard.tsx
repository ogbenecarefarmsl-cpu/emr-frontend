import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useRecentPatients } from '@/hooks/usePatients';
import { useRealtimePatients } from '@/hooks/useRealtimePatients';
import { useReceptionDashboard, useMarkConsultationPaid, usePendingClinicalOrders } from '@/hooks/useVisits';
import { useDailyIncome } from '@/hooks/useOrders';
import { useDoctorsLoad, useTodayAppointments } from '@/hooks/useBilling';
import { useActiveAdmissions } from '@/hooks/useAdmissions';
import { useMyBranch } from '@/hooks/useBranch';
import { treatmentPlanService } from '@/services/treatmentPlanService';
import type { TreatmentPlan } from '@/types/treatment-plan';
import { billingService } from '@/services/billingService';
import { prescriptionService } from '@/services/prescriptionService';
import { PendingOrders } from '@/components/reception/PendingOrders';
import { printTreatmentPlanReceipt } from '@/components/reception/printTreatmentPlan';
import { appointmentDoctorName, appointmentName, scheduledAppointments } from '@/components/reception/desk/deskData';
import { doctorLoadMeta } from '@/components/reception/desk/format';
import { StatTile, StatGrid, Panel, ListRow, EmptyState } from '@/components/dashboard/DashboardKit';
import { ordersAPI } from '@/services/api';
import { apiErrorMessage } from '@/lib/apiError';
import { getPatientFullName } from '@/utils/orderHelpers';

// UI Components
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';

// Icons
import {
  CreditCard,
  ArrowRight,
  UserPlus,
  Loader2,
  CheckCircle2,
  ClipboardCheck,
  ShoppingBag,
  Receipt,
  RefreshCw,
  Check,
  BedDouble,
  Pill,
  ClipboardList,
  FileText,
  Eye,
  Calendar,
  LucideIcon,
} from 'lucide-react';

/** Local calendar day as YYYY-MM-DD (the backend groups daily income by this day). */
function localDateKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Neutral action card for the top row (local to this page). */
function ActionCard({ title, hint, icon: Icon, onClick }: { title: string; hint: string; icon: LucideIcon; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center justify-between gap-3 rounded-lg border bg-card p-4 text-left transition-colors hover:border-foreground/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-foreground">{title}</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>
      </div>
      <Icon className="h-5 w-5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" aria-hidden />
    </button>
  );
}


export default function ReceptionDashboard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useRealtimePatients();

  // State
  const [activeTab, setActiveTab] = useState('care_flow');
  const [checkoutSubTab, setCheckoutSubTab] = useState('treatment_plans');
  const [collectVisit, setCollectVisit] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState('cash');

  // Treatment Plan quick pay modal state
  const [payPlan, setPayPlan] = useState<TreatmentPlan | null>(null);
  const [planPayMethod, setPlanPayMethod] = useState('cash');
  const [planPayNotes, setPlanPayNotes] = useState('');

  // Queries
  const { data: patients = [], isLoading: patientsLoading, refetch: refetchPatients } = useRecentPatients(8);
  const { data: receptionSnapshot, refetch: refetchReception } = useReceptionDashboard();
  const todayKey = localDateKey();
  const { data: dailyIncomeData = [], refetch: refetchIncome } = useDailyIncome(todayKey, todayKey);
  const doctorsLoad = useDoctorsLoad();
  const {
    data: activeAdmissionsData,
    isLoading: admissionsLoading,
    isError: admissionsError,
    error: admissionsErrorObj,
    refetch: refetchAdmissions,
  } = useActiveAdmissions();
  const activeAdmissions: any[] = Array.isArray(activeAdmissionsData) ? activeAdmissionsData : [];
  const { data: branch } = useMyBranch();
  const { data: pendingClinicalOrders = [], refetch: refetchClinicalOrders } = usePendingClinicalOrders();

  // Doctor Treatment plans sent to reception for checkout
  const { data: treatmentPlans = [], isLoading: plansLoading, refetch: refetchPlans } = useQuery({
    queryKey: ['treatment-plans', 'reception-dashboard'],
    queryFn: () => treatmentPlanService.findAll(),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

  // Prescriptions awaiting pharmacy checkout
  const { data: pendingPrescriptions = [], isLoading: prescriptionsLoading, refetch: refetchPrescriptions } = useQuery({
    queryKey: ['prescriptions', 'pending-payment-reception'],
    queryFn: () => prescriptionService.findPendingPayment(),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });

  const { data: patientOutstandingData, refetch: refetchOutstanding } = useQuery({
    queryKey: ['patient-outstanding'],
    queryFn: () => ordersAPI.getPatientOutstanding(),
    staleTime: 30_000,
  });

  const todayAppointments = useTodayAppointments();
  const appointments = scheduledAppointments(todayAppointments.data);
  const refetchAppointments = todayAppointments.refetch;

  const checkInMutation = useMutation({
    mutationFn: (id: string) => billingService.checkInAppointment(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      refetchAppointments();
    },
  });

  const handleCheckIn = async (apt: any) => {
    const patientRef = apt.patientId && typeof apt.patientId === 'object' ? apt.patientId._id : apt.patientId;
    try {
      await checkInMutation.mutateAsync(apt._id);
      toast.success(`${appointmentName(apt)} checked in. Start the visit.`);
      if (patientRef) navigate(`/reception/visit-registration?patient=${encodeURIComponent(String(patientRef))}`);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not check in this appointment'));
    }
  };

  const markConsultationPaid = useMarkConsultationPaid();

  const payTreatmentPlanMutation = useMutation({
    mutationFn: ({ id, amount, paymentMethod, notes }: { id: string; amount?: number; paymentMethod?: string; notes?: string }) =>
      treatmentPlanService.pay(id, { amount, paymentMethod, notes }),
    onSuccess: async (updatedPlan) => {
      queryClient.invalidateQueries({ queryKey: ['treatment-plans'] });
      queryClient.invalidateQueries({ queryKey: ['daily-income'] });
      queryClient.invalidateQueries({ queryKey: ['tills'] });
      setPayPlan(null);
      setPlanPayNotes('');
      toast.success(`Treatment plan payment recorded (Le ${Number(updatedPlan.amountPaid || 0).toLocaleString()})`);
      // Print the receipt like the Treatment plans page (best-effort: the payment is done).
      try {
        const printed = await printTreatmentPlanReceipt(updatedPlan as TreatmentPlan, branch);
        if (printed) toast.success('Treatment plan receipt printed');
        else toast.warning('Payment saved, but no receipt printer answered. Reprint from Treatment plans.');
      } catch {
        toast.warning('Payment saved, but the receipt could not be printed. Reprint from Treatment plans.');
      }
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Failed to record plan payment');
    },
  });

  // Snapshot extractions
  const doctorQueue = receptionSnapshot?.doctorQueue ?? [];
  const visitStats = receptionSnapshot?.todayStats;
  const pendingConsultationVisits = Array.isArray(receptionSnapshot?.pendingConsultationPayments)
    ? receptionSnapshot.pendingConsultationPayments
    : [];
  const awaitingTriageVisits = Array.isArray(receptionSnapshot?.awaitingTriage)
    ? receptionSnapshot.awaitingTriage
    : [];
  const pendingLabVisits = Array.isArray(receptionSnapshot?.pendingLabPayments)
    ? receptionSnapshot.pendingLabPayments
    : [];
  const pendingPharmacyVisits = Array.isArray(receptionSnapshot?.pendingPharmacyPayments)
    ? receptionSnapshot.pendingPharmacyPayments
    : [];

  // Tile counts are the lengths of the lists shown below, so a tile never disagrees with its list.
  const awaitingTriageCount = awaitingTriageVisits.length;

  // Only plans the doctor has sent to reception can be paid (drafts can still change).
  const pendingReceptionPlans = useMemo(() => {
    return (treatmentPlans as TreatmentPlan[]).filter(
      (p) => p.status === 'sent_to_reception' && (Number(p.totalAmount) || 0) - (Number(p.amountPaid) || 0) > 0.009,
    );
  }, [treatmentPlans]);

  // Group pending prescriptions by patient
  const prescriptionPatientGroups = useMemo(() => {
    const groups: Record<string, { patientId: string; patient: any; prescriptions: any[]; totalAmount: number; drugNames: string[] }> = {};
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
    return Object.values(groups);
  }, [pendingPrescriptions]);

  // Total checkout items waiting at reception (same lists as the Checkout tab)
  const clinicalOrderCount = Array.isArray(pendingClinicalOrders) ? pendingClinicalOrders.length : 0;
  const totalCheckoutCount = pendingReceptionPlans.length + prescriptionPatientGroups.length + clinicalOrderCount;

  // Today's Cash Drawer Balance
  const todayIncome = useMemo(() => {
    const empty = { totalIncome: 0, cashPayments: 0, orangeMoneyPayments: 0, afrimoneyPayments: 0 };
    if (!Array.isArray(dailyIncomeData) || dailyIncomeData.length === 0) return empty;
    // Only use the row for today (never yesterday's total before today's first payment).
    const today = dailyIncomeData.find((row: any) => {
      if (row?.dateKey) return row.dateKey === todayKey;
      const id = row?._id;
      if (id?.year) {
        return `${id.year}-${String(id.month).padStart(2, '0')}-${String(id.day).padStart(2, '0')}` === todayKey;
      }
      return row?.date ? localDateKey(new Date(row.date)) === todayKey : false;
    });
    if (!today) return empty;
    return {
      totalIncome: Number(today.totalIncome || 0),
      cashPayments: Number(today.cashPayments || 0),
      orangeMoneyPayments: Number(today.orangeMoneyPayments || 0),
      afrimoneyPayments: Number(today.afrimoneyPayments || 0),
    };
  }, [dailyIncomeData, todayKey]);

  // Doctors on duty with their live queue (same source as the new desk)
  const doctorLoad = doctorsLoad.data ?? [];

  // Handle consultation fee collection
  const handleConfirmConsultationPayment = async () => {
    if (!collectVisit) return;
    const visitId = collectVisit._id || collectVisit.id;

    try {
      await markConsultationPaid.mutateAsync({
        visitId,
        paymentMethod,
      });
      toast.success(`Consultation fee collected via ${paymentMethod.replace('_', ' ').toUpperCase()}. Patient queued for nurse vitals.`);
      setCollectVisit(null);
      setPaymentMethod('cash');
      refetchReception();
    } catch {
      // useMarkConsultationPaid already shows the error toast.
    }
  };

  // Handle treatment plan quick pay
  const handleConfirmPlanPayment = async () => {
    if (!payPlan) return;
    const planId = payPlan._id;
    const balance = payPlan.totalAmount - (payPlan.amountPaid || 0);

    // mutate (not mutateAsync): the mutation's onError shows the single error toast.
    payTreatmentPlanMutation.mutate({
      id: planId,
      amount: Math.round(balance * 100) / 100,
      paymentMethod: planPayMethod,
      notes: planPayNotes.trim() || undefined,
    });
  };

  const handleRefreshAll = () => {
    refetchPatients();
    refetchReception();
    refetchIncome();
    refetchOutstanding();
    refetchAppointments();
    refetchPlans();
    refetchPrescriptions();
    refetchAdmissions();
    refetchClinicalOrders();
    doctorsLoad.refetch();
    toast.success('Front-desk queues refreshed');
  };

  const outstandingPatientCount = patientOutstandingData?.patients?.length || 0;

  return (
    <RoleLayout
      title="Reception"
      subtitle="Check-in, fees and checkout"
      role="receptionist"
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        {/* Primary actions */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <ActionCard
            title="Register patient"
            hint="New patient record"
            icon={UserPlus}
            onClick={() => navigate('/reception/register')}
          />
          <ActionCard
            title="Start visit"
            hint="Check in an existing patient"
            icon={ClipboardCheck}
            onClick={() => navigate('/reception/visit-registration')}
          />
          <ActionCard
            title="Collect payment"
            hint="Cash, Orange Money, Afrimoney"
            icon={CreditCard}
            onClick={() => {
              setActiveTab('billing');
              setCheckoutSubTab('treatment_plans');
            }}
          />
          <ActionCard
            title="Walk-in sale"
            hint="Pharmacy and OTC"
            icon={ShoppingBag}
            onClick={() => navigate('/reception/walk-in-receipt')}
          />
        </div>

        {/* Today at a glance */}
        <StatGrid>
          <StatTile
            label="Waiting payment"
            value={pendingConsultationVisits.length}
            tone={pendingConsultationVisits.length > 0 ? 'warning' : 'default'}
            onClick={() => setActiveTab('care_flow')}
          />
          <StatTile
            label="At triage"
            value={awaitingTriageCount}
            onClick={() => setActiveTab('care_flow')}
          />
          <StatTile
            label="Doctor queue"
            value={doctorQueue.length}
            onClick={() => setActiveTab('care_flow')}
          />
          <StatTile
            label="Checkout due"
            value={totalCheckoutCount}
            tone={totalCheckoutCount > 0 ? 'warning' : 'default'}
            onClick={() => {
              setActiveTab('billing');
              setCheckoutSubTab('treatment_plans');
            }}
          />
          <StatTile
            label="Visits today"
            value={visitStats?.totalVisits ?? 0}
            onClick={() => navigate('/reception/patients')}
          />
          <StatTile
            label="Collected today"
            value={`Le ${todayIncome.totalIncome.toLocaleString()}`}
            hint={`Cash Le ${todayIncome.cashPayments.toLocaleString()} · MoMo Le ${(todayIncome.orangeMoneyPayments + todayIncome.afrimoneyPayments).toLocaleString()}`}
            onClick={() => navigate('/reception/reconciliation')}
          />
        </StatGrid>

        {/* Main tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <div className="flex items-center justify-between gap-2 border-b">
            <TabsList className="h-auto gap-4 bg-transparent p-0">
              <TabsTrigger
                value="care_flow"
                className="gap-1.5 rounded-none border-b-2 border-transparent px-1 pb-2.5 text-sm font-medium data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                Clinic flow
                {pendingConsultationVisits.length > 0 && (
                  <Badge variant="warning" className="ml-1 px-1.5 py-0 tabular-nums">
                    {pendingConsultationVisits.length} unpaid
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger
                value="billing"
                className="gap-1.5 rounded-none border-b-2 border-transparent px-1 pb-2.5 text-sm font-medium data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                Checkout
                {totalCheckoutCount > 0 && (
                  <Badge variant="neutral" className="ml-1 px-1.5 py-0 tabular-nums">
                    {totalCheckoutCount} due
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger
                value="debtors_appointments"
                className="gap-1.5 rounded-none border-b-2 border-transparent px-1 pb-2.5 text-sm font-medium data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                Appointments, beds and debtors
                {outstandingPatientCount > 0 && (
                  <Badge variant="neutral" className="ml-1 px-1.5 py-0 tabular-nums">
                    {outstandingPatientCount}
                  </Badge>
                )}
              </TabsTrigger>
            </TabsList>
            <Button
              variant="ghost"
              size="icon"
              className="mb-1 h-8 w-8 shrink-0 text-muted-foreground"
              onClick={handleRefreshAll}
              title="Refresh"
              aria-label="Refresh"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>

          {/* ───────── Tab 1: Clinic flow ───────── */}
          <TabsContent value="care_flow" className="mt-0 space-y-4">
            {pendingConsultationVisits.length > 0 && (
              <Panel
                title="Awaiting consultation fee"
                description="Collect the fee to send the patient to triage"
                count={pendingConsultationVisits.length}
              >
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {pendingConsultationVisits.map((v: any) => {
                    const p = v.patientId;
                    const visitId = v._id || v.id;
                    const fee = Number(v.consultationFee) || 0;

                    return (
                      <div key={visitId} className="flex flex-col justify-between gap-3 rounded-lg border p-3.5">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-medium text-foreground">{getPatientFullName(p)}</p>
                            <span className="shrink-0 font-mono text-xs text-muted-foreground">#{v.visitNumber}</span>
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {p?.gender} · {p?.age} yrs · {p?.phone || 'No phone'}
                          </p>
                          {v.chiefComplaint && (
                            <p className="mt-1 truncate text-xs text-foreground">{v.chiefComplaint}</p>
                          )}
                          <div className="mt-2 flex items-center justify-between border-t pt-2 text-xs">
                            <span className="text-muted-foreground">Fee due</span>
                            <span className="text-sm font-semibold tabular-nums text-foreground">
                              {fee > 0 ? `Le ${fee.toLocaleString()}` : 'No fee set'}
                            </span>
                          </div>
                        </div>

                        <Button size="sm" className="w-full" onClick={() => setCollectVisit(v)}>
                          Collect fee
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </Panel>
            )}

            {/* Doctors on duty */}
            <Panel
              title="Doctors on duty"
              description="Patients waiting per doctor"
              actions={
                <span className="text-xs tabular-nums text-muted-foreground">
                  {doctorLoad.reduce((n, d) => n + (d.waiting || 0), 0)} waiting
                </span>
              }
            >
              {doctorsLoad.isLoading ? (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : doctorsLoad.isError ? (
                <EmptyState
                  title="Doctor queues could not load"
                  className="py-6"
                  action={<Button variant="outline" size="sm" onClick={() => doctorsLoad.refetch()}>Try again</Button>}
                />
              ) : doctorLoad.length === 0 ? (
                <EmptyState title="No doctors on duty" className="py-6" />
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {doctorLoad.map((d) => {
                    const load = doctorLoadMeta(d);
                    return (
                      <div key={d.doctorId} className="flex flex-col justify-between rounded-lg border p-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">{d.name}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {[d.room, d.specialty].filter(Boolean).join(' · ') || 'General practice'}
                          </p>
                        </div>
                        <div className="mt-2 border-t pt-2">
                          <Badge variant={load.tone} className="tabular-nums">{load.label}</Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Ready for triage */}
              <Panel title="Ready for triage" count={awaitingTriageVisits.length} flush>
                <div className="max-h-72 overflow-y-auto">
                  {awaitingTriageVisits.length === 0 ? (
                    <EmptyState
                      icon={CheckCircle2}
                      title="No one waiting"
                      description="All checked-in patients have had vitals taken."
                    />
                  ) : (
                    awaitingTriageVisits.map((v: any) => {
                      const p = v.patientId;
                      const visitId = v._id || v.id;
                      return (
                        <ListRow
                          key={visitId}
                          title={getPatientFullName(p)}
                          meta={`#${v.visitNumber} · ${p?.phone || 'No phone'} · Checked in ${new Date(v.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
                          trailing={<Badge variant="info">Waiting for vitals</Badge>}
                        />
                      );
                    })
                  )}
                </div>
              </Panel>

              {/* Recent registrations */}
              <Panel
                title="Recent registrations"
                flush
                actions={
                  <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => navigate('/reception/patients')}>
                    All patients <ArrowRight className="h-3 w-3" />
                  </Button>
                }
              >
                <div className="max-h-72 overflow-y-auto">
                  {patientsLoading ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  ) : (
                    patients.slice(0, 5).map((patient: any) => {
                      const patientId = patient._id || patient.id;
                      const patientCode = patient.patientId || patient.patient_id || 'N/A';
                      const phone = patient.phone || patient.phoneNumber;
                      return (
                        <ListRow
                          key={patientId}
                          title={
                            <span className="flex items-center gap-2">
                              <span className="truncate">{getPatientFullName(patient)}</span>
                              <span className="font-mono text-xs font-normal text-muted-foreground">{patientCode}</span>
                            </span>
                          }
                          meta={
                            <>
                              {phone && <span>{phone} · </span>}
                              <span>Registered {new Date(patient.createdAt || Date.now()).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
                            </>
                          }
                          trailing={
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8"
                              onClick={() => navigate(`/reception/visit-registration?patient=${patientId}`)}
                            >
                              Start visit
                            </Button>
                          }
                        />
                      );
                    })
                  )}
                </div>
              </Panel>
            </div>
          </TabsContent>

          {/* ───────── Tab 2: Checkout ───────── */}
          <TabsContent value="billing" className="mt-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={checkoutSubTab === 'treatment_plans' ? 'default' : 'outline'}
                  className="h-8 gap-1.5"
                  onClick={() => setCheckoutSubTab('treatment_plans')}
                >
                  <ClipboardList className="h-4 w-4" />
                  Treatment plans
                  {pendingReceptionPlans.length > 0 && (
                    <span className="tabular-nums opacity-80">({pendingReceptionPlans.length})</span>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant={checkoutSubTab === 'prescriptions' ? 'default' : 'outline'}
                  className="h-8 gap-1.5"
                  onClick={() => setCheckoutSubTab('prescriptions')}
                >
                  <Pill className="h-4 w-4" />
                  Prescriptions
                  {prescriptionPatientGroups.length > 0 && (
                    <span className="tabular-nums opacity-80">({prescriptionPatientGroups.length})</span>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant={checkoutSubTab === 'diagnostic_orders' ? 'default' : 'outline'}
                  className="h-8 gap-1.5"
                  onClick={() => setCheckoutSubTab('diagnostic_orders')}
                >
                  <FileText className="h-4 w-4" />
                  Lab and pharmacy orders
                </Button>
              </div>

              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={() => navigate('/reception/treatment-plans')}>
                  All treatment plans <ArrowRight className="h-3 w-3" />
                </Button>
                <Button variant="ghost" size="sm" className="h-8 gap-1 text-xs" onClick={() => navigate('/reception/accounts-receivable')}>
                  Debtor accounts <ArrowRight className="h-3 w-3" />
                </Button>
              </div>
            </div>

            {/* Treatment plans */}
            {checkoutSubTab === 'treatment_plans' && (
              <Panel
                title="Treatment plans to pay"
                description="Sent from consultation rooms"
                count={pendingReceptionPlans.length}
              >
                {plansLoading ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : pendingReceptionPlans.length === 0 ? (
                  <EmptyState
                    icon={CheckCircle2}
                    title="No treatment plans waiting"
                    description="Plans sent by doctors for payment appear here."
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {pendingReceptionPlans.map((plan) => {
                      const patient = typeof plan.patientId === 'object' ? plan.patientId : null;
                      const balance = plan.totalAmount - (plan.amountPaid || 0);

                      return (
                        <div
                          key={plan._id}
                          className="flex flex-col justify-between gap-3 rounded-lg border p-4 transition-colors hover:border-foreground/20"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-medium text-foreground">
                                {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}
                              </span>
                              <span className="shrink-0 font-mono text-xs text-muted-foreground">{plan.planNumber}</span>
                            </div>

                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {patient?.patientId && <span className="font-mono">{patient.patientId} · </span>}
                              <span>{plan.createdByName || 'Doctor not recorded'}</span>
                            </p>

                            <div className="mt-2.5 flex flex-wrap gap-1">
                              {plan.items.slice(0, 3).map((item, idx) => (
                                <Badge key={idx} variant="neutral" className="max-w-[200px] truncate font-normal">
                                  {item.description || item.type}
                                </Badge>
                              ))}
                              {plan.items.length > 3 && (
                                <Badge variant="neutral" className="font-normal">
                                  +{plan.items.length - 3} more
                                </Badge>
                              )}
                            </div>

                            <div className="mt-3 flex items-baseline justify-between border-t pt-2.5 text-xs">
                              <span className="text-muted-foreground">Amount due</span>
                              <span className="text-base font-semibold tabular-nums text-foreground">
                                Le {balance.toLocaleString()}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 flex-1 gap-1"
                              onClick={() => navigate('/reception/treatment-plans')}
                            >
                              <Eye className="h-4 w-4" />
                              View items
                            </Button>
                            <Button size="sm" className="h-8 flex-1 gap-1" onClick={() => setPayPlan(plan)}>
                              <CreditCard className="h-4 w-4" />
                              Collect bill
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Panel>
            )}

            {/* Prescriptions */}
            {checkoutSubTab === 'prescriptions' && (
              <Panel
                title="Medicine bills"
                description="Prescriptions waiting for payment and dispensing"
                count={prescriptionPatientGroups.length}
                flush
              >
                {prescriptionsLoading ? (
                  <div className="flex items-center justify-center py-12">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : prescriptionPatientGroups.length === 0 ? (
                  <EmptyState
                    icon={CheckCircle2}
                    title="No medicine bills waiting"
                    description="All outpatient prescriptions are paid."
                  />
                ) : (
                  prescriptionPatientGroups.map((group) => {
                    const primaryRx = group.prescriptions[0];
                    const rxIds = group.prescriptions.map((rx: any) => rx._id).join(',');
                    return (
                      <ListRow
                        key={group.patientId}
                        title={
                          <span className="flex items-center gap-2">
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
                          </span>
                        }
                        meta={
                          <>
                            {group.drugNames.slice(0, 4).join(', ')}
                            {group.drugNames.length > 4 && ` +${group.drugNames.length - 4} more`}
                          </>
                        }
                        trailing={
                          <>
                            <span className="text-sm font-semibold tabular-nums text-foreground">
                              {group.totalAmount > 0 ? `Le ${group.totalAmount.toLocaleString()}` : 'Price at dispense'}
                            </span>
                            <Button
                              size="sm"
                              className="h-8 gap-1"
                              onClick={() => navigate(`/reception/dispense/${primaryRx._id}?rxIds=${encodeURIComponent(rxIds)}`)}
                            >
                              <Receipt className="h-4 w-4" />
                              Open bill
                            </Button>
                          </>
                        }
                      />
                    );
                  })
                )}
              </Panel>
            )}

            {/* Lab and pharmacy orders */}
            {checkoutSubTab === 'diagnostic_orders' && (
              <div id="pending-clinical-payments">
                <PendingOrders />
              </div>
            )}
          </TabsContent>

          {/* ───────── Tab 3: Appointments, beds and debtors ───────── */}
          <TabsContent value="debtors_appointments" className="mt-0">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Appointments */}
              <Panel
                title="Appointments today"
                count={appointments.length}
                flush
                actions={
                  <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => navigate('/reception/appointments')}>
                    View all <ArrowRight className="h-3 w-3" />
                  </Button>
                }
              >
                <div className="max-h-80 overflow-y-auto">
                  {todayAppointments.isLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  ) : todayAppointments.isError ? (
                    <EmptyState
                      icon={Calendar}
                      title="Appointments could not load"
                      action={<Button variant="outline" size="sm" onClick={() => refetchAppointments()}>Try again</Button>}
                    />
                  ) : appointments.length > 0 ? (
                    appointments.map((apt) => {
                      const doctorName = appointmentDoctorName(apt);
                      return (
                        <ListRow
                          key={apt._id}
                          title={appointmentName(apt)}
                          meta={
                            <>
                              {doctorName || 'Any doctor'} · {apt.time || 'Scheduled'}
                              {apt.reason && ` · ${apt.reason}`}
                            </>
                          }
                          trailing={
                            <Button
                              size="sm"
                              className="h-8 gap-1"
                              disabled={checkInMutation.isPending}
                              onClick={() => handleCheckIn(apt)}
                            >
                              <Check className="h-4 w-4" />
                              Check in
                            </Button>
                          }
                        />
                      );
                    })
                  ) : (
                    <EmptyState icon={Calendar} title="No appointments waiting" description="Everyone booked for today is checked in." />
                  )}
                </div>
              </Panel>

              {/* Ward beds */}
              <Panel title="Ward beds" description="Active admissions" count={activeAdmissions.length} flush>
                <div className="max-h-80 overflow-y-auto">
                  {admissionsLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  ) : admissionsError ? (
                    <EmptyState
                      icon={BedDouble}
                      title="Ward beds could not load"
                      description={apiErrorMessage(admissionsErrorObj, 'Check the connection, then try again.')}
                      action={<Button variant="outline" size="sm" onClick={() => refetchAdmissions()}>Try again</Button>}
                    />
                  ) : activeAdmissions.length > 0 ? (
                    activeAdmissions.map((adm: any) => {
                      const patient = adm.patientId;
                      const ward = adm.wardType ? `${String(adm.wardType).replace(/_/g, ' ')} ward` : 'Ward';
                      const doctorName = adm.doctorId && typeof adm.doctorId === 'object' ? adm.doctorId.fullName : '';
                      return (
                        <ListRow
                          key={adm._id || adm.id}
                          title={patient?.firstName ? `${patient.firstName} ${patient.lastName}` : 'Admitted inpatient'}
                          meta={
                            <>
                              <span className="capitalize">{ward}</span> · Bed {adm.bedNumber || 'not assigned'}
                              {doctorName && ` · ${doctorName}`}
                              {adm.diagnosis && ` · ${adm.diagnosis}`}
                            </>
                          }
                          trailing={<Badge variant="neutral">{adm.admissionNumber || 'Admitted'}</Badge>}
                        />
                      );
                    })
                  ) : (
                    <EmptyState icon={BedDouble} title="No active admissions" />
                  )}
                </div>
              </Panel>

              {/* Debtors */}
              <Panel
                title="Outstanding balances"
                count={outstandingPatientCount}
                flush
                actions={
                  <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => navigate('/reception/accounts-receivable')}>
                    Ledger <ArrowRight className="h-3 w-3" />
                  </Button>
                }
              >
                <div className="max-h-80 overflow-y-auto">
                  {patientOutstandingData?.patients && patientOutstandingData.patients.length > 0 ? (
                    patientOutstandingData.patients.map((item: any) => (
                      <ListRow
                        key={item.patientId}
                        title={`${item.firstName} ${item.lastName}`}
                        meta={<span className="font-mono">{item.patientCode} · {item.billCount} bill(s)</span>}
                        trailing={
                          <>
                            <span className="text-sm font-semibold tabular-nums text-critical">
                              Le {item.totalOwed.toLocaleString()}
                            </span>
                            <Button
                              size="sm"
                              className="h-8"
                              onClick={() => navigate(`/reception/payments?search=${encodeURIComponent(item.patientCode || '')}`)}
                            >
                              Collect
                            </Button>
                          </>
                        }
                      />
                    ))
                  ) : (
                    <EmptyState icon={CheckCircle2} title="No outstanding balances" />
                  )}
                </div>
              </Panel>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* Consultation fee dialog */}
      <Dialog open={!!collectVisit} onOpenChange={(open) => { if (!open) setCollectVisit(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Collect consultation fee</DialogTitle>
            <DialogDescription>
              Recording the payment sends the patient to triage.
            </DialogDescription>
          </DialogHeader>

          {collectVisit && (
            <div className="space-y-4 py-2 text-sm">
              <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Patient</span>
                  <span className="font-medium text-foreground">{getPatientFullName(collectVisit.patientId)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Visit</span>
                  <span className="font-mono text-foreground">#{collectVisit.visitNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Service</span>
                  <span className="capitalize text-foreground">{collectVisit.serviceType?.replace('_', ' ') || 'Normal Consultation'}</span>
                </div>
                <div className="flex items-baseline justify-between border-t pt-2">
                  <span className="font-medium text-muted-foreground">Amount due</span>
                  <span className="text-lg font-semibold tabular-nums text-foreground">
                    Le {Number(collectVisit.consultationFee || 0).toLocaleString()}
                  </span>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-medium text-foreground">Payment method</label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Select method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="orange_money">Orange Money</SelectItem>
                    <SelectItem value="afrimoney">Afrimoney</SelectItem>
                    <SelectItem value="wallet">Patient wallet</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setCollectVisit(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={markConsultationPaid.isPending}
              onClick={handleConfirmConsultationPayment}
            >
              {markConsultationPaid.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              Confirm and send to nurse
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Treatment plan payment dialog */}
      <Dialog open={!!payPlan} onOpenChange={(open) => { if (!open) setPayPlan(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Collect treatment plan payment</DialogTitle>
            <DialogDescription>
              Pay for the services and medicines in this plan.
            </DialogDescription>
          </DialogHeader>

          {payPlan && (
            <div className="space-y-4 py-2 text-sm">
              <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Patient</span>
                  <span className="font-medium text-foreground">
                    {typeof payPlan.patientId === 'object' ? `${payPlan.patientId?.firstName} ${payPlan.patientId?.lastName}` : 'Patient'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Plan</span>
                  <span className="font-mono text-foreground">{payPlan.planNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Items</span>
                  <span className="text-foreground">{payPlan.items.length} service(s)</span>
                </div>
                <div className="flex items-baseline justify-between border-t pt-2">
                  <span className="font-medium text-muted-foreground">Balance due</span>
                  <span className="text-lg font-semibold tabular-nums text-foreground">
                    Le {(payPlan.totalAmount - (payPlan.amountPaid || 0)).toLocaleString()}
                  </span>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-medium text-foreground">Payment method</label>
                <Select value={planPayMethod} onValueChange={setPlanPayMethod}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Select method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="orange_money">Orange Money</SelectItem>
                    <SelectItem value="afrimoney">Afrimoney</SelectItem>
                    <SelectItem value="wallet">Patient wallet</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="mb-1.5 block font-medium text-foreground">Receipt notes (optional)</label>
                <Input
                  placeholder="e.g. Cleared at front desk"
                  value={planPayNotes}
                  onChange={(e) => setPlanPayNotes(e.target.value)}
                  className="h-9"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setPayPlan(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={payTreatmentPlanMutation.isPending}
              onClick={handleConfirmPlanPayment}
            >
              {payTreatmentPlanMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              Confirm payment and print
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}
