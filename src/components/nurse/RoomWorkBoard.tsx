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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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

const formatVisitStatus = (status?: string) => {
  switch (status) {
    case 'waiting_payment':
      return { label: 'Awaiting payment', tone: 'bg-slate-100 text-slate-700 border-slate-200' };
    case 'awaiting_triage':
      return { label: 'Awaiting vitals', tone: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'in_queue':
      return { label: 'Doctor queue', tone: 'bg-blue-50 text-blue-700 border-blue-200' };
    case 'in_consultation':
      return { label: 'With doctor', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
    case 'admitted':
      return { label: 'Admitted', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    default:
      return { label: (status || 'active').replace(/_/g, ' '), tone: 'bg-slate-50 text-slate-700 border-slate-200' };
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
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Icon className="w-5 h-5 text-primary" />
          <h2 className="font-semibold text-base text-slate-900">{boardTitle}</h2>
          <Badge variant="outline" className="text-xs">{visits.length} active</Badge>
        </div>
        <div className="flex items-center gap-2">
          <Input
            placeholder="Search name, ID, complaint..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-60 h-9 text-sm"
          />
          <Button variant="outline" size="icon" className="h-9 w-9" onClick={onRefresh} title="Refresh">
            <RefreshCw className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-1 space-y-4">
          <Card className="shadow-xs">
            <CardHeader className="pb-2.5">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Queue Filter
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1">
              {buckets.map((bucket) => (
                <button
                  key={bucket.key}
                  type="button"
                  onClick={() => setActiveBucket(bucket.key)}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors text-left',
                    activeBucket === bucket.key
                      ? 'bg-primary/10 text-primary font-semibold'
                      : 'text-slate-700 hover:bg-muted',
                  )}
                >
                  <span>{bucket.label}</span>
                  <Badge variant={activeBucket === bucket.key ? 'default' : 'outline'}>
                    {counts[bucket.key] || 0}
                  </Badge>
                </button>
              ))}
            </CardContent>
          </Card>

          <Card className="shadow-xs">
            <CardHeader className="pb-2.5">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                <Bed className="w-3.5 h-3.5 text-primary" />
                {mode === 'observation' ? 'Observation Bays' : 'Procedure Rooms'}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {roomsLoading ? (
                <Loader2 className="w-4 h-4 animate-spin mx-auto text-muted-foreground" />
              ) : rooms.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No {roomType} rooms configured yet. Admins can add them under Wards &amp; Beds.
                </p>
              ) : (
                <div className="space-y-2">
                  {rooms.map((r: any) => (
                    <div key={r._id} className="flex items-center justify-between text-xs py-1">
                      <span className="font-medium text-slate-800 truncate">{r.name}</span>
                      <Badge
                        variant="outline"
                        className={cn(
                          'capitalize text-[10px]',
                          r.status === 'available'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-amber-200 bg-amber-50 text-amber-800',
                        )}
                      >
                        {r.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-2">
          <Card className="shadow-xs">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-sm flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  {buckets.find((b) => b.key === activeBucket)?.label}
                </span>
                <Badge variant="outline">{filteredVisits.length}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {visitsLoading ? (
                <div className="p-10 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : filteredVisits.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground">
                  <Activity className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="text-sm max-w-md mx-auto">{emptyText}</p>
                </div>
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
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {patientName(p)}
                            </p>
                            <Badge variant="outline" className={cn('text-[10px] capitalize', statusBadge.tone)}>
                              {statusBadge.label}
                            </Badge>
                            {v.procedureType && (
                              <Badge variant="outline" className="text-[10px] border-rose-200 bg-rose-50 text-rose-700">
                                {v.procedureType}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground font-mono">
                            {v.visitNumber} · {p?.patientId || 'PID N/A'}
                            {v.room ? ` · ${v.room}` : ''}
                          </p>
                          {v.chiefComplaint && (
                            <p className="text-xs text-slate-600 italic truncate">
                              "{v.chiefComplaint}"
                            </p>
                          )}
                          {allergies.length > 0 && (
                            <p className="text-[11px] font-medium text-red-600 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              Allergies: {allergies.join(', ')}
                            </p>
                          )}
                          {admission && (
                            <p className="text-[11px] text-emerald-700 font-medium">
                              Ward: {admissionLocation(admission)} · Bed {admission.bedNumber || '—'}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs gap-1"
                            onClick={() => {
                              setRapidVisit(v);
                              setRapidOpen(true);
                            }}
                          >
                            <FlaskConical className="w-3.5 h-3.5 text-amber-600" />
                            Bedside RDT
                          </Button>
                          {canTriage && (
                            <Button
                              size="sm"
                              className="h-8 text-xs bg-teal-700 hover:bg-teal-800 text-white gap-1"
                              onClick={() => {
                                setTriageVisit(v);
                                setTriageOpen(true);
                              }}
                            >
                              <Stethoscope className="w-3.5 h-3.5" />
                              Take Vitals
                            </Button>
                          )}
                          {admission && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs gap-1"
                              onClick={() => navigate(`/nurse/admissions?admissionId=${admission._id}`)}
                            >
                              <Stethoscope className="w-3.5 h-3.5" />
                              Open Chart
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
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

      <RapidTestResultDialog
        visit={rapidVisit}
        open={rapidOpen}
        onOpenChange={setRapidOpen}
      />
    </div>
  );
}
