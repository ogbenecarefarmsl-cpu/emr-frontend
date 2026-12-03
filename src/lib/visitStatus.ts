/**
 * One place that says what each visit status and triage priority means on screen.
 * Every role uses these so a status looks and reads the same everywhere.
 */
import type { VisitStatus } from '@/types/visit';

export type StatusTone = 'neutral' | 'success' | 'warning' | 'critical' | 'info';

export interface StatusMeta {
  label: string;
  tone: StatusTone;
  /** Index into JOURNEY_STEPS for where the visit currently is */
  stage: number;
}

export const JOURNEY_STEPS = ['Paid', 'Triage', 'Doctor', 'Lab & pharmacy', 'Results', 'Done'] as const;

export const VISIT_STATUS_META: Record<VisitStatus, StatusMeta> = {
  waiting_payment: { label: 'Awaiting payment', tone: 'warning', stage: 0 },
  awaiting_triage: { label: 'Waiting for triage', tone: 'warning', stage: 1 },
  in_queue: { label: 'Waiting for doctor', tone: 'warning', stage: 2 },
  in_consultation: { label: 'With doctor', tone: 'info', stage: 2 },
  awaiting_lab: { label: 'Lab unpaid', tone: 'warning', stage: 3 },
  awaiting_pharmacy: { label: 'Pharmacy unpaid', tone: 'warning', stage: 3 },
  awaiting_results: { label: 'Waiting for results', tone: 'neutral', stage: 3 },
  results_ready: { label: 'Results ready', tone: 'success', stage: 4 },
  awaiting_dispensing: { label: 'Waiting for medicines', tone: 'neutral', stage: 3 },
  awaiting_doctor_review: { label: 'Needs doctor review', tone: 'info', stage: 4 },
  admitted: { label: 'Admitted', tone: 'info', stage: 5 },
  referred: { label: 'Referred', tone: 'neutral', stage: 5 },
  completed: { label: 'Completed', tone: 'success', stage: 6 },
  cancelled: { label: 'Cancelled', tone: 'neutral', stage: 0 },
};

export function getVisitStatusMeta(status?: string | null): StatusMeta {
  return VISIT_STATUS_META[(status || '') as VisitStatus] ?? { label: status ? humanize(status) : 'Unknown', tone: 'neutral', stage: 0 };
}

export type TriagePriority = 'emergency' | 'urgent' | 'high' | 'normal' | 'low';

export interface PriorityMeta {
  label: string;
  tone: StatusTone;
  /** Lower sorts first */
  rank: number;
  /** Whether to show a chip at all (normal and low are not worth a chip) */
  show: boolean;
}

const PRIORITY_META: Record<TriagePriority, PriorityMeta> = {
  emergency: { label: 'Emergency', tone: 'critical', rank: 0, show: true },
  urgent: { label: 'Urgent', tone: 'critical', rank: 1, show: true },
  high: { label: 'High priority', tone: 'warning', rank: 2, show: true },
  normal: { label: 'Normal', tone: 'neutral', rank: 3, show: false },
  low: { label: 'Low', tone: 'neutral', rank: 4, show: false },
};

export function getPriorityMeta(priority?: string | null): PriorityMeta {
  return PRIORITY_META[(priority || 'normal') as TriagePriority] ?? PRIORITY_META.normal;
}

function humanize(value: string): string {
  const text = value.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Minimal shape of a populated patient on a visit */
export interface VisitPatientLike {
  _id?: string;
  id?: string;
  patientId?: string;
  firstName?: string;
  lastName?: string;
  age?: number;
  gender?: string;
  allergies?: string[];
}

export function getVisitPatient(visit: { patientId?: unknown } | null | undefined): VisitPatientLike | null {
  const p = visit?.patientId;
  return p && typeof p === 'object' ? (p as VisitPatientLike) : null;
}

export function patientDisplayName(patient: VisitPatientLike | null | undefined): string {
  const name = [patient?.firstName, patient?.lastName].filter(Boolean).join(' ').trim();
  return name || 'Unnamed patient';
}

export function patientInitials(patient: VisitPatientLike | null | undefined): string {
  const initials = [patient?.firstName, patient?.lastName]
    .filter(Boolean)
    .map((part) => String(part).trim().charAt(0).toUpperCase())
    .join('');
  return initials || '?';
}

export function patientAgeSex(patient: VisitPatientLike | null | undefined): string {
  const parts: string[] = [];
  if (typeof patient?.age === 'number') parts.push(`${patient.age} y`);
  if (patient?.gender) parts.push(String(patient.gender).charAt(0).toUpperCase());
  return parts.join(' · ');
}

/** "12 min", "1 h 5 min" since an ISO time; empty string when unknown */
export function minutesSince(iso?: string | null, now: number = Date.now()): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const mins = Math.max(0, Math.round((now - then) / 60000));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
