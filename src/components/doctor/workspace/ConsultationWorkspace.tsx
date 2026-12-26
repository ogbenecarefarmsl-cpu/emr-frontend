import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Clock, FlaskConical, Pill, Plus, Send, BedDouble, ClipboardList, Syringe, TestTube } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PatientBanner } from '@/components/clinical/PatientBanner';
import { patientService } from '@/services/patientService';
import { apiErrorMessage, encounterService, type CompleteEncounterInput, type EncounterOutcome } from '@/services/encounterService';
import { careTaskService } from '@/services/careTaskService';
import { ordersAPI } from '@/services/api';
import { useRefreshCareTasks, useVisitInstructions } from '@/hooks/useCareTasks';
import { getVisitPatient } from '@/lib/visitStatus';
import { cn } from '@/lib/utils';
import { SoapNote } from './SoapNote';
import { OrderComposer, type OrderKind } from './OrderComposer';
import { FinishVisitSheet } from './FinishVisitSheet';
import { forgetDraft, useEncounterDraft } from './useEncounterDraft';
import {
  clockTime,
  draftPayload,
  encounterLabel,
  encounterState,
  pastVisits,
  readVitals,
  recentMedicines,
  splitDiagnoses,
  visitFirstName,
  visitKey,
  visitOrderLines,
  visitPatientName,
  visitResults,
  type AnyVisit,
} from './encounterUtils';

interface ConsultationWorkspaceProps {
  visit: AnyVisit;
  now: number;
  /** Small screens: go back to the worklist */
  onBack: () => void;
  onPark: (visitId: string) => Promise<void>;
  onCallBack: (visitId: string) => Promise<void>;
  /** The encounter is no longer open (completed, referred, admitted) */
  onClosed: (visitId: string) => void;
  presencePending: boolean;
}

const ORDER_BUTTONS: Array<{ kind: OrderKind; label: string; icon: typeof Pill }> = [
  { kind: 'prescription', label: 'Prescription', icon: Pill },
  { kind: 'lab', label: 'Lab test', icon: FlaskConical },
  { kind: 'rdt', label: 'Rapid test', icon: TestTube },
  { kind: 'procedure', label: 'Procedure', icon: Syringe },
  { kind: 'instruction', label: 'Nurse instruction', icon: ClipboardList },
  { kind: 'referral', label: 'Refer', icon: Send },
  { kind: 'admission', label: 'Admit', icon: BedDouble },
];

/** These add something to the visit; refer and admit end it. */
const ENDS_VISIT: OrderKind[] = ['referral', 'admission'];

const INSTRUCTION_STATUS = {
  open: { label: 'With nurse', tone: 'info' },
  done: { label: 'Done', tone: 'success' },
  not_done: { label: 'Not done', tone: 'warning' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
} as const;

type Tab = 'notes' | 'results';

export function ConsultationWorkspace({ visit, now, onBack, onPark, onCallBack, onClosed, presencePending }: ConsultationWorkspaceProps) {
  const queryClient = useQueryClient();
  const visitId = visitKey(visit);
  const patient = getVisitPatient(visit) as AnyVisit | null;
  const patientMongoId = String(patient?._id ?? visit.patientId ?? '');
  const state = encounterState(visit);
  const readOnly = visit.soapNoteSigned === true;

  const [tab, setTab] = useState<Tab>(state === 'results' ? 'results' : 'notes');
  const [composer, setComposer] = useState<OrderKind | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const draft = useEncounterDraft(visit, !readOnly);
  const { note } = draft;

  const { data: chart } = useQuery({
    queryKey: ['patient-chart', patientMongoId],
    queryFn: () => patientService.getChart(patientMongoId),
    enabled: !!patientMongoId,
    staleTime: 15_000,
  });

  // What the backend will refuse on finish (unpaid / unresulted lab). Pharmacy never blocks going home.
  const completionCheck = useQuery({
    queryKey: ['visits', 'completion-check', visitId],
    queryFn: () => encounterService.completionCheck(visitId, 'home'),
    enabled: finishOpen && !!visitId,
    staleTime: 0,
  });

  const instructionsQuery = useVisitInstructions(visitId);
  const instructions = instructionsQuery.data ?? [];
  const refreshCareTasks = useRefreshCareTasks();
  const withdraw = useMutation({
    mutationFn: ({ kind, id }: { kind: 'instruction' | 'procedure'; id: string }) =>
      kind === 'instruction' ? careTaskService.cancelInstruction(id) : ordersAPI.cancel(id, 'Cancelled by the doctor before payment'),
    onSuccess: () => toast.success('Cancelled.'),
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not cancel')),
    // Also after a refusal: it usually means a nurse or reception just acted on it
    onSettled: refreshCareTasks,
  });

  const vitals = useMemo(() => readVitals(visit), [visit]);
  const orders = useMemo(() => visitOrderLines(chart, visitId), [chart, visitId]);
  const { results, pending } = useMemo(() => visitResults(chart, visit), [chart, visit]);
  const history = useMemo(() => pastVisits(chart, visitId), [chart, visitId]);
  const meds = useMemo(() => recentMedicines(chart, visitId), [chart, visitId]);
  const earlierDiagnoses = useMemo(
    () => Array.from(new Set(((chart?.visits ?? []) as AnyVisit[]).filter((v) => visitKey(v) !== visitId).flatMap((v) => splitDiagnoses(v.diagnosis)))).slice(0, 4),
    [chart, visitId],
  );
  const critical = results.filter((r) => r.critical);
  const unpaid = orders.filter((o) => o.unpaid);
  const unpaidTotal = unpaid.reduce((sum, o) => sum + o.amount, 0);
  const firstName = visitFirstName(visit);
  const triageTime = clockTime(visit.triagedAt);
  const vitalsWhen = triageTime ? `Triage ${triageTime}` : undefined;
  const coverage = patient?.insurance?.provider || patient?.insurance?.programName || (patient?.insurance?.memberNumber ? 'Insured' : 'Self-pay');

  const saveLabel =
    draft.state === 'saving'
      ? 'Saving…'
      : draft.state === 'error'
        ? 'Not saved'
        : draft.state === 'dirty'
          ? 'Unsaved changes'
          : draft.savedAt
            ? `Saved ${clockTime(draft.savedAt.toISOString())}`
            : 'Draft';

  const nextHint =
    state === 'room'
      ? pending.length
        ? `Waiting on ${pending.map((p) => p.test).slice(0, 2).join(' and ')}${pending.length > 2 ? ' and more' : ''}. Park ${firstName} so you can see the next patient.`
        : 'Nothing pending. You can finish this visit.'
      : state === 'parked'
        ? 'Patient is outside. Their notes stay open as a draft.'
        : 'Results are in. Decide: call back, or finish and advise by phone.';

  const park = async () => {
    await draft.save();
    await onPark(visitId);
  };

  const finish = async (outcome: EncounterOutcome, extra: Pick<CompleteEncounterInput, 'followUpDate' | 'followUpTime' | 'followUpNotes'>) => {
    const saved = await draft.save();
    if (!saved && (outcome === 'refer' || outcome === 'admit')) {
      toast.error('The note could not be saved. Try again before referring or admitting.');
      return;
    }
    if (outcome === 'refer' || outcome === 'admit') {
      setFinishOpen(false);
      setComposer(outcome === 'refer' ? 'referral' : 'admission');
      return;
    }
    setFinishing(true);
    try {
      await encounterService.complete(visitId, { ...draftPayload(note), outcome, ...extra });
      forgetDraft(visitId);
      setFinishOpen(false);
      toast.success(
        outcome === 'follow_up' && extra.followUpDate
          ? `Visit finished for ${visitPatientName(visit)}. Review booked for ${extra.followUpDate}.`
          : `Visit finished for ${visitPatientName(visit)}.`,
      );
      queryClient.invalidateQueries({ queryKey: ['visits'] });
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      onClosed(visitId);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not finish the visit'));
    } finally {
      setFinishing(false);
    }
  };

  const resultsTabLabel = `Results${results.length ? ` (${results.length})` : ''}`;

  return (
    <div id="encounter-panel" role="tabpanel" aria-labelledby={`encounter-tab-${visitId}`} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex items-center gap-2 border-b bg-card px-2 py-1 md:hidden">
          <Button variant="ghost" className="h-10" onClick={onBack}>
            <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" /> Worklist
          </Button>
        </div>
        <PatientBanner
          visit={visit}
          coverage={coverage}
          statusLabel={encounterLabel(visit, now)}
          actions={
            <span className="flex flex-col items-end text-right leading-tight">
              <span className="text-sm font-semibold tabular-nums">{visit.consultationStartedAt ? `Started ${clockTime(visit.consultationStartedAt)}` : ''}</span>
              <span role="status" aria-live="polite" className={cn('text-xs', draft.state === 'error' ? 'text-critical' : 'text-muted-foreground')} title={draft.error ?? undefined}>
                {saveLabel}
              </span>
            </span>
          }
        />

        {state !== 'room' && (
          <div role="status" className="flex flex-wrap items-center gap-3 border-b bg-muted px-4 py-2.5 md:px-5">
            <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 flex-1 basis-60 text-sm">
              {state === 'results'
                ? `${firstName} is in the waiting area. Results are back. Review them, then call them back or finish the visit.`
                : `${firstName} is in the waiting area. This tab lights up when results arrive.`}
            </span>
            <Button className="h-10" onClick={() => onCallBack(visitId)} disabled={presencePending}>
              Call back to room
            </Button>
          </div>
        )}

        {visit.consultationPaid === false && (
          <p className="border-b bg-warning/10 px-4 py-2 text-sm text-warning md:px-5">
            Consultation fee is not paid yet. Notes cannot be saved until reception collects it. Each order is paid at reception separately before lab or pharmacy act on it.
          </p>
        )}
        {draft.state === 'error' && (
          <div className="flex flex-wrap items-center gap-3 border-b bg-critical/10 px-4 py-2 md:px-5">
            <span className="flex-1 text-sm text-critical">{draft.error ?? 'The note could not be saved.'} Your text is kept on this screen.</span>
            <Button variant="outline" className="h-10" onClick={() => void draft.save()}>
              Try again
            </Button>
          </div>
        )}

        <div className="grid gap-4 p-4 md:p-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-4">
            {critical.length > 0 && (
              <div role="alert" className="flex items-start gap-3 rounded-lg border border-critical/30 bg-critical/10 p-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-critical" aria-hidden="true" />
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-critical">Critical result{critical.length > 1 ? 's' : ''}</p>
                  <p className="tabular-nums">{critical.map((r) => `${r.test} ${r.value}${r.unit ? ` ${r.unit}` : ''}`).join(', ')}</p>
                </div>
                {tab !== 'results' && (
                  <Button variant="outline" className="ml-auto h-10 shrink-0" onClick={() => setTab('results')}>
                    View
                  </Button>
                )}
              </div>
            )}

            <section className="rounded-lg border bg-card">
              <div role="tablist" aria-label="Consultation" className="flex gap-1 border-b px-2 pt-2">
                {(['notes', 'results'] as Tab[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    id={`consult-tab-${key}`}
                    aria-selected={tab === key}
                    aria-controls={`consult-panel-${key}`}
                    onClick={() => setTab(key)}
                    className={cn(
                      '-mb-px h-11 border-b-2 px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      tab === key ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {key === 'notes' ? 'Notes' : resultsTabLabel}
                    {key === 'results' && pending.length > 0 && <span className="ml-1 text-xs text-muted-foreground tabular-nums">· {pending.length} pending</span>}
                  </button>
                ))}
              </div>
              <div id={`consult-panel-${tab}`} role="tabpanel" aria-labelledby={`consult-tab-${tab}`} className="p-4">
                {tab === 'notes' ? (
                  <SoapNote
                    note={note}
                    onChange={draft.update}
                    complaint={visit.chiefComplaint}
                    vitals={vitals}
                    vitalsWhen={vitalsWhen}
                    readOnly={readOnly}
                    suggestions={earlierDiagnoses}
                  />
                ) : (
                  <div className="space-y-1">
                    {results.length === 0 && pending.length === 0 && <p className="py-4 text-sm text-muted-foreground">No tests ordered for this visit.</p>}
                    {results.length > 0 && (
                      <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 px-2 pb-1 text-xs font-medium text-muted-foreground sm:grid">
                        <span>Test</span>
                        <span>Result</span>
                        <span>Reference</span>
                        <span className="sr-only">Flag</span>
                      </div>
                    )}
                    <ul>
                      {results.map((r) => (
                        <li
                          key={r.id}
                          className={cn(
                            'grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 rounded-md px-2 py-2.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-center',
                            r.critical && 'bg-critical/10',
                          )}
                        >
                          <span className="text-sm font-medium">{r.test}</span>
                          <span className={cn('text-sm tabular-nums sm:order-none', r.tone === 'critical' ? 'font-semibold text-critical' : r.tone === 'warning' ? 'font-semibold' : '')}>
                            {r.value} {r.unit && <span className="text-xs font-normal text-muted-foreground">{r.unit}</span>}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">{r.range}</span>
                          <span>{r.flagLabel && r.tone !== 'neutral' ? <Badge variant={r.tone}>{r.flagLabel}</Badge> : null}</span>
                        </li>
                      ))}
                    </ul>
                    {pending.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-3 border-t px-2 py-2.5">
                        <span className="text-sm">{p.test}</span>
                        <Badge variant="neutral">Pending · {p.where}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section aria-labelledby={`orders-${visitId}`} className="rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id={`orders-${visitId}`} className="text-sm font-semibold">
                  Orders this visit
                </h2>
                {unpaid.length > 0 && <span className="text-xs text-warning tabular-nums">Le {unpaidTotal.toLocaleString()} awaiting payment</span>}
              </div>
              {instructionsQuery.isError && <p className="mt-2 text-sm text-critical">Nurse instructions could not be loaded.</p>}
              {orders.length === 0 && instructions.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">Nothing ordered yet.</p>
              ) : (
                <ul className="mt-2 divide-y">
                  {orders.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <span className="w-20 shrink-0 text-xs text-muted-foreground">{o.category}</span>
                      <span className="min-w-0 flex-1 basis-40 text-sm">{o.name}</span>
                      <Badge variant={o.tone}>{o.status}</Badge>
                      {o.cancellable && !readOnly && (
                        <Button variant="ghost" size="sm" className="h-9" disabled={withdraw.isPending} aria-label={`Cancel ${o.name}`} onClick={() => withdraw.mutate({ kind: 'procedure', id: o.id })}>
                          Cancel
                        </Button>
                      )}
                    </li>
                  ))}
                  {instructions.map((i) => (
                    <li key={i._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <span className="w-20 shrink-0 text-xs text-muted-foreground">Nurse</span>
                      <span className="min-w-0 flex-1 basis-40 text-sm">
                        {i.text}
                        {i.closedByName && i.status !== 'cancelled' && (
                          <span className="block text-xs text-muted-foreground">
                            {[i.closingNote, i.closedByName, clockTime(i.closedAt)].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </span>
                      <Badge variant={INSTRUCTION_STATUS[i.status].tone}>{INSTRUCTION_STATUS[i.status].label}</Badge>
                      {i.status === 'open' && !readOnly && (
                        <Button variant="ghost" size="sm" className="h-9" disabled={withdraw.isPending} aria-label={`Cancel instruction: ${i.text}`} onClick={() => withdraw.mutate({ kind: 'instruction', id: i._id })}>
                          Cancel
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {!readOnly && (
                <div className="mt-3 flex flex-wrap gap-2" aria-label="Add orders">
                  {ORDER_BUTTONS.map(({ kind, label, icon: Icon }) => (
                    <Button key={kind} variant="outline" className="h-10" onClick={() => setComposer(kind)}>
                      {!ENDS_VISIT.includes(kind) ? (
                        <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Icon className="mr-1 h-4 w-4" aria-hidden="true" />
                      )}
                      {label}
                    </Button>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside aria-label="Patient context" className="space-y-4">
            <section className="rounded-lg border bg-card p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold">Vitals</h2>
                {vitalsWhen && <span className="text-xs text-muted-foreground tabular-nums">{vitalsWhen}</span>}
              </div>
              {vitals.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">Not recorded</p>
              ) : (
                <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-2">
                  {vitals.map((v) => (
                    <div key={v.key}>
                      <dt className="text-xs text-muted-foreground">{v.label}</dt>
                      <dd className={cn('text-base font-semibold tabular-nums', v.flag && 'text-critical')}>
                        {v.value} <span className="text-xs font-normal text-muted-foreground">{v.unit}</span>
                        {v.flag && <span className="sr-only"> ({v.flag})</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
            <section className="rounded-lg border bg-card p-4">
              <h2 className="text-sm font-semibold">Recent medicines</h2>
              {meds.length === 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">None recorded</p>
              ) : (
                <ul className="mt-1 space-y-1 text-sm">
                  {meds.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}
            </section>
            <section className="rounded-lg border bg-card p-4">
              <h2 className="text-sm font-semibold">Past visits</h2>
              {history.length === 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">First visit</p>
              ) : (
                <ul className="mt-1 space-y-2">
                  {history.map((h) => (
                    <li key={h.id}>
                      <span className="block text-xs text-muted-foreground tabular-nums">{h.date}</span>
                      <span className="block text-sm">{h.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      </div>

      <footer aria-label="Encounter actions" className="flex shrink-0 flex-wrap items-center gap-2 border-t bg-card px-4 py-2.5 md:px-5">
        <span className="hidden min-w-0 flex-1 basis-60 text-sm text-muted-foreground sm:block">{nextHint}</span>
        <span className="flex flex-1 gap-2 sm:flex-none">
          {state === 'room' && (
            <Button variant="outline" className="h-11 flex-1 sm:flex-none" onClick={park} disabled={presencePending}>
              Park · wait for results
            </Button>
          )}
          <Button className="h-11 flex-1 sm:flex-none" onClick={() => setFinishOpen(true)}>
            Finish visit
          </Button>
        </span>
      </footer>

      <FinishVisitSheet
        open={finishOpen}
        onOpenChange={setFinishOpen}
        patientName={visitPatientName(visit)}
        subtitle={encounterLabel(visit, now)}
        checklist={{
          diagnoses: note.diagnoses,
          notesComplete: !!note.subjective.trim() && !!note.objective.trim(),
          pendingCount: pending.length,
          unpaidCount: unpaid.length,
          unpaidTotal,
          blockers: completionCheck.data?.blockers ?? [],
          checking: completionCheck.isFetching && !completionCheck.data,
          openInstructions: instructions.filter((i) => i.status === 'open').length,
          // Only when both lists really loaded: a failed load must not claim nothing was sent
          planWithoutAction:
            !!note.plan.trim() &&
            !!chart &&
            instructionsQuery.isSuccess &&
            !orders.some((o) => o.status !== 'Cancelled') &&
            !instructions.some((i) => i.status !== 'cancelled'),
        }}
        onAddInstruction={() => {
          setFinishOpen(false);
          setComposer('instruction');
        }}
        pending={finishing}
        onFinish={finish}
      />

      <OrderComposer
        visit={visit}
        kind={composer}
        onClose={() => setComposer(null)}
        diagnosis={note.diagnoses.join('; ')}
        onEncounterClosed={(id) => {
          forgetDraft(id);
          onClosed(id);
        }}
      />
    </div>
  );
}
