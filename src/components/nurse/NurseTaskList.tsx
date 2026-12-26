import { useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ClipboardCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { useNurseTasks, useRefreshCareTasks } from '@/hooks/useCareTasks';
import { careTaskService, type CareTaskPatient, type OpenInstruction, type ProcedureTask } from '@/services/careTaskService';
import { apiErrorMessage } from '@/lib/apiError';
import { cn } from '@/lib/utils';

type Closing = { kind: 'instruction'; task: OpenInstruction } | { kind: 'procedure'; task: ProcedureTask };

function who(p: CareTaskPatient | null) {
  const name = [p?.firstName, p?.lastName].filter(Boolean).join(' ') || 'Unknown patient';
  return p?.patientId ? `${name} (${p.patientId})` : name;
}

function when(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${time}`;
}

const details = (parts: Array<string | null | undefined>) => parts.filter(Boolean).join(' · ');

function TaskRow({ title, meta, note, badge, tone, action }: { title: string; meta: string; note?: string; badge?: ReactNode; tone?: 'critical'; action?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t px-4 py-3 first:border-t-0">
      <span aria-hidden="true" className={cn('w-1 self-stretch rounded-full', tone === 'critical' ? 'bg-critical' : 'bg-border')} />
      {/* Wraps instead of cutting off: a half-read instruction is dangerous */}
      <div className="min-w-0 flex-1 basis-48">
        <p className="break-words text-sm font-medium">{title}</p>
        {note && <p className="break-words text-sm">{note}</p>}
        <p className="text-xs text-muted-foreground">{meta}</p>
      </div>
      {badge}
      {action}
    </li>
  );
}

/** What doctors asked nurses to do: instructions and procedures, each with a Done button. */
export function NurseTaskList({ hideWhenEmpty, actions }: { hideWhenEmpty?: boolean; actions?: ReactNode }) {
  const tasks = useNurseTasks();
  const refresh = useRefreshCareTasks();
  const [closing, setClosing] = useState<Closing | null>(null);
  const [note, setNote] = useState('');

  const close = useMutation({
    mutationFn: async ({ target, outcome }: { target: Closing; outcome: 'done' | 'not_done' }) => {
      const text = note.trim() || undefined;
      if (target.kind === 'procedure') return careTaskService.completeProcedure(target.task.orderId, target.task._id, text);
      return careTaskService.closeInstruction(target.task._id, outcome, text);
    },
    onSuccess: (_data, { outcome }) => {
      toast.success(outcome === 'done' ? 'Marked done.' : 'Recorded as not done. The doctor can see why.');
      setClosing(null);
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not save. Try again.')),
    // Also after a refusal: another nurse may have just done it
    onSettled: refresh,
  });

  const instructions = tasks.data?.instructions ?? [];
  const procedures = tasks.data?.procedures ?? [];
  const ready = procedures.filter((p) => p.ready);
  const waiting = procedures.filter((p) => !p.ready);
  const urgent = instructions.filter((i) => i.urgent);
  const routine = instructions.filter((i) => !i.urgent);
  const empty = instructions.length === 0 && procedures.length === 0;

  if (hideWhenEmpty && empty && !tasks.isError) return null;

  const open = (target: Closing) => {
    setNote('');
    setClosing(target);
  };
  const doneButton = (target: Closing, label: string) => (
    <Button variant="outline" className="h-10" aria-label={`Done: ${label}`} onClick={() => open(target)}>
      Done
    </Button>
  );
  const instructionRow = (i: OpenInstruction) => (
    <TaskRow
      key={i._id}
      title={i.text}
      meta={details([who(i.patientId), i.visitId?.room && `Room ${i.visitId.room}`, i.createdByName, when(i.createdAt)])}
      tone={i.urgent ? 'critical' : undefined}
      badge={i.urgent ? <Badge variant="critical">Urgent</Badge> : undefined}
      action={doneButton({ kind: 'instruction', task: i }, i.text)}
    />
  );
  const procedureRow = (p: ProcedureTask) => (
    <TaskRow
      key={p._id}
      title={p.name}
      note={p.notes}
      meta={details([who(p.patientId), p.visitId?.room && `Room ${p.visitId.room}`, p.requestedByName, when(p.createdAt)])}
      tone={p.emergency ? 'critical' : undefined}
      badge={
        p.emergency ? (
          <Badge variant="critical">{p.paid ? 'Emergency' : 'Emergency · pay after'}</Badge>
        ) : (
          <Badge variant={p.paid ? 'success' : 'warning'}>{p.paid ? 'Paid' : 'Awaiting payment'}</Badge>
        )
      }
      action={p.ready ? doneButton({ kind: 'procedure', task: p }, p.name) : undefined}
    />
  );

  return (
    <>
      <Panel title="From the doctors" icon={ClipboardCheck} count={instructions.length + ready.length} actions={actions} flush>
        {tasks.isError && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 text-sm text-critical">
            {tasks.data ? 'This list could not be refreshed and may be out of date.' : 'Instructions and procedures could not be loaded.'}
            <Button variant="outline" size="sm" className="h-9" onClick={() => tasks.refetch()}>
              Try again
            </Button>
          </div>
        )}
        {tasks.isLoading ? (
          <p className="px-4 py-4 text-sm text-muted-foreground">Loading…</p>
        ) : empty ? (
          !tasks.isError && <EmptyState title="Nothing waiting" description="Instructions and procedures from doctors show up here." />
        ) : (
          <ul>
            {ready.filter((p) => p.emergency).map(procedureRow)}
            {urgent.map(instructionRow)}
            {ready.filter((p) => !p.emergency).map(procedureRow)}
            {routine.map(instructionRow)}
            {waiting.map(procedureRow)}
          </ul>
        )}
      </Panel>

      <Dialog open={!!closing} onOpenChange={(next) => !next && !close.isPending && setClosing(null)}>
        <DialogContent className="max-w-md">
          {closing && (
            <>
              <DialogHeader>
                <DialogTitle className="break-words">{closing.kind === 'procedure' ? closing.task.name : closing.task.text}</DialogTitle>
                <DialogDescription>{who(closing.task.patientId)}</DialogDescription>
              </DialogHeader>
              <div className="space-y-1">
                <label htmlFor="task-note" className="text-sm font-medium">
                  Note for the doctor <span className="font-normal text-muted-foreground">(needed only if it was not done)</span>
                </label>
                <Textarea id="task-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="BP 130/85, patient resting" />
              </div>
              <DialogFooter className="gap-2">
                {closing.kind === 'instruction' && (
                  <Button variant="outline" className="h-10" disabled={!note.trim() || close.isPending} onClick={() => close.mutate({ target: closing, outcome: 'not_done' })}>
                    Could not do it
                  </Button>
                )}
                <Button className="h-10" disabled={close.isPending} onClick={() => close.mutate({ target: closing, outcome: 'done' })}>
                  {close.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                  Mark done
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
