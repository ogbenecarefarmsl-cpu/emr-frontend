import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { JOURNEY_STEPS, getVisitStatusMeta } from '@/lib/visitStatus';

/** Where the patient is in today's visit: Paid → Triage → Doctor → Lab & pharmacy → Results → Done. */
export function JourneyStepper({ status, className }: { status?: string | null; className?: string }) {
  const current = getVisitStatusMeta(status).stage;

  return (
    <ol aria-label="Visit progress" className={cn('flex items-center overflow-x-auto', className)}>
      {JOURNEY_STEPS.map((label, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'todo';
        return (
          <li key={label} className="flex shrink-0 items-center" aria-current={state === 'current' ? 'step' : undefined}>
            {index > 0 && (
              <span aria-hidden="true" className={cn('mx-2 h-0.5 w-6', index <= current ? 'bg-success' : 'bg-border')} />
            )}
            <span className="flex items-center gap-1.5">
              <span
                className={cn(
                  'flex h-5 w-5 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                  state === 'done' && 'bg-success text-success-foreground',
                  state === 'current' && 'bg-primary text-primary-foreground',
                  state === 'todo' && 'border border-slate-400 bg-card text-muted-foreground',
                )}
              >
                {state === 'done' ? <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" /> : index + 1}
              </span>
              <span
                className={cn(
                  'whitespace-nowrap text-xs',
                  state === 'current' ? 'font-semibold text-foreground' : 'text-muted-foreground',
                )}
              >
                {label}
                {state === 'done' && <span className="sr-only"> (done)</span>}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
