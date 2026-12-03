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
import { Badge } from '@/components/ui/badge';
import { StatusDot } from '@/components/dashboard/DashboardKit';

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

  const tempAlert = Number(vitals.temperature) >= 37.8;

  return (
    <section className="shrink-0 border-b bg-card">
      <div className="grid grid-cols-1 divide-y xl:grid-cols-[minmax(300px,1.2fr)_minmax(210px,.85fr)_minmax(0,1.55fr)] xl:divide-x xl:divide-y-0">
        {/* Identity & Safety */}
        <div className="flex min-w-0 items-center gap-3 px-4 py-2.5 md:px-5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onBackToQueue}
            className="h-8 w-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
            title="Return to clinic queue"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-muted-foreground">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-semibold tracking-tight text-foreground md:text-lg">{fullName}</h1>
              <Badge variant="neutral" className="px-1.5 py-0 capitalize">
                {visit?.visitType?.replace(/_/g, ' ') || 'Outpatient'}
              </Badge>
              {isChartReview ? <Badge variant="info" className="px-1.5 py-0">Chart review</Badge> : null}
              {isReadOnly && !isChartReview ? <Badge variant="warning" className="px-1.5 py-0">Signed, view only</Badge> : null}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-mono">{patient?.patientId || visit?.visitNumber || 'MRN N/A'}</span>
              {age !== null ? <span>· {age}y</span> : null}
              {patient?.gender ? <span className="capitalize">· {patient.gender}</span> : null}
              <span>·</span>
              {allergies.length > 0 ? (
                <span className="inline-flex items-center gap-1 rounded border border-critical/30 bg-critical/10 px-1.5 py-0.5 font-semibold text-critical">
                  <AlertTriangle className="h-3 w-3" />
                  Allergy: {allergies.join(', ')}
                </span>
              ) : (
                <span>NKDA</span>
              )}
              <InsuranceStatusBadge
                insurance={visit?.insurance ?? patient?.insurance}
                coverageType={visit?.consultationCoverageType}
                compact
                className="h-5 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Today's Presenting Complaint */}
        <div className="hidden items-center gap-2.5 px-4 py-2.5 md:flex">
          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">Chief complaint</p>
              {isDirty ? (
                <StatusDot tone="warning">Unsaved draft</StatusDot>
              ) : (
                <StatusDot tone="success">Saved</StatusDot>
              )}
            </div>
            <p className="mt-0.5 line-clamp-2 text-sm leading-5 text-foreground">
              {visit?.chiefComplaint || 'No presenting complaint recorded yet.'}
            </p>
          </div>
        </div>

        {/* Story Context Strip: Prior Visit, Triage Vitals, Latest Result */}
        <div className="hidden divide-x sm:grid sm:grid-cols-3">
          <button
            type="button"
            onClick={onOpenHistory}
            className="flex min-w-0 items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/50"
          >
            <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0">
              <span className="block text-xs text-muted-foreground">{previousVisit ? formatDate(previousVisit.createdAt) : 'History'}</span>
              <span className="block text-sm font-medium text-foreground">Last visit</span>
              <span className="block truncate text-xs text-muted-foreground">{previousVisit?.diagnosis || previousVisit?.chiefComplaint || priorDoctorName}</span>
            </span>
          </button>

          <div className="flex min-w-0 items-center gap-2.5 px-3.5 py-2.5">
            <Stethoscope className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0">
              <span className="block text-xs text-muted-foreground">Triage {formatTime(visit?.triagedAt)}</span>
              <span className="block font-mono text-sm font-medium tabular-nums text-foreground">
                {vitals.bloodPressure ? `BP ${vitals.bloodPressure}` : 'Vitals'}
              </span>
              <span className="block truncate font-mono text-xs tabular-nums text-muted-foreground">
                <span className={cn(tempAlert && 'rounded bg-warning/10 px-1 py-0.5 font-semibold text-warning')}>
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
            className="flex min-w-0 items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-muted/50"
          >
            <ClipboardList className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0">
              <span className="block text-xs text-muted-foreground">{latestResult ? formatTime(latestResult.resulted_at || latestResult.createdAt) : 'Lab and rapid tests'}</span>
              <span className="block text-sm font-medium text-foreground">{latestResult ? 'Latest result' : 'Investigations'}</span>
              <span className="block truncate text-xs text-muted-foreground">{latestResultLabel}</span>
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
