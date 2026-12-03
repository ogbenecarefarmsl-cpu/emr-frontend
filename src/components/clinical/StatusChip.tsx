import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { getPriorityMeta, getVisitStatusMeta } from '@/lib/visitStatus';

/** The visit's status as a soft chip. Colour always comes with a word. */
export function StatusChip({ status, label, className }: { status?: string | null; label?: string; className?: string }) {
  const meta = getVisitStatusMeta(status);
  return (
    <Badge variant={meta.tone} className={cn('whitespace-nowrap', className)}>
      {label ?? meta.label}
    </Badge>
  );
}

/** Triage priority chip. Renders nothing for normal and low priority. */
export function PriorityChip({ priority, className }: { priority?: string | null; className?: string }) {
  const meta = getPriorityMeta(priority);
  if (!meta.show) return null;
  return (
    <Badge variant={meta.tone} className={cn('whitespace-nowrap', className)}>
      {meta.label}
    </Badge>
  );
}
