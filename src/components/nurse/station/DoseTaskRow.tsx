import { useId, useState } from 'react';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiErrorMessage, apiErrorStatus } from '@/lib/apiError';
import { cn } from '@/lib/utils';
import { dueLabel, hhmm, patientName, type DoseTask } from './stationModel';
import { NOT_GIVEN_REASONS, useAdministerDose } from './useAdministerDose';

type Done = { status: 'given' | 'not_given'; at: number; reason?: string };

/** One medicine dose with Given / Not given (+ reason), and "Give anyway" when the server says it is too early. */
export function DoseTaskRow({ dose, now, showPatient = false }: { dose: DoseTask; now: number; showPatient?: boolean }) {
  const administer = useAdministerDose();
  const [askReason, setAskReason] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [done, setDone] = useState<Done | null>(null);
  const reasonId = useId();
  const due = dueLabel(dose.dueAt, now);
  const who = patientName(dose.patient);

  const run = async (given: boolean, reason?: string, override?: string) => {
    try {
      await administer.mutateAsync({ dose, given, reason, overrideReason: override });
      setDone({ status: given ? 'given' : 'not_given', at: Date.now(), reason });
      setAskReason(false);
      setBlocked(null);
      toast.success(given ? `${dose.medication} recorded for ${who}.` : `${dose.medication} not given (${reason?.toLowerCase()}). The doctor will see it on the chart.`);
    } catch (e) {
      if (apiErrorStatus(e) === 409 && given && !override) {
        setBlocked(apiErrorMessage(e, 'This dose looks too early.'));
        return;
      }
      toast.error(apiErrorMessage(e, 'Could not record the dose. Try again.'));
    }
  };

  return (
    <div className="space-y-2 border-t py-3 first:border-t-0">
      <div className="flex items-start gap-3">
        <span className={cn('w-12 shrink-0 pt-0.5 text-sm font-semibold tabular-nums', !done && due.tone === 'critical' ? 'text-critical' : 'text-foreground')}>
          {hhmm(dose.dueAt)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{dose.medication}</span>
          <span className="block text-xs text-muted-foreground">
            {['Medicine', showPatient ? `${who} · ${dose.bedLabel}` : null, dose.detail].filter(Boolean).join(' · ')}
          </span>
        </span>
        {done ? (
          <Badge variant={done.status === 'given' ? 'success' : 'warning'}>{done.status === 'given' ? 'Given' : 'Not given'}</Badge>
        ) : (
          <Badge variant={due.tone === 'neutral' ? 'neutral' : due.tone} className="whitespace-nowrap tabular-nums">
            {due.text}
          </Badge>
        )}
      </div>

      {!done && !askReason && !blocked && (
        <div className="flex flex-wrap gap-2 pl-0 sm:pl-[60px]">
          <Button className="h-10" disabled={administer.isPending} onClick={() => run(true)}>
            {administer.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}
            Given
          </Button>
          <Button variant="outline" className="h-10" disabled={administer.isPending} onClick={() => setAskReason(true)}>
            Not given
          </Button>
        </div>
      )}

      {!done && askReason && (
        <div className="space-y-2 pl-0 sm:pl-[60px]">
          <p className="text-xs font-medium text-muted-foreground">Why not given?</p>
          <div className="flex flex-wrap gap-2">
            {NOT_GIVEN_REASONS.map((r) => (
              <Button key={r} variant="outline" className="h-10" disabled={administer.isPending} onClick={() => run(false, r)}>
                {r}
              </Button>
            ))}
            <Button variant="ghost" className="h-10" onClick={() => setAskReason(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {!done && blocked && (
        <div role="alert" className="space-y-2 rounded-md border border-warning/30 bg-warning/10 p-3 sm:ml-[60px]">
          <p className={'text-sm font-medium text-warning'}>{blocked}</p>
          <label htmlFor={reasonId} className="block text-xs font-medium text-muted-foreground">
            Reason for giving it now (required)
          </label>
          <input
            id={reasonId}
            value={overrideReason}
            onChange={(e) => setOverrideReason(e.target.value)}
            className="h-10 w-full rounded-md border border-input bg-card px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-10" disabled={!overrideReason.trim() || administer.isPending} onClick={() => run(true, undefined, overrideReason.trim())}>
              Give anyway
            </Button>
            <Button variant="ghost" className="h-10" onClick={() => setBlocked(null)}>
              Don’t give
            </Button>
          </div>
        </div>
      )}

      {done && (
        <p className={cn('text-xs font-medium sm:pl-[60px]', done.status === 'given' ? 'text-success' : 'text-warning')}>
          {done.status === 'given' ? `Recorded at ${hhmm(done.at)}` : `Not given at ${hhmm(done.at)}: ${done.reason}`}
        </p>
      )}
    </div>
  );
}
