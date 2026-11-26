import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BedDouble,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Edit3,
  FileText,
  FlaskConical,
  Loader2,
  Pill,
  RefreshCw,
  Send,
  Stethoscope,
  X,
  Zap,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

interface VisitContextDrawerProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  vitalsForm: any;
  setVitalsForm: (form: any) => void;
  vitalsErrors: Record<string, string>;
  onSaveVitals?: () => void;
  savingVitals?: boolean;
  selectedVisit?: any;
  isReadOnly?: boolean;
  canWriteConsultation?: boolean;
  triageOverride: string;
  setTriageOverride: (val: string) => void;
  currentVisitOrders: any[];
  currentVisitPlans: any[];
  currentVisitPrescriptions?: any[];
  latestResult?: any;
  onOpenResults?: () => void;
  onFetchLisResults?: (orderId: string) => void;
  onRetryLisSync?: (orderId: string) => void;
  lisActionPendingId?: string | null;
  onOpenPrescribe: () => void;
  onOpenRdt: () => void;
  onOpenLab: () => void;
  onOpenTreatmentPlan: () => void;
  onOpenAdmit: () => void;
  onOpenRefer: () => void;
}

const formatTime = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

function describeLabOrderState(order: any): {
  label: string;
  tone: string;
  canRetrySync?: boolean;
  canPullResults?: boolean;
} {
  const paid = (order.paymentStatus || order.payment_status) === 'paid';
  const status = order.status || 'pending_payment';
  const lisSync = order.lisSyncStatus;

  if (status === 'completed') {
    return { label: 'Results Ready', tone: 'border-emerald-200 bg-emerald-50 text-emerald-700', canPullResults: lisSync === 'synced' };
  }
  if (lisSync === 'failed') {
    return { label: 'LIS Sync Failed', tone: 'border-red-200 bg-red-50 text-red-700', canRetrySync: true };
  }
  if (!paid) {
    return { label: 'Awaiting Reception Pay', tone: 'border-amber-200 bg-amber-50 text-amber-700' };
  }
  if (lisSync === 'synced') {
    return { label: 'At Lab (LIS)', tone: 'border-blue-200 bg-blue-50 text-blue-700', canPullResults: true };
  }
  return { label: 'Paid · Queued', tone: 'border-slate-200 bg-slate-50 text-slate-700', canRetrySync: true };
}

export function VisitContextDrawer({
  collapsed,
  onToggleCollapse,
  vitalsForm,
  setVitalsForm,
  vitalsErrors,
  onSaveVitals,
  savingVitals,
  selectedVisit,
  isReadOnly,
  canWriteConsultation,
  triageOverride,
  setTriageOverride,
  currentVisitOrders = [],
  currentVisitPlans = [],
  currentVisitPrescriptions = [],
  latestResult,
  onOpenResults,
  onFetchLisResults,
  onRetryLisSync,
  lisActionPendingId,
  onOpenPrescribe,
  onOpenRdt,
  onOpenLab,
  onOpenTreatmentPlan,
  onOpenAdmit,
  onOpenRefer,
}: VisitContextDrawerProps) {
  const [editingVitals, setEditingVitals] = useState(false);
  const disabled = isReadOnly || !canWriteConsultation;

  if (collapsed) {
    return (
      <aside className="hidden w-12 shrink-0 flex-col items-center gap-2.5 border-l border-slate-200 bg-slate-50/70 py-3 lg:flex">
        <Button variant="ghost" size="icon" onClick={onToggleCollapse} className="h-8 w-8 text-slate-600" title="Expand clinical companion">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="my-1 h-px w-6 bg-slate-200" />
        <Button variant="ghost" size="icon" onClick={onOpenLab} disabled={disabled} className="h-8 w-8 text-blue-600 hover:bg-blue-50" title="Order LIS Lab Tests">
          <FlaskConical className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenRdt} disabled={disabled} className="h-8 w-8 text-amber-600 hover:bg-amber-50" title="Order Bedside Rapid Test (RDT)">
          <Stethoscope className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenPrescribe} disabled={disabled} className="h-8 w-8 text-teal-700 hover:bg-teal-50" title="Prescribe Outpatient Medication">
          <Pill className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenTreatmentPlan} disabled={disabled} className="h-8 w-8 text-indigo-600 hover:bg-indigo-50" title="Bundled Treatment Plan">
          <ClipboardList className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenAdmit} disabled={disabled} className="h-8 w-8 text-rose-600 hover:bg-rose-50" title="Admit Inpatient">
          <BedDouble className="h-4 w-4" />
        </Button>
      </aside>
    );
  }

  const tempNum = Number(vitalsForm.temperature || selectedVisit?.temperature || 0);
  const vitalsList = [
    { key: 'temperature', label: 'Temperature', value: vitalsForm.temperature || selectedVisit?.temperature || '—', unit: '°C', alert: tempNum >= 38 },
    { key: 'bloodPressure', label: 'Blood pressure', value: vitalsForm.bloodPressure || selectedVisit?.bloodPressure || '—', unit: 'mmHg' },
    { key: 'heartRate', label: 'Heart rate', value: vitalsForm.heartRate || selectedVisit?.heartRate || '—', unit: 'bpm' },
    { key: 'respiratoryRate', label: 'Respiratory rate', value: vitalsForm.respiratoryRate || selectedVisit?.respiratoryRate || '—', unit: '/min' },
    { key: 'oxygenSaturation', label: 'SpO₂', value: vitalsForm.oxygenSaturation || selectedVisit?.oxygenSaturation || '—', unit: '%' },
  ];

  const labOrders = currentVisitOrders.filter((o: any) => (o.orderType || o.order_type || 'lab') === 'lab');
  const medicationLines = currentVisitPrescriptions.flatMap((prescription: any) => prescription.items || prescription.medications || []);

  const handleFinishEditingVitals = () => {
    setEditingVitals(false);
    if (onSaveVitals && Object.keys(vitalsErrors).length === 0) {
      onSaveVitals();
    }
  };

  return (
    <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm shrink-0 flex-col overflow-hidden border-l border-slate-200 bg-white shadow-2xl lg:static lg:z-auto lg:w-[360px] lg:max-w-none lg:shadow-none">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 px-4">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-teal-700" />
          <h2 className="text-sm font-semibold text-slate-950">Clinical Companion</h2>
        </div>
        <Button variant="ghost" size="icon" onClick={onToggleCollapse} className="h-8 w-8 text-slate-500" title="Collapse companion">
          <X className="h-4 w-4 lg:hidden" />
          <ChevronRight className="hidden h-4 w-4 lg:block" />
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto">
        {/* 1. Clinical Orders & Disposition FIRST so actions are never pushed below the fold */}
        <section className="border-b border-slate-200 bg-slate-50/50 px-4 py-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-teal-700" />
              <h3 className="text-xs font-semibold text-slate-900">Orders &amp; Disposition</h3>
            </div>
            <span className="text-[10px] text-slate-400">Sent to Reception / LIS</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <ClinicalAction icon={<FlaskConical className="h-4 w-4" />} label="LIS Lab Order" detail="Send tests to LIS" onClick={onOpenLab} disabled={disabled} />
            <ClinicalAction icon={<Stethoscope className="h-4 w-4" />} label="Bedside RDT" detail="Nurse POC strip" onClick={onOpenRdt} disabled={disabled} />
            <ClinicalAction icon={<Pill className="h-4 w-4" />} label="Outpatient Rx" detail="Pharmacy dispense" onClick={onOpenPrescribe} disabled={disabled} />
            <ClinicalAction icon={<ClipboardList className="h-4 w-4" />} label="Treatment Plan" detail="Bundled quote & IVs" onClick={onOpenTreatmentPlan} disabled={disabled} />
            <ClinicalAction icon={<BedDouble className="h-4 w-4" />} label="Admit Ward" detail="Inpatient bed" onClick={onOpenAdmit} disabled={disabled} />
            <ClinicalAction icon={<Send className="h-4 w-4" />} label="Refer" detail="To specialist" onClick={onOpenRefer} disabled={disabled} />
          </div>
        </section>

        {/* 2. Live LIS & Investigation Pipeline */}
        <section className="border-b border-slate-200 px-4 py-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-blue-600" />
              <h3 className="text-xs font-semibold text-slate-900">Lab &amp; LIS Status</h3>
            </div>
            {onOpenResults ? (
              <button type="button" onClick={onOpenResults} className="text-[11px] font-medium text-teal-700 hover:underline">
                Open results
              </button>
            ) : null}
          </div>

          {labOrders.length > 0 ? (
            <div className="space-y-2">
              {labOrders.map((order: any) => {
                const orderId = order._id || order.id;
                const state = describeLabOrderState(order);
                const isPending = lisActionPendingId === orderId;
                return (
                  <div key={orderId} className="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-800">
                        {order.orderNumber || 'Lab Order'}
                      </span>
                      <Badge variant="outline" className={cn('h-5 px-1.5 text-[10px] font-medium', state.tone)}>
                        {state.label}
                      </Badge>
                    </div>
                    {order.lisSyncStatus === 'failed' && order.lisSyncError && (
                      <p className="mt-1 flex items-center gap-1 text-[10px] text-red-600 truncate" title={order.lisSyncError}>
                        <AlertTriangle className="h-3 w-3 shrink-0" /> {order.lisSyncError}
                      </p>
                    )}
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500">
                        Le {Number(order.totalAmount || 0).toLocaleString()}
                      </span>
                      {state.canRetrySync && onRetryLisSync && (
                        <button
                          type="button"
                          onClick={() => onRetryLisSync(orderId)}
                          disabled={isPending}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 hover:underline disabled:opacity-50"
                        >
                          {isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                          Retry LIS Sync
                        </button>
                      )}
                      {state.canPullResults && onFetchLisResults && (
                        <button
                          type="button"
                          onClick={() => onFetchLisResults(orderId)}
                          disabled={isPending}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline disabled:opacity-50"
                        >
                          {isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                          Pull from LIS
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : latestResult ? (
            <button type="button" onClick={onOpenResults} className="flex w-full items-start gap-2.5 rounded-lg border border-slate-100 p-2 text-left hover:bg-slate-50">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700"><FlaskConical className="h-4 w-4" /></span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-slate-900">{latestResult.testName || latestResult.testCode || 'Result'}</span>
                <span className="mt-0.5 block text-xs font-medium text-slate-700">{latestResult.value} {latestResult.unit || ''}</span>
              </span>
            </button>
          ) : (
            <p className="text-xs text-slate-400">No LIS or bedside investigations ordered in this visit.</p>
          )}
        </section>

        {/* 3. Current Vitals */}
        <section className="border-b border-slate-200 px-4 py-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-blue-600" />
              <h3 className="text-xs font-semibold text-slate-900">Current vitals</h3>
              <span className="text-[11px] text-slate-400">{formatTime(selectedVisit?.triagedAt) || 'Latest'}</span>
            </div>
            {!disabled ? (
              <button
                type="button"
                onClick={() => (editingVitals ? handleFinishEditingVitals() : setEditingVitals(true))}
                disabled={savingVitals}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline"
              >
                {savingVitals ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : editingVitals ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Edit3 className="h-3.5 w-3.5" />
                )}
                {editingVitals ? 'Save vitals' : 'Edit'}
              </button>
            ) : null}
          </div>

          {editingVitals ? (
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { key: 'temperature', label: 'Temp (°C)', type: 'number' },
                { key: 'bloodPressure', label: 'BP (mmHg)', type: 'text' },
                { key: 'heartRate', label: 'HR (bpm)', type: 'number' },
                { key: 'respiratoryRate', label: 'RR (/min)', type: 'number' },
                { key: 'oxygenSaturation', label: 'SpO₂ (%)', type: 'number' },
                { key: 'weight', label: 'Weight (kg)', type: 'number' },
              ].map((field) => (
                <div key={field.key}>
                  <Label className="text-[10px] text-slate-500">{field.label}</Label>
                  <Input
                    type={field.type}
                    value={vitalsForm[field.key] || ''}
                    onChange={(event) => setVitalsForm({ ...vitalsForm, [field.key]: event.target.value })}
                    className={cn('mt-1 h-8 bg-slate-50 text-xs', vitalsErrors[field.key] && 'border-red-400')}
                  />
                  {vitalsErrors[field.key] && (
                    <p className="mt-0.5 text-[10px] text-red-600">{vitalsErrors[field.key]}</p>
                  )}
                </div>
              ))}
              <div className="col-span-2">
                <Label className="text-[10px] text-slate-500">Triage priority</Label>
                <Select value={triageOverride || selectedVisit?.triagePriority || ''} onValueChange={setTriageOverride}>
                  <SelectTrigger className="mt-1 h-8 bg-slate-50 text-xs"><SelectValue placeholder="Set priority" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="esi_1_emergency">ESI 1 - Emergency</SelectItem>
                    <SelectItem value="esi_2_urgent">ESI 2 - Urgent</SelectItem>
                    <SelectItem value="esi_3_urgent">ESI 3 - Semi-urgent</SelectItem>
                    <SelectItem value="esi_4_less_urgent">ESI 4 - Less urgent</SelectItem>
                    <SelectItem value="esi_5_non_urgent">ESI 5 - Non-urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          ) : (
            <dl className="divide-y divide-slate-100 text-xs">
              {vitalsList.map((vital) => (
                <div key={vital.key} className="flex items-center justify-between py-1.5">
                  <dt className="text-slate-500">{vital.label}</dt>
                  <dd className={cn('font-medium text-slate-800', vital.alert && 'rounded bg-red-50 px-2 py-0.5 text-red-700')}>
                    {vital.value} {vital.unit}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>

        {/* 4. Medications & Bundled Plans in this visit */}
        <section className="px-4 py-3.5">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Pill className="h-4 w-4 text-teal-700" />
              <h3 className="text-xs font-semibold text-slate-900">Visit Medications &amp; Plans</h3>
            </div>
            <span className="text-[11px] text-slate-400">
              {medicationLines.length} Rx · {currentVisitPlans.length} Plan{currentVisitPlans.length === 1 ? '' : 's'}
            </span>
          </div>
          {medicationLines.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {medicationLines.slice(0, 5).map((item: any, index: number) => (
                <div key={item._id || item.medicationId || index} className="flex items-start justify-between gap-3 py-1.5 text-xs">
                  <span className="font-medium text-slate-700">{item.medicationName || item.name || 'Medication'}</span>
                  <span className="text-right text-[11px] text-slate-400">{item.strengthPerDose || item.dosage || item.instructions || ''}</span>
                </div>
              ))}
            </div>
          ) : currentVisitPlans.length > 0 ? (
            <p className="text-xs text-teal-800">
              {currentVisitPlans.length} bundled treatment plan{currentVisitPlans.length === 1 ? '' : 's'} sent to reception.
            </p>
          ) : (
            <p className="text-xs text-slate-400">No prescriptions or bundled plans added yet.</p>
          )}
        </section>
      </div>
    </aside>
  );
}

function ClinicalAction({
  icon,
  label,
  detail,
  onClick,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  detail: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="group flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-2.5 text-left transition-colors hover:border-teal-300 hover:bg-teal-50/40 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className="mt-0.5 shrink-0 text-blue-600 group-hover:text-teal-700">{icon}</span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-slate-900 leading-tight">{label}</span>
        <span className="mt-0.5 block text-[10px] text-slate-500 leading-tight">{detail}</span>
      </span>
    </button>
  );
}
