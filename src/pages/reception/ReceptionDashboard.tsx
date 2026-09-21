import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useRecentPatients, useSearchPatients } from '@/hooks/usePatients';
import { useRealtimePatients } from '@/hooks/useRealtimePatients';
import { useReceptionDashboard, useMarkConsultationPaid } from '@/hooks/useVisits';
import { useDailyIncome } from '@/hooks/useOrders';
import { useDoctors } from '@/hooks/useDoctors';
import { useActiveAdmissions } from '@/hooks/useAdmissions';
import { treatmentPlanService, TreatmentPlan } from '@/services/treatmentPlanService';
import { prescriptionService } from '@/services/prescriptionService';
import { PendingOrders } from '@/components/reception/PendingOrders';
import api, { ordersAPI } from '@/services/api';
import { getPatientFullName } from '@/utils/orderHelpers';
import { cn } from '@/lib/utils';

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
  Users,
  CreditCard,
  ArrowRight,
  UserPlus,
  Loader2,
  CheckCircle2,
  ClipboardCheck,
  AlertTriangle,
  Phone,
  Search,
  Banknote,
  Smartphone,
  Wallet,
  Calendar,
  Clock,
  Stethoscope,
  ShoppingBag,
  Receipt,
  Printer,
  RefreshCw,
  Check,
  Building2,
  ChevronRight,
  Activity,
  BedDouble,
  Pill,
  ClipboardList,
  ReceiptText,
  BadgeDollarSign,
  FileText,
  Eye,
  HeartPulse,
} from 'lucide-react';

export default function ReceptionDashboard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useRealtimePatients();

  // State
  const [activeTab, setActiveTab] = useState('care_flow');
  const [checkoutSubTab, setCheckoutSubTab] = useState('treatment_plans');
  const [patientSearchTerm, setPatientSearchTerm] = useState('');
  const [collectVisit, setCollectVisit] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState('cash');

  // Treatment Plan quick pay modal state
  const [payPlan, setPayPlan] = useState<TreatmentPlan | null>(null);
  const [planPayMethod, setPlanPayMethod] = useState('cash');
  const [planPayNotes, setPlanPayNotes] = useState('');

  // Queries
  const { data: patients = [], isLoading: patientsLoading, refetch: refetchPatients } = useRecentPatients(8);
  const { data: searchResults = [], isLoading: searchLoading } = useSearchPatients(patientSearchTerm);
  const { data: receptionSnapshot, refetch: refetchReception } = useReceptionDashboard();
  const { data: dailyIncomeData = [], refetch: refetchIncome } = useDailyIncome();
  const { data: doctors = [] } = useDoctors();
  const { data: activeAdmissions = [], refetch: refetchAdmissions } = useActiveAdmissions();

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

  const { data: appointments = [], refetch: refetchAppointments } = useQuery({
    queryKey: ['appointments', 'today'],
    queryFn: async () => {
      const res = await api.get('/appointments');
      return res.data || [];
    },
    refetchInterval: 30 * 1000,
  });

  const markConsultationPaid = useMarkConsultationPaid();

  const payTreatmentPlanMutation = useMutation({
    mutationFn: ({ id, amount, paymentMethod, notes }: { id: string; amount?: number; paymentMethod?: string; notes?: string }) =>
      treatmentPlanService.pay(id, { amount, paymentMethod, notes }),
    onSuccess: (updatedPlan) => {
      queryClient.invalidateQueries({ queryKey: ['treatment-plans'] });
      queryClient.invalidateQueries({ queryKey: ['daily-income'] });
      setPayPlan(null);
      setPlanPayNotes('');
      toast.success(`Treatment plan payment recorded (Le ${Number(updatedPlan.amountPaid || 0).toLocaleString()})`);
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

  const awaitingTriageCount = visitStats?.awaitingTriage ?? awaitingTriageVisits.length;

  // Filter treatment plans ready for front-desk payment
  const pendingReceptionPlans = useMemo(() => {
    return treatmentPlans.filter(
      (p) => p.status === 'sent_to_reception' || (p.status !== 'cancelled' && p.status !== 'completed' && (p.totalAmount - (p.amountPaid || 0) > 0)),
    );
  }, [treatmentPlans]);

  // Total patient checkout bills waiting at reception
  const totalCheckoutCount = pendingReceptionPlans.length + pendingPrescriptions.length + pendingLabVisits.length;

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

  // Today's Cash Drawer Balance
  const todayIncome = useMemo(() => {
    if (!Array.isArray(dailyIncomeData) || dailyIncomeData.length === 0) {
      return { totalIncome: 0, cashPayments: 0, orangeMoneyPayments: 0, afrimoneyPayments: 0 };
    }
    const today = dailyIncomeData[0];
    return {
      totalIncome: Number(today.totalIncome || 0),
      cashPayments: Number(today.cashPayments || 0),
      orangeMoneyPayments: Number(today.orangeMoneyPayments || 0),
      afrimoneyPayments: Number(today.afrimoneyPayments || 0),
    };
  }, [dailyIncomeData]);

  // Doctor load map
  const doctorLoad = useMemo(() => {
    const map: Record<string, { doctor: any; waiting: number }> = {};
    for (const d of doctors) {
      const docId = d._id || d.id;
      map[docId] = { doctor: d, waiting: 0 };
    }
    for (const v of doctorQueue) {
      const docId = v.doctorId?._id || v.doctorId?.id || v.doctorId;
      if (docId && map[docId]) {
        map[docId].waiting += 1;
      }
    }
    return Object.values(map);
  }, [doctors, doctorQueue]);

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
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to record consultation payment');
    }
  };

  // Handle treatment plan quick pay
  const handleConfirmPlanPayment = async () => {
    if (!payPlan) return;
    const planId = payPlan._id;
    const balance = payPlan.totalAmount - (payPlan.amountPaid || 0);

    await payTreatmentPlanMutation.mutateAsync({
      id: planId,
      amount: balance,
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
    toast.success('Front-desk queues refreshed');
  };

  return (
    <RoleLayout
      title="Clinic Front-Desk & Reception Station"
      subtitle="Patient arrival check-in, triage queue management, consultation room flow, doctor treatment plans & checkout billing"
      role="receptionist"
      userName={profile?.fullName}
    >
      {/* ───────── 1. CLINIC PATIENT JOURNEY PULSE RIBBON (7 TILES) ───────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2.5 mb-5">
        {/* Total Clinic Check-ins */}
        <div
          onClick={() => navigate('/reception/patients')}
          className="cursor-pointer rounded-xl border bg-card p-3 flex flex-col justify-between hover:shadow-xs transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Total Visits</span>
            <Users className="w-4 h-4 text-primary" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold">{visitStats?.totalVisits ?? 0}</span>
            <span className="text-[10px] text-muted-foreground">today</span>
          </div>
        </div>

        {/* Entrance Queue (Awaiting Consultation Fee) */}
        <div
          onClick={() => setActiveTab('care_flow')}
          className={cn(
            'cursor-pointer rounded-xl border p-3 flex flex-col justify-between hover:shadow-xs transition-all',
            pendingConsultationVisits.length > 0
              ? 'border-amber-300 bg-amber-50/70 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200'
              : 'border bg-card text-foreground',
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Entrance Pay</span>
            <CreditCard className={cn('w-4 h-4', pendingConsultationVisits.length > 0 ? 'text-amber-600' : 'text-muted-foreground')} />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className={cn('text-2xl font-bold', pendingConsultationVisits.length > 0 ? 'text-amber-600' : '')}>
              {pendingConsultationVisits.length}
            </span>
            <span className="text-[10px] text-muted-foreground">consult fee</span>
          </div>
        </div>

        {/* Ready for Nurse Vitals */}
        <div
          onClick={() => setActiveTab('care_flow')}
          className={cn(
            'cursor-pointer rounded-xl border p-3 flex flex-col justify-between hover:shadow-xs transition-all',
            awaitingTriageCount > 0 ? 'border-blue-300 bg-blue-50/70 dark:bg-blue-950/20' : 'border bg-card',
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Nurse Vitals</span>
            <Activity className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className={cn('text-2xl font-bold', awaitingTriageCount > 0 ? 'text-blue-600' : '')}>
              {awaitingTriageCount}
            </span>
            <span className="text-[10px] text-muted-foreground">in triage</span>
          </div>
        </div>

        {/* Doctor Consultation Queue */}
        <div
          onClick={() => setActiveTab('care_flow')}
          className="cursor-pointer rounded-xl border bg-card p-3 flex flex-col justify-between hover:shadow-xs transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">With Doctor</span>
            <Stethoscope className="w-4 h-4 text-purple-600" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold">{doctorQueue.length}</span>
            <span className="text-[10px] text-muted-foreground">in consult</span>
          </div>
        </div>

        {/* Checkout & Pharmacy Due (Healthcare Billing) */}
        <div
          onClick={() => {
            setActiveTab('billing');
            setCheckoutSubTab('treatment_plans');
          }}
          className={cn(
            'cursor-pointer rounded-xl border p-3 flex flex-col justify-between hover:shadow-xs transition-all',
            totalCheckoutCount > 0 ? 'border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/20' : 'border bg-card',
          )}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Checkout Due</span>
            <ReceiptText className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className={cn('text-2xl font-bold', totalCheckoutCount > 0 ? 'text-emerald-600' : '')}>
              {totalCheckoutCount}
            </span>
            <span className="text-[10px] text-muted-foreground">plans & meds</span>
          </div>
        </div>

        {/* Inpatient Ward Admissions Glance */}
        <div
          onClick={() => setActiveTab('debtors_appointments')}
          className="cursor-pointer rounded-xl border bg-card p-3 flex flex-col justify-between hover:shadow-xs transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Ward Beds</span>
            <BedDouble className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold">{activeAdmissions.length}</span>
            <span className="text-[10px] text-muted-foreground">admitted</span>
          </div>
        </div>

        {/* Live Cash Till Drawer Position */}
        <div
          onClick={() => navigate('/reception/reconciliation')}
          className="cursor-pointer rounded-xl border border-primary/30 bg-primary/5 p-3 flex flex-col justify-between hover:shadow-xs transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Today's Till</span>
            <Banknote className="w-4 h-4 text-primary" />
          </div>
          <div className="mt-1">
            <p className="text-lg font-extrabold text-foreground truncate">
              Le {todayIncome.totalIncome.toLocaleString()}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5 text-[9px] text-muted-foreground">
              <span>Cash: Le {todayIncome.cashPayments.toLocaleString()}</span>
              <span>• MoMo: Le {(todayIncome.orangeMoneyPayments + todayIncome.afrimoneyPayments).toLocaleString()}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ───────── 2. UNIVERSAL PATIENT LOOKUP & CLINIC COMMAND TOOLBAR ───────── */}
      <div className="mb-5 bg-card border rounded-xl p-3.5 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Live Patient Search Input */}
          <div className="relative flex-1 max-w-xl">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Patient lookup by name, phone number, or patient code..."
              value={patientSearchTerm}
              onChange={(e) => setPatientSearchTerm(e.target.value)}
              className="pl-9 h-9 text-sm"
            />
            {patientSearchTerm && (
              <Button
                variant="ghost"
                size="sm"
                className="absolute right-1 top-1 h-7 px-2 text-xs"
                onClick={() => setPatientSearchTerm('')}
              >
                Clear
              </Button>
            )}
          </div>

          {/* Quick Clinic Jump Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              className="h-9 text-xs gap-1.5 font-semibold"
              onClick={() => navigate('/reception/register')}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Register Patient
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 text-xs gap-1.5"
              onClick={() => navigate('/reception/visit-registration')}
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-blue-600" />
              Start Visit
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 text-xs gap-1.5 font-medium"
              onClick={() => {
                setActiveTab('billing');
                setCheckoutSubTab('treatment_plans');
              }}
            >
              <ClipboardList className="w-3.5 h-3.5 text-purple-600" />
              Treatment Plans
              {pendingReceptionPlans.length > 0 && (
                <Badge className="ml-1 text-[10px] h-4.5 bg-purple-600">
                  {pendingReceptionPlans.length}
                </Badge>
              )}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 text-xs gap-1.5"
              onClick={() => navigate('/reception/walk-in-receipt')}
            >
              <ShoppingBag className="w-3.5 h-3.5 text-amber-600" />
              Walk-in Pharmacy
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-9 text-xs gap-1 text-muted-foreground"
              onClick={handleRefreshAll}
              title="Refresh all front-desk queues"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        {/* Live Search Results Dropdown */}
        {patientSearchTerm.trim().length >= 2 && (
          <div className="border rounded-xl bg-muted/20 p-3 space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Search Results ({searchResults.length})
            </p>
            {searchLoading ? (
              <div className="py-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin text-primary" /> Searching patient registry...
              </div>
            ) : searchResults.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">
                No patient matching "{patientSearchTerm}". You can click "Register Patient" above to enroll them.
              </p>
            ) : (
              <div className="divide-y max-h-56 overflow-y-auto">
                {searchResults.slice(0, 5).map((p: any) => {
                  const pid = p._id || p.id;
                  const code = p.patientId || p.patient_id || 'N/A';
                  return (
                    <div key={pid} className="py-2.5 flex items-center justify-between text-xs hover:bg-muted/40 px-2 rounded-lg transition-colors">
                      <div>
                        <span className="font-bold text-sm text-foreground">{getPatientFullName(p)}</span>
                        <span className="ml-2 font-mono text-[11px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                          {code}
                        </span>
                        <div className="mt-0.5 text-muted-foreground flex items-center gap-2">
                          {p.gender && <span>{p.gender}</span>}
                          {p.age && <span>• {p.age} yrs</span>}
                          {p.phone && <span>• {p.phone}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => navigate(`/reception/patients/${pid}`)}
                        >
                          View Record
                        </Button>
                        <Button
                          size="sm"
                          className="h-7 text-xs gap-1 font-semibold"
                          onClick={() => navigate(`/reception/visit-registration?patient=${pid}`)}
                        >
                          <ClipboardCheck className="w-3 h-3" />
                          Start Visit
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ───────── 3. MAIN FRONT-DESK OPERATIONAL TABS ───────── */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="border-b bg-card rounded-t-xl px-4 pt-2 shadow-xs">
          <TabsList className="bg-transparent h-auto p-0 gap-2">
            <TabsTrigger
              value="care_flow"
              className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent rounded-none pb-3 text-xs gap-1.5 font-medium"
            >
              <Users className="w-3.5 h-3.5" />
              Clinic Care Flow & Waiting Lounge
              {pendingConsultationVisits.length > 0 && (
                <Badge className="ml-1 text-[10px] h-4.5 bg-amber-600">
                  {pendingConsultationVisits.length} Unpaid
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger
              value="billing"
              className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent rounded-none pb-3 text-xs gap-1.5 font-medium"
            >
              <ReceiptText className="w-3.5 h-3.5" />
              Clinic Cashier & Patient Checkout
              {totalCheckoutCount > 0 && (
                <Badge variant="secondary" className="ml-1 text-[10px] h-4.5 bg-emerald-100 text-emerald-800 border-emerald-300">
                  {totalCheckoutCount} Due
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger
              value="debtors_appointments"
              className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent rounded-none pb-3 text-xs gap-1.5 font-medium"
            >
              <Calendar className="w-3.5 h-3.5" />
              Appointments, Ward Beds & Debtors
              {(patientOutstandingData?.patients?.length || 0) > 0 && (
                <span className="text-[10px] text-muted-foreground ml-1">
                  ({patientOutstandingData?.patients?.length})
                </span>
              )}
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ───────── TAB 1: CLINIC CARE FLOW & WAITING LOUNGE ───────── */}
        <TabsContent value="care_flow" className="space-y-5 mt-0">
          {/* Urgent Entrance Action Card: Consultation Payment Collection */}
          {pendingConsultationVisits.length > 0 && (
            <div className="rounded-xl border-2 border-amber-400/40 bg-amber-50/40 dark:bg-amber-950/20 p-4 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-600" />
                  <h3 className="font-bold text-sm text-amber-950 dark:text-amber-200">
                    Awaiting Consultation Fee at Entrance ({pendingConsultationVisits.length})
                  </h3>
                </div>
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  Collect fee to clear patient into nurse triage
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {pendingConsultationVisits.map((v: any) => {
                  const p = v.patientId;
                  const visitId = v._id || v.id;
                  const fee = v.consultationFee || 150;

                  return (
                    <div
                      key={visitId}
                      className="bg-card border rounded-xl p-3.5 shadow-xs flex flex-col justify-between space-y-3"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <p className="font-bold text-sm text-foreground">{getPatientFullName(p)}</p>
                          <Badge variant="outline" className="font-mono text-[10px]">
                            #{v.visitNumber}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {p?.gender} • {p?.age} yrs • {p?.phone || 'No phone'}
                        </p>
                        {v.chiefComplaint && (
                          <p className="text-xs text-foreground mt-1 truncate italic">
                            "{v.chiefComplaint}"
                          </p>
                        )}
                        <div className="mt-2 flex items-center justify-between text-xs pt-2 border-t">
                          <span className="text-muted-foreground">Fee Due:</span>
                          <span className="font-bold text-sm text-amber-700">Le {fee.toLocaleString()}</span>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        className="w-full h-8 text-xs font-semibold gap-1 bg-amber-600 hover:bg-amber-700 text-white shadow-xs"
                        onClick={() => setCollectVisit(v)}
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        Collect Fee (Le {fee})
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Doctor Consultation Rooms Load Board */}
          <div className="bg-card border rounded-xl shadow-xs p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-semibold text-sm flex items-center gap-2 text-foreground">
                  <Stethoscope className="w-4 h-4 text-primary" />
                  Consultation Rooms & On-Duty Doctors
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Real-time patient wait queues per consultation room to help route arriving patients evenly
                </p>
              </div>
              <Badge variant="outline" className="text-xs font-mono">
                {doctorQueue.length} Active in Queue
              </Badge>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {doctorLoad.map(({ doctor, waiting }) => (
                <div
                  key={doctor._id || doctor.id}
                  className={cn(
                    'rounded-xl border p-3 flex flex-col justify-between transition-all',
                    waiting > 3
                      ? 'border-amber-300 bg-amber-50/50 dark:bg-amber-950/20'
                      : 'border bg-muted/20',
                  )}
                >
                  <div>
                    <p className="font-bold text-xs text-foreground truncate">{doctor.fullName}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{doctor.specialty || doctor.department || 'General Practice'}</p>
                  </div>
                  <div className="mt-2 flex items-center justify-between pt-1 border-t">
                    <span className="text-[10px] text-muted-foreground">Waiting:</span>
                    <Badge
                      variant={waiting === 0 ? 'secondary' : waiting > 3 ? 'destructive' : 'default'}
                      className="text-[10px] h-4.5 px-1.5"
                    >
                      {waiting === 0 ? 'Available' : `${waiting} waiting`}
                    </Badge>
                  </div>
                </div>
              ))}
              {doctorLoad.length === 0 && (
                <p className="text-xs text-muted-foreground col-span-full py-4 text-center">
                  No doctor consultation rooms currently active
                </p>
              )}
            </div>
          </div>

          {/* Dual Column: Patients Ready for Nurse Triage + Recent Registrations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Ready for Nurse Triage */}
            <div className="bg-card border rounded-xl shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b bg-muted/20 flex items-center justify-between">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <Activity className="w-4 h-4 text-blue-600" />
                  Ready for Nurse Triage (Vitals)
                </h3>
                <Badge variant="secondary" className="text-xs font-mono">
                  {awaitingTriageVisits.length}
                </Badge>
              </div>

              <div className="divide-y max-h-72 overflow-y-auto">
                {awaitingTriageVisits.map((v: any) => {
                  const p = v.patientId;
                  const visitId = v._id || v.id;
                  return (
                    <div key={visitId} className="p-3.5 flex items-center justify-between hover:bg-muted/20 transition-colors text-xs">
                      <div>
                        <p className="font-semibold text-sm text-foreground">{getPatientFullName(p)}</p>
                        <p className="text-muted-foreground mt-0.5">
                          #{v.visitNumber} • {p?.phone || 'No phone'} • Checked in {new Date(v.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                      <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 text-[10px]">
                        Waiting for Vitals
                      </Badge>
                    </div>
                  );
                })}
                {awaitingTriageVisits.length === 0 && (
                  <div className="py-12 text-center text-muted-foreground text-xs">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500/60 mx-auto mb-1" />
                    All checked-in patients have completed triage vitals
                  </div>
                )}
              </div>
            </div>

            {/* Recent Registrations */}
            <div className="bg-card border rounded-xl shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b bg-muted/20 flex items-center justify-between">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-primary" />
                  Recent Patient Registrations
                </h3>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs h-7 gap-1"
                  onClick={() => navigate('/reception/patients')}
                >
                  All Patients <ArrowRight className="w-3 h-3" />
                </Button>
              </div>

              <div className="divide-y max-h-72 overflow-y-auto">
                {patientsLoading ? (
                  <div className="py-12 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                  </div>
                ) : (
                  patients.slice(0, 5).map((patient: any) => {
                    const patientId = patient._id || patient.id;
                    const patientCode = patient.patientId || patient.patient_id || 'N/A';
                    const phone = patient.phone || patient.phoneNumber;
                    return (
                      <div key={patientId} className="p-3.5 flex items-center justify-between hover:bg-muted/20 transition-colors text-xs">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-foreground">{getPatientFullName(patient)}</span>
                            <Badge variant="outline" className="font-mono text-[10px]">{patientCode}</Badge>
                          </div>
                          <p className="text-muted-foreground mt-0.5">
                            {phone && <span>{phone} • </span>}
                            <span>Registered {new Date(patient.createdAt || Date.now()).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs shrink-0 gap-1"
                          onClick={() => navigate(`/reception/visit-registration?patient=${patientId}`)}
                        >
                          <ClipboardCheck className="w-3 h-3" />
                          Start Visit
                        </Button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ───────── TAB 2: CLINIC CASHIER & PATIENT CHECKOUT (UNIFIED BILLING) ───────── */}
        <TabsContent value="billing" className="space-y-4 mt-0">
          <div className="bg-card border rounded-xl p-3 shadow-xs">
            {/* Cashier Sub-view Toggle */}
            <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b mb-4">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={checkoutSubTab === 'treatment_plans' ? 'default' : 'outline'}
                  className="h-8 text-xs gap-1.5 font-medium"
                  onClick={() => setCheckoutSubTab('treatment_plans')}
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  Doctor Treatment Plans
                  {pendingReceptionPlans.length > 0 && (
                    <Badge variant="secondary" className="ml-1 text-[10px] h-4.5 px-1 bg-white/20 text-foreground">
                      {pendingReceptionPlans.length}
                    </Badge>
                  )}
                </Button>

                <Button
                  size="sm"
                  variant={checkoutSubTab === 'prescriptions' ? 'default' : 'outline'}
                  className="h-8 text-xs gap-1.5 font-medium"
                  onClick={() => setCheckoutSubTab('prescriptions')}
                >
                  <Pill className="w-3.5 h-3.5" />
                  Pharmacy Prescriptions
                  {prescriptionPatientGroups.length > 0 && (
                    <Badge variant="secondary" className="ml-1 text-[10px] h-4.5 px-1 bg-white/20 text-foreground">
                      {prescriptionPatientGroups.length}
                    </Badge>
                  )}
                </Button>

                <Button
                  size="sm"
                  variant={checkoutSubTab === 'diagnostic_orders' ? 'default' : 'outline'}
                  className="h-8 text-xs gap-1.5 font-medium"
                  onClick={() => setCheckoutSubTab('diagnostic_orders')}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Diagnostic Investigations
                </Button>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1"
                  onClick={() => navigate('/reception/treatment-plans')}
                >
                  All Treatment Plans <ArrowRight className="w-3 h-3" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1"
                  onClick={() => navigate('/reception/accounts-receivable')}
                >
                  Debtor Accounts <ArrowRight className="w-3 h-3" />
                </Button>
              </div>
            </div>

            {/* Sub-view 1: Doctor Treatment Plans */}
            {checkoutSubTab === 'treatment_plans' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                  <span>Treatment plans sent from consultation rooms awaiting payment & procedure clearance</span>
                  <span>{pendingReceptionPlans.length} plans pending</span>
                </div>

                {plansLoading ? (
                  <div className="py-12 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                  </div>
                ) : pendingReceptionPlans.length === 0 ? (
                  <div className="py-12 text-center text-muted-foreground text-xs bg-muted/10 rounded-xl border border-dashed">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500/60 mx-auto mb-2" />
                    <p className="font-semibold text-foreground text-sm">All Treatment Plans Cleared</p>
                    <p className="mt-1">No doctor treatment plans awaiting payment at reception right now.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {pendingReceptionPlans.map((plan) => {
                      const patient = typeof plan.patientId === 'object' ? plan.patientId : null;
                      const doctor = typeof plan.doctorId === 'object' ? plan.doctorId : null;
                      const balance = plan.totalAmount - (plan.amountPaid || 0);

                      return (
                        <div
                          key={plan._id}
                          className="bg-card border rounded-xl p-4 shadow-xs flex flex-col justify-between space-y-3 hover:border-primary/40 transition-colors"
                        >
                          <div>
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-sm text-foreground">
                                {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}
                              </span>
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {plan.planNumber}
                              </Badge>
                            </div>

                            <p className="text-xs text-muted-foreground mt-0.5">
                              {patient?.patientId && <span className="font-mono">{patient.patientId} • </span>}
                              <span>By Dr. {doctor?.fullName || 'Physician'}</span>
                            </p>

                            {/* Plan items chip breakdown */}
                            <div className="mt-2.5 flex flex-wrap gap-1">
                              {plan.items.slice(0, 3).map((item, idx) => (
                                <Badge key={idx} variant="secondary" className="text-[10px] font-normal truncate max-w-[200px]">
                                  {item.description || item.type}
                                </Badge>
                              ))}
                              {plan.items.length > 3 && (
                                <Badge variant="secondary" className="text-[10px] text-muted-foreground">
                                  +{plan.items.length - 3} more
                                </Badge>
                              )}
                            </div>

                            {/* Financial totals */}
                            <div className="mt-3 pt-2.5 border-t flex items-baseline justify-between text-xs">
                              <span className="text-muted-foreground">Amount Due:</span>
                              <span className="font-extrabold text-base text-primary">
                                Le {balance.toLocaleString()}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs flex-1 gap-1"
                              onClick={() => navigate('/reception/treatment-plans')}
                            >
                              <Eye className="w-3.5 h-3.5" />
                              View Items
                            </Button>
                            <Button
                              size="sm"
                              className="h-8 text-xs font-semibold flex-1 gap-1 bg-primary hover:bg-primary/90"
                              onClick={() => setPayPlan(plan)}
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              Collect Bill
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Sub-view 2: Pharmacy Prescriptions Awaiting Checkout */}
            {checkoutSubTab === 'prescriptions' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                  <span>Prescribed medications waiting for payment and front-desk dispensing</span>
                  <span>{prescriptionPatientGroups.length} patient bills pending</span>
                </div>

                {prescriptionsLoading ? (
                  <div className="py-12 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                  </div>
                ) : prescriptionPatientGroups.length === 0 ? (
                  <div className="py-12 text-center text-muted-foreground text-xs bg-muted/10 rounded-xl border border-dashed">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500/60 mx-auto mb-2" />
                    <p className="font-semibold text-foreground text-sm">No Pending Medicine Bills</p>
                    <p className="mt-1">All outpatient prescriptions have been paid and dispensed.</p>
                  </div>
                ) : (
                  <div className="divide-y border rounded-xl bg-card overflow-hidden">
                    {prescriptionPatientGroups.map((group) => {
                      const primaryRx = group.prescriptions[0];
                      const rxIds = group.prescriptions.map((rx: any) => rx._id).join(',');
                      return (
                        <div
                          key={group.patientId}
                          className="p-4 flex items-center justify-between hover:bg-muted/20 transition-colors text-xs gap-4"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-foreground">
                                {group.patient?.firstName} {group.patient?.lastName}
                              </span>
                              <Badge variant="outline" className="font-mono text-[10px]">
                                {group.patient?.patientId || group.patientId}
                              </Badge>
                              <Badge variant="secondary" className="bg-purple-50 text-purple-700 border-purple-200 text-[10px]">
                                <Pill className="w-3 h-3 mr-1 inline" />
                                {group.prescriptions.length} Prescription(s)
                              </Badge>
                            </div>
                            <p className="text-muted-foreground mt-1">
                              <span className="font-medium text-foreground">Medicines:</span>{' '}
                              {group.drugNames.slice(0, 4).join(', ')}
                              {group.drugNames.length > 4 && <span className="text-muted-foreground"> +{group.drugNames.length - 4} more</span>}
                            </p>
                          </div>

                          <div className="text-right flex items-center gap-3 shrink-0">
                            <div>
                              <p className="font-extrabold text-base text-foreground">
                                {group.totalAmount > 0 ? `Le ${group.totalAmount.toLocaleString()}` : 'Price at Dispense'}
                              </p>
                              <span className="text-[10px] text-muted-foreground">Medication Course</span>
                            </div>
                            <Button
                              size="sm"
                              className="h-8 text-xs font-semibold gap-1 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                              onClick={() => navigate(`/reception/dispense/${primaryRx._id}?rxIds=${encodeURIComponent(rxIds)}`)}
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              Open Medicine Bill
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Sub-view 3: Diagnostic Investigations & Lab Orders */}
            {checkoutSubTab === 'diagnostic_orders' && (
              <div id="pending-clinical-payments">
                <PendingOrders />
              </div>
            )}
          </div>
        </TabsContent>

        {/* ───────── TAB 3: APPOINTMENTS, WARD BEDS & DEBTORS ───────── */}
        <TabsContent value="debtors_appointments" className="space-y-5 mt-0">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Scheduled Appointments Today */}
            <div className="bg-card border rounded-xl shadow-xs overflow-hidden flex flex-col justify-between">
              <div>
                <div className="px-5 py-3.5 border-b bg-muted/20 flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-sm flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-primary" />
                      Appointments Today
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Pre-booked clinic consultations
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs h-7 gap-1"
                    onClick={() => navigate('/reception/appointments')}
                  >
                    Hub <ArrowRight className="w-3 h-3" />
                  </Button>
                </div>

                <div className="divide-y max-h-80 overflow-y-auto">
                  {Array.isArray(appointments) && appointments.length > 0 ? (
                    appointments.map((apt: any) => (
                      <div key={apt._id || apt.id} className="p-3.5 flex items-center justify-between hover:bg-muted/20 transition-colors text-xs">
                        <div>
                          <p className="font-semibold text-sm text-foreground">{apt.patientName || apt.patient?.fullName || 'Patient'}</p>
                          <p className="text-muted-foreground mt-0.5">
                            {apt.doctorName || apt.doctor?.fullName ? `Dr. ${apt.doctorName || apt.doctor?.fullName}` : 'Any Doctor'} • {apt.time || 'Scheduled'}
                          </p>
                          {apt.reason && <p className="italic text-muted-foreground/80 mt-0.5">"{apt.reason}"</p>}
                        </div>
                        <Button
                          size="sm"
                          className="h-7 text-xs gap-1 font-semibold"
                          onClick={() => navigate(`/reception/visit-registration?patient=${apt.patientId || apt.patient?._id}`)}
                        >
                          <Check className="w-3 h-3" />
                          Check-In
                        </Button>
                      </div>
                    ))
                  ) : (
                    <div className="py-12 text-center text-muted-foreground text-xs">
                      <Calendar className="w-8 h-8 text-muted-foreground/40 mx-auto mb-1" />
                      No pre-booked appointments scheduled for today
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Inpatient Ward Admissions Glance */}
            <div className="bg-card border rounded-xl shadow-xs overflow-hidden flex flex-col justify-between">
              <div>
                <div className="px-5 py-3.5 border-b bg-muted/20 flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-sm flex items-center gap-2">
                      <BedDouble className="w-4 h-4 text-indigo-600" />
                      Inpatient Ward Beds
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Active hospital ward admissions ({activeAdmissions.length})
                    </p>
                  </div>
                  <Badge variant="outline" className="text-xs font-mono">
                    {activeAdmissions.length} Occupied
                  </Badge>
                </div>

                <div className="divide-y max-h-80 overflow-y-auto">
                  {Array.isArray(activeAdmissions) && activeAdmissions.length > 0 ? (
                    activeAdmissions.map((adm: any) => {
                      const patient = adm.patientId;
                      return (
                        <div key={adm._id || adm.id} className="p-3.5 flex items-center justify-between hover:bg-muted/20 transition-colors text-xs">
                          <div>
                            <p className="font-semibold text-sm text-foreground">
                              {patient?.firstName ? `${patient.firstName} ${patient.lastName}` : 'Admitted Inpatient'}
                            </p>
                            <p className="text-muted-foreground mt-0.5">
                              Room: <span className="font-medium text-foreground">{adm.room || 'General Ward'}</span> • Bed: <span className="font-medium text-foreground">{adm.bedNumber || 'N/A'}</span>
                            </p>
                            {adm.diagnosis && (
                              <p className="text-[11px] text-muted-foreground truncate max-w-[180px] italic">
                                "{adm.diagnosis}"
                              </p>
                            )}
                          </div>
                          <Badge variant="outline" className="bg-indigo-50 text-indigo-700 border-indigo-200 text-[10px]">
                            Admitted
                          </Badge>
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-12 text-center text-muted-foreground text-xs">
                      <BedDouble className="w-8 h-8 text-muted-foreground/40 mx-auto mb-1" />
                      No active inpatient bed admissions currently
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Outstanding Patient Balances */}
            <div className="bg-card border rounded-xl shadow-xs overflow-hidden flex flex-col justify-between">
              <div>
                <div className="px-5 py-3.5 border-b bg-muted/20 flex items-center justify-between">
                  <div>
                    <h3 className="font-semibold text-sm flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                      Outstanding Debtors
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Unsettled credit accounts
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-xs h-7 gap-1"
                    onClick={() => navigate('/reception/accounts-receivable')}
                  >
                    AR Ledger <ArrowRight className="w-3 h-3" />
                  </Button>
                </div>

                <div className="divide-y max-h-80 overflow-y-auto">
                  {patientOutstandingData?.patients && patientOutstandingData.patients.length > 0 ? (
                    patientOutstandingData.patients.map((item: any) => (
                      <div key={item.patientId} className="p-3.5 flex items-center justify-between hover:bg-muted/20 transition-colors text-xs">
                        <div>
                          <p className="font-semibold text-sm text-foreground">
                            {item.firstName} {item.lastName}
                          </p>
                          <p className="text-muted-foreground mt-0.5 font-mono">
                            {item.patientCode} • {item.billCount} bill(s)
                          </p>
                        </div>
                        <div className="text-right flex items-center gap-2">
                          <div>
                            <p className="font-extrabold text-sm text-red-600">Le {item.totalOwed.toLocaleString()}</p>
                          </div>
                          <Button
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => navigate(`/reception/payments?search=${item.patientCode}`)}
                          >
                            Collect
                          </Button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="py-12 text-center text-muted-foreground text-xs">
                      <CheckCircle2 className="w-8 h-8 text-emerald-500/60 mx-auto mb-1" />
                      No outstanding debtor balances recorded
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* ───────── INLINE 1-CLICK CONSULTATION FEE PAYMENT MODAL ───────── */}
      <Dialog open={!!collectVisit} onOpenChange={(open) => { if (!open) setCollectVisit(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-primary" />
              Collect Consultation Fee
            </DialogTitle>
            <DialogDescription>
              Record patient consultation payment to immediately clear them for nursing triage.
            </DialogDescription>
          </DialogHeader>

          {collectVisit && (
            <div className="space-y-4 py-2 text-xs">
              <div className="rounded-xl border bg-muted/30 p-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Patient:</span>
                  <span className="font-bold text-sm text-foreground">{getPatientFullName(collectVisit.patientId)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Visit #:</span>
                  <span className="font-mono text-foreground">#{collectVisit.visitNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Service:</span>
                  <span className="text-foreground capitalize">{collectVisit.serviceType?.replace('_', ' ') || 'Normal Consultation'}</span>
                </div>
                <div className="pt-2 border-t flex justify-between items-baseline">
                  <span className="font-semibold text-muted-foreground">Amount Due:</span>
                  <span className="font-extrabold text-lg text-primary">
                    Le {Number(collectVisit.consultationFee || 150).toLocaleString()}
                  </span>
                </div>
              </div>

              <div>
                <label className="font-semibold text-foreground block mb-1.5">Payment Method</label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">💵 Cash Payment (Till Drawer)</SelectItem>
                    <SelectItem value="orange_money">🍊 Orange Money</SelectItem>
                    <SelectItem value="afrimoney">🔴 Afrimoney</SelectItem>
                    <SelectItem value="wallet">👛 Patient E-Wallet</SelectItem>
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
              className="gap-1.5 font-bold"
              disabled={markConsultationPaid.isPending}
              onClick={handleConfirmConsultationPayment}
            >
              {markConsultationPaid.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              Confirm & Send to Nurse
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ───────── INLINE 1-CLICK DOCTOR TREATMENT PLAN FAST PAYMENT MODAL ───────── */}
      <Dialog open={!!payPlan} onOpenChange={(open) => { if (!open) setPayPlan(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-primary" />
              Checkout Doctor Treatment Plan
            </DialogTitle>
            <DialogDescription>
              Collect payment for prescribed clinic services and medications.
            </DialogDescription>
          </DialogHeader>

          {payPlan && (
            <div className="space-y-4 py-2 text-xs">
              <div className="rounded-xl border bg-muted/30 p-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Patient:</span>
                  <span className="font-bold text-sm text-foreground">
                    {typeof payPlan.patientId === 'object' ? `${payPlan.patientId?.firstName} ${payPlan.patientId?.lastName}` : 'Patient'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Plan #:</span>
                  <span className="font-mono text-foreground">{payPlan.planNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Items Included:</span>
                  <span className="font-medium text-foreground">{payPlan.items.length} service(s)</span>
                </div>
                <div className="pt-2 border-t flex justify-between items-baseline">
                  <span className="font-semibold text-muted-foreground">Balance Due:</span>
                  <span className="font-extrabold text-lg text-primary">
                    Le {(payPlan.totalAmount - (payPlan.amountPaid || 0)).toLocaleString()}
                  </span>
                </div>
              </div>

              <div>
                <label className="font-semibold text-foreground block mb-1.5">Payment Method</label>
                <Select value={planPayMethod} onValueChange={setPlanPayMethod}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select method" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">💵 Cash Payment (Till Drawer)</SelectItem>
                    <SelectItem value="orange_money">🍊 Orange Money</SelectItem>
                    <SelectItem value="afrimoney">🔴 Afrimoney</SelectItem>
                    <SelectItem value="wallet">👛 Patient E-Wallet</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="font-semibold text-foreground block mb-1.5">Cashier Receipt Notes (Optional)</label>
                <Input
                  placeholder="e.g. Cleared at front desk"
                  value={planPayNotes}
                  onChange={(e) => setPlanPayNotes(e.target.value)}
                  className="h-8 text-xs"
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
              className="gap-1.5 font-bold"
              disabled={payTreatmentPlanMutation.isPending}
              onClick={handleConfirmPlanPayment}
            >
              {payTreatmentPlanMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              Confirm Payment & Print
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}