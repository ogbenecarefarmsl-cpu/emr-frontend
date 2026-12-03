import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bed,
  ClipboardList,
  FlaskConical,
  HeartPulse,
  Loader2,
  RefreshCw,
  Stethoscope,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { useRooms, useVisitsByRoom } from '@/hooks/useVisits';
import { useAdmissionsDashboard } from '@/hooks/useAdmissions';
import { TriageDialog } from './TriageDialog';
import { RapidTestResultDialog } from './RapidTestResultDialog';
import { admissionLocation, patientName } from './nurseUtils';
import { cn } from '@/lib/utils';

interface RoomWorkBoardProps {
  mode: 'observation' | 'procedure';
}

type FilterKey = 'all' | 'awaiting' | 'active' | 'admitted';

type StatusVariant = 'neutral' | 'warning' | 'info';

const FILTER_META: Record<'observation' | 'procedure', Array<{ key: FilterKey; label: string }>> = {
  observation: [
    { key: 'all', label: 'All active observation' },
    { key: 'awaiting', label: 'Awaiting vitals / intake' },
    { key: 'active', label: 'Under monitoring / doctor queue' },
    { key: 'admitted', label: 'Admitted to ward' },
  ],
  procedure: [
    { key: 'all', label: 'All active procedures' },
    { key: 'awaiting', label: 'Awaiting prep / vitals' },
    { key: 'active', label: 'In progress / with doctor' },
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
      return { label: (status || 'active').replace(/_/g, ' '), variant: 'neutral' };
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
  const boardTitle = mode === 'observation' ? '4-Hour Observation Queue' : 'Procedure Room Queue';
  const emptyText =
    mode === 'observation'
      ? 'No active observation patients right now. Visits booked for 4h Observation at reception appear here automatically.'
      : 'No active procedure patients right now. Visits booked for Procedure at reception appear here automatically.';

  const onRefresh = () => {
    refetchVisits();
    refetchRooms();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Icon className="h-5 w-5 text-muted-foreground" />
          <h2 className="text-base font-semibold text-foreground">{boardTitle}</h2>
          <Badge variant="neutral" className="tabular-nums">
            {visits.length} active
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Input
            placeholder="Search name, ID, complaint..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-60 text-sm"
          />
          <Button variant="outline" size="icon" className="h-9 w-9" onClick={onRefresh} title="Refresh">
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1">
          <Panel title="Queue filter" bodyClassName="space-y-1 p-2">
            {buckets.map((bucket) => {
              const isActive = activeBucket === bucket.key;
              return (
                <button
                  key={bucket.key}
                  type="button"
                  onClick={() => setActiveBucket(bucket.key)}
                  aria-pressed={isActive}
                  className={cn(
                    'flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm transition-colors',
                    isActive ? 'bg-primary/10 font-medium text-primary' : 'text-foreground hover:bg-muted',
                  )}
                >
                  <span>{bucket.label}</span>
                  <span
                    className={cn(
                      'rounded-md px-1.5 text-xs font-medium tabular-nums',
                      isActive ? 'text-primary' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {counts[bucket.key] || 0}
                  </span>
                </button>
              );
            })}
          </Panel>

          <Panel icon={Bed} title={mode === 'observation' ? 'Observation bays' : 'Procedure rooms'}>
            {roomsLoading ? (
              <Loader2 className="mx-auto h-4 w-4 animate-spin text-muted-foreground" />
            ) : rooms.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No {roomType} rooms configured yet. Admins can add them under Wards &amp; Beds.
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

        <div className="lg:col-span-2">
          <Panel
            title={buckets.find((b) => b.key === activeBucket)?.label}
            count={filteredVisits.length}
            flush
          >
            {visitsLoading ? (
              <div className="flex justify-center p-10">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : filteredVisits.length === 0 ? (
              <EmptyState icon={Activity} title="No patients here" description={emptyText} />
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
                      className="flex flex-col justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium text-foreground">{patientName(p)}</p>
                          <Badge variant={statusBadge.variant} className="capitalize">
                            {statusBadge.label}
                          </Badge>
                          {v.procedureType && <Badge variant="neutral">{v.procedureType}</Badge>}
                        </div>
                        <p className="font-mono text-xs text-muted-foreground">
                          {v.visitNumber} · {p?.patientId || 'PID N/A'}
                          {v.room ? ` · ${v.room}` : ''}
                        </p>
                        {v.chiefComplaint && (
                          <p className="truncate text-xs text-muted-foreground">"{v.chiefComplaint}"</p>
                        )}
                        {allergies.length > 0 && (
                          <p className="flex items-center gap-1 text-xs font-medium text-critical">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            Allergies: {allergies.join(', ')}
                          </p>
                        )}
                        {admission && (
                          <p className="text-xs text-muted-foreground">
                            Ward: {admissionLocation(admission)} · Bed {admission.bedNumber || '—'}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1 text-xs"
                          onClick={() => {
                            setRapidVisit(v);
                            setRapidOpen(true);
                          }}
                        >
                          <FlaskConical className="h-3.5 w-3.5 text-muted-foreground" />
                          Bedside RDT
                        </Button>
                        {canTriage && (
                          <Button
                            size="sm"
                            className="h-8 gap-1 text-xs"
                            onClick={() => {
                              setTriageVisit(v);
                              setTriageOpen(true);
                            }}
                          >
                            <Stethoscope className="h-3.5 w-3.5" />
                            Take vitals
                          </Button>
                        )}
                        {admission && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 text-xs"
                            onClick={() => navigate(`/nurse/admissions?admissionId=${admission._id}`)}
                          >
                            <Stethoscope className="h-3.5 w-3.5 text-muted-foreground" />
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
