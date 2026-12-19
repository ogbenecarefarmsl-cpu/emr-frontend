import { useId, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PatientBanner } from '@/components/clinical/PatientBanner';
import { visitsAPI } from '@/services/api';
import { nurseStationService, type StationRapidTest } from '@/services/nurseStationService';
import { apiErrorMessage, apiErrorStatus } from '@/lib/apiError';
import { minutesSince } from '@/lib/visitStatus';
import {
  calculateNews2,
  CONSCIOUSNESS_WORD,
  NEWS2_BAND_LABEL,
  pointsTone,
  suggestPriorityFromNews2,
} from '@/lib/earlyWarning';
import { cn } from '@/lib/utils';
import { AlertnessSelect, News2Badge, Section, ToggleChip, VitalField } from './parts';
import { idOf, patientAgeYears, patientName, type AnyRec } from './stationModel';
import { BEDSIDE_TESTS, DANGER_SIGNS, type Priority, type TriageDraft } from './triageDraft';
import type { DoctorLoad } from './useNurseStation';

const PRIORITIES: Array<{ key: Priority; label: string; tone: 'critical' | 'warning' | 'neutral' }> = [
  { key: 'emergency', label: 'Emergency', tone: 'critical' },
  { key: 'urgent', label: 'Urgent', tone: 'critical' },
  { key: 'high', label: 'High', tone: 'warning' },
  { key: 'normal', label: 'Normal', tone: 'neutral' },
  { key: 'low', label: 'Low', tone: 'neutral' },
];
const prioLabel = (p: Priority) => PRIORITIES.find((x) => x.key === p)?.label ?? p;


/** Plausible ranges, same as the backend's VITAL_RANGES, so typos are caught before sending. */
const RANGES: Record<string, { min: number; max: number; label: string }> = {
  temp: { min: 25, max: 45, label: 'temperature (25–45 °C)' },
  hr: { min: 20, max: 250, label: 'pulse (20–250)' },
  rr: { min: 4, max: 80, label: 'breathing rate (4–80)' },
  spo2: { min: 50, max: 100, label: 'SpO₂ (50–100 %)' },
  sbp: { min: 40, max: 300, label: 'BP top (40–300)' },
  dbp: { min: 20, max: 200, label: 'BP bottom (20–200)' },
  weight: { min: 0.2, max: 400, label: 'weight (0.2–400 kg)' },
};

/** A bedside test failed to save before triage was sent. */
class BedsideTestError extends Error {}

const n = (v: string): number | null => {
  if (v.trim() === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

interface Props {
  visit: AnyRec;
  draft: TriageDraft;
  onDraft: (patch: Partial<TriageDraft>) => void;
  doctors: DoctorLoad[];
  doctorsLoading: boolean;
  /** The doctor list failed to load (not the same as "no doctors on duty"). */
  doctorsError?: boolean;
  onRetryDoctors?: () => void;
  now: number;
  onDone: (visitId: string) => void;
}

export function TriagePane({ visit, draft, onDraft, doctors, doctorsLoading, doctorsError, onRetryDoctors, now, onDone }: Props) {
  const qc = useQueryClient();
  const noteId = useId();
  const rdtId = useId();
  const reasonId = useId();
  const [submitted, setSubmitted] = useState(false);
  // Bedside tests already saved on this visit during this attempt, so a retry never posts them twice.
  const [savedTests, setSavedTests] = useState<Record<string, true>>({});
  const patient = visit.patientId && typeof visit.patientId === 'object' ? visit.patientId : null;
  const age = patientAgeYears(patient, now);
  const isUnderFive = age !== null && age < 5;
  const isChild = age !== null && age < 16;
  const name = patientName(patient);

  const news = useMemo(
    () =>
      calculateNews2({
        respiratoryRate: n(draft.rr),
        oxygenSaturation: n(draft.spo2),
        onOxygen: draft.onOxygen,
        temperature: n(draft.temp),
        systolicBp: n(draft.sbp),
        heartRate: n(draft.hr),
        consciousness: draft.avpu,
      }),
    [draft.rr, draft.spo2, draft.onOxygen, draft.temp, draft.sbp, draft.hr, draft.avpu],
  );

  const signsOn = DANGER_SIGNS.filter((s) => draft.signs[s]);
  const suggestion: { priority: Priority; reason: string } | null = useMemo(() => {
    if (isUnderFive) {
      if (signsOn.length) return { priority: 'emergency', reason: 'a danger sign is ticked' };
      const t = n(draft.temp);
      if (t !== null && t >= 39) return { priority: 'high', reason: 'temperature is 39 °C or more' };
      return { priority: 'normal', reason: 'no danger signs' };
    }
    if (isChild) return null;
    return suggestPriorityFromNews2(news);
  }, [isUnderFive, isChild, signsOn.length, draft.temp, news]);

  const prio: Priority | null = draft.prio ?? suggestion?.priority ?? null;
  const overridden = !!draft.prio && !!suggestion && draft.prio !== suggestion.priority;
  const doctor = doctors.find((d) => d.id === draft.doctorId) ?? null;

  const missing: string[] = [];
  const required: Array<[keyof TriageDraft, string]> = isUnderFive
    ? [['temp', 'temperature'], ['weight', 'weight']]
    : [['temp', 'temperature'], ['hr', 'pulse'], ['rr', 'breathing rate'], ['spo2', 'SpO₂']];
  for (const [k, label] of required) if (n(draft[k] as string) === null) missing.push(label);
  if (!isUnderFive && (n(draft.sbp) === null) !== (n(draft.dbp) === null)) missing.push('both blood pressure numbers');
  for (const [k, r] of Object.entries(RANGES)) {
    const v = n(draft[k as keyof TriageDraft] as string);
    if (v !== null && (v < r.min || v > r.max)) missing.push(`a real ${r.label}`);
  }
  if (!prio) missing.push('priority');
  if (overridden && !draft.overrideReason.trim()) missing.push('reason for changing priority');
  if (!doctor) missing.push('doctor');
  const glucose = n(draft.glucose);
  if (glucose !== null && (glucose < 0.5 || glucose > 60)) missing.push('a real blood glucose (0.5–60 mmol/L)');
  const ready = missing.length === 0;

  // Bedside tests: what reception/the doctor asked for, what is already on the visit, and what the nurse entered.
  const requestedTests = new Set<string>(Array.isArray(visit.rapidTestsRequested) ? visit.rapidTestsRequested.map(String) : []);
  const doneOnVisit = new Map<string, string>();
  for (const r of (Array.isArray(visit.rapidTestResults) ? visit.rapidTestResults : []) as AnyRec[]) {
    if (r?.testType) doneOnVisit.set(String(r.testType), String(r.result ?? 'recorded'));
  }
  const otherTests = draft.tests ?? {};
  const enteredFor = (type: string): string => {
    if (type === 'malaria') return draft.rdt;
    if (type === 'blood_glucose') return draft.glucose.trim();
    return (otherTests[type] ?? '').trim();
  };
  const orderedTests = [...BEDSIDE_TESTS].sort(
    (a, b) => Number(requestedTests.has(b.type)) - Number(requestedTests.has(a.type)),
  );
  const requestedNotEntered = BEDSIDE_TESTS.filter(
    (t) => requestedTests.has(t.type) && !doneOnVisit.has(t.type) && !savedTests[t.type] && !enteredFor(t.type),
  );
  const buildTests = (): StationRapidTest[] => {
    const tests: StationRapidTest[] = [];
    for (const t of BEDSIDE_TESTS) {
      if (savedTests[t.type]) continue;
      const v = enteredFor(t.type);
      if (!v) continue;
      if (t.kind === 'glucose') {
        if (glucose !== null) tests.push({ testType: 'blood_glucose', result: `${glucose} mmol/L`, value: glucose, unit: 'mmol/L' });
      } else if (t.kind === 'reading') {
        tests.push({ testType: 'urine_dipstick', result: v });
      } else if (v === 'positive' || v === 'negative') {
        tests.push({ testType: t.type as Exclude<StationRapidTest['testType'], 'urine_dipstick' | 'blood_glucose'>, result: v });
      }
    }
    return tests;
  };

  const send = useMutation({
    mutationFn: async () => {
      const alerts: string[] = [];
      const notes: string[] = [];
      if (isUnderFive) {
        alerts.push(...signsOn.map((s) => `Danger sign: ${s}`));
        notes.push(`Danger signs (child under 5): ${signsOn.length ? signsOn.join(', ') : 'none'}.`);
        if (n(draft.muac) !== null) notes.push(`MUAC ${n(draft.muac)} cm.`);
      } else if (!isChild) {
        notes.push(`NEWS2 ${news.total} (${NEWS2_BAND_LABEL[news.band]})${news.complete ? '' : ', not all vitals taken'}.`);
        if (news.total >= 5) alerts.push(`NEWS2 ${news.total}`);
        if (news.points.respiratoryRate === 3) alerts.push(`Breathing rate ${draft.rr} /min`);
        if (news.points.oxygenSaturation === 3) alerts.push(`SpO2 ${draft.spo2} %`);
        if (news.points.temperature === 3) alerts.push(`Temperature ${draft.temp} °C`);
        if (news.points.systolicBp === 3) alerts.push(`BP ${draft.sbp}/${draft.dbp}`);
        if (news.points.heartRate === 3) alerts.push(`Pulse ${draft.hr} /min`);
      }
      if (!isUnderFive) {
        if (draft.avpu !== 'A') alerts.push(`Alertness: ${CONSCIOUSNESS_WORD[draft.avpu]}`);
        notes.push(`Alertness: ${CONSCIOUSNESS_WORD[draft.avpu]}.`);
        if (draft.onOxygen) notes.push('On supplemental oxygen.');
      }
      if (overridden && suggestion && prio) notes.push(`Priority changed from ${prioLabel(suggestion.priority)} to ${prioLabel(prio)}: ${draft.overrideReason.trim()}`);
      if (draft.note.trim()) notes.push(draft.note.trim());

      const sbp = n(draft.sbp);
      const dbp = n(draft.dbp);
      const numOrUndef = (v: string) => n(v) ?? undefined;
      const payload = {
        doctorId: draft.doctorId,
        temperature: numOrUndef(draft.temp),
        bloodPressure: sbp !== null && dbp !== null ? `${Math.round(sbp)}/${Math.round(dbp)}` : undefined,
        heartRate: numOrUndef(draft.hr),
        respiratoryRate: numOrUndef(draft.rr),
        oxygenSaturation: numOrUndef(draft.spo2),
        weight: numOrUndef(draft.weight),
        triagePriority: prio ?? undefined,
        triageNotes: notes.join(' ') || undefined,
        triageAlert: alerts.length > 0,
        triageAlerts: alerts,
      };
      // Bedside tests are saved first, while the patient is still on this screen. If one fails,
      // nothing is sent to the doctor yet; the nurse fixes it and presses Send again, and the
      // tests that already saved are skipped.
      const tests = buildTests();
      const results = await Promise.allSettled(tests.map((t) => nurseStationService.addRapidTestResult(idOf(visit), t)));
      const nowSaved: Record<string, true> = {};
      const failed: string[] = [];
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') nowSaved[tests[i].testType] = true;
        else failed.push(BEDSIDE_TESTS.find((b) => b.type === tests[i].testType)?.label ?? tests[i].testType);
      });
      if (Object.keys(nowSaved).length) setSavedTests((prev) => ({ ...prev, ...nowSaved }));
      if (failed.length) {
        const reason = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')?.reason;
        throw new BedsideTestError(`${failed.join(', ')} could not be saved: ${apiErrorMessage(reason, 'try again')}. The patient has not been sent yet.`);
      }

      await visitsAPI.completeTriage(idOf(visit), payload);
      return 0;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['visits'] });
      qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
      const loud = prio === 'emergency' || prio === 'urgent';
      toast.success(`${name} sent to ${doctor?.name ?? 'the doctor'} as ${prio ? prioLabel(prio).toLowerCase() : 'normal'}.`, {
        description: loud ? 'Emergency and urgent patients go to the top of the doctor’s queue.' : undefined,
      });
      onDone(idOf(visit));
    },
    onError: (e) => {
      if (e instanceof BedsideTestError) {
        toast.error(e.message);
        qc.invalidateQueries({ queryKey: ['visits'] });
        return;
      }
      if (apiErrorStatus(e) === 409) {
        toast.info(apiErrorMessage(e, 'This patient has already been triaged.'));
        qc.invalidateQueries({ queryKey: ['visits'] });
        onDone(idOf(visit));
        return;
      }
      toast.error(apiErrorMessage(e, 'Could not send the patient. Try again.'));
    },
  });

  const tone = (param: keyof typeof news.points) => (isChild ? null : pointsTone(news.points[param]));

  const fields: Array<{ key: keyof TriageDraft; label: string; ph: string; tone?: ReturnType<typeof pointsTone> }> = isUnderFive
    ? [
        { key: 'temp', label: 'Temp °C', ph: '37.0' },
        { key: 'hr', label: 'Pulse /min', ph: '110' },
        { key: 'rr', label: 'Breaths /min', ph: '30' },
        { key: 'spo2', label: 'SpO₂ %', ph: '97' },
        { key: 'weight', label: 'Weight kg', ph: '15' },
        { key: 'muac', label: 'MUAC cm', ph: '14' },
      ]
    : [
        { key: 'temp', label: 'Temp °C', ph: '36.8', tone: tone('temperature') },
        { key: 'sbp', label: 'BP top (systolic)', ph: '120', tone: tone('systolicBp') },
        { key: 'dbp', label: 'BP bottom', ph: '80' },
        { key: 'hr', label: 'Pulse /min', ph: '76', tone: tone('heartRate') },
        { key: 'rr', label: 'Breaths /min', ph: '16', tone: tone('respiratoryRate') },
        { key: 'spo2', label: 'SpO₂ %', ph: '98', tone: tone('oxygenSaturation') },
        { key: 'weight', label: 'Weight kg', ph: '70' },
      ];

  return (
    <div>
      <PatientBanner
        visit={visit}
        showJourney={false}
        coverage={[visit.visitNumber, `waiting ${minutesSince(visit.checkedInAt ?? visit.createdAt, now) || '0 min'}`].filter(Boolean).join(' · ')}
      />
      <div className="grid gap-4 p-4 md:p-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <Section title="Reason for visit" description="From reception">
            <p className="text-sm">{visit.chiefComplaint || 'Not recorded at reception'}</p>
          </Section>

          {isUnderFive && (
            <Section title="Danger signs (child under 5)" description="Any danger sign means emergency: the child sees the doctor first.">
              <div className="flex flex-wrap gap-2">
                {DANGER_SIGNS.map((s) => (
                  <ToggleChip key={s} tone="critical" pressed={!!draft.signs[s]} onClick={() => onDraft({ signs: { ...draft.signs, [s]: !draft.signs[s] } })}>
                    {s}
                  </ToggleChip>
                ))}
              </div>
            </Section>
          )}

          <Section
            title="Vital signs"
            actions={!isChild && news.measured >= 3 ? <News2Badge result={news} suffix={news.complete ? undefined : '(partial)'} /> : undefined}
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
              {fields.map((f) => (
                <VitalField key={f.key} label={f.label} placeholder={f.ph} tone={f.tone ?? null} value={draft[f.key] as string} onChange={(v) => onDraft({ [f.key]: v } as Partial<TriageDraft>)} />
              ))}
              {!isUnderFive && <AlertnessSelect value={draft.avpu} onChange={(v) => onDraft({ avpu: v })} tone={isChild ? null : pointsTone(news.points.consciousness)} />}
            </div>
            {!isUnderFive && (
              <label className="mt-3 inline-flex min-h-10 items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-primary" checked={draft.onOxygen} onChange={(e) => onDraft({ onOxygen: e.target.checked })} />
                On oxygen
              </label>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              {isUnderFive
                ? 'For children NEWS2 is not used. Danger signs and temperature set the priority.'
                : isChild
                  ? 'NEWS2 is for adults (16 and over). Use the child chart and choose the priority yourself.'
                  : 'Boxes turn amber or red as soon as a value is outside the normal range. The NEWS2 score updates as you type.'}
            </p>
          </Section>

          <Section
            title="Bedside tests"
            description={requestedTests.size ? 'Requested tests are listed first. Enter each result you have.' : 'Optional'}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {orderedTests.map((t) => {
                const fieldId = `${rdtId}-${t.type}`;
                const requested = requestedTests.has(t.type);
                const done = doneOnVisit.get(t.type) ?? (savedTests[t.type] ? 'saved' : undefined);
                const label = (
                  <span className="flex items-center gap-1.5">
                    {t.label}
                    {requested && <Badge variant={done ? 'success' : 'warning'} className="px-1.5 py-0 text-[10px]">{done ? 'Done' : 'Requested'}</Badge>}
                  </span>
                );
                if (done) {
                  return (
                    <div key={t.type} className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-muted-foreground">{label}</span>
                      <p className="flex h-10 items-center rounded-md border bg-muted/40 px-2 text-sm capitalize">
                        {done === 'saved' ? 'Saved' : done}
                      </p>
                    </div>
                  );
                }
                if (t.kind === 'glucose') {
                  return (
                    <VitalField
                      key={t.type}
                      label={requested ? `${t.label} (requested)` : t.label}
                      value={draft.glucose}
                      onChange={(v) => onDraft({ glucose: v })}
                    />
                  );
                }
                if (t.kind === 'reading') {
                  return (
                    <div key={t.type} className="flex flex-col gap-1">
                      <label htmlFor={fieldId} className="text-xs font-medium text-muted-foreground">{label}</label>
                      <input
                        id={fieldId}
                        value={otherTests[t.type] ?? ''}
                        onChange={(e) => onDraft({ tests: { ...otherTests, [t.type]: e.target.value } })}
                        placeholder="e.g. protein ++, glucose neg, ketones neg"
                        maxLength={200}
                        className="h-10 rounded-md border border-input bg-card px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>
                  );
                }
                const value = t.type === 'malaria' ? draft.rdt : otherTests[t.type] ?? '';
                return (
                  <div key={t.type} className="flex flex-col gap-1">
                    <label htmlFor={fieldId} className="text-xs font-medium text-muted-foreground">{label}</label>
                    <select
                      id={fieldId}
                      value={value}
                      onChange={(e) =>
                        t.type === 'malaria'
                          ? onDraft({ rdt: e.target.value as TriageDraft['rdt'] })
                          : onDraft({ tests: { ...otherTests, [t.type]: e.target.value } })
                      }
                      className="h-10 rounded-md border border-input bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="">Not done</option>
                      <option value="negative">Negative</option>
                      <option value="positive">Positive</option>
                    </select>
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">A test nobody asked for is added to the patient's bill when you save it.</p>
          </Section>

          <Section title="Triage note" description="Optional">
            <label htmlFor={noteId} className="sr-only">
              Triage note
            </label>
            <textarea
              id={noteId}
              rows={2}
              value={draft.note}
              onChange={(e) => onDraft({ note: e.target.value })}
              className="w-full rounded-md border border-input bg-card px-2.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </Section>
        </div>

        <aside aria-label="Send to doctor" className="min-w-0 space-y-4">
          <Section title="Priority">
            <p className="mb-2 text-sm text-muted-foreground">
              {suggestion
                ? `Suggested: ${prioLabel(suggestion.priority)}, because ${suggestion.reason}.`
                : isChild && !isUnderFive
                  ? 'Choose a priority.'
                  : 'Enter vital signs and a priority is suggested.'}
            </p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Priority">
              {PRIORITIES.map((p) => (
                <ToggleChip
                  key={p.key}
                  tone={p.tone}
                  pressed={prio === p.key}
                  onClick={() => onDraft({ prio: suggestion && p.key === suggestion.priority ? null : p.key })}
                >
                  {p.label}
                </ToggleChip>
              ))}
            </div>
            {overridden && (
              <div className="mt-3 flex flex-col gap-1">
                <label htmlFor={reasonId} className="text-xs font-medium text-muted-foreground">
                  Why you changed it (required)
                </label>
                <input
                  id={reasonId}
                  value={draft.overrideReason}
                  onChange={(e) => onDraft({ overrideReason: e.target.value })}
                  className="h-10 rounded-md border border-input bg-card px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            )}
          </Section>

          <Section title="Send to">
            {doctorsLoading && <p className="text-sm text-muted-foreground">Loading doctors…</p>}
            {!doctorsLoading && doctorsError && (
              <div role="alert" className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-critical/30 bg-critical/10 px-3 py-2 text-sm text-critical">
                <span>Could not load the doctor list. Check the connection.</span>
                {onRetryDoctors && (
                  <Button variant="outline" className="h-9" onClick={onRetryDoctors}>
                    Retry
                  </Button>
                )}
              </div>
            )}
            {!doctorsLoading && !doctorsError && doctors.length === 0 && <p className="text-sm text-muted-foreground">No active doctors found.</p>}
            <div className="space-y-2" role="group" aria-label="Doctor">
              {doctors.map((d) => {
                const on = d.id === draft.doctorId;
                return (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onDraft({ doctorId: d.id })}
                    className={cn(
                      'flex min-h-11 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      on ? 'border-primary bg-accent ring-1 ring-primary' : 'border-border bg-card hover:bg-muted/60',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{d.name}</span>
                      {d.room && <span className="block truncate text-xs text-muted-foreground">{d.room}</span>}
                    </span>
                    <Badge variant={d.waiting === 0 ? 'success' : d.waiting >= 3 ? 'warning' : 'neutral'} className="whitespace-nowrap tabular-nums">
                      {d.waiting === 0 ? 'Free now' : `${d.waiting} waiting`}
                    </Badge>
                  </button>
                );
              })}
            </div>
            {submitted && !ready && (
              <p role="alert" className="mt-3 text-sm font-medium text-warning">
                Still needed: {missing.join(', ')}
              </p>
            )}
            {!submitted && !ready && <p className="mt-3 text-xs text-muted-foreground">Still needed: {missing.join(', ')}</p>}
            {requestedNotEntered.length > 0 && (
              <p className="mt-2 text-xs font-medium text-warning">
                Requested test{requestedNotEntered.length > 1 ? 's' : ''} with no result yet: {requestedNotEntered.map((t) => t.label).join(', ')}.
              </p>
            )}
            <Button
              className={cn('mt-3 h-12 w-full text-base', !ready && 'opacity-60')}
              aria-disabled={!ready || send.isPending}
              disabled={send.isPending}
              onClick={() => {
                setSubmitted(true);
                if (ready) send.mutate();
              }}
            >
              {send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {doctor ? `Send to ${doctor.name}` : 'Send to doctor'}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">Emergency and urgent patients go to the top of the doctor’s queue.</p>
          </Section>
        </aside>
      </div>
    </div>
  );
}
