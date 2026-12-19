import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { prescriptionService } from '@/services/prescriptionService';
import { soapNoteService } from '@/services/soapNoteService';
import {
  useAdmission,
  useFluidBalance,
  useRecordVitals,
  useRecordMedication,
  useRecordFluid,
  useAddNursingNote,
  useAddShiftHandover,
  useAddCarePlanItem,
  useResolveCarePlanItem,
  useReportIncident,
  useTransferAdmission,
  useDischargeAdmission,
  useStartOxygenTherapy,
  useStopOxygenTherapy,
} from '@/hooks/useAdmissions';
import { useMyServicePrices } from '@/hooks/useServicePrices';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, StatTile } from '@/components/dashboard/DashboardKit';
import { PatientBanner } from '@/components/clinical/PatientBanner';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { VitalsTrends } from '@/components/doctor/VitalsTrends';
import { apiErrorMessage, apiErrorStatus } from '@/lib/apiError';
import { useAuth } from '@/context/AuthContext';
import { admissionLocation, patientName } from '@/components/nurse/nurseUtils';

import {
  Activity, Pill, Droplet, FileText, ClipboardList, AlertTriangle,
  LogOut, ArrowRightLeft, Heart, Plus, Loader2, Save,
  CheckCircle, Stethoscope, Handshake, Printer,
  Wind, Square,
} from 'lucide-react';

/** "awaiting_payment" -> "Awaiting payment" */
const toSentence = (value: unknown) => {
  const text = String(value ?? '').replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

interface Props {
  admissionId: string;
  onClose?: () => void;
  onDischarged?: () => void;
}

type TabKey = 'overview' | 'clinical' | 'vitals' | 'meds' | 'fluids' | 'notes' | 'handover' | 'care-plan' | 'incidents';

export function AdmissionWorkspace({ admissionId, onClose, onDischarged }: Props) {
  const { data: admission, isLoading } = useAdmission(admissionId);
  // Rolling last-24-hour balance is the clinical figure; the since-admission total is secondary.
  const { data: fluidBalance } = useFluidBalance(admissionId, 24);
  const { data: fluidBalanceAll } = useFluidBalance(admissionId);

  const recordVitals = useRecordVitals(admissionId);
  const recordMedication = useRecordMedication(admissionId);
  const recordFluid = useRecordFluid(admissionId);
  const addNote = useAddNursingNote(admissionId);
  const addHandover = useAddShiftHandover(admissionId);
  const addCarePlan = useAddCarePlanItem(admissionId);
  const resolveCarePlan = useResolveCarePlanItem(admissionId);
  const reportIncident = useReportIncident(admissionId);
  const transfer = useTransferAdmission(admissionId);
  const discharge = useDischargeAdmission(admissionId);
  const startOxygen = useStartOxygenTherapy(admissionId);
  const stopOxygen = useStopOxygenTherapy(admissionId);
  const { data: servicePrices = [] } = useMyServicePrices();

  const [tab, setTab] = useState<TabKey>('overview');

  // Modal states
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const [medsOpen, setMedsOpen] = useState(false);
  const [fluidOpen, setFluidOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [carePlanOpen, setCarePlanOpen] = useState(false);
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [dischargeOpen, setDischargeOpen] = useState(false);
  const [oxygenOpen, setOxygenOpen] = useState(false);

  // Forms
  const [vitalsForm, setVitalsForm] = useState({
    temperature: '', bloodPressure: '', heartRate: '', respiratoryRate: '',
    oxygenSaturation: '', painScale: '', bloodGlucose: '', consciousnessLevel: '', notes: '',
  });
  const [medForm, setMedForm] = useState({
    medicationName: '', dosage: '', route: 'PO', prescriptionId: '', medicationId: '', refused: false, refusalReason: '', notes: '',
    itemIndex: null as number | null,
  });
  // A prescribed dose the server blocked as too early / course complete, and the nurse's reason to give anyway.
  const [medBlocked, setMedBlocked] = useState<string | null>(null);
  const [medOverrideReason, setMedOverrideReason] = useState('');
  const [medSubmitting, setMedSubmitting] = useState(false);
  const queryClient = useQueryClient();
  // The discharge endpoint is limited to admin / doctor / specialist; nurses prepare, a doctor discharges.
  const { hasRole } = useAuth();
  const canDischarge = hasRole('admin') || hasRole('doctor') || hasRole('specialist');
  const [fluidForm, setFluidForm] = useState({
    direction: 'intake' as 'intake' | 'output',
    fluidType: '', volumeMl: '', route: '', notes: '',
  });
  const [noteForm, setNoteForm] = useState({ subjective: '', objective: '', assessment: '', plan: '', narrative: '' });
  const [handoverForm, setHandoverForm] = useState({
    shift: 'morning',
    conditionSummary: '',
    latestVitalsSummary: '',
    pendingLabs: '',
    medicationsDue: '',
    fluidBalanceConcern: '',
    risksAndAllergies: '',
    tasksForNextShift: '',
    receivingNurse: '',
    notes: '',
  });
  const [carePlanForm, setCarePlanForm] = useState({
    problem: '', goal: '', interventions: '', evaluation: '',
  });
  const [incidentForm, setIncidentForm] = useState({
    incidentType: 'fall', description: '', severity: 'minor', actionTaken: '',
  });
  const [transferForm, setTransferForm] = useState({ wardType: '', bedNumber: '', notes: '' });
  const [dischargeForm, setDischargeForm] = useState({ dischargeDiagnosis: '', dischargeInstructions: '', dischargeNotes: '' });
  // No pre-filled flow, hours or days: the nurse enters what was prescribed. Days are an optional
  // estimate; the bill is worked out from the real start and stop times.
  const emptyOxygenForm = { litersPerMinute: '', hoursPerDay: '24', days: '', notes: '' };
  const [oxygenForm, setOxygenForm] = useState(emptyOxygenForm);
  const patientId = admission?.patientId?._id;
  const visitId = admission?.visitId;
  const oxygenHourlyRate = Array.isArray(servicePrices)
    ? Number(servicePrices.find((price: any) => price.code === 'oxygen_hour')?.amount || 200)
    : 200;

  const { data: patientPrescriptions = [] } = useQuery({
    queryKey: ['prescriptions', 'patient', patientId],
    queryFn: () => prescriptionService.findByPatient(patientId),
    enabled: !!patientId,
    staleTime: 30 * 1000,
  });

  // Fetch SOAP notes directly by visitId as a safety net.
  // The admission object already includes clinicalNotes from the backend,
  // but if the doctor wrote notes after the admission was loaded, this
  // separate query ensures the nurse always sees the latest notes.
  const { data: visitSoapNotes = [] } = useQuery({
    queryKey: ['soap-notes', 'visit', visitId],
    queryFn: () => soapNoteService.findByVisit(visitId!),
    enabled: !!visitId,
    staleTime: 15 * 1000,
    refetchInterval: 30 * 1000,
  });

  // Also fetch by patient for any notes not linked to this visit
  const { data: patientSoapNotes = [] } = useQuery({
    queryKey: ['soap-notes', 'patient', patientId],
    queryFn: () => soapNoteService.findByPatient(patientId!),
    enabled: !!patientId,
    staleTime: 15 * 1000,
    refetchInterval: 30 * 1000,
  });

  if (isLoading || !admission) {
    return (
      <div className="space-y-4 rounded-lg border bg-card p-4" aria-busy="true" aria-label="Loading admission">
        <div className="flex items-center gap-3">
          <Skeleton className="h-11 w-11 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-32" />
          </div>
        </div>
        <Skeleton className="h-10 w-full" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      </div>
    );
  }

  const patient = admission.patientId;
  const vitalsLog = admission.vitalsLog || [];
  const medsLog = admission.medicationLog || [];
  const fluidsLog = admission.fluidBalance || [];
  const nursingNotes = admission.nursingNotes || [];

  // Merge clinical notes from three sources and deduplicate by _id:
  // 1. admission.clinicalNotes — fetched server-side when admission was loaded
  // 2. visitSoapNotes — direct query by visitId (catches notes added after load)
  // 3. patientSoapNotes — all notes for this patient (catches ward round notes)
  const allNotesMap = new Map<string, any>();
  for (const n of [...(admission.clinicalNotes || []), ...visitSoapNotes, ...patientSoapNotes]) {
    if (n?._id) allNotesMap.set(n._id.toString(), n);
  }
  const clinicalNotes = Array.from(allNotesMap.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const carePlan = admission.carePlan || [];
  const incidents = admission.incidents || [];
  const shiftHandovers = admission.shiftHandovers || [];

  // Helpers
  const latestVitals = vitalsLog[vitalsLog.length - 1];
  const activeCarePlanItems = carePlan.filter((c: any) => c.status === 'active');
  // Only prescriptions the pharmacy has dispensed (or that are already being given) can be charted against.
  // Limit to this admission: prescriptions on the admission's visit, or written after the
  // patient was admitted (ward round) — never an older outpatient course.
  const refId = (v: any) => (v && typeof v === 'object' ? v._id ?? v : v)?.toString?.() ?? '';
  const admissionVisitId = refId(admission.visitId);
  const admittedAtMs = admission.admittedAt ? new Date(admission.admittedAt).getTime() : 0;
  const belongsToThisAdmission = (rx: any) => {
    if (admissionVisitId && refId(rx.visitId) === admissionVisitId) return true;
    return !!rx.createdAt && admittedAtMs > 0 && new Date(rx.createdAt).getTime() >= admittedAtMs;
  };
  const prescribedMedicationItems = patientPrescriptions
    .filter((rx: any) => rx.status === 'dispensed' || rx.status === 'administering')
    .filter(belongsToThisAdmission)
    .flatMap((rx: any) => (rx.items || []).map((item: any, itemIndex: number) => ({ ...item, itemIndex, prescriptionId: rx._id, prescriptionNumber: rx.prescriptionNumber })));

  const fmtTime = (d: string | Date) => {
    if (!d) return '—';
    const date = new Date(d);
    return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  // Submit handlers
  const submitVitals = async () => {
    try {
      await recordVitals.mutateAsync({
        temperature: vitalsForm.temperature ? parseFloat(vitalsForm.temperature) : undefined,
        bloodPressure: vitalsForm.bloodPressure || undefined,
        heartRate: vitalsForm.heartRate ? parseInt(vitalsForm.heartRate) : undefined,
        respiratoryRate: vitalsForm.respiratoryRate ? parseInt(vitalsForm.respiratoryRate) : undefined,
        oxygenSaturation: vitalsForm.oxygenSaturation ? parseInt(vitalsForm.oxygenSaturation) : undefined,
        painScale: vitalsForm.painScale ? parseInt(vitalsForm.painScale) : undefined,
        bloodGlucose: vitalsForm.bloodGlucose ? parseFloat(vitalsForm.bloodGlucose) : undefined,
        consciousnessLevel: vitalsForm.consciousnessLevel || undefined,
        notes: vitalsForm.notes || undefined,
      });
      toast.success('Vitals recorded');
      setVitalsOpen(false);
      setVitalsForm({ temperature: '', bloodPressure: '', heartRate: '', respiratoryRate: '', oxygenSaturation: '', painScale: '', bloodGlucose: '', consciousnessLevel: '', notes: '' });
    } catch (e) { toast.error(apiErrorMessage(e, 'Failed to record vitals')); }
  };

  const resetMedForm = () => {
    setMedForm({ medicationName: '', dosage: '', route: 'PO', prescriptionId: '', medicationId: '', refused: false, refusalReason: '', notes: '', itemIndex: null });
    setMedBlocked(null);
    setMedOverrideReason('');
  };

  const submitMed = async (withOverride = false) => {
    if (medForm.refused && !medForm.refusalReason.trim()) {
      toast.error('Write why the medicine was not given');
      return;
    }
    if (withOverride && !medOverrideReason.trim()) {
      toast.error('Write why this dose is being given now');
      return;
    }
    setMedSubmitting(true);
    try {
      if (medForm.prescriptionId && medForm.itemIndex !== null) {
        // Prescribed dose: chart it on the prescription MAR so the due list, dose count and
        // double-dose guard stay correct. The server also writes it to this admission's log.
        await prescriptionService.administer(medForm.prescriptionId, {
          medicationName: medForm.medicationName,
          itemIndex: medForm.itemIndex,
          dosage: medForm.dosage,
          route: medForm.route,
          given: !medForm.refused,
          refused: medForm.refused,
          refusalReason: medForm.refused ? medForm.refusalReason.trim() : undefined,
          notes: medForm.notes || undefined,
          override: withOverride || undefined,
          overrideReason: withOverride ? medOverrideReason.trim() : undefined,
        });
        queryClient.invalidateQueries({ queryKey: ['admissions'] });
        queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
      } else {
        const { itemIndex: _itemIndex, ...unprescribed } = medForm;
        await recordMedication.mutateAsync(unprescribed);
      }
      toast.success(medForm.refused ? 'Refusal recorded' : withOverride ? 'Dose recorded with your reason' : 'Medication administered');
      setMedsOpen(false);
      resetMedForm();
    } catch (e) {
      if (medForm.prescriptionId && apiErrorStatus(e) === 409 && !medForm.refused && !withOverride) {
        setMedBlocked(apiErrorMessage(e, 'This dose looks too early.'));
      } else {
        toast.error(apiErrorMessage(e, 'Failed to record administration'));
      }
    } finally {
      setMedSubmitting(false);
    }
  };

  const submitFluid = async () => {
    try {
      await recordFluid.mutateAsync({
        direction: fluidForm.direction,
        fluidType: fluidForm.fluidType,
        volumeMl: parseInt(fluidForm.volumeMl),
        route: fluidForm.route || undefined,
        notes: fluidForm.notes || undefined,
      });
      toast.success('Fluid entry recorded');
      setFluidOpen(false);
      setFluidForm({ direction: fluidForm.direction, fluidType: '', volumeMl: '', route: '', notes: '' });
    } catch (e) { toast.error(apiErrorMessage(e, 'Failed to record fluid')); }
  };

  const submitNote = async () => {
    try {
      await addNote.mutateAsync(noteForm);
      toast.success('Nursing note saved');
      setNoteOpen(false);
      setNoteForm({ subjective: '', objective: '', assessment: '', plan: '', narrative: '' });
    } catch (e) { toast.error(apiErrorMessage(e, 'Failed to save note')); }
  };

  const submitHandover = async () => {
    try {
      await addHandover.mutateAsync(handoverForm);
      toast.success('Shift handover saved');
      setHandoverOpen(false);
      setHandoverForm({
        shift: handoverForm.shift,
        conditionSummary: '',
        latestVitalsSummary: '',
        pendingLabs: '',
        medicationsDue: '',
        fluidBalanceConcern: '',
        risksAndAllergies: '',
        tasksForNextShift: '',
        receivingNurse: '',
        notes: '',
      });
    } catch (e) { toast.error(apiErrorMessage(e, 'Failed to save handover')); }
  };

  const submitCarePlan = async () => {
    try {
      await addCarePlan.mutateAsync({
        problem: carePlanForm.problem,
        goal: carePlanForm.goal || undefined,
        interventions: carePlanForm.interventions.split('\n').map(s => s.trim()).filter(Boolean),
        evaluation: carePlanForm.evaluation || undefined,
      });
      toast.success('Care plan item added');
      setCarePlanOpen(false);
      setCarePlanForm({ problem: '', goal: '', interventions: '', evaluation: '' });
    } catch (e) { toast.error(apiErrorMessage(e, 'Failed to add care plan')); }
  };

  const submitIncident = async () => {
    try {
      await reportIncident.mutateAsync(incidentForm);
      toast.success('Incident reported');
      setIncidentOpen(false);
      setIncidentForm({ incidentType: 'fall', description: '', severity: 'minor', actionTaken: '' });
    } catch (e) { toast.error(apiErrorMessage(e, 'Failed to report incident')); }
  };

  const submitTransfer = async () => {
    try {
      await transfer.mutateAsync({
        wardType: transferForm.wardType || undefined,
        bedNumber: transferForm.bedNumber || undefined,
        notes: transferForm.notes || undefined,
      });
      toast.success('Patient transferred');
      setTransferOpen(false);
    } catch (e) { toast.error(apiErrorMessage(e, 'Failed to transfer')); }
  };

  const submitDischarge = async () => {
    try {
      await discharge.mutateAsync(dischargeForm);
      toast.success('Patient discharged');
      setDischargeOpen(false);
      onDischarged?.();
    } catch (e) { toast.error(apiErrorMessage(e, 'Failed to discharge')); }
  };

  const submitOxygen = async () => {
    try {
      const plannedDays = Number(oxygenForm.days);
      await startOxygen.mutateAsync({
        litersPerMinute: Number(oxygenForm.litersPerMinute),
        hoursPerDay: Number(oxygenForm.hoursPerDay),
        days: plannedDays > 0 ? plannedDays : undefined,
        notes: oxygenForm.notes || undefined,
      });
      toast.success(`Oxygen therapy started. It is billed at Le ${oxygenHourlyRate.toLocaleString()} an hour from now until it is stopped.`);
      setOxygenOpen(false);
      setOxygenForm(emptyOxygenForm);
    } catch (e) { toast.error(apiErrorMessage(e, 'Failed to start oxygen therapy')); }
  };

  const handleStopOxygen = async (index: number) => {
    try {
      await stopOxygen.mutateAsync(index);
      toast.success('Oxygen therapy stopped');
    } catch (e) { toast.error(apiErrorMessage(e, 'Failed to stop oxygen therapy')); }
  };

  const oxygenTherapies = admission?.oxygenTherapy || [];
  const activeOxygen = oxygenTherapies.filter((t: any) => t.status === 'active');
  // Same rule as the server: started hours actually on oxygen (scaled by hours a day) x rate.
  // Running therapies accrue to now; stopped ones use the cost fixed when they were stopped.
  const oxygenRunningHours = (t: any) => {
    const start = t.startedAt ? new Date(t.startedAt).getTime() : Date.now();
    const elapsed = Math.max(0, (Date.now() - start) / 3_600_000);
    const perDay = Math.min(24, Math.max(0, Number(t.hoursPerDay) || 24));
    return { elapsed, billed: Math.ceil(elapsed * (perDay / 24)) };
  };
  const oxygenCost = (t: any) =>
    t.status === 'active' ? oxygenRunningHours(t).billed * Number(t.ratePerHour || oxygenHourlyRate) : Number(t.totalCost || 0);
  const totalOxygenCost = oxygenTherapies.reduce((sum: number, t: any) => sum + oxygenCost(t), 0);
  const oxygenFlow = Number(oxygenForm.litersPerMinute);
  const oxygenHoursPerDay = Number(oxygenForm.hoursPerDay);
  const oxygenDays = oxygenForm.days === '' ? null : Number(oxygenForm.days);
  const oxygenFormValid = oxygenFlow > 0 && oxygenHoursPerDay > 0 && oxygenHoursPerDay <= 24 && (oxygenDays === null || oxygenDays > 0);

  const allAllergies = [...(admission.allergies || []), ...(patient?.allergies || [])].filter((v: string, i: number, a: string[]) => v && a.indexOf(v) === i);
  const netMl = fluidBalance?.netMl ?? 0;
  const netAllMl = fluidBalanceAll?.netMl ?? 0;
  const tabTrigger = 'h-10 shrink-0 gap-1.5 rounded-none border-b-2 border-transparent px-3 text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none';
  const headRow = 'bg-muted/50 hover:bg-muted/50';
  const head = 'h-9 whitespace-nowrap text-xs font-medium text-muted-foreground';

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      {/* Header: patient banner */}
      <PatientBanner
        patient={{ ...patient, allergies: allAllergies }}
        showJourney={false}
        coverage={
          <span className="tabular-nums">
            {admission.admissionNumber} · <span className="capitalize">{admission.wardType}</span>
            {admission.bedNumber ? ` · Bed ${admission.bedNumber}` : ''}
          </span>
        }
        actions={
          <>
            <Button variant="outline" className="h-10" onClick={() => setTransferOpen(true)}>
              <ArrowRightLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Transfer
            </Button>
            {canDischarge && (
              <Button variant="outline" className="h-10" onClick={() => setDischargeOpen(true)}>
                <LogOut className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Discharge
              </Button>
            )}
            {onClose && (
              <Button variant="ghost" className="h-10" onClick={onClose}>Close</Button>
            )}
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-4 py-2 text-sm text-muted-foreground md:px-5">
        <span className="tabular-nums">Admitted {fmtTime(admission.admittedAt)}</span>
        {admission.codeStatus && admission.codeStatus !== 'full_code' && (
          <Badge variant="critical">
            Code status: {String(admission.codeStatus).replace(/_/g, ' ').length <= 4
              ? String(admission.codeStatus).toUpperCase()
              : String(admission.codeStatus).replace(/_/g, ' ')}
          </Badge>
        )}
        {admission.precautions?.length > 0 && (
          <span className="inline-flex items-center gap-1 font-medium text-warning">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            Precautions: {admission.precautions.join(', ')}
          </span>
        )}
      </div>

      {/* Tabs */}
      <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
        <div className="overflow-x-auto border-b px-2 md:px-3">
          <TabsList className="h-auto min-w-max flex-nowrap justify-start gap-0 rounded-none bg-transparent p-0">
            <TabsTrigger value="overview" className={tabTrigger}>
              <Activity className="h-4 w-4" aria-hidden="true" />Overview
            </TabsTrigger>
            <TabsTrigger value="vitals" className={tabTrigger}>
              <Heart className="h-4 w-4" aria-hidden="true" />Vitals
              {vitalsLog.length > 0 && <TabCount n={vitalsLog.length} />}
            </TabsTrigger>
            <TabsTrigger value="clinical" className={tabTrigger}>
              <Stethoscope className="h-4 w-4" aria-hidden="true" />Clinical notes
              {clinicalNotes.length > 0 && <TabCount n={clinicalNotes.length} />}
            </TabsTrigger>
            <TabsTrigger value="meds" className={tabTrigger}>
              <Pill className="h-4 w-4" aria-hidden="true" />Medicines
              {medsLog.length > 0 && <TabCount n={medsLog.length} />}
            </TabsTrigger>
            <TabsTrigger value="fluids" className={tabTrigger}>
              <Droplet className="h-4 w-4" aria-hidden="true" />Fluids
            </TabsTrigger>
            <TabsTrigger value="notes" className={tabTrigger}>
              <FileText className="h-4 w-4" aria-hidden="true" />Nursing notes
              {nursingNotes.length > 0 && <TabCount n={nursingNotes.length} />}
            </TabsTrigger>
            <TabsTrigger value="handover" className={tabTrigger}>
              <Handshake className="h-4 w-4" aria-hidden="true" />Handover
              {shiftHandovers.length > 0 && <TabCount n={shiftHandovers.length} />}
            </TabsTrigger>
            <TabsTrigger value="care-plan" className={tabTrigger}>
              <ClipboardList className="h-4 w-4" aria-hidden="true" />Care plan
              {activeCarePlanItems.length > 0 && <TabCount n={activeCarePlanItems.length} />}
            </TabsTrigger>
            <TabsTrigger value="incidents" className={tabTrigger}>
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />Incidents
              {incidents.length > 0 && <TabCount n={incidents.length} tone="warning" />}
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ---------- Overview ---------- */}
        <TabsContent value="overview" className="mt-0 space-y-4 p-4 md:p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="rounded-md border p-4">
              <p className="text-xs font-medium text-muted-foreground">Reason for admission</p>
              <p className="mt-1 text-sm font-medium">{admission.admissionReason}</p>
              {admission.diagnosis && (
                <>
                  <p className="mt-3 text-xs font-medium text-muted-foreground">Diagnosis</p>
                  <p className="mt-1 text-sm">{admission.diagnosis}</p>
                </>
              )}
            </div>
            <div className="rounded-md border p-4">
              <p className="text-xs font-medium text-muted-foreground">Latest vitals</p>
              {latestVitals ? (
                <div className="mt-2 space-y-1 text-sm tabular-nums">
                  {latestVitals.temperature != null && <div>Temp <span className="font-medium">{latestVitals.temperature}°C</span></div>}
                  {latestVitals.bloodPressure && <div>BP <span className="font-medium">{latestVitals.bloodPressure}</span></div>}
                  {latestVitals.heartRate != null && <div>HR <span className="font-medium">{latestVitals.heartRate} bpm</span></div>}
                  {latestVitals.oxygenSaturation != null && <div>SpO2 <span className="font-medium">{latestVitals.oxygenSaturation}%</span></div>}
                  <p className="mt-1 text-xs text-muted-foreground">{fmtTime(latestVitals.recordedAt)}</p>
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">No vitals recorded</p>
              )}
            </div>
            <div className="rounded-md border p-4">
              <p className="text-xs font-medium text-muted-foreground">Fluid balance (last 24 h)</p>
              {fluidBalance ? (
                <div className="mt-2 space-y-1 text-sm tabular-nums">
                  <div className="flex justify-between"><span>Intake</span><span className="font-medium">+{fluidBalance.totalIntakeMl} mL</span></div>
                  <div className="flex justify-between"><span>Output</span><span className="font-medium">-{fluidBalance.totalOutputMl} mL</span></div>
                  <Separator className="my-1" />
                  <div className="flex justify-between">
                    <span>Net</span>
                    <span className="font-semibold">{netMl >= 0 ? '+' : ''}{fluidBalance.netMl} mL</span>
                  </div>
                  {fluidBalanceAll && (
                    <p className="pt-1 text-xs text-muted-foreground">
                      Since admission: net {netAllMl >= 0 ? '+' : ''}{fluidBalanceAll.netMl} mL
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">No entries</p>
              )}
            </div>
          </div>

          {/* Quick actions */}
          <div className="flex flex-wrap gap-2">
            <Button className="h-10" onClick={() => setVitalsOpen(true)}><Heart className="mr-1.5 h-4 w-4" aria-hidden="true" />Record vitals</Button>
            <Button className="h-10" variant="outline" onClick={() => setMedsOpen(true)}><Pill className="mr-1.5 h-4 w-4" aria-hidden="true" />Give medicine</Button>
            <Button className="h-10" variant="outline" onClick={() => setFluidOpen(true)}><Droplet className="mr-1.5 h-4 w-4" aria-hidden="true" />Record fluid</Button>
            <Button className="h-10" variant="outline" onClick={() => setNoteOpen(true)}><FileText className="mr-1.5 h-4 w-4" aria-hidden="true" />Add note</Button>
            <Button className="h-10" variant="outline" onClick={() => setHandoverOpen(true)}><Handshake className="mr-1.5 h-4 w-4" aria-hidden="true" />Hand over</Button>
            <Button className="h-10" variant="outline" onClick={() => setCarePlanOpen(true)}><ClipboardList className="mr-1.5 h-4 w-4" aria-hidden="true" />Add care plan</Button>
            <Button className="h-10" variant="outline" onClick={() => setIncidentOpen(true)}><AlertTriangle className="mr-1.5 h-4 w-4" aria-hidden="true" />Report incident</Button>
            <Button className="h-10" variant="outline" onClick={() => setOxygenOpen(true)}><Wind className="mr-1.5 h-4 w-4" aria-hidden="true" />Start oxygen</Button>
          </div>

          {/* Oxygen therapy summary */}
          {oxygenTherapies.length > 0 && (
            <div className="rounded-md border">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <Wind className="h-4 w-4 text-muted-foreground" aria-hidden="true" />Oxygen therapy
                  {activeOxygen.length > 0 && <Badge variant="info" className="tabular-nums">{activeOxygen.length} active</Badge>}
                </p>
                <span className="text-sm font-medium tabular-nums">Total Le {totalOxygenCost.toLocaleString()}</span>
              </div>
              <div>
                {oxygenTherapies.map((t: any, i: number) => (
                  <div key={i} className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-sm last:border-b-0">
                    <div className="tabular-nums">
                      <span className="font-medium">{t.litersPerMinute} L/min</span>
                      <span className="mx-1.5 text-muted-foreground">·</span>
                      <span>
                        {t.hoursPerDay} h a day
                        {t.status === 'active'
                          ? ` · running ${oxygenRunningHours(t).elapsed.toFixed(1)} h since ${fmtTime(t.startedAt)}`
                          : ` · ${fmtTime(t.startedAt)} to ${fmtTime(t.stoppedAt)}`}
                      </span>
                      <span className="mx-1.5 text-muted-foreground">·</span>
                      <span className="font-medium">Le {oxygenCost(t).toLocaleString()}{t.status === 'active' ? ' so far' : ''}</span>
                      {t.status === 'stopped' && <Badge variant="neutral" className="ml-2">Stopped</Badge>}
                    </div>
                    {t.status === 'active' && (
                      <Button variant="outline" className="h-10 text-critical hover:text-critical" onClick={() => handleStopOxygen(i)}>
                        <Square className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />Stop oxygen
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {totalOxygenCost > 0 && (
            <div className="rounded-md border bg-muted/30 p-4">
              <p className="mb-2 text-sm font-semibold">Charges</p>
              <div className="space-y-1 text-sm tabular-nums">
                {oxygenTherapies.filter((t: any) => t.status === 'active').length > 0 && (
                  <div className="flex justify-between">
                    <span>Oxygen therapy ({oxygenTherapies.filter((t: any) => t.status === 'active').length} active)</span>
                    <span className="font-medium">Le {oxygenTherapies.filter((t: any) => t.status === 'active').reduce((s: number, t: any) => s + oxygenCost(t), 0).toLocaleString()} so far</span>
                  </div>
                )}
                {oxygenTherapies.filter((t: any) => t.status !== 'active').length > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Oxygen therapy (completed or stopped)</span>
                    <span>Le {oxygenTherapies.filter((t: any) => t.status !== 'active').reduce((s: number, t: any) => s + (t.totalCost || 0), 0).toLocaleString()}</span>
                  </div>
                )}
                <div className="mt-1 flex justify-between border-t pt-1 font-semibold">
                  <span>Total oxygen cost</span>
                  <span>Le {totalOxygenCost.toLocaleString()}</span>
                </div>
              </div>
              <p className="mt-2 text-xs text-muted-foreground tabular-nums">Billed at reception on discharge for the hours actually given. Oxygen still running is stopped and billed at discharge. Rate: Le {oxygenHourlyRate.toLocaleString()} an hour.</p>
            </div>
          )}

          {activeCarePlanItems.length > 0 && (
            <div className="rounded-md border p-4">
              <p className="mb-2 text-sm font-semibold">Active care plan</p>
              <ul className="space-y-2">
                {activeCarePlanItems.slice(0, 3).map((item: any, i: number) => (
                  <li key={i} className="text-sm">
                    <span className="font-medium">{item.problem}</span>
                    {item.goal && <span className="text-muted-foreground"> · Goal: {item.goal}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </TabsContent>

        {/* ---------- Clinical Notes Timeline ---------- */}
        <TabsContent value="clinical" className="mt-0 space-y-4 p-4 md:p-5">
          <TabHeading title="Doctor and nurse notes" description="Consultation, ward round and nursing notes for this admission." />
          {clinicalNotes.length === 0 ? (
            <EmptyState icon={Stethoscope} title="No clinical notes yet" description="Notes the doctor or nurses save for this admission appear here." />
          ) : (
            <ScrollArea className="max-h-[500px]">
              <div className="space-y-3 pr-2">
                {clinicalNotes.map((note: any) => (
                  <div key={note._id} className="rounded-md border p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="neutral">{toSentence(note.noteType)}</Badge>
                        <p className="text-xs text-muted-foreground">
                          {note.doctorId?.fullName || note.nurseId?.fullName || note.nurseId?.fullName || 'Clinical staff'}
                        </p>
                      </div>
                      <p className="text-xs tabular-nums text-muted-foreground">{fmtTime(note.createdAt)}</p>
                    </div>
                    <div className="space-y-2 text-sm">
                      {note.chiefComplaint && <SoapLine label="S">{note.chiefComplaint}</SoapLine>}
                      {note.historyPresentIllness && note.historyPresentIllness !== note.chiefComplaint && (
                        <SoapLine label="History">{note.historyPresentIllness}</SoapLine>
                      )}
                      {note.physicalExamination && <SoapLine label="O">{note.physicalExamination}</SoapLine>}
                      {note.diagnosis && <SoapLine label="A">{note.diagnosis}</SoapLine>}
                      {note.treatmentPlan && <SoapLine label="P">{note.treatmentPlan}</SoapLine>}
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </TabsContent>

        {/* ---------- Vitals ---------- */}
        <TabsContent value="vitals" className="mt-0 space-y-4 p-4 md:p-5">
          <TabHeading
            title="Vital signs"
            action={
              <Button className="h-10" onClick={() => setVitalsOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />Record vitals
              </Button>
            }
          />
          {vitalsLog.length > 0 && (
            <VitalsTrends vitalsHistory={vitalsLog.map((v: any) => ({ ...v, date: v.recordedAt }))} />
          )}
          {vitalsLog.length === 0 ? (
            <EmptyState icon={Heart} title="No vitals recorded yet" description="Record the first set of observations for this admission." />
          ) : (
            <div className="overflow-hidden rounded-md border">
              <Table className="tabular-nums">
                <TableHeader>
                  <TableRow className={headRow}>
                    <TableHead className={head}>Time</TableHead>
                    <TableHead className={head}>Temp</TableHead>
                    <TableHead className={head}>BP</TableHead>
                    <TableHead className={head}>HR</TableHead>
                    <TableHead className={head}>RR</TableHead>
                    <TableHead className={head}>SpO2</TableHead>
                    <TableHead className={head}>Pain</TableHead>
                    <TableHead className={head}>Glucose</TableHead>
                    <TableHead className={head}>Alertness</TableHead>
                    <TableHead className={head}>By</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...vitalsLog].reverse().map((v: any, i: number) => (
                    <TableRow key={i}>
                      <TableCell className="whitespace-nowrap text-xs">{fmtTime(v.recordedAt)}</TableCell>
                      <TableCell>{v.temperature != null ? `${v.temperature}°` : '—'}</TableCell>
                      <TableCell className="whitespace-nowrap">{v.bloodPressure || '—'}</TableCell>
                      <TableCell>{v.heartRate ?? '—'}</TableCell>
                      <TableCell>{v.respiratoryRate ?? '—'}</TableCell>
                      <TableCell>{v.oxygenSaturation != null ? `${v.oxygenSaturation}%` : '—'}</TableCell>
                      <TableCell>{v.painScale ?? '—'}</TableCell>
                      <TableCell>{v.bloodGlucose ?? '—'}</TableCell>
                      <TableCell>{v.consciousnessLevel || '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{v.recordedBy?.fullName || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {/* ---------- Medication Administration Record ---------- */}
        <TabsContent value="meds" className="mt-0 space-y-4 p-4 md:p-5">
          <TabHeading
            title="Medicines given"
            action={
              <Button className="h-10" onClick={() => setMedsOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />Give medicine
              </Button>
            }
          />
          {medsLog.length === 0 ? (
            <EmptyState icon={Pill} title="No medicines given yet" description="Each dose you give or hold is recorded here." />
          ) : (
            <div className="overflow-hidden rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow className={headRow}>
                    <TableHead className={head}>Time</TableHead>
                    <TableHead className={head}>Medicine</TableHead>
                    <TableHead className={head}>Dose</TableHead>
                    <TableHead className={head}>Route</TableHead>
                    <TableHead className={head}>Status</TableHead>
                    <TableHead className={head}>Notes</TableHead>
                    <TableHead className={head}>By</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...medsLog].reverse().map((m: any, i: number) => (
                    <TableRow key={i}>
                      <TableCell className="whitespace-nowrap text-xs tabular-nums">{fmtTime(m.administeredAt)}</TableCell>
                      <TableCell className="font-medium">{m.medicationName}</TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">{m.dosage}</TableCell>
                      <TableCell><Badge variant="neutral">{m.route || '—'}</Badge></TableCell>
                      <TableCell>
                        {m.refused ? (
                          <Badge variant="warning">Refused</Badge>
                        ) : (
                          <Badge variant="success">Given</Badge>
                        )}
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-xs">
                        {m.refused ? m.refusalReason : m.notes || '—'}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{m.administeredBy?.fullName || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {/* ---------- Fluid Balance ---------- */}
        <TabsContent value="fluids" className="mt-0 space-y-4 p-4 md:p-5">
          <TabHeading
            title="Intake and output"
            action={
              <Button className="h-10" onClick={() => setFluidOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />Add entry
              </Button>
            }
          />

          {fluidBalance && (
            <div className="space-y-3">
              <p className="text-xs font-medium text-muted-foreground">Last 24 hours</p>
              <div className="grid grid-cols-3 gap-3">
                <StatTile label="Intake" value={`+${fluidBalance.totalIntakeMl} mL`} />
                <StatTile label="Output" value={`-${fluidBalance.totalOutputMl} mL`} />
                <StatTile label="Net balance" value={`${netMl >= 0 ? '+' : ''}${fluidBalance.netMl} mL`} />
              </div>
              {fluidBalanceAll && (
                <p className="text-xs tabular-nums text-muted-foreground">
                  Since admission: intake +{fluidBalanceAll.totalIntakeMl} mL · output -{fluidBalanceAll.totalOutputMl} mL · net {netAllMl >= 0 ? '+' : ''}{fluidBalanceAll.netMl} mL
                </p>
              )}
              {(() => {
                const max = Math.max(Number(fluidBalance.totalIntakeMl || 0), Number(fluidBalance.totalOutputMl || 0), 1);
                const intakePct = (Number(fluidBalance.totalIntakeMl || 0) / max) * 100;
                const outputPct = (Number(fluidBalance.totalOutputMl || 0) / max) * 100;
                return (
                  <div className="rounded-md border p-4">
                    <p className="mb-2 text-xs font-medium text-muted-foreground">Intake compared with output (last 24 h)</p>
                    <div className="space-y-2">
                      <div>
                        <div className="mb-0.5 flex justify-between text-xs tabular-nums">
                          <span>Intake</span><span>{fluidBalance.totalIntakeMl} mL</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded bg-muted">
                          <div className="h-full bg-primary" style={{ width: `${intakePct}%` }} />
                        </div>
                      </div>
                      <div>
                        <div className="mb-0.5 flex justify-between text-xs tabular-nums">
                          <span>Output</span><span>{fluidBalance.totalOutputMl} mL</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded bg-muted">
                          <div className="h-full bg-muted-foreground/60" style={{ width: `${outputPct}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {fluidsLog.length === 0 ? (
            <EmptyState icon={Droplet} title="No fluid entries yet" description="Record what goes in and what comes out." />
          ) : (
            <div className="overflow-hidden rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow className={headRow}>
                    <TableHead className={head}>Time</TableHead>
                    <TableHead className={head}>In or out</TableHead>
                    <TableHead className={head}>Fluid</TableHead>
                    <TableHead className={cn(head, 'text-right')}>Volume</TableHead>
                    <TableHead className={head}>Route</TableHead>
                    <TableHead className={head}>Notes</TableHead>
                    <TableHead className={head}>By</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...fluidsLog].reverse().map((f: any, i: number) => (
                    <TableRow key={i}>
                      <TableCell className="whitespace-nowrap text-xs tabular-nums">{fmtTime(f.recordedAt)}</TableCell>
                      <TableCell>
                        <Badge variant="neutral">{f.direction === 'intake' ? 'Intake' : 'Output'}</Badge>
                      </TableCell>
                      <TableCell>{f.fluidType}</TableCell>
                      <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                        {f.direction === 'intake' ? '+' : '-'}{f.volumeMl} mL
                      </TableCell>
                      <TableCell>{f.route || '—'}</TableCell>
                      <TableCell className="max-w-xs truncate text-xs">{f.notes || '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{f.recordedBy?.fullName || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {/* ---------- Nursing Notes (SOAP) ---------- */}
        <TabsContent value="notes" className="mt-0 space-y-4 p-4 md:p-5">
          <TabHeading
            title="Nursing notes"
            action={
              <Button className="h-10" onClick={() => setNoteOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />Add note
              </Button>
            }
          />
          {nursingNotes.length === 0 ? (
            <EmptyState icon={FileText} title="No nursing notes yet" description="Write a SOAP or narrative note for this patient." />
          ) : (
            <ScrollArea className="max-h-[500px]">
              <div className="space-y-3 pr-2">
                {[...nursingNotes].reverse().map((n: any, i: number) => (
                  <div key={i} className="rounded-md border p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs tabular-nums text-muted-foreground">{fmtTime(n.authoredAt)}</p>
                      <p className="text-xs font-medium">{n.authoredBy?.fullName || ''}</p>
                    </div>
                    {n.narrative ? (
                      <p className="whitespace-pre-line text-sm">{n.narrative}</p>
                    ) : (
                      <div className="space-y-2 text-sm">
                        {n.subjective && <SoapLine label="S">{n.subjective}</SoapLine>}
                        {n.objective && <SoapLine label="O">{n.objective}</SoapLine>}
                        {n.assessment && <SoapLine label="A">{n.assessment}</SoapLine>}
                        {n.plan && <SoapLine label="P">{n.plan}</SoapLine>}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </TabsContent>

        {/* ---------- Shift Handover ---------- */}
        <TabsContent value="handover" className="mt-0 space-y-4 p-4 md:p-5">
          <TabHeading
            title="Shift handover"
            description="Structured handover for the next nursing team."
            action={
              <>
                {shiftHandovers.length > 0 && (
                  <Button variant="outline" className="h-10" onClick={() => {
                    const printable = document.getElementById('handover-print-area');
                    if (!printable) return;
                    const win = window.open('', '_blank', 'width=800,height=900');
                    if (!win) return;
                    win.document.write(`<!doctype html><html><head><title>Handover - ${patientName(patient)} - ${admission?.admissionNumber}</title>
                      <style>
                        body{font-family:Arial,sans-serif;padding:24px;color:#000}
                        h1{font-size:18px;margin:0 0 4px 0}
                        h2{font-size:14px;margin:18px 0 4px 0;border-bottom:1px solid #ccc;padding-bottom:2px}
                        .meta{font-size:11px;color:#555;margin-bottom:12px}
                        .handover{border:1px solid #ddd;padding:12px;margin-bottom:12px;border-radius:4px;page-break-inside:avoid}
                        .label{font-weight:bold}
                        .row{margin:2px 0}
                        .badge{display:inline-block;padding:2px 6px;background:#eef;color:#225;border-radius:3px;font-size:10px;text-transform:uppercase}
                      </style></head><body>
                      <h1>Shift Handover Note</h1>
                      <div class="meta">${patientName(patient)} - ${admission?.admissionNumber} - ${admissionLocation(admission)} - Printed ${new Date().toLocaleString()}</div>
                      ${printable.innerHTML}
                      </body></html>`);
                    win.document.close();
                    win.focus();
                    setTimeout(() => { win.print(); }, 300);
                  }}>
                    <Printer className="mr-1.5 h-4 w-4" aria-hidden="true" />Print
                  </Button>
                )}
                <Button className="h-10" onClick={() => setHandoverOpen(true)}>
                  <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />Add handover
                </Button>
              </>
            }
          />
          <div id="handover-print-area">
            {shiftHandovers.length === 0 ? (
              <EmptyState icon={Handshake} title="No handovers recorded yet" description="Add a handover before the end of your shift." />
            ) : (
              <ScrollArea className="max-h-[500px]">
                <div className="space-y-3 pr-2">
                  {[...shiftHandovers].reverse().map((h: any, i: number) => (
                    <div key={i} className="rounded-md border p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="neutral" className="capitalize">{h.shift}</Badge>
                          <p className="text-xs text-muted-foreground">To: {h.receivingNurse || 'Next shift'}</p>
                        </div>
                        <p className="text-xs tabular-nums text-muted-foreground">{fmtTime(h.handedOverAt)}</p>
                      </div>
                      <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
                        {h.conditionSummary && <div><span className="font-medium">Condition:</span> {h.conditionSummary}</div>}
                        {h.latestVitalsSummary && <div><span className="font-medium">Vitals:</span> {h.latestVitalsSummary}</div>}
                        {h.pendingLabs && <div><span className="font-medium">Pending labs:</span> {h.pendingLabs}</div>}
                        {h.medicationsDue && <div><span className="font-medium">Medicines due:</span> {h.medicationsDue}</div>}
                        {h.fluidBalanceConcern && <div><span className="font-medium">Fluids:</span> {h.fluidBalanceConcern}</div>}
                        {h.risksAndAllergies && <div><span className="font-medium">Risks and allergies:</span> {h.risksAndAllergies}</div>}
                      </div>
                      {h.tasksForNextShift && <p className="mt-3 text-sm"><span className="font-medium">Tasks:</span> {h.tasksForNextShift}</p>}
                      {h.notes && <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{h.notes}</p>}
                      <p className="mt-3 text-xs text-muted-foreground">Handed over by {h.handedOverBy?.fullName || 'Nurse'}</p>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </div>
        </TabsContent>

        {/* ---------- Care Plan ---------- */}
        <TabsContent value="care-plan" className="mt-0 space-y-4 p-4 md:p-5">
          <TabHeading
            title="Nursing care plan"
            action={
              <Button className="h-10" onClick={() => setCarePlanOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />Add item
              </Button>
            }
          />
          {carePlan.length === 0 ? (
            <EmptyState icon={ClipboardList} title="No care plan items yet" description="Add a problem, a goal and the interventions to reach it." />
          ) : (
            <div className="space-y-3">
              {carePlan.map((item: any, i: number) => (
                <div key={i} className={cn(
                  'rounded-md border p-4',
                  item.status === 'resolved' && 'bg-muted/30',
                )}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className={cn('text-sm font-semibold', item.status === 'resolved' && 'text-muted-foreground')}>{item.problem}</p>
                        <Badge
                          variant={item.status === 'resolved' ? 'success' : 'info'}
                        >
                          {toSentence(item.status)}
                        </Badge>
                      </div>
                      {item.goal && <p className="mt-1 text-sm text-muted-foreground">Goal: {item.goal}</p>}
                      {item.interventions?.length > 0 && (
                        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
                          {item.interventions.map((intv: string, j: number) => (
                            <li key={j}>{intv}</li>
                          ))}
                        </ul>
                      )}
                      {item.evaluation && (
                        <p className="mt-2 text-sm text-muted-foreground">Evaluation: {item.evaluation}</p>
                      )}
                      <p className="mt-2 text-xs tabular-nums text-muted-foreground">
                        Added {fmtTime(item.createdAt)} by {item.createdBy?.fullName || '—'}
                      </p>
                    </div>
                    {item.status !== 'resolved' && (
                      <Button
                        variant="outline"
                        className="h-10 shrink-0"
                        onClick={async () => {
                          const evaluation = prompt('Evaluation (optional):') || undefined;
                          try {
                            await resolveCarePlan.mutateAsync({ index: i, evaluation });
                            toast.success('Item resolved');
                          } catch (e) { toast.error(apiErrorMessage(e, 'Could not resolve the item. Try again.')); }
                        }}
                      >
                        <CheckCircle className="mr-1.5 h-4 w-4" aria-hidden="true" />Resolve
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ---------- Incidents ---------- */}
        <TabsContent value="incidents" className="mt-0 space-y-4 p-4 md:p-5">
          <TabHeading
            title="Incident reports"
            action={
              <Button className="h-10" onClick={() => setIncidentOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />Report incident
              </Button>
            }
          />
          {incidents.length === 0 ? (
            <EmptyState icon={AlertTriangle} title="No incidents reported" description="Report falls, medication errors and other events here." />
          ) : (
            <div className="space-y-3">
              {[...incidents].reverse().map((inc: any, i: number) => (
                <div key={i} className={cn(
                  'rounded-md border border-l-4 p-4',
                  inc.severity === 'severe' && 'border-l-critical',
                  inc.severity === 'moderate' && 'border-l-warning',
                  inc.severity === 'minor' && 'border-l-info',
                )}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={inc.severity === 'severe' ? 'critical' : inc.severity === 'moderate' ? 'warning' : 'info'}
                      >
                        {toSentence(inc.severity)}
                      </Badge>
                      <span className="text-sm font-semibold">{toSentence(inc.incidentType)}</span>
                    </div>
                    <p className="text-xs tabular-nums text-muted-foreground">{fmtTime(inc.occurredAt)}</p>
                  </div>
                  <p className="text-sm">{inc.description}</p>
                  {inc.actionTaken && (
                    <p className="mt-2 text-sm text-muted-foreground">Action: {inc.actionTaken}</p>
                  )}
                  <p className="mt-2 text-xs text-muted-foreground">
                    Reported by {inc.reportedBy?.fullName || '—'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* ---------- Modals ---------- */}
      {/* Vitals */}
      <Dialog open={vitalsOpen} onOpenChange={setVitalsOpen}>
        <DialogContent className={cn(dialogFit, 'max-w-xl')}>
          <DialogHeader><DialogTitle>Record vital signs</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label className="text-xs">Temperature (°C)</Label><Input inputMode="decimal" value={vitalsForm.temperature} onChange={(e) => setVitalsForm({...vitalsForm, temperature: e.target.value})} placeholder="36.5" className="h-10 tabular-nums" /></div>
            <div className="space-y-1"><Label className="text-xs">Blood pressure</Label><Input value={vitalsForm.bloodPressure} onChange={(e) => setVitalsForm({...vitalsForm, bloodPressure: e.target.value})} placeholder="120/80" className="h-10 tabular-nums" /></div>
            <div className="space-y-1"><Label className="text-xs">Heart rate</Label><Input inputMode="numeric" value={vitalsForm.heartRate} onChange={(e) => setVitalsForm({...vitalsForm, heartRate: e.target.value})} placeholder="72" className="h-10 tabular-nums" /></div>
            <div className="space-y-1"><Label className="text-xs">Respiratory rate</Label><Input inputMode="numeric" value={vitalsForm.respiratoryRate} onChange={(e) => setVitalsForm({...vitalsForm, respiratoryRate: e.target.value})} placeholder="16" className="h-10 tabular-nums" /></div>
            <div className="space-y-1"><Label className="text-xs">SpO2 (%)</Label><Input inputMode="numeric" value={vitalsForm.oxygenSaturation} onChange={(e) => setVitalsForm({...vitalsForm, oxygenSaturation: e.target.value})} placeholder="98" className="h-10 tabular-nums" /></div>
            <div className="space-y-1"><Label className="text-xs">Pain (0 to 10)</Label><Input inputMode="numeric" value={vitalsForm.painScale} onChange={(e) => setVitalsForm({...vitalsForm, painScale: e.target.value})} placeholder="0" className="h-10 tabular-nums" /></div>
            <div className="space-y-1"><Label className="text-xs">Blood glucose (mmol/L, not mg/dL)</Label><Input inputMode="decimal" value={vitalsForm.bloodGlucose} onChange={(e) => setVitalsForm({...vitalsForm, bloodGlucose: e.target.value})} placeholder="5.5" className="h-10 tabular-nums" /></div>
            <div className="space-y-1">
              <Label className="text-xs">Alertness (AVPU)</Label>
              <Select value={vitalsForm.consciousnessLevel} onValueChange={(v) => setVitalsForm({...vitalsForm, consciousnessLevel: v})}>
                <SelectTrigger className="h-10"><SelectValue placeholder="Alert" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Alert">Alert</SelectItem>
                  <SelectItem value="Voice">Voice responsive</SelectItem>
                  <SelectItem value="Pain">Pain responsive</SelectItem>
                  <SelectItem value="Unresponsive">Unresponsive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1"><Label className="text-xs">Notes</Label><Textarea value={vitalsForm.notes} onChange={(e) => setVitalsForm({...vitalsForm, notes: e.target.value})} rows={2} /></div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-10" onClick={() => setVitalsOpen(false)}>Cancel</Button>
            <Button className="h-10" onClick={submitVitals} disabled={recordVitals.isPending}>
              {recordVitals.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="mr-2 h-4 w-4" aria-hidden="true" />}Record vitals
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Medications */}
      <Dialog open={medsOpen} onOpenChange={setMedsOpen}>
        <DialogContent className={cn(dialogFit, 'max-w-xl')}>
          <DialogHeader><DialogTitle>Give medicine</DialogTitle></DialogHeader>
          <div className="space-y-3">
            {prescribedMedicationItems.length > 0 && (
              <div>
                <Label>Choose from the prescription</Label>
                <div className="mt-2 max-h-40 divide-y overflow-y-auto rounded-md border">
                  {prescribedMedicationItems.map((item: any, index: number) => (
                    <button
                      key={`${item.prescriptionId}-${index}`}
                      type="button"
                      className="min-h-12 w-full px-3 py-2 text-left hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                      onClick={() => setMedForm({
                        ...medForm,
                        medicationName: item.medicationName,
                        dosage: item.dosage,
                        prescriptionId: item.prescriptionId,
                        itemIndex: item.itemIndex,
                        medicationId: typeof item.medicationId === 'object' ? item.medicationId?._id : item.medicationId || '',
                      })}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{item.medicationName}</p>
                          <p className="text-xs tabular-nums text-muted-foreground">{[item.dosage, item.frequency, item.duration].filter(Boolean).join(' · ')}</p>
                        </div>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{item.prescriptionNumber}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-1"><Label>Medicine</Label><Input className="h-10" value={medForm.medicationName} onChange={(e) => setMedForm({...medForm, medicationName: e.target.value, prescriptionId: '', itemIndex: null, medicationId: ''})} placeholder="e.g. Paracetamol 500mg" /></div>
            <p className="text-xs text-muted-foreground">
              {medForm.prescriptionId ? 'Charted on the prescription — it will no longer show as due.' : 'Not linked to a prescription (e.g. a one-off or stat dose).'}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Dose</Label><Input className="h-10 tabular-nums" value={medForm.dosage} onChange={(e) => setMedForm({...medForm, dosage: e.target.value})} placeholder="500mg" /></div>
              <div className="space-y-1">
                <Label>Route</Label>
                <Select value={medForm.route} onValueChange={(v) => setMedForm({...medForm, route: v})}>
                  <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PO">PO (oral)</SelectItem>
                    <SelectItem value="IV">IV</SelectItem>
                    <SelectItem value="IM">IM</SelectItem>
                    <SelectItem value="SC">SC</SelectItem>
                    <SelectItem value="PR">PR (rectal)</SelectItem>
                    <SelectItem value="topical">Topical</SelectItem>
                    <SelectItem value="inhalation">Inhalation</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <label htmlFor="refused" className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md border p-3 text-sm font-medium">
              <input type="checkbox" id="refused" className="h-4 w-4" checked={medForm.refused} onChange={(e) => setMedForm({...medForm, refused: e.target.checked})} />
              Patient refused or dose not given
            </label>
            {medForm.refused && (
              <div className="space-y-1"><Label>Reason not given (required)</Label><Input className="h-10" value={medForm.refusalReason} onChange={(e) => setMedForm({...medForm, refusalReason: e.target.value})} /></div>
            )}
            <div className="space-y-1"><Label>Notes</Label><Textarea value={medForm.notes} onChange={(e) => setMedForm({...medForm, notes: e.target.value})} rows={2} /></div>
            {medBlocked && (
              <div className="space-y-2 rounded-md border border-warning/40 bg-warning/10 p-3">
                <p className="text-sm font-medium">{medBlocked}</p>
                <Label htmlFor="ward-med-override">Reason for giving now *</Label>
                <Input id="ward-med-override" className="h-10" value={medOverrideReason} onChange={(e) => setMedOverrideReason(e.target.value)} />
                <Button type="button" variant="outline" size="sm" onClick={() => submitMed(true)} disabled={medSubmitting || !medOverrideReason.trim()}>
                  Give anyway, with this reason
                </Button>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-10" onClick={() => { setMedsOpen(false); resetMedForm(); }}>Cancel</Button>
            <Button className="h-10" onClick={() => submitMed()} disabled={medSubmitting || recordMedication.isPending || !medForm.medicationName || !medForm.dosage}>
              {medSubmitting || recordMedication.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Pill className="mr-2 h-4 w-4" aria-hidden="true" />}Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Fluid */}
      <Dialog open={fluidOpen} onOpenChange={setFluidOpen}>
        <DialogContent className={cn(dialogFit, 'max-w-md')}>
          <DialogHeader><DialogTitle>Record fluid</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>In or out</Label>
              <div className="mt-1 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Fluid direction">
                {(['intake', 'output'] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    role="radio"
                    aria-checked={fluidForm.direction === dir}
                    onClick={() => setFluidForm({...fluidForm, direction: dir})}
                    className={cn(
                      'h-10 rounded-md border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      fluidForm.direction === dir ? 'border-primary bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {dir === 'intake' ? 'Intake' : 'Output'}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1"><Label>Fluid type</Label><Input className="h-10" value={fluidForm.fluidType} onChange={(e) => setFluidForm({...fluidForm, fluidType: e.target.value})} placeholder={fluidForm.direction === 'intake' ? 'e.g. Normal saline IV, oral water' : 'e.g. urine, vomit'} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Volume (mL)</Label><Input className="h-10 tabular-nums" type="number" value={fluidForm.volumeMl} onChange={(e) => setFluidForm({...fluidForm, volumeMl: e.target.value})} placeholder="250" /></div>
              <div className="space-y-1"><Label>Route</Label><Input className="h-10" value={fluidForm.route} onChange={(e) => setFluidForm({...fluidForm, route: e.target.value})} placeholder="PO, IV, urinary" /></div>
            </div>
            <div className="space-y-1"><Label>Notes</Label><Textarea value={fluidForm.notes} onChange={(e) => setFluidForm({...fluidForm, notes: e.target.value})} rows={2} /></div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-10" onClick={() => setFluidOpen(false)}>Cancel</Button>
            <Button className="h-10" onClick={submitFluid} disabled={recordFluid.isPending || !fluidForm.fluidType || !fluidForm.volumeMl}>
              {recordFluid.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Droplet className="mr-2 h-4 w-4" aria-hidden="true" />}Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Nursing note */}
      <Dialog open={noteOpen} onOpenChange={setNoteOpen}>
        <DialogContent className={cn(dialogFit, 'max-w-2xl')}>
          <DialogHeader><DialogTitle>Nursing note</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Use SOAP or a narrative note. Either is saved.</p>
            <div className="space-y-1"><Label>S: Subjective</Label><Textarea value={noteForm.subjective} onChange={(e) => setNoteForm({...noteForm, subjective: e.target.value})} rows={2} placeholder="What the patient reports" /></div>
            <div className="space-y-1"><Label>O: Objective</Label><Textarea value={noteForm.objective} onChange={(e) => setNoteForm({...noteForm, objective: e.target.value})} rows={2} placeholder="What you see: findings, vitals trend, behaviour" /></div>
            <div className="space-y-1"><Label>A: Assessment</Label><Textarea value={noteForm.assessment} onChange={(e) => setNoteForm({...noteForm, assessment: e.target.value})} rows={2} placeholder="Your clinical judgement and priority" /></div>
            <div className="space-y-1"><Label>P: Plan</Label><Textarea value={noteForm.plan} onChange={(e) => setNoteForm({...noteForm, plan: e.target.value})} rows={2} placeholder="Interventions and monitoring" /></div>
            <Separator />
            <div className="space-y-1"><Label>Or a narrative note</Label><Textarea value={noteForm.narrative} onChange={(e) => setNoteForm({...noteForm, narrative: e.target.value})} rows={3} placeholder="Free text" /></div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-10" onClick={() => setNoteOpen(false)}>Cancel</Button>
            <Button className="h-10" onClick={submitNote} disabled={addNote.isPending}>
              {addNote.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="mr-2 h-4 w-4" aria-hidden="true" />}Save note
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Shift Handover */}
      <Dialog open={handoverOpen} onOpenChange={setHandoverOpen}>
        <DialogContent className={cn(dialogFit, 'max-w-2xl')}>
          <DialogHeader><DialogTitle>Shift handover</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Shift</Label>
                <Select value={handoverForm.shift} onValueChange={(v) => setHandoverForm({ ...handoverForm, shift: v })}>
                  <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="morning">Morning</SelectItem>
                    <SelectItem value="afternoon">Afternoon</SelectItem>
                    <SelectItem value="night">Night</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Receiving nurse or team</Label><Input className="h-10" value={handoverForm.receivingNurse} onChange={(e) => setHandoverForm({ ...handoverForm, receivingNurse: e.target.value })} placeholder="Next nurse or team" /></div>
            </div>
            <div className="space-y-1"><Label>Condition summary</Label><Textarea value={handoverForm.conditionSummary} onChange={(e) => setHandoverForm({ ...handoverForm, conditionSummary: e.target.value })} rows={2} placeholder="Current condition and response to treatment" /></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label>Latest vitals</Label><Textarea value={handoverForm.latestVitalsSummary} onChange={(e) => setHandoverForm({ ...handoverForm, latestVitalsSummary: e.target.value })} rows={2} /></div>
              <div className="space-y-1"><Label>Pending labs or results</Label><Textarea value={handoverForm.pendingLabs} onChange={(e) => setHandoverForm({ ...handoverForm, pendingLabs: e.target.value })} rows={2} /></div>
              <div className="space-y-1"><Label>Medicines due</Label><Textarea value={handoverForm.medicationsDue} onChange={(e) => setHandoverForm({ ...handoverForm, medicationsDue: e.target.value })} rows={2} /></div>
              <div className="space-y-1"><Label>Fluid balance concern</Label><Textarea value={handoverForm.fluidBalanceConcern} onChange={(e) => setHandoverForm({ ...handoverForm, fluidBalanceConcern: e.target.value })} rows={2} /></div>
            </div>
            <div className="space-y-1"><Label>Risks and allergies</Label><Textarea value={handoverForm.risksAndAllergies} onChange={(e) => setHandoverForm({ ...handoverForm, risksAndAllergies: e.target.value })} rows={2} placeholder="Falls risk, allergy, isolation, oxygen" /></div>
            <div className="space-y-1"><Label>Tasks for next shift</Label><Textarea value={handoverForm.tasksForNextShift} onChange={(e) => setHandoverForm({ ...handoverForm, tasksForNextShift: e.target.value })} rows={3} placeholder="What must be done or watched next" /></div>
            <div className="space-y-1"><Label>Other notes</Label><Textarea value={handoverForm.notes} onChange={(e) => setHandoverForm({ ...handoverForm, notes: e.target.value })} rows={2} /></div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-10" onClick={() => setHandoverOpen(false)}>Cancel</Button>
            <Button className="h-10" onClick={submitHandover} disabled={addHandover.isPending || !handoverForm.shift}>
              {addHandover.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Handshake className="mr-2 h-4 w-4" aria-hidden="true" />}Save handover
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Care plan */}
      <Dialog open={carePlanOpen} onOpenChange={setCarePlanOpen}>
        <DialogContent className={cn(dialogFit, 'max-w-xl')}>
          <DialogHeader><DialogTitle>Add care plan item</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Problem or nursing diagnosis (required)</Label><Input className="h-10" value={carePlanForm.problem} onChange={(e) => setCarePlanForm({...carePlanForm, problem: e.target.value})} placeholder="e.g. Risk of pressure ulcer" /></div>
            <div className="space-y-1"><Label>Goal</Label><Input className="h-10" value={carePlanForm.goal} onChange={(e) => setCarePlanForm({...carePlanForm, goal: e.target.value})} placeholder="e.g. Skin stays intact throughout admission" /></div>
            <div className="space-y-1"><Label>Interventions (one per line)</Label>
              <Textarea
                value={carePlanForm.interventions}
                onChange={(e) => setCarePlanForm({...carePlanForm, interventions: e.target.value})}
                rows={4}
                placeholder={'Turn patient every 2h\nInspect skin daily\nKeep linens dry'}
              /></div>
            <div className="space-y-1"><Label>Evaluation</Label><Input className="h-10" value={carePlanForm.evaluation} onChange={(e) => setCarePlanForm({...carePlanForm, evaluation: e.target.value})} placeholder="Optional" /></div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-10" onClick={() => setCarePlanOpen(false)}>Cancel</Button>
            <Button className="h-10" onClick={submitCarePlan} disabled={addCarePlan.isPending || !carePlanForm.problem}>
              {addCarePlan.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="mr-2 h-4 w-4" aria-hidden="true" />}Add item
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Incident */}
      <Dialog open={incidentOpen} onOpenChange={setIncidentOpen}>
        <DialogContent className={cn(dialogFit, 'max-w-xl')}>
          <DialogHeader><DialogTitle>Report incident</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Type</Label>
                <Select value={incidentForm.incidentType} onValueChange={(v) => setIncidentForm({...incidentForm, incidentType: v})}>
                  <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fall">Fall</SelectItem>
                    <SelectItem value="medication_error">Medication error</SelectItem>
                    <SelectItem value="pressure_ulcer">Pressure ulcer</SelectItem>
                    <SelectItem value="equipment_failure">Equipment failure</SelectItem>
                    <SelectItem value="aggression">Aggression</SelectItem>
                    <SelectItem value="elopement">Left without notice</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Severity</Label>
                <Select value={incidentForm.severity} onValueChange={(v) => setIncidentForm({...incidentForm, severity: v})}>
                  <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="minor">Minor</SelectItem>
                    <SelectItem value="moderate">Moderate</SelectItem>
                    <SelectItem value="severe">Severe</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1"><Label>What happened (required)</Label><Textarea value={incidentForm.description} onChange={(e) => setIncidentForm({...incidentForm, description: e.target.value})} rows={3} /></div>
            <div className="space-y-1"><Label>Action taken</Label><Textarea value={incidentForm.actionTaken} onChange={(e) => setIncidentForm({...incidentForm, actionTaken: e.target.value})} rows={2} placeholder="Who was told and what was done" /></div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-10" onClick={() => setIncidentOpen(false)}>Cancel</Button>
            <Button className="h-10" onClick={submitIncident} disabled={reportIncident.isPending || !incidentForm.description}>
              {reportIncident.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <AlertTriangle className="mr-2 h-4 w-4" aria-hidden="true" />}Report
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Transfer */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className={cn(dialogFit, 'max-w-md')}>
          <DialogHeader><DialogTitle>Transfer patient</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>New ward (optional)</Label>
              <Select value={transferForm.wardType} onValueChange={(v) => setTransferForm({...transferForm, wardType: v})}>
                <SelectTrigger className="h-10"><SelectValue placeholder="Keep current" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="general">General</SelectItem>
                  <SelectItem value="private">Private</SelectItem>
                  <SelectItem value="icu">ICU</SelectItem>
                  <SelectItem value="maternity">Maternity</SelectItem>
                  <SelectItem value="pediatric">Pediatric</SelectItem>
                  <SelectItem value="isolation">Isolation</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>New bed number</Label><Input className="h-10" value={transferForm.bedNumber} onChange={(e) => setTransferForm({...transferForm, bedNumber: e.target.value})} /></div>
            <div className="space-y-1"><Label>Reason and handover</Label><Textarea value={transferForm.notes} onChange={(e) => setTransferForm({...transferForm, notes: e.target.value})} rows={3} /></div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-10" onClick={() => setTransferOpen(false)}>Cancel</Button>
            <Button className="h-10" onClick={submitTransfer} disabled={transfer.isPending}>
              {transfer.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowRightLeft className="mr-2 h-4 w-4" aria-hidden="true" />}Transfer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Discharge */}
      <Dialog open={dischargeOpen} onOpenChange={setDischargeOpen}>
        <DialogContent className={cn(dialogFit, 'max-w-xl')}>
          <DialogHeader><DialogTitle>Discharge patient</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Discharge diagnosis</Label><Input className="h-10" value={dischargeForm.dischargeDiagnosis} onChange={(e) => setDischargeForm({...dischargeForm, dischargeDiagnosis: e.target.value})} /></div>
            <div className="space-y-1"><Label>Discharge instructions (for the patient)</Label><Textarea value={dischargeForm.dischargeInstructions} onChange={(e) => setDischargeForm({...dischargeForm, dischargeInstructions: e.target.value})} rows={4} placeholder="Medicines, follow-up, activity limits, warning signs" /></div>
            <div className="space-y-1"><Label>Internal notes</Label><Textarea value={dischargeForm.dischargeNotes} onChange={(e) => setDischargeForm({...dischargeForm, dischargeNotes: e.target.value})} rows={2} /></div>
            {totalOxygenCost > 0 && (
              <div className="rounded-md border border-warning/30 bg-warning/10 p-3">
                <p className="flex items-center gap-1.5 text-sm font-semibold tabular-nums text-warning">
                  <Wind className="h-4 w-4" aria-hidden="true" />Oxygen charges to bill: Le {totalOxygenCost.toLocaleString()}
                </p>
                <p className="mt-1 text-xs tabular-nums text-muted-foreground">Bill at reception on discharge. Oxygen rate: Le {oxygenHourlyRate.toLocaleString()} an hour.</p>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-10" onClick={() => setDischargeOpen(false)}>Cancel</Button>
            <Button variant="destructive" className="h-10" onClick={submitDischarge} disabled={discharge.isPending}>
              {discharge.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />}Discharge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Oxygen Therapy */}
      <Dialog open={oxygenOpen} onOpenChange={setOxygenOpen}>
        <DialogContent className={cn(dialogFit, 'max-w-md')}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wind className="h-5 w-5 text-muted-foreground" aria-hidden="true" />Start oxygen therapy
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="o2-flow">Flow (L/min)</Label>
                <Input id="o2-flow" className="h-10 tabular-nums" type="number" min="0.1" step="0.1" value={oxygenForm.litersPerMinute} onChange={(e) => setOxygenForm({...oxygenForm, litersPerMinute: e.target.value})} placeholder="As prescribed" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="o2-hours">Hours a day</Label>
                <Input id="o2-hours" className="h-10 tabular-nums" type="number" min="1" max="24" step="0.5" value={oxygenForm.hoursPerDay} onChange={(e) => setOxygenForm({...oxygenForm, hoursPerDay: e.target.value})} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="o2-days">Expected days (optional)</Label>
                <Input id="o2-days" className="h-10 tabular-nums" type="number" min="0.5" step="0.5" value={oxygenForm.days} onChange={(e) => setOxygenForm({...oxygenForm, days: e.target.value})} placeholder="Until stopped" />
              </div>
            </div>
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              <p className="tabular-nums">Rate: <span className="font-semibold">Le {oxygenHourlyRate.toLocaleString()} an hour</span></p>
              <p className="mt-1 text-muted-foreground">
                Nothing is charged now. The bill is worked out from the time you start to the time you press Stop oxygen
                {oxygenHoursPerDay > 0 && oxygenHoursPerDay < 24 ? `, counting ${oxygenHoursPerDay} h of every 24 h` : ''}.
                {oxygenDays && oxygenDays > 0 && oxygenHoursPerDay > 0
                  ? ` If it runs ${oxygenDays} days, about Le ${(Math.ceil(oxygenHoursPerDay * oxygenDays) * oxygenHourlyRate).toLocaleString()}.`
                  : ''}
              </p>
            </div>
            <div className="space-y-1">
              <Label>Notes (optional)</Label>
              <Textarea value={oxygenForm.notes} onChange={(e) => setOxygenForm({...oxygenForm, notes: e.target.value})} rows={2} placeholder="e.g. Post-surgical oxygen support, pneumonia" />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-10" onClick={() => setOxygenOpen(false)}>Cancel</Button>
            <Button className="h-10" onClick={submitOxygen} disabled={startOxygen.isPending || !oxygenFormValid}>
              {startOxygen.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Wind className="mr-2 h-4 w-4" aria-hidden="true" />}Start oxygen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Dialogs fit phones: full width minus a gutter, scroll inside. */
const dialogFit = 'max-h-[90dvh] w-[calc(100vw-2rem)] overflow-y-auto';

function TabCount({ n, tone }: { n: number; tone?: 'warning' }) {
  return (
    <span
      className={cn(
        'rounded px-1.5 text-xs font-medium tabular-nums',
        tone === 'warning' ? 'bg-warning/10 text-warning' : 'bg-muted text-muted-foreground',
      )}
    >
      {n}
    </span>
  );
}

function TabHeading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold">{title}</h3>
        {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

function SoapLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <span className="font-semibold text-muted-foreground">{label}:</span> {children}
    </div>
  );
}
