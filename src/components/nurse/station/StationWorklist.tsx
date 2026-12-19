import { toast } from 'sonner';
import { patientAllergyList } from '@/lib/drugSafety';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { apiErrorMessage, apiErrorStatus } from '@/lib/apiError';
import { minutesSince } from '@/lib/visitStatus';
import { cn } from '@/lib/utils';
import { News2Badge } from './parts';
import { useAdministerDose } from './useAdministerDose';
import { ageSexLabel, dueLabel, hhmm, idOf, isUnderFive, patientName, selectionForDue, wardName, type AnyRec, type BedModel, type DueEntry, type Selection, type WorklistTab } from './stationModel';
import type { NurseStation } from './useNurseStation';

const QUICK_GIVE_WINDOW_MS = 30 * 60 * 1000;

interface Props {
  station: NurseStation;
  tab: WorklistTab;
  onTab: (tab: WorklistTab) => void;
  selection: Selection;
  onSelect: (selection: Selection) => void;
}

export function StationWorklist({ station, tab, onTab, selection, onSelect }: Props) {
  const tabs: Array<{ key: WorklistTab; label: string; count: string }> = [
    { key: 'triage', label: 'Triage', count: String(station.triage.length) },
    { key: 'due', label: 'Due', count: String(station.due.length) },
    { key: 'beds', label: 'Beds', count: String(station.beds.length) },
  ];

  return (
    <section aria-label="Nurse worklist" className="flex min-h-0 flex-1 flex-col border-b bg-card md:w-[340px] md:shrink-0 md:border-b-0 md:border-r">
      <div className="p-3 pb-2">
        <div role="tablist" aria-label="Worklist" className="flex gap-1 rounded-lg bg-muted p-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`nurse-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls="nurse-worklist-panel"
              onClick={() => onTab(t.key)}
              className={cn(
                'flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                tab === t.key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
              <span className={cn('text-xs tabular-nums', tab === t.key ? 'text-primary' : 'text-muted-foreground')}>{t.count}</span>
            </button>
          ))}
        </div>
      </div>
      <div id="nurse-worklist-panel" role="tabpanel" aria-labelledby={`nurse-tab-${tab}`} className="min-h-0 flex-1 overflow-auto px-2 pb-4 md:max-h-none">
        {tab === 'triage' && <TriageList station={station} selection={selection} onSelect={onSelect} />}
        {tab === 'due' && <DueList station={station} selection={selection} onSelect={onSelect} />}
        {tab === 'beds' && <BedBoard station={station} selection={selection} onSelect={onSelect} />}
      </div>
    </section>
  );
}

function Loading() {
  return (
    <div className="space-y-2 px-1">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-16 rounded-lg" />
      ))}
    </div>
  );
}

function TriageList({ station, selection, onSelect }: Omit<Props, 'tab' | 'onTab'>) {
  if (station.loading.triage) return <Loading />;
  if (station.errors.triage) return <EmptyState title="Triage list could not load" description="Check the connection. It retries by itself." />;
  if (station.triage.length === 0) return <EmptyState title="Nobody waiting for vitals" description="Paid patients appear here for triage." />;
  return (
    <ul className="space-y-1">
      {station.triage.map((v: AnyRec) => {
        const id = idOf(v);
        const p = v.patientId;
        const selected = selection.kind === 'triage' && selection.visitId === id;
        const child = isUnderFive(v);
        const allergies: string[] = (p?.allergies ?? []).filter(Boolean);
        return (
          <li key={id}>
            <button
              type="button"
              aria-current={selected ? 'true' : undefined}
              onClick={() => onSelect({ kind: 'triage', visitId: id })}
              className={cn(
                'flex min-h-10 w-full flex-col gap-1.5 rounded-lg border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selected ? 'border-primary/50 bg-accent' : 'border-transparent hover:bg-muted/60',
              )}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{patientName(p)}</span>
                  <span className="text-xs text-muted-foreground">{[ageSexLabel(p), p?.patientId].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">{minutesSince(v.checkedInAt ?? v.createdAt, station.now)}</span>
              </span>
              {v.chiefComplaint && <span className="line-clamp-2 text-sm text-foreground/80">{v.chiefComplaint}</span>}
              {(child || allergies.length > 0) && (
                <span className="flex flex-wrap gap-1">
                  {child && <Badge variant="warning">Child under 5 · check danger signs</Badge>}
                  {allergies.length > 0 && <Badge variant="critical">Allergy: {allergies.join(', ')}</Badge>}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function DueList({ station, selection, onSelect }: Omit<Props, 'tab' | 'onTab'>) {
  if (station.loading.due) return <Loading />;
  if (station.errors.due) return <EmptyState title="Due list could not load" description="Check the connection. It retries by itself." />;
  if (station.due.length === 0) return <EmptyState title="Nothing due in the next 2 hours" description="Medicines and observations appear here as they come due." />;
  return (
    <ul className="space-y-1">
      {station.due.map((entry) => (
        <DueRow key={entry.key} entry={entry} now={station.now} selection={selection} onSelect={onSelect} />
      ))}
    </ul>
  );
}

function DueRow({ entry, now, selection, onSelect }: { entry: DueEntry; now: number; selection: Selection; onSelect: (s: Selection) => void }) {
  const administer = useAdministerDose();
  const due = dueLabel(entry.dueAt, now);
  const target = selectionForDue(entry);
  const selected =
    (target.kind === 'bed' && selection.kind === 'bed' && selection.admissionId === target.admissionId) ||
    (target.kind === 'dose' && selection.kind === 'dose' && selection.key === target.key);

  // One-tap "Given" only for doses due within 30 minutes on patients with no recorded allergy.
  // Anything earlier, or any allergy, opens the patient so the nurse sees the full dose and banner first.
  const hasAllergy = entry.dose ? patientAllergyList(entry.dose.patient).length > 0 : false;
  const canQuickGive = entry.kind === 'dose' && !!entry.dose && entry.dueAt - now <= QUICK_GIVE_WINDOW_MS && !hasAllergy;

  const quickGive = async () => {
    if (!entry.dose) return;
    try {
      await administer.mutateAsync({ dose: entry.dose, given: true });
      toast.success(`${entry.title} recorded.`);
    } catch (e) {
      if (apiErrorStatus(e) === 409) {
        toast.warning(apiErrorMessage(e, 'This dose looks too early.'), { description: 'Opened the patient so you can decide.' });
        onSelect(target);
        return;
      }
      toast.error(apiErrorMessage(e, 'Could not record the dose.'));
    }
  };

  return (
    <li
      className={cn(
        'flex items-center gap-2 rounded-lg border',
        selected ? 'border-primary/50 bg-accent' : due.tone === 'critical' ? 'border-critical/30' : 'border-transparent hover:bg-muted/60',
      )}
    >
      <button
        type="button"
        aria-current={selected ? 'true' : undefined}
        onClick={() => onSelect(target)}
        className="flex min-h-10 min-w-0 flex-1 items-start gap-2 rounded-lg p-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className={cn('w-11 shrink-0 text-sm font-semibold tabular-nums', due.tone === 'critical' ? 'text-critical' : 'text-foreground')}>{hhmm(entry.dueAt)}</span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-medium">{entry.title}</span>
          <span className="truncate text-xs text-muted-foreground">{entry.who}</span>
          <span className={cn('text-xs font-medium', due.tone === 'critical' ? 'text-critical' : due.tone === 'warning' ? 'text-warning' : 'text-muted-foreground')}>{due.text}</span>
        </span>
      </button>
      <div className="pr-2">
        {canQuickGive ? (
          <Button size="sm" variant="outline" className="h-10" disabled={administer.isPending} onClick={quickGive} aria-label={`Given: ${entry.title}, ${entry.who}`}>
            Given
          </Button>
        ) : entry.kind === 'dose' ? (
          <Button size="sm" variant="outline" className="h-10" onClick={() => onSelect(target)} aria-label={`Open dose: ${entry.title}, ${entry.who}`}>
            {hasAllergy ? 'Allergy · open' : 'Open'}
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="h-10" onClick={() => onSelect(target)} aria-label={`Record observations: ${entry.who}`}>
            Record
          </Button>
        )}
      </div>
    </li>
  );
}

function BedBoard({ station, selection, onSelect }: Omit<Props, 'tab' | 'onTab'>) {
  if (station.loading.beds) return <Loading />;
  if (station.errors.beds) return <EmptyState title="Ward could not load" description="Check the connection. It retries by itself." />;
  if (station.beds.length === 0) return <EmptyState title="No inpatients" description="Admitted patients appear here by ward and bed." />;
  const wards = new Map<string, BedModel[]>();
  for (const b of station.beds) wards.set(b.wardType, [...(wards.get(b.wardType) ?? []), b]);
  return (
    <div className="space-y-4 px-1">
      {Array.from(wards.entries()).map(([ward, beds]) => (
        <div key={ward} className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">
            {wardName(ward)} · {beds.length} {beds.length === 1 ? 'patient' : 'patients'}
          </h3>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
            {beds.map((b) => {
              const selected = selection.kind === 'bed' && selection.admissionId === b.id;
              const high = !b.child && (b.latest?.news.total ?? 0) >= 7;
              return (
                <li key={b.id}>
                  <button
                    type="button"
                    aria-current={selected ? 'true' : undefined}
                    onClick={() => onSelect({ kind: 'bed', admissionId: b.id })}
                    className={cn(
                      'flex min-h-[84px] w-full flex-col gap-1 rounded-lg border bg-card p-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected ? 'border-primary bg-accent ring-1 ring-primary' : high ? 'border-critical/50' : 'hover:border-foreground/20',
                    )}
                  >
                    <span className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-xs font-semibold">{b.bedNumber ? `Bed ${b.bedNumber}` : 'No bed set'}</span>
                      {b.child ? <Badge variant="neutral">Child</Badge> : b.latest ? <News2Badge result={b.latest.news} compact className="px-1.5" /> : <Badge variant="neutral">No obs</Badge>}
                    </span>
                    <span className="truncate text-sm font-medium">{b.name}</span>
                    <span className={cn('truncate text-xs', b.overdueCount ? 'font-medium text-critical' : 'text-muted-foreground')}>
                      {b.overdueCount ? `${b.overdueCount} overdue` : b.diagnosis}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
