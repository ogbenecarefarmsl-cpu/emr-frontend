import { useId, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { admissionsAPI } from '@/services/api';
import { apiErrorMessage } from '@/lib/apiError';
import { NEWS2_BAND_LABEL } from '@/lib/earlyWarning';
import { News2Badge } from './parts';
import { bedLabelOf, hhmm, idOf, type AnyRec, type BedModel, type DoseTask } from './stationModel';

interface Sbar {
  s: string;
  b: string;
  a: string;
  r: string;
}

function draftSbar(bed: BedModel, worklist: AnyRec[], shiftStart: number, now: number): Sbar {
  const latest = bed.latest;
  const s = [
    `${bed.diagnosis}.`,
    latest && bed.child ? `Latest observations at ${hhmm(latest.at)} (child chart).` : latest ? `Latest NEWS2 ${latest.news.total} (${NEWS2_BAND_LABEL[latest.news.band]}) at ${hhmm(latest.at)}.` : 'No observations recorded yet.',
    bed.escalatedAt ? `${bed.doctorName} alerted at ${hhmm(bed.escalatedAt)}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const b = [`Day ${bed.day}`, bed.doctorName, bed.allergies.length ? `Allergy: ${bed.allergies.join(', ')}` : 'No known allergies'].join(' · ');

  // Everything charted this shift: the admission's own medication log is the full record
  // (prescription doses given on the ward are copied into it by the server). Prescription
  // logs from the worklist fill any gap, de-duplicated by medicine name and time.
  type Charted = { name: string; at: number; refused: boolean; reason?: string };
  const charted: Charted[] = [];
  const seen = (name: string, at: number) =>
    charted.some((c) => c.name.toLowerCase() === name.toLowerCase() && Math.abs(c.at - at) <= 2 * 60 * 1000);
  const take = (entry: AnyRec) => {
    const at = new Date(entry?.administeredAt).getTime();
    const name = String(entry?.medicationName ?? '').trim();
    if (!name || !Number.isFinite(at) || at < shiftStart || seen(name, at)) return;
    charted.push({ name, at, refused: !!entry.refused || entry.given === false, reason: entry.refusalReason });
  };
  for (const entry of bed.admission?.medicationLog ?? []) take(entry);
  for (const rx of worklist) {
    if (idOf(rx.patientId) !== bed.patientKey) continue;
    for (const entry of rx.administrationLog ?? []) take(entry);
  }
  charted.sort((x, y) => x.at - y.at);
  const given: string[] = [];
  const notGiven: string[] = [];
  for (const c of charted) {
    if (c.refused) notGiven.push(`${c.name} not given${c.reason ? ` (${String(c.reason).toLowerCase()})` : ''}`);
    else given.push(`${c.name} ${hhmm(c.at)}`);
  }
  const obsThisShift = bed.obs.filter((o) => o.at >= shiftStart).length;
  const balance = bed.fluidsIn - bed.fluidsOut;
  const a = [
    given.length ? `Given: ${given.join(', ')}.` : '',
    notGiven.length ? `${notGiven.join(', ')}.` : '',
    obsThisShift ? `${obsThisShift} set${obsThisShift === 1 ? '' : 's'} of observations.` : '',
    bed.fluidsIn || bed.fluidsOut ? `Fluids in ${bed.fluidsIn} mL, out ${bed.fluidsOut} mL (balance ${balance > 0 ? '+' : ''}${balance} mL).` : '',
  ]
    .filter(Boolean)
    .join(' ') || 'Nothing recorded yet this shift.';

  const left = bed.doses.map((d: DoseTask) => `${d.medication} ${d.dueAt < now ? `overdue since ${hhmm(d.dueAt)}` : hhmm(d.dueAt)}`);
  left.push(`Observations ${bed.obsDueAt < now ? `overdue since ${hhmm(bed.obsDueAt)}` : `due ${hhmm(bed.obsDueAt)}`} (every ${bed.intervalHours} h)`);
  return { s, b, a, r: left.join(', ') + '.' };
}

export function HandoverPane({
  beds,
  worklist,
  shift,
  now,
  onDone,
}: {
  beds: BedModel[];
  worklist: AnyRec[];
  shift: { name: 'day' | 'night'; label: string; start: number };
  now: number;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const toId = useId();
  const [to, setTo] = useState('');
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  // Beds whose handover already saved; a retry only re-sends the ones that failed.
  const [savedBeds, setSavedBeds] = useState<Record<string, true>>({});
  const drafts = useMemo(() => beds.map((b) => ({ bed: b, sbar: draftSbar(b, worklist, shift.start, now) })), [beds, worklist, shift.start, now]);

  const save = async () => {
    setTried(true);
    if (!to.trim()) {
      toast.warning('Write who you are handing over to first.');
      return;
    }
    setSaving(true);
    const pending = drafts.filter(({ bed }) => !savedBeds[bed.id]);
    const results = await Promise.allSettled(
      pending.map(({ bed, sbar }) =>
        admissionsAPI.addShiftHandover(bed.id, {
          shift: shift.name,
          conditionSummary: sbar.s,
          latestVitalsSummary: bed.latest
            ? `RR ${bed.latest.rr ?? '–'}, SpO2 ${bed.latest.spo2 ?? '–'}${bed.latest.onOxygen ? ' on oxygen' : ''}, T ${bed.latest.temp ?? '–'}, BP ${bed.latest.sbp ?? '–'}/${bed.latest.dbp ?? '–'}, HR ${bed.latest.hr ?? '–'} at ${hhmm(bed.latest.at)}`
            : undefined,
          risksAndAllergies: sbar.b,
          notes: [sbar.a, extra[bed.id]?.trim()].filter(Boolean).join(' '),
          tasksForNextShift: sbar.r,
          medicationsDue: bed.doses.map((d) => `${d.medication} ${hhmm(d.dueAt)}`).join(', ') || undefined,
          receivingNurse: to.trim(),
        }),
      ),
    );
    setSaving(false);
    qc.invalidateQueries({ queryKey: ['admissions'] });
    const nowSaved: Record<string, true> = {};
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') nowSaved[pending[i].bed.id] = true;
    });
    setSavedBeds((prev) => ({ ...prev, ...nowSaved }));
    const failed = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    if (failed.length) {
      toast.error(
        `${failed.length} of ${drafts.length} handovers did not save. Press Hand over again to retry only those. ${apiErrorMessage(failed[0].reason, '')}`.trim(),
      );
      return;
    }
    toast.success(`Handed over ${drafts.length} patient${drafts.length === 1 ? '' : 's'} to ${to.trim()}.`);
    onDone();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-5">
      <div>
        <h1 className="text-xl font-semibold">Shift handover</h1>
        <p className="text-sm text-muted-foreground">Drafted from what was recorded this shift. Check each patient, add anything missing, then hand over.</p>
      </div>
      {drafts.length === 0 && <EmptyState title="No inpatients to hand over" description="Admitted patients appear here with a drafted handover." />}
      {drafts.map(({ bed, sbar }) => (
        <section key={bed.id} className="space-y-2 rounded-lg border bg-card p-4" aria-label={`Handover for ${bed.name}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">
              {bedLabelOf(bed.wardType, bed.bedNumber)} · {bed.name}
            </h2>
            <span className="flex items-center gap-2">
              {savedBeds[bed.id] && <span className="text-xs font-medium text-success">Handed over</span>}
              {bed.latest && !bed.child && <News2Badge result={bed.latest.news} />}
            </span>
          </div>
          <dl className="space-y-1.5 text-sm">
            <div>
              <dt className="inline font-semibold">Situation </dt>
              <dd className="inline">{sbar.s}</dd>
            </div>
            <div>
              <dt className="inline font-semibold">Background </dt>
              <dd className="inline">{sbar.b}</dd>
            </div>
            <div>
              <dt className="inline font-semibold">This shift </dt>
              <dd className="inline">{sbar.a}</dd>
            </div>
            <div>
              <dt className="inline font-semibold">Next </dt>
              <dd className="inline">{sbar.r}</dd>
            </div>
          </dl>
          <label className="block text-xs font-medium text-muted-foreground" htmlFor={`extra-${bed.id}`}>
            Anything to add
          </label>
          <textarea
            id={`extra-${bed.id}`}
            rows={2}
            value={extra[bed.id] ?? ''}
            onChange={(e) => setExtra((x) => ({ ...x, [bed.id]: e.target.value }))}
            className="w-full rounded-md border border-input bg-card px-2.5 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </section>
      ))}
      {drafts.length > 0 && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
            <label htmlFor={toId} className="text-xs font-medium text-muted-foreground">
              Handing over to
            </label>
            <input
              id={toId}
              value={to}
              placeholder="Name of the incoming nurse"
              onChange={(e) => setTo(e.target.value)}
              aria-invalid={tried && !to.trim() ? true : undefined}
              className="h-10 rounded-md border border-input bg-card px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <Button className="h-10" disabled={saving} onClick={save}>
            {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}
            {Object.keys(savedBeds).length > 0 ? 'Retry the ones that failed' : 'Hand over'}
          </Button>
        </div>
      )}
    </div>
  );
}
