import { useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PatientBanner } from '@/components/clinical/PatientBanner';
import { admissionsAPI } from '@/services/api';
import { apiErrorMessage } from '@/lib/apiError';
import { calculateNews2, CONSCIOUSNESS_WORD, NEWS2_BAND_LABEL, observationIntervalHours, pointsTone, type Consciousness } from '@/lib/earlyWarning';
import { cn } from '@/lib/utils';
import { DoseTaskRow } from './DoseTaskRow';
import { AlertnessSelect, News2Badge, Section, VitalField } from './parts';
import { ESCALATION_PREFIX, ON_OXYGEN_NOTE, bedLabelOf, dueLabel, hhmm, HOUR, type BedModel } from './stationModel';

const n = (v: string): number | null => {
  if (v.trim() === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

const RANGES: Record<string, [number, number, string]> = {
  rr: [4, 80, 'breaths'],
  spo2: [50, 100, 'SpO₂'],
  temp: [25, 45, 'temperature'],
  sbp: [40, 300, 'BP top'],
  dbp: [20, 200, 'BP bottom'],
  hr: [20, 250, 'pulse'],
};

type ObsForm = { rr: string; spo2: string; temp: string; sbp: string; dbp: string; hr: string; avpu: Consciousness; onOxygen: boolean };

export function BedPane({ bed, now, shiftLabel }: { bed: BedModel; now: number; shiftLabel: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const obsRef = useRef<HTMLDivElement>(null);
  const latest = bed.latest;
  const adult = !bed.child;
  const score = adult ? latest?.news.total ?? 0 : 0;
  // One parameter scoring 3 also needs a doctor review, even when the total is low.
  const needsReview = adult && (score >= 5 || !!latest?.news.anySingleThree);
  const first = bed.name.split(' ')[0];

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['admissions'] });
  };

  // ---------------- escalation
  const escalate = useMutation({
    mutationFn: () =>
      admissionsAPI.addNursingNote(bed.id, {
        narrative: `${ESCALATION_PREFIX} to ${bed.doctorName}: NEWS2 ${score} (${latest ? NEWS2_BAND_LABEL[latest.news.band] : ''}) at ${latest ? hhmm(latest.at) : ''}. Observations every ${bed.intervalHours} h.`,
      }),
    onSuccess: () => {
      invalidate();
      toast.success(`Escalation to ${bed.doctorName} logged in the nursing notes.`, { description: 'Phone or call the doctor as well.' });
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Could not log the escalation.')),
  });

  // ---------------- observations
  const [form, setForm] = useState<ObsForm>({ rr: '', spo2: '', temp: '', sbp: '', dbp: '', hr: '', avpu: 'A', onOxygen: !!latest?.onOxygen });
  const set = (patch: Partial<ObsForm>) => setForm((f) => ({ ...f, ...patch }));
  const live = useMemo(
    () =>
      calculateNews2({
        respiratoryRate: n(form.rr),
        oxygenSaturation: n(form.spo2),
        onOxygen: form.onOxygen,
        temperature: n(form.temp),
        systolicBp: n(form.sbp),
        heartRate: n(form.hr),
        consciousness: form.avpu,
      }),
    [form],
  );
  const saveObs = useMutation({
    mutationFn: () =>
      admissionsAPI.recordVitals(bed.id, {
        respiratoryRate: n(form.rr),
        oxygenSaturation: n(form.spo2),
        temperature: n(form.temp),
        bloodPressure: `${Math.round(n(form.sbp) as number)}/${Math.round(n(form.dbp) as number)}`,
        heartRate: n(form.hr),
        consciousnessLevel: CONSCIOUSNESS_WORD[form.avpu],
        notes: form.onOxygen ? ON_OXYGEN_NOTE : undefined,
      }),
    onSuccess: () => {
      invalidate();
      const every = observationIntervalHours(live.total, live.anySingleThree);
      if (!adult) {
        toast.success('Observations saved. Check them against the child chart.');
        setForm({ rr: '', spo2: '', temp: '', sbp: '', dbp: '', hr: '', avpu: 'A', onOxygen: form.onOxygen });
        return;
      }
      toast.success(`Saved. NEWS2 ${live.total} (${NEWS2_BAND_LABEL[live.band]}).`, {
        description: live.total >= 5 || live.anySingleThree ? `Tell ${bed.doctorName}. Next observations in ${every} h.` : `Next observations in ${every} h.`,
      });
      setForm({ rr: '', spo2: '', temp: '', sbp: '', dbp: '', hr: '', avpu: 'A', onOxygen: form.onOxygen });
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Could not save the observations.')),
  });
  const submitObs = () => {
    const need = (['rr', 'spo2', 'temp', 'sbp', 'dbp', 'hr'] as const).filter((k) => n(form[k]) === null);
    if (need.length) {
      toast.warning('Enter all six: breaths, SpO₂, temperature, both BP numbers and pulse.');
      return;
    }
    const bad = Object.entries(RANGES).filter(([k, [min, max]]) => {
      const v = n(form[k as keyof ObsForm] as string) as number;
      return v < min || v > max;
    });
    if (bad.length) {
      toast.warning(`Check ${bad.map(([, [min, max, label]]) => `${label} (${min}–${max})`).join(', ')}.`);
      return;
    }
    saveObs.mutate();
  };

  // ---------------- fluids
  const [fluidOpen, setFluidOpen] = useState(false);
  const [fluid, setFluid] = useState({ direction: 'intake' as 'intake' | 'output', fluidType: 'Oral', volume: '' });
  const fluidIds = { dir: useId(), type: useId() };
  const saveFluid = useMutation({
    mutationFn: () => admissionsAPI.recordFluid(bed.id, { direction: fluid.direction, fluidType: fluid.fluidType, volumeMl: n(fluid.volume) as number }),
    onSuccess: () => {
      invalidate();
      toast.success(`${fluid.direction === 'intake' ? 'Intake' : 'Output'} of ${fluid.volume} mL recorded.`);
      setFluid((f) => ({ ...f, volume: '' }));
      setFluidOpen(false);
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Could not record the fluid.')),
  });
  const fluidTypes = fluid.direction === 'intake' ? ['Oral', 'IV fluid', 'Blood', 'NG feed'] : ['Urine', 'Stool', 'Vomit', 'Drain'];

  // ---------------- nursing note
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState('');
  const noteId = useId();
  const saveNote = useMutation({
    mutationFn: () => admissionsAPI.addNursingNote(bed.id, { narrative: note.trim() }),
    onSuccess: () => {
      invalidate();
      toast.success('Nursing note saved.');
      setNote('');
      setNoteOpen(false);
    },
    onError: (e) => toast.error(apiErrorMessage(e, 'Could not save the note.')),
  });

  const obsDue = dueLabel(bed.obsDueAt, now);
  const todaysObs = bed.obs.filter((o) => o.at >= now - 24 * HOUR).slice(-8).reverse();
  const balance = bed.fluidsIn - bed.fluidsOut;
  const fmt = (v: number) => v.toLocaleString();

  return (
    <div>
      <PatientBanner
        patient={{ ...(bed.patient ?? {}), allergies: bed.allergies }}
        coverage={`${bedLabelOf(bed.wardType, bed.bedNumber)} · ${bed.diagnosis} · day ${bed.day} · ${bed.doctorName}`}
        actions={!adult ? <Badge variant="neutral">Child: use the child chart</Badge> : latest ? <News2Badge result={latest.news} suffix={`(${hhmm(latest.at)})`} /> : <Badge variant="neutral">No observations yet</Badge>}
        showJourney={false}
      />

      {needsReview && !bed.escalatedAt && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-critical/30 bg-critical/10 px-4 py-3 md:px-5">
          <p className="min-w-0 flex-1 basis-60 text-sm text-critical">
            <strong className="font-semibold">
              NEWS2 {score}{score < 5 ? ' (one sign far from normal)' : ''}: {score >= 7 ? 'call the doctor now.' : score >= 5 ? 'tell the doctor within the hour.' : 'ask the doctor to review.'}
            </strong>{' '}
            Repeat observations every {bed.intervalHours} hour{bed.intervalHours === 1 ? '' : 's'}.
          </p>
          <Button variant="destructive" className="h-10" disabled={escalate.isPending} onClick={() => escalate.mutate()}>
            {escalate.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}
            Alert {bed.doctorName}
          </Button>
        </div>
      )}
      {needsReview && bed.escalatedAt && (
        <div role="status" className="border-b bg-muted px-4 py-2.5 text-sm md:px-5">
          {bed.doctorName} was alerted at {hhmm(bed.escalatedAt)}. Keep observations every {bed.intervalHours} hour{bed.intervalHours === 1 ? '' : 's'}.
        </div>
      )}

      <div className="grid gap-4 p-4 md:p-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Section title={`Today for ${first}`} description="Medicines and observations in one list">
            <div className="flex items-start gap-3 py-3 first:pt-0">
              <span className={cn('w-12 shrink-0 pt-0.5 text-sm font-semibold tabular-nums', obsDue.tone === 'critical' ? 'text-critical' : 'text-foreground')}>
                {hhmm(bed.obsDueAt)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">Observations</span>
                <span className="block text-xs text-muted-foreground">
                  Check · every {bed.intervalHours} h{latest ? ` · last ${hhmm(latest.at)}` : ' · none recorded yet'}
                </span>
              </span>
              <Badge variant={obsDue.tone === 'neutral' ? 'neutral' : obsDue.tone} className="whitespace-nowrap tabular-nums">
                {obsDue.text}
              </Badge>
            </div>
            <div className="pb-2 sm:pl-[60px]">
              <Button
                variant="outline"
                className="h-10"
                onClick={() => {
                  obsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  obsRef.current?.querySelector('input')?.focus();
                }}
              >
                Record now
              </Button>
            </div>
            {bed.doses.map((d) => (
              <DoseTaskRow key={`${d.key}:${d.dueAt}`} dose={d} now={now} />
            ))}
            {bed.doses.length === 0 && <p className="border-t pt-3 text-sm text-muted-foreground">No medicines on the chart for {first}.</p>}
          </Section>

          <div ref={obsRef} className="scroll-mt-4">
            <Section title="Record observations" actions={!adult ? <Badge variant="neutral">NEWS2 is for adults</Badge> : live.measured >= 3 ? <News2Badge result={live} /> : <Badge variant="neutral">Score appears as you type</Badge>}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <VitalField label="Breaths /min" placeholder={latest?.rr != null ? String(latest.rr) : '16'} value={form.rr} onChange={(v) => set({ rr: v })} tone={adult ? pointsTone(live.points.respiratoryRate) : null} />
                <VitalField label="SpO₂ %" placeholder={latest?.spo2 != null ? String(latest.spo2) : '98'} value={form.spo2} onChange={(v) => set({ spo2: v })} tone={adult ? pointsTone(live.points.oxygenSaturation) : null} />
                <VitalField label="Temp °C" placeholder={latest?.temp != null ? String(latest.temp) : '36.8'} value={form.temp} onChange={(v) => set({ temp: v })} tone={adult ? pointsTone(live.points.temperature) : null} />
                <VitalField label="BP top (systolic)" placeholder={latest?.sbp != null ? String(latest.sbp) : '120'} value={form.sbp} onChange={(v) => set({ sbp: v })} tone={adult ? pointsTone(live.points.systolicBp) : null} />
                <VitalField label="BP bottom" placeholder={latest?.dbp != null ? String(latest.dbp) : '80'} value={form.dbp} onChange={(v) => set({ dbp: v })} />
                <VitalField label="Pulse /min" placeholder={latest?.hr != null ? String(latest.hr) : '76'} value={form.hr} onChange={(v) => set({ hr: v })} tone={adult ? pointsTone(live.points.heartRate) : null} />
                <AlertnessSelect value={form.avpu} onChange={(v) => set({ avpu: v })} tone={adult ? pointsTone(live.points.consciousness) : null} />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <label className="inline-flex min-h-10 items-center gap-2 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-primary" checked={form.onOxygen} onChange={(e) => set({ onOxygen: e.target.checked })} />
                  On oxygen
                </label>
                <Button className="ml-auto h-10" disabled={saveObs.isPending} onClick={submitObs}>
                  {saveObs.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}
                  Save observations
                </Button>
              </div>
            </Section>
          </div>
        </div>

        <aside className="min-w-0 space-y-4" aria-label="Chart">
          <Section title="Observations today">
            {todaysObs.length === 0 ? (
              <p className="text-sm text-muted-foreground">None in the last 24 hours.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <caption className="sr-only">Observations in the last 24 hours, newest first</caption>
                  <thead>
                    <tr className="text-left text-xs font-medium text-muted-foreground">
                      <th scope="col" className="py-1 pr-2 font-medium">Time</th>
                      <th scope="col" className="py-1 pr-2 font-medium">RR</th>
                      <th scope="col" className="py-1 pr-2 font-medium">SpO₂</th>
                      <th scope="col" className="py-1 pr-2 font-medium">Temp</th>
                      <th scope="col" className="py-1 pr-2 font-medium">BP</th>
                      <th scope="col" className="py-1 pr-2 font-medium">HR</th>
                      <th scope="col" className="py-1 font-medium">NEWS2</th>
                    </tr>
                  </thead>
                  <tbody>
                    {todaysObs.map((o) => {
                      const cell = (p: number) => (!adult ? '' : p >= 3 ? 'font-semibold text-critical' : p > 0 ? 'font-medium text-warning' : '');
                      return (
                        <tr key={o.at} className="border-t">
                          <td className="py-1.5 pr-2">{hhmm(o.at)}</td>
                          <td className={cn('py-1.5 pr-2', cell(o.news.points.respiratoryRate))}>{o.rr ?? '–'}</td>
                          <td className={cn('py-1.5 pr-2', cell(o.news.points.oxygenSaturation))}>
                            {o.spo2 ?? '–'}
                            {o.onOxygen ? '*' : ''}
                          </td>
                          <td className={cn('py-1.5 pr-2', cell(o.news.points.temperature))}>{o.temp ?? '–'}</td>
                          <td className={cn('py-1.5 pr-2', cell(o.news.points.systolicBp))}>{o.sbp != null ? `${o.sbp}/${o.dbp ?? '–'}` : '–'}</td>
                          <td className={cn('py-1.5 pr-2', cell(o.news.points.heartRate))}>{o.hr ?? '–'}</td>
                          <td className="py-1.5">
                            {adult ? (
                              <Badge variant={o.news.band === 'high' ? 'critical' : o.news.band === 'low' ? 'neutral' : 'warning'} className="tabular-nums">
                                {o.news.total}
                              </Badge>
                            ) : (
                              '–'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Next observations {bed.obsDueAt <= now ? `overdue since ${hhmm(bed.obsDueAt)}` : `due ${hhmm(bed.obsDueAt)}`}
              {todaysObs.some((o) => o.onOxygen) ? ' · * on oxygen' : ''}
            </p>
          </Section>

          <Section title="Fluids this shift" description={shiftLabel}>
            <dl className="space-y-1 text-sm tabular-nums">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">In</dt>
                <dd>{fmt(bed.fluidsIn)} mL</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Out</dt>
                <dd>{fmt(bed.fluidsOut)} mL</dd>
              </div>
              <div className="flex justify-between border-t pt-1 font-semibold">
                <dt>Balance</dt>
                <dd>
                  {balance > 0 ? '+' : ''}
                  {fmt(balance)} mL
                </dd>
              </div>
            </dl>
            {!fluidOpen ? (
              <Button variant="outline" className="mt-3 h-10 w-full" onClick={() => setFluidOpen(true)}>
                Add intake or output
              </Button>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor={fluidIds.dir} className="text-xs font-medium text-muted-foreground">
                      In or out
                    </label>
                    <select
                      id={fluidIds.dir}
                      value={fluid.direction}
                      onChange={(e) => {
                        const direction = e.target.value as 'intake' | 'output';
                        setFluid((f) => ({ ...f, direction, fluidType: direction === 'intake' ? 'Oral' : 'Urine' }));
                      }}
                      className="h-10 rounded-md border border-input bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="intake">Intake</option>
                      <option value="output">Output</option>
                    </select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor={fluidIds.type} className="text-xs font-medium text-muted-foreground">
                      Type
                    </label>
                    <select
                      id={fluidIds.type}
                      value={fluid.fluidType}
                      onChange={(e) => setFluid((f) => ({ ...f, fluidType: e.target.value }))}
                      className="h-10 rounded-md border border-input bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {fluidTypes.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <VitalField label="Volume mL" value={fluid.volume} onChange={(v) => setFluid((f) => ({ ...f, volume: v }))} step="1" />
                <div className="flex gap-2">
                  <Button
                    className="h-10 flex-1"
                    disabled={saveFluid.isPending}
                    onClick={() => {
                      const v = n(fluid.volume);
                      if (v === null || v < 1 || v > 20000) {
                        toast.warning('Enter a volume between 1 and 20,000 mL.');
                        return;
                      }
                      saveFluid.mutate();
                    }}
                  >
                    Save
                  </Button>
                  <Button variant="ghost" className="h-10" onClick={() => setFluidOpen(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </Section>

          <Section title="Care">
            {bed.care.length > 0 ? (
              <ul className="space-y-1 text-sm">
                {bed.care.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No care plan items recorded.</p>
            )}
            {noteOpen && (
              <div className="mt-3 space-y-2">
                <label htmlFor={noteId} className="text-xs font-medium text-muted-foreground">
                  Nursing note
                </label>
                <textarea
                  id={noteId}
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full rounded-md border border-input bg-card px-2.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="flex gap-2">
                  <Button className="h-10 flex-1" disabled={!note.trim() || saveNote.isPending} onClick={() => saveNote.mutate()}>
                    Save note
                  </Button>
                  <Button variant="ghost" className="h-10" onClick={() => setNoteOpen(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {!noteOpen && (
                <Button variant="outline" className="h-10" onClick={() => setNoteOpen(true)}>
                  Nursing note
                </Button>
              )}
              <Button variant="outline" className="h-10" onClick={() => navigate(`/nurse/admissions?admissionId=${bed.id}`)}>
                More: incident, transfer
              </Button>
            </div>
          </Section>
        </aside>
      </div>
    </div>
  );
}
