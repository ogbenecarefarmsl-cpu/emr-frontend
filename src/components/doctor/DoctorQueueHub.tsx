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
}

type QueueTab = 'waiting' | 'results' | 'active';

export function DoctorQueueHub({
  stats,
  waitingQueue = [],
  resultsReady = [],
  activePatients = [],
  onSelectVisit,
  onAcceptVisit,
  onAcceptNext,
  acceptPending,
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

  return (
    <div className="flex-1 overflow-y-auto bg-background p-4 md:p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* 1. Calm 4-KPI Row + Primary Call Next CTA */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('waiting')}
            className={cn(
              'rounded-xl border bg-white p-4 text-left transition-all flex items-center justify-between',
              activeTab === 'waiting'
                ? 'border-slate-200 border-t-2 border-t-primary shadow-xs'
                : 'border-slate-200 hover:border-slate-300',
            )}
          >
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Waiting Queue</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 leading-none">{waitingQueue.length}</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Users className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('results')}
            className={cn(
              'rounded-xl border bg-white p-4 text-left transition-all flex items-center justify-between',
              activeTab === 'results'
                ? 'border-slate-200 border-t-2 border-t-primary shadow-xs'
                : 'border-slate-200 hover:border-slate-300',
            )}
          >
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Results Ready</p>
              <p className={cn('text-2xl font-bold mt-1 leading-none', resultsReady.length > 0 ? 'text-emerald-700' : 'text-slate-900')}>
                {resultsReady.length}
              </p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <FlaskConical className="h-4 w-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('active')}
            className={cn(
              'rounded-xl border bg-white p-4 text-left transition-all flex items-center justify-between',
              activeTab === 'active'
                ? 'border-slate-200 border-t-2 border-t-primary shadow-xs'
                : 'border-slate-200 hover:border-slate-300',
            )}
          >
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Active Consults</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 leading-none">{activePatients.length}</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <Activity className="h-4 w-4" />
            </div>
          </button>

          <div className="rounded-xl border border-slate-200 bg-white p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Seen Today</p>
              <p className="text-2xl font-bold text-slate-900 mt-1 leading-none">{stats.completed || 0}</p>
            </div>
            <div className="h-9 w-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>

          <div className="col-span-2 lg:col-span-1 flex items-stretch">
            <Button
              size="lg"
              onClick={onAcceptNext}
              disabled={acceptPending || waitingQueue.length === 0}
              className="w-full h-full min-h-[72px] rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-xs gap-2"
            >
              <Zap className="h-4 w-4" />
              <span>Call Next</span>
            </Button>
          </div>
        </div>

        {/* 2. Calm Urgent Priority Strip */}
        {urgentPatients.length > 0 && (
          <div className="rounded-xl border border-red-200 bg-red-50/60 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-red-900 font-semibold text-xs uppercase tracking-wider">
                <AlertTriangle className="h-4 w-4 text-red-600" />
                <span>Urgent Priority ({urgentPatients.length})</span>
              </div>
              <span className="text-xs text-red-700 hidden sm:inline">Triaged urgent / emergency</span>
            </div>
            <div className="space-y-2">
              {urgentPatients.map((visit) => (
                <div
                  key={visit._id}
                  className="bg-white rounded-lg border border-red-200 px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="destructive" className="text-[10px] h-5 uppercase font-semibold">
                        {visit.triagePriority?.replace(/_/g, ' ')}
                      </Badge>
                      <span className="font-semibold text-sm text-slate-950 truncate">{patientDisplayName(visit)}</span>
                      <span className="text-xs text-slate-500">{patientAgeGender(visit)}</span>
                      <span className="font-mono text-[11px] text-slate-400">{visit.patientId?.patientId || visit.visitNumber}</span>
                    </div>
                    {visit.chiefComplaint && (
                      <p className="text-xs text-slate-600 truncate mt-0.5">
                        Chief complaint: {visit.chiefComplaint}
                      </p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => onAcceptVisit(visit)}
                    disabled={acceptPending}
                    className="h-8 px-3 text-xs font-semibold shrink-0 gap-1"
                  >
                    See Now <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. Segmented Tabs + Search Bar */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('waiting')}
              className={cn(
                'flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all',
                activeTab === 'waiting' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <Users className="h-4 w-4 text-teal-700" />
              <span>Waiting Queue</span>
              <Badge variant={waitingQueue.length > 0 ? 'secondary' : 'outline'} className="text-[11px] h-5 px-1.5">
                {waitingQueue.length}
              </Badge>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('results')}
              className={cn(
                'flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all',
                activeTab === 'results' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <FlaskConical className="h-4 w-4 text-emerald-600" />
              <span>Results Ready</span>
              <Badge
                variant="outline"
                className={cn(
                  'text-[11px] h-5 px-1.5',
                  resultsReady.length > 0 && 'border-emerald-200 bg-emerald-50 text-emerald-800',
                )}
              >
                {resultsReady.length}
              </Badge>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('active')}
              className={cn(
                'flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all',
                activeTab === 'active' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <Stethoscope className="h-4 w-4 text-sky-600" />
              <span>Active Consults</span>
              <Badge variant="outline" className="text-[11px] h-5 px-1.5">
                {activePatients.length}
              </Badge>
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter name, PID, complaint..."
              className="h-9 pl-9 text-sm bg-white border-slate-200"
            />
          </div>
        </div>

        {/* 4. Spacious Stitch Queue List */}
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {activeTab === 'waiting'
                  ? 'Patients Waiting for Consultation'
                  : activeTab === 'results'
                    ? 'Lab Results Ready for Review'
                    : 'Active Consultations in Progress'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeTab === 'waiting'
                  ? 'Triaged by nursing and ordered by arrival time'
                  : activeTab === 'results'
                    ? 'External LIS testing complete — open chart to review and prescribe'
                    : 'Click any encounter to continue documenting'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Live queue
            </span>
          </div>

          {visibleList.length === 0 ? (
            <div className="py-16 text-center text-slate-500 px-4">
              <CheckCircle2 className="h-9 w-9 text-emerald-500 mx-auto mb-2" />
              <p className="font-semibold text-sm text-slate-800">
                {activeTab === 'waiting'
                  ? 'No patients waiting in queue'
                  : activeTab === 'results'
                    ? 'No unreviewed lab results'
                    : 'No active consultations in progress'}
              </p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                {activeTab === 'waiting'
                  ? 'Patients cleared from nurse vitals triage will appear here automatically.'
                  : activeTab === 'results'
                    ? 'Completed LIS lab reports will surface here immediately.'
                    : 'Start a consultation from the waiting queue to open the Patient Story Canvas.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleList.map((visit) => {
                const allergies = Array.isArray(visit.patientId?.allergies) ? visit.patientId.allergies.filter(Boolean) : [];
                const hasTempFever = Number(visit.temperature) >= 37.8;

                return (
                  <div
                    key={visit._id}
                    className="p-4 px-5 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="h-10 w-10 rounded-full bg-teal-50 border border-teal-200/70 text-teal-800 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {patientInitials(visit)}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-sm text-slate-950 truncate">
                            {patientDisplayName(visit)}
                          </p>
                          {patientAgeGender(visit) && (
                            <span className="text-xs text-slate-500">{patientAgeGender(visit)}</span>
                          )}
                          <span className="font-mono text-[11px] text-slate-400">
                            {visit.patientId?.patientId || 'PID N/A'} · {visit.visitNumber}
                          </span>
                          {activeTab === 'results' && (
                            <Badge variant="outline" className="h-5 text-[10px] border-emerald-200 bg-emerald-50 text-emerald-700">
                              LIS Results Ready
                            </Badge>
                          )}
                          {activeTab === 'active' && visit.status && (
                            <Badge variant="outline" className="h-5 text-[10px] capitalize border-sky-200 bg-sky-50 text-sky-700">
                              {visit.status.replace(/_/g, ' ')}
                            </Badge>
                          )}
                        </div>

                        <p className="text-xs text-slate-600 truncate">
                          {visit.chiefComplaint || 'Routine outpatient consultation'}
                        </p>

                        <div className="flex items-center gap-2 flex-wrap pt-0.5">
                          {visit.bloodPressure && (
                            <span className="font-mono text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                              BP {visit.bloodPressure}
                            </span>
                          )}
                          {visit.temperature && (
                            <span
                              className={cn(
                                'font-mono text-[11px] px-2 py-0.5 rounded',
                                hasTempFever
                                  ? 'bg-amber-100 text-amber-900 font-semibold'
                                  : 'bg-slate-100 text-slate-600',
                              )}
                            >
                              {visit.temperature}°C
                            </span>
                          )}
                          {visit.oxygenSaturation && (
                            <span className="font-mono text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                              SpO₂ {visit.oxygenSaturation}%
                            </span>
                          )}
                          {visit.createdAt && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                              <Clock className="h-3 w-3" />
                              {new Date(visit.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          )}
                          {allergies.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded">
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
                          className="h-9 px-4 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5"
                        >
                          Start Consult
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      ) : activeTab === 'results' ? (
                        <Button
                          size="sm"
                          onClick={() => onSelectVisit(visit, 'lab-results')}
                          className="h-9 px-4 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5"
                        >
                          Review Results
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onSelectVisit(visit)}
                          className="h-9 px-4 text-xs font-semibold border-teal-200 text-teal-800 hover:bg-teal-50 gap-1.5"
                        >
                          Resume Encounter
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
