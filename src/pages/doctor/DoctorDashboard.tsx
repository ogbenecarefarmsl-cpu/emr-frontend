import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { useAuth } from '@/context/AuthContext';
import { visitsAPI, ordersAPI, doctorsAPI, admissionsAPI } from '@/services/api';
import { prescriptionService } from '@/services/prescriptionService';
import { patientService } from '@/services/patientService';
import { medicationService } from '@/services/medicationService';
import { encounterService } from '@/services/encounterService';
import {
  useDoctorDashboard,
  useDoctorPatients,
  useAcceptPatient,
  useUpdateVisit,
  useCompleteVisit,
  usePatientVisits,
  useReferToSpecialist,
  useAcceptReferral,
} from '@/hooks/useVisits';
import { useResults } from '@/hooks/useResults';
import { useRealtimeResults } from '@/hooks/useRealtimeResults';
import { useMyBranch } from '@/hooks/useBranch';

// UI Components
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

// Dashboard & Extracted Components
import { TreatmentPlanBuilder } from '@/pages/shared/TreatmentPlanBuilder';
import { PatientTimeline } from '@/components/doctor/PatientTimeline';
import { DoctorTopBar } from '@/components/doctor/DoctorTopBar';
import { ClinicalRibbon } from '@/components/doctor/ClinicalRibbon';
import { VisitContextDrawer } from '@/components/doctor/VisitContextDrawer';
import { DoctorQueueHub } from '@/components/doctor/DoctorQueueHub';
import { ClinicalNoteEditor } from '@/components/doctor/ClinicalNoteEditor';

// Extracted Modals
import { DoctorLabOrderModal, TestItem } from '@/components/doctor/modals/DoctorLabOrderModal';
import { DoctorRdtOrderModal, DOCTOR_RDT_CATALOG, type SelectedRdtsState } from '@/components/doctor/modals/DoctorRdtOrderModal';
import { DoctorPrescriptionModal, PrescriptionModalItem } from '@/components/doctor/modals/DoctorPrescriptionModal';
import { DoctorReferralModal } from '@/components/doctor/modals/DoctorReferralModal';
import { DoctorAdmissionModal } from '@/components/doctor/modals/DoctorAdmissionModal';
import { DoctorAllPatientsModal } from '@/components/doctor/modals/DoctorAllPatientsModal';

import {
  buildSmartInstruction,
  buildSmartRegimen,
  computeMedicationQuantity,
  getMedicationBaseUnit,
  getMedicationPrice,
  type MedicationLike,
} from '@/lib/medicationIntelligence';

// Icons
import {
  Loader2, CheckCircle, AlertTriangle, RefreshCw,
  Save, FlaskConical
} from 'lucide-react';
import { type CreateTreatmentPlanItemInput } from '@/types/treatment-plan';
import { treatmentPlanService } from '@/services/treatmentPlanService';

const TYPE_LABELS: Record<string, string> = { drug: 'Drug', iv: 'IV', lab: 'Test', procedure: 'Procedure', other: 'Other' };

function generatePlanSummary(items: CreateTreatmentPlanItemInput[], notes?: string): string {
  const lines: string[] = [];
  const grouped: Record<string, CreateTreatmentPlanItemInput[]> = {};
  for (const item of items) {
    const key = item.type || 'other';
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(item);
  }
  for (const [type, group] of Object.entries(grouped)) {
    lines.push(`--- ${TYPE_LABELS[type] || type} ---`);
    for (const item of group) {
      const desc = item.description || item.medicationName || item.testName || 'Untitled';
      const dose = item.strengthPerDose ? ` ${item.strengthPerDose}` : '';
      const freq = item.dosesPerDay ? ` ${item.dosesPerDay}x/d` : '';
      const dur = item.durationDays ? ` x${item.durationDays}d` : '';
      const qty = item.quantity ? ` (qty: ${item.quantity})` : '';
      const route = item.route && item.route !== 'oral' ? ` [${item.route}]` : '';
      const cost = item.amount ? ` Le${item.amount}` : '';
      lines.push(`  ${desc}${dose}${freq}${dur}${route}${qty}${cost}`);
    }
    lines.push('');
  }
  if (notes) lines.push(notes);
  return lines.join('\n').trim();
}

// Types
interface Visit {
  _id: string;
  id?: string;
  visitNumber: string;
  patientId: any;
  doctorId?: any;
  status: string;
  visitType: string;
  consultationFee: number;
  chiefComplaint?: string;
  notes?: string;
  temperature?: number;
  bloodPressure?: string;
  heartRate?: number;
  respiratoryRate?: number;
  weight?: number;
  height?: number;
  oxygenSaturation?: number;
  triagePriority?: string;
  triageNotes?: string;
  triageAlert?: string;
  triagedAt?: string;
  room?: string;
  roomType?: string;
  subjectiveNotes?: string;
  objectiveNotes?: string;
  assessmentNotes?: string;
  planNotes?: string;
  diagnosis?: string;
  consultationOrderId?: string;
  consultationPaid?: boolean;
  consultationCoverageType?: string;
  insurance?: any;
  orders?: { _id: string; orderType: string }[];
  createdAt: string;
  consultationStartedAt?: string;
  soapNoteId?: string;
  soapNoteSigned?: boolean;
}

interface LabResult {
  _id: string;
  testCode: string;
  testName: string;
  value: string;
  unit?: string;
  referenceRange?: string;
  reference_range?: string;
  flag?: 'normal' | 'high' | 'low' | 'critical_high' | 'critical_low';
  status: string;
  resulted_at?: string;
  createdAt: string;
}

const getFlagLabel = (flag?: string) => {
  if (!flag || flag === 'normal') return 'Normal';
  if (flag === 'low') return 'Low';
  if (flag === 'high') return 'High';
  if (flag === 'critical_low') return 'Critical Low';
  if (flag === 'critical_high') return 'Critical High';
  return 'N/A';
};

const patientDisplayName = (visit?: Visit | null) => {
  const patient = visit?.patientId;
  const name = [patient?.firstName, patient?.lastName].filter(Boolean).join(' ').trim();
  return name || 'Unnamed patient';
};

const formatClinicalDateTime = (value?: string) => {
  if (!value) return 'Not recorded';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Not recorded';
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const getResultRiskTone = (flag?: string) => {
  if (flag === 'critical_high' || flag === 'critical_low') return 'border-critical/20 bg-critical/10 text-critical';
  if (flag === 'high' || flag === 'low') return 'border-warning/20 bg-warning/10 text-warning';
  return 'border-success/20 bg-success/10 text-success';
};

const chartOrderResults = (chart: any): LabResult[] => {
  const orders = Array.isArray(chart?.orders) ? chart.orders : [];

  return orders.flatMap((order: any) => {
    const orderId = order._id || order.id || order.orderNumber || 'order';
    const fromPanels = Object.entries(order.panels || {}).flatMap(([panelCode, panel]: [string, any]) =>
      (panel?.tests || []).filter((test: any) => test?.result).map((test: any, index: number) => ({
        _id: test.result._id || `${orderId}-${test.testCode || panelCode}-${index}`,
        testCode: test.testCode || panelCode || '',
        testName: test.testName || panel?.name || test.testCode || 'Test result',
        value: String(test.result.value ?? ''),
        unit: test.result.unit,
        referenceRange: test.result.referenceRange || test.result.reference_range,
        reference_range: test.result.reference_range || test.result.referenceRange,
        flag: test.result.flag,
        status: test.result.status || order.status || 'completed',
        resulted_at: test.result.resultedAt || test.result.resulted_at || test.result.createdAt || order.updatedAt || order.createdAt,
        createdAt: test.result.createdAt || order.createdAt || new Date().toISOString(),
      } as LabResult))
    );

    const orderTests = order.orderTests || order.order_tests || order.tests || [];
    const fromTests = orderTests.filter((test: any) => test?.result).map((test: any, index: number) => ({
      _id: test.result._id || `${orderId}-${test.testCode || test.code || index}`,
      testCode: test.testCode || test.code || '',
      testName: test.testName || test.name || test.testCode || 'Test result',
      value: String(test.result.value ?? ''),
      unit: test.result.unit,
      referenceRange: test.result.referenceRange || test.result.reference_range,
      reference_range: test.result.reference_range || test.result.referenceRange,
      flag: test.result.flag,
      status: test.result.status || order.status || 'completed',
      resulted_at: test.result.resultedAt || test.result.resulted_at || test.result.createdAt || order.updatedAt || order.createdAt,
      createdAt: test.result.createdAt || order.createdAt || new Date().toISOString(),
    } as LabResult));

    return [...fromPanels, ...fromTests];
  });
};

export default function DoctorDashboard() {
  const { profile, signOut, user, exitDoctorMode } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  useRealtimeResults();

  const { data: dashboardData, isLoading, isError: dashboardError, refetch: refetchDashboard } = useDoctorDashboard();
  const acceptPatient = useAcceptPatient();
  const updateVisit = useUpdateVisit();
  const completeVisit = useCompleteVisit();
  const referToSpecialist = useReferToSpecialist();
  const acceptReferral = useAcceptReferral();

  // Active state. The chosen visit is kept by id and re-read from the (refetched) dashboard so its
  // status / notes never go stale; the populated patient is kept when a list only has the id.
  const [selectedVisitState, setSelectedVisit] = useState<Visit | null>(null);
  const selectedVisit = useMemo<Visit | null>(() => {
    if (!selectedVisitState) return null;
    const id = selectedVisitState._id || selectedVisitState.id;
    const d: any = dashboardData;
    const buckets = d
      ? [
        d.activePatients, d.waitingQueue, d.resultsReady, d.awaitingLabPayment, d.awaitingResults,
        d.awaitingPharmacy, d.awaitingDispensing, d.awaitingDoctorReview, d.admittedPatients, d.incomingReferrals,
      ]
      : [];
    const fresh = (buckets as any[][]).flatMap((list) => (Array.isArray(list) ? list : [])).find((v: any) => (v?._id || v?.id) === id) as Visit | undefined;
    if (!fresh) return selectedVisitState;
    const patientPopulated = fresh.patientId && typeof fresh.patientId === 'object';
    return { ...selectedVisitState, ...fresh, patientId: patientPopulated ? fresh.patientId : selectedVisitState.patientId };
  }, [selectedVisitState, dashboardData]);
  const [searchedPatient, setSearchedPatient] = useState<any | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('soap');
  const [drawerCollapsed, setDrawerCollapsed] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1024);
  const contextPatient = selectedVisit?.patientId || searchedPatient;
  /** Patient record id whether `patientId` is populated or a bare id string */
  const contextPatientId: string | undefined = typeof contextPatient === 'string' ? contextPatient : contextPatient?._id;
  const currentVisitId = selectedVisit?._id || selectedVisit?.id;

  // Form states
  const [triageOverride, setTriageOverride] = useState('');
  const [doctorTriageNotes, setDoctorTriageNotes] = useState('');
  const [vitalsForm, setVitalsForm] = useState({
    temperature: '',
    bloodPressure: '',
    heartRate: '',
    respiratoryRate: '',
    weight: '',
    height: '',
    oxygenSaturation: '',
  });
  const [chiefComplaintForm, setChiefComplaintForm] = useState('');
  const [soapForm, setSoapForm] = useState({
    subjective: '',
    objective: '',
    assessment: '',
    plan: '',
    diagnosis: '',
  });

  // Modal states
  const [labOrderModalOpen, setLabOrderModalOpen] = useState(false);
  const [rdtModalOpen, setRdtModalOpen] = useState(false);
  const { data: branch } = useMyBranch(labOrderModalOpen || rdtModalOpen);
  const [selectedTests, setSelectedTests] = useState<TestItem[]>([]);
  const [editingOrder, setEditingOrder] = useState<any>(null);

  const [selectedRdts, setSelectedRdts] = useState<SelectedRdtsState>({});
  const [lisActionPendingId, setLisActionPendingId] = useState<string | null>(null);
  const [isPullingAllLis, setIsPullingAllLis] = useState(false);

  const [prescriptionModalOpen, setPrescriptionModalOpen] = useState(false);
  const [prescriptionItems, setPrescriptionItems] = useState<PrescriptionModalItem[]>([]);
  const [editingPrescription, setEditingPrescription] = useState<any>(null);

  const [referralOpen, setReferralOpen] = useState(false);
  const [referralForm, setReferralForm] = useState({ specialistId: '', reason: '', notes: '' });

  const [admitOpen, setAdmitOpen] = useState(false);
  const [admitForm, setAdmitForm] = useState({
    wardType: 'general',
    bedNumber: '',
    admissionReason: '',
    diagnosis: '',
    notes: '',
  });

  const [treatmentPlanOpen, setTreatmentPlanOpen] = useState(false);
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);

  const [allPatientsOpen, setAllPatientsOpen] = useState(false);
  const [allPatientsSearch, setAllPatientsSearch] = useState('');
  const [allPatientsPage, setAllPatientsPage] = useState(1);
  const [allPatientsDaysBack, setAllPatientsDaysBack] = useState<number | undefined>(undefined);

  // Dirty tracking & navigation guards
  const [isDirty, setIsDirty] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<{ type: 'accept' | 'select' | 'search' | 'tab' | 'dashboard'; value?: any } | null>(null);

  // Allergy override dialog
  const [allergyOverrideOpen, setAllergyOverrideOpen] = useState(false);
  const [allergyOverrideInfo, setAllergyOverrideInfo] = useState<{ med: any; allergy: string } | null>(null);
  const [allergyOverrideText, setAllergyOverrideText] = useState('');

  // Vitals errors & lab sorting
  const [vitalsErrors, setVitalsErrors] = useState<Record<string, string>>({});
  const [labSortField, setLabSortField] = useState<'testName' | 'value' | 'flag' | null>(null);
  const [labSortDir, setLabSortDir] = useState<'asc' | 'desc'>('asc');
  const [reviewedResultIds, setReviewedResultIds] = useState<Set<string>>(new Set());

  // Patient chart query
  const patientId = contextPatientId;
  const { data: patientChart, isLoading: chartLoading } = useQuery({
    queryKey: ['patient-chart', patientId],
    queryFn: async () => {
      if (!patientId) return null;
      return await patientService.getChart(patientId);
    },
    enabled: !!patientId,
  });

  const { data: patientVisits = [] } = usePatientVisits(patientId);
  const patientOrders = useMemo(() => Array.isArray(patientChart?.orders) ? patientChart.orders : [], [patientChart]);
  const patientPrescriptions = useMemo(() => Array.isArray(patientChart?.prescriptions) ? patientChart.prescriptions : [], [patientChart]);
  const previousVisit = useMemo(() => {
    return (Array.isArray(patientVisits) ? patientVisits : [])
      .filter((visit: any) => (visit._id || visit.id) !== currentVisitId)
      .sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())[0];
  }, [patientVisits, currentVisitId]);

  // Current visit treatment plans
  const { data: currentVisitPlans = [] } = useQuery({
    queryKey: ['treatment-plans', currentVisitId],
    queryFn: () => currentVisitId ? treatmentPlanService.getForVisit(currentVisitId) : Promise.resolve([]),
    enabled: !!currentVisitId,
  });

  // Current visit orders
  const currentVisitOrders = useMemo(() => {
    return (Array.isArray(patientOrders) ? patientOrders : []).filter((order: any) => {
      const orderVisitId = typeof order.visitId === 'object' ? order.visitId?._id : order.visitId;
      return orderVisitId === currentVisitId;
    });
  }, [patientOrders, currentVisitId]);

  const currentVisitPrescriptions = useMemo(() => {
    return (Array.isArray(patientPrescriptions) ? patientPrescriptions : []).filter((prescription: any) => {
      const prescriptionVisitId = typeof prescription.visitId === 'object' ? prescription.visitId?._id : prescription.visitId;
      return prescriptionVisitId === currentVisitId;
    });
  }, [patientPrescriptions, currentVisitId]);

  const currentVisitLabOrder = currentVisitOrders.find((order: any) => (order.orderType || order.order_type) === 'lab');
  const labOrderId = selectedVisit?.orders?.find((o: any) => o.orderType === 'lab')?._id ||
    currentVisitLabOrder?._id ||
    currentVisitLabOrder?.id ||
    selectedVisit?.consultationOrderId;

  const { data: labResults = [] } = useResults(labOrderId);
  const chartReviewLabResults = useMemo(() => chartOrderResults(patientChart), [patientChart]);

  const rdtResults: LabResult[] = useMemo(() => {
    const rapidTests = (selectedVisit as any)?.rapidTestResults || [];
    return rapidTests.map((rt: any, idx: number) => {
      const catalogEntry = DOCTOR_RDT_CATALOG.find((item) => item.key === rt.testType);
      const label = catalogEntry?.label || `Bedside ${String(rt.testType || 'Rapid Test').replace(/_/g, ' ')}`;
      return {
        _id: `rdt-${rt.testType}-${idx}`,
        testCode: catalogEntry?.testCode || `RAPID_${String(rt.testType || 'TEST').toUpperCase()}`,
        testName: label,
        value: rt.result === 'positive'
          ? `Positive${rt.parasiteCount ? ` (${rt.parasiteCount}/µL)` : ''}${rt.notes ? ` · ${rt.notes}` : ''}`
          : `Negative${rt.notes ? ` · ${rt.notes}` : ''}`,
        unit: rt.testType === 'malaria' && rt.result === 'positive' && rt.parasiteCount ? '/µL' : undefined,
        referenceRange: rt.antigen || 'Point-of-care strip',
        flag: rt.result === 'positive' ? 'high' as const : 'normal' as const,
        status: 'completed',
        resulted_at: rt.performedAt || new Date().toISOString(),
        createdAt: rt.performedAt || new Date().toISOString(),
      };
    });
  }, [(selectedVisit as any)?.rapidTestResults]);

  const displayedLabResults = selectedVisit ? [...rdtResults, ...labResults] : chartReviewLabResults;
  const abnormalLabResults = displayedLabResults.filter((result: LabResult) => result.flag && result.flag !== 'normal');
  const latestLabResult = useMemo(() => {
    return [...displayedLabResults].sort((a, b) => {
      const aTime = new Date(a.resulted_at || a.createdAt || 0).getTime();
      const bTime = new Date(b.resulted_at || b.createdAt || 0).getTime();
      return bTime - aTime;
    })[0];
  }, [displayedLabResults]);

  // Sorted lab results
  const sortedLabResults = useMemo(() => {
    const flagOrder = { critical_high: 0, critical_low: 1, high: 2, low: 3, normal: 4 };
    const sorted = [...displayedLabResults];
    if (!labSortField) {
      sorted.sort((a, b) => {
        const aFlag = flagOrder[a.flag as keyof typeof flagOrder] ?? 4;
        const bFlag = flagOrder[b.flag as keyof typeof flagOrder] ?? 4;
        if (aFlag !== bFlag) return aFlag - bFlag;
        return (a.testName || '').localeCompare(b.testName || '');
      });
    } else {
      sorted.sort((a, b) => {
        let cmp = 0;
        if (labSortField === 'testName') cmp = (a.testName || '').localeCompare(b.testName || '');
        else if (labSortField === 'value') {
          const numA = parseFloat(String(a.value || '').replace(/[^\d.\-]/g, ''));
          const numB = parseFloat(String(b.value || '').replace(/[^\d.\-]/g, ''));
          if (!isNaN(numA) && !isNaN(numB)) cmp = numA - numB;
          else cmp = (a.value || '').localeCompare(b.value || '');
        } else if (labSortField === 'flag') {
          const aVal = flagOrder[a.flag as keyof typeof flagOrder] ?? 4;
          const bVal = flagOrder[b.flag as keyof typeof flagOrder] ?? 4;
          cmp = aVal - bVal;
        }
        return labSortDir === 'asc' ? cmp : -cmp;
      });
    }
    return sorted;
  }, [displayedLabResults, labSortField, labSortDir]);

  // Clicking the same column again flips the direction; a new column starts ascending
  const toggleLabSort = (field: 'testName' | 'value' | 'flag') => {
    if (labSortField === field) {
      setLabSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    } else {
      setLabSortField(field);
      setLabSortDir('asc');
    }
  };

  // Catalog queries
  const {
    data: tests = [],
    isLoading: testsLoading,
    isError: testsError,
    error: testsLoadError,
  } = useQuery({
    queryKey: ['orders', 'lis-catalog'],
    queryFn: () => ordersAPI.getLisCatalog(),
    staleTime: 60 * 1000,
    enabled: labOrderModalOpen,
  });

  const { data: medications = [], isLoading: medicationsLoading } = useQuery({
    queryKey: ['medications'],
    queryFn: () => medicationService.findAll(),
    staleTime: 5 * 60 * 1000,
    enabled: prescriptionModalOpen,
  });

  const { data: specialists = [] } = useQuery({
    queryKey: ['doctors', 'specialists'],
    queryFn: () => doctorsAPI.getSpecialists(),
    staleTime: 5 * 60 * 1000,
    enabled: referralOpen,
  });

  const doctorPatientsQuery = useDoctorPatients({
    page: allPatientsPage,
    limit: 25,
    search: allPatientsSearch,
    daysBack: allPatientsDaysBack,
    enabled: allPatientsOpen,
  });

  // Load the forms from a visit (or clear them). Used on visit switch and on "Discard".
  const resetFormsFromVisit = (visit: Visit | null) => {
    if (visit) {
      setVitalsForm({
        temperature: visit.temperature?.toString() || '',
        bloodPressure: visit.bloodPressure || '',
        heartRate: visit.heartRate?.toString() || '',
        respiratoryRate: visit.respiratoryRate?.toString() || '',
        weight: visit.weight?.toString() || '',
        height: visit.height?.toString() || '',
        oxygenSaturation: visit.oxygenSaturation?.toString() || '',
      });
      setChiefComplaintForm(visit.chiefComplaint || '');
      setSoapForm({
        subjective: visit.subjectiveNotes || '',
        objective: visit.objectiveNotes || '',
        assessment: visit.assessmentNotes || '',
        plan: visit.planNotes || '',
        diagnosis: visit.diagnosis || '',
      });
      // Only an ESI override chosen by the doctor is sent; the nurse's triagePriority is not ESI.
      setTriageOverride('');
      setDoctorTriageNotes('');
      setIsDirty(false);
    } else {
      setVitalsForm({ temperature: '', bloodPressure: '', heartRate: '', respiratoryRate: '', weight: '', height: '', oxygenSaturation: '' });
      setChiefComplaintForm('');
      setSoapForm({ subjective: '', objective: '', assessment: '', plan: '', diagnosis: '' });
      setTriageOverride('');
      setDoctorTriageNotes('');
      setIsDirty(false);
    }
  };

  // Sync form when selected visit changes
  useEffect(() => {
    resetFormsFromVisit(selectedVisit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVisit?._id]);

  // Track dirty changes
  useEffect(() => {
    if (!selectedVisit) {
      setIsDirty(false);
      return;
    }
    const hasChanged =
      (vitalsForm.temperature || '') !== (selectedVisit.temperature?.toString() || '') ||
      (vitalsForm.bloodPressure || '') !== (selectedVisit.bloodPressure || '') ||
      (vitalsForm.heartRate || '') !== (selectedVisit.heartRate?.toString() || '') ||
      (vitalsForm.respiratoryRate || '') !== (selectedVisit.respiratoryRate?.toString() || '') ||
      (vitalsForm.weight || '') !== (selectedVisit.weight?.toString() || '') ||
      (vitalsForm.height || '') !== (selectedVisit.height?.toString() || '') ||
      (vitalsForm.oxygenSaturation || '') !== (selectedVisit.oxygenSaturation?.toString() || '') ||
      chiefComplaintForm !== (selectedVisit.chiefComplaint || '') ||
      soapForm.subjective !== (selectedVisit.subjectiveNotes || '') ||
      soapForm.objective !== (selectedVisit.objectiveNotes || '') ||
      soapForm.assessment !== (selectedVisit.assessmentNotes || '') ||
      soapForm.plan !== (selectedVisit.planNotes || '') ||
      soapForm.diagnosis !== (selectedVisit.diagnosis || '') ||
      (!!triageOverride && triageOverride !== (selectedVisit as any).triageOverridePriority);
    setIsDirty(Boolean(hasChanged));
  }, [vitalsForm, chiefComplaintForm, soapForm, triageOverride, selectedVisit]);

  // Vitals validation
  const validateVitals = useCallback((form: typeof vitalsForm) => {
    const errors: Record<string, string> = {};
    const temp = parseFloat(form.temperature);
    if (form.temperature && (isNaN(temp) || temp < 30 || temp > 45)) errors.temperature = 'Range: 30-45 °C';
    if (form.bloodPressure && !/^\d{2,3}\/\d{2,3}$/.test(form.bloodPressure.trim())) errors.bloodPressure = 'Format: 120/80';
    const hr = parseInt(form.heartRate);
    if (form.heartRate && (isNaN(hr) || hr < 20 || hr > 250)) errors.heartRate = 'Range: 20-250 bpm';
    const rr = parseInt(form.respiratoryRate);
    if (form.respiratoryRate && (isNaN(rr) || rr < 5 || rr > 80)) errors.respiratoryRate = 'Range: 5-80 /min';
    const wt = parseFloat(form.weight);
    if (form.weight && (isNaN(wt) || wt < 1 || wt > 300)) errors.weight = 'Range: 1-300 kg';
    const ht = parseFloat(form.height);
    if (form.height && (isNaN(ht) || ht < 30 || ht > 250)) errors.height = 'Range: 30-250 cm';
    const spo2 = parseInt(form.oxygenSaturation);
    if (form.oxygenSaturation && (isNaN(spo2) || spo2 < 0 || spo2 > 100)) errors.oxygenSaturation = 'Range: 0-100%';
    setVitalsErrors(errors);
    return Object.keys(errors).length === 0;
  }, []);

  useEffect(() => {
    validateVitals(vitalsForm);
  }, [vitalsForm, validateVitals]);

  // Clinical workflow guards
  const canContinueClinicalWork = !!selectedVisit && [
    'in_consultation',
    'awaiting_lab',
    'awaiting_results',
    'results_ready',
    'awaiting_pharmacy',
    'awaiting_dispensing',
    'awaiting_doctor_review',
  ].includes(selectedVisit.status);
  const isReadOnly = !canContinueClinicalWork || selectedVisit?.soapNoteSigned === true;
  const canWriteConsultation = canContinueClinicalWork && selectedVisit?.soapNoteSigned !== true && selectedVisit?.consultationPaid === true;
  const isChartReviewMode = !selectedVisit && !!searchedPatient;
  // What the backend will refuse on complete: unpaid / unresulted lab orders. Pharmacy (unpaid or
  // undispensed prescriptions) never blocks sending the patient home; it carries on after the visit.
  const completionCheck = useQuery({
    queryKey: ['visits', 'completion-check', currentVisitId],
    queryFn: () => encounterService.completionCheck(String(currentVisitId), 'home'),
    enabled: !!currentVisitId && canContinueClinicalWork,
    staleTime: 10_000,
  });
  const closureBlockers = useMemo(() => completionCheck.data?.blockers ?? [], [completionCheck.data]);
  const canCloseEncounter = !!selectedVisit && canContinueClinicalWork && closureBlockers.length === 0;

  // Latest handlers for the keyboard shortcuts (the listener is registered once per visit)
  const saveShortcutRef = useRef<() => Promise<boolean>>(async () => false);

  // Keyboard shortcuts (Ctrl+S: Save Draft, Ctrl+Enter: Complete, 1-3: Tabs)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!selectedVisit) return;
      const target = e.target as HTMLElement;
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (canContinueClinicalWork) void saveShortcutRef.current();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (canCloseEncounter && !completeVisit.isPending) setConfirmCompleteOpen(true);
        return;
      }
      if (!isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tabMap: Record<string, string> = { '1': 'soap', '2': 'lab-results', '3': 'timeline' };
        if (tabMap[e.key]) { e.preventDefault(); setActiveTab(tabMap[e.key]); }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [selectedVisit, canContinueClinicalWork, canCloseEncounter, completeVisit.isPending]);

  // Handlers & navigation guards
  const guardNavigation = useCallback((action: () => void, navType: 'accept' | 'select' | 'search' | 'tab' | 'dashboard', navValue?: any) => {
    if (isDirty) {
      setPendingNavigation({ type: navType, value: navValue });
      setDiscardConfirmOpen(true);
    } else {
      action();
    }
  }, [isDirty]);

  const runPendingNavigation = () => {
    const nav = pendingNavigation;
    setPendingNavigation(null);
    if (!nav) return;
    if (nav.type === 'accept' && nav.value) {
      handleAcceptPatient(nav.value);
    } else if (nav.type === 'select' && nav.value) {
      setSearchedPatient(null);
      setSelectedVisit(nav.value.visit);
      setActiveTab(nav.value.tab);
    } else if (nav.type === 'search' && nav.value) {
      setSearchedPatient(nav.value);
      setSelectedVisit(null);
      setActiveTab('timeline');
    } else if (nav.type === 'tab' && nav.value) {
      setActiveTab(nav.value);
    } else if (nav.type === 'dashboard') {
      setSelectedVisit(null);
      setSearchedPatient(null);
      setActiveTab('soap');
    }
  };

  // Discard really discards: the forms go back to the saved visit before moving on.
  const confirmDiscardAndProceed = () => {
    resetFormsFromVisit(selectedVisit);
    setIsDirty(false);
    setDiscardConfirmOpen(false);
    runPendingNavigation();
  };

  // Save & Switch only switches when the save succeeded; otherwise the doctor stays on the note.
  const saveAndProceed = async () => {
    const saved = await handleSaveVitalsAndSOAP();
    if (!saved) {
      setDiscardConfirmOpen(false);
      setPendingNavigation(null);
      return;
    }
    setIsDirty(false);
    setDiscardConfirmOpen(false);
    runPendingNavigation();
  };

  const selectVisit = useCallback((visit: Visit, tab = visit.status === 'results_ready' ? 'lab-results' : 'soap') => {
    guardNavigation(() => {
      setSearchedPatient(null);
      setSelectedVisit(visit);
      setActiveTab(tab);
    }, 'select', { visit, tab });
  }, [guardNavigation]);

  const acceptVisit = useCallback((visit: Visit) => {
    guardNavigation(() => handleAcceptPatient(visit), 'accept', visit);
  }, [guardNavigation]);

  const handleSelectSearchPatient = (patient: any) => {
    if (isDirty) {
      setPendingNavigation({ type: 'search', value: patient });
      setDiscardConfirmOpen(true);
      return;
    }
    setSearchedPatient(patient);
    setSelectedVisit(null);
    setActiveTab('timeline');
    toast.info(`Viewing ${[patient?.firstName, patient?.lastName].filter(Boolean).join(' ') || 'patient'} — read-only until triaged`);
  };

  const handleAcceptPatient = async (visit: Visit) => {
    try {
      const acceptedVisit = (await acceptPatient.mutateAsync(visit._id || visit.id || '')) as Visit | undefined;
      // The accept response has an unpopulated patientId; keep the populated patient from the queue row
      const acceptedPatient = acceptedVisit?.patientId;
      setSelectedVisit(
        acceptedVisit
          ? { ...visit, ...acceptedVisit, patientId: acceptedPatient && typeof acceptedPatient === 'object' ? acceptedPatient : visit.patientId }
          : visit,
      );
      setSearchedPatient(null);
      setActiveTab('soap');
      setIsDirty(false);
      toast.success(`Accepted patient: ${visit.patientId?.firstName} ${visit.patientId?.lastName}`);
    } catch {}
  };

  const buildClinicalDraft = () => ({
    temperature: vitalsForm.temperature ? parseFloat(vitalsForm.temperature) : undefined,
    bloodPressure: vitalsForm.bloodPressure || undefined,
    heartRate: vitalsForm.heartRate ? parseInt(vitalsForm.heartRate) : undefined,
    respiratoryRate: vitalsForm.respiratoryRate ? parseInt(vitalsForm.respiratoryRate) : undefined,
    weight: vitalsForm.weight ? parseFloat(vitalsForm.weight) : undefined,
    height: vitalsForm.height ? parseFloat(vitalsForm.height) : undefined,
    oxygenSaturation: vitalsForm.oxygenSaturation ? parseInt(vitalsForm.oxygenSaturation) : undefined,
    chiefComplaint: chiefComplaintForm.trim() || undefined,
    subjectiveNotes: soapForm.subjective || undefined,
    objectiveNotes: soapForm.objective || undefined,
    assessmentNotes: soapForm.assessment || undefined,
    planNotes: soapForm.plan || undefined,
    diagnosis: soapForm.diagnosis || undefined,
    // DTO accepts only esi_* values, and only when the doctor changed it
    triageOverridePriority: triageOverride.startsWith('esi_') ? triageOverride : undefined,
    doctorTriageNotes: doctorTriageNotes.trim() || undefined,
  });

  const handleSaveVitalsAndSOAP = async (): Promise<boolean> => {
    if (!selectedVisit) return false;
    if (!canWriteConsultation) {
      toast.error('Consultation fee must be paid before saving clinical notes');
      return false;
    }
    if (!validateVitals(vitalsForm)) {
      toast.error('Please fix vitals errors before saving');
      return false;
    }

    try {
      await updateVisit.mutateAsync({
        visitId: selectedVisit._id || selectedVisit.id || '',
        data: buildClinicalDraft(),
      });
      queryClient.invalidateQueries({ queryKey: ['patient-chart', selectedVisit.patientId?._id || selectedVisit.patientId] });
      queryClient.invalidateQueries({ queryKey: ['visits'] });
      toast.success('Clinical notes saved');
      setIsDirty(false);
      return true;
    } catch {
      return false;
    }
  };
  saveShortcutRef.current = handleSaveVitalsAndSOAP;

  const handleCompleteVisit = async (): Promise<boolean> => {
    if (!selectedVisit) return false;
    if (!canWriteConsultation) {
      toast.error('Consultation fee must be paid before completing the encounter');
      return false;
    }

    try {
      await completeVisit.mutateAsync({
        visitId: selectedVisit._id || selectedVisit.id || '',
        data: buildClinicalDraft(),
      });
      toast.success('Visit completed');
      setIsDirty(false);
      setSelectedVisit(null);
      queryClient.invalidateQueries({ queryKey: ['visits', 'completion-check'] });
      return true;
    } catch {
      return false;
    }
  };

  const handleCompleteAndNext = async () => {
    if (!selectedVisit) return;
    const success = await handleCompleteVisit();
    if (!success) return;
    const nextInQueue = waitingQueue.find((v: Visit) => v.status === 'in_queue');
    if (nextInQueue) {
      await handleAcceptPatient(nextInQueue);
    }
  };

  // Lab order mutations
  const createLabOrder = useMutation({
    mutationFn: async () => {
      const pId = contextPatientId;
      if (!pId) throw new Error('Patient record is not loaded. Reopen the visit and try again.');
      if (selectedTests.length === 0) throw new Error('Select at least one test.');
      const orderData: any = {
        patientId: pId,
        orderType: 'lab',
        tests: selectedTests.map((t) => ({
          testId: t._id,
          testCode: t.code,
          testName: t.name,
          price: t.price,
        })),
        priority: 'routine',
      };
      if (selectedVisit) {
        orderData.visitId = selectedVisit._id || selectedVisit.id;
      }
      return await ordersAPI.create(orderData);
    },
    onSuccess: () => {
      toast.success('Lab order created. Patient should pay at reception.');
      setLabOrderModalOpen(false);
      setSelectedTests([]);
      setEditingOrder(null);
      if (selectedVisit) {
        setSelectedVisit((prev) => (prev ? { ...prev, status: 'awaiting_lab' } : prev));
      }
      queryClient.invalidateQueries({ queryKey: ['visits'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to create lab order';
      toast.error(Array.isArray(msg) ? msg.join(', ') : msg);
    },
  });

  const updateLabOrder = useMutation({
    mutationFn: async () => {
      if (!editingOrder) throw new Error('No lab order selected to edit.');
      if (selectedTests.length === 0) throw new Error('Select at least one test.');
      return await ordersAPI.update(editingOrder._id || editingOrder.id, {
        tests: selectedTests.map((t) => ({
          testId: t._id,
          testCode: t.code,
          testName: t.name,
          price: t.price,
        })),
        priority: editingOrder.priority,
      });
    },
    onSuccess: () => {
      toast.success('Lab order updated');
      setLabOrderModalOpen(false);
      setSelectedTests([]);
      setEditingOrder(null);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['visits'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to update lab order';
      toast.error(Array.isArray(msg) ? msg.join(', ') : msg);
    },
  });

  // RDT order mutation
  const createRdtOrder = useMutation({
    mutationFn: async () => {
      const pId = contextPatientId;
      if (!pId) throw new Error('Patient record is not loaded. Reopen the visit and try again.');
      const servicePrices = branch?.servicePrices || {};
      const rdtTests = DOCTOR_RDT_CATALOG
        .filter((item) => selectedRdts[item.key])
        .map((item) => ({
          testCode: item.testCode,
          testName: item.label,
          price: Number(servicePrices[item.priceField] ?? item.defaultPrice),
        }));
      if (rdtTests.length === 0) throw new Error('Select at least one rapid test.');

      const orderData: any = {
        patientId: pId,
        orderType: 'lab',
        tests: rdtTests,
        priority: 'routine',
      };
      if (selectedVisit) {
        orderData.visitId = selectedVisit._id || selectedVisit.id;
      }
      return await ordersAPI.create(orderData);
    },
    onSuccess: () => {
      toast.success('Bedside rapid test ordered. Patient pays at reception, then nurse records result.');
      setRdtModalOpen(false);
      setSelectedRdts({});
      queryClient.invalidateQueries({ queryKey: ['visits'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to create RDT order';
      toast.error(Array.isArray(msg) ? msg.join(', ') : msg);
    },
  });

  const handleFetchOrderLisResults = async (orderId: string) => {
    setLisActionPendingId(orderId);
    try {
      const res = await ordersAPI.fetchLisResults(orderId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['results'] }),
        queryClient.invalidateQueries({ queryKey: ['patient-chart'] }),
        queryClient.invalidateQueries({ queryKey: ['visits'] }),
      ]);
      const imported = Number(res?.imported ?? 0);
      toast.success(imported > 0 ? `Pulled ${imported} verified result(s) from LIS` : 'Checked LIS — no new verified results yet');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not pull results from LIS');
    } finally {
      setLisActionPendingId(null);
    }
  };

  const handleRetryOrderLisSync = async (orderId: string) => {
    setLisActionPendingId(orderId);
    try {
      await ordersAPI.syncToLis(orderId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['patient-chart'] }),
        queryClient.invalidateQueries({ queryKey: ['orders'] }),
      ]);
      toast.success('Order synced to external LIS');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'LIS sync retry failed');
    } finally {
      setLisActionPendingId(null);
    }
  };

  const handlePullAllVisitLisResults = async () => {
    setIsPullingAllLis(true);
    try {
      const syncedLabOrders = currentVisitOrders.filter(
        (o: any) => (o.orderType || o.order_type || 'lab') === 'lab' && o.lisSyncStatus === 'synced',
      );
      let importedTotal = 0;
      for (const order of syncedLabOrders) {
        const oid = order._id || order.id;
        if (!oid) continue;
        try {
          const res = await ordersAPI.fetchLisResults(oid);
          importedTotal += Number(res?.imported || 0);
        } catch {
          // continue refreshing other orders
        }
      }
      if (selectedVisit && labOrderId) {
        await queryClient.invalidateQueries({ queryKey: ['results', labOrderId] });
      }
      await queryClient.invalidateQueries({ queryKey: ['patient-chart'] });
      await queryClient.invalidateQueries({ queryKey: ['visits'] });
      if (syncedLabOrders.length > 0) {
        toast.success(importedTotal > 0 ? `Pulled ${importedTotal} result(s) from LIS` : 'Synced with LIS — results up to date');
      } else {
        toast.success('Refreshed encounter test results');
      }
    } finally {
      setIsPullingAllLis(false);
    }
  };

  // Prescription mutations
  const createPrescription = useMutation({
    mutationFn: async () => {
      const pId = contextPatientId;
      if (!pId) throw new Error('Patient record is not loaded. Reopen the visit and try again.');
      if (prescriptionItems.length === 0) throw new Error('Add at least one medicine.');

      const payload: any = {
        patientId: pId,
        items: prescriptionItems.map(({ unitPrice, sellMode, packSizes, baseUnit, computedQuantity, quantityTouched, isControlled, requiresPrescription, __cafProduct, isCafSourced, ...item }) => ({
          ...item,
          quantity: Math.max(1, Number(item.quantity || computedQuantity || computeMedicationQuantity(item, { baseUnit }) || 1)),
          instructions: item.instructions?.trim() || undefined,
          pharmacistNote: item.pharmacistNote?.trim() || undefined,
        })),
        totalAmount: 0,
      };
      if (selectedVisit) {
        payload.visitId = selectedVisit._id || selectedVisit.id;
      }
      return await prescriptionService.create(payload);
    },
    onSuccess: () => {
      toast.success('Prescription created. Patient should pay at reception.');
      setPrescriptionModalOpen(false);
      setPrescriptionItems([]);
      setEditingPrescription(null);
      if (selectedVisit) {
        setSelectedVisit((prev) => (prev ? { ...prev, status: 'awaiting_pharmacy' } : prev));
      }
      queryClient.invalidateQueries({ queryKey: ['visits'] });
      queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
      queryClient.invalidateQueries({ queryKey: ['patient-chart'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to create prescription';
      toast.error(Array.isArray(msg) ? msg.join(', ') : msg);
    },
  });

  const updatePrescription = useMutation({
    mutationFn: async () => {
      if (!editingPrescription) throw new Error('No prescription selected to edit.');
      if (prescriptionItems.length === 0) throw new Error('Add at least one medicine.');
      return await prescriptionService.update(editingPrescription._id, {
        items: prescriptionItems.map(({ unitPrice, sellMode, packSizes, baseUnit, computedQuantity, quantityTouched, isControlled, requiresPrescription, __cafProduct, isCafSourced, ...item }) => ({
          ...item,
          quantity: Math.max(1, Number(item.quantity || computedQuantity || computeMedicationQuantity(item, { baseUnit }) || 1)),
          instructions: item.instructions?.trim() || undefined,
          pharmacistNote: item.pharmacistNote?.trim() || undefined,
        })),
        totalAmount: 0,
      });
    },
    onSuccess: () => {
      toast.success('Prescription updated');
      setPrescriptionModalOpen(false);
      setPrescriptionItems([]);
      setEditingPrescription(null);
      queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to update prescription';
      toast.error(Array.isArray(msg) ? msg.join(', ') : msg);
    },
  });

  // Admission mutation
  const createAdmission = useMutation({
    mutationFn: async () => {
      if (!selectedVisit) throw new Error('No visit selected.');
      if (!contextPatientId) throw new Error('Patient record is not loaded. Reopen the visit and try again.');
      return admissionsAPI.create({
        patientId: contextPatientId,
        visitId: selectedVisit._id || selectedVisit.id,
        doctorId: user?.doctorId || profile?.id,
        wardType: admitForm.wardType,
        bedNumber: admitForm.bedNumber || undefined,
        admissionReason: admitForm.admissionReason,
        diagnosis: admitForm.diagnosis || undefined,
        notes: admitForm.notes || undefined,
      });
    },
    onSuccess: () => {
      toast.success('Patient admitted');
      setAdmitOpen(false);
      setAdmitForm({ wardType: 'general', bedNumber: '', admissionReason: '', diagnosis: '', notes: '' });
      queryClient.invalidateQueries({ queryKey: ['visits'] });
      setSelectedVisit(null);
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.message || err?.message || 'Failed to admit patient';
      toast.error(Array.isArray(msg) ? msg.join(', ') : msg);
    },
  });

  // Medication prescription item helpers
  const buildPrescriptionItem = (med: MedicationLike, pharmacistNote = ''): PrescriptionModalItem => {
    const regimen = buildSmartRegimen(med);
    const computedQuantity = computeMedicationQuantity(regimen, med);
    return {
      medicationId: med._id,
      medicationName: med.name,
      strengthPerDose: regimen.strengthPerDose,
      dosesPerDay: regimen.dosesPerDay,
      durationDays: regimen.durationDays,
      quantity: computedQuantity,
      computedQuantity,
      quantityTouched: false,
      route: regimen.route,
      unitPrice: getMedicationPrice(med),
      sellMode: (med as any).sellMode,
      packSizes: med.packSizes,
      baseUnit: getMedicationBaseUnit(med),
      isControlled: med.isControlled,
      requiresPrescription: med.requiresPrescription,
      __cafProduct: !!(med as any).isCafSourced || !!(med as any).__cafProduct,
      isCafSourced: !!(med as any).isCafSourced || !!(med as any).__cafProduct,
      instructions: '',
      pharmacistNote,
    };
  };

  const addMedicationToPrescription = (med: any) => {
    const allergies: string[] = contextPatient?.allergies || [];
    const medText = `${med.name} ${med.genericName || ''}`.toLowerCase();
    const matchedAllergy = allergies.find((a) => {
      const allergen = a.toLowerCase().trim();
      if (!allergen) return false;
      if (medText.includes(allergen)) return true;
      const allergyRoots: Record<string, string[]> = {
        penicillin: ['amoxicillin', 'ampicillin', 'penicillin', 'augmentin'],
        sulfa: ['sulfamethoxazole', 'trimethoprim', 'bactrim', 'sulfa'],
        aspirin: ['aspirin', 'acetylsalicylic', 'asa'],
        nsaid: ['ibuprofen', 'diclofenac', 'naproxen', 'ketoprofen', 'nsaid'],
        'ace inhibitor': ['lisinopril', 'enalapril', 'ramipril', 'captopril'],
        'beta blocker': ['atenolol', 'metoprolol', 'propranolol', 'carvedilol'],
      };
      for (const [root, related] of Object.entries(allergyRoots)) {
        if (allergen.includes(root) && related.some((r) => medText.includes(r))) return true;
      }
      return false;
    });

    if (matchedAllergy) {
      setAllergyOverrideInfo({ med, allergy: matchedAllergy });
      setAllergyOverrideText('');
      setAllergyOverrideOpen(true);
      return;
    }

    setPrescriptionItems([...prescriptionItems, buildPrescriptionItem(med)]);
  };

  const addMedicationAfterAllergyCheck = useCallback((med: any) => {
    setPrescriptionItems([
      ...prescriptionItems,
      buildPrescriptionItem(
        med,
        `Allergy override approved by prescriber: patient allergic to ${allergyOverrideInfo?.allergy || 'a listed allergen'}; prescribed ${med?.name || 'this medicine'} anyway.`,
      ),
    ]);
  }, [prescriptionItems, allergyOverrideInfo]);

  const updatePrescriptionItemField = (index: number, field: string, value: any) => {
    const updated = [...prescriptionItems];
    const previous = { ...updated[index] };
    updated[index] = { ...updated[index], [field]: value };
    if (['strengthPerDose', 'dosesPerDay', 'durationDays', 'route'].includes(field)) {
      const nextComputedQuantity = computeMedicationQuantity(updated[index], {
        baseUnit: updated[index].baseUnit,
        isCafSourced: updated[index].isCafSourced,
        __cafProduct: updated[index].__cafProduct,
      });
      updated[index].computedQuantity = nextComputedQuantity;
      if (!previous.quantityTouched || Number(previous.quantity || 0) === Number(previous.computedQuantity || 0)) {
        updated[index].quantity = nextComputedQuantity;
        updated[index].quantityTouched = false;
      }
      const nextInstruction = buildSmartInstruction({
        strengthPerDose: updated[index].strengthPerDose,
        dosesPerDay: Number(updated[index].dosesPerDay || 1),
        durationDays: Number(updated[index].durationDays || 1),
        route: updated[index].route,
      });
      if (!previous.instructions) {
        updated[index].instructions = nextInstruction;
      }
    }
    if (field === 'quantity') {
      updated[index].quantity = Math.max(0, Number(value) || 0);
      updated[index].quantityTouched = Number(value) !== Number(updated[index].computedQuantity || 0);
    }
    setPrescriptionItems(updated);
  };

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const handleExitDoctorMode = async () => {
    const { error } = await exitDoctorMode();
    if (error) {
      toast.error(typeof error === 'string' ? error : 'Failed to exit doctor mode');
      return;
    }
    toast.success('Exited doctor mode');
    navigate('/admin');
  };

  // Opened from the new shell's "Open in classic view": select that visit once
  const requestedVisitId = searchParams.get('visit');
  const handledVisitParam = useRef<string | null>(null);
  useEffect(() => {
    if (!requestedVisitId || !dashboardData || handledVisitParam.current === requestedVisitId) return;
    handledVisitParam.current = requestedVisitId;
    const d: any = dashboardData;
    const fromDashboard = [
      d.activePatients, d.waitingQueue, d.resultsReady, d.awaitingLabPayment, d.awaitingResults,
      d.awaitingPharmacy, d.awaitingDispensing, d.awaitingDoctorReview, d.admittedPatients, d.incomingReferrals,
    ].flatMap((list: any) => (Array.isArray(list) ? list : [])).find((v: any) => (v?._id || v?.id) === requestedVisitId);
    const clearParam = () => {
      const next = new URLSearchParams(searchParams);
      next.delete('visit');
      setSearchParams(next, { replace: true });
    };
    const open = (visit: Visit) => {
      setSearchedPatient(null);
      setSelectedVisit(visit);
      setActiveTab(visit.status === 'results_ready' ? 'lab-results' : 'soap');
      clearParam();
    };
    if (fromDashboard) {
      open(fromDashboard as Visit);
      return;
    }
    visitsAPI
      .getById(requestedVisitId)
      .then((visit: Visit) => (visit ? open(visit) : clearParam()))
      .catch(() => {
        toast.error('Could not open that visit in the classic view');
        clearParam();
      });
  }, [requestedVisitId, dashboardData, searchParams, setSearchParams]);

  // Dashboard queue buckets
  const stats = dashboardData?.todayStats || { seen: 0, waiting: 0, completed: 0 };
  const waitingQueue = dashboardData?.waitingQueue || [];
  const activePatients = dashboardData?.activePatients || [];
  const resultsReady = dashboardData?.resultsReady || [];
  const incomingReferrals = dashboardData?.incomingReferrals || [];

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background p-4 md:p-6" aria-busy="true" aria-label="Loading doctor workbench">
        <div className="mx-auto max-w-7xl space-y-5">
          <Skeleton className="h-14 w-full rounded-lg" />
          <div className="grid gap-4 md:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <Skeleton key={idx} className="h-24 rounded-lg" />
            ))}
          </div>
          <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
            <Skeleton className="h-[540px] rounded-lg" />
            <Skeleton className="h-[540px] rounded-lg" />
          </div>
        </div>
      </div>
    );
  }

  if (dashboardError) {
    return (
      <div className="min-h-screen bg-background p-4 md:p-6">
        <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center rounded-lg border bg-card p-8 text-center">
          <AlertTriangle className="mb-4 h-8 w-8 text-warning" />
          <h1 className="text-lg font-semibold">Doctor workbench could not load</h1>
          <p className="mt-2 text-sm text-muted-foreground">Check your connection, then retry.</p>
          <Button className="mt-5" onClick={() => refetchDashboard()}>
            <RefreshCw className="mr-2 h-4 w-4" /> Retry
          </Button>
        </div>
      </div>
    );
  }

  const isPatientActive = Boolean(selectedVisit || searchedPatient);

  return (
    <div className="h-screen flex flex-col bg-background overflow-hidden select-none">
      {/* Top Command Bar */}
      <DoctorTopBar
        profile={profile}
        activePatients={activePatients}
        waitingQueue={waitingQueue}
        resultsReady={resultsReady}
        selectedVisitId={selectedVisit?._id}
        onSelectVisit={selectVisit}
        onAcceptVisit={acceptVisit}
        onSelectPatient={handleSelectSearchPatient}
        onAcceptNext={() => {
          if (waitingQueue.length > 0) acceptVisit(waitingQueue[0]);
        }}
        onOpenDashboard={() => guardNavigation(() => { setSelectedVisit(null); setSearchedPatient(null); }, 'dashboard')}
        onOpenResults={() => {
          if (resultsReady.length > 0) selectVisit(resultsReady[0], 'lab-results');
        }}
        onOpenAllPatients={() => {
          setAllPatientsOpen(true);
          setAllPatientsPage(1);
          setAllPatientsSearch('');
          setAllPatientsDaysBack(undefined);
        }}
        onLogout={handleLogout}
        acceptPending={acceptPatient.isPending}
        doctorMode={!!user?.doctorMode}
        onExitDoctorMode={user?.doctorMode ? handleExitDoctorMode : undefined}
      />

      {/* Main Workspace below TopBar */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden pt-[104px]">
        {!isPatientActive ? (
          /* Mode 1: Clinic Queue Hub */
          <DoctorQueueHub
            stats={stats}
            waitingQueue={waitingQueue}
            resultsReady={resultsReady}
            activePatients={activePatients}
            incomingReferrals={incomingReferrals}
            onSelectVisit={selectVisit}
            onAcceptVisit={acceptVisit}
            onAcceptNext={() => {
              if (waitingQueue.length > 0) acceptVisit(waitingQueue[0]);
            }}
            acceptPending={acceptPatient.isPending}
            onAcceptReferral={(visit) =>
              guardNavigation(async () => {
                try {
                  const accepted = (await acceptReferral.mutateAsync(visit._id || visit.id)) as Visit | undefined;
                  setSearchedPatient(null);
                  setSelectedVisit(accepted ? { ...visit, ...accepted, patientId: visit.patientId } : visit);
                  setActiveTab('soap');
                  toast.success(`Referral accepted: ${patientDisplayName(visit)}`);
                } catch {
                  // useAcceptReferral shows the backend message
                }
              }, 'dashboard')
            }
            acceptReferralPending={acceptReferral.isPending}
          />
        ) : (
          /* Mode 2: Active Consultation Workspace */
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* 1. Slim Clinical Ribbon */}
            <ClinicalRibbon
              patient={contextPatient}
              visit={selectedVisit}
              previousVisit={previousVisit}
              latestResult={latestLabResult}
              isReadOnly={isReadOnly}
              isChartReview={isChartReviewMode}
              isDirty={isDirty}
              vitals={{
                bloodPressure: vitalsForm.bloodPressure || selectedVisit?.bloodPressure,
                heartRate: vitalsForm.heartRate || selectedVisit?.heartRate,
                temperature: vitalsForm.temperature || selectedVisit?.temperature,
                oxygenSaturation: vitalsForm.oxygenSaturation || selectedVisit?.oxygenSaturation,
              }}
              onBackToQueue={() =>
                guardNavigation(() => { setSelectedVisit(null); setSearchedPatient(null); }, 'dashboard')
              }
              onOpenHistory={() => setActiveTab('timeline')}
              onOpenResults={() => setActiveTab('lab-results')}
            />

            {/* Patient-story workspace: narrative note + clinical companion */}
            <div className="flex-1 min-h-0 flex overflow-hidden">
              {/* Left Pane: Charting Canvas (SOAP, Results, Timeline) */}
              <main className="flex-1 min-h-0 flex flex-col overflow-hidden bg-card">
                <Tabs
                  value={activeTab}
                  onValueChange={(val) => guardNavigation(() => setActiveTab(val), 'tab', val)}
                  className="flex-1 min-h-0 flex flex-col"
                >
                  <div className="shrink-0 border-b px-5 md:px-7 bg-card flex items-center justify-between">
                    <TabsList className="h-11 bg-transparent p-0 gap-7">
                      <TabsTrigger
                        value="soap"
                        className="h-11 rounded-none border-b-2 border-transparent px-1 font-medium text-sm text-muted-foreground data-[state=active]:border-primary data-[state=active]:text-foreground data-[state=active]:bg-transparent shadow-none"
                      >
                        Today&apos;s Visit
                      </TabsTrigger>
                      <TabsTrigger
                        value="lab-results"
                        className="h-11 rounded-none border-b-2 border-transparent px-1 font-medium text-sm text-muted-foreground data-[state=active]:border-primary data-[state=active]:text-foreground data-[state=active]:bg-transparent shadow-none gap-1.5"
                      >
                        Lab Results
                        {displayedLabResults.length > 0 && (
                          <span className={cn(
                            "rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums",
                            abnormalLabResults.length > 0 ? "bg-critical/10 text-critical" : "bg-muted text-muted-foreground"
                          )}>
                            {displayedLabResults.length}
                          </span>
                        )}
                      </TabsTrigger>
                      <TabsTrigger
                        value="timeline"
                        className="h-11 rounded-none border-b-2 border-transparent px-1 font-medium text-sm text-muted-foreground data-[state=active]:border-primary data-[state=active]:text-foreground data-[state=active]:bg-transparent shadow-none"
                      >
                        Patient Story
                      </TabsTrigger>
                    </TabsList>
                  </div>

                  {/* Tab 1: Clinical SOAP Documentation */}
                  <TabsContent value="soap" className="m-0 flex-1 overflow-y-auto bg-card p-0">
                    <div className="mx-auto max-w-6xl">
                      <ClinicalNoteEditor
                        chiefComplaint={chiefComplaintForm}
                        onChiefComplaintChange={setChiefComplaintForm}
                        soapForm={soapForm}
                        onSoapFormChange={setSoapForm}
                        triageNote={selectedVisit?.triageNotes}
                        triagePriority={triageOverride || selectedVisit?.triagePriority}
                        visit={selectedVisit}
                        vitals={{
                          temperature: vitalsForm.temperature || selectedVisit?.temperature,
                          bloodPressure: vitalsForm.bloodPressure || selectedVisit?.bloodPressure,
                          heartRate: vitalsForm.heartRate || selectedVisit?.heartRate,
                          respiratoryRate: vitalsForm.respiratoryRate || selectedVisit?.respiratoryRate,
                          oxygenSaturation: vitalsForm.oxygenSaturation || selectedVisit?.oxygenSaturation,
                        }}
                        treatmentPlanCount={currentVisitPlans.length}
                        onSyncTreatmentPlan={() => {
                          const allItems = currentVisitPlans.flatMap((plan: any) => plan.items || []);
                          const summary = generatePlanSummary(allItems);
                          setSoapForm((previous) => ({
                            ...previous,
                            plan: previous.plan ? `${previous.plan}\n${summary}` : summary,
                          }));
                          toast.success('Treatment plan added to the clinical note');
                        }}
                        drawerCollapsed={drawerCollapsed}
                        onOpenContext={() => setDrawerCollapsed(false)}
                        onOpenLab={() => {
                          setEditingOrder(null);
                          setSelectedTests([]);
                          setLabOrderModalOpen(true);
                        }}
                        onOpenPrescribe={() => {
                          setEditingPrescription(null);
                          setPrescriptionItems([]);
                          setPrescriptionModalOpen(true);
                        }}
                        onOpenTreatmentPlan={() => setTreatmentPlanOpen(true)}
                        onSaveDraft={handleSaveVitalsAndSOAP}
                        onCompleteVisit={() => setConfirmCompleteOpen(true)}
                        savePending={updateVisit.isPending}
                        completePending={completeVisit.isPending}
                        canCloseEncounter={canCloseEncounter}
                        closureBlockers={closureBlockers}
                        disabled={isReadOnly || !canWriteConsultation}
                        chartReviewMode={isChartReviewMode}
                      />
                    </div>
                  </TabsContent>

                  {/* Tab 2: Lab Results */}
                  <TabsContent value="lab-results" className="m-0 flex-1 overflow-y-auto p-4 md:p-6 bg-background">
                    <div className="mx-auto max-w-4xl space-y-4">
                      <div className="rounded-lg border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h2 className="text-sm font-semibold text-foreground">Lab and bedside results</h2>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {displayedLabResults.length} verified result{displayedLabResults.length !== 1 ? 's' : ''} from the lab and bedside rapid tests.
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isPullingAllLis}
                          onClick={handlePullAllVisitLisResults}
                          className="h-8 text-xs gap-1.5"
                        >
                          <RefreshCw className={cn('h-3.5 w-3.5', isPullingAllLis && 'animate-spin')} />
                          {isPullingAllLis ? 'Fetching results…' : 'Fetch latest results'}
                        </Button>
                      </div>

                      {displayedLabResults.length === 0 ? (
                        <div className="rounded-lg border bg-card">
                          <EmptyState icon={FlaskConical} title="No lab results yet" description="Results for this encounter appear here once the lab releases them." />
                        </div>
                      ) : (
                        <div className="rounded-lg border bg-card overflow-hidden">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                <th className="py-2.5 px-4" aria-sort={labSortField === 'testName' ? (labSortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                                  <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => toggleLabSort('testName')}>
                                    Test Name
                                    {labSortField === 'testName' && <span aria-hidden="true">{labSortDir === 'asc' ? '▲' : '▼'}</span>}
                                  </button>
                                </th>
                                <th className="py-2.5 px-4" aria-sort={labSortField === 'value' ? (labSortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                                  <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => toggleLabSort('value')}>
                                    Result
                                    {labSortField === 'value' && <span aria-hidden="true">{labSortDir === 'asc' ? '▲' : '▼'}</span>}
                                  </button>
                                </th>
                                <th className="py-2.5 px-4">Reference range</th>
                                <th className="py-2.5 px-4" aria-sort={labSortField === 'flag' ? (labSortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                                  <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => toggleLabSort('flag')}>
                                    Flag
                                    {labSortField === 'flag' && <span aria-hidden="true">{labSortDir === 'asc' ? '▲' : '▼'}</span>}
                                  </button>
                                </th>
                                <th className="py-2.5 px-4">Resulted</th>
                                <th className="py-2.5 px-4 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {sortedLabResults.map((result) => {
                                const reviewed = reviewedResultIds.has(result._id);
                                return (
                                  <tr key={result._id} className="hover:bg-muted/40">
                                    <td className="py-3 px-4 font-medium text-foreground">{result.testName}</td>
                                    <td className="py-3 px-4 font-semibold tabular-nums text-foreground">
                                      {result.value} {result.unit || ''}
                                    </td>
                                    <td className="py-3 px-4 text-muted-foreground font-mono text-xs">
                                      {result.referenceRange || result.reference_range || '—'}
                                    </td>
                                    <td className="py-3 px-4">
                                      <Badge variant="outline" className={cn("text-xs px-1.5 py-0 capitalize font-medium", getResultRiskTone(result.flag))}>
                                        {getFlagLabel(result.flag)}
                                      </Badge>
                                    </td>
                                    <td className="py-3 px-4 text-muted-foreground text-xs tabular-nums">
                                      {formatClinicalDateTime(result.resulted_at || result.createdAt)}
                                    </td>
                                    <td className="py-3 px-4 text-right">
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant={reviewed ? 'outline' : 'default'}
                                        onClick={() =>
                                          setReviewedResultIds((prev) => {
                                            const next = new Set(prev);
                                            if (next.has(result._id)) next.delete(result._id);
                                            else next.add(result._id);
                                            return next;
                                          })
                                        }
                                        className="h-7 text-xs px-2.5"
                                      >
                                        {reviewed ? 'Reviewed' : 'Review'}
                                      </Button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </TabsContent>

                  {/* Tab 3: Timeline & Patient Chart */}
                  <TabsContent value="timeline" className="m-0 flex-1 overflow-y-auto">
                    {patientId ? (
                      <PatientTimeline
                        patientId={patientId}
                        patientChart={patientChart}
                        patientVisits={patientVisits}
                        patientOrders={patientOrders}
                        patientPrescriptions={patientPrescriptions}
                        chartLoading={chartLoading}
                        onNavigate={setActiveTab}
                      />
                    ) : (
                      <EmptyState title="No patient selected" description="Select a patient to view their clinical timeline." />
                    )}
                  </TabsContent>
                </Tabs>
              </main>

              {/* Right Pane: 30% Collapsible Visit Context Drawer */}
              <VisitContextDrawer
                collapsed={drawerCollapsed}
                onToggleCollapse={() => setDrawerCollapsed((c) => !c)}
                vitalsForm={vitalsForm}
                setVitalsForm={setVitalsForm}
                vitalsErrors={vitalsErrors}
                onSaveVitals={handleSaveVitalsAndSOAP}
                savingVitals={updateVisit.isPending}
                selectedVisit={selectedVisit}
                isReadOnly={isReadOnly}
                canWriteConsultation={canWriteConsultation}
                triageOverride={triageOverride}
                setTriageOverride={setTriageOverride}
                currentVisitOrders={currentVisitOrders}
                currentVisitPlans={currentVisitPlans}
                currentVisitPrescriptions={currentVisitPrescriptions}
                latestResult={latestLabResult}
                onOpenResults={() => setActiveTab('lab-results')}
                onFetchLisResults={handleFetchOrderLisResults}
                onRetryLisSync={handleRetryOrderLisSync}
                lisActionPendingId={lisActionPendingId}
                onOpenPrescribe={() => {
                  setEditingPrescription(null);
                  setPrescriptionItems([]);
                  setPrescriptionModalOpen(true);
                }}
                onOpenRdt={() => {
                  setSelectedRdts({});
                  setRdtModalOpen(true);
                }}
                onOpenLab={() => {
                  setEditingOrder(null);
                  setSelectedTests([]);
                  setLabOrderModalOpen(true);
                }}
                onOpenTreatmentPlan={() => setTreatmentPlanOpen(true)}
                onOpenAdmit={() => setAdmitOpen(true)}
                onOpenRefer={() => setReferralOpen(true)}
              />
            </div>
          </div>
        )}
      </div>

      {/* Extracted Modals */}
      <DoctorLabOrderModal
        open={labOrderModalOpen}
        onOpenChange={(open) => {
          if (!open) { setEditingOrder(null); setSelectedTests([]); }
          setLabOrderModalOpen(open);
        }}
        editingOrder={editingOrder}
        tests={tests}
        testsLoading={testsLoading}
        testsError={testsError}
        testsLoadError={testsLoadError}
        selectedTests={selectedTests}
        onAddTest={(test) => {
          if (!selectedTests.find((t) => (t._id || t.code) === (test._id || test.code))) {
            setSelectedTests([...selectedTests, test]);
          }
        }}
        onRemoveTest={(testId) => setSelectedTests(selectedTests.filter((t) => (t._id || t.code) !== testId))}
        onCancel={() => { setLabOrderModalOpen(false); setEditingOrder(null); setSelectedTests([]); }}
        onSubmit={() => (editingOrder ? updateLabOrder.mutate() : createLabOrder.mutate())}
        isPending={editingOrder ? updateLabOrder.isPending : createLabOrder.isPending}
      />

      <DoctorRdtOrderModal
        open={rdtModalOpen}
        onOpenChange={setRdtModalOpen}
        selectedRdts={selectedRdts}
        onToggleRdt={(key, checked) => setSelectedRdts((prev) => ({ ...prev, [key]: checked }))}
        servicePrices={branch?.servicePrices}
        onCancel={() => setRdtModalOpen(false)}
        onSubmit={() => createRdtOrder.mutate()}
        isPending={createRdtOrder.isPending}
      />

      <DoctorPrescriptionModal
        open={prescriptionModalOpen}
        onOpenChange={(open) => {
          if (!open) { setEditingPrescription(null); setPrescriptionItems([]); }
          setPrescriptionModalOpen(open);
        }}
        editingPrescription={editingPrescription}
        patientName={patientDisplayName(selectedVisit || ({ patientId: contextPatient } as Visit))}
        patientId={contextPatient?.patientId}
        allergies={contextPatient?.allergies || []}
        medications={medications}
        medicationsLoading={medicationsLoading}
        prescriptionItems={prescriptionItems}
        onSelectMedication={(med) => addMedicationToPrescription(med)}
        onUpdateItem={updatePrescriptionItemField}
        onRemoveItem={(idx) => setPrescriptionItems(prescriptionItems.filter((_, i) => i !== idx))}
        onCancel={() => { setPrescriptionModalOpen(false); setEditingPrescription(null); setPrescriptionItems([]); }}
        onSubmit={() => (editingPrescription ? updatePrescription.mutate() : createPrescription.mutate())}
        isPending={editingPrescription ? updatePrescription.isPending : createPrescription.isPending}
      />

      <DoctorReferralModal
        open={referralOpen}
        onOpenChange={setReferralOpen}
        specialists={specialists}
        referralForm={referralForm}
        setReferralForm={setReferralForm}
        onCancel={() => setReferralOpen(false)}
        onSubmit={async () => {
          if (!selectedVisit) return;
          try {
            await referToSpecialist.mutateAsync({ visitId: selectedVisit._id || selectedVisit.id || '', data: referralForm });
            toast.success('Patient referred to specialist');
            setReferralOpen(false);
            setReferralForm({ specialistId: '', reason: '', notes: '' });
            setSelectedVisit(null);
          } catch {}
        }}
        isPending={referToSpecialist.isPending}
      />

      <DoctorAdmissionModal
        open={admitOpen}
        onOpenChange={setAdmitOpen}
        admitForm={admitForm}
        setAdmitForm={setAdmitForm}
        onCancel={() => setAdmitOpen(false)}
        onSubmit={() => createAdmission.mutate()}
        isPending={createAdmission.isPending}
      />

      <DoctorAllPatientsModal
        open={allPatientsOpen}
        onOpenChange={setAllPatientsOpen}
        doctorPatientsTotal={doctorPatientsQuery.data?.total || 0}
        doctorPatientsQuery={doctorPatientsQuery}
        allPatientsSearch={allPatientsSearch}
        setAllPatientsSearch={setAllPatientsSearch}
        allPatientsDaysBack={allPatientsDaysBack}
        setAllPatientsDaysBack={setAllPatientsDaysBack}
        allPatientsPage={allPatientsPage}
        setAllPatientsPage={setAllPatientsPage}
        onSelectPatient={async (p) => {
          try {
            const visits: any[] = await visitsAPI.getByPatient(p._id);
            if (visits && visits.length > 0) {
              const last = visits.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
              guardNavigation(() => {
                setSearchedPatient(null);
                setSelectedVisit(last);
                setActiveTab('timeline');
                setAllPatientsOpen(false);
              }, 'select', { visit: last, tab: 'timeline' });
            } else {
              toast.info(`${p.firstName} has no visits on file`);
            }
          } catch {
            toast.error('Failed to load patient visits');
          }
        }}
        selectedPatientId={contextPatientId}
      />

      {/* Treatment Plan Builder Dialog */}
      <Dialog open={treatmentPlanOpen} onOpenChange={setTreatmentPlanOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
          <DialogHeader className="shrink-0 border-b px-6 pb-3 pt-4">
            <DialogTitle>Create Treatment Plan</DialogTitle>
            <DialogDescription>Build a plan of drugs, IVs, labs, and procedures for this encounter.</DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto py-4 px-6">
            <TreatmentPlanBuilder
              preselectedVisitId={selectedVisit?._id || selectedVisit?.id}
              preselectedPatientId={contextPatientId}
              preselectedPatientName={patientDisplayName(selectedVisit || ({ patientId: contextPatient } as Visit))}
              preselectedPatientCode={typeof contextPatient === 'object' ? contextPatient?.patientId : undefined}
              onPlanCreated={(plan) => {
                setTreatmentPlanOpen(false);
                queryClient.invalidateQueries({ queryKey: ['visits'] });
                queryClient.invalidateQueries({ queryKey: ['treatment-plans'] });
                if (plan?.items && plan.items.length > 0) {
                  const summary = generatePlanSummary(plan.items, plan.notes);
                  setSoapForm((prev) => ({
                    ...prev,
                    plan: prev.plan ? prev.plan + '\n' + summary : summary,
                  }));
                  toast.success('Plan summary added to SOAP notes');
                }
              }}
              inline
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* Complete Visit Alert Dialog */}
      <AlertDialog open={confirmCompleteOpen} onOpenChange={setConfirmCompleteOpen}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Complete this visit?</AlertDialogTitle>
            <AlertDialogDescription>
              This will close the encounter for <span className="font-semibold text-foreground">{patientDisplayName(selectedVisit)}</span> and advance to the next waiting patient. SOAP notes will be signed and locked.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {closureBlockers.length > 0 && (
            <div className="rounded-md border border-warning/30 bg-warning/10 p-2 text-xs text-warning">
              {closureBlockers.length === 1 ? closureBlockers[0] : `${closureBlockers.length} blocker(s) remain`}
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={completeVisit.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={completeVisit.isPending || !canCloseEncounter}
              onClick={(e) => {
                e.preventDefault();
                setConfirmCompleteOpen(false);
                handleCompleteAndNext();
              }}
            >
              {completeVisit.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle className="w-4 h-4 mr-2" />}
              Complete & Next
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Discard Changes Dialog */}
      <Dialog open={discardConfirmOpen} onOpenChange={setDiscardConfirmOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-warning" />
              Unsaved Changes
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            You have unsaved changes to SOAP notes or vitals. What would you like to do?
          </p>
          <DialogFooter className="flex-row gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => { setDiscardConfirmOpen(false); setPendingNavigation(null); }}>
              Stay
            </Button>
            <Button variant="outline" className="text-critical hover:text-critical" onClick={confirmDiscardAndProceed}>
              Discard & Switch
            </Button>
            <Button onClick={saveAndProceed} disabled={updateVisit.isPending}>
              {updateVisit.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save & Switch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Allergy Override Dialog */}
      <Dialog
        open={allergyOverrideOpen}
        onOpenChange={(open) => {
          setAllergyOverrideOpen(open);
          if (!open) { setAllergyOverrideInfo(null); setAllergyOverrideText(''); }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-critical">
              <AlertTriangle className="w-5 h-5" />
              Allergy Alert
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-lg border border-critical/30 bg-critical/10 p-4">
              <p className="text-sm text-foreground">
                Patient is allergic to <span className="font-semibold text-critical">{allergyOverrideInfo?.allergy}</span>.
              </p>
              <p className="text-sm text-foreground mt-1">
                <span className="font-semibold">{allergyOverrideInfo?.med?.name}</span> may contain or relate to this allergen.
              </p>
            </div>
            <p className="text-xs text-muted-foreground">
              Type <span className="font-mono font-semibold">PROCEED</span> to override this alert and prescribe anyway.
            </p>
            <Input
              value={allergyOverrideText}
              onChange={(e) => setAllergyOverrideText(e.target.value)}
              placeholder="Type PROCEED to override"
              className={cn("font-mono", allergyOverrideText === 'PROCEED' ? "border-success" : allergyOverrideText.length > 0 && "border-critical")}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => { setAllergyOverrideOpen(false); setAllergyOverrideInfo(null); setAllergyOverrideText(''); }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={allergyOverrideText !== 'PROCEED' || !allergyOverrideInfo}
              onClick={() => {
                if (allergyOverrideInfo) {
                  addMedicationAfterAllergyCheck(allergyOverrideInfo.med);
                }
                setAllergyOverrideOpen(false);
                setAllergyOverrideInfo(null);
                setAllergyOverrideText('');
              }}
            >
              Override & Prescribe
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
