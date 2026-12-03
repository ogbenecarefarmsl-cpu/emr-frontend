import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useDoctorsLoad, useStartVisit } from '@/hooks/useBilling';
import { useMyServicePrices } from '@/hooks/useServicePrices';
import { apiErrorMessage } from '@/lib/apiError';
import { cn } from '@/lib/utils';
import { billingService, type DuplicatePatient, type NewPatientInput, type NewVisitInput } from '@/services/billingService';
import { doctorLoadMeta, formatLe, sexLetter } from './format';

export interface DeskPatientRef {
  id: string;
  name: string;
  code?: string;
}

export interface VisitStarted {
  patientId: string;
  visitId: string;
  name: string;
}

interface StartVisitFormProps {
  flow: 'register' | 'visit';
  patient?: DeskPatientRef | null;
  appointmentId?: string;
  /** Doctor named on the appointment, used to preselect a doctor */
  doctorName?: string;
  /** The fee is due: open checkout */
  onStarted: (started: VisitStarted) => void;
  /** Nothing to pay (waived or covered): back to the desk */
  onDone: () => void;
  onCancel: () => void;
}

type ServiceKey = 'general' | 'specialist' | 'followup';

function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  const local = digits.startsWith('232') ? digits.slice(3) : digits.startsWith('0') ? digits.slice(1) : digits;
  return `+232${local}`;
}

function refOf(p: DuplicatePatient): DeskPatientRef {
  return {
    id: String(p._id ?? p.id ?? ''),
    name: [p.firstName, p.lastName].filter(Boolean).join(' ') || 'Patient',
    code: p.patientId,
  };
}

function ageFromDob(dob: string): { age: number; ageValue: number; ageUnit: 'years' | 'months' } | null {
  const d = new Date(dob);
  if (Number.isNaN(d.getTime()) || d.getTime() > Date.now()) return null;
  const now = new Date();
  let months = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
  if (now.getDate() < d.getDate()) months -= 1;
  months = Math.max(0, months);
  if (months < 24) return { age: Number((months / 12).toFixed(2)), ageValue: months, ageUnit: 'months' };
  const years = Math.floor(months / 12);
  return { age: years, ageValue: years, ageUnit: 'years' };
}

/** New patient (compact) or existing patient → visit type → doctor → straight to checkout of the fee. */
export function StartVisitForm({ flow: initialFlow, patient: initialPatient, appointmentId, doctorName, onStarted, onDone, onCancel }: StartVisitFormProps) {
  const [flow, setFlow] = useState(initialFlow);
  const [patient, setPatient] = useState<DeskPatientRef | null>(initialPatient ?? null);
  const [form, setForm] = useState({ first: '', last: '', phone: '', age: '', dob: '', sex: '' as '' | 'F' | 'M', kinPhone: '' });
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [service, setService] = useState<ServiceKey>('general');
  const [doctorId, setDoctorId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const doctors = useDoctorsLoad();
  const { data: prices } = useMyServicePrices();
  const startVisit = useStartVisit();

  const priceOf = (code: string, fallback: number) => {
    const list = Array.isArray(prices) ? (prices as Array<{ code?: string; amount?: number }>) : [];
    const hit = list.find((p) => p.code === code);
    return hit ? Number(hit.amount) || 0 : fallback;
  };
  const generalFee = priceOf('normal_consultation', 150);
  const specialistFee = priceOf('specialist_consultation', 250);
  const services: Array<{ key: ServiceKey; label: string; fee: number }> = [
    { key: 'general', label: 'General consultation', fee: generalFee },
    { key: 'specialist', label: 'Specialist', fee: specialistFee },
    { key: 'followup', label: 'Follow-up', fee: generalFee },
  ];
  const fee = services.find((s) => s.key === service)?.fee ?? 0;

  // Debounced search: existing patient (visit flow) or possible duplicates (register flow)
  const dupKey = flow === 'register' ? `${form.first.trim()}|${form.last.trim()}|${normalizePhone(form.phone)}` : search.trim();
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(dupKey), 400);
    return () => window.clearTimeout(t);
  }, [dupKey]);

  const lookup = useQuery({
    queryKey: ['desk', flow, debounced],
    queryFn: async () => {
      if (flow === 'visit') return billingService.searchPatients(debounced);
      const [first, last, phone] = debounced.split('|');
      return billingService.findDuplicatePatients({
        firstName: first && last ? first : undefined,
        lastName: first && last ? last : undefined,
        phone: phone && phone.length >= 13 ? phone : undefined,
      });
    },
    enabled: flow === 'visit' ? !patient && debounced.length >= 2 : (() => {
      const [first, last, phone] = debounced.split('|');
      return (!!first && !!last) || (phone?.length ?? 0) >= 13;
    })(),
    staleTime: 30_000,
  });
  const matches = (lookup.data ?? []).slice(0, 5);

  // Preselect a doctor: the appointment's doctor, else whoever has the shortest queue
  const doctorList = useMemo(() => doctors.data ?? [], [doctors.data]);
  useEffect(() => {
    if (doctorId || doctorList.length === 0) return;
    const named = doctorName ? doctorList.find((d) => d.name.toLowerCase().includes(doctorName.toLowerCase().replace(/^dr\.?\s*/, ''))) : undefined;
    const free = [...doctorList].filter((d) => d.available).sort((a, b) => a.waiting - b.waiting)[0];
    setDoctorId((named ?? free ?? doctorList[0]).doctorId);
  }, [doctorList, doctorId, doctorName]);

  const pickRecord = (p: DuplicatePatient) => {
    setPatient(refOf(p));
    setFlow('visit');
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    let newPatient: NewPatientInput | undefined;
    if (flow === 'register') {
      const first = form.first.trim();
      const last = form.last.trim();
      const phone = normalizePhone(form.phone);
      if (!first || !last) return setError('Enter the first and last name.');
      if (!phone || phone.length < 12) return setError('Enter a phone number.');
      if (!form.sex) return setError('Choose the sex.');
      let ageFields: { age: number; ageValue: number; ageUnit: 'years' | 'months' } | null = null;
      if (form.dob) ageFields = ageFromDob(form.dob);
      else if (form.age.trim() !== '') {
        const n = Number(form.age);
        if (Number.isFinite(n) && n >= 0 && n <= 150) ageFields = { age: n, ageValue: n, ageUnit: 'years' };
      }
      if (!ageFields) return setError('Enter the age in years or a date of birth.');
      newPatient = {
        firstName: first,
        lastName: last,
        phone,
        gender: form.sex,
        ...ageFields,
        dateOfBirth: form.dob || undefined,
        nextOfKinPhone: form.kinPhone.trim() ? normalizePhone(form.kinPhone) : undefined,
      };
    } else if (!patient) {
      return setError('Find the patient first.');
    }

    if (service === 'specialist' && !doctorId) return setError('Choose the specialist.');

    const visit: Omit<NewVisitInput, 'patientId'> = {
      doctorId: doctorId ?? undefined,
      visitType: service === 'followup' ? 'follow_up' : 'new',
      consultationFee: fee,
      serviceType: service === 'specialist' ? 'specialist_consultation' : 'normal_consultation',
      specialistId: service === 'specialist' ? doctorId ?? undefined : undefined,
    };

    try {
      const res = await startVisit.mutateAsync({ newPatient, patientId: patient?.id, visit, appointmentId });
      const name = newPatient ? `${newPatient.firstName} ${newPatient.lastName}` : patient?.name ?? 'Patient';
      const v = res.visit as { _id?: string; id?: string; consultationFeeWaived?: boolean; consultationCoveredByInsurance?: boolean };
      if (res.checkInFailed) toast.warning('Visit started, but the appointment could not be marked as checked in.');
      if (v.consultationFeeWaived || v.consultationCoveredByInsurance || fee === 0) {
        toast.success(`${name} goes straight to triage${v.consultationFeeWaived ? ' (free follow-up)' : v.consultationCoveredByInsurance ? ' (covered)' : ''}.`);
        onDone();
        return;
      }
      const doc = doctorList.find((d) => d.doctorId === doctorId);
      toast.success(`Visit started for ${name}${doc ? ` with ${doc.name}` : ''}. Take the fee to send them to triage.`);
      onStarted({ patientId: res.patientId, visitId: String(v._id ?? v.id ?? ''), name });
    } catch (err) {
      setError(apiErrorMessage(err, 'The visit could not be started. Try again.'));
    }
  };

  const title = flow === 'register' ? 'New patient' : patient ? `Start visit · ${patient.name}` : 'Start visit';
  const sub =
    flow === 'register'
      ? 'Register, pick the visit and doctor, then take the fee, all on one screen.'
      : 'Pick the visit type and a doctor with room in their queue.';

  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl space-y-4 p-4 md:p-5" noValidate>
      <div>
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>

      {flow === 'register' && (
        <section aria-label="Patient details" className="space-y-3 rounded-lg border bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="np-first" label="First name" value={form.first} onChange={(v) => setForm((f) => ({ ...f, first: v }))} autoComplete="given-name" required />
            <Field id="np-last" label="Last name" value={form.last} onChange={(v) => setForm((f) => ({ ...f, last: v }))} autoComplete="family-name" required />
            <Field id="np-phone" label="Phone" value={form.phone} onChange={(v) => setForm((f) => ({ ...f, phone: v }))} type="tel" inputMode="tel" required />
            <div className="space-y-1.5">
              <Label htmlFor="np-sex">Sex</Label>
              <select
                id="np-sex"
                required
                value={form.sex}
                onChange={(e) => setForm((f) => ({ ...f, sex: e.target.value as '' | 'F' | 'M' }))}
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Choose</option>
                <option value="F">Female</option>
                <option value="M">Male</option>
              </select>
            </div>
            <Field id="np-age" label="Age (years)" value={form.age} onChange={(v) => setForm((f) => ({ ...f, age: v }))} inputMode="numeric" />
            <Field id="np-dob" label="Or date of birth" value={form.dob} onChange={(v) => setForm((f) => ({ ...f, dob: v }))} type="date" />
            <Field id="np-kin" label="Next of kin phone" value={form.kinPhone} onChange={(v) => setForm((f) => ({ ...f, kinPhone: v }))} type="tel" inputMode="tel" />
          </div>
          <p className="text-xs text-muted-foreground">
            We check for an existing record with the same name and phone before saving. Need more details?{' '}
            <Link to="/reception/register" className="font-medium text-primary underline-offset-2 hover:underline">Full registration form</Link>
          </p>
          {matches.length > 0 && (
            <div className="rounded-md border border-warning/30 bg-warning/10 p-3" aria-live="polite">
              <p className="text-sm font-medium">This patient may already be registered</p>
              <ul className="mt-2 space-y-1">
                {matches.map((m) => {
                  const r = refOf(m);
                  return (
                    <li key={r.id} className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-1 text-sm">
                        {r.name}
                        <span className="text-muted-foreground"> · {[r.code, m.phone, m.age != null ? `${m.age} y` : '', sexLetter(m.gender)].filter(Boolean).join(' · ')}</span>
                      </span>
                      <Button type="button" variant="outline" className="h-10" onClick={() => pickRecord(m)}>Use this record</Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      )}

      {flow === 'visit' && !patient && (
        <section aria-label="Find patient" className="space-y-2 rounded-lg border bg-card p-4">
          <Label htmlFor="sv-search">Find the patient</Label>
          <Input id="sv-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, patient number or phone" className="h-10" autoComplete="off" />
          {lookup.isFetching && <Skeleton className="h-10" />}
          {!lookup.isFetching && debounced.length >= 2 && matches.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No match. <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => setFlow('register')}>Register a new patient</button>
            </p>
          )}
          <ul className="space-y-1">
            {matches.map((m) => {
              const r = refOf(m);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setPatient(r)}
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="text-sm font-medium">{r.name}</span>
                    <span className="text-xs text-muted-foreground">{[r.code, m.phone].filter(Boolean).join(' · ')}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {flow === 'visit' && patient && !initialPatient && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>
            Patient: <span className="font-medium">{patient.name}</span>
            {patient.code && <span className="text-muted-foreground"> · {patient.code}</span>}
          </span>
          <Button type="button" variant="ghost" className="h-10" onClick={() => setPatient(null)}>Change</Button>
        </div>
      )}

      <section aria-label="Visit" className="space-y-4 rounded-lg border bg-card p-4">
        <div className="space-y-2">
          <p id="sv-type" className="text-sm font-medium">Visit</p>
          <div role="radiogroup" aria-labelledby="sv-type" className="flex flex-wrap gap-2">
            {services.map((s) => (
              <button
                key={s.key}
                type="button"
                role="radio"
                aria-checked={service === s.key}
                onClick={() => setService(s.key)}
                className={cn(
                  'h-10 rounded-full border px-4 text-sm font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  service === s.key ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background hover:bg-muted',
                )}
              >
                {s.label} · {s.fee ? formatLe(s.fee) : 'free'}
              </button>
            ))}
          </div>
          {service === 'followup' && <p className="text-xs text-muted-foreground">A follow-up inside the free window is waived automatically.</p>}
        </div>

        <div className="space-y-2">
          <p id="sv-doctor" className="text-sm font-medium">Doctor</p>
          {doctors.isLoading && <Skeleton className="h-12" />}
          {doctors.isError && <p className="text-sm text-muted-foreground">Doctor queues could not load. The visit can still start without a doctor.</p>}
          <div role="radiogroup" aria-labelledby="sv-doctor" className="space-y-2">
            {doctorList.map((d) => {
              const load = doctorLoadMeta(d);
              const on = doctorId === d.doctorId;
              return (
                <button
                  key={d.doctorId}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setDoctorId(d.doctorId)}
                  className={cn(
                    'flex min-h-11 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    on ? 'border-primary bg-accent' : 'border-border bg-background hover:bg-muted/60',
                  )}
                >
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="font-medium">{d.name}</span>
                    {(d.room || d.specialty) && <span className="text-muted-foreground"> · {[d.room, d.specialty].filter(Boolean).join(' · ')}</span>}
                  </span>
                  <Badge variant={load.tone} className="whitespace-nowrap tabular-nums">{load.label}</Badge>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-md border border-critical/30 bg-critical/10 px-3 py-2 text-sm text-critical">{error}</p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button type="button" variant="outline" className="h-11" onClick={onCancel}>Cancel</Button>
        <Button type="submit" className="h-11 flex-1 tabular-nums" disabled={startVisit.isPending}>
          {startVisit.isPending ? 'Starting visit…' : fee ? `Start visit · take ${formatLe(fee)}` : 'Start visit · send to triage'}
        </Button>
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  type = 'text',
  inputMode,
  autoComplete,
  required,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  inputMode?: 'text' | 'tel' | 'numeric' | 'decimal';
  autoComplete?: string;
  required?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full"
      />
    </div>
  );
}
