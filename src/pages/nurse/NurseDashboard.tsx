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
import { Badge, badgeVariants } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { InsuranceStatusBadge } from '@/components/insurance/InsuranceStatusBadge';
import { cn } from '@/lib/utils';
import { NurseTaskList } from '@/components/nurse/NurseTaskList';
import { EmptyState, ListRow, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';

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
  ChevronRight,
  ClipboardCheck,
  Clock,
  FlaskConical,
  Loader2,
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

const SERVICE_LABELS: Record<string, string> = {
  normal_consultation: 'Consultation',
  specialist_consultation: 'Specialist',
  observation_4h: 'Observation',
  procedure: 'Procedure',
};

/** Triage priority keeps its meaning through status tokens; normal/low stay neutral. */
const triagePriorityTone = (priority?: string): 'critical' | 'warning' | null => {
  const p = (priority || '').toLowerCase();
  if (p === 'emergency' || p === 'urgent') return 'critical';
  if (p === 'high') return 'warning';
  return null;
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
        icon: <AlertTriangle className="w-4 h-4 text-critical" />,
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

  const stationTabs: Array<{ key: NurseStationTab; label: string; icon: typeof Stethoscope; count: number; alert: boolean }> = [
    { key: 'triage', label: 'Triage queue', icon: Stethoscope, count: triageQueue.length, alert: false },
    { key: 'meds', label: 'Medication rounds', icon: Pill, count: dueNowMeds.length, alert: dueNowMeds.length > 0 },
    { key: 'ward', label: 'Ward and alerts', icon: BedDouble, count: activeAdmissions.length, alert: abnormalInpatients.length > 0 },
  ];

  return (
    <RoleLayout
      title="Nurse Station"
      subtitle="Vitals triage, medication rounds, and inpatient ward monitoring"
      role="nurse"
      userName={profile?.fullName}
    >
      <div className="max-w-6xl space-y-4">
        {/* 1. Summary tiles (clicking focuses the relevant tab) */}
        <StatGrid className="md:grid-cols-4 xl:grid-cols-4">
          <StatTile
            label="Awaiting vitals"
            value={triageQueue.length}
            icon={ClipboardCheck}
            onClick={() => setActiveTab('triage')}
            active={activeTab === 'triage'}
          />
          <StatTile
            label="Meds due now"
            value={dueNowMeds.length}
            icon={Pill}
            tone={dueNowMeds.length > 0 ? 'critical' : 'default'}
            hint={`${upcomingMeds.length} upcoming`}
            onClick={() => setActiveTab('meds')}
            active={activeTab === 'meds'}
          />
          <StatTile
            label="Ward inpatients"
            value={activeAdmissions.length}
            icon={BedDouble}
            onClick={() => setActiveTab('ward')}
            active={activeTab === 'ward'}
          />
          <StatTile
            label="Vitals alerts"
            value={abnormalInpatients.length}
            icon={Activity}
            tone={abnormalInpatients.length > 0 ? 'critical' : 'default'}
            onClick={() => setActiveTab('ward')}
          />
        </StatGrid>

        <NurseTaskList hideWhenEmpty />

        {/* 2. Urgent triage (only visible when urgent/emergency patients exist) */}
        {urgentPatients.length > 0 && (
          <Panel
            className="border-critical/30"
            icon={AlertTriangle}
            title="Urgent triage"
            count={urgentPatients.length}
            description="See these patients before the standard queue"
            flush
          >
            {urgentPatients.map((visit: any) => (
              <ListRow
                key={visit._id}
                tone="critical"
                title={patientName(visit.patientId)}
                meta={visit.chiefComplaint || 'Flagged urgent at check-in'}
                trailing={
                  <>
                    {visit.triagePriority && (
                      <Badge variant="critical" className="capitalize">
                        {visit.triagePriority}
                      </Badge>
                    )}
                    <Button size="sm" onClick={() => openTriageModal(visit)} className="h-8 gap-1.5 text-xs">
                      <Zap className="h-3.5 w-3.5" />
                      Triage now
                    </Button>
                  </>
                }
              />
            ))}
          </Panel>
        )}

        {/* 3. Workspace tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" className="inline-flex items-center rounded-md border bg-muted p-1">
            {stationTabs.map((tab) => {
              const TabIcon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    'flex items-center gap-2 rounded px-3 py-1.5 text-sm font-medium transition-colors',
                    isActive ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <TabIcon className="h-4 w-4 text-muted-foreground" />
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      'rounded-md px-1.5 text-xs font-medium tabular-nums',
                      tab.alert ? 'bg-critical/10 text-critical' : 'bg-background text-muted-foreground',
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {activeTab === 'triage' && (
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQueue}
                onChange={(e) => setSearchQueue(e.target.value)}
                placeholder="Filter by name, PID, complaint..."
                className="h-9 bg-card pl-9 text-sm"
              />
            </div>
          )}
        </div>

        {/* TAB 1: TRIAGE & VITALS QUEUE */}
        {activeTab === 'triage' && (
          <Panel
            title="Awaiting vitals"
            count={sortedTriageQueue.length}
            description="Sorted by triage priority, then arrival time"
            flush
          >
            {triageLoading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading triage queue...
              </div>
            ) : sortedTriageQueue.length === 0 ? (
              searchQueue.trim() ? (
                <EmptyState icon={Search} title="No matching patients" description="Try a different name, PID or complaint." />
              ) : (
                <EmptyState
                  icon={CheckCircle2}
                  title="All caught up"
                  description="No patients waiting for vitals. New check-ins from reception appear here automatically."
                />
              )
            ) : (
              <div className="divide-y">
                {sortedTriageQueue.map((visit: any) => {
                  const patient = visit.patientId;
                  const fullName = patientName(patient);
                  const initials = fullName
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase() || '')
                    .join('') || '?';
                  const serviceLabel = visit.serviceType ? SERVICE_LABELS[visit.serviceType] : null;
                  const rdtCount = (visit.rapidTestResults || []).length;
                  const isRdtRequested = Array.isArray(visit.rapidTestsRequested) && visit.rapidTestsRequested.length > 0;
                  const allergies = patient?.allergies || [];
                  const priorityTone = triagePriorityTone(visit.triagePriority);

                  return (
                    <div
                      key={visit._id}
                      className="relative flex flex-col justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center"
                    >
                      {priorityTone && (
                        <span
                          className={cn(
                            'absolute inset-y-2 left-0 w-0.5 rounded-full',
                            priorityTone === 'critical' ? 'bg-critical' : 'bg-warning',
                          )}
                          aria-hidden
                        />
                      )}
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                          {initials}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-medium text-foreground">{fullName}</p>
                            <span className="text-xs text-muted-foreground">
                              {patient?.age ? `${patient.age}y` : ''}
                              {patient?.gender ? ` · ${patient.gender[0].toUpperCase()}` : ''}
                            </span>
                            {priorityTone && (
                              <Badge variant={priorityTone} className="capitalize">
                                {visit.triagePriority}
                              </Badge>
                            )}
                            {serviceLabel && <Badge variant="neutral">{serviceLabel}</Badge>}
                            <InsuranceStatusBadge
                              insurance={visit.insurance}
                              coverageType={visit.consultationCoverageType}
                              compact
                              className="h-5 px-1.5 py-0 text-xs"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                            <span className="font-mono">{visit.visitNumber}</span>
                            <span aria-hidden>·</span>
                            <span className="font-mono">{patient?.patientId || 'PID N/A'}</span>
                            {visit.createdAt && (
                              <>
                                <span aria-hidden>·</span>
                                <span className="flex items-center gap-1 tabular-nums">
                                  <Clock className="h-3 w-3" />
                                  {new Date(visit.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </>
                            )}
                          </div>

                          {visit.chiefComplaint && (
                            <p className="max-w-2xl truncate text-xs text-muted-foreground">
                              "{visit.chiefComplaint}"
                            </p>
                          )}

                          {(allergies.length > 0 || isRdtRequested || rdtCount > 0) && (
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              {allergies.length > 0 && (
                                <Badge variant="critical" className="gap-1">
                                  <AlertTriangle className="h-3 w-3" />
                                  Allergies: {allergies.join(', ')}
                                </Badge>
                              )}
                              {isRdtRequested && (
                                <button
                                  type="button"
                                  onClick={() => openRapidTestModal(visit)}
                                  className={cn(badgeVariants({ variant: 'info' }), 'gap-1 hover:bg-info/15')}
                                >
                                  <TestTube className="h-3 w-3" />
                                  RDT requested: {visit.rapidTestsRequested.join(', ')}
                                </button>
                              )}
                              {rdtCount > 0 && (
                                <Badge variant="neutral" className="gap-1">
                                  <Check className="h-3 w-3" />
                                  {rdtCount} RDT recorded
                                </Badge>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Row actions: one primary, two secondary, overflow for RDT */}
                      <div className="flex shrink-0 items-center gap-1.5 self-start sm:self-center">
                        <Button size="sm" onClick={() => openTriageModal(visit)} className="h-9 gap-1.5 px-3.5 text-xs">
                          <Stethoscope className="h-3.5 w-3.5" />
                          Take vitals
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openLabModal(visit)}
                          className="h-9 gap-1.5 px-3 text-xs"
                          title="Order lab tests"
                        >
                          <FlaskConical className="h-3.5 w-3.5 text-muted-foreground" />
                          Lab
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openRxModal(visit)}
                          className="h-9 gap-1.5 px-3 text-xs"
                          title="Prescribe bedside medication"
                        >
                          <Pill className="h-3.5 w-3.5 text-muted-foreground" />
                          Rx
                        </Button>

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-9 w-9 text-muted-foreground"
                              title="More nursing actions"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem onClick={() => openRapidTestModal(visit)}>
                              <TestTube className="mr-2 h-4 w-4 text-muted-foreground" />
                              Record bedside RDT
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => openLabModal(visit)}>
                              <FlaskConical className="mr-2 h-4 w-4 text-muted-foreground" />
                              Order lab tests
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => openRxModal(visit)}>
                              <Pill className="mr-2 h-4 w-4 text-muted-foreground" />
                              Prescribe bedside med
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        )}

        {/* TAB 2: MEDICATION ADMINISTRATION ROUNDS (MAR) */}
        {activeTab === 'meds' && (
          <Panel
            title="Medication rounds"
            description={`${dueNowMeds.length} due now · ${upcomingMeds.length} upcoming`}
            actions={
              <Button variant="outline" size="sm" onClick={() => navigate('/nurse/mar')} className="h-8 gap-1 text-xs">
                Open full MAR
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            }
            flush
          >
            {marLoading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading MAR worklist...
              </div>
            ) : dueNowMeds.length === 0 && upcomingMeds.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="Medication rounds up to date"
                description="Dispensed prescriptions scheduled for nursing administration appear here automatically."
              />
            ) : (
              <div>
                {[...dueNowMeds, ...upcomingMeds.slice(0, 6)].map((rx: any) => {
                  const patient = rx.patientId;
                  const firstItem = rx.items?.[0];
                  const itemCount = (rx.items || []).length;
                  const isDue = rx.nextDueAt && new Date(rx.nextDueAt) <= new Date();

                  return (
                    <ListRow
                      key={rx._id || rx.id}
                      tone={isDue ? 'critical' : 'default'}
                      title={patientName(patient)}
                      meta={
                        <>
                          {firstItem?.medicationName || 'Medication'} · {firstItem?.strengthPerDose || firstItem?.dosage || 'Dose'}
                          {itemCount > 1 ? ` + ${itemCount - 1} more` : ''}
                          {' · '}
                          <span className="capitalize">{firstItem?.route || 'oral'}</span>
                          {rx.nextDueAt && (
                            <span className="tabular-nums">
                              {' '}· Scheduled {new Date(rx.nextDueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                        </>
                      }
                      trailing={
                        <>
                          {itemCount > 1 && <Badge variant="neutral">{itemCount} drugs</Badge>}
                          <Badge variant={isDue ? 'critical' : 'neutral'}>{isDue ? 'Due now' : 'Upcoming'}</Badge>
                          <Button
                            size="sm"
                            variant={isDue ? 'default' : 'outline'}
                            onClick={() => openMarModal(rx)}
                            className="h-8 px-3 text-xs"
                          >
                            Administer
                          </Button>
                        </>
                      }
                    />
                  );
                })}
              </div>
            )}
          </Panel>
        )}

        {/* TAB 3: WARD INPATIENTS & VITALS ALERTS */}
        {activeTab === 'ward' && (
          <div className="space-y-4">
            {abnormalInpatients.length > 0 && (
              <Panel
                className="border-critical/30"
                icon={AlertTriangle}
                title="Critical vitals"
                count={abnormalInpatients.length}
                flush
              >
                {abnormalInpatients.map((alert, idx) => (
                  <ListRow
                    key={idx}
                    tone="critical"
                    title={patientName(alert.admission.patientId)}
                    meta={
                      <>
                        <span className="capitalize">{alert.admission.wardType}</span> · Bed {alert.admission.bedNumber || 'N/A'}
                      </>
                    }
                    trailing={
                      <>
                        <span className="text-sm font-semibold tabular-nums text-critical">
                          {alert.vital}: {alert.value}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/nurse/admissions?admissionId=${alert.admission._id}`)}
                          className="h-8 text-xs"
                        >
                          Open chart
                        </Button>
                      </>
                    }
                  />
                ))}
              </Panel>
            )}

            <Panel
              title="Ward inpatients"
              count={activeAdmissions.length}
              description="Select a patient to open their nursing chart, vitals trend and fluid balance"
              actions={
                <Button variant="outline" size="sm" onClick={() => navigate('/nurse/admissions')} className="h-8 gap-1 text-xs">
                  Full ward board
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              }
              flush
            >
              {activeAdmissions.length === 0 ? (
                <EmptyState icon={BedDouble} title="No active admissions" description="Admitted patients appear here automatically." />
              ) : (
                <div>
                  {activeAdmissions.map((adm: any) => (
                    <ListRow
                      key={adm._id}
                      onClick={() => navigate(`/nurse/admissions?admissionId=${adm._id}`)}
                      title={patientName(adm.patientId)}
                      meta={
                        <>
                          <span className="capitalize">{adm.wardType || 'General'}</span> · Bed {adm.bedNumber || '—'}
                          {adm.admissionReason ? ` · ${adm.admissionReason}` : ''}
                        </>
                      }
                      trailing={<ChevronRight className="h-4 w-4 text-muted-foreground" />}
                    />
                  ))}
                </div>
              )}
            </Panel>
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
