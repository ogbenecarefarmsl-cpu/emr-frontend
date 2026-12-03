import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { PriorityChip, StatusChip } from './StatusChip';
import { getVisitPatient, patientAgeSex, patientDisplayName } from '@/lib/visitStatus';

interface WorklistRowProps {
  visit: {
    _id?: string;
    id?: string;
    patientId?: unknown;
    status?: string;
    triagePriority?: string;
    chiefComplaint?: string;
  };
  selected?: boolean;
  onSelect?: () => void;
  /** Overrides the status chip text */
  statusLabel?: string;
  /** Small right-aligned text, e.g. "24 min" waited */
  waited?: string;
  /** Optional trailing action (e.g. a "Call in" button); rendered outside the row button */
  action?: ReactNode;
}

/** One patient in a worklist. The whole row is one button; an extra action sits beside it. */
export function WorklistRow({ visit, selected, onSelect, statusLabel, waited, action }: WorklistRowProps) {
  const patient = getVisitPatient(visit);
  const meta = [patientAgeSex(patient), patient?.patientId].filter(Boolean).join(' · ');

  return (
    <div className={cn('flex items-center gap-2 rounded-lg border', selected ? 'border-primary/50 bg-accent' : 'border-transparent hover:bg-muted/60')}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-lg p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium text-foreground">{patientDisplayName(patient)}</span>
            {meta && <span className="text-xs text-muted-foreground">{meta}</span>}
          </span>
          <StatusChip status={visit.status} label={statusLabel} />
        </span>
        {visit.chiefComplaint && <span className="truncate text-sm text-slate-700">{visit.chiefComplaint}</span>}
        {(visit.triagePriority || waited) && (
          <span className="flex items-center gap-2">
            <PriorityChip priority={visit.triagePriority} />
            {waited && <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-muted-foreground">{waited}</span>}
          </span>
        )}
      </button>
      {action && <div className="pr-3">{action}</div>}
    </div>
  );
}
