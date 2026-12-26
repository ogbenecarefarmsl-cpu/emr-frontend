import { useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useRealtimeOrders } from '@/hooks/useRealtimeOrders';
import { useRealtimeResults } from '@/hooks/useRealtimeResults';
import { useRealtimePatients } from '@/hooks/useRealtimePatients';
import { useAllBranches } from '@/hooks/useBranch';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api, { adminAPI } from '@/services/api';
import { StatTile, StatGrid, Panel, ListRow, EmptyState, type Tone } from '@/components/dashboard/DashboardKit';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import {
  Users,
  DollarSign,
  AlertTriangle,
  Stethoscope,
  Pill,
  FlaskConical,
  BedDouble,
  TrendingUp,
  Package,
  ArrowRight,
  Loader2,
  Activity,
  Calendar,
  FileText,
  RefreshCw,
  Building2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';

// Admin dashboard data from /admin/dashboard
type AdminDashboardData = {
  todayStats: {
    date: string;
    totalPatients: number;
    newPatientsToday: number;
    totalVisitsToday: number;
    visitsWaitingPayment: number;
    visitsAwaitingTriage: number;
    visitsInQueue: number;
    visitsInConsultation: number;
    visitsAwaitingLab: number;
    visitsAwaitingPharmacy: number;
    visitsAwaitingDispensing: number;
    visitsAwaitingResults: number;
    visitsResultsReady: number;
    visitsAwaitingDoctorReview: number;
    visitsAdmitted: number;
    visitsCompleted: number;
    visitsCancelled: number;
  };
  revenueBreakdown: {
    totalRevenue: number;
    consultationRevenue: number;
    labRevenue: number;
    pharmacyRevenue: number;
    prescriptionRevenue?: number;
    otherRevenue: number;
    transactionCount: number;
  };
  departmentActivity: {
    labOrdersToday: number;
    pharmacyOrdersToday: number;
    prescriptionsToday: number;
  };
  inventoryAlerts: {
    lowStockCount: number;
    expiredCount: number;
    lowStockItems: any[];
    expiredItems: any[];
  };
  admissionSummary?: {
    activeAdmissions: number;
  };
  staffSummary: {
    totalActiveStaff: number;
  };
};

function fmtLe(n: number) {
  return `Le ${Number(n || 0).toLocaleString()}`;
}

export default function AdminDashboard() {
  const { profile, enterDoctorMode, selectBranch } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [allBranches, setAllBranches] = useState(false);
  const [switchingBranch, setSwitchingBranch] = useState(false);
  const activeBranchId = profile?.branchId ? String(profile.branchId) : '';
  // Figures follow the branch the admin is working in, unless they ask for all branches.
  const selectedBranchId = allBranches || !activeBranchId ? 'all' : activeBranchId;
  const activeBranchName = (branches_: any[]) =>
    branches_.find((b: any) => String(b._id) === activeBranchId)?.name || 'No branch';

  /** One control: "all" widens the figures; a branch also becomes the one the admin works in. */
  const handleBranchChange = async (value: string) => {
    if (value === 'all') {
      setAllBranches(true);
      return;
    }
    if (value !== activeBranchId) {
      setSwitchingBranch(true);
      const { error } = await selectBranch(value);
      setSwitchingBranch(false);
      if (error) {
        toast.error(error);
        return;
      }
      toast.success('Branch switched');
      queryClient.invalidateQueries();
    }
    setAllBranches(false);
  };
  const { data: branches = [] } = useAllBranches();

  useRealtimeOrders();
  useRealtimeResults();
  useRealtimePatients();

  const handleEnterDoctorMode = async () => {
    const branchId = profile?.branchId;
    if (!branchId) {
      toast.error('Please select a branch first');
      return;
    }
    const { error } = await enterDoctorMode(branchId);
    if (error) {
      toast.error(typeof error === 'string' ? error : 'Failed to enter doctor mode');
      return;
    }
    toast.success('Entered doctor mode');
    navigate('/doctor');
  };

  const { data, isLoading, isError, error: dashboardError, refetch: refetchDashboard, isFetching: dashboardFetching } = useQuery<AdminDashboardData>({
    queryKey: ['admin', 'dashboard', selectedBranchId],
    queryFn: () => adminAPI.getDashboard(undefined, selectedBranchId),
    refetchInterval: 30 * 1000,
    staleTime: 15 * 1000,
  });

  // Integration jobs are scoped server-side to the admin's active branch.
  const { data: failedIntegrationJobs = [], refetch: refetchFailedJobs, isError: integrationJobsError } = useQuery({
    queryKey: ['admin', 'integration-jobs', 'failed', activeBranchId],
    queryFn: async () => {
      const res = await api.get('/admin/integration-jobs', { params: { status: 'failed', limit: 50 } });
      return Array.isArray(res.data) ? res.data : [];
    },
    refetchInterval: 45 * 1000,
  });

  const { data: cafMedications = [], isError: stockError } = useQuery({
    queryKey: ['medications', 'admin-caf-catalog', activeBranchId],
    queryFn: async () => {
      const res = await api.get('/medications');
      return Array.isArray(res.data) ? res.data : [];
    },
    staleTime: 60 * 1000,
  });

  const failedLisCount = failedIntegrationJobs.filter((j: any) => String(j.type || '').toLowerCase().includes('lis')).length;
  const failedCafCount = failedIntegrationJobs.filter((j: any) => String(j.type || '').toLowerCase().includes('caf')).length;

  const cafLowStockItems = cafMedications.filter((m: any) => {
    const stock = Number(m.stockQuantity ?? m.quantityAvailable ?? m.stock ?? 0);
    const threshold = typeof m.reorderLevel === 'number' && m.reorderLevel > 0 ? m.reorderLevel : 10;
    return stock > 0 && stock <= threshold;
  });
  const cafOutOfStockCount = cafMedications.filter((m: any) => Number(m.stockQuantity ?? m.quantityAvailable ?? m.stock ?? 0) <= 0).length;

  const retryIntegrationJobsMutation = useMutation({
    mutationFn: async () => {
      let queued = 0;
      const failures: string[] = [];
      if (failedLisCount > 0) {
        try {
          await api.post('/orders/retry-failed-lis-sync');
        } catch (err: any) {
          failures.push(`LIS resync: ${err?.response?.data?.message || err?.message || 'failed'}`);
        }
      }
      const jobs = failedIntegrationJobs.slice(0, 15);
      for (const job of jobs) {
        if (!job._id) continue;
        try {
          await api.post(`/admin/integration-jobs/${job._id}/retry`);
          queued += 1;
        } catch (err: any) {
          failures.push(`${job.type || 'job'} ${String(job._id).slice(-6)}: ${err?.response?.data?.message || err?.message || 'failed'}`);
        }
      }
      return { queued, failures, remaining: Math.max(0, failedIntegrationJobs.length - jobs.length) };
    },
    onSuccess: ({ queued, failures, remaining }) => {
      if (failures.length === 0) {
        toast.success(`Queued ${queued} job${queued === 1 ? '' : 's'} for retry${remaining ? ` (${remaining} more still failed)` : ''}`);
      } else {
        toast.error(`${failures.length} retr${failures.length === 1 ? 'y' : 'ies'} failed, ${queued} queued`, {
          description: failures.slice(0, 3).join(' · '),
          duration: 10000,
        });
      }
      refetchFailedJobs();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Failed to retry integration jobs');
    },
  });

  const { data: weeklyRevenue = [], isError: weeklyRevenueError } = useQuery({
    queryKey: ['revenue', 'weekly', selectedBranchId],
    queryFn: async () => {
      const end = new Date();
      const start = new Date(end);
      start.setDate(start.getDate() - 6);
      const res = await api.get('/orders/stats/daily-income', {
        params: {
          startDate: start.toISOString().slice(0, 10),
          endDate: end.toISOString().slice(0, 10),
          ...(selectedBranchId === 'all' ? {} : { branchId: selectedBranchId }),
        },
      });
      return res.data || [];
    },
    refetchInterval: 5 * 60 * 1000,
  });

  const s = data?.todayStats;
  const rev = data?.revenueBreakdown;
  const dept = data?.departmentActivity;
  const activeAdmissions = data?.admissionSummary?.activeAdmissions;

  // Derived metrics
  const inProgress = (s?.visitsInQueue || 0) + (s?.visitsInConsultation || 0);

  if (isLoading) {
    return (
      <RoleLayout title="Dashboard" subtitle="Today at a glance" role="admin" userName={profile?.fullName}>
        <div className="flex items-center justify-center py-24">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </RoleLayout>
    );
  }

  return (
    <RoleLayout
      title="Dashboard"
      subtitle={`Today at a glance · ${s?.date || new Date().toLocaleDateString()}`}
      role="admin"
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        {isError && (
          <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
              <div>
                <p className="font-semibold text-destructive">Dashboard figures could not be loaded</p>
                <p className="text-xs text-muted-foreground">
                  {(dashboardError as any)?.response?.data?.message || (dashboardError as any)?.message || 'The server did not respond.'}{data ? ' The numbers below are not current.' : ''}
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" className="gap-1" onClick={() => refetchDashboard()} disabled={dashboardFetching}>
              <RefreshCw className={cn('h-3.5 w-3.5', dashboardFetching && 'animate-spin')} />
              Retry
            </Button>
          </div>
        )}

        {/* Branch */}
        <div className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <p className="text-sm text-muted-foreground">
              {allBranches
                ? `Showing figures for all branches. New records still go to ${activeBranchName(branches)}.`
                : 'Figures and new records use this branch.'}
            </p>
          </div>
          <Select value={selectedBranchId} onValueChange={handleBranchChange} disabled={switchingBranch || branches.length === 0}>
            <SelectTrigger className="h-10 w-full text-sm sm:w-72" aria-label="Branch">
              <SelectValue placeholder={switchingBranch ? 'Switching…' : 'Choose branch'} />
            </SelectTrigger>
            <SelectContent>
              {branches.map((branch: any) => (
                <SelectItem key={branch._id} value={String(branch._id)}>{branch.name}</SelectItem>
              ))}
              <SelectItem value="all">All branches (figures only)</SelectItem>
            </SelectContent>
          </Select>
        </div>

            <StatGrid className="xl:grid-cols-3">
              <StatTile
                label="Today's revenue"
                value={data ? fmtLe(rev?.totalRevenue || 0) : '—'}
                icon={DollarSign}
                hint={data ? `${rev?.transactionCount || 0} transactions` : undefined}
              />
              <StatTile label="Visits today" value={data ? s?.totalVisitsToday || 0 : '—'} icon={Calendar} />
              <StatTile label="New patients" value={data ? s?.newPatientsToday || 0 : '—'} icon={Users} />
              <StatTile label="Lab orders" value={data ? dept?.labOrdersToday || 0 : '—'} icon={FlaskConical} />
              <StatTile label="Prescriptions" value={data ? dept?.prescriptionsToday || 0 : '—'} icon={FileText} />
              <StatTile label="Patients on the ward" value={data ? activeAdmissions ?? 0 : '—'} icon={BedDouble} hint="Any admission date" />
            </StatGrid>

            <Panel title="Patient flow today" description="Select a step to open its list">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                <PipelineStep label="Awaiting payment" value={data ? s?.visitsWaitingPayment || 0 : '—'} attention="warning" onClick={() => navigate('/admin/orders')} />
                <PipelineStep label="Awaiting vitals" value={data ? s?.visitsAwaitingTriage || 0 : '—'} onClick={() => navigate('/nurse')} />
                <PipelineStep label="In queue" value={data ? s?.visitsInQueue || 0 : '—'} onClick={() => navigate('/admin/patients')} />
                <PipelineStep label="In consultation" value={data ? s?.visitsInConsultation || 0 : '—'} onClick={() => navigate('/admin/patients')} />
                <PipelineStep label="Lab payment due" value={data ? s?.visitsAwaitingLab || 0 : '—'} attention="warning" onClick={() => navigate('/admin/orders')} />
                <PipelineStep label="At lab" value={data ? s?.visitsAwaitingResults || 0 : '—'} onClick={() => navigate('/admin/orders')} />
                <PipelineStep label="Results ready" value={data ? s?.visitsResultsReady || 0 : '—'} attention="info" onClick={() => navigate('/admin/results')} />
                <PipelineStep label="Pharmacy payment due" value={data ? s?.visitsAwaitingPharmacy || 0 : '—'} attention="warning" onClick={() => navigate('/admin/orders')} />
                <PipelineStep label="Dispensing" value={data ? s?.visitsAwaitingDispensing || 0 : '—'} onClick={() => navigate('/pharmacy')} />
                <PipelineStep label="Doctor review" value={data ? (s?.visitsAwaitingDoctorReview || 0) + (s?.visitsAdmitted || 0) : '—'} onClick={() => navigate('/admin/patients')} />
                <PipelineStep label="Completed" value={data ? s?.visitsCompleted || 0 : '—'} onClick={() => navigate('/admin/patients')} />
              </div>
            </Panel>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Panel title="Operational alerts" icon={AlertTriangle} flush className="lg:col-span-2">
                <AlertRow
                  label="Lab and pharmacy sync failures"
                  meta={integrationJobsError ? 'Could not load sync jobs' : `${failedLisCount} lab · ${failedCafCount} pharmacy`}
                  count={failedIntegrationJobs.length}
                  severity={failedIntegrationJobs.length > 0 ? 'critical' : 'ok'}
                  cta={failedIntegrationJobs.length > 0 ? 'Retry' : 'Connections'}
                  onClick={() => (failedIntegrationJobs.length > 0 ? retryIntegrationJobsMutation.mutate() : navigate('/admin/branches'))}
                />
                <AlertRow
                  label="Pharmacy low stock"
                  meta={stockError ? 'Could not load pharmacy stock' : 'At or below reorder level (10 units if none set)'}
                  count={cafLowStockItems.length}
                  severity={cafLowStockItems.length > 0 ? 'warning' : 'ok'}
                  cta="Stock list"
                  onClick={() => navigate('/pharmacy/inventory')}
                />
                <AlertRow
                  label="Pharmacy out of stock"
                  meta={stockError ? 'Could not load pharmacy stock' : '0 units'}
                  count={cafOutOfStockCount}
                  severity={cafOutOfStockCount > 0 ? 'critical' : 'ok'}
                  cta="Stock list"
                  onClick={() => navigate('/pharmacy/inventory')}
                />
                <AlertRow
                  label="Cancelled visits today"
                  count={s?.visitsCancelled || 0}
                  severity={s?.visitsCancelled ? 'warning' : 'ok'}
                  cta="View report"
                  onClick={() => navigate('/admin/daily-report')}
                />
                <AlertRow
                  label="In consultation or queue"
                  count={inProgress}
                  severity="info"
                  cta="View queue"
                  onClick={() => navigate('/admin/patients')}
                />
              </Panel>

              <Panel title="Revenue by department" flush>
                <ListRow title="Consultation" trailing={<span className="text-sm font-semibold tabular-nums">{data ? fmtLe(rev?.consultationRevenue || 0) : '—'}</span>} />
                <ListRow title="Laboratory" trailing={<span className="text-sm font-semibold tabular-nums">{data ? fmtLe(rev?.labRevenue || 0) : '—'}</span>} />
                <ListRow title="Pharmacy" trailing={<span className="text-sm font-semibold tabular-nums">{data ? fmtLe(rev?.pharmacyRevenue || 0) : '—'}</span>} />
                {(rev?.otherRevenue || 0) > 0 && (
                  <ListRow title="Other" trailing={<span className="text-sm font-semibold tabular-nums">{data ? fmtLe(rev?.otherRevenue || 0) : '—'}</span>} />
                )}
              </Panel>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Panel
                title="Revenue, last 7 days"
                actions={
                  <Button variant="ghost" size="sm" className="gap-1" onClick={() => navigate('/admin/reports')}>
                    Full report <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                }
              >
                {Array.isArray(weeklyRevenue) && weeklyRevenue.length > 0 ? (
                  <div className="space-y-3">
                    {weeklyRevenue.slice(-7).map((day: any, i: number) => {
                      const maxRev = Math.max(
                        ...weeklyRevenue.map(
                          (d: any) => d.totalIncome || d.totalAmount || d.total || d.revenue || 0,
                        ),
                      );
                      const dayRev = day.totalIncome || day.totalAmount || day.total || day.revenue || 0;
                      const pct = maxRev > 0 ? (dayRev / maxRev) * 100 : 0;
                      return (
                        <div key={i} className="flex items-center gap-3">
                          <span className="w-12 shrink-0 text-xs text-muted-foreground">
                            {day.date ? new Date(day.date).toLocaleDateString([], { weekday: 'short' }) : 'Today'}
                          </span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary/70 transition-all"
                              style={{ width: `${Math.max(pct, 2)}%` }}
                            />
                          </div>
                          <span className="w-24 shrink-0 text-right text-sm font-medium tabular-nums">
                            Le {dayRev.toLocaleString()}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyState icon={TrendingUp} title={weeklyRevenueError ? 'Revenue could not be loaded' : 'No revenue yet'} description={weeklyRevenueError ? 'Check the connection and refresh the page.' : 'Nothing recorded in the past 7 days.'} className="py-6" />
                )}
              </Panel>

              <Panel title="Open a workbench">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <RoleLink icon={Users} label="Reception" onClick={() => navigate('/reception')} />
                  <RoleLink icon={Activity} label="Nursing" onClick={() => navigate('/nurse')} />
                  <RoleLink icon={Stethoscope} label="Doctor mode" onClick={handleEnterDoctorMode} />
                  <RoleLink icon={Pill} label="Pharmacy" onClick={() => navigate('/pharmacy')} />
                  <RoleLink icon={Package} label="Pharmacy stock" onClick={() => navigate('/pharmacy/inventory')} />
                  <RoleLink icon={Wallet} label="Patients who owe" onClick={() => navigate('/reception/accounts-receivable')} />
                </div>
              </Panel>
            </div>
      </div>
    </RoleLayout>
  );
}

// ───────── Small inline components ─────────

/** One step of the patient-flow strip. Neutral unless its count needs attention. */
function PipelineStep({
  label, value, attention, onClick,
}: { label: string; value: number | string; attention?: Tone; onClick: () => void }) {
  const tone: Tone = attention && Number(value) > 0 ? attention : 'default';
  const toneText: Record<Tone, string> = {
    default: 'text-foreground',
    success: 'text-success',
    warning: 'text-warning',
    critical: 'text-critical',
    info: 'text-info',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex min-h-[4.25rem] flex-col justify-between rounded-md border bg-card px-3 py-2 text-left transition-colors',
        'hover:border-foreground/20 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        tone === 'warning' && 'border-warning/30',
        tone === 'critical' && 'border-critical/30',
        tone === 'info' && 'border-info/30',
      )}
    >
      <span className="text-xs leading-snug text-muted-foreground">{label}</span>
      <span className={cn('mt-1 text-lg font-semibold leading-tight tabular-nums', toneText[tone])}>{value}</span>
    </button>
  );
}

function AlertRow({
  label, meta, count, severity, cta, onClick,
}: {
  label: string;
  meta?: string;
  count: number;
  severity: 'ok' | 'info' | 'warning' | 'critical';
  cta: string;
  onClick: () => void;
}) {
  // A zero count is never coloured.
  const effective = count > 0 ? severity : 'ok';
  const badgeVariant = effective === 'ok' ? 'neutral' : effective;
  const rowTone: Tone = effective === 'critical' || effective === 'warning' ? effective : 'default';
  return (
    <ListRow
      title={label}
      meta={meta}
      tone={rowTone}
      trailing={
        <>
          <Badge variant={badgeVariant} className="tabular-nums">{count}</Badge>
          <Button variant="ghost" size="sm" className="h-8 gap-1" onClick={onClick}>
            {cta} <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </>
      }
    />
  );
}

function RoleLink({
  icon: Icon, label, onClick,
}: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-2 rounded-md border bg-card px-2 py-3 text-center transition-colors hover:border-foreground/20 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon className="h-5 w-5 text-muted-foreground" aria-hidden />
      <span className="text-sm font-medium leading-tight text-foreground">{label}</span>
    </button>
  );
}
