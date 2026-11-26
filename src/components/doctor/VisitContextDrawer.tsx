import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Edit3,
  FlaskConical,
  Loader2,
  Pill,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  TestTube,
  X,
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
    return { label: 'Ready', tone: 'border-emerald-200 bg-emerald-50 text-emerald-700', canPullResults: lisSync === 'synced' };
  }
  if (lisSync === 'failed') {
    return { label: 'LIS Sync Failed', tone: 'border-red-200 bg-red-50 text-red-700', canRetrySync: true };
  }
  if (!paid) {
    return { label: 'Unpaid', tone: 'border-amber-200 bg-amber-50 text-amber-800' };
  }
  if (lisSync === 'synced') {
    return { label: 'At Lab (LIS)', tone: 'border-sky-200 bg-sky-50 text-sky-700', canPullResults: true };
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
}: VisitContextDrawerProps) {
  const [editingVitals, setEditingVitals] = useState(false);
  const disabled = isReadOnly || !canWriteConsultation;

  if (collapsed) {
    return (
      <aside className="hidden w-12 shrink-0 flex-col items-center gap-2.5 border-l border-slate-200 bg-white py-3 lg:flex">
        <Button variant="ghost" size="icon" onClick={onToggleCollapse} className="h-8 w-8 text-slate-600" title="Expand live context rail">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="my-1 h-px w-6 bg-slate-200" />
        <Button variant="ghost" size="icon" onClick={onOpenLab} disabled={disabled} className="h-8 w-8 text-sky-600 hover:bg-sky-50" title="Order LIS Lab Tests">
          <FlaskConical className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenRdt} disabled={disabled} className="h-8 w-8 text-amber-600 hover:bg-amber-50" title="Order Bedside Rapid Test">
          <Stethoscope className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenPrescribe} disabled={disabled} className="h-8 w-8 text-teal-700 hover:bg-teal-50" title="Prescribe (CAF)">
          <Pill className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenTreatmentPlan} disabled={disabled} className="h-8 w-8 text-indigo-600 hover:bg-indigo-50" title="Treatment Plan">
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
    { key: 'temperature', label: 'Temperature', value: vitalsForm.temperature || selectedVisit?.temperature || '—', unit: '°C', alert: tempNum >= 37.8 },
    { key: 'bloodPressure', label: 'Blood pressure', value: vitalsForm.bloodPressure || selectedVisit?.bloodPressure || '—', unit: 'mmHg' },
    { key: 'heartRate', label: 'Heart rate', value: vitalsForm.heartRate || selectedVisit?.heartRate || '—', unit: 'bpm' },
    { key: 'respiratoryRate', label: 'Resp. rate', value: vitalsForm.respiratoryRate || selectedVisit?.respiratoryRate || '—', unit: '/min' },
    { key: 'oxygenSaturation', label: 'SpO₂', value: vitalsForm.oxygenSaturation || selectedVisit?.oxygenSaturation || '—', unit: '%' },
  ];

  const labOrders = currentVisitOrders.filter((o: any) => (o.orderType || o.order_type || 'lab') === 'lab');
  const rapidTests = Array.isArray(selectedVisit?.rapidTestResults) ? selectedVisit.rapidTestResults : [];
  const medicationLines = currentVisitPrescriptions.flatMap((prescription: any) =>
    (prescription.items || prescription.medications || []).map((item: any) => ({
      ...item,
      rxStatus: prescription.status,
      rxPaid: prescription.isPaid,
    })),
  );

  const handleFinishEditingVitals = () => {
    setEditingVitals(false);
    if (onSaveVitals && Object.keys(vitalsErrors).length === 0) {
      onSaveVitals();
    }
  };

  return (
    <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm shrink-0 flex-col overflow-hidden border-l border-slate-200 bg-background shadow-2xl lg:static lg:z-auto lg:w-[360px] lg:max-w-none lg:shadow-none">
      {/* Slim Rail Header */}
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
          Visit Context
        </span>
        <Button variant="ghost" size="icon" onClick={onToggleCollapse} className="h-7 w-7 text-slate-500" title="Collapse context rail">
          <X className="h-4 w-4 lg:hidden" />
          <ChevronRight className="hidden h-4 w-4 lg:block" />
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {/* CARD 1: LIVE LIS LAB RESULTS & BEDSIDE RDTs */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-teal-700" />
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                Live LIS Lab Results
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Live
            </span>
          </div>

          {/* Bedside Rapid Test Results */}
          {rapidTests.length > 0 && (
            <div className="space-y-1.5">
              {rapidTests.map((rdt: any, idx: number) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 capitalize flex items-center gap-1.5">
                      <TestTube className="h-3 w-3 text-amber-600 shrink-0" />
                      {String(rdt.testType || 'RDT').replace(/_/g, ' ')}
                    </p>
                    {rdt.notes && (
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{rdt.notes}</p>
                    )}
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px] h-5 uppercase font-bold shrink-0',
                      rdt.result === 'positive'
                        ? 'border-red-200 bg-red-50 text-red-700'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700',
                    )}
                  >
                    {rdt.result}
                  </Badge>
                </div>
              ))}
            </div>
          )}

          {/* External LIS Lab Orders */}
          {labOrders.length > 0 ? (
            <div className="space-y-2">
              {labOrders.map((order: any) => {
                const orderId = order._id || order.id;
                const state = describeLabOrderState(order);
                const isPending = lisActionPendingId === orderId;
                return (
                  <div key={orderId} className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-900">
                        {order.orderNumber || 'Lab Order'}
                      </span>
                      <Badge variant="outline" className={cn('h-5 px-1.5 text-[10px] font-medium', state.tone)}>
                        {state.label}
                      </Badge>
                    </div>
                    {order.lisSyncStatus === 'failed' && order.lisSyncError && (
                      <p className="flex items-center gap-1 text-[10px] text-red-600 truncate" title={order.lisSyncError}>
                        <AlertTriangle className="h-3 w-3 shrink-0" /> {order.lisSyncError}
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="font-mono text-[11px] text-slate-500">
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
            <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5">
              <p className="text-xs font-semibold text-slate-900">{latestResult.testName || latestResult.testCode || 'Result'}</p>
              <p className="mt-0.5 font-mono text-xs text-slate-700">
                {latestResult.value} {latestResult.unit || ''}
              </p>
            </div>
          ) : rapidTests.length === 0 ? (
            <p className="text-xs text-slate-400">No LIS or bedside tests ordered in this encounter.</p>
          ) : null}

          {onOpenResults && (labOrders.length > 0 || latestResult || rapidTests.length > 0) && (
            <button
              type="button"
              onClick={onOpenResults}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline"
            >
              View Full LIS Lab Report
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </section>

        {/* CARD 2: PRESCRIPTIONS & BILLING (CAF LIVE) */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Pill className="h-4 w-4 text-teal-700" />
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                Prescriptions &amp; Billing
              </h3>
            </div>
            <span className="text-[10px] font-medium text-slate-400">CAF Live</span>
          </div>

          {medicationLines.length > 0 ? (
            <div className="space-y-2">
              {medicationLines.slice(0, 6).map((item: any, index: number) => (
                <div
                  key={item._id || item.medicationId || index}
                  className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-2.5 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {item.medicationName || item.name || 'Medication'}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      {item.strengthPerDose || item.dosage || item.instructions || 'As directed'}
                    </p>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    {item.quantity && (
                      <p className="font-mono text-[11px] text-slate-600">Qty: {item.quantity}</p>
                    )}
                    <Badge
                      variant="outline"
                      className={cn(
                        'h-4.5 px-1.5 text-[10px]',
                        item.rxStatus === 'dispensed'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : item.rxPaid
                            ? 'border-teal-200 bg-teal-50 text-teal-700'
                            : 'border-slate-200 bg-white text-slate-600',
                      )}
                    >
                      {item.rxStatus === 'dispensed' ? 'Dispensed' : item.rxPaid ? 'Paid · Pharmacy' : 'Sent to Reception'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          ) : currentVisitPlans.length > 0 ? (
            <p className="text-xs text-teal-800">
              {currentVisitPlans.length} bundled treatment plan{currentVisitPlans.length === 1 ? '' : 's'} sent to reception.
            </p>
          ) : (
            <p className="text-xs text-slate-400">No medications or bundled plans ordered yet.</p>
          )}

          {selectedVisit?.insurance?.programCode && (
            <div className="rounded-lg border border-sky-200/70 bg-sky-50/50 p-2.5 flex items-start gap-2 text-xs">
              <ShieldCheck className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">Insurance Verified</p>
                <p className="text-[11px] text-slate-600 truncate">
                  {selectedVisit.insurance.programCode}
                  {selectedVisit.insurance.memberNumber ? ` · ${selectedVisit.insurance.memberNumber}` : ''}
                </p>
              </div>
            </div>
          )}
        </section>

        {/* CARD 3: TRIAGE VITALS (INLINE EDITABLE) */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-teal-700" />
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                Current Vitals
              </h3>
              <span className="text-[10px] text-slate-400">{formatTime(selectedVisit?.triagedAt) || 'Latest'}</span>
            </div>
            {!disabled && (
              <button
                type="button"
                onClick={() => (editingVitals ? handleFinishEditingVitals() : setEditingVitals(true))}
                disabled={savingVitals}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline"
              >
                {savingVitals ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : editingVitals ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Edit3 className="h-3.5 w-3.5" />
                )}
                {editingVitals ? 'Save' : 'Edit'}
              </button>
            )}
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
                    className={cn('mt-1 h-8 bg-slate-50 font-mono text-xs', vitalsErrors[field.key] && 'border-red-400')}
                  />
                  {vitalsErrors[field.key] && (
                    <p className="mt-0.5 text-[10px] text-red-600">{vitalsErrors[field.key]}</p>
                  )}
                </div>
              ))}
              <div className="col-span-2">
                <Label className="text-[10px] text-slate-500">Triage priority</Label>
                <Select value={triageOverride || selectedVisit?.triagePriority || ''} onValueChange={setTriageOverride}>
                  <SelectTrigger className="mt-1 h-8 bg-slate-50 text-xs">
                    <SelectValue placeholder="Set priority" />
                  </SelectTrigger>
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
                  <dd
                    className={cn(
                      'font-mono font-medium text-slate-900',
                      vital.alert && 'rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-900',
                    )}
                  >
                    {vital.value} {vital.value !== '—' ? vital.unit : ''}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      </div>
    </aside>
  );
}
