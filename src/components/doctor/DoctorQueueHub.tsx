import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FlaskConical,
  Search,
  Stethoscope,
  Users,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { EmptyState, ListRow, Panel, StatGrid, StatTile, StatusDot } from '@/components/dashboard/DashboardKit';

interface DoctorQueueHubProps {
  stats: {
    seen: number;
    waiting: number;
    completed: number;
  };
  waitingQueue: any[];
  resultsReady: any[];
  activePatients: any[];
  incomingReferrals?: any[];
  onSelectVisit: (visit: any, tab?: string) => void;
  onAcceptVisit: (visit: any) => void;
  onAcceptNext: () => void;
  acceptPending?: boolean;
  /** Accept a referral sent to this doctor (PATCH /visits/:id/accept-referral) */
  onAcceptReferral?: (visit: any) => void;
  acceptReferralPending?: boolean;
}

type QueueTab = 'waiting' | 'results' | 'active';

export function DoctorQueueHub({
  stats,
  waitingQueue = [],
  resultsReady = [],
  activePatients = [],
  incomingReferrals = [],
  onSelectVisit,
  onAcceptVisit,
  onAcceptNext,
  acceptPending,
  onAcceptReferral,
  acceptReferralPending,
}: DoctorQueueHubProps) {
  const [activeTab, setActiveTab] = useState<QueueTab>(
    waitingQueue.length > 0 ? 'waiting' : resultsReady.length > 0 ? 'results' : 'active',
  );
  const [search, setSearch] = useState('');

  const patientDisplayName = (visit: any) => {
    const p = visit?.patientId;
    return [p?.firstName, p?.lastName].filter(Boolean).join(' ').trim() || 'Unnamed Patient';
  };

  const patientInitials = (visit: any) => {
    const name = patientDisplayName(visit);
    return (
      name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('') || '?'
    );
  };

  const patientAgeGender = (visit: any) => {
    const p = visit?.patientId;
    const age = p?.age ? `${p.age}y` : '';
    const gender = p?.gender ? p.gender[0].toUpperCase() : '';
    return [age, gender].filter(Boolean).join(' · ');
  };

  const urgentPatients = useMemo(
    () =>
      waitingQueue.filter(
        (v: any) =>
          (v.triagePriority || '').toLowerCase().includes('urgent') ||
          (v.triagePriority || '').toLowerCase().includes('emergency'),
      ),
    [waitingQueue],
  );

  const filterList = (list: any[]) => {
    if (!search.trim()) return list;
    const q = search.toLowerCase();
    return list.filter((v: any) => {
      const p = v.patientId;
      return (
        patientDisplayName(v).toLowerCase().includes(q) ||
        (p?.patientId || '').toLowerCase().includes(q) ||
        (v.visitNumber || '').toLowerCase().includes(q) ||
        (v.chiefComplaint || '').toLowerCase().includes(q)
      );
    });
  };

  const visibleList = useMemo(() => {
    if (activeTab === 'waiting') return filterList(waitingQueue);
    if (activeTab === 'results') return filterList(resultsReady);
    return filterList(activePatients);
  }, [activeTab, waitingQueue, resultsReady, activePatients, search]);

  const tabs: { key: QueueTab; label: string; count: number }[] = [
    { key: 'waiting', label: 'Waiting', count: waitingQueue.length },
    { key: 'results', label: 'Results ready', count: resultsReady.length },
    { key: 'active', label: 'Active consults', count: activePatients.length },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-background p-4 md:p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        {/* 1. Page heading + primary action */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold tracking-tight text-foreground">Clinic queue</h1>
            <p className="text-sm text-muted-foreground">Patients triaged by nursing, results back from the lab, and consultations in progress.</p>
          </div>
          <Button onClick={onAcceptNext} disabled={acceptPending || waitingQueue.length === 0} className="gap-2">
            <Zap className="h-4 w-4" />
            Call next patient
          </Button>
        </div>

        {/* 2. KPI row */}
        <StatGrid className="md:grid-cols-4 xl:grid-cols-4">
          <StatTile
            label="Waiting"
            value={waitingQueue.length}
            icon={Users}
            hint={urgentPatients.length > 0 ? `${urgentPatients.length} urgent` : undefined}
            tone={urgentPatients.length > 0 ? 'critical' : 'default'}
            onClick={() => setActiveTab('waiting')}
            active={activeTab === 'waiting'}
          />
          <StatTile
            label="Results ready"
            value={resultsReady.length}
            icon={FlaskConical}
            tone={resultsReady.length > 0 ? 'success' : 'default'}
            onClick={() => setActiveTab('results')}
            active={activeTab === 'results'}
          />
          <StatTile
            label="Active consults"
            value={activePatients.length}
            icon={Activity}
            onClick={() => setActiveTab('active')}
            active={activeTab === 'active'}
          />
          <StatTile label="Seen today" value={stats.completed || 0} icon={CheckCircle2} />
        </StatGrid>

        {/* 3. Urgent triage (clinically meaningful: stays critical) */}
        {urgentPatients.length > 0 && (
          <Panel
            title="Urgent triage"
            icon={AlertTriangle}
            count={urgentPatients.length}
            description="Triaged urgent or emergency by nursing"
            flush
            className="border-critical/30"
          >
            {urgentPatients.map((visit) => (
              <ListRow
                key={visit._id}
                tone="critical"
                title={
                  <span className="flex items-center gap-2">
                    <span className="truncate">{patientDisplayName(visit)}</span>
                    <Badge variant="critical" className="px-1.5 py-0 capitalize">
                      {visit.triagePriority?.replace(/_/g, ' ')}
                    </Badge>
                  </span>
                }
                meta={
                  <>
                    {[patientAgeGender(visit), visit.patientId?.patientId || visit.visitNumber].filter(Boolean).join(' · ')}
                    {visit.chiefComplaint ? ` · ${visit.chiefComplaint}` : ''}
                  </>
                }
                trailing={
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => onAcceptVisit(visit)}
                    disabled={acceptPending}
                    className="gap-1"
                  >
                    See now <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                }
              />
            ))}
          </Panel>
        )}

        {/* 4. Queue list with tabs + on-screen filter */}
        <Panel
          flush
          title={
            activeTab === 'waiting'
              ? 'Waiting for consultation'
              : activeTab === 'results'
                ? 'Results to review'
                : 'Consultations in progress'
          }
          description={
            activeTab === 'waiting'
              ? 'Ordered by arrival time'
              : activeTab === 'results'
                ? 'Open the chart to review and prescribe'
                : 'Select an encounter to continue documenting'
          }
          actions={
            <span className="hidden items-center sm:inline-flex">
              <StatusDot tone="success">Live</StatusDot>
            </span>
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5">
            <div className="inline-flex items-center rounded-md border bg-muted/50 p-0.5" role="tablist">
              {tabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    'flex items-center gap-2 rounded px-3 py-1.5 text-sm font-medium transition-colors',
                    activeTab === tab.key
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {tab.label}
                  <span className="text-xs tabular-nums text-muted-foreground">{tab.count}</span>
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by name, PID, complaint…"
                className="h-9 pl-8 text-sm"
              />
            </div>
          </div>

          {visibleList.length === 0 ? (
            <EmptyState
              icon={activeTab === 'results' ? FlaskConical : activeTab === 'active' ? Stethoscope : Users}
              title={
                search.trim()
                  ? 'No matching patients'
                  : activeTab === 'waiting'
                    ? 'No patients waiting'
                    : activeTab === 'results'
                      ? 'No results to review'
                      : 'No consultations in progress'
              }
              description={
                search.trim()
                  ? 'Try a different name, PID or complaint.'
                  : activeTab === 'waiting'
                    ? 'Patients appear here once nursing completes triage.'
                    : activeTab === 'results'
                      ? 'Completed lab reports appear here as soon as they are released.'
                      : 'Start a consultation from the waiting list.'
              }
            />
          ) : (
            <div>
              {visibleList.map((visit) => {
                const allergies = Array.isArray(visit.patientId?.allergies) ? visit.patientId.allergies.filter(Boolean) : [];
                const hasTempFever = Number(visit.temperature) >= 37.8;

                return (
                  <div
                    key={visit._id}
                    className="flex flex-col justify-between gap-3 border-b px-4 py-3 transition-colors last:border-b-0 hover:bg-muted/40 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                        {patientInitials(visit)}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <p className="truncate text-sm font-medium text-foreground">
                            {patientDisplayName(visit)}
                          </p>
                          {patientAgeGender(visit) && (
                            <span className="text-xs text-muted-foreground">{patientAgeGender(visit)}</span>
                          )}
                          <span className="font-mono text-xs text-muted-foreground">
                            {visit.patientId?.patientId || 'PID N/A'} · {visit.visitNumber}
                          </span>
                          {activeTab === 'results' && (
                            <Badge variant="success" className="px-1.5 py-0">
                              Results ready
                            </Badge>
                          )}
                          {activeTab === 'active' && visit.status && (
                            <Badge variant="info" className="px-1.5 py-0 capitalize">
                              {visit.status.replace(/_/g, ' ')}
                            </Badge>
                          )}
                        </div>

                        <p className="truncate text-sm text-muted-foreground">
                          {visit.chiefComplaint || 'Routine outpatient consultation'}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          {visit.bloodPressure && (
                            <span className="font-mono tabular-nums">BP {visit.bloodPressure}</span>
                          )}
                          {visit.temperature && (
                            <span
                              className={cn(
                                'font-mono tabular-nums',
                                hasTempFever && 'rounded bg-warning/10 px-1.5 py-0.5 font-semibold text-warning',
                              )}
                            >
                              {visit.temperature}°C
                            </span>
                          )}
                          {visit.oxygenSaturation && (
                            <span className="font-mono tabular-nums">SpO₂ {visit.oxygenSaturation}%</span>
                          )}
                          {visit.createdAt && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Clock className="h-3 w-3" />
                              {new Date(visit.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                          {allergies.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded border border-critical/30 bg-critical/10 px-1.5 py-0.5 font-medium text-critical">
                              <AlertTriangle className="h-3 w-3" />
                              Allergy: {allergies.join(', ')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 self-start sm:self-center">
                      {activeTab === 'waiting' ? (
                        <Button
                          size="sm"
                          onClick={() => onAcceptVisit(visit)}
                          disabled={acceptPending}
                          className="gap-1.5"
                        >
                          Start consult
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      ) : activeTab === 'results' ? (
                        <Button
                          size="sm"
                          onClick={() => onSelectVisit(visit, 'lab-results')}
                          className="gap-1.5"
                        >
                          Review results
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onSelectVisit(visit)}
                          className="gap-1.5"
                        >
                          Resume
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        {incomingReferrals.length > 0 && (
          <Panel title={`Referred to you (${incomingReferrals.length})`}>
            <div className="divide-y">
              {incomingReferrals.map((visit: any) => (
                <div key={visit._id || visit.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="truncate text-sm font-medium text-foreground">{patientDisplayName(visit)}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[visit.referralReason || 'No reason given', visit.doctorId?.fullName && `from Dr ${visit.doctorId.fullName}`].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => onSelectVisit(visit, 'timeline')}>
                    View
                  </Button>
                  {onAcceptReferral && (
                    <Button size="sm" onClick={() => onAcceptReferral(visit)} disabled={acceptReferralPending}>
                      Accept referral
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
