import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { patientAllergyList } from '@/lib/drugSafety';
import { JourneyStepper } from './JourneyStepper';
import { StatusChip } from './StatusChip';
import {
  getVisitPatient,
  patientAgeSex,
  patientDisplayName,
  patientInitials,
  type VisitPatientLike,
} from '@/lib/visitStatus';

interface PatientBannerProps {
  /** A visit with a populated patientId, or pass `patient` directly */
  visit?: { patientId?: unknown; status?: string; visitNumber?: string } | null;
  patient?: VisitPatientLike | null;
  /** Payment or insurance line, e.g. "Self-pay" or the scheme name */
  coverage?: ReactNode;
  /** Overrides the status chip text (e.g. "In room · 14 min") */
  statusLabel?: string;
  /** Right-hand actions and meta (timer, save state, buttons) */
  actions?: ReactNode;
  showJourney?: boolean;
  className?: string;
}

/**
 * The same patient header on every clinical screen: who, allergy, where they are in the visit.
 * Allergy is always shown, either in critical red or as "No known allergies".
 */
export function PatientBanner({ visit, patient: patientProp, coverage, statusLabel, actions, showJourney = true, className }: PatientBannerProps) {
  const patient = patientProp ?? getVisitPatient(visit);
  const allergies = patientAllergyList(patient);
  const meta = [patientAgeSex(patient), patient?.patientId, coverage].filter(Boolean);

  return (
    <section aria-label="Patient" className={cn('space-y-3 border-b bg-card px-4 py-3 md:px-5', className)}>
      <div className="flex flex-wrap items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent font-semibold text-accent-foreground"
        >
          {patientInitials(patient)}
        </span>
        <div className="min-w-0 flex-1 basis-60">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="max-w-full truncate text-lg font-semibold">{patientDisplayName(patient)}</h1>
            {visit?.status && <StatusChip status={visit.status} label={statusLabel} />}
          </div>
          {meta.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {meta.map((part, index) => (
                <span key={index}>
                  {index > 0 && ' · '}
                  {part}
                </span>
              ))}
            </p>
          )}
        </div>
        {allergies.length > 0 ? (
          <span
            className="inline-flex max-w-[280px] items-center gap-1.5 rounded-md bg-critical/10 px-3 py-1.5 text-sm font-semibold text-critical"
            title={allergies.join(', ')}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Allergy: {allergies.join(', ')}</span>
          </span>
        ) : (
          <span className="inline-flex items-center rounded-md bg-muted px-3 py-1.5 text-sm text-muted-foreground">
            No known allergies
          </span>
        )}
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {showJourney && visit?.status && <JourneyStepper status={visit.status} />}
    </section>
  );
}
