import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  ClipboardList,
  FileText,
  Stethoscope,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InsuranceStatusBadge } from '@/components/insurance/InsuranceStatusBadge';
import { cn } from '@/lib/utils';

interface ClinicalRibbonProps {
  patient: any;
  visit?: any;
  previousVisit?: any;
  latestResult?: any;
  isReadOnly?: boolean;
  isChartReview?: boolean;
  isDirty?: boolean;
  vitals: {
    bloodPressure?: string;
    heartRate?: number | string;
    temperature?: number | string;
    oxygenSaturation?: number | string;
  };
  onBackToQueue: () => void;
  onOpenHistory?: () => void;
  onOpenResults?: () => void;
}

const formatDate = (value?: string) => {
  if (!value) return 'Earlier visit';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Earlier visit';
  return date.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatTime = (value?: string) => {
  if (!value) return 'Today';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Today';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

export function ClinicalRibbon({
  patient,
  visit,
  previousVisit,
  latestResult,
  isReadOnly,
  isChartReview,
  isDirty,
  vitals,
  onBackToQueue,
  onOpenHistory,
  onOpenResults,
}: ClinicalRibbonProps) {
  const fullName = [patient?.firstName, patient?.lastName].filter(Boolean).join(' ').trim() || 'Unnamed Patient';
  const initials = `${patient?.firstName?.[0] || ''}${patient?.lastName?.[0] || ''}`.toUpperCase() || '?';
  const age = patient?.age || (() => {
    if (!patient?.dateOfBirth) return null;
    const birthDate = new Date(patient.dateOfBirth);
    if (Number.isNaN(birthDate.getTime())) return null;
    const now = new Date();
    let calculatedAge = now.getFullYear() - birthDate.getFullYear();
    const monthDifference = now.getMonth() - birthDate.getMonth();
    if (monthDifference < 0 || (monthDifference === 0 && now.getDate() < birthDate.getDate())) calculatedAge -= 1;
    return calculatedAge;
  })();
  const allergies = Array.isArray(patient?.allergies) ? patient.allergies.filter(Boolean) : [];
  const priorDoctor = previousVisit?.doctorId;
  const priorDoctorName = priorDoctor
    ? `Dr. ${[priorDoctor.firstName, priorDoctor.lastName].filter(Boolean).join(' ')}`
    : 'No prior visit';
  const latestResultLabel = latestResult
    ? `${latestResult.testName || latestResult.testCode || 'Result'} · ${latestResult.value || 'Ready'}${latestResult.unit ? ` ${latestResult.unit}` : ''}`
    : 'No results yet';

  return (
    <section className="shrink-0 border-b border-slate-200 bg-white">
      <div className="grid grid-cols-1 divide-y divide-slate-200 xl:grid-cols-[minmax(300px,1.2fr)_minmax(210px,.85fr)_minmax(0,1.55fr)] xl:divide-x xl:divide-y-0">
        {/* Identity & Safety */}
        <div className="flex min-w-0 items-center gap-3 px-4 py-2.5 md:px-5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onBackToQueue}
            className="h-8 w-8 shrink-0 rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            title="Return to clinic queue"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-teal-50 text-sm font-semibold text-teal-800 ring-1 ring-teal-100">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-950 md:text-lg">{fullName}</h1>
              <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-medium capitalize text-teal-800">
                {visit?.visitType?.replace(/_/g, ' ') || 'Outpatient'}
              </span>
              {isChartReview ? <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">Chart review</span> : null}
              {isReadOnly && !isChartReview ? <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">Signed / View only</span> : null}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-mono text-[11px]">{patient?.patientId || visit?.visitNumber || 'MRN N/A'}</span>
              {age !== null ? <span>· {age}y</span> : null}
              {patient?.gender ? <span className="capitalize">· {patient.gender}</span> : null}
              <span>·</span>
              {allergies.length > 0 ? (
                <span className="inline-flex items-center gap-1 rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-inset ring-red-200">
                  <AlertTriangle className="h-3 w-3" />
                  Allergy: {allergies.join(', ')}
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">NKDA</span>
              )}
              <InsuranceStatusBadge
                insurance={visit?.insurance ?? patient?.insurance}
                coverageType={visit?.consultationCoverageType}
                compact
                className="h-5 text-[10px]"
              />
            </div>
          </div>
        </div>

        {/* Today's Presenting Complaint */}
        <div className="hidden items-center gap-2.5 px-4 py-2.5 md:flex">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700">
            <FileText className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Chief complaint</p>
              <span className={cn('text-[10px] font-medium', isDirty ? 'text-amber-700' : 'text-emerald-700')}>
                {isDirty ? '● Unsaved draft' : '✓ Saved'}
              </span>
            </div>
            <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-slate-700">
              {visit?.chiefComplaint || 'No presenting complaint recorded yet.'}
            </p>
          </div>
        </div>

        {/* Story Context Strip: Prior Visit, Triage Vitals, Latest Result */}
        <div className="hidden sm:grid sm:grid-cols-3">
          <button
            type="button"
            onClick={onOpenHistory}
            className="flex min-w-0 items-center gap-2.5 border-r border-slate-100 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-700"><CalendarDays className="h-3.5 w-3.5" /></span>
            <span className="min-w-0">
              <span className="block text-[10px] text-slate-400">{previousVisit ? formatDate(previousVisit.createdAt) : 'History'}</span>
              <span className="block text-xs font-semibold text-slate-900">Last visit</span>
              <span className="block truncate text-[11px] text-slate-500">{previousVisit?.diagnosis || previousVisit?.chiefComplaint || priorDoctorName}</span>
            </span>
          </button>

          <div className="flex min-w-0 items-center gap-2.5 border-r border-slate-100 px-3.5 py-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700"><Stethoscope className="h-3.5 w-3.5" /></span>
            <span className="min-w-0">
              <span className="block text-[10px] text-slate-400">Triage {formatTime(visit?.triagedAt)}</span>
              <span className="block text-xs font-semibold font-mono text-slate-900">
                {vitals.bloodPressure ? `BP ${vitals.bloodPressure}` : 'Vitals'}
              </span>
              <span className="block truncate text-[11px] font-mono text-slate-500">
                <span className={Number(vitals.temperature) >= 37.8 ? 'rounded bg-amber-100 px-1 py-0.5 font-semibold text-amber-800' : ''}>
                  {vitals.temperature ? `${vitals.temperature}°C` : 'Temp —'}
                </span>
                {' · '}
                {vitals.oxygenSaturation ? `SpO₂ ${vitals.oxygenSaturation}%` : 'SpO₂ —'}
              </span>
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenResults}
            className="flex min-w-0 items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50"
          >
            <span className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
              latestResult ? 'bg-teal-50 text-teal-700' : 'bg-slate-100 text-slate-500'
            )}>
              <ClipboardList className="h-3.5 w-3.5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[10px] text-slate-400">{latestResult ? formatTime(latestResult.resulted_at || latestResult.createdAt) : 'LIS & RDT'}</span>
              <span className="block text-xs font-semibold text-slate-900">{latestResult ? 'Latest result' : 'Investigations'}</span>
              <span className="block truncate text-[11px] text-slate-500">{latestResultLabel}</span>
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
