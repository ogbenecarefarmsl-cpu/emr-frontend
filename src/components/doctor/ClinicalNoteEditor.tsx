import { useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  Loader2,
  PanelRightOpen,
  Pill,
  RefreshCw,
  Save,
  Stethoscope,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

interface SoapForm {
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  diagnosis: string;
}

const SOAP_TEMPLATES: Array<{
  id: string;
  shortLabel: string;
  label: string;
  complaint: string;
  subjective: string;
  objective: string;
  assessment: string;
  diagnosis: string;
  plan: string;
}> = [
  {
    id: 'febrile_malaria',
    shortLabel: 'Malaria',
    label: 'Acute Febrile Illness / Malaria',
    complaint: 'Fever, headache, and generalized body aches',
    subjective: 'History of intermittent fever with chills/rigors, headache, joint pains, and malaise.\nNo neck stiffness, convulsions, dark urine, or persistent vomiting.',
    objective: 'General: Febrile to touch, alert, not pale, anicteric, well hydrated.\nChest: Clear bilaterally.\nAbdomen: Soft, no hepatosplenomegaly.',
    assessment: 'Acute uncomplicated febrile illness — suspect malaria vs. enteric fever.',
    diagnosis: 'Uncomplicated malaria',
    plan: '1. Bedside Malaria RDT / LIS Full Blood Count.\n2. Weight-appropriate ACT regimen + antipyretic (Paracetamol).\n3. Oral hydration; review with results or return if danger signs.',
  },
  {
    id: 'htn_dm_followup',
    shortLabel: 'Hypertension',
    label: 'Hypertension / Diabetes Review',
    complaint: 'Routine chronic care follow-up & medication refill',
    subjective: 'Medication adherence: Good / missed doses ___.\nNo chest pain, exertional dyspnea, visual blur, polyuria, or pedal edema.',
    objective: 'General: Well-looking, no peripheral edema.\nCVS: Regular rhythm, normal heart sounds.\nChest: Basal lung fields clear.',
    assessment: 'Chronic hypertension / glycemic control review.',
    diagnosis: 'Essential hypertension — follow-up',
    plan: '1. Check bedside blood glucose / LIS renal & lipid profile if due.\n2. Continue / titrate antihypertensive & glycemic medications.\n3. Low-salt diet, daily brisk walk, follow-up in 4 weeks.',
  },
  {
    id: 'urti_respiratory',
    shortLabel: 'URI',
    label: 'Respiratory Tract Infection',
    complaint: 'Cough, sore throat, and nasal congestion',
    subjective: 'Cough for ___ days, productive/dry, associated with coryza/sore throat.\nNo resting dyspnea, hemoptysis, or pleuritic chest pain.',
    objective: 'General: Comfortable at rest, SpO₂ normal on room air, no intercostal recession.\nENT: Pharynx mildly erythematous, no exudates.\nChest: Good air entry bilaterally, no focal crepitations or wheeze.',
    assessment: 'Acute upper / lower respiratory tract infection.',
    diagnosis: 'Acute respiratory tract infection',
    plan: '1. Symptomatic care, warm fluids, analgesic/antipyretic.\n2. Targeted antimicrobial therapy only if bacterial features confirmed.\n3. Follow up in 3–5 days if not improving.',
  },
  {
    id: 'anc_antenatal',
    shortLabel: 'Antenatal Routine',
    label: 'Antenatal Care (ANC) Visit',
    complaint: 'Routine antenatal check-up',
    subjective: 'Gestational age: ___ weeks. Good fetal movements felt.\nNo vaginal bleeding, liquor drainage, severe headache, epigastric pain, or blurred vision.',
    objective: 'General: Not pale, no pedal edema.\nObstetric exam: Symphysis-fundal height ___ cm, fetal heart rate regular.\nUrine dipstick: Protein ___, Glucose ___.',
    assessment: 'Routine uncomplicated antenatal visit.',
    diagnosis: 'Supervision of normal pregnancy',
    plan: '1. Continue Iron + Folic acid supplementation and IPTp per schedule.\n2. ANC screening labs via LIS if due.\n3. Birth preparedness & danger-sign counseling; next ANC date scheduled.',
  },
  {
    id: 'general_opd',
    shortLabel: 'General OPD',
    label: 'General Outpatient Visit',
    complaint: '',
    subjective: 'Onset & duration:\nAssociated symptoms:\nRelevant negatives:\nPast medical / drug history:',
    objective: 'General: Alert, oriented, in no acute distress.\nChest: Clear to auscultation bilaterally.\nCVS: S1 + S2 normal, no murmurs.\nAbdomen: Soft, non-tender.',
    assessment: '',
    diagnosis: '',
    plan: '1. Investigations:\n2. Medications:\n3. Return immediately if danger signs develop.',
  },
];

interface ClinicalNoteEditorProps {
  chiefComplaint: string;
  onChiefComplaintChange: (value: string) => void;
  soapForm: SoapForm;
  onSoapFormChange: (form: SoapForm) => void;
  triageNote?: string;
  triagePriority?: string;
  vitals?: {
    temperature?: string | number;
    bloodPressure?: string;
    heartRate?: string | number;
    respiratoryRate?: string | number;
    oxygenSaturation?: string | number;
    weight?: string | number;
  };
  visit?: any;
  treatmentPlanCount?: number;
  onSyncTreatmentPlan?: () => void;
  drawerCollapsed?: boolean;
  onOpenContext?: () => void;
  onOpenLab?: () => void;
  onOpenPrescribe?: () => void;
  onOpenTreatmentPlan?: () => void;
  onSaveDraft?: () => void;
  onCompleteVisit?: () => void;
  savePending?: boolean;
  completePending?: boolean;
  canCloseEncounter?: boolean;
  closureBlockers?: string[];
  disabled?: boolean;
  chartReviewMode?: boolean;
}

const noteFieldClass =
  'min-h-24 resize-y rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5 text-[14px] leading-6 text-slate-800 shadow-none placeholder:text-slate-400 focus-visible:border-teal-600/40 focus-visible:bg-white focus-visible:ring-1 focus-visible:ring-teal-600/20 disabled:cursor-default disabled:opacity-100';

const formatVisitDate = (value?: string) => {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatVisitTime = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export function ClinicalNoteEditor({
  chiefComplaint,
  onChiefComplaintChange,
  soapForm,
  onSoapFormChange,
  triageNote,
  triagePriority,
  vitals,
  visit,
  treatmentPlanCount = 0,
  onSyncTreatmentPlan,
  drawerCollapsed,
  onOpenContext,
  onOpenLab,
  onOpenPrescribe,
  onOpenTreatmentPlan,
  onSaveDraft,
  onCompleteVisit,
  savePending,
  completePending,
  canCloseEncounter,
  closureBlockers = [],
  disabled,
  chartReviewMode,
}: ClinicalNoteEditorProps) {
  const [showBlockerDetails, setShowBlockerDetails] = useState(false);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);

  const setSoapField = (field: keyof SoapForm, value: string) => {
    onSoapFormChange({ ...soapForm, [field]: value });
  };

  const applyTemplate = (templateId: string) => {
    const tpl = SOAP_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setActiveTemplateId(templateId);
    if (!chiefComplaint.trim() && tpl.complaint) {
      onChiefComplaintChange(tpl.complaint);
    }
    onSoapFormChange({
      subjective: soapForm.subjective.trim() ? `${soapForm.subjective}\n\n${tpl.subjective}` : tpl.subjective,
      objective: soapForm.objective.trim() ? `${soapForm.objective}\n\n${tpl.objective}` : tpl.objective,
      assessment: soapForm.assessment.trim() ? `${soapForm.assessment}\n${tpl.assessment}` : tpl.assessment,
      diagnosis: soapForm.diagnosis.trim() || tpl.diagnosis,
      plan: soapForm.plan.trim() ? `${soapForm.plan}\n\n${tpl.plan}` : tpl.plan,
    });
  };

  const tempVal = Number(vitals?.temperature || 0);
  const hasPyrexia = tempVal >= 37.8;

  return (
    <div className="min-h-full bg-background p-4 md:p-6">
      <article className="mx-auto max-w-4xl rounded-xl border border-slate-200 bg-white overflow-hidden">
        {/* Encounter Header + Inline 1-Click SOAP Template Pills (Stitch Design) */}
        <header className="border-b border-slate-200 px-6 py-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                ENCOUNTER #{visit?.visitNumber || 'ACTIVE'} · {formatVisitDate(visit?.createdAt)}
                {formatVisitTime(visit?.consultationStartedAt || visit?.createdAt)
                  ? ` · ${formatVisitTime(visit?.consultationStartedAt || visit?.createdAt)}`
                  : ''}
              </p>
              <div className="flex items-center gap-2.5 mt-1">
                <h2 className="text-xl font-bold tracking-tight text-slate-950">
                  Clinical Encounter Note (SOAP)
                </h2>
                {chartReviewMode && (
                  <span className="rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-medium text-sky-700">
                    Read-only chart review
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {!disabled && (
                <div className={cn('flex items-center gap-1', !drawerCollapsed && 'lg:hidden')}>
                  {onOpenLab && (
                    <Button type="button" variant="outline" size="sm" onClick={onOpenLab} className="h-8 gap-1 text-xs">
                      <FlaskConical className="h-3.5 w-3.5 text-sky-600" /> LIS Lab
                    </Button>
                  )}
                  {onOpenPrescribe && (
                    <Button type="button" variant="outline" size="sm" onClick={onOpenPrescribe} className="h-8 gap-1 text-xs">
                      <Pill className="h-3.5 w-3.5 text-teal-700" /> Prescribe
                    </Button>
                  )}
                  {onOpenTreatmentPlan && (
                    <Button type="button" variant="outline" size="sm" onClick={onOpenTreatmentPlan} className="hidden sm:inline-flex h-8 gap-1 text-xs">
                      <ClipboardList className="h-3.5 w-3.5 text-indigo-600" /> Care Plan
                    </Button>
                  )}
                </div>
              )}

              {onOpenContext && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onOpenContext}
                  className={cn('h-8 gap-1.5 text-xs', !drawerCollapsed && 'lg:hidden')}
                >
                  <PanelRightOpen className="h-3.5 w-3.5" /> Companion
                </Button>
              )}
            </div>
          </div>

          {/* 1-Click Clinical Starter Template Pills */}
          {!disabled && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-medium text-slate-400 mr-1">Templates:</span>
              {SOAP_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-medium transition-all border',
                    activeTemplateId === tpl.id
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-slate-100/80 text-slate-700 border-slate-200/80 hover:bg-teal-50 hover:text-teal-800 hover:border-teal-200',
                  )}
                >
                  {tpl.shortLabel}
                </button>
              ))}
            </div>
          )}
        </header>

        {/* Stacked Editorial SOAP Sections */}
        <div className="p-6 space-y-6">
          {/* 1. Chief Complaint */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="clinical-chief-complaint" className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                Chief Complaint
              </label>
              {triagePriority && (
                <span className="text-[11px] text-slate-400 uppercase font-mono">
                  {triagePriority.replace('esi_', 'ESI ').replace(/_/g, ' ')}
                </span>
              )}
            </div>
            <Input
              id="clinical-chief-complaint"
              value={chiefComplaint}
              onChange={(event) => onChiefComplaintChange(event.target.value)}
              placeholder="Primary reason for today's visit..."
              className="h-10 rounded-xl border-slate-200/80 bg-slate-50/60 px-3.5 text-sm text-slate-900 shadow-none focus-visible:bg-white focus-visible:ring-1 focus-visible:ring-teal-600/30"
              disabled={disabled}
            />
          </section>

          {/* 2. Subjective / History of Present Illness */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                Subjective / History of Present Illness
              </h3>
              <span className="text-[11px] text-slate-400">Patient-reported</span>
            </div>
            <Textarea
              value={soapForm.subjective}
              onChange={(event) => setSoapField('subjective', event.target.value)}
              placeholder="History of presenting illness, onset, duration, associated symptoms, relevant negatives and past medical history..."
              rows={5}
              className={cn(noteFieldClass, 'min-h-32')}
              disabled={disabled}
            />
            {triageNote && (
              <div className="flex gap-2.5 rounded-xl border border-sky-200/70 bg-sky-50/50 px-3.5 py-2.5 text-xs text-slate-700">
                <Stethoscope className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                <div>
                  <span className="font-semibold text-slate-900">
                    Nurse triage handoff {visit?.triagedAt ? `(${formatVisitTime(visit.triagedAt)})` : ''}:{' '}
                  </span>
                  <span className="text-slate-600">{triageNote}</span>
                </div>
              </div>
            )}
          </section>

          {/* 3. Objective / Clinical Examination + Inline Triage Vitals Strip */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                Objective / Clinical Examination
              </h3>
              <span className="text-[11px] text-slate-400">
                {visit?.triagedAt ? 'Nurse Triage verified' : 'Physical exam'}
              </span>
            </div>

            {(vitals?.bloodPressure || vitals?.heartRate || vitals?.temperature || vitals?.respiratoryRate || vitals?.oxygenSaturation) && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
                {vitals?.bloodPressure && (
                  <span className="rounded-md bg-white border border-slate-200/80 px-2.5 py-1 font-mono text-xs text-slate-700">
                    BP: <strong className="text-slate-950">{vitals.bloodPressure}</strong> mmHg
                  </span>
                )}
                {vitals?.heartRate && (
                  <span className="rounded-md bg-white border border-slate-200/80 px-2.5 py-1 font-mono text-xs text-slate-700">
                    Pulse: <strong className="text-slate-950">{vitals.heartRate}</strong> bpm
                  </span>
                )}
                {vitals?.temperature && (
                  <span
                    className={cn(
                      'rounded-md border px-2.5 py-1 font-mono text-xs',
                      hasPyrexia
                        ? 'bg-amber-100 border-amber-300 text-amber-950 font-semibold'
                        : 'bg-white border-slate-200/80 text-slate-700',
                    )}
                  >
                    Temp: <strong>{vitals.temperature}°C</strong>{hasPyrexia ? ' (Pyrexia)' : ''}
                  </span>
                )}
                {vitals?.respiratoryRate && (
                  <span className="rounded-md bg-white border border-slate-200/80 px-2.5 py-1 font-mono text-xs text-slate-700">
                    RR: <strong className="text-slate-950">{vitals.respiratoryRate}</strong> /min
                  </span>
                )}
                {vitals?.oxygenSaturation && (
                  <span className="rounded-md bg-white border border-slate-200/80 px-2.5 py-1 font-mono text-xs text-slate-700">
                    SpO₂: <strong className="text-slate-950">{vitals.oxygenSaturation}%</strong>
                  </span>
                )}
              </div>
            )}

            <Textarea
              value={soapForm.objective}
              onChange={(event) => setSoapField('objective', event.target.value)}
              placeholder="General appearance, cardiovascular, respiratory, abdominal and focused systemic findings..."
              rows={5}
              className={cn(noteFieldClass, 'min-h-32')}
              disabled={disabled}
            />
          </section>

          {/* 4. Assessment & Working Diagnosis */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                Assessment &amp; Diagnosis
              </h3>
              <span className="text-[11px] text-slate-400">Primary clinical impression</span>
            </div>
            <div className="relative flex items-center">
              <Input
                id="clinical-diagnosis"
                value={soapForm.diagnosis}
                onChange={(event) => setSoapField('diagnosis', event.target.value)}
                placeholder="Primary working diagnosis (e.g. Plasmodium falciparum malaria, uncomplicated)"
                className="h-10 rounded-xl border-teal-200/90 bg-teal-50/40 pl-3.5 pr-24 text-sm font-medium text-slate-950 shadow-none focus-visible:bg-white focus-visible:ring-1 focus-visible:ring-teal-600/30"
                disabled={disabled}
              />
              <span className="pointer-events-none absolute right-2.5 rounded-md bg-teal-700 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                Primary
              </span>
            </div>
            <Textarea
              value={soapForm.assessment}
              onChange={(event) => setSoapField('assessment', event.target.value)}
              placeholder="Clinical reasoning, severity assessment, and differential diagnoses..."
              rows={3}
              className={cn(noteFieldClass, 'min-h-24')}
              disabled={disabled}
            />
          </section>

          {/* 5. Plan & Management */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-teal-800">
                Plan &amp; Management
              </h3>
              <span className="text-[11px] text-slate-400">Treatment &amp; follow-up</span>
            </div>
            <Textarea
              value={soapForm.plan}
              onChange={(event) => setSoapField('plan', event.target.value)}
              placeholder="Investigations ordered, medications prescribed, patient counseling, red-flag safety netting, and follow-up..."
              rows={5}
              className={cn(noteFieldClass, 'min-h-36')}
              disabled={disabled}
            />
            {treatmentPlanCount > 0 && onSyncTreatmentPlan && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onSyncTreatmentPlan}
                disabled={disabled}
                className="h-8 gap-1.5 text-xs text-teal-800 border-teal-200 bg-teal-50/50 hover:bg-teal-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Insert {treatmentPlanCount} bundled treatment plan{treatmentPlanCount === 1 ? '' : 's'} into note
              </Button>
            )}
          </section>
        </div>

        {/* Clean Sticky Encounter Footer */}
        <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white/95 backdrop-blur px-6 py-3.5">
          <div className="min-w-0 flex-1">
            {!disabled && closureBlockers.length > 0 ? (
              <div className="inline-flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => setShowBlockerDetails((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-left text-xs font-medium text-amber-800 hover:underline"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    Sign-off paused: {closureBlockers[0]}
                    {closureBlockers.length > 1 ? ` (+${closureBlockers.length - 1} more)` : ''}
                  </span>
                </button>
                {showBlockerDetails && closureBlockers.length > 1 && (
                  <ul className="list-disc pl-5 text-[11px] text-amber-700 space-y-0.5">
                    {closureBlockers.map((blocker, idx) => (
                      <li key={idx}>{blocker}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                Shortcuts: <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px]">Ctrl+S</kbd> Save draft ·{' '}
                <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px]">Ctrl+Enter</kbd> Complete visit
              </span>
            )}
          </div>

          <div className="ml-auto flex items-center gap-2">
            {onSaveDraft && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onSaveDraft}
                disabled={disabled || savePending}
                className="h-9 gap-1.5 text-xs border-slate-200"
              >
                {savePending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Save Draft
              </Button>
            )}
            {onCompleteVisit && (
              <Button
                type="button"
                size="sm"
                onClick={onCompleteVisit}
                disabled={disabled || !canCloseEncounter || completePending}
                className="h-9 gap-1.5 bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {completePending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                Complete Visit
              </Button>
            )}
          </div>
        </footer>
      </article>
    </div>
  );
}
