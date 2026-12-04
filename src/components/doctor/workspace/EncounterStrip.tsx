import { useRef, type KeyboardEvent } from 'react';
import { Plus, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { encounterLabel, encounterState, visitKey, visitPatientName, type AnyVisit } from './encounterUtils';

interface EncounterStripProps {
  encounters: AnyVisit[];
  activeId: string | null;
  max: number;
  /** Encounters whose results arrived since the doctor last looked */
  freshIds: Set<string>;
  now: number;
  onSelect: (visitId: string) => void;
  onCallNext: () => void;
  nextLabel: string;
  callNextDisabled: boolean;
  callNextHint?: string;
  /** Hide the button on wide screens (the home screen already has a "Call in" card there) */
  callNextNarrowOnly?: boolean;
  waitingCount: number;
  worklistOpen: boolean;
  onToggleWorklist: () => void;
}

const DOT: Record<string, string> = { room: 'bg-info', parked: 'bg-muted-foreground', results: 'bg-success' };

/**
 * Up to four open encounters under the top bar. One is in the room; the rest are parked
 * (patient outside, notes kept as a draft) or have results back.
 */
export function EncounterStrip({
  encounters,
  activeId,
  max,
  freshIds,
  now,
  onSelect,
  onCallNext,
  nextLabel,
  callNextDisabled,
  callNextHint,
  callNextNarrowOnly = false,
  waitingCount,
  worklistOpen,
  onToggleWorklist,
}: EncounterStripProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = encounters.length - 1;
    let next = -1;
    if (event.key === 'ArrowRight') next = index === last ? 0 : index + 1;
    else if (event.key === 'ArrowLeft') next = index === 0 ? last : index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    if (next < 0) return;
    event.preventDefault();
    tabRefs.current[next]?.focus();
    onSelect(visitKey(encounters[next]));
  };

  const activeIndex = encounters.findIndex((e) => visitKey(e) === activeId);

  return (
    <div className="flex h-16 shrink-0 items-center gap-2 border-b bg-card px-3 md:px-4">
      <button
        type="button"
        onClick={onToggleWorklist}
        aria-pressed={worklistOpen}
        className={cn(
          'hidden h-11 shrink-0 items-center gap-2 rounded-md border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex',
          worklistOpen ? 'border-primary bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <Users className="h-4 w-4" aria-hidden="true" />
        <span className="font-semibold tabular-nums text-foreground">{waitingCount}</span> waiting
      </button>
      <div className="hidden shrink-0 flex-col leading-tight lg:flex">
        <span className="text-xs text-muted-foreground">Open</span>
        <span className="text-sm font-semibold tabular-nums">
          {encounters.length} of {max}
        </span>
      </div>
      <div
        role="tablist"
        aria-label={`Open encounters, ${encounters.length} of ${max}`}
        className="flex min-w-0 flex-1 items-stretch gap-2 overflow-x-auto overscroll-x-contain py-1"
      >
        {encounters.length === 0 && <span className="self-center px-1 text-sm text-muted-foreground">No open encounters</span>}
        {encounters.map((encounter, index) => {
          const id = visitKey(encounter);
          const selected = id === activeId;
          const state = encounterState(encounter);
          const fresh = freshIds.has(id) && !selected;
          return (
            <button
              key={id}
              ref={(el) => (tabRefs.current[index] = el)}
              type="button"
              role="tab"
              id={`encounter-tab-${id}`}
              aria-selected={selected}
              aria-controls="encounter-panel"
              tabIndex={selected || (activeIndex < 0 && index === 0) ? 0 : -1}
              onClick={() => onSelect(id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                'flex h-12 min-w-[180px] max-w-[240px] shrink-0 flex-col items-start justify-center gap-0.5 rounded-lg border px-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected ? 'border-primary bg-accent' : 'bg-card hover:bg-muted',
              )}
            >
              <span className="flex w-full min-w-0 items-center gap-2">
                <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full', DOT[state])} />
                <span className="truncate text-sm font-medium">{visitPatientName(encounter)}</span>
                {fresh && <span className="ml-auto shrink-0 rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">New</span>}
              </span>
              <span className={cn('whitespace-nowrap text-xs tabular-nums', state === 'results' ? 'font-semibold text-success' : 'text-muted-foreground')}>
                {encounterLabel(encounter, now)}
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={onCallNext}
        disabled={callNextDisabled}
        title={callNextHint ?? nextLabel}
        className={cn(
          'flex h-12 shrink-0 flex-col items-start justify-center rounded-lg border border-dashed border-primary px-3 text-left text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:border-border disabled:text-muted-foreground disabled:hover:bg-transparent',
          callNextNarrowOnly && 'md:hidden',
        )}
      >
        <span className="flex items-center gap-1 text-sm font-semibold">
          <Plus className="h-4 w-4" aria-hidden="true" /> Call next
        </span>
        <span className="hidden max-w-[220px] truncate text-xs sm:block">{nextLabel}</span>
      </button>
    </div>
  );
}
