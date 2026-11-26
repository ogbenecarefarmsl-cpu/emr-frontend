import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAwaitingTriage } from '@/hooks/useVisits';
import { useAdmissionsDashboard } from '@/hooks/useAdmissions';
import { prescriptionService } from '@/services/prescriptionService';
import {
  buildSmartInstruction,
  computeMedicationQuantity,
  frequencyText,
  getMedicationBaseUnit,
  getMedicationPrice,
} from '@/lib/medicationIntelligence';

// UI Components
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { InsuranceStatusBadge } from '@/components/insurance/InsuranceStatusBadge';
import { cn } from '@/lib/utils';

// Nurse Modals & Utilities
import { TriageDialog } from '@/components/nurse/TriageDialog';
import { RapidTestResultDialog } from '@/components/nurse/RapidTestResultDialog';
import { MarDialog } from '@/components/nurse/MarDialog';
import { DoctorLabOrderModal, TestItem } from '@/components/doctor/modals/DoctorLabOrderModal';
import { DoctorPrescriptionModal, PrescriptionModalItem } from '@/components/doctor/modals/DoctorPrescriptionModal';
import { patientName } from '@/components/nurse/nurseUtils';
import { ordersAPI } from '@/services/api';
import { medicationService } from '@/services/medicationService';

// Icons
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FlaskConical,
  MoreHorizontal,
  Pill,
  Search,
  Stethoscope,
  TestTube,
  Zap,
} from 'lucide-react';

const ESI_PRIORITY_RANK: Record<string, number> = {
  emergency: 0,
  urgent: 1,
  high: 2,
  normal: 3,
  low: 4,
};

const SERVICE_META: Record<string, { label: string; tone: string }> = {
  normal_consultation: { label: 'Consultation', tone: 'border-blue-200 bg-blue-50 text-blue-700' },
  specialist_consultation: { label: 'Specialist', tone: 'border-purple-200 bg-purple-50 text-purple-700' },
  observation_4h: { label: 'Observation', tone: 'border-cyan-200 bg-cyan-50 text-cyan-700' },
  procedure: { label: 'Procedure', tone: 'border-rose-200 bg-rose-50 text-rose-700' },
};

type NurseStationTab = 'triage' | 'meds' | 'ward';

export default function NurseDashboard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Active workspace focus tab
  const [activeTab, setActiveTab] = useState<NurseStationTab>('triage');
  const [searchQueue, setSearchQueue] = useState('');

  // Queries
  const { data: triageQueue = [], isLoading: triageLoading } = useAwaitingTriage();
  const { data: dashboard } = useAdmissionsDashboard(false);
  const { data: marWorklist = [], isLoading: marLoading } = useQuery({
    queryKey: ['prescriptions', 'mar-worklist'],
    queryFn: () => prescriptionService.getMarWorklist(),
    refetchInterval: 15_000,
    staleTime: 10_000,
  });

  // LIS Catalog & Pharmacy Queries (lazy-warm for order modals)
  const {
    data: lisCatalog = [],
    isLoading: lisLoading,
    isError: lisError,
    error: lisLoadError,
  } = useQuery({
    queryKey: ['orders', 'lis-catalog'],
    queryFn: () => ordersAPI.getLisCatalog(),
    staleTime: 5 * 60 * 1000,
  });

  const {
    data: medications = [],
    isLoading: medicationsLoading,
  } = useQuery({
    queryKey: ['medications', 'nurse-order-list'],
    queryFn: () => medicationService.findAll(),
    staleTime: 60 * 1000,
  });

  // Modal states
  const [triageVisit, setTriageVisit] = useState<any>(null);
  const [triageOpen, setTriageOpen] = useState(false);
  const [rapidVisit, setRapidVisit] = useState<any>(null);
  const [rapidOpen, setRapidOpen] = useState(false);
  const [marPrescription, setMarPrescription] = useState<any>(null);
  const [marOpen, setMarOpen] = useState(false);

  // Bedside Lab Order Modal state
  const [labModalOpen, setLabModalOpen] = useState(false);
  const [labVisit, setLabVisit] = useState<any>(null);
  const [selectedTests, setSelectedTests] = useState<TestItem[]>([]);
  const [isSubmittingLab, setIsSubmittingLab] = useState(false);

  // Bedside Medication Order Modal state
  const [rxModalOpen, setRxModalOpen] = useState(false);
  const [rxVisit, setRxVisit] = useState<any>(null);
  const [rxItems, setRxItems] = useState<PrescriptionModalItem[]>([]);
  const [isSubmittingRx, setIsSubmittingRx] = useState(false);

  const activeAdmissions = dashboard?.activeAdmissions || [];
  const stats = dashboard?.stats || { activeTotal: 0, todayAdmissions: 0, todayDischarges: 0, byWard: [] };

  // Emergency ESI 1/2 tracking
  const urgentPatients = useMemo(() => {
    return triageQueue.filter((v: any) => {
      const p = (v.triagePriority || '').toLowerCase();
      return p === 'emergency' || p === 'urgent';
    });
  }, [triageQueue]);

  // Toast alert on incoming critical patients
  const lastSeenCriticalIds = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!triageQueue.length) return;
    const currentCritical = urgentPatients.filter((v: any) => !lastSeenCriticalIds.current.has(v._id));
    if (currentCritical.length > 0) {
      toast.warning(`${currentCritical.length} urgent patient${currentCritical.length === 1 ? '' : 's'} awaiting triage`, {
        description: currentCritical.map((v: any) => `${patientName(v.patientId)} (${v.triagePriority})`).join(', '),
        duration: 8000,
        icon: <AlertTriangle className="w-4 h-4 text-red-600" />,
      });
    }
    lastSeenCriticalIds.current = new Set(urgentPatients.map((v: any) => v._id));
  }, [urgentPatients, triageQueue.length]);

  // Sorted and filtered triage queue
  const sortedTriageQueue = useMemo(() => {
    const list = [...triageQueue].sort((a: any, b: any) => {
      const rankA = ESI_PRIORITY_RANK[(a.triagePriority || '').toLowerCase()] ?? 2;
      const rankB = ESI_PRIORITY_RANK[(b.triagePriority || '').toLowerCase()] ?? 2;
      if (rankA !== rankB) return rankA - rankB;
      return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
    });

    if (!searchQueue.trim()) return list;
    const q = searchQueue.toLowerCase();
    return list.filter((v: any) =>
      patientName(v.patientId).toLowerCase().includes(q) ||
      (v.visitNumber || '').toLowerCase().includes(q) ||
      (v.patientId?.patientId || '').toLowerCase().includes(q) ||
      (v.chiefComplaint || '').toLowerCase().includes(q),
    );
  }, [triageQueue, searchQueue]);

  // MAR Due Now & Upcoming calculations
  const dueNowMeds = useMemo(() => {
    if (!Array.isArray(marWorklist)) return [];
    return marWorklist.filter(
      (rx: any) => rx.status !== 'completed' && rx.nextDueAt && new Date(rx.nextDueAt) <= new Date(),
    );
  }, [marWorklist]);

  const upcomingMeds = useMemo(() => {
    if (!Array.isArray(marWorklist)) return [];
    return marWorklist.filter(
      (rx: any) => rx.status !== 'completed' && (!rx.nextDueAt || new Date(rx.nextDueAt) > new Date()),
    );
  }, [marWorklist]);

  // Inpatients with abnormal vitals radar
  const abnormalInpatients = useMemo(() => {
    const alerts: Array<{ admission: any; vital: string; value: string | number; isCritical: boolean }> = [];
    for (const adm of activeAdmissions) {
      const log = adm.vitalsLog || [];
      const latest = log[log.length - 1];
      if (!latest) continue;
      if (latest.oxygenSaturation != null && latest.oxygenSaturation < 92) {
        alerts.push({ admission: adm, vital: 'SpO2', value: `${latest.oxygenSaturation}%`, isCritical: true });
      } else if (latest.temperature != null && latest.temperature >= 39.5) {
        alerts.push({ admission: adm, vital: 'Temp', value: `${latest.temperature}°C`, isCritical: true });
      } else if (latest.heartRate != null && (latest.heartRate > 130 || latest.heartRate < 45)) {
        alerts.push({ admission: adm, vital: 'HR', value: `${latest.heartRate} bpm`, isCritical: true });
      } else if (latest.respiratoryRate != null && (latest.respiratoryRate > 30 || latest.respiratoryRate < 8)) {
        alerts.push({ admission: adm, vital: 'RR', value: `${latest.respiratoryRate}/min`, isCritical: true });
      }
    }
    return alerts;
  }, [activeAdmissions]);

  const openTriageModal = (visit: any) => {
    setTriageVisit(visit);
    setTriageOpen(true);
  };

  const openRapidTestModal = (visit: any) => {
    setRapidVisit(visit);
    setRapidOpen(true);
  };

  const openMarModal = (rx: any) => {
    setMarPrescription(rx);
    setMarOpen(true);
  };

  const openLabModal = (visit: any) => {
    setLabVisit(visit);
    setSelectedTests([]);
    setLabModalOpen(true);
  };

  const openRxModal = (visit: any) => {
    setRxVisit(visit);
    setRxItems([]);
    setRxModalOpen(true);
  };

  const handleAddLabTest = (test: TestItem) => {
    if (selectedTests.some((t) => t._id === test._id || t.code === test.code)) {
      toast.info('Test already added');
      return;
    }
    setSelectedTests((prev) => [...prev, test]);
  };

  const handleRemoveLabTest = (testId: string) => {
    setSelectedTests((prev) => prev.filter((t) => t._id !== testId && t.code !== testId));
  };

  const handleLabSubmit = async () => {
    if (!labVisit) return;
    const pId = labVisit.patientId?._id || labVisit.patientId;
    if (!pId) {
      toast.error('Patient record missing from visit');
      return;
    }
    if (selectedTests.length === 0) {
      toast.error('Please select at least one test');
      return;
    }

    setIsSubmittingLab(true);
    try {
      await ordersAPI.create({
        patientId: typeof pId === 'object' ? pId._id : pId,
        visitId: labVisit._id || labVisit.id,
        orderType: 'lab',
        priority: 'routine',
        tests: selectedTests.map((t) => ({
          testId: t._id || t.code,
          testCode: t.code,
          testName: t.name,
          price: Number(t.price || 0),
          panelCode: t.isPanel ? t.code : undefined,
          panelName: t.isPanel ? t.name : undefined,
        })),
      });
      toast.success(`${selectedTests.length} lab test(s) ordered for ${patientName(labVisit.patientId)}`);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      setLabModalOpen(false);
      setSelectedTests([]);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to create lab order');
    } finally {
      setIsSubmittingLab(false);
    }
  };

  const handleSelectMedication = (med: any) => {
    if (rxItems.some((i) => i.medicationId === med._id)) {
      toast.info('Medication already added');
      return;
    }
    const baseUnit = getMedicationBaseUnit(med);
    const defaultDose = med.strength || `1 ${baseUnit}`;
    const route = /inject|ampoul|vial|infus/i.test(`${med.name || ''} ${med.dosageForm || ''} ${med.unit || ''}`)
      ? 'intravenous'
      : 'oral';
    const dosesPerDay = 2;
    const durationDays = 5;
    const computedQty = computeMedicationQuantity({ strengthPerDose: defaultDose, dosesPerDay, durationDays }, med);
    const instructions = buildSmartInstruction({ strengthPerDose: defaultDose, dosesPerDay, durationDays, route });

    setRxItems((prev) => [
      ...prev,
      {
        medicationId: med._id,
        medicationName: med.name,
        dosage: defaultDose,
        strengthPerDose: defaultDose,
        frequency: frequencyText(dosesPerDay),
        dosesPerDay,
        duration: `${durationDays} days`,
        durationDays,
        route,
        unitPrice: getMedicationPrice(med),
        quantity: computedQty,
        computedQuantity: computedQty,
        quantityManual: false,
        instructions,
        isControlled: med.isControlled,
        requiresPrescription: med.requiresPrescription,
        baseUnit,
        sellMode: med.sellMode,
        packSizes: med.packSizes,
      },
    ]);
  };

  const handleUpdateRxItem = (index: number, field: string, value: any) => {
    setRxItems((prev) => {
      const next = [...prev];
      const current = next[index];
      if (!current) return prev;
      const updated: any = { ...current, [field]: value };

      if (field === 'quantity') {
        updated.quantityManual = true;
      } else if (['strengthPerDose', 'dosesPerDay', 'durationDays', 'route'].includes(field)) {
        if (field === 'strengthPerDose') updated.dosage = value;
        if (field === 'dosesPerDay') updated.frequency = frequencyText(Number(value || 1));
        if (field === 'durationDays') updated.duration = `${Number(value || 1)} days`;
        const med = medications.find((m: any) => m._id === updated.medicationId);
        const computedQty = computeMedicationQuantity(updated, med);
        updated.computedQuantity = computedQty;
        if (!updated.quantityManual) {
          updated.quantity = computedQty;
        }
        updated.instructions = buildSmartInstruction({
          strengthPerDose: updated.strengthPerDose,
          dosesPerDay: updated.dosesPerDay,
          durationDays: updated.durationDays,
          route: updated.route,
        });
      }

      next[index] = updated;
      return next;
    });
  };

  const handleRemoveRxItem = (index: number) => {
    setRxItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleRxSubmit = async () => {
    if (!rxVisit) return;
    const pId = rxVisit.patientId?._id || rxVisit.patientId;
    if (!pId) {
      toast.error('Patient record missing from visit');
      return;
    }
    if (rxItems.length === 0) {
      toast.error('Please add at least one medication');
      return;
    }

    setIsSubmittingRx(true);
    try {
      await prescriptionService.create({
        patientId: typeof pId === 'object' ? pId._id : pId,
        visitId: rxVisit._id || rxVisit.id,
        items: rxItems.map((item) => ({
          medicationId: item.medicationId,
          medicationName: item.medicationName,
          dosage: item.dosage || item.strengthPerDose || '1 dose',
          strengthPerDose: item.strengthPerDose,
          frequency: item.frequency || frequencyText(item.dosesPerDay || 2),
          dosesPerDay: item.dosesPerDay || 2,
          duration: item.duration || `${item.durationDays || 5} days`,
          durationDays: item.durationDays || 5,
          route: (item.route as any) || 'oral',
          quantity: item.quantity || item.computedQuantity || 1,
          instructions: item.instructions,
        })),
      });
      toast.success(`Prescription ordered for ${patientName(rxVisit.patientId)}`);
      queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
      setRxModalOpen(false);
      setRxItems([]);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to create prescription');
    } finally {
      setIsSubmittingRx(false);
    }
  };

  return (
    <RoleLayout
      title="Nurse Station"
      subtitle="Vitals triage, medication rounds, and inpatient ward monitoring"
      role="nurse"
      userName={profile?.fullName}
    >
      <div className="max-w-6xl space-y-5">
        {/* 1. Clean Interactive Summary Strip (clicking focuses the relevant tab) */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('triage')}
            className={cn(
              'rounded-xl border bg-white p-4 text-left transition-all flex items-center justify-between',
              activeTab === 'triage'
                ? 'border-teal-600 ring-2 ring-teal-600/15 shadow-xs'
                : 'border-slate-200 hover:border-slate-300',
            )}
          >
            <div>
              <p className="text-xs font-medium text-slate-500">Awaiting Vitals</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 leading-none">{triageQueue.length}</p>
            </div>
            <div className={cn(
              'h-10 w-10 rounded-lg flex items-center justify-center border',
              triageQueue.length > 0
                ? 'bg-amber-50 border-amber-200 text-amber-700'
                : 'bg-slate-50 border-slate-200 text-slate-400',
            )}>
              <ClipboardCheck className="h-5 w-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('meds')}
            className={cn(
              'rounded-xl border bg-white p-4 text-left transition-all flex items-center justify-between',
              activeTab === 'meds'
                ? 'border-teal-600 ring-2 ring-teal-600/15 shadow-xs'
                : 'border-slate-200 hover:border-slate-300',
            )}
          >
            <div>
              <p className="text-xs font-medium text-slate-500">Meds Due Now</p>
              <p className={cn('text-2xl font-bold mt-1 leading-none', dueNowMeds.length > 0 ? 'text-red-600' : 'text-slate-900')}>
                {dueNowMeds.length}
              </p>
            </div>
            <div className={cn(
              'h-10 w-10 rounded-lg flex items-center justify-center border',
              dueNowMeds.length > 0
                ? 'bg-red-50 border-red-200 text-red-600'
                : 'bg-slate-50 border-slate-200 text-slate-400',
            )}>
              <Pill className="h-5 w-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ward')}
            className={cn(
              'rounded-xl border bg-white p-4 text-left transition-all flex items-center justify-between',
              activeTab === 'ward'
                ? 'border-teal-600 ring-2 ring-teal-600/15 shadow-xs'
                : 'border-slate-200 hover:border-slate-300',
            )}
          >
            <div>
              <p className="text-xs font-medium text-slate-500">Ward Inpatients</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 leading-none">{activeAdmissions.length}</p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center">
              <BedDouble className="h-5 w-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ward')}
            className={cn(
              'rounded-xl border bg-white p-4 text-left transition-all flex items-center justify-between',
              abnormalInpatients.length > 0
                ? 'border-red-300 bg-red-50/40'
                : 'border-slate-200 hover:border-slate-300',
            )}
          >
            <div>
              <p className="text-xs font-medium text-slate-500">Vitals Alerts</p>
              <p className={cn('text-2xl font-bold mt-1 leading-none', abnormalInpatients.length > 0 ? 'text-red-600' : 'text-slate-900')}>
                {abnormalInpatients.length}
              </p>
            </div>
            <div className={cn(
              'h-10 w-10 rounded-lg flex items-center justify-center border',
              abnormalInpatients.length > 0
                ? 'bg-red-100 border-red-200 text-red-700'
                : 'bg-slate-50 border-slate-200 text-slate-400',
            )}>
              <Activity className="h-5 w-5" />
            </div>
          </button>
        </div>

        {/* 2. Urgent Emergency Triage Alert (only visible when urgent/emergency patients exist) */}
        {urgentPatients.length > 0 && (
          <div className="rounded-xl border border-red-300 bg-red-50 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-red-900 font-semibold text-sm">
                <AlertTriangle className="h-4 w-4 text-red-600" />
                <span>Urgent Triage Required ({urgentPatients.length})</span>
              </div>
              <span className="text-xs text-red-700 hidden sm:inline">See immediately before standard queue</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {urgentPatients.map((visit: any) => (
                <div
                  key={visit._id}
                  className="bg-white rounded-lg border border-red-200 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-slate-950 truncate">{patientName(visit.patientId)}</p>
                    <p className="text-xs text-red-700 truncate mt-0.5">
                      {visit.chiefComplaint || 'Urgent triage flagged'}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => openTriageModal(visit)}
                    className="h-8 text-xs shrink-0 gap-1"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Triage Now
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. Single-Focus Segmented Workspace Tabs */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('triage')}
              className={cn(
                'flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all',
                activeTab === 'triage' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <Stethoscope className="h-4 w-4 text-teal-600" />
              <span>Triage Queue</span>
              <Badge variant={triageQueue.length > 0 ? 'secondary' : 'outline'} className="text-[11px] h-5 px-1.5">
                {triageQueue.length}
              </Badge>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('meds')}
              className={cn(
                'flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all',
                activeTab === 'meds' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <Pill className="h-4 w-4 text-emerald-600" />
              <span>Medication Rounds</span>
              <Badge variant={dueNowMeds.length > 0 ? 'destructive' : 'outline'} className="text-[11px] h-5 px-1.5">
                {dueNowMeds.length}
              </Badge>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('ward')}
              className={cn(
                'flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all',
                activeTab === 'ward' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <BedDouble className="h-4 w-4 text-blue-600" />
              <span>Ward &amp; Alerts</span>
              <Badge variant={abnormalInpatients.length > 0 ? 'destructive' : 'outline'} className="text-[11px] h-5 px-1.5">
                {activeAdmissions.length}
              </Badge>
            </button>
          </div>

          {activeTab === 'triage' && (
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                value={searchQueue}
                onChange={(e) => setSearchQueue(e.target.value)}
                placeholder="Filter by name, PID, complaint..."
                className="h-9 pl-9 text-sm bg-white"
              />
            </div>
          )}
        </div>

        {/* TAB 1: TRIAGE & VITALS QUEUE */}
        {activeTab === 'triage' && (
          <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            {triageLoading ? (
              <div className="py-16 text-center text-slate-400 text-sm flex flex-col items-center gap-2">
                <Activity className="h-6 w-6 animate-spin text-teal-600" />
                <span>Loading triage queue...</span>
              </div>
            ) : sortedTriageQueue.length === 0 ? (
              <div className="py-16 text-center text-slate-500 space-y-2 px-4">
                <CheckCircle2 className="h-9 w-9 text-emerald-500 mx-auto" />
                <p className="font-semibold text-slate-800">All Caught Up</p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  No patients waiting for vitals right now. Newly checked-in patients from reception appear here automatically.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {sortedTriageQueue.map((visit: any) => {
                  const patient = visit.patientId;
                  const fullName = patientName(patient);
                  const initials = fullName
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase() || '')
                    .join('') || '?';
                  const serviceMeta = visit.serviceType ? SERVICE_META[visit.serviceType] : null;
                  const rdtCount = (visit.rapidTestResults || []).length;
                  const isRdtRequested = Array.isArray(visit.rapidTestsRequested) && visit.rapidTestsRequested.length > 0;
                  const allergies = patient?.allergies || [];

                  return (
                    <div
                      key={visit._id}
                      className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div className="h-10 w-10 rounded-full bg-teal-50 border border-teal-200/70 text-teal-800 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {initials}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-semibold text-sm text-slate-950 truncate">
                              {fullName}
                            </p>
                          <span className="text-xs text-slate-500">
                            {patient?.age ? `${patient.age}y` : ''}
                            {patient?.gender ? ` · ${patient.gender[0].toUpperCase()}` : ''}
                          </span>
                          {serviceMeta && (
                            <Badge variant="outline" className={cn('text-[10px] h-5 px-2 font-medium', serviceMeta.tone)}>
                              {serviceMeta.label}
                            </Badge>
                          )}
                          <InsuranceStatusBadge
                            insurance={visit.insurance}
                            coverageType={visit.consultationCoverageType}
                            compact
                            className="h-5 px-1.5 py-0 text-[10px]"
                          />
                        </div>

                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono">{visit.visitNumber}</span>
                          <span>·</span>
                          <span className="font-mono">{patient?.patientId || 'PID N/A'}</span>
                          {visit.createdAt && (
                            <>
                              <span>·</span>
                              <span className="flex items-center gap-1">
                                <Clock className="h-3 w-3 text-slate-400" />
                                {new Date(visit.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </>
                          )}
                        </div>

                        {visit.chiefComplaint && (
                          <p className="text-xs text-slate-600 italic truncate max-w-2xl">
                            "{visit.chiefComplaint}"
                          </p>
                        )}

                        <div className="flex items-center gap-2 flex-wrap pt-0.5">
                          {allergies.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-md">
                              <AlertTriangle className="h-3 w-3" />
                              Allergies: {allergies.join(', ')}
                            </span>
                          )}
                          {isRdtRequested && (
                            <button
                              type="button"
                              onClick={() => openRapidTestModal(visit)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-md transition-colors"
                            >
                              <TestTube className="h-3 w-3" />
                              RDT Requested: {visit.rapidTestsRequested.join(', ')}
                            </button>
                          )}
                          {rdtCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                              <Check className="h-3 w-3" />
                              {rdtCount} RDT recorded
                            </span>
                          )}
                        </div>
                        </div>
                      </div>

                      {/* Clean, uncluttered row actions: 1 primary CTA + 1 overflow menu */}
                      <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                        <Button
                          size="sm"
                          onClick={() => openTriageModal(visit)}
                          className="h-9 px-3.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white gap-1.5"
                        >
                          <Stethoscope className="h-3.5 w-3.5" />
                          Take Vitals
                        </Button>

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-9 w-9 text-slate-600"
                              title="More nursing actions"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            <DropdownMenuItem onClick={() => openRapidTestModal(visit)}>
                              <TestTube className="h-4 w-4 mr-2 text-amber-600" />
                              Record Bedside RDT
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => openLabModal(visit)}>
                              <FlaskConical className="h-4 w-4 mr-2 text-teal-600" />
                              Order Lab (LIS)
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => openRxModal(visit)}>
                              <Pill className="h-4 w-4 mr-2 text-indigo-600" />
                              Prescribe Bedside Med
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: MEDICATION ADMINISTRATION ROUNDS (MAR) */}
        {activeTab === 'meds' && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-semibold text-sm text-slate-900">Medication Administration Rounds</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {dueNowMeds.length} due now · {upcomingMeds.length} upcoming
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => navigate('/nurse/mar')} className="h-8 text-xs gap-1">
                Open Full MAR
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>

            {marLoading ? (
              <div className="py-12 text-center text-slate-400 text-sm">Loading MAR worklist...</div>
            ) : dueNowMeds.length === 0 && upcomingMeds.length === 0 ? (
              <div className="py-12 text-center text-slate-500 space-y-1.5">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
                <p className="font-semibold text-sm text-slate-800">All medication rounds up to date</p>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  Dispensed prescriptions scheduled for nursing administration appear here automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {[...dueNowMeds, ...upcomingMeds.slice(0, 6)].map((rx: any) => {
                  const patient = rx.patientId;
                  const firstItem = rx.items?.[0];
                  const itemCount = (rx.items || []).length;
                  const isDue = rx.nextDueAt && new Date(rx.nextDueAt) <= new Date();

                  return (
                    <div
                      key={rx._id || rx.id}
                      className={cn(
                        'p-3.5 rounded-lg border flex items-center justify-between gap-3 transition-colors',
                        isDue ? 'border-red-200 bg-red-50/40' : 'border-slate-200 bg-slate-50/40',
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-sm text-slate-900 truncate">{patientName(patient)}</p>
                          {itemCount > 1 && (
                            <Badge variant="outline" className="text-[10px] h-5 bg-white">
                              {itemCount} drugs
                            </Badge>
                          )}
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px] h-5 uppercase',
                              isDue ? 'border-red-200 bg-red-100 text-red-700' : 'bg-white text-slate-600',
                            )}
                          >
                            {isDue ? 'Due now' : 'Upcoming'}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-700 mt-1 truncate">
                          {firstItem?.medicationName || 'Medication'} · {firstItem?.strengthPerDose || firstItem?.dosage || 'Dose'}
                          {itemCount > 1 ? ` + ${itemCount - 1} more` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          <span className="uppercase font-medium">{firstItem?.route || 'oral'}</span>
                          {rx.nextDueAt && (
                            <span>
                              {' '}· Scheduled {new Date(rx.nextDueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                        </p>
                      </div>

                      <Button
                        size="sm"
                        onClick={() => openMarModal(rx)}
                        className={cn(
                          'h-8 px-3 text-xs font-semibold shrink-0',
                          isDue
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-50',
                        )}
                      >
                        Administer
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: WARD INPATIENTS & VITALS ALERTS */}
        {activeTab === 'ward' && (
          <div className="space-y-4">
            {abnormalInpatients.length > 0 && (
              <div className="rounded-xl border border-red-200 bg-red-50/60 p-4 space-y-2.5">
                <p className="text-xs font-semibold text-red-800 uppercase tracking-wider">
                  Critical Vitals Alerts ({abnormalInpatients.length})
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {abnormalInpatients.map((alert, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg border border-red-200 bg-white flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-slate-900 truncate">
                          {patientName(alert.admission.patientId)}
                        </p>
                        <p className="text-xs text-slate-500 capitalize">
                          {alert.admission.wardType} · Bed {alert.admission.bedNumber || 'N/A'}
                        </p>
                        <p className="text-xs text-red-700 font-semibold mt-0.5">
                          {alert.vital}: {alert.value}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => navigate(`/nurse/admissions?admissionId=${alert.admission._id}`)}
                        className="h-8 text-xs border-red-300 text-red-800 hover:bg-red-50 shrink-0"
                      >
                        Open Chart
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="font-semibold text-sm text-slate-900">
                    Active Ward Inpatients ({activeAdmissions.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Click any patient to open their nursing chart, vitals trend, and fluid balance
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => navigate('/nurse/admissions')} className="h-8 text-xs gap-1">
                  Full Ward Board
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>

              {activeAdmissions.length === 0 ? (
                <div className="py-10 text-center text-slate-400 text-sm">
                  No active ward admissions right now.
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {activeAdmissions.map((adm: any) => (
                    <button
                      key={adm._id}
                      type="button"
                      onClick={() => navigate(`/nurse/admissions?admissionId=${adm._id}`)}
                      className="p-3.5 rounded-lg border border-slate-200 hover:border-teal-400 hover:bg-teal-50/20 text-left transition-all flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-slate-900 truncate">{patientName(adm.patientId)}</p>
                        <p className="text-xs text-slate-500 capitalize mt-0.5">
                          {adm.wardType || 'General'} · Bed {adm.bedNumber || '—'}
                        </p>
                        {adm.admissionReason && (
                          <p className="text-xs text-slate-600 truncate mt-0.5">{adm.admissionReason}</p>
                        )}
                      </div>
                      <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Triage Modal Dialog */}
      <TriageDialog
        visit={triageVisit}
        open={triageOpen}
        onOpenChange={setTriageOpen}
        onCompleted={() => setTriageVisit(null)}
      />

      {/* Rapid Test Result Dialog */}
      <RapidTestResultDialog
        visit={rapidVisit}
        open={rapidOpen}
        onOpenChange={setRapidOpen}
      />

      {/* MAR Medication Administration Dialog */}
      <MarDialog
        prescription={marPrescription}
        open={marOpen}
        onOpenChange={setMarOpen}
      />

      {/* Bedside Diagnostic Lab Order Modal */}
      <DoctorLabOrderModal
        open={labModalOpen}
        onOpenChange={setLabModalOpen}
        editingOrder={null}
        tests={lisCatalog}
        testsLoading={lisLoading}
        testsError={lisError}
        testsLoadError={lisLoadError}
        selectedTests={selectedTests}
        onAddTest={handleAddLabTest}
        onRemoveTest={handleRemoveLabTest}
        onCancel={() => setLabModalOpen(false)}
        onSubmit={handleLabSubmit}
        isPending={isSubmittingLab}
      />

      {/* Bedside Inpatient Medication Prescription Modal */}
      <DoctorPrescriptionModal
        open={rxModalOpen}
        onOpenChange={setRxModalOpen}
        editingPrescription={null}
        patientName={patientName(rxVisit?.patientId)}
        patientId={rxVisit?.patientId?._id || rxVisit?.patientId}
        allergies={rxVisit?.patientId?.allergies || []}
        medications={medications}
        medicationsLoading={medicationsLoading}
        prescriptionItems={rxItems}
        onSelectMedication={handleSelectMedication}
        onUpdateItem={handleUpdateRxItem}
        onRemoveItem={handleRemoveRxItem}
        onCancel={() => setRxModalOpen(false)}
        onSubmit={handleRxSubmit}
        isPending={isSubmittingRx}
      />
    </RoleLayout>
  );
}
