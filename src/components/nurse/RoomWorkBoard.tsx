import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bed,
  ClipboardList,
  FlaskConical,
  HeartPulse,
  RefreshCw,
  Stethoscope,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { useRooms, useVisitsByRoom } from '@/hooks/useVisits';
import { useAdmissionsDashboard } from '@/hooks/useAdmissions';
import { TriageDialog } from './TriageDialog';
import { RapidTestResultDialog } from './RapidTestResultDialog';
import { admissionLocation, patientName } from './nurseUtils';
import { cn } from '@/lib/utils';

/** "awaiting_payment" -> "Awaiting payment" */
const toSentence = (value: unknown) => {
  const text = String(value ?? '').replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

interface RoomWorkBoardProps {
  mode: 'observation' | 'procedure';
}

type FilterKey = 'all' | 'awaiting' | 'active' | 'admitted';

type StatusVariant = 'neutral' | 'warning' | 'info';

const FILTER_META: Record<'observation' | 'procedure', Array<{ key: FilterKey; label: string }>> = {
  observation: [
    { key: 'all', label: 'All' },
    { key: 'awaiting', label: 'Awaiting vitals' },
    { key: 'active', label: 'Under monitoring' },
    { key: 'admitted', label: 'Admitted to ward' },
  ],
  procedure: [
    { key: 'all', label: 'All' },
    { key: 'awaiting', label: 'Awaiting prep' },
    { key: 'active', label: 'In progress' },
    { key: 'admitted', label: 'Admitted to ward' },
  ],
};

const matchesBucket = (visit: any, bucket: FilterKey): boolean => {
  const status = String(visit?.status || '').toLowerCase();
  if (bucket === 'all') return true;
  if (bucket === 'awaiting') return status === 'awaiting_triage' || status === 'waiting_payment';
  if (bucket === 'admitted') return status === 'admitted';
  return !['awaiting_triage', 'waiting_payment', 'admitted', 'completed', 'cancelled'].includes(status);
};

const formatVisitStatus = (status?: string): { label: string; variant: StatusVariant } => {
  switch (status) {
    case 'waiting_payment':
      return { label: 'Awaiting payment', variant: 'neutral' };
    case 'awaiting_triage':
      return { label: 'Awaiting vitals', variant: 'warning' };
    case 'in_queue':
      return { label: 'Doctor queue', variant: 'info' };
    case 'in_consultation':
      return { label: 'With doctor', variant: 'info' };
    case 'admitted':
      return { label: 'Admitted', variant: 'neutral' };
    default:
      return { label: toSentence(status || 'active'), variant: 'neutral' };
  }
};

export function RoomWorkBoard({ mode }: RoomWorkBoardProps) {
  const navigate = useNavigate();
  const roomType = mode;
  const buckets = FILTER_META[mode];
  const [activeBucket, setActiveBucket] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [triageVisit, setTriageVisit] = useState<any>(null);
  const [triageOpen, setTriageOpen] = useState(false);
  const [rapidVisit, setRapidVisit] = useState<any>(null);
  const [rapidOpen, setRapidOpen] = useState(false);

  const { data: rooms = [], isLoading: roomsLoading, refetch: refetchRooms } = useRooms(roomType);
  const { data: visits = [], isLoading: visitsLoading, refetch: refetchVisits } = useVisitsByRoom(roomType);
  const { data: dashboard } = useAdmissionsDashboard(false);
  const admissions = dashboard?.activeAdmissions || [];

  const filteredVisits = useMemo(() => {
    let list = visits.filter((v: any) => matchesBucket(v, activeBucket));
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((v: any) => {
        const p = v.patientId;
        return (
          v.visitNumber?.toLowerCase().includes(q) ||
          p?.firstName?.toLowerCase().includes(q) ||
          p?.lastName?.toLowerCase().includes(q) ||
          p?.patientId?.toLowerCase().includes(q) ||
          v.chiefComplaint?.toLowerCase().includes(q) ||
          v.procedureType?.toLowerCase().includes(q)
        );
      });
    }
    return list;
  }, [visits, activeBucket, search]);

  const counts = useMemo(() => {
    const c: Record<FilterKey, number> = { all: visits.length, awaiting: 0, active: 0, admitted: 0 };
    for (const v of visits) {
      if (matchesBucket(v, 'awaiting')) c.awaiting += 1;
      else if (matchesBucket(v, 'admitted')) c.admitted += 1;
      else c.active += 1;
    }
    return c;
  }, [visits]);

  const Icon = mode === 'observation' ? HeartPulse : ClipboardList;
  const boardTitle = mode === 'observation' ? '4-hour observation' : 'Procedure room';
  const emptyText =
    mode === 'observation'
      ? 'No active observation patients right now. Visits booked for 4-hour observation at reception appear here automatically.'
      : 'No active procedure patients right now. Visits booked for a procedure at reception appear here automatically.';

  const onRefresh = () => {
    refetchVisits();
    refetchRooms();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <div role="tablist" aria-label="Filter patients" className="-mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1">
          {buckets.map((bucket) => {
            const isActive = activeBucket === bucket.key;
            return (
              <button
                key={bucket.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveBucket(bucket.key)}
                className={cn(
                  'flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isActive ? 'border-primary bg-accent text-accent-foreground' : 'bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                {bucket.label}
                <span className="rounded bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{counts[bucket.key] || 0}</span>
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <Input
            placeholder="Filter by name, ID or complaint"
            aria-label="Filter patients"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-10 w-full md:w-64"
          />
          <Button variant="outline" size="icon" className="h-10 w-10 shrink-0" onClick={onRefresh} title="Refresh" aria-label="Refresh">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <Panel icon={Icon} title={boardTitle} count={filteredVisits.length} flush>
            {visitsLoading ? (
              <div className="space-y-4 p-4" aria-busy="true" aria-label="Loading patients">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="space-y-1.5">
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                ))}
              </div>
            ) : filteredVisits.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No patients here"
                description={emptyText}
                action={
                  search.trim() || activeBucket !== 'all' ? (
                    <Button
                      variant="outline"
                      className="h-10"
                      onClick={() => {
                        setSearch('');
                        setActiveBucket('all');
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="divide-y">
                {filteredVisits.map((v: any) => {
                  const p = v.patientId;
                  const admission = admissions.find(
                    (a: any) => a.visitId === v._id || a.visitId?.toString() === v._id?.toString(),
                  );
                  const statusBadge = formatVisitStatus(v.status);
                  const canTriage = v.status === 'awaiting_triage';
                  const allergies = p?.allergies || [];

                  return (
                    <div
                      key={v._id}
                      className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium text-foreground">{patientName(p)}</p>
                          <Badge variant={statusBadge.variant}>
                            {statusBadge.label}
                          </Badge>
                          {v.procedureType && <Badge variant="neutral">{v.procedureType}</Badge>}
                        </div>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {v.visitNumber} · {p?.patientId || 'No patient ID'}
                          {v.room ? ` · ${v.room}` : ''}
                        </p>
                        {v.chiefComplaint && (
                          <p className="truncate text-sm text-foreground/80">{v.chiefComplaint}</p>
                        )}
                        {allergies.length > 0 && (
                          <p className="flex items-center gap-1 text-xs font-semibold text-critical">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            Allergy: {allergies.join(', ')}
                          </p>
                        )}
                        {admission && (
                          <p className="text-xs text-muted-foreground">
                            Ward: {admissionLocation(admission)} · Bed {admission.bedNumber || '—'}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-10 gap-1.5"
                          onClick={() => {
                            setRapidVisit(v);
                            setRapidOpen(true);
                          }}
                        >
                          <FlaskConical className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                          Rapid test
                        </Button>
                        {canTriage && (
                          <Button
                            size="sm"
                            className="h-10 gap-1.5"
                            onClick={() => {
                              setTriageVisit(v);
                              setTriageOpen(true);
                            }}
                          >
                            <Stethoscope className="h-4 w-4" aria-hidden="true" />
                            Take vitals
                          </Button>
                        )}
                        {admission && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-10 gap-1.5"
                            onClick={() => navigate(`/nurse/admissions?admissionId=${admission._id}`)}
                          >
                            <Stethoscope className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                            Open chart
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>

        <Panel icon={Bed} title={mode === 'observation' ? 'Observation bays' : 'Procedure rooms'}>
            {roomsLoading ? (
              <div className="space-y-2" aria-busy="true">
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-4/5" />
              </div>
            ) : rooms.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No {roomType} rooms set up yet. Ask an admin to add them under Wards and beds.
              </p>
            ) : (
              <div className="space-y-2">
                {rooms.map((r: any) => (
                  <div key={r._id} className="flex items-center justify-between py-1 text-sm">
                    <span className="truncate font-medium text-foreground">{r.name}</span>
                    <Badge variant={r.status === 'available' ? 'success' : 'warning'} className="capitalize">
                      {r.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
        </Panel>
      </div>

      <TriageDialog
        visit={triageVisit}
        open={triageOpen}
        onOpenChange={setTriageOpen}
        onCompleted={() => {
          setTriageVisit(null);
          refetchVisits();
        }}
      />

      <RapidTestResultDialog visit={rapidVisit} open={rapidOpen} onOpenChange={setRapidOpen} />
    </div>
  );
}
