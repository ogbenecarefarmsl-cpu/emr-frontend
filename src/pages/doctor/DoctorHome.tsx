import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { ClinicalShell, type RailItem } from '@/components/shell/ClinicalShell';
import { WorklistRow } from '@/components/clinical/WorklistRow';
import { PatientBanner } from '@/components/clinical/PatientBanner';
import { PriorityChip } from '@/components/clinical/StatusChip';
import { useAuth } from '@/context/AuthContext';
import { useAcceptPatient, useDoctorDashboard } from '@/hooks/useVisits';
import { useDoctorWorkspaceVersion } from '@/lib/uiPreferences';
import { getPriorityMeta, getVisitPatient, minutesSince, patientDisplayName } from '@/lib/visitStatus';
import { cn } from '@/lib/utils';

type AnyVisit = Record<string, any>;
type Filter = 'all' | 'waiting' | 'results' | 'mine';

const RAIL: RailItem[] = [
  { to: '/doctor', label: 'Queue', icon: Users, end: true },
  { to: '/doctor/treatment-plans', label: 'Plans', icon: ClipboardList },
  { to: '/patient/search', label: 'Patients', icon: Search },
];

const visitKey = (v: AnyVisit) => String(v?._id ?? v?.id ?? '');

function uniqueVisits(lists: AnyVisit[][]): AnyVisit[] {
  const seen = new Set<string>();
  const out: AnyVisit[] = [];
  for (const list of lists) {
    for (const visit of list ?? []) {
      const key = visitKey(visit);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(visit);
    }
  }
  return out;
}

/** Waiting patients first by triage priority, then longest wait. */
function sortWaiting(a: AnyVisit, b: AnyVisit) {
  const byPriority = getPriorityMeta(a.triagePriority).rank - getPriorityMeta(b.triagePriority).rank;
  if (byPriority) return byPriority;
  const at = new Date(a.triagedAt ?? a.checkedInAt ?? a.createdAt ?? 0).getTime();
  const bt = new Date(b.triagedAt ?? b.checkedInAt ?? b.createdAt ?? 0).getTime();
  return at - bt;
}

/**
 * Doctor start screen on the new clinical shell (Phase 1 of the workspace redesign).
 * Uses the existing doctor dashboard data. The full consultation workspace comes in Phase 4,
 * so opening a patient here hands over to the classic screen for now.
 */
export default function DoctorHome() {
  const { user } = useAuth();
  const [, setVersion] = useDoctorWorkspaceVersion();
  const { data, isLoading, isError, refetch } = useDoctorDashboard();
  const acceptPatient = useAcceptPatient();
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const waiting = useMemo(() => [...(data?.waitingQueue ?? [])].sort(sortWaiting), [data]);
  const results = useMemo(() => uniqueVisits([data?.resultsReady ?? [], data?.awaitingDoctorReview ?? []]), [data]);
  const mine = useMemo(
    () =>
      uniqueVisits([
        data?.activePatients ?? [],
        data?.awaitingLabPayment ?? [],
        data?.awaitingResults ?? [],
        data?.awaitingPharmacy ?? [],
        data?.awaitingDispensing ?? [],
      ]),
    [data],
  );

  const lists: Record<Filter, AnyVisit[]> = useMemo(
    () => ({
      // Urgent arrivals, then results to review, then everyone else waiting, then the doctor's open visits
      all: uniqueVisits([waiting.filter((v) => ['urgent', 'emergency'].includes(v.triagePriority)), results, waiting, mine]),
      waiting,
      results,
      mine,
    }),
    [waiting, results, mine],
  );

  const list = lists[filter];
  const selected = useMemo(() => uniqueVisits([lists.all]).find((v) => visitKey(v) === selectedId) ?? null, [lists, selectedId]);
  const next = waiting[0];

  const switchToClassic = () => {
    setVersion('classic');
    toast.info('Switched to the classic doctor screen. To come back, open /doctor?ui=new.');
  };

  const callIn = async (visit: AnyVisit) => {
    try {
      await acceptPatient.mutateAsync(visitKey(visit));
      toast.success(`${patientDisplayName(getVisitPatient(visit))} called in.`);
      setSelectedId(visitKey(visit));
    } catch {
      // useAcceptPatient already shows the error
    }
  };

  const waitedFor = (v: AnyVisit) => {
    if (v.status === 'in_queue') return minutesSince(v.triagedAt ?? v.checkedInAt ?? v.createdAt, now);
    if (v.status === 'in_consultation') return v.consultationStartedAt ? `with you ${minutesSince(v.consultationStartedAt, now)}` : '';
    return minutesSince(v.updatedAt, now) ? `${minutesSince(v.updatedAt, now)} ago` : '';
  };

  const filters: Array<{ key: Filter; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'waiting', label: 'Waiting' },
    { key: 'results', label: 'Results' },
    { key: 'mine', label: 'Mine' },
  ];

  return (
    <ClinicalShell
      rail={RAIL}
      alertsDoctorId={user?.doctorId}
      onOpenAlert={(alert) => alert.visitId && setSelectedId(alert.visitId)}
      menuItems={[{ label: 'Switch to classic view', onSelect: switchToClassic }]}
    >
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Worklist */}
        <section aria-label="Worklist" className="flex min-h-0 flex-col border-b bg-card md:w-[340px] md:shrink-0 md:border-b-0 md:border-r">
          <div className="space-y-3 p-4 pb-2">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold">My worklist</h2>
              <span className="text-xs text-muted-foreground">Sorted by urgency</span>
            </div>
            <Button className="h-11 w-full" disabled={!next || acceptPatient.isPending} onClick={() => next && callIn(next)}>
              {next ? `Call next: ${getVisitPatient(next)?.firstName ?? 'patient'}` : 'No one waiting'}
            </Button>
            <div role="tablist" aria-label="Filter worklist" className="flex gap-1 rounded-lg bg-muted p-1">
              {filters.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  onClick={() => setFilter(key)}
                  className={cn(
                    'flex h-9 flex-1 items-center justify-center gap-1 rounded-md text-sm font-medium',
                    filter === key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {label}
                  <span className={cn('text-xs tabular-nums', filter === key ? 'text-primary' : 'text-muted-foreground')}>{lists[key].length}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-auto px-2 pb-4">
            {isLoading &&
              [0, 1, 2, 3].map((i) => <Skeleton key={i} className="mx-1 h-20 rounded-lg" />)}
            {isError && (
              <EmptyState title="Worklist could not load" description="Check the connection, then try again." action={<Button variant="outline" onClick={() => refetch()}>Try again</Button>} />
            )}
            {!isLoading && !isError && list.length === 0 && <EmptyState title="No patients here" description="This list fills as patients finish triage." />}
            {list.map((visit) => (
              <WorklistRow
                key={visitKey(visit)}
                visit={visit}
                selected={visitKey(visit) === selectedId}
                onSelect={() => setSelectedId(visitKey(visit))}
                waited={waitedFor(visit)}
              />
            ))}
          </div>
        </section>

        {/* Workspace */}
        <main className="min-h-0 min-w-0 flex-1 overflow-auto">
          {selected ? (
            <div>
              <PatientBanner
                visit={selected}
                actions={
                  <>
                    {selected.status === 'in_queue' ? (
                      <Button onClick={() => callIn(selected)} disabled={acceptPatient.isPending}>Call in</Button>
                    ) : null}
                    <Button variant="outline" onClick={switchToClassic}>Open in classic view</Button>
                  </>
                }
              />
              <div className="mx-auto max-w-3xl p-5">
                <div className="rounded-lg border bg-card p-4">
                  <h2 className="text-sm font-semibold">Chief complaint</h2>
                  <p className="mt-1 text-sm">{selected.chiefComplaint || 'Not recorded at triage'}</p>
                  {selected.triageNotes && (
                    <>
                      <h2 className="mt-4 text-sm font-semibold">Triage note</h2>
                      <p className="mt-1 text-sm">{selected.triageNotes}</p>
                    </>
                  )}
                  <p className="mt-4 text-sm text-muted-foreground">
                    The new consultation workspace (notes, results and orders side by side) is being built. Until then, open this patient in the classic view to consult.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-4xl space-y-5 p-5">
              <div>
                <h1 className="text-xl font-semibold">Clinic queue</h1>
                <p className="text-sm text-muted-foreground">
                  {new Date(now).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  { label: 'Waiting for you', value: lists.waiting.length },
                  { label: 'Results to review', value: lists.results.length },
                  { label: 'With you or in lab', value: lists.mine.length },
                  { label: 'Completed today', value: data?.todayStats?.completed ?? 0 },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-lg border bg-card p-4">
                    <p className="text-2xl font-semibold tabular-nums">{isLoading ? '–' : stat.value}</p>
                    <p className="text-sm text-muted-foreground">{stat.label}</p>
                  </div>
                ))}
              </div>
              {next && (
                <section className="flex flex-wrap items-center gap-4 rounded-lg border bg-card p-5">
                  <div className="min-w-0 flex-1 basis-80 space-y-1.5">
                    <p className="text-xs font-medium text-muted-foreground">Next patient</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-lg font-semibold">{patientDisplayName(getVisitPatient(next))}</span>
                      <PriorityChip priority={next.triagePriority} />
                    </div>
                    <p className="text-sm text-slate-700">
                      {[next.chiefComplaint, waitedFor(next) && `waiting ${waitedFor(next)}`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Button size="lg" onClick={() => callIn(next)} disabled={acceptPatient.isPending}>
                    Call in {getVisitPatient(next)?.firstName ?? 'patient'}
                  </Button>
                </section>
              )}
              <section className="rounded-lg border bg-card">
                <div className="flex items-baseline justify-between px-4 pb-2 pt-4">
                  <h2 className="text-sm font-semibold">Results to review</h2>
                  <span className="text-xs text-muted-foreground">{lists.results.length}</span>
                </div>
                {lists.results.length === 0 ? (
                  <p className="px-4 pb-4 text-sm text-muted-foreground">No results waiting.</p>
                ) : (
                  <ul>
                    {lists.results.map((visit) => (
                      <li key={visitKey(visit)} className="flex items-center gap-3 border-t px-4 py-2.5">
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{patientDisplayName(getVisitPatient(visit))}</span>
                        <Button variant="outline" size="sm" onClick={() => setSelectedId(visitKey(visit))}>Review</Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </main>
      </div>
    </ClinicalShell>
  );
}
