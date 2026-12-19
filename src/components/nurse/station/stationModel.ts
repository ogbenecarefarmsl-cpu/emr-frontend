/**
 * Derives the nurse station's lists (triage, due, beds) from the existing APIs.
 * There is no bed or nursing-task entity in the backend: beds come from active admissions
 * (wardType + bedNumber) and "due" = medicine doses from the MAR worklist + observations
 * whose interval (from the latest NEWS2) has run out.
 */
import {
  calculateNews2,
  observationIntervalHours,
  parseBp,
  toConsciousness,
  type Consciousness,
  type News2Result,
} from '@/lib/earlyWarning';

// API records are loosely typed across the app; keep that at the edge of this module.
export type AnyRec = Record<string, any>;

export const HOUR = 60 * 60 * 1000;
export const DUE_WINDOW_MS = 2 * HOUR;

export const idOf = (v: unknown): string => {
  if (!v) return '';
  if (typeof v === 'string') return v;
  const r = v as AnyRec;
  return String(r._id ?? r.id ?? '');
};

const toTime = (v: unknown): number => {
  const t = v ? new Date(v as string).getTime() : NaN;
  return Number.isFinite(t) ? t : NaN;
};

export function patientName(p: AnyRec | null | undefined): string {
  const name = [p?.firstName, p?.lastName].filter(Boolean).join(' ').trim();
  return name || 'Unnamed patient';
}

/** Age in whole years from `age` or `dateOfBirth`; null when unknown. */
export function patientAgeYears(p: AnyRec | null | undefined, now = Date.now()): number | null {
  if (typeof p?.age === 'number' && Number.isFinite(p.age)) return p.age;
  const dob = toTime(p?.dateOfBirth);
  if (!Number.isFinite(dob)) return null;
  return Math.floor((now - dob) / (365.25 * 24 * HOUR));
}

export function ageSexLabel(p: AnyRec | null | undefined): string {
  const parts: string[] = [];
  const age = patientAgeYears(p);
  if (age !== null) parts.push(`${age} y`);
  if (p?.gender) parts.push(String(p.gender).charAt(0).toUpperCase());
  return parts.join(' · ');
}

export const hhmm = (t: number) =>
  new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

/** Day shift 07:00–19:00, night 19:00–07:00. */
export function currentShift(now = Date.now()): { name: 'day' | 'night'; label: string; start: number } {
  const d = new Date(now);
  const h = d.getHours();
  const start = new Date(d);
  start.setMinutes(0, 0, 0);
  if (h >= 7 && h < 19) {
    start.setHours(7);
    return { name: 'day', label: 'Day shift 07:00–19:00', start: start.getTime() };
  }
  if (h < 7) start.setDate(start.getDate() - 1);
  start.setHours(19);
  return { name: 'night', label: 'Night shift 19:00–07:00', start: start.getTime() };
}

/** "Overdue 25 min" / "In 20 min" / "At 12:00", with a tone. */
export function dueLabel(dueAt: number, now: number): { text: string; tone: 'critical' | 'warning' | 'neutral' } {
  const mins = Math.round((dueAt - now) / 60000);
  if (mins < 0) {
    const over = -mins;
    return { text: over >= 60 ? `Overdue ${Math.floor(over / 60)} h ${over % 60} min` : `Overdue ${over} min`, tone: 'critical' };
  }
  if (mins <= 30) return { text: mins === 0 ? 'Due now' : `In ${mins} min`, tone: 'warning' };
  return { text: `At ${hhmm(dueAt)}`, tone: 'neutral' };
}

// ---------------------------------------------------------------- observations

export interface ObsPoint {
  at: number;
  rr: number | null;
  spo2: number | null;
  temp: number | null;
  sbp: number | null;
  dbp: number | null;
  hr: number | null;
  avpu: Consciousness;
  onOxygen: boolean;
  news: News2Result;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Text we add to the vitals note when the patient is on oxygen (the vitals API has no oxygen field). */
export const ON_OXYGEN_NOTE = 'On supplemental oxygen';

function onOxygenAt(admission: AnyRec, reading: AnyRec, at: number): boolean {
  if (/supplemental oxygen|on oxygen/i.test(String(reading?.notes ?? ''))) return true;
  return (admission?.oxygenTherapy ?? []).some((o: AnyRec) => {
    const start = toTime(o.startedAt);
    const stop = toTime(o.stoppedAt);
    return Number.isFinite(start) && start <= at && (o.status === 'active' ? true : Number.isFinite(stop) && stop >= at);
  });
}

export function toObsPoint(admission: AnyRec, reading: AnyRec): ObsPoint {
  const at = toTime(reading.recordedAt ?? reading.createdAt);
  const bp = parseBp(reading.bloodPressure);
  const point = {
    at,
    rr: num(reading.respiratoryRate),
    spo2: num(reading.oxygenSaturation),
    temp: num(reading.temperature),
    sbp: bp?.systolic ?? null,
    dbp: bp?.diastolic ?? null,
    hr: num(reading.heartRate),
    avpu: toConsciousness(reading.consciousnessLevel),
    onOxygen: onOxygenAt(admission, reading, at),
  };
  return {
    ...point,
    news: calculateNews2({
      respiratoryRate: point.rr,
      oxygenSaturation: point.spo2,
      onOxygen: point.onOxygen,
      temperature: point.temp,
      systolicBp: point.sbp,
      heartRate: point.hr,
      consciousness: point.avpu,
    }),
  };
}

// ---------------------------------------------------------------- doses

export interface DoseTask {
  key: string;
  rx: AnyRec;
  rxId: string;
  itemIndex: number;
  item: AnyRec;
  medication: string;
  detail: string;
  dueAt: number;
  patient: AnyRec | null;
  patientKey: string;
  outpatient: boolean;
  bedLabel: string;
  dosesGiven: number;
  totalDoses: number | null;
}

const ROUTE_SHORT: Record<string, string> = {
  oral: 'oral',
  intravenous: 'IV',
  intramuscular: 'IM',
  subcutaneous: 'SC',
  topical: 'topical',
  inhalation: 'inhaled',
  rectal: 'rectal',
};

export const routeLabel = (route?: string) => (route ? ROUTE_SHORT[route] ?? route : 'oral');

export function bedLabelOf(ward?: string | null, bed?: string | null): string {
  const w = ward ? wardName(ward) : '';
  if (bed) return w ? `${w} · Bed ${bed}` : `Bed ${bed}`;
  return w ? `${w} · No bed set` : 'No bed set';
}

const WARD_NAMES: Record<string, string> = {
  general: 'General ward',
  private: 'Private ward',
  icu: 'ICU',
  maternity: 'Maternity',
  pediatric: 'Children’s ward',
  isolation: 'Isolation',
};
export const wardName = (w?: string | null) => (w ? WARD_NAMES[w] ?? w : 'Ward');

export function doseTasksFrom(worklist: AnyRec[], now: number): DoseTask[] {
  const out: DoseTask[] = [];
  for (const rx of worklist ?? []) {
    if (rx.status === 'completed' || rx.status === 'cancelled') continue;
    const items: AnyRec[] = rx.items ?? [];
    const indexes: number[] = Array.isArray(rx.marItemIndexes) ? rx.marItemIndexes : items.map((_, i) => i);
    for (const index of indexes) {
      const item = items[index];
      if (!item) continue;
      const given = Number(item.marDosesGiven ?? 0);
      const total = typeof item.marTotalDoses === 'number' ? item.marTotalDoses : null;
      if (total !== null && given >= total) continue;
      let dueAt = toTime(item.marNextDueAt);
      if (!Number.isFinite(dueAt)) dueAt = given > 0 ? NaN : toTime(rx.nextDueAt ?? rx.createdAt);
      if (!Number.isFinite(dueAt)) dueAt = toTime(rx.nextDueAt);
      if (!Number.isFinite(dueAt)) dueAt = now;
      const dose = item.strengthPerDose || item.dosage || '';
      const medication = [item.medicationName || 'Medicine', dose && !String(item.medicationName ?? '').includes(dose) ? dose : '', routeLabel(item.route)]
        .filter(Boolean)
        .join(' ');
      const detail = [
        item.frequency,
        total ? `dose ${Math.min(given + 1, total)} of ${total}` : null,
        rx.prescribedBy?.fullName,
      ]
        .filter(Boolean)
        .join(' · ');
      out.push({
        key: `${idOf(rx)}:${index}`,
        rx,
        rxId: idOf(rx),
        itemIndex: index,
        item,
        medication,
        detail,
        dueAt,
        patient: rx.patientId && typeof rx.patientId === 'object' ? rx.patientId : null,
        patientKey: idOf(rx.patientId),
        outpatient: !rx.isAdmitted,
        bedLabel: rx.isAdmitted ? bedLabelOf(rx.wardType ?? rx.ward, rx.bedNumber) : 'Outpatient',
        dosesGiven: given,
        totalDoses: total,
      });
    }
  }
  return out.sort((a, b) => a.dueAt - b.dueAt);
}

// ---------------------------------------------------------------- beds

export interface BedModel {
  id: string;
  admission: AnyRec;
  patient: AnyRec | null;
  patientKey: string;
  name: string;
  /** Under 16: NEWS2 does not apply (use the child chart) */
  child: boolean;
  wardType: string;
  bedNumber: string | null;
  diagnosis: string;
  doctorName: string;
  allergies: string[];
  day: number;
  obs: ObsPoint[];
  latest: ObsPoint | null;
  intervalHours: number;
  obsDueAt: number;
  escalatedAt: number | null;
  fluidsIn: number;
  fluidsOut: number;
  care: string[];
  doses: DoseTask[];
  overdueCount: number;
}

/** Nursing notes we write when a nurse escalates start with this word. */
export const ESCALATION_PREFIX = 'Escalated';

export function bedsFrom(admissions: AnyRec[], doses: DoseTask[], now: number, shiftStart: number): BedModel[] {
  return (admissions ?? [])
    .filter((a) => !a.status || a.status === 'admitted')
    .map((a) => {
      const patient = a.patientId && typeof a.patientId === 'object' ? a.patientId : null;
      const obs = (a.vitalsLog ?? [])
        .map((r: AnyRec) => toObsPoint(a, r))
        .filter((o: ObsPoint) => Number.isFinite(o.at))
        .sort((x: ObsPoint, y: ObsPoint) => x.at - y.at);
      const latest = obs.length ? obs[obs.length - 1] : null;
      const age = patientAgeYears(patient, now);
      const child = age !== null && age < 16;
      const intervalHours = child ? 4 : observationIntervalHours(latest?.news.total ?? 0, latest?.news.anySingleThree ?? false);
      const admittedAt = toTime(a.admittedAt ?? a.createdAt);
      const obsDueAt = latest ? latest.at + intervalHours * HOUR : Number.isFinite(admittedAt) ? admittedAt : now;
      const escalation = (a.nursingNotes ?? [])
        .filter((n: AnyRec) => String(n.narrative ?? '').startsWith(ESCALATION_PREFIX))
        .map((n: AnyRec) => toTime(n.authoredAt ?? n.createdAt))
        .filter((t: number) => Number.isFinite(t) && (!latest || t >= latest.at))
        .sort((x: number, y: number) => y - x)[0];
      let fluidsIn = 0;
      let fluidsOut = 0;
      for (const f of a.fluidBalance ?? []) {
        if (toTime(f.recordedAt) < shiftStart) continue;
        if (f.direction === 'intake') fluidsIn += Number(f.volumeMl) || 0;
        else if (f.direction === 'output') fluidsOut += Number(f.volumeMl) || 0;
      }
      const patientKey = idOf(a.patientId);
      const myDoses = doses.filter((d) => !d.outpatient && d.patientKey === patientKey);
      const care: string[] = [
        ...(a.oxygenTherapy ?? []).filter((o: AnyRec) => o.status === 'active').map((o: AnyRec) => `Oxygen ${o.litersPerMinute} L/min since ${hhmm(toTime(o.startedAt))}`),
        ...(a.precautions ?? []),
        ...(a.carePlan ?? []).filter((c: AnyRec) => c.status !== 'resolved').map((c: AnyRec) => (c.goal ? `${c.problem}: ${c.goal}` : c.problem)),
        ...(a.dietaryRestrictions ?? []).map((d: string) => `Diet: ${d}`),
      ].filter(Boolean);
      const allergies = Array.from(new Set([...(patient?.allergies ?? []), ...(a.allergies ?? [])].filter(Boolean))) as string[];
      return {
        id: idOf(a),
        admission: a,
        patient,
        patientKey,
        name: patientName(patient),
        child,
        wardType: a.wardType || 'general',
        bedNumber: a.bedNumber ? String(a.bedNumber) : null,
        diagnosis: a.diagnosis || a.admissionReason || 'No diagnosis recorded',
        doctorName: a.doctorId?.fullName || 'the doctor',
        allergies,
        day: Number.isFinite(admittedAt) ? Math.floor((now - admittedAt) / (24 * HOUR)) + 1 : 1,
        obs,
        latest,
        intervalHours,
        obsDueAt,
        escalatedAt: escalation ?? null,
        fluidsIn,
        fluidsOut,
        care,
        doses: myDoses,
        overdueCount: myDoses.filter((d) => d.dueAt < now).length + (obsDueAt < now ? 1 : 0),
      };
    })
    .sort((x, y) => x.wardType.localeCompare(y.wardType) || bedSort(x.bedNumber, y.bedNumber));
}

function bedSort(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b, undefined, { numeric: true });
}

export function scoreOf(bed: BedModel): number {
  return bed.child ? 0 : bed.latest?.news.total ?? 0;
}

// ---------------------------------------------------------------- due list

export interface DueEntry {
  key: string;
  kind: 'dose' | 'obs';
  dueAt: number;
  title: string;
  who: string;
  bedId?: string;
  dose?: DoseTask;
}

export function dueEntriesFrom(beds: BedModel[], doses: DoseTask[], now: number, windowMs = DUE_WINDOW_MS): DueEntry[] {
  const bedByPatient = new Map(beds.map((b) => [b.patientKey, b]));
  const entries: DueEntry[] = [];
  for (const d of doses) {
    if (d.dueAt - now > windowMs) continue;
    const bed = d.outpatient ? undefined : bedByPatient.get(d.patientKey);
    entries.push({
      key: `dose:${d.key}`,
      kind: 'dose',
      dueAt: d.dueAt,
      title: d.medication,
      who: `${bed ? bedLabelOf(bed.wardType, bed.bedNumber) : d.bedLabel} · ${patientName(d.patient)}`,
      bedId: bed?.id,
      dose: d,
    });
  }
  for (const b of beds) {
    if (b.obsDueAt - now > windowMs) continue;
    entries.push({
      key: `obs:${b.id}`,
      kind: 'obs',
      dueAt: b.obsDueAt,
      title: b.latest ? `Observations (every ${b.intervalHours} h)` : 'First observations',
      who: `${bedLabelOf(b.wardType, b.bedNumber)} · ${b.name}`,
      bedId: b.id,
    });
  }
  return entries.sort((a, b) => a.dueAt - b.dueAt);
}

// ---------------------------------------------------------------- triage

export function isUnderFive(visit: AnyRec): boolean {
  const age = patientAgeYears(visit?.patientId);
  return age !== null && age < 5;
}

export function sortTriage(list: AnyRec[]): AnyRec[] {
  return [...(list ?? [])].sort((a, b) => {
    const child = Number(isUnderFive(b)) - Number(isUnderFive(a));
    if (child) return child;
    return toTime(a.checkedInAt ?? a.createdAt) - toTime(b.checkedInAt ?? b.createdAt);
  });
}

// ---------------------------------------------------------------- selection

export type WorklistTab = 'triage' | 'due' | 'beds';

export type Selection =
  | { kind: 'home' }
  | { kind: 'triage'; visitId: string }
  | { kind: 'bed'; admissionId: string }
  | { kind: 'dose'; key: string }
  | { kind: 'handover' };

export function selectionForDue(entry: DueEntry): Selection {
  if (entry.bedId) return { kind: 'bed', admissionId: entry.bedId };
  return { kind: 'dose', key: entry.dose?.key ?? '' };
}
