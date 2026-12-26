import { useEffect, useId, useState } from 'react';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { CompleteEncounterInput, EncounterOutcome } from '@/services/encounterService';

export interface FinishChecklist {
  diagnoses: string[];
  notesComplete: boolean;
  pendingCount: number;
  unpaidCount: number;
  unpaidTotal: number;
  /** From GET /visits/:id/completion-check: what the backend will refuse (e.g. unpaid or unresulted lab). */
  blockers?: string[];
  /** The completion check is still loading */
  checking?: boolean;
  /** Nurse instructions nobody has done yet */
  openInstructions?: number;
  /** A plan is typed but no order or instruction was sent, so nobody will act on it */
  planWithoutAction?: boolean;
}

interface FinishVisitSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientName: string;
  subtitle?: string;
  checklist: FinishChecklist;
  pending: boolean;
  onAddInstruction?: () => void;
  /** home / follow_up complete the visit here; refer / admit open their dialogs */
  onFinish: (outcome: EncounterOutcome, extra: Pick<CompleteEncounterInput, 'followUpDate' | 'followUpTime' | 'followUpNotes'>) => void;
}

const OUTCOMES: Array<{ key: EncounterOutcome; label: string; detail: string }> = [
  { key: 'home', label: 'Completed, home with treatment', detail: 'Prescriptions stay open: reception collects, then pharmacy dispenses' },
  { key: 'follow_up', label: 'Home, come back for review', detail: 'Pick a date and time below' },
  { key: 'refer', label: 'Refer', detail: 'Opens the referral letter' },
  { key: 'admit', label: 'Admit', detail: 'Opens ward and bed choice, then tells the nurse station' },
];

const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function Item({ ok, blocking, title, detail }: { ok: boolean; blocking?: boolean; title: string; detail: string }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden="true"
        className={cn(
          'flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
          ok ? 'bg-success/10 text-success' : blocking ? 'bg-critical/10 text-critical' : 'bg-warning/10 text-warning',
        )}
      >
        {ok ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : <AlertTriangle className="h-3.5 w-3.5" />}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">
          <span className="sr-only">{ok ? 'Done: ' : blocking ? 'Blocking: ' : 'Warning: '}</span>
          {title}
        </span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
    </li>
  );
}

export function FinishVisitSheet({ open, onOpenChange, patientName, subtitle, checklist, pending, onAddInstruction, onFinish }: FinishVisitSheetProps) {
  const base = useId();
  const [outcome, setOutcome] = useState<EncounterOutcome>('home');
  const [date, setDate] = useState(() => isoDate(new Date(Date.now() + 7 * 86_400_000)));
  const [time, setTime] = useState('09:00');
  const [book, setBook] = useState(true);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (open) setOutcome('home');
  }, [open]);

  const noDiagnosis = checklist.diagnoses.length === 0;
  const serverBlockers = checklist.blockers ?? [];
  const closesHere = outcome === 'home' || outcome === 'follow_up';
  // Lab blockers only stop closing the visit here; refer and admit have their own flows.
  const blocked = noDiagnosis || (closesHere && (serverBlockers.length > 0 || !!checklist.checking));
  const today = isoDate(new Date());
  const dateInvalid = outcome === 'follow_up' && (!date || date < today);

  const submit = () => {
    if (blocked || dateInvalid) return;
    if (outcome === 'follow_up') {
      onFinish(outcome, book ? { followUpDate: date, followUpTime: time || undefined, followUpNotes: notes.trim() || undefined } : { followUpNotes: [`Review around ${date}`, notes.trim()].filter(Boolean).join('. ') });
    } else {
      onFinish(outcome, {});
    }
  };

  const label = noDiagnosis
    ? 'Add a diagnosis to finish'
    : blocked
      ? checklist.checking
        ? 'Checking orders…'
        : 'Resolve the lab orders above to finish'
    : outcome === 'refer'
      ? 'Continue to referral'
      : outcome === 'admit'
        ? 'Continue to admission'
        : 'Finish visit';

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b p-4 text-left">
          <SheetTitle>Finish visit</SheetTitle>
          <SheetDescription>
            {patientName}
            {subtitle ? ` · ${subtitle}` : ''}
          </SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-6 overflow-y-auto p-4">
          <section aria-labelledby={`${base}-check`} className="space-y-3">
            <h3 id={`${base}-check`} className="text-sm font-semibold">
              Before you close
            </h3>
            <ul className="space-y-3">
              {noDiagnosis ? (
                <Item ok={false} blocking title="No diagnosis yet" detail="Add at least one diagnosis to finish." />
              ) : (
                <Item ok title="Diagnosis recorded" detail={checklist.diagnoses.join(', ')} />
              )}
              <Item
                ok={checklist.notesComplete}
                title={checklist.notesComplete ? 'Notes written' : 'Notes incomplete'}
                detail={checklist.notesComplete ? 'History and examination saved' : 'History or examination is empty.'}
              />
              {serverBlockers.map((reason) => (
                <Item key={reason} ok={false} blocking title="Cannot finish yet" detail={reason} />
              ))}
              <Item
                ok={checklist.pendingCount === 0}
                title={checklist.pendingCount ? `${checklist.pendingCount} result${checklist.pendingCount > 1 ? 's' : ''} still pending` : 'No results pending'}
                detail={checklist.pendingCount ? 'Results come to your "Results to review" list when they are ready.' : 'Nothing outstanding from the lab'}
              />
              <Item
                ok={checklist.unpaidCount === 0}
                title={checklist.unpaidCount ? `Le ${checklist.unpaidTotal.toLocaleString()} unpaid` : 'Bill settled'}
                detail={checklist.unpaidCount ? 'Medicines do not stop you finishing: reception collects, then pharmacy dispenses.' : 'Nothing owed for this visit'}
              />
              {!!checklist.openInstructions && (
                <Item
                  ok={false}
                  title={`${checklist.openInstructions} nurse instruction${checklist.openInstructions > 1 ? 's' : ''} not done yet`}
                  detail="They stay on the nurses' list after you finish."
                />
              )}
              {checklist.planWithoutAction && (
                <li className="space-y-2">
                  <ul>
                    <Item ok={false} title="Does anyone need to act on your plan?" detail="You typed a plan but sent no order or instruction, so nobody has been told." />
                  </ul>
                  {onAddInstruction && (
                    <Button variant="outline" className="ml-9 h-10" onClick={onAddInstruction}>
                      Tell the nurse
                    </Button>
                  )}
                </li>
              )}
            </ul>
          </section>

          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">Outcome</legend>
            {OUTCOMES.map((o) => (
              <label
                key={o.key}
                className={cn(
                  'flex min-h-[52px] cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 focus-within:ring-2 focus-within:ring-ring',
                  outcome === o.key ? 'border-primary bg-accent' : 'bg-card hover:bg-muted',
                )}
              >
                <input type="radio" name={`${base}-outcome`} value={o.key} checked={outcome === o.key} onChange={() => setOutcome(o.key)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{o.label}</span>
                  <span className="block text-xs text-muted-foreground">{o.detail}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {outcome === 'follow_up' && (
            <section aria-label="Follow-up" className="space-y-3 rounded-lg border p-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor={`${base}-date`} className="text-sm font-medium">
                    Follow-up date
                  </label>
                  <input
                    id={`${base}-date`}
                    type="date"
                    min={today}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    aria-invalid={dateInvalid}
                    className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor={`${base}-time`} className="text-sm font-medium">
                    Time
                  </label>
                  <input
                    id={`${base}-time`}
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    disabled={!book}
                    className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  />
                </div>
              </div>
              {dateInvalid && <p className="text-xs text-critical">Pick today or a later date.</p>}
              <label className="flex min-h-10 items-center gap-2 text-sm">
                <Checkbox checked={book} onCheckedChange={(v) => setBook(v === true)} />
                Book the appointment now
              </label>
              <p className="text-xs text-muted-foreground">
                {book ? 'The appointment is created for reception and the patient gets a reminder.' : 'Only a note is saved. Reception books the date later.'}
              </p>
              <div className="space-y-1">
                <label htmlFor={`${base}-notes`} className="text-sm font-medium">
                  Note for the review <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Textarea id={`${base}-notes`} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What to check at the review" />
              </div>
            </section>
          )}
        </div>
        <div className="space-y-2 border-t p-4">
          <Button className="h-11 w-full" disabled={blocked || dateInvalid || pending} onClick={submit}>
            {pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            {label}
          </Button>
          <p className="text-xs text-muted-foreground">Warnings do not block you. A missing diagnosis, or a lab order that is unpaid or still waiting for results, does.</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
