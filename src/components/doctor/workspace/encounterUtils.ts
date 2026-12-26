import { getVisitPatient, minutesSince, patientDisplayName } from '@/lib/visitStatus';
import type { StatusTone } from '@/lib/visitStatus';

export type AnyVisit = Record<string, any>;

export const visitKey = (v: AnyVisit | null | undefined) => String(v?._id ?? v?.id ?? '');

export const visitPatientName = (v: AnyVisit | null | undefined) => patientDisplayName(getVisitPatient(v));
export const visitFirstName = (v: AnyVisit | null | undefined) => getVisitPatient(v)?.firstName || 'Patient';

/** Where the patient physically is, as the encounter strip shows it. */
export type EncounterState = 'room' | 'parked' | 'results';

const RESULT_STATUSES = ['results_ready', 'awaiting_doctor_review'];

export function encounterState(visit: AnyVisit): EncounterState {
  if (visit.presence === 'in_room') return 'room';
  if (RESULT_STATUSES.includes(visit.status)) return 'results';
  return 'parked';
}

export function clockTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

/** "In room · 14 min", "Waiting for lab · since 09:27", "Results back" */
export function encounterLabel(visit: AnyVisit, now: number): string {
  const state = encounterState(visit);
  if (state === 'room') {
    const since = minutesSince(visit.presenceChangedAt ?? visit.consultationStartedAt, now);
    return since ? `In room · ${since}` : 'In room';
  }
  if (state === 'results') return 'Results back';
  const where =
    visit.status === 'awaiting_lab' || visit.status === 'awaiting_results'
      ? 'Waiting for lab'
      : visit.status === 'awaiting_pharmacy' || visit.status === 'awaiting_dispensing'
        ? 'At pharmacy'
        : 'Parked';
  const since = clockTime(visit.presenceChangedAt);
  return since ? `${where} · since ${since}` : where;
}

export const ENCOUNTER_TONE: Record<EncounterState, StatusTone> = { room: 'info', parked: 'neutral', results: 'success' };

/* ---------- SOAP note ---------- */

export interface NoteDraft {
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  /** Each diagnosis is one entry; stored on the visit joined with "; " */
  diagnoses: string[];
}

export const DIAGNOSIS_SEPARATOR = '; ';

export function splitDiagnoses(value?: string | null): string[] {
  return String(value ?? '')
    .split(/;|\n/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function noteFromVisit(visit: AnyVisit): NoteDraft {
  return {
    subjective: visit.subjectiveNotes ?? '',
    objective: visit.objectiveNotes ?? '',
    assessment: visit.assessmentNotes ?? '',
    plan: visit.planNotes ?? '',
    diagnoses: splitDiagnoses(visit.diagnosis),
  };
}

export function draftPayload(note: NoteDraft) {
  return {
    subjectiveNotes: note.subjective,
    objectiveNotes: note.objective,
    assessmentNotes: note.assessment,
    planNotes: note.plan,
    diagnosis: note.diagnoses.join(DIAGNOSIS_SEPARATOR),
  };
}

/** Common outpatient diagnoses offered as one-tap suggestions. */
export const COMMON_DIAGNOSES = [
  'Malaria, uncomplicated (B54)',
  'Typhoid fever (A01.0)',
  'Upper respiratory tract infection (J06.9)',
  'Pneumonia (J18.9)',
  'Gastroenteritis (A09)',
  'Dehydration (E86.0)',
  'Urinary tract infection (N39.0)',
  'Hypertension (I10)',
  'Type 2 diabetes (E11.9)',
  'Peptic ulcer disease (K27.9)',
  'Anaemia (D64.9)',
  'Skin infection (L08.9)',
];

/* ---------- Vitals ---------- */

export interface VitalReading {
  key: string;
  label: string;
  value: string;
  unit: string;
  flag?: 'High' | 'Low';
}

export function readVitals(visit: AnyVisit): VitalReading[] {
  const out: VitalReading[] = [];
  const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
  const bp = typeof visit.bloodPressure === 'string' ? visit.bloodPressure : '';
  if (bp) {
    const [sys, dia] = bp.split('/').map(Number);
    out.push({ key: 'bp', label: 'BP', value: bp, unit: 'mmHg', flag: sys >= 140 || dia >= 90 ? 'High' : sys && sys < 90 ? 'Low' : undefined });
  }
  const hr = num(visit.heartRate);
  if (hr !== null) out.push({ key: 'hr', label: 'Pulse', value: String(hr), unit: '/min', flag: hr > 100 ? 'High' : hr < 50 ? 'Low' : undefined });
  const t = num(visit.temperature);
  if (t !== null) out.push({ key: 't', label: 'Temp', value: String(t), unit: '°C', flag: t >= 37.5 ? 'High' : t < 35.5 ? 'Low' : undefined });
  const spo2 = num(visit.oxygenSaturation);
  if (spo2 !== null) out.push({ key: 'spo2', label: 'SpO₂', value: String(spo2), unit: '%', flag: spo2 < 94 ? 'Low' : undefined });
  const rr = num(visit.respiratoryRate);
  if (rr !== null) out.push({ key: 'rr', label: 'Resp. rate', value: String(rr), unit: '/min', flag: rr > 24 ? 'High' : rr < 10 ? 'Low' : undefined });
  const wt = num(visit.weight);
  if (wt !== null) out.push({ key: 'wt', label: 'Weight', value: String(wt), unit: 'kg' });
  const ht = num(visit.height);
  if (ht !== null) out.push({ key: 'ht', label: 'Height', value: String(ht), unit: 'cm' });
  return out;
}

export function vitalsSentence(vitals: VitalReading[]): string {
  return vitals.map((v) => `${v.label} ${v.value}${v.unit === '%' || v.unit === '°C' ? '' : ' '}${v.unit}`).join(', ');
}

/* ---------- Orders and results from the patient chart ---------- */

const idOf = (value: unknown) => String((value as any)?._id ?? value ?? '');

export interface VisitOrderLine {
  id: string;
  category: 'Lab' | 'Medicine' | 'Procedure' | 'Plan' | 'Other';
  name: string;
  status: string;
  tone: StatusTone;
  unpaid: boolean;
  amount: number;
  /** An unpaid procedure nobody has started: the doctor can still withdraw it */
  cancellable?: boolean;
}

function orderStatusMeta(order: AnyVisit): { status: string; tone: StatusTone; unpaid: boolean } {
  const status = String(order.status ?? '');
  const paid = order.paymentStatus === 'paid' || (status && !['awaiting_payment', 'pending'].includes(status));
  if (status === 'cancelled') return { status: 'Cancelled', tone: 'neutral', unpaid: false };
  if (order.orderType === 'procedure') {
    // Emergencies are done before payment, so "done" and "paid" are separate facts here.
    const owes = order.paymentStatus !== 'paid';
    if (status === 'completed') return { status: owes ? 'Done · not paid' : 'Done', tone: owes ? 'warning' : 'success', unpaid: owes };
    if (!owes) return { status: 'Paid · with nurse', tone: 'info', unpaid: false };
    return { status: order.priority === 'stat' ? 'Emergency · with nurse' : 'Awaiting payment', tone: 'warning', unpaid: true };
  }
  if (!paid) return { status: 'Awaiting payment', tone: 'warning', unpaid: true };
  if (status === 'completed' || status === 'dispensed') return { status: 'Done', tone: 'success', unpaid: false };
  if (status === 'processing') return { status: 'Paid · in lab', tone: 'info', unpaid: false };
  if (status === 'collected') return { status: 'Paid · sample taken', tone: 'info', unpaid: false };
  if (status === 'pending_collection') return { status: 'Paid · sample due', tone: 'info', unpaid: false };
  return { status: 'Paid', tone: 'info', unpaid: false };
}

export function visitOrderLines(chart: AnyVisit | null | undefined, visitId: string): VisitOrderLine[] {
  if (!chart) return [];
  const lines: VisitOrderLine[] = [];
  for (const order of (Array.isArray(chart.orders) ? chart.orders : []) as AnyVisit[]) {
    if (idOf(order.visitId) !== visitId) continue;
    const meta = orderStatusMeta(order);
    const tests: AnyVisit[] = order.orderTests ?? order.tests ?? [];
    const name = tests.map((t) => t.testName ?? t.name ?? t.testCode).filter(Boolean).join(', ') || order.orderNumber || 'Lab order';
    const type = order.orderType ?? 'lab';
    lines.push({
      id: idOf(order),
      category: type === 'lab' ? 'Lab' : type === 'pharmacy' ? 'Medicine' : type === 'procedure' ? 'Procedure' : 'Other',
      name,
      ...meta,
      cancellable: type === 'procedure' && order.status === 'awaiting_payment' && !Number(order.amountPaid) && !tests.some((t) => t.status === 'completed'),
      amount: Number(order.balance ?? order.total ?? 0) || 0,
    });
  }
  for (const rx of (Array.isArray(chart.prescriptions) ? chart.prescriptions : []) as AnyVisit[]) {
    if (idOf(rx.visitId) !== visitId) continue;
    const items: AnyVisit[] = rx.items ?? [];
    const status = String(rx.status ?? 'pending');
    const unpaid = rx.paymentStatus ? rx.paymentStatus !== 'paid' : status === 'pending';
    lines.push({
      id: idOf(rx),
      category: 'Medicine',
      name: items.map((i) => i.medicationName).filter(Boolean).join(', ') || 'Prescription',
      status: status === 'cancelled' ? 'Cancelled' : ['dispensed', 'completed'].includes(status) ? 'Dispensed' : status === 'administering' ? 'Being given' : unpaid ? 'Awaiting payment' : 'Paid · at pharmacy',
      tone: status === 'cancelled' ? 'neutral' : ['dispensed', 'completed'].includes(status) ? 'success' : unpaid ? 'warning' : 'info',
      unpaid: unpaid && status !== 'cancelled',
      amount: Number(rx.balance ?? rx.totalAmount ?? 0) || 0,
    });
  }
  return lines;
}

export interface VisitResultLine {
  id: string;
  test: string;
  value: string;
  unit?: string;
  range?: string;
  flag?: string;
  flagLabel?: string;
  tone: StatusTone;
  critical: boolean;
}

export function flagMeta(flag?: string | null): { label?: string; tone: StatusTone; critical: boolean } {
  switch (flag) {
    case 'critical_high':
      return { label: 'Critical high', tone: 'critical', critical: true };
    case 'critical_low':
      return { label: 'Critical low', tone: 'critical', critical: true };
    case 'critical':
      return { label: 'Critical', tone: 'critical', critical: true };
    case 'high':
      return { label: 'High', tone: 'warning', critical: false };
    case 'low':
      return { label: 'Low', tone: 'warning', critical: false };
    case 'normal':
      return { label: 'Normal', tone: 'neutral', critical: false };
    default:
      return { tone: 'neutral', critical: false };
  }
}

const RDT_LABELS: Record<string, string> = {
  malaria: 'Malaria RDT',
  typhoid: 'Typhoid RDT',
  blood_glucose: 'Blood glucose',
  urine_dipstick: 'Urine dipstick',
  pregnancy_test: 'Pregnancy test',
  hiv_rdt: 'HIV RDT',
  syphilis_rdt: 'Syphilis RDT',
  hepb_rdt: 'Hepatitis B RDT',
};

export function visitResults(chart: AnyVisit | null | undefined, visit: AnyVisit): { results: VisitResultLine[]; pending: Array<{ id: string; test: string; where: string }> } {
  const visitId = visitKey(visit);
  const results: VisitResultLine[] = [];
  const pending: Array<{ id: string; test: string; where: string }> = [];

  (visit.rapidTestResults ?? []).forEach((rt: AnyVisit, index: number) => {
    const positive = rt.result === 'positive';
    const value = rt.value ?? (rt.result ? (positive ? 'Positive' : 'Negative') : '');
    results.push({
      id: `rdt-${index}`,
      test: RDT_LABELS[rt.testType] ?? String(rt.testType ?? 'Rapid test').replace(/_/g, ' '),
      value: String(value) + (rt.parasiteCount ? ` (${rt.parasiteCount}/µL)` : ''),
      unit: rt.unit,
      range: 'Bedside test',
      flag: positive ? 'high' : 'normal',
      flagLabel: positive ? 'Positive' : 'Negative',
      tone: positive ? 'warning' : 'neutral',
      critical: false,
    });
  });

  for (const order of (Array.isArray(chart?.orders) ? chart!.orders : []) as AnyVisit[]) {
    if (idOf(order.visitId) !== visitId || (order.orderType ?? 'lab') !== 'lab' || order.status === 'cancelled') continue;
    const orderResults: AnyVisit[] = order.results ?? [];
    const resultedCodes = new Set<string>();
    orderResults.forEach((r, index) => {
      const meta = flagMeta(r.flag);
      resultedCodes.add(String(r.testCode ?? r.testName ?? ''));
      results.push({
        id: idOf(r) || `${idOf(order)}-${index}`,
        test: r.testName ?? r.testCode ?? 'Result',
        value: String(r.value ?? ''),
        unit: r.unit,
        range: r.referenceRange ?? r.reference_range,
        flag: r.flag,
        flagLabel: meta.label,
        tone: meta.tone,
        critical: meta.critical,
      });
    });
    const where = order.status === 'awaiting_payment' ? 'awaiting payment' : order.status === 'pending_collection' ? 'sample not taken' : 'in lab';
    for (const test of (order.orderTests ?? []) as AnyVisit[]) {
      const code = String(test.testCode ?? test.testName ?? '');
      if (resultedCodes.has(code) || resultedCodes.has(String(test.testName ?? ''))) continue;
      if (test.status === 'completed' || test.result) continue;
      pending.push({ id: idOf(test) || `${idOf(order)}-${code}`, test: test.testName ?? code, where });
    }
  }
  // Critical first, then abnormal, then normal
  const rank = (r: VisitResultLine) => (r.critical ? 0 : r.tone === 'warning' ? 1 : 2);
  results.sort((a, b) => rank(a) - rank(b));
  return { results, pending };
}

export function pastVisits(chart: AnyVisit | null | undefined, visitId: string) {
  return ((Array.isArray(chart?.visits) ? chart!.visits : []) as AnyVisit[])
    .filter((v) => visitKey(v) !== visitId)
    .slice(0, 3)
    .map((v) => ({
      id: visitKey(v),
      date: v.createdAt ? new Date(v.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '',
      text: v.diagnosis || v.chiefComplaint || 'No diagnosis recorded',
    }));
}

export function recentMedicines(chart: AnyVisit | null | undefined, visitId: string): string[] {
  const names: string[] = [];
  for (const rx of (Array.isArray(chart?.prescriptions) ? chart!.prescriptions : []) as AnyVisit[]) {
    if (idOf(rx.visitId) === visitId || rx.status === 'cancelled') continue;
    for (const item of (rx.items ?? []) as AnyVisit[]) {
      const label = [item.medicationName, item.strengthPerDose || item.dosage].filter(Boolean).join(' ');
      if (label && !names.includes(label)) names.push(label);
    }
    if (names.length >= 4) break;
  }
  return names.slice(0, 4);
}
