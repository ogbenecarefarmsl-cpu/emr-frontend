import type { NurseInstruction } from '@/services/careTaskService';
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
  Syringe,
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
import { Panel, StatusDot } from '@/components/dashboard/DashboardKit';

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
  instructions: NurseInstruction[];
  currentVisitPrescriptions?: any[];
  latestResult?: any;
  onOpenResults?: () => void;
  onFetchLisResults?: (orderId: string) => void;
  onRetryLisSync?: (orderId: string) => void;
  lisActionPendingId?: string | null;
  onOpenPrescribe: () => void;
  onOpenRdt: () => void;
  onOpenLab: () => void;
  onOpenProcedure: () => void;
  onOpenInstruction: () => void;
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
  variant: 'success' | 'warning' | 'critical' | 'info' | 'neutral';
  canRetrySync?: boolean;
  canPullResults?: boolean;
} {
  const paid = (order.paymentStatus || order.payment_status) === 'paid';
  const status = order.status || 'pending_payment';
  const lisSync = order.lisSyncStatus;

  if (status === 'completed') {
    return { label: 'Ready', variant: 'success', canPullResults: lisSync === 'synced' };
  }
  if (lisSync === 'failed') {
    return { label: 'Not sent to lab', variant: 'critical', canRetrySync: true };
  }
  if (!paid) {
    return { label: 'Unpaid', variant: 'warning' };
  }
  if (lisSync === 'synced') {
    return { label: 'At lab', variant: 'info', canPullResults: true };
  }
  return { label: 'Paid · Queued', variant: 'neutral', canRetrySync: true };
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
  instructions,
  currentVisitPrescriptions = [],
  latestResult,
  onOpenResults,
  onFetchLisResults,
  onRetryLisSync,
  lisActionPendingId,
  onOpenPrescribe,
  onOpenRdt,
  onOpenLab,
  onOpenProcedure,
  onOpenInstruction,
  onOpenAdmit,
}: VisitContextDrawerProps) {
  const [editingVitals, setEditingVitals] = useState(false);
  const disabled = isReadOnly || !canWriteConsultation;

  if (collapsed) {
    return (
      <aside className="hidden w-12 shrink-0 flex-col items-center gap-2 border-l bg-card py-3 lg:flex">
        <Button variant="ghost" size="icon" onClick={onToggleCollapse} className="h-8 w-8 text-muted-foreground" title="Expand visit context">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="my-1 h-px w-6 bg-border" />
        <Button variant="ghost" size="icon" onClick={onOpenLab} disabled={disabled} className="h-8 w-8 text-muted-foreground hover:text-foreground" title="Order lab tests">
          <FlaskConical className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenRdt} disabled={disabled} className="h-8 w-8 text-muted-foreground hover:text-foreground" title="Order bedside rapid test">
          <Stethoscope className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenPrescribe} disabled={disabled} className="h-8 w-8 text-muted-foreground hover:text-foreground" title="Prescribe">
          <Pill className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenProcedure} disabled={disabled} className="h-8 w-8 text-muted-foreground hover:text-foreground" title="Order a procedure">
          <Syringe className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenInstruction} disabled={disabled} className="h-8 w-8 text-muted-foreground hover:text-foreground" title="Nurse instruction">
          <ClipboardList className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onOpenAdmit} disabled={disabled} className="h-8 w-8 text-muted-foreground hover:text-foreground" title="Admit inpatient">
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
    <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-sm shrink-0 flex-col overflow-hidden border-l bg-background shadow-lg lg:static lg:z-auto lg:w-[360px] lg:max-w-none lg:shadow-none">
      {/* Rail header */}
      <header className="flex h-11 shrink-0 items-center justify-between border-b bg-card px-4">
        <span className="text-sm font-semibold text-foreground">Visit context</span>
        <Button variant="ghost" size="icon" onClick={onToggleCollapse} className="h-7 w-7 text-muted-foreground" title="Collapse visit context">
          <X className="h-4 w-4 lg:hidden" />
          <ChevronRight className="hidden h-4 w-4 lg:block" />
        </Button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {/* Lab results & bedside rapid tests */}
        <Panel
          title="Lab results"
          icon={FlaskConical}
          actions={<StatusDot tone="success">Live</StatusDot>}
          bodyClassName="space-y-3"
        >
          {/* Bedside Rapid Test Results */}
          {rapidTests.length > 0 && (
            <div className="space-y-1.5">
              {rapidTests.map((rdt: any, idx: number) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 p-2.5"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-sm font-medium capitalize text-foreground">
                      <TestTube className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      {String(rdt.testType || 'RDT').replace(/_/g, ' ')}
                    </p>
                    {rdt.notes && (
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{rdt.notes}</p>
                    )}
                  </div>
                  <Badge
                    variant={rdt.result === 'positive' ? 'critical' : 'success'}
                    className="shrink-0 px-1.5 py-0 capitalize"
                  >
                    {rdt.result}
                  </Badge>
                </div>
              ))}
            </div>
          )}

          {/* External lab orders */}
          {labOrders.length > 0 ? (
            <div className="space-y-2">
              {labOrders.map((order: any) => {
                const orderId = order._id || order.id;
                const state = describeLabOrderState(order);
                const isPending = lisActionPendingId === orderId;
                return (
                  <div key={orderId} className="space-y-1.5 rounded-md border bg-muted/30 p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-medium text-foreground">
                        {order.orderNumber || 'Lab Order'}
                      </span>
                      <Badge variant={state.variant} className="px-1.5 py-0">
                        {state.label}
                      </Badge>
                    </div>
                    {order.lisSyncStatus === 'failed' && order.lisSyncError && (
                      <p className="flex items-center gap-1 truncate text-xs text-critical" title={order.lisSyncError}>
                        <AlertTriangle className="h-3 w-3 shrink-0" /> {order.lisSyncError}
                      </p>
                    )}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        Le {Number(order.totalAmount || 0).toLocaleString()}
                      </span>
                      {state.canRetrySync && onRetryLisSync && (
                        <button
                          type="button"
                          onClick={() => onRetryLisSync(orderId)}
                          disabled={isPending}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
                        >
                          {isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                          Retry sending to lab
                        </button>
                      )}
                      {state.canPullResults && onFetchLisResults && (
                        <button
                          type="button"
                          onClick={() => onFetchLisResults(orderId)}
                          disabled={isPending}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
                        >
                          {isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                          Fetch results
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : latestResult ? (
            <div className="rounded-md border bg-muted/30 p-2.5">
              <p className="text-sm font-medium text-foreground">{latestResult.testName || latestResult.testCode || 'Result'}</p>
              <p className="mt-0.5 font-mono text-xs tabular-nums text-foreground">
                {latestResult.value} {latestResult.unit || ''}
              </p>
            </div>
          ) : rapidTests.length === 0 ? (
            <p className="text-xs text-muted-foreground">No lab or bedside tests ordered in this encounter.</p>
          ) : null}

          {onOpenResults && (labOrders.length > 0 || latestResult || rapidTests.length > 0) && (
            <button
              type="button"
              onClick={onOpenResults}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              View full lab report
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </Panel>

        {/* Prescriptions & billing */}
        <Panel title="Prescriptions" icon={Pill} bodyClassName="space-y-3">
          {medicationLines.length > 0 ? (
            <div className="space-y-2">
              {medicationLines.slice(0, 6).map((item: any, index: number) => (
                <div
                  key={item._id || item.medicationId || index}
                  className="flex items-start justify-between gap-2 rounded-md border bg-muted/30 p-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {item.medicationName || item.name || 'Medication'}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {item.strengthPerDose || item.dosage || item.instructions || 'As directed'}
                    </p>
                  </div>
                  <div className="shrink-0 space-y-1 text-right">
                    {item.quantity && (
                      <p className="font-mono text-xs tabular-nums text-muted-foreground">Qty: {item.quantity}</p>
                    )}
                    <Badge
                      variant={item.rxStatus === 'dispensed' ? 'success' : item.rxPaid ? 'info' : 'neutral'}
                      className="px-1.5 py-0"
                    >
                      {item.rxStatus === 'dispensed' ? 'Dispensed' : item.rxPaid ? 'Paid · Pharmacy' : 'Sent to Reception'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No medications ordered yet.</p>
          )}

          {instructions.some((i) => i.status !== 'cancelled') && (
            <ul aria-label="Nurse instructions" className="mt-3 space-y-1.5 border-t pt-3">
              {instructions
                .filter((i) => i.status !== 'cancelled')
                .map((i) => (
                  <li key={i._id} className="text-xs">
                    <span className="font-medium">{i.text}</span>
                    <span className="block text-muted-foreground">
                      {i.status === 'open'
                        ? 'With nurse'
                        : [i.status === 'done' ? 'Done' : 'Not done', i.closingNote, i.closedByName].filter(Boolean).join(' · ')}
                    </span>
                  </li>
                ))}
            </ul>
          )}

          {selectedVisit?.insurance?.programCode && (
            <div className="flex items-start gap-2 rounded-md border bg-muted/30 p-2.5 text-xs">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              <div className="min-w-0">
                <p className="font-medium text-foreground">Insurance verified</p>
                <p className="truncate text-xs text-muted-foreground">
                  {selectedVisit.insurance.programCode}
                  {selectedVisit.insurance.memberNumber ? ` · ${selectedVisit.insurance.memberNumber}` : ''}
                </p>
              </div>
            </div>
          )}
        </Panel>

        {/* Triage vitals (inline editable) */}
        <Panel
          title="Current vitals"
          icon={Activity}
          description={formatTime(selectedVisit?.triagedAt) || 'Latest'}
          actions={
            !disabled ? (
              <button
                type="button"
                onClick={() => (editingVitals ? handleFinishEditingVitals() : setEditingVitals(true))}
                disabled={savingVitals}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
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
            ) : undefined
          }
        >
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
                  <Label className="text-xs text-muted-foreground">{field.label}</Label>
                  <Input
                    type={field.type}
                    value={vitalsForm[field.key] || ''}
                    onChange={(event) => setVitalsForm({ ...vitalsForm, [field.key]: event.target.value })}
                    className={cn('mt-1 h-8 font-mono text-xs', vitalsErrors[field.key] && 'border-critical')}
                  />
                  {vitalsErrors[field.key] && (
                    <p className="mt-0.5 text-xs text-critical">{vitalsErrors[field.key]}</p>
                  )}
                </div>
              ))}
              <div className="col-span-2">
                <Label className="text-xs text-muted-foreground">Triage priority</Label>
                <Select value={triageOverride || (selectedVisit as any)?.triageOverridePriority || ''} onValueChange={setTriageOverride}>
                  <SelectTrigger className="mt-1 h-8 text-xs">
                    <SelectValue placeholder={selectedVisit?.triagePriority ? `Nurse: ${selectedVisit.triagePriority}. Override…` : 'Set priority'} />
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
            <dl className="divide-y text-sm">
              {vitalsList.map((vital) => (
                <div key={vital.key} className="flex items-center justify-between py-1.5">
                  <dt className="text-muted-foreground">{vital.label}</dt>
                  <dd
                    className={cn(
                      'font-mono font-medium tabular-nums text-foreground',
                      vital.alert && 'rounded bg-warning/10 px-2 py-0.5 font-semibold text-warning',
                    )}
                  >
                    {vital.value} {vital.value !== '—' ? vital.unit : ''}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </Panel>
      </div>
    </aside>
  );
}
