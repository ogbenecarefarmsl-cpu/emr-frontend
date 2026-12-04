import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useDoctorsLoad, useStartVisit } from '@/hooks/useBilling';
import { useInsuranceLookup } from '@/hooks/useInsurance';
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
  /** Doctor named on the appointment: carried to triage, where the nurse confirms it */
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
  const [form, setForm] = useState({ first: '', last: '', phone: '', age: '', dob: '', sex: '' as '' | 'F' | 'M', kinPhone: '', address: '', email: '' });
  const [showMore, setShowMore] = useState(false);
  const [insured, setInsured] = useState(false);
  const [ins, setIns] = useState({
    programCode: '',
    subEntityCode: '',
    memberNumber: '',
    memberName: '',
    responsiblePerson: '',
    responsiblePhone: '',
    responsibleAddress: '',
  });
  /** Set when the server refuses insurance cover; the desk can then charge the fee instead */
  const [insuranceProblem, setInsuranceProblem] = useState<string | null>(null);
  const { data: programs = [] } = useInsuranceLookup();
  const subEntities = programs.find((p) => p.code === ins.programCode)?.subEntities ?? [];
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [service, setService] = useState<ServiceKey>('general');
  // Reception does not assign doctors: the nurse does at triage. Only a specialist visit names one here.
  const [specialistId, setSpecialistId] = useState<string | null>(null);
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

  const doctorList = useMemo(() => doctors.data ?? [], [doctors.data]);
  // The appointment's doctor, if it names one, is passed on as a suggestion for the nurse
  const appointmentDoctor = useMemo(
    () => (doctorName ? doctorList.find((d) => d.name.toLowerCase().includes(doctorName.toLowerCase().replace(/^dr\.?\s*/, ''))) : undefined),
    [doctorList, doctorName],
  );

  const pickRecord = (p: DuplicatePatient) => {
    setPatient(refOf(p));
    setFlow('visit');
    setError(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void start(false);
  };

  const start = async (selfPay: boolean) => {
    setError(null);
    setInsuranceProblem(null);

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
      if (insured && !ins.programCode) return setError('Choose the insurance scheme, or untick "Patient has insurance".');
      if (insured && !ins.memberNumber.trim()) return setError('Enter the member number from the insurance card.');
      newPatient = {
        firstName: first,
        lastName: last,
        phone,
        gender: form.sex,
        ...ageFields,
        dateOfBirth: form.dob || undefined,
        nextOfKinPhone: form.kinPhone.trim() ? normalizePhone(form.kinPhone) : undefined,
        address: form.address.trim() || undefined,
        email: form.email.trim() || undefined,
        insurance: insured
          ? {
              programCode: ins.programCode,
              subEntityCode: ins.subEntityCode || undefined,
              memberNumber: ins.memberNumber.trim(),
              memberName: ins.memberName.trim() || `${first} ${last}`,
              responsiblePerson: ins.responsiblePerson.trim() || undefined,
              responsiblePhone: ins.responsiblePhone.trim() || undefined,
              responsibleAddress: ins.responsibleAddress.trim() || undefined,
            }
          : undefined,
      };
    } else if (!patient) {
      return setError('Find the patient first.');
    }

    if (service === 'specialist' && !specialistId) return setError('Choose the specialist.');

    const visit: Omit<NewVisitInput, 'patientId'> = {
      doctorId: (service === 'specialist' ? specialistId : appointmentDoctor?.doctorId) ?? undefined,
      visitType: service === 'followup' ? 'follow_up' : 'new',
      consultationFee: fee,
      serviceType: service === 'specialist' ? 'specialist_consultation' : 'normal_consultation',
      specialistId: service === 'specialist' ? specialistId ?? undefined : undefined,
      selfPayOverride: selfPay || undefined,
    };

    try {
      const res = await startVisit.mutateAsync({ newPatient, patientId: patient?.id, visit, appointmentId });
      const name = newPatient ? `${newPatient.firstName} ${newPatient.lastName}` : patient?.name ?? 'Patient';
      const v = res.visit as { _id?: string; id?: string; consultationFeeWaived?: boolean; consultationCoveredByInsurance?: boolean };
      if (res.checkInFailed) toast.warning('Visit started, but the appointment could not be marked as checked in.');
      if (v.consultationFeeWaived || v.consultationCoveredByInsurance || fee === 0) {
        toast.success(`${name} goes straight to the nurse${v.consultationFeeWaived ? ' (free follow-up)' : v.consultationCoveredByInsurance ? ' (covered by insurance)' : ''}.`);
        onDone();
        return;
      }
      toast.success(`Visit started for ${name}. Take the fee, then the patient goes to the nurse.`);
      onStarted({ patientId: res.patientId, visitId: String(v._id ?? v.id ?? ''), name });
    } catch (err) {
      const saved = (err as { savedPatient?: DeskPatientRef } | null)?.savedPatient;
      if (saved) {
        // The record exists now; any retry only starts the visit.
        setPatient(saved);
        setFlow('visit');
      }
      const message = apiErrorMessage(err, 'The visit could not be started. Try again.');
      if (!selfPay && /insurance/i.test(message)) {
        // Keep the server's reason, drop its developer hint ("Use self-pay override …").
        const reason = message.split(/(?<=\.)\s+/).filter((part) => !/override/i.test(part)).join(' ');
        setInsuranceProblem(`${reason || 'The insurance check failed.'} The patient can pay the fee themselves instead.`);
        return;
      }
      setError(saved ? `${saved.name} is registered, but the visit did not start. ${message}` : message);
    }
  };

  const title = flow === 'register' ? 'Register a new patient' : patient ? `New visit · ${patient.name}` : 'Returning patient';
  const sub =
    flow === 'register'
      ? 'First time at the clinic. Fill in their details and take the fee. The nurse sends them to a doctor.'
      : patient
        ? 'Choose the visit type and take the fee. The nurse sends them to a doctor.'
        : 'Already has a patient number. Find them, then take the fee.';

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
          <p className="text-xs text-muted-foreground">We warn you if someone with the same name or phone is already registered.</p>

          <button
            type="button"
            className="text-sm font-medium text-primary underline-offset-2 hover:underline"
            aria-expanded={showMore}
            onClick={() => setShowMore((v) => !v)}
          >
            {showMore ? 'Hide address and email' : 'Add address and email (optional)'}
          </button>
          {showMore && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="np-address" label="Address" value={form.address} onChange={(v) => setForm((f) => ({ ...f, address: v }))} autoComplete="street-address" />
              <Field id="np-email" label="Email" value={form.email} onChange={(v) => setForm((f) => ({ ...f, email: v }))} type="email" autoComplete="email" />
            </div>
          )}

          <label htmlFor="np-insured" className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-muted/40">
            <input
              id="np-insured"
              type="checkbox"
              checked={insured}
              onChange={(e) => setInsured(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
            />
            <span>
              <span className="block text-sm font-medium">Patient has insurance</span>
              <span className="block text-xs text-muted-foreground">Tick this if they show an insurance card. The scheme then pays the consultation fee.</span>
            </span>
          </label>

          {insured && (
            <div className="space-y-3 rounded-md border bg-muted/30 p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="np-scheme">Insurance scheme</Label>
                  <select
                    id="np-scheme"
                    value={ins.programCode}
                    onChange={(e) => setIns((s) => ({ ...s, programCode: e.target.value, subEntityCode: '' }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Choose</option>
                    {programs.map((p) => <option key={p._id} value={p.code}>{p.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="np-employer">Employer or group</Label>
                  <select
                    id="np-employer"
                    value={ins.subEntityCode}
                    disabled={!ins.programCode || subEntities.length === 0}
                    onChange={(e) => setIns((s) => ({ ...s, subEntityCode: e.target.value }))}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  >
                    <option value="">{ins.programCode ? (subEntities.length ? 'Choose' : 'None for this scheme') : 'Choose the scheme first'}</option>
                    {subEntities.map((s) => <option key={s._id} value={s.code}>{s.name}</option>)}
                  </select>
                </div>
                <Field id="np-member" label="Member number" value={ins.memberNumber} onChange={(v) => setIns((s) => ({ ...s, memberNumber: v }))} required />
                <Field id="np-member-name" label="Name on the card" value={ins.memberName} onChange={(v) => setIns((s) => ({ ...s, memberName: v }))} />
                <Field id="np-resp" label="Main member (if a dependant)" value={ins.responsiblePerson} onChange={(v) => setIns((s) => ({ ...s, responsiblePerson: v }))} />
                <Field id="np-resp-phone" label="Main member phone" value={ins.responsiblePhone} onChange={(v) => setIns((s) => ({ ...s, responsiblePhone: v }))} type="tel" inputMode="tel" />
              </div>
              <p className="text-xs text-muted-foreground">Leave "Name on the card" empty if it matches the patient's name.</p>
            </div>
          )}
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

        {service === 'specialist' ? (
          <div className="space-y-2">
            <p id="sv-doctor" className="text-sm font-medium">Specialist</p>
            {doctors.isLoading && <Skeleton className="h-12" />}
            {doctors.isError && <p className="text-sm text-muted-foreground">The doctor list could not load. Try again, or choose another visit type.</p>}
            <div role="radiogroup" aria-labelledby="sv-doctor" className="space-y-2">
              {doctorList.map((d) => {
                const load = doctorLoadMeta(d);
                const on = specialistId === d.doctorId;
                return (
                  <button
                    key={d.doctorId}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setSpecialistId(d.doctorId)}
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
        ) : (
          <p className="text-sm text-muted-foreground">
            {appointmentDoctor
              ? `Booked with ${appointmentDoctor.name}. The nurse confirms the doctor at triage.`
              : 'After the fee, the patient goes to the nurse for vitals. The nurse sends them to a doctor.'}
          </p>
        )}
      </section>

      {insuranceProblem && (
        <div role="alert" className="space-y-2 rounded-md border border-warning/30 bg-warning/10 p-3">
          <p className="text-sm font-medium">Insurance will not cover this visit</p>
          <p className="text-sm text-muted-foreground">{insuranceProblem}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="h-10 tabular-nums" disabled={startVisit.isPending} onClick={() => void start(true)}>
              {startVisit.isPending ? 'Starting visit…' : `Patient pays · take ${formatLe(fee)}`}
            </Button>
            <Button type="button" variant="outline" className="h-10" onClick={onCancel}>Don't start the visit</Button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-md border border-critical/30 bg-critical/10 px-3 py-2 text-sm text-critical">{error}</p>
      )}

      {/* While the insurance box is up, its own two buttons are the only choices. */}
      <div className={insuranceProblem ? 'hidden' : 'flex flex-col-reverse gap-2 sm:flex-row'}>
        <Button type="button" variant="outline" className="h-11" onClick={onCancel}>Cancel</Button>
        <Button type="submit" className="h-11 flex-1 tabular-nums" disabled={startVisit.isPending}>
          {startVisit.isPending
            ? 'Starting visit…'
            : flow === 'register' && insured
              ? 'Register · insurance pays the fee'
              : fee
                ? `${flow === 'register' ? 'Register' : 'Start visit'} · take ${formatLe(fee)}`
                : `${flow === 'register' ? 'Register' : 'Start visit'} · send to triage`}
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
