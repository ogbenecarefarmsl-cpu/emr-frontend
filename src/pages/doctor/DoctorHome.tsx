import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ClipboardList, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { ClinicalShell } from '@/components/shell/ClinicalShell';
import { ROLE_NAV } from '@/components/shell/roleNav';
import { WorklistRow } from '@/components/clinical/WorklistRow';
import { PatientBanner } from '@/components/clinical/PatientBanner';
import { PriorityChip } from '@/components/clinical/StatusChip';
import { EncounterStrip } from '@/components/doctor/workspace/EncounterStrip';
import { ConsultationWorkspace } from '@/components/doctor/workspace/ConsultationWorkspace';
import { useEncounterSocket } from '@/components/doctor/workspace/useEncounterSocket';
import { clockTime, encounterLabel, encounterState, visitKey, visitPatientName, type AnyVisit } from '@/components/doctor/workspace/encounterUtils';
import { useAuth } from '@/context/AuthContext';
import { useAcceptPatient, useAcceptReferral, useDoctorDashboard } from '@/hooks/useVisits';
import { useDoctorWorkspaceVersion } from '@/lib/uiPreferences';
import { apiErrorMessage, encounterService, MAX_OPEN_ENCOUNTERS_DEFAULT } from '@/services/encounterService';
import { getPriorityMeta, getVisitPatient, minutesSince, patientDisplayName } from '@/lib/visitStatus';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'waiting' | 'results' | 'mine' | 'referrals';

/** Sidebar shortcuts (RoleSidebar dispatches `doctor-worklist:open` with one of these sections) */
const SIDEBAR_SECTION_FILTER: Record<string, Filter> = {
  waiting: 'waiting',
  active: 'mine',
  results: 'results',
  referrals: 'referrals',
};

const RAIL = ROLE_NAV.doctor.rail;
const MORE = ROLE_NAV.doctor.more;

/** Statuses that count as an open encounter when the backend does not send openEncounters */
const OPEN_STATUSES = ['in_consultation', 'awaiting_lab', 'awaiting_results', 'results_ready', 'awaiting_pharmacy', 'awaiting_dispensing', 'awaiting_doctor_review'];
const SOAP_FIELDS = ['subjectiveNotes', 'objectiveNotes', 'assessmentNotes', 'planNotes', 'diagnosis', 'chiefComplaint', 'soapNoteId', 'soapNoteSigned'];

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

const isWide = () => typeof window !== 'undefined' && window.matchMedia?.('(min-width: 768px)').matches;

/**
 * Doctor workspace on the new clinical shell: worklist, open-encounter strip (up to four patients,
 * one in the room) and the consultation workspace for the selected encounter.
 */
export default function DoctorHome() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [, setVersion] = useDoctorWorkspaceVersion();
  const { data, isLoading, isError, refetch } = useDoctorDashboard();
  const acceptPatient = useAcceptPatient();
  const acceptReferral = useAcceptReferral();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [worklistOpen, setWorklistOpen] = useState(false);
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());
  const [presencePending, setPresencePending] = useState(false);
  const [autoSelected, setAutoSelected] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshDashboard = useCallback(() => queryClient.invalidateQueries({ queryKey: ['visits', 'doctor-dashboard'] }), [queryClient]);

  const waiting = useMemo(
    () => (data?.waitingQueueSorted ? [...data.waitingQueueSorted] : [...(data?.waitingQueue ?? [])].sort(sortWaiting)),
    [data],
  );
  const results = useMemo(() => uniqueVisits([data?.resultsReady ?? [], data?.awaitingDoctorReview ?? []]), [data]);
  const referrals = useMemo(() => uniqueVisits([data?.incomingReferrals ?? []]), [data]);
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

  /** Open encounters, with SOAP fields from the hydrated activePatients copy when there is one */
  const encounters = useMemo(() => {
    const hydrated = new Map((data?.activePatients ?? []).map((v: AnyVisit) => [visitKey(v), v]));
    const source: AnyVisit[] = data?.openEncounters ?? mine.filter((v) => OPEN_STATUSES.includes(v.status));
    return source.map((visit) => {
      const copy = hydrated.get(visitKey(visit)) as AnyVisit | undefined;
      if (!copy) return visit;
      const merged: AnyVisit = { ...visit };
      for (const field of SOAP_FIELDS) if (copy[field] !== undefined) merged[field] = copy[field];
      return merged;
    });
  }, [data, mine]);
  const maxOpen = data?.limits?.maxOpenEncounters ?? MAX_OPEN_ENCOUNTERS_DEFAULT;
  const inRoom = encounters.find((e) => e.presence === 'in_room');

  const lists: Record<Filter, AnyVisit[]> = useMemo(
    () => ({
      all: uniqueVisits([waiting.filter((v) => ['urgent', 'emergency'].includes(v.triagePriority)), results, referrals, waiting, mine]),
      waiting,
      results,
      mine,
      referrals,
    }),
    [waiting, results, mine, referrals],
  );

  const list = lists[filter];
  const encounter = encounters.find((e) => visitKey(e) === selectedId) ?? null;
  const preview = encounter ? null : (uniqueVisits([lists.all]).find((v) => visitKey(v) === selectedId) ?? null);
  const next = waiting[0];
  const atLimit = encounters.length >= maxOpen;

  // On a wide screen, open the patient in the room when the page first loads
  useEffect(() => {
    if (autoSelected || isLoading) return;
    setAutoSelected(true);
    if (!selectedId && inRoom && isWide()) setSelectedId(visitKey(inRoom));
  }, [autoSelected, isLoading, inRoom, selectedId]);

  // An encounter that closed elsewhere disappears: fall back to the start screen
  useEffect(() => {
    if (selectedId && data && !encounter && !preview) setSelectedId(null);
  }, [selectedId, data, encounter, preview]);

  // Sidebar worklist shortcuts: switch the filter and show the worklist
  useEffect(() => {
    const onOpen = (e: Event) => {
      const section = (e as CustomEvent<{ section?: string }>).detail?.section;
      const target = section ? SIDEBAR_SECTION_FILTER[section] : undefined;
      if (!target) return;
      setFilter(target);
      setWorklistOpen(true);
      setSelectedId(null);
    };
    window.addEventListener('doctor-worklist:open', onOpen);
    return () => window.removeEventListener('doctor-worklist:open', onOpen);
  }, []);

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    if (id)
      setFreshIds((prev) => {
        if (!prev.has(id)) return prev;
        const nextSet = new Set(prev);
        nextSet.delete(id);
        return nextSet;
      });
  }, []);

  useEncounterSocket({
    onPresenceChanged: () => void refreshDashboard(),
    onResultsReady: (event) => {
      void refreshDashboard();
      if (event.patientId) queryClient.invalidateQueries({ queryKey: ['patient-chart', event.patientId] });
      else queryClient.invalidateQueries({ queryKey: ['patient-chart'] });
      if (event.visitId !== selectedId) setFreshIds((prev) => new Set(prev).add(event.visitId));
      const who = encounters.find((e) => visitKey(e) === event.visitId);
      toast.info(who ? `Results back for ${visitPatientName(who)}. Their tab is marked.` : 'New results are back.');
    },
    onCriticalResult: () => queryClient.invalidateQueries({ queryKey: ['patient-chart'] }),
  });

  const switchToClassic = (visitId?: string) => {
    // Carry the visit so the classic screen opens it straight away
    if (visitId) navigate({ search: `?visit=${encodeURIComponent(visitId)}` }, { replace: true });
    setVersion('classic');
    toast.info('Switched to the classic doctor screen. To come back, open /doctor?ui=new.');
  };

  const takeReferral = async (visit: AnyVisit) => {
    try {
      await acceptReferral.mutateAsync(visitKey(visit));
      toast.success(`Referral accepted. ${patientDisplayName(getVisitPatient(visit))} is with you now.`);
      await refreshDashboard();
      select(visitKey(visit));
      setWorklistOpen(false);
    } catch {
      // useAcceptReferral shows the backend message
    }
  };

  const callIn = async (visit: AnyVisit) => {
    if (atLimit) {
      toast.error(`You already have ${encounters.length} open encounters (maximum ${maxOpen}). Finish one before calling the next patient.`);
      return;
    }
    const parkedName = inRoom ? visitPatientName(inRoom) : null;
    try {
      await acceptPatient.mutateAsync(visitKey(visit));
      toast.success(`${patientDisplayName(getVisitPatient(visit))} called in.${parkedName ? ` ${parkedName} is parked.` : ''}`);
      select(visitKey(visit));
      setWorklistOpen(false);
    } catch {
      // useAcceptPatient shows the backend message (including the open-encounter limit)
    }
  };

  const park = async (visitId: string) => {
    setPresencePending(true);
    try {
      await encounterService.park(visitId);
      const who = encounters.find((e) => visitKey(e) === visitId);
      toast.success(`${who ? visitPatientName(who) : 'Patient'} parked. Their notes stay open as a draft.`);
      await refreshDashboard();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not park this encounter'));
    } finally {
      setPresencePending(false);
    }
  };

  const callBack = async (visitId: string) => {
    setPresencePending(true);
    try {
      const result = await encounterService.callBack(visitId);
      const who = encounters.find((e) => visitKey(e) === visitId);
      const parked = (result?.parkedVisitIds ?? []).map((id) => encounters.find((e) => visitKey(e) === id)).filter(Boolean) as AnyVisit[];
      toast.success(
        `${who ? visitPatientName(who) : 'Patient'} called back to the room.${parked.length ? ` ${parked.map(visitPatientName).join(', ')} ${parked.length > 1 ? 'are' : 'is'} parked.` : ''}`,
      );
      await refreshDashboard();
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Could not call this patient back'));
    } finally {
      setPresencePending(false);
    }
  };

  const onClosed = (visitId: string) => {
    const rest = encounters.filter((e) => visitKey(e) !== visitId);
    const nextOpen = rest.find((e) => encounterState(e) === 'results') ?? rest[0];
    select(nextOpen ? visitKey(nextOpen) : null);
    void refreshDashboard();
  };

  // A parked patient is still in_consultation on the server; show where they actually are.
  // Worklist rows may come from a list without presence, so read it from the open encounter.
  const withPresence = (v: AnyVisit): AnyVisit => {
    const open = encounters.find((e) => visitKey(e) === visitKey(v));
    return open ? { ...v, presence: open.presence, presenceChangedAt: open.presenceChangedAt } : v;
  };
  const parkedLabel = (row: AnyVisit) => {
    const v = withPresence(row);
    if (v.status !== 'in_consultation' || !v.presence || v.presence === 'in_room') return undefined;
    return encounterLabel(v, now).split(' · ')[0];
  };

  const waitedFor = (row: AnyVisit) => {
    const v = withPresence(row);
    if (v.status === 'in_queue') return minutesSince(v.triagedAt ?? v.checkedInAt ?? v.createdAt, now);
    if (v.status === 'in_consultation') {
      if (v.presence && v.presence !== 'in_room') return v.presenceChangedAt ? `since ${clockTime(v.presenceChangedAt)}` : '';
      return v.consultationStartedAt ? `with you ${minutesSince(v.consultationStartedAt, now)}` : '';
    }
    return minutesSince(v.updatedAt, now) ? `${minutesSince(v.updatedAt, now)} ago` : '';
  };

  const filters: Array<{ key: Filter; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'waiting', label: 'Waiting' },
    { key: 'results', label: 'Results' },
    { key: 'mine', label: 'Mine' },
    { key: 'referrals', label: 'Referred' },
  ];

  // Wide screens: the worklist hides while consulting unless the doctor opens it. Small screens: one column.
  const showWorklistWide = !encounter || worklistOpen;
  const hasDetail = !!selectedId;

  const strip = (
    <EncounterStrip
      encounters={encounters}
      activeId={encounter ? visitKey(encounter) : null}
      max={maxOpen}
      freshIds={freshIds}
      now={now}
      onSelect={(id) => {
        select(id);
        setWorklistOpen(false);
      }}
      onCallNext={() => next && callIn(next)}
      nextLabel={atLimit ? `${maxOpen} of ${maxOpen} open` : next ? `${patientDisplayName(getVisitPatient(next))}${minutesSince(next.triagedAt ?? next.createdAt, now) ? `, waiting ${minutesSince(next.triagedAt ?? next.createdAt, now)}` : ''}` : 'No one waiting'}
      callNextDisabled={!next || atLimit || acceptPatient.isPending}
      callNextNarrowOnly={!hasDetail}
      callNextHint={atLimit ? 'Finish or hand over an open encounter first' : undefined}
      waitingCount={waiting.length}
      worklistOpen={showWorklistWide}
      onToggleWorklist={() => (encounter ? setWorklistOpen((v) => !v) : undefined)}
    />
  );

  return (
    <ClinicalShell
      rail={RAIL}
      more={MORE}
      alertsDoctorId={user?.doctorId}
      onOpenAlert={(alert) => alert.visitId && select(alert.visitId)}
      menuItems={[{ label: 'Switch to classic view', onSelect: () => switchToClassic() }]}
      subbar={strip}
    >
      <div className="flex min-h-0 flex-1">
        {/* Worklist */}
        <section
          aria-label="Worklist"
          className={cn(
            'min-h-0 w-full flex-col bg-card md:w-[340px] md:shrink-0 md:border-r',
            hasDetail ? 'hidden' : 'flex',
            showWorklistWide ? 'md:flex' : 'md:hidden',
          )}
        >
          <div className="space-y-3 p-4 pb-2">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold">My worklist</h2>
              <span className="text-xs text-muted-foreground">Sorted by urgency</span>
            </div>
            <div role="tablist" aria-label="Filter worklist" className="flex gap-1 rounded-lg bg-muted p-1">
              {filters.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  onClick={() => setFilter(key)}
                  className={cn(
                    'flex h-10 flex-1 items-center justify-center gap-1 rounded-md text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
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
            {isLoading && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="mx-1 h-20 rounded-lg" />)}
            {isError && (
              <EmptyState
                title="Worklist could not load"
                description="Check the connection, then try again."
                action={
                  <Button variant="outline" onClick={() => refetch()}>
                    Try again
                  </Button>
                }
              />
            )}
            {!isLoading && !isError && list.length === 0 && <EmptyState title="No patients here" description="This list fills as patients finish triage." />}
            {list.map((visit) => (
              <WorklistRow
                key={visitKey(visit)}
                visit={visit}
                selected={visitKey(visit) === selectedId}
                onSelect={() => select(visitKey(visit))}
                waited={waitedFor(visit)}
                statusLabel={visit.status === 'referred' ? 'Referred to you' : parkedLabel(visit)}
                action={
                  visit.status === 'referred' ? (
                    <Button className="h-10" onClick={() => takeReferral(visit)} disabled={acceptReferral.isPending}>
                      Accept
                    </Button>
                  ) : undefined
                }
              />
            ))}
          </div>
        </section>

        {/* Workspace */}
        <main className={cn('min-h-0 min-w-0 flex-1 flex-col', hasDetail ? 'flex' : 'hidden md:flex')}>
          {encounter ? (
            <ConsultationWorkspace
              key={visitKey(encounter)}
              visit={encounter}
              now={now}
              onBack={() => select(null)}
              onPark={park}
              onCallBack={callBack}
              onClosed={onClosed}
              presencePending={presencePending}
            />
          ) : preview ? (
            <div className="min-h-0 flex-1 overflow-auto">
              <div className="flex items-center gap-2 border-b bg-card px-2 py-1 md:hidden">
                <Button variant="ghost" className="h-10" onClick={() => select(null)}>
                  Back to worklist
                </Button>
              </div>
              <PatientBanner
                visit={preview}
                actions={
                  <>
                    {preview.status === 'in_queue' ? (
                      <Button className="h-10" onClick={() => callIn(preview)} disabled={acceptPatient.isPending || atLimit}>
                        Call in
                      </Button>
                    ) : preview.status === 'referred' ? (
                      <Button className="h-10" onClick={() => takeReferral(preview)} disabled={acceptReferral.isPending}>
                        Accept referral
                      </Button>
                    ) : null}
                    <Button variant="outline" className="h-10" onClick={() => switchToClassic(visitKey(preview))}>
                      Open in classic view
                    </Button>
                  </>
                }
              />
              <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-5">
                <div className="rounded-lg border bg-card p-4">
                  <h2 className="text-sm font-semibold">Chief complaint</h2>
                  <p className="mt-1 text-sm">{preview.chiefComplaint || 'Not recorded at triage'}</p>
                  {preview.triageNotes && (
                    <>
                      <h2 className="mt-4 text-sm font-semibold">Triage note</h2>
                      <p className="mt-1 text-sm">{preview.triageNotes}</p>
                    </>
                  )}
                </div>
                {preview.status === 'in_queue' && atLimit && (
                  <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-warning">
                    You have {encounters.length} open encounters, the most allowed. Finish one before calling this patient in.
                  </p>
                )}
                {preview.status === 'referred' && (
                  <div className="rounded-lg border bg-card p-4">
                    <h2 className="text-sm font-semibold">Referral</h2>
                    <p className="mt-1 text-sm">{preview.referralReason || 'No reason given'}</p>
                    {preview.referralNotes && <p className="mt-1 text-sm text-muted-foreground">{preview.referralNotes}</p>}
                    <p className="mt-2 text-xs text-muted-foreground">
                      {[preview.doctorId?.fullName && `From Dr ${preview.doctorId.fullName}`, preview.referredAt && `referred ${clockTime(preview.referredAt)}`].filter(Boolean).join(' · ')}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">Accepting opens the encounter with you. Referrals do not count toward your open-encounter limit.</p>
                  </div>
                )}
                {preview.status !== 'in_queue' && preview.status !== 'referred' && (
                  <p className="text-sm text-muted-foreground">This visit is not one of your open encounters. Open it in the classic view to review it.</p>
                )}
              </div>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-auto">
              <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-5">
                <div>
                  <h1 className="text-xl font-semibold">Clinic queue</h1>
                  <p className="text-sm text-muted-foreground">{new Date(now).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
                </div>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {[
                    { label: 'Waiting for you', value: lists.waiting.length },
                    { label: 'Results to review', value: lists.results.length },
                    { label: 'Open encounters', value: `${encounters.length} of ${maxOpen}` },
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
                      <p className="text-sm text-muted-foreground">{[next.chiefComplaint, waitedFor(next) && `waiting ${waitedFor(next)}`].filter(Boolean).join(' · ')}</p>
                      {inRoom && <p className="text-xs text-muted-foreground">{visitPatientName(inRoom)} will be parked when you call the next patient.</p>}
                    </div>
                    <Button size="lg" onClick={() => callIn(next)} disabled={acceptPatient.isPending || atLimit}>
                      Call in {getVisitPatient(next)?.firstName ?? 'patient'}
                    </Button>
                  </section>
                )}
                {lists.referrals.length > 0 && (
                  <section className="rounded-lg border bg-card">
                    <div className="flex items-baseline justify-between px-4 pb-2 pt-4">
                      <h2 className="text-sm font-semibold">Referred to you</h2>
                      <span className="text-xs text-muted-foreground tabular-nums">{lists.referrals.length}</span>
                    </div>
                    <ul>
                      {lists.referrals.map((visit) => (
                        <li key={visitKey(visit)} className="flex flex-wrap items-center gap-3 border-t px-4 py-2.5">
                          <span className="min-w-0 flex-1 basis-40">
                            <span className="block truncate text-sm font-medium">{patientDisplayName(getVisitPatient(visit))}</span>
                            <span className="block truncate text-xs text-muted-foreground">{visit.referralReason || 'No reason given'}</span>
                          </span>
                          <Button variant="outline" className="h-10" onClick={() => select(visitKey(visit))}>
                            View
                          </Button>
                          <Button className="h-10" onClick={() => takeReferral(visit)} disabled={acceptReferral.isPending}>
                            Accept
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <section className="rounded-lg border bg-card">
                  <div className="flex items-baseline justify-between px-4 pb-2 pt-4">
                    <h2 className="text-sm font-semibold">Results to review</h2>
                    <span className="text-xs text-muted-foreground tabular-nums">{lists.results.length}</span>
                  </div>
                  {lists.results.length === 0 ? (
                    <p className="px-4 pb-4 text-sm text-muted-foreground">No results waiting.</p>
                  ) : (
                    <ul>
                      {lists.results.map((visit) => (
                        <li key={visitKey(visit)} className="flex items-center gap-3 border-t px-4 py-2.5">
                          <span className="min-w-0 flex-1 truncate text-sm font-medium">{patientDisplayName(getVisitPatient(visit))}</span>
                          <Button variant="outline" className="h-10" onClick={() => select(visitKey(visit))}>
                            Review
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          )}
        </main>
      </div>
    </ClinicalShell>
  );
}
