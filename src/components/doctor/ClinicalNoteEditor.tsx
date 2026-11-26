import { useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  ClipboardPenLine,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
  label: string;
  complaint: string;
  subjective: string;
  objective: string;
  assessment: string;
  diagnosis: string;
  plan: string;
}> = [
  {
    id: 'general_opd',
    label: 'General Outpatient Visit',
    complaint: '',
    subjective: 'Onset & duration:\nAssociated symptoms:\nRelevant negatives:\nPast medical / drug history:',
    objective: 'General: Alert, oriented, in no acute distress.\nChest: Clear to auscultation bilaterally.\nCVS: S1 + S2 normal, no murmurs.\nAbdomen: Soft, non-tender.',
    assessment: '',
    diagnosis: '',
    plan: '1. Investigations:\n2. Medications:\n3. Return immediately if danger signs develop.',
  },
  {
    id: 'febrile_malaria',
    label: 'Acute Febrile Illness / Malaria',
    complaint: 'Fever, headache, and generalized body aches',
    subjective: 'History of intermittent fever with chills/rigors, headache, joint pains, and malaise.\nNo neck stiffness, convulsions, dark urine, or persistent vomiting.',
    objective: 'General: Febrile to touch, alert, not pale, anicteric, well hydrated.\nChest: Clear bilaterally.\nAbdomen: Soft, no hepatosplenomegaly.',
    assessment: 'Acute uncomplicated febrile illness — suspect malaria vs. enteric fever.',
    diagnosis: 'Uncomplicated malaria',
    plan: '1. Bedside Malaria RDT / LIS Full Blood Count.\n2. Weight-appropriate ACT regimen + antipyretic (Paracetamol).\n3. Oral hydration; review with results or return if danger signs.',
  },
  {
    id: 'urti_respiratory',
    label: 'Respiratory Tract Infection',
    complaint: 'Cough, sore throat, and nasal congestion',
    subjective: 'Cough for ___ days, productive/dry, associated with coryza/sore throat.\nNo resting dyspnea, hemoptysis, or pleuritic chest pain.',
    objective: 'General: Comfortable at rest, SpO₂ normal on room air, no intercostal recession.\nENT: Pharynx mildly erythematous, no exudates.\nChest: Good air entry bilaterally, no focal crepitations or wheeze.',
    assessment: 'Acute upper / lower respiratory tract infection.',
    diagnosis: 'Acute respiratory tract infection',
    plan: '1. Symptomatic care, warm fluids, analgesic/antipyretic.\n2.Targeted antimicrobial therapy only if bacterial features confirmed.\n3. Follow up in 3–5 days if not improving.',
  },
  {
    id: 'htn_dm_followup',
    label: 'Hypertension / Diabetes Review',
    complaint: 'Routine chronic care follow-up & medication refill',
    subjective: 'Medication adherence: Good / missed doses ___.\nNo chest pain, exertional dyspnea, visual blur, polyuria, or pedal edema.',
    objective: 'General: Well-looking, no peripheral edema.\nCVS: Regular rhythm, normal heart sounds.\nChest: Basal lung fields clear.',
    assessment: 'Chronic hypertension / glycemic control review.',
    diagnosis: 'Essential hypertension — follow-up',
    plan: '1. Check bedside blood glucose / LIS renal & lipid profile if due.\n2. Continue / titrate antihypertensive & glycemic medications.\n3. Low-salt diet, daily brisk walk, follow-up in 4 weeks.',
  },
  {
    id: 'anc_antenatal',
    label: 'Antenatal Care (ANC) Visit',
    complaint: 'Routine antenatal check-up',
    subjective: 'Gestational age: ___ weeks. Good fetal movements felt.\nNo vaginal bleeding, liquor drainage, severe headache, epigastric pain, or blurred vision.',
    objective: 'General: Not pale, no pedal edema.\nObstetric exam: Symphysis-fundal height ___ cm, fetal heart rate regular.\nUrine dipstick: Protein ___, Glucose ___.',
    assessment: 'Routine uncomplicated antenatal visit.',
    diagnosis: 'Supervision of normal pregnancy',
    plan: '1. Continue Iron + Folic acid supplementation and IPTp per schedule.\n2. ANC screening labs via LIS if due.\n3. Birth preparedness & danger-sign counseling; next ANC date scheduled.',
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
  'min-h-24 resize-y rounded-lg border border-transparent bg-slate-50/50 px-3 py-2 text-[15px] leading-7 text-slate-800 shadow-none placeholder:text-slate-400 focus-visible:border-teal-500/30 focus-visible:bg-white focus-visible:ring-1 focus-visible:ring-teal-500/20 disabled:cursor-default disabled:opacity-100';

const formatVisitDate = (value?: string) => {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleDateString([], { day: '2-digit', month: 'long', year: 'numeric' });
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

  const setSoapField = (field: keyof SoapForm, value: string) => {
    onSoapFormChange({ ...soapForm, [field]: value });
  };

  const applyTemplate = (templateId: string) => {
    const tpl = SOAP_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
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

  const triageSummary = [
    triagePriority ? triagePriority.replace('esi_', 'ESI ').replace(/_/g, ' ') : null,
    vitals?.temperature ? `${vitals.temperature}°C` : null,
    vitals?.bloodPressure ? `BP ${vitals.bloodPressure}` : null,
    vitals?.oxygenSaturation ? `SpO₂ ${vitals.oxygenSaturation}%` : null,
  ].filter(Boolean).join(' · ');

  return (
    <article className="min-h-full bg-white">
      <header className="border-b border-slate-200 px-5 py-3.5 md:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-slate-950">Consultation Note</h2>
              <span className="text-xs text-slate-400">·</span>
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <CalendarDays className="h-3.5 w-3.5" /> {formatVisitDate(visit?.createdAt)}
              </span>
              {formatVisitTime(visit?.consultationStartedAt || visit?.createdAt) ? (
                <span className="text-xs text-slate-500">{formatVisitTime(visit?.consultationStartedAt || visit?.createdAt)}</span>
              ) : null}
              {chartReviewMode ? <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">Read-only chart review</span> : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Keep key clinical order actions reachable when Companion drawer is collapsed or on smaller screens */}
            {!disabled && (
              <div className={cn('flex items-center gap-1', !drawerCollapsed && 'lg:hidden')}>
                {onOpenLab && (
                  <Button type="button" variant="outline" size="sm" onClick={onOpenLab} className="h-8 gap-1 text-xs">
                    <FlaskConical className="h-3.5 w-3.5 text-blue-600" /> LIS Lab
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

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs" disabled={disabled}>
                  <ClipboardPenLine className="h-3.5 w-3.5" /> Clinical Template <ChevronDown className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-xs">Insert SOAP Starter</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {SOAP_TEMPLATES.map((tpl) => (
                  <DropdownMenuItem key={tpl.id} onClick={() => applyTemplate(tpl.id)} className="text-xs cursor-pointer">
                    {tpl.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {onOpenContext ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenContext}
                className={cn('h-8 gap-1.5 text-xs', !drawerCollapsed && 'lg:hidden')}
              >
                <PanelRightOpen className="h-3.5 w-3.5" /> Companion
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <div className="divide-y divide-slate-200 px-5 md:px-7">
        <NoteSection label="Subjective" subtitle="History & symptoms" icon={<ClipboardPenLine className="h-4 w-4" />}>
          <div className="space-y-3">
            <div>
              <label htmlFor="clinical-chief-complaint" className="mb-1 block text-xs font-medium text-slate-600">Presenting complaint</label>
              <Input
                id="clinical-chief-complaint"
                value={chiefComplaint}
                onChange={(event) => onChiefComplaintChange(event.target.value)}
                placeholder="Main reason for today's visit"
                className="h-9 border-slate-200 bg-slate-50/70 px-3 text-sm shadow-none focus-visible:bg-white focus-visible:ring-1 focus-visible:ring-teal-500/30"
                disabled={disabled}
              />
            </div>
            <Textarea
              value={soapForm.subjective}
              onChange={(event) => setSoapField('subjective', event.target.value)}
              placeholder="History of presenting illness, onset, duration, associated symptoms, relevant negatives and background history…"
              rows={5}
              className={cn(noteFieldClass, 'min-h-32')}
              disabled={disabled}
            />
            {(triageNote || triageSummary) ? (
              <div className="flex gap-3 rounded-lg border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5 text-sm text-slate-700">
                <Stethoscope className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">Nurse triage handoff {visit?.triagedAt ? `(${formatVisitTime(visit.triagedAt)})` : ''}</p>
                  <p className="mt-0.5 text-xs leading-5 text-slate-600">{triageNote || 'Triage observations recorded.'}{triageSummary ? ` · ${triageSummary}` : ''}</p>
                </div>
              </div>
            ) : null}
          </div>
        </NoteSection>

        <NoteSection label="Objective" subtitle="Physical exam" icon={<Stethoscope className="h-4 w-4" />}>
          <Textarea
            value={soapForm.objective}
            onChange={(event) => setSoapField('objective', event.target.value)}
            placeholder="General appearance, focused examination, systemic findings and relevant bedside observations…"
            rows={5}
            className={cn(noteFieldClass, 'min-h-32')}
            disabled={disabled}
          />
        </NoteSection>

        <NoteSection label="Assessment" subtitle="Clinical impression" icon={<ClipboardPenLine className="h-4 w-4" />}>
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-[140px_minmax(0,1fr)] sm:items-center">
              <label htmlFor="clinical-diagnosis" className="text-xs font-medium text-slate-600">Working diagnosis</label>
              <Input
                id="clinical-diagnosis"
                value={soapForm.diagnosis}
                onChange={(event) => setSoapField('diagnosis', event.target.value)}
                placeholder="e.g. Uncomplicated malaria"
                className="h-9 border-slate-200 bg-slate-50/70 text-sm shadow-none focus-visible:bg-white"
                disabled={disabled}
              />
            </div>
            <Textarea
              value={soapForm.assessment}
              onChange={(event) => setSoapField('assessment', event.target.value)}
              placeholder="Clinical reasoning, severity assessment, and differential diagnoses…"
              rows={4}
              className={cn(noteFieldClass, 'min-h-24')}
              disabled={disabled}
            />
          </div>
        </NoteSection>

        <NoteSection label="Plan" subtitle="Treatment & follow-up" icon={<CheckCircle2 className="h-4 w-4" />}>
          <div className="space-y-3">
            <Textarea
              value={soapForm.plan}
              onChange={(event) => setSoapField('plan', event.target.value)}
              placeholder="Investigations ordered, medications prescribed, patient counseling, safety-net advice, and follow-up…"
              rows={6}
              className={cn(noteFieldClass, 'min-h-36')}
              disabled={disabled}
            />
            {treatmentPlanCount > 0 && onSyncTreatmentPlan ? (
              <Button type="button" size="sm" variant="outline" onClick={onSyncTreatmentPlan} disabled={disabled} className="h-8 gap-1.5 text-xs text-teal-800 border-teal-200 bg-teal-50/50 hover:bg-teal-50">
                <RefreshCw className="h-3.5 w-3.5" /> Insert {treatmentPlanCount} bundled treatment plan{treatmentPlanCount === 1 ? '' : 's'} into note
              </Button>
            ) : null}
          </div>
        </NoteSection>
      </div>

      <footer className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white/95 backdrop-blur px-5 py-3 md:px-7">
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
              Shortcuts: <kbd className="rounded border bg-slate-50 px-1 py-0.5 font-mono text-[10px]">Ctrl+S</kbd> Save draft · <kbd className="rounded border bg-slate-50 px-1 py-0.5 font-mono text-[10px]">Ctrl+Enter</kbd> Sign &amp; close
            </span>
          )}
        </div>

        <div className="ml-auto flex items-center gap-2">
          {onSaveDraft ? (
            <Button type="button" variant="outline" size="sm" onClick={onSaveDraft} disabled={disabled || savePending} className="h-9 gap-1.5 text-xs">
              {savePending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} Save draft
            </Button>
          ) : null}
          {onCompleteVisit ? (
            <Button
              type="button"
              size="sm"
              onClick={onCompleteVisit}
              disabled={disabled || !canCloseEncounter || completePending}
              className="h-9 gap-1.5 bg-teal-700 px-4 text-xs text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {completePending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Sign &amp; Complete
            </Button>
          ) : null}
        </div>
      </footer>
    </article>
  );
}

function NoteSection({
  label,
  subtitle,
  icon,
  children,
}: {
  label: string;
  subtitle: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-3 py-4 md:grid-cols-[148px_minmax(0,1fr)] md:gap-6">
      <div className="flex items-start gap-2 pt-1 text-slate-600">
        <span className="mt-0.5 text-teal-700">{icon}</span>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-800">{label}</h3>
          <p className="mt-0.5 text-[11px] leading-4 text-slate-400">{subtitle}</p>
        </div>
      </div>
      <div className="min-w-0">
        {children}
      </div>
    </section>
  );
}
