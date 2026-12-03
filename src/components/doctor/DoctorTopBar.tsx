import { useState, useRef, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { InsuranceStatusBadge } from '@/components/insurance/InsuranceStatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { LIS_LOGO_ALT, LIS_LOGO_URL } from '@/lib/branding';
import {
  UserCheck, Search, Bell, Clock, AlertTriangle, FlaskConical,
  ChevronDown, ChevronLeft, ChevronRight, X, LogOut, LayoutDashboard, ArrowLeftToLine, Menu,
  ClipboardList, FileText, ArrowRight, Activity
} from 'lucide-react';

interface Patient {
  _id: string;
  firstName?: string;
  lastName?: string;
  patientId?: string;
  age?: number;
  gender?: string;
  phone?: string;
}

interface Visit {
  _id: string;
  id?: string;
  visitNumber: string;
  patientId: Patient | any;
  status: string;
  chiefComplaint?: string;
  triagePriority?: string;
  room?: string;
  consultationStartedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface Notification {
  id: string;
  type: 'queue' | 'results' | 'status' | 'admission';
  title: string;
  message: string;
  visitId?: string;
  patientName?: string;
  createdAt: string;
  read: boolean;
}

interface DoctorTopBarProps {
  profile?: { fullName?: string } | null;
  activePatients: Visit[];
  waitingQueue: Visit[];
  resultsReady: Visit[];
  selectedVisitId?: string;
  onSelectVisit: (visit: Visit) => void;
  onAcceptVisit: (visit: Visit) => void;
  onSelectPatient: (patient: Patient) => void;
  onAcceptNext: () => void;
  onOpenDashboard?: () => void;
  onOpenResults?: () => void;
  onOpenAllPatients?: () => void;
  onLogout?: () => void;
  acceptPending?: boolean;
  doctorMode?: boolean;
  onExitDoctorMode?: () => void;
}

const patientDisplayName = (visit?: Visit | null) => {
  const patient = visit?.patientId;
  const name = [patient?.firstName, patient?.lastName].filter(Boolean).join(' ').trim();
  return name || 'Unnamed';
};

const statusTone = (status?: string) => {
  switch (status) {
    case 'in_consultation': return 'bg-info';
    case 'results_ready': return 'bg-success';
    case 'awaiting_lab':
    case 'awaiting_results':
    case 'awaiting_pharmacy':
    case 'awaiting_dispensing':
    case 'awaiting_doctor_review': return 'bg-warning';
    case 'admitted': return 'bg-info';
    default: return 'bg-muted-foreground/50';
  }
};

const statusLabel = (status?: string) => status?.replace(/_/g, ' ') || 'unknown';

function useClickOutside(ref: React.RefObject<HTMLElement>, handler: () => void) {
  useEffect(() => {
    const listener = (e: MouseEvent) => {
      if (!ref.current || ref.current.contains(e.target as Node)) return;
      handler();
    };
    document.addEventListener('mousedown', listener);
    return () => document.removeEventListener('mousedown', listener);
  }, [ref, handler]);
}

export function DoctorTopBar({
  profile,
  activePatients,
  waitingQueue,
  resultsReady,
  selectedVisitId,
  onSelectVisit,
  onAcceptVisit,
  onSelectPatient,
  onAcceptNext,
  onOpenDashboard,
  onOpenResults,
  onOpenAllPatients,
  onLogout,
  acceptPending,
  doctorMode,
  onExitDoctorMode,
}: DoctorTopBarProps) {
  const [queueOpen, setQueueOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<Patient[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const navigate = useNavigate();
  const queueRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const activeStripRef = useRef<HTMLDivElement>(null);

  useClickOutside(queueRef, () => setQueueOpen(false));
  useClickOutside(notifRef, () => setNotifOpen(false));
  useClickOutside(searchRef, () => setSearchFocused(false));
  useClickOutside(mobileMenuRef, () => setMobileMenuOpen(false));

  // Build notifications from dashboard data
  useEffect(() => {
    const next: Notification[] = [];

    if (waitingQueue.length > 0) {
      waitingQueue.forEach((v) => {
        next.push({
          id: `queue-${v._id}`,
          type: 'queue',
          title: 'New patient in queue',
          message: `${patientDisplayName(v)} — ${v.chiefComplaint || 'No complaint'}`,
          visitId: v._id,
          patientName: patientDisplayName(v),
          createdAt: v.triagedAt || v.createdAt,
          read: false,
        });
      });
    }

    if (resultsReady.length > 0) {
      resultsReady.forEach((v) => {
        next.push({
          id: `results-${v._id}`,
          type: 'results',
          title: 'Results ready',
          message: `${patientDisplayName(v)} — ${v.visitNumber}`,
          visitId: v._id,
          patientName: patientDisplayName(v),
          createdAt: v.updatedAt,
          read: false,
        });
      });
    }

    // Status changes among active patients
    activePatients.forEach((v) => {
      if (v.status === 'awaiting_doctor_review') {
        next.push({
          id: `status-${v._id}`,
          type: 'status',
          title: 'Status changed',
          message: `${patientDisplayName(v)} — awaiting doctor review`,
          visitId: v._id,
          patientName: patientDisplayName(v),
          createdAt: v.updatedAt,
          read: false,
        });
      }
    });

    setNotifications((prev) => {
      const previousById = new Map(prev.map((notification) => [notification.id, notification]));
      return next.slice(-50).map((notification) => ({
        ...notification,
        read: previousById.get(notification.id)?.read ?? false,
      }));
    });
  }, [waitingQueue, resultsReady, activePatients]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  // Patient search debounce
  useEffect(() => {
    if (search.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const { patientService } = await import('@/services/patientService');
        const data = await patientService.search(search.trim());
        setSearchResults(Array.isArray(data) ? data : []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearchLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const handleSelectSearchPatient = (patient: Patient) => {
    onSelectPatient(patient);
    setSearch('');
    setSearchResults([]);
    setSearchFocused(false);
  };

  const markRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => n.id === id ? { ...n, read: true } : n));
  };

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  return (
    <div className="fixed top-0 left-0 right-0 z-[60] flex h-14 items-center justify-between gap-3 border-b bg-card px-4 text-foreground">
      {/* Left: menu, logo, title + active encounters strip */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex items-center gap-3 shrink-0">
          <div className="relative" ref={mobileMenuRef}>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
            {mobileMenuOpen && (
              <div className="absolute left-0 top-full z-50 mt-2 w-56 rounded-lg border bg-popover py-1 text-popover-foreground shadow-lg">
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); onOpenDashboard?.(); }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-muted"
                >
                  <LayoutDashboard className="h-4 w-4 text-muted-foreground" /> Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); navigate('/doctor/treatment-plans'); }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-muted"
                >
                  <ClipboardList className="h-4 w-4 text-muted-foreground" /> Treatment plans
                </button>
                <button
                  type="button"
                  onClick={() => { setMobileMenuOpen(false); navigate('/patient/search'); }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-muted"
                >
                  <FileText className="h-4 w-4 text-muted-foreground" /> Patient records
                </button>
                {onOpenAllPatients && (
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); onOpenAllPatients(); }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-foreground hover:bg-muted sm:hidden"
                  >
                    <UserCheck className="h-4 w-4 text-muted-foreground" /> All my patients
                  </button>
                )}
                <div className="my-1 h-px bg-border" />
                <div className="flex items-center gap-2 px-3 py-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted">
                    <span className="text-xs font-medium text-muted-foreground">{profile?.fullName?.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()}</span>
                  </div>
                  <span className="truncate text-sm text-foreground">{profile?.fullName}</span>
                </div>
                {doctorMode && onExitDoctorMode && (
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); onExitDoctorMode(); }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-warning hover:bg-warning/10"
                  >
                    <ArrowLeftToLine className="h-4 w-4" /> Exit doctor mode
                  </button>
                )}
                {onLogout && (
                  <button
                    type="button"
                    onClick={() => { setMobileMenuOpen(false); onLogout(); }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <LogOut className="h-4 w-4" /> Log out
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="hidden h-8 items-center sm:flex">
            <img src={LIS_LOGO_URL} alt={LIS_LOGO_ALT} className="h-7 w-auto object-contain" />
          </div>
          <span className="hidden text-base font-semibold tracking-tight lg:block">Doctor workbench</span>
        </div>

        {/* Active encounters strip (second row, light) */}
        <div className="absolute left-0 right-0 top-14 flex h-12 min-w-0 items-center gap-2 border-b bg-card px-4">
          <div className="flex h-full shrink-0 items-center gap-2 border-r pr-3 text-sm font-medium text-foreground">
            <Activity className="h-4 w-4 text-muted-foreground" />
            <span className="hidden sm:inline">Active encounters</span>
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">{activePatients.length}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="hidden h-8 w-8 shrink-0 text-muted-foreground sm:inline-flex"
            onClick={() => activeStripRef.current?.scrollBy({ left: -380, behavior: 'smooth' })}
            disabled={activePatients.length === 0}
            aria-label="Previous active encounters"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div ref={activeStripRef} className="flex min-w-0 flex-1 snap-x items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {activePatients.map((visit) => {
            const isSelected = visit._id === selectedVisitId;
            const initials = `${visit.patientId?.firstName?.[0] || ''}${visit.patientId?.lastName?.[0] || ''}`.toUpperCase();
            const hasResults = resultsReady.some((r) => r._id === visit._id);
            return (
              <button
                key={visit._id}
                onClick={() => onSelectVisit(visit)}
                className={cn(
                  "flex h-9 w-[180px] min-w-[180px] snap-start items-center gap-2 rounded-md border px-2.5 text-xs shrink-0 transition-colors",
                  isSelected
                    ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary"
                    : "bg-card text-foreground hover:bg-muted"
                )}
                title={`${patientDisplayName(visit)} · ${statusLabel(visit.status)}${visit.room ? ` · ${visit.room}` : ''}`}
              >
                <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                  {initials || '?'}
                  <span className={cn("absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-card", statusTone(visit.status))} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col text-left leading-tight">
                  <span className="truncate font-medium">{patientDisplayName(visit)}</span>
                  <span className="truncate text-muted-foreground">{visit.patientId?.patientId || visit.visitNumber}</span>
                </span>
                {hasResults && <span className="ml-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-success" title="Results ready" />}
              </button>
            );
          })}
          {activePatients.length === 0 && (
            <span className="text-xs text-muted-foreground">No active encounters</span>
          )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="hidden h-8 w-8 shrink-0 text-muted-foreground sm:inline-flex"
            onClick={() => activeStripRef.current?.scrollBy({ left: 380, behavior: 'smooth' })}
            disabled={activePatients.length === 0}
            aria-label="Next active encounters"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Right: queue, notifications, search, accept next, profile */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Queue dropdown */}
        <div className="relative order-4" ref={queueRef}>
          <button
            onClick={() => setQueueOpen((o) => !o)}
            className={cn(
              "relative flex h-9 items-center gap-1.5 rounded-md px-2.5 text-sm transition-colors hover:bg-muted",
              queueOpen && "bg-muted",
              waitingQueue.length > 0 ? "text-foreground" : "text-muted-foreground"
            )}
          >
            <UserCheck className="h-4 w-4 text-muted-foreground" />
            <span className="hidden sm:inline">Queue</span>
            {waitingQueue.length > 0 && (
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-foreground">
                {waitingQueue.length}
              </span>
            )}
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
          </button>

          {queueOpen && (
            <div className="absolute right-0 top-11 z-50 w-80 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg">
              <div className="flex items-center justify-between border-b px-3 py-2">
                <p className="text-sm font-semibold">Waiting queue</p>
                <span className="text-xs text-muted-foreground tabular-nums">{waitingQueue.length} patient{waitingQueue.length !== 1 ? 's' : ''}</span>
              </div>
              <ScrollArea className="max-h-80">
                {waitingQueue.length === 0 ? (
                  <p className="p-4 text-center text-xs text-muted-foreground">No patients waiting</p>
                ) : (
                  <div className="divide-y">
                    {waitingQueue.map((visit) => {
                      const isUrgent = !!visit.triagePriority && (visit.triagePriority.includes('emergency') || visit.triagePriority.includes('urgent'));
                      return (
                        <div key={visit._id} className="p-3 hover:bg-muted/50">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{patientDisplayName(visit)}</p>
                              <p className="truncate text-xs text-muted-foreground">{visit.visitNumber} · {visit.patientId?.patientId || 'N/A'}</p>
                            </div>
                            <Button
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              onClick={() => { onAcceptVisit(visit); setQueueOpen(false); }}
                              disabled={acceptPending}
                            >
                              Accept
                            </Button>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {visit.triagePriority && (
                              <Badge variant={isUrgent ? 'critical' : 'neutral'} className="px-1.5 py-0 capitalize">
                                {statusLabel(visit.triagePriority)}
                              </Badge>
                            )}
                            <span className="max-w-[160px] truncate text-xs text-muted-foreground">{visit.chiefComplaint || 'No complaint'}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </ScrollArea>
            </div>
          )}
        </div>

        {/* Dashboard shortcut */}
        {onOpenDashboard && (
          <button
            type="button"
            onClick={onOpenDashboard}
            className="order-1 hidden h-9 items-center gap-1.5 rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:flex"
            title="Doctor dashboard"
          >
            <LayoutDashboard className="h-4 w-4" />
            Dashboard
          </button>
        )}

        {/* Results shortcut */}
        {onOpenResults && (
          <button
            type="button"
            onClick={onOpenResults}
            disabled={resultsReady.length === 0}
            className={cn(
              "order-2 hidden h-9 items-center gap-1.5 rounded-md px-2.5 text-sm transition-colors sm:flex",
              resultsReady.length > 0 ? "text-foreground hover:bg-muted" : "cursor-default text-muted-foreground/70"
            )}
            title={`${resultsReady.length} results ready`}
          >
            <FlaskConical className="h-4 w-4 text-muted-foreground" />
            Results
            {resultsReady.length > 0 && (
              <Badge variant="success" className="px-1.5 py-0 tabular-nums">
                {resultsReady.length}
              </Badge>
            )}
          </button>
        )}

        {/* Notifications dropdown */}
        <div className="relative order-5" ref={notifRef}>
          <button
            onClick={() => setNotifOpen((o) => !o)}
            className={cn(
              "relative flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              notifOpen && "bg-muted text-foreground"
            )}
            aria-label="Notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-critical ring-2 ring-card" />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 top-11 z-50 w-80 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg">
              <div className="flex items-center justify-between border-b px-3 py-2">
                <p className="text-sm font-semibold">Notifications</p>
                {unreadCount > 0 && (
                  <button onClick={markAllRead} className="text-xs font-medium text-primary hover:underline">Mark all read</button>
                )}
              </div>
              <ScrollArea className="max-h-80">
                {notifications.length === 0 ? (
                  <p className="p-4 text-center text-xs text-muted-foreground">No notifications</p>
                ) : (
                  <div className="divide-y">
                    {notifications.slice().reverse().map((n) => (
                      <button
                        key={n.id}
                        onClick={() => {
                          markRead(n.id);
                          const visit = [...activePatients, ...waitingQueue, ...resultsReady].find((v) => v._id === n.visitId);
                          if (visit) {
                            onSelectVisit(visit);
                            setNotifOpen(false);
                          }
                        }}
                        className={cn(
                          "w-full p-3 text-left transition-colors hover:bg-muted/50",
                          !n.read && "bg-muted/40"
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", n.type === 'results' ? 'bg-success' : n.type === 'queue' ? 'bg-warning' : 'bg-info')} />
                          <div className="min-w-0">
                            <p className={cn("text-sm", n.read ? "font-normal" : "font-medium")}>{n.title}</p>
                            <p className="truncate text-xs text-muted-foreground">{n.message}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                              {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </div>
          )}
        </div>

        {/* Global patient search */}
        <div className="relative order-3 hidden xl:block" ref={searchRef}>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              placeholder="Search any patient…"
              className="h-9 w-48 bg-muted/40 pl-8 pr-2 text-sm lg:w-60"
            />
            {searchLoading && (
              <div className="absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 animate-spin rounded-full border-2 border-muted border-t-primary" />
            )}
          </div>
          {searchFocused && search.trim().length >= 2 && (
            <div className="absolute right-0 top-11 z-50 w-72 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg">
              {searchResults.length === 0 ? (
                <p className="p-3 text-center text-xs text-muted-foreground">{searchLoading ? 'Searching…' : 'No patients found'}</p>
              ) : (
                <ScrollArea className="max-h-72">
                  <div className="divide-y">
                    {searchResults.slice(0, 8).map((p) => {
                      const name = [p.firstName, p.lastName].filter(Boolean).join(' ').trim() || 'Unnamed';
                      return (
                        <button
                          key={p._id}
                          onClick={() => handleSelectSearchPatient(p)}
                          className="w-full p-2.5 text-left hover:bg-muted/50"
                        >
                          <p className="text-sm font-medium">{name}</p>
                          <p className="text-xs text-muted-foreground">{p.patientId || p._id} · {p.age ? `${p.age}y` : ''} {p.gender || ''}</p>
                          <InsuranceStatusBadge insurance={p.insurance} compact className="mt-1 h-5 px-1.5 py-0 text-xs" />
                        </button>
                      );
                    })}
                  </div>
                </ScrollArea>
              )}
            </div>
          )}
        </div>

        {/* Accept next: the one primary action in the bar */}
        <Button
          size="sm"
          className="order-6 h-9 gap-1.5 px-3"
          onClick={onAcceptNext}
          disabled={waitingQueue.length === 0 || acceptPending}
        >
          <span className="hidden sm:inline">Accept next</span>
          <ArrowRight className="h-4 w-4" />
        </Button>

        {/* Desktop profile + logout */}
        <div className="order-7 ml-1 hidden items-center gap-2 border-l pl-3 lg:flex">
          {doctorMode && onExitDoctorMode && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onExitDoctorMode}
              className="h-8 w-8 text-warning hover:bg-warning/10 hover:text-warning"
              title="Exit Doctor Mode"
            >
              <ArrowLeftToLine className="h-4 w-4" />
            </Button>
          )}
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted">
            <span className="text-xs font-medium text-muted-foreground">{profile?.fullName?.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()}</span>
          </div>
          <span className="max-w-28 truncate text-sm text-foreground">{profile?.fullName}</span>
          {onLogout && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onLogout}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              title="Logout"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
