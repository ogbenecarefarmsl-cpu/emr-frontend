import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  Users,
  ClipboardList,
  DollarSign,
  AlertTriangle,
  Stethoscope,
  Pill,
  FlaskConical,
  BedDouble,
  TrendingUp,
  Package,
  Shield,
  BarChart3,
  Printer,
  Settings,
  ArrowRight,
  Loader2,
  Activity,
  UserCog,
  Calendar,
  FileText,
  FileSearch,
  Clock,
  Database,
  Trash2,
  HardDriveDownload,
  Download,
  Play,
  RefreshCw,
  Building2,
  Tags,
  FileCheck,
  ShieldOff,
  UserRound,
  LayoutDashboard,
  Wallet,
  CheckCircle,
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

function fmtBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(2)} MB`;
}

export default function AdminDashboard() {
  const { profile, enterDoctorMode, selectBranch } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [selectedBranchId, setSelectedBranchId] = useState('all');
  const [activeTab, setActiveTab] = useState(() => {
    const tab = searchParams.get('tab');
    return tab && ['overview', 'operations', 'financials', 'admin_system'].includes(tab) ? tab : 'overview';
  });
  const [switchingBranch, setSwitchingBranch] = useState(false);
  const activeBranchId = profile?.branchId ? String(profile.branchId) : '';
  const activeBranchName = (branches_: any[]) =>
    branches_.find((b: any) => String(b._id) === activeBranchId)?.name || 'No branch';

  /** Re-issues the admin's tokens for another branch (POST /auth/select-branch). */
  const handleSwitchActiveBranch = async (branchId: string) => {
    if (!branchId || branchId === activeBranchId) return;
    setSwitchingBranch(true);
    const { error } = await selectBranch(branchId);
    setSwitchingBranch(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success('Active branch switched');
    setSelectedBranchId(branchId);
    queryClient.invalidateQueries();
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

  const { data: recentAuditLogs = [] } = useQuery({
    queryKey: ['audit-logs', 'recent'],
    queryFn: async () => {
      const res = await api.get('/audit/logs', { params: { limit: 5 } });
      return Array.isArray(res.data?.logs) ? res.data.logs : [];
    },
    refetchInterval: 60 * 1000,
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

  const { data: cafMedications = [] } = useQuery({
    queryKey: ['medications', 'admin-caf-catalog'],
    queryFn: async () => {
      try {
        const res = await api.get('/medications');
        return Array.isArray(res.data) ? res.data : [];
      } catch {
        return [];
      }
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

  const { data: weeklyRevenue = [] } = useQuery({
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
  const inv = data?.inventoryAlerts;
  const staff = data?.staffSummary;
  const activeAdmissions = data?.admissionSummary?.activeAdmissions;

  // Derived metrics
  const inProgress = (s?.visitsInQueue || 0) + (s?.visitsInConsultation || 0);
  const awaitingSomething =
    (s?.visitsAwaitingLab || 0) +
    (s?.visitsAwaitingResults || 0) +
    (s?.visitsResultsReady || 0) +
    (s?.visitsAwaitingPharmacy || 0) +
    (s?.visitsAwaitingDispensing || 0) +
    (s?.visitsAwaitingDoctorReview || 0) +
    (s?.visitsAdmitted || 0);

  if (isLoading) {
    return (
      <RoleLayout title="Admin Dashboard" subtitle="Hospital-wide overview" role="admin" userName={profile?.fullName}>
        <div className="flex items-center justify-center py-24">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </RoleLayout>
    );
  }

  return (
    <RoleLayout
      title="Admin Dashboard"
      subtitle={`Hospital-wide overview · ${s?.date || new Date().toLocaleDateString()}`}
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
                  {(dashboardError as any)?.response?.data?.message || (dashboardError as any)?.message || 'The server did not respond.'} The numbers below are not current.
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" className="gap-1" onClick={() => refetchDashboard()} disabled={dashboardFetching}>
              <RefreshCw className={cn('h-3.5 w-3.5', dashboardFetching && 'animate-spin')} />
              Retry
            </Button>
          </div>
        )}

        {/* Branch scope */}
        <div className="flex flex-col gap-3 rounded-lg border bg-card px-4 py-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-foreground">Branch scope</h2>
              <p className="text-xs text-muted-foreground">
                Figures: {selectedBranchId === 'all' ? 'all branches' : 'the selected branch'} · Signed in to {activeBranchName(branches)} (integration jobs, audit and new records use this branch)
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select value={selectedBranchId} onValueChange={setSelectedBranchId}>
              <SelectTrigger className="h-9 w-full text-sm md:w-56" aria-label="Branch for figures">
                <SelectValue placeholder="Choose branch" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Figures: all branches</SelectItem>
                {branches.map((branch: any) => (
                  <SelectItem key={branch._id} value={branch._id}>
                    Figures: {branch.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={activeBranchId} onValueChange={handleSwitchActiveBranch} disabled={switchingBranch || branches.length === 0}>
              <SelectTrigger className="h-9 w-full text-sm md:w-56" aria-label="Switch active branch">
                <SelectValue placeholder={switchingBranch ? 'Switching…' : 'Switch active branch'} />
              </SelectTrigger>
              <SelectContent>
                {branches.map((branch: any) => (
                  <SelectItem key={branch._id} value={String(branch._id)}>
                    Work in: {branch.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <div className="overflow-x-auto border-b">
            <TabsList className="h-auto gap-4 bg-transparent p-0">
              <TabsTrigger
                value="overview"
                className="gap-1.5 rounded-none px-1 pb-2.5 text-sm font-medium data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                <LayoutDashboard className="h-4 w-4" />
                Overview
              </TabsTrigger>
              <TabsTrigger
                value="operations"
                className="gap-1.5 rounded-none px-1 pb-2.5 text-sm font-medium data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                <Activity className="h-4 w-4" />
                Departments
              </TabsTrigger>
              <TabsTrigger
                value="financials"
                className="gap-1.5 rounded-none px-1 pb-2.5 text-sm font-medium data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                <TrendingUp className="h-4 w-4" />
                Financials
              </TabsTrigger>
              <TabsTrigger
                value="admin_system"
                className="gap-1.5 rounded-none px-1 pb-2.5 text-sm font-medium data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none"
              >
                <Settings className="h-4 w-4" />
                System and backups
              </TabsTrigger>
            </TabsList>
          </div>

          {/* ───────── TAB 1: OVERVIEW ───────── */}
          <TabsContent value="overview" className="mt-0 space-y-4">
            <StatGrid className="xl:grid-cols-4">
              <StatTile
                label="Today's revenue"
                value={fmtLe(rev?.totalRevenue || 0)}
                icon={DollarSign}
                hint={`${rev?.transactionCount || 0} transactions`}
              />
              <StatTile label="Visits today" value={s?.totalVisitsToday || 0} icon={Calendar} />
              <StatTile label="New patients" value={s?.newPatientsToday || 0} icon={Users} />
              <StatTile
                label="Active staff accounts"
                value={staff?.totalActiveStaff || 0}
                icon={UserCog}
                hint="Not a rota — manage staff and roles"
                onClick={() => navigate('/admin/users')}
              />
            </StatGrid>

            <Panel title="Patient flow today" description="Select a step to open its list">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                <PipelineStep label="Awaiting payment" value={s?.visitsWaitingPayment || 0} attention="warning" onClick={() => navigate('/admin/orders')} />
                <PipelineStep label="Awaiting vitals" value={s?.visitsAwaitingTriage || 0} onClick={() => navigate('/nurse')} />
                <PipelineStep label="In queue" value={s?.visitsInQueue || 0} onClick={() => navigate('/admin/patients')} />
                <PipelineStep label="In consultation" value={s?.visitsInConsultation || 0} onClick={() => navigate('/admin/patients')} />
                <PipelineStep label="Lab payment due" value={s?.visitsAwaitingLab || 0} attention="warning" onClick={() => navigate('/admin/orders')} />
                <PipelineStep label="At lab" value={s?.visitsAwaitingResults || 0} onClick={() => navigate('/admin/orders')} />
                <PipelineStep label="Results ready" value={s?.visitsResultsReady || 0} attention="info" onClick={() => navigate('/admin/results')} />
                <PipelineStep label="Pharmacy payment due" value={s?.visitsAwaitingPharmacy || 0} attention="warning" onClick={() => navigate('/admin/orders')} />
                <PipelineStep label="Dispensing" value={s?.visitsAwaitingDispensing || 0} onClick={() => navigate('/pharmacy')} />
                <PipelineStep label="Doctor review" value={(s?.visitsAwaitingDoctorReview || 0) + (s?.visitsAdmitted || 0)} onClick={() => navigate('/admin/patients')} />
                <PipelineStep label="Completed" value={s?.visitsCompleted || 0} onClick={() => navigate('/admin/patients')} />
              </div>
            </Panel>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Panel title="Operational alerts" icon={AlertTriangle} flush className="lg:col-span-2">
                <AlertRow
                  label="Integration failures"
                  meta={integrationJobsError ? 'Could not load integration jobs' : `${failedLisCount} LIS · ${failedCafCount} CAF`}
                  count={failedIntegrationJobs.length}
                  severity={failedIntegrationJobs.length > 0 ? 'critical' : 'ok'}
                  cta={failedIntegrationJobs.length > 0 ? 'Retry jobs' : 'Branches & APIs'}
                  onClick={() => (failedIntegrationJobs.length > 0 ? retryIntegrationJobsMutation.mutate() : navigate('/admin/branches'))}
                />
                <AlertRow
                  label="Pharmacy low stock"
                  meta="At or below reorder level (10 units if none set)"
                  count={cafLowStockItems.length}
                  severity={cafLowStockItems.length > 0 ? 'warning' : 'ok'}
                  cta="Stock list"
                  onClick={() => navigate('/pharmacy/inventory')}
                />
                <AlertRow
                  label="Pharmacy out of stock"
                  meta="0 units"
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
                <ListRow title="Consultation" trailing={<span className="text-sm font-semibold tabular-nums">{fmtLe(rev?.consultationRevenue || 0)}</span>} />
                <ListRow title="Laboratory" trailing={<span className="text-sm font-semibold tabular-nums">{fmtLe(rev?.labRevenue || 0)}</span>} />
                <ListRow title="Pharmacy" trailing={<span className="text-sm font-semibold tabular-nums">{fmtLe(rev?.pharmacyRevenue || 0)}</span>} />
                {(rev?.otherRevenue || 0) > 0 && (
                  <ListRow title="Other" trailing={<span className="text-sm font-semibold tabular-nums">{fmtLe(rev?.otherRevenue || 0)}</span>} />
                )}
              </Panel>
            </div>
          </TabsContent>

          {/* ───────── TAB 2: DEPARTMENT OPERATIONS ───────── */}
          <TabsContent value="operations" className="mt-0 space-y-4">
            <StatGrid className="xl:grid-cols-4">
              <StatTile label="Lab tests ordered" value={dept?.labOrdersToday || 0} icon={FlaskConical} />
              <StatTile label="Pharmacy orders" value={dept?.pharmacyOrdersToday || 0} icon={Pill} />
              <StatTile label="Prescriptions" value={dept?.prescriptionsToday || 0} icon={FileText} />
              <StatTile label="Active admissions" value={activeAdmissions ?? 0} icon={BedDouble} hint="Currently admitted, any admission date" />
            </StatGrid>

            <Panel title="Open a workbench">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
                <RoleLink icon={Users} label="Reception" onClick={() => navigate('/reception')} />
                <RoleLink icon={Activity} label="Nursing" onClick={() => navigate('/nurse')} />
                <RoleLink icon={Stethoscope} label="Doctor mode" onClick={handleEnterDoctorMode} />
                <RoleLink icon={FlaskConical} label="LIS orders" onClick={() => navigate('/admin/orders')} />
                <RoleLink icon={Pill} label="Pharmacy" onClick={() => navigate('/pharmacy')} />
                <RoleLink icon={Package} label="Pharmacy stock" onClick={() => navigate('/pharmacy/inventory')} />
                <RoleLink icon={BarChart3} label="Revenue" onClick={() => navigate('/admin/reports')} />
                <RoleLink icon={DollarSign} label="Cash desk" onClick={() => navigate('/admin/reconciliation')} />
              </div>
            </Panel>

            {cafLowStockItems.length > 0 && (
              <Panel
                title="Low-stock medications"
                description="Restock in the CAF tenant"
                count={cafLowStockItems.length}
                flush
                actions={
                  <Button variant="ghost" size="sm" className="gap-1" onClick={() => navigate('/pharmacy/inventory')}>
                    Open stock list <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                }
              >
                {cafLowStockItems.slice(0, 5).map((m: any) => (
                  <ListRow
                    key={m._id || m.name}
                    title={m.name}
                    meta={`SKU ${m.medicationCode || 'CAF'}`}
                    trailing={
                      <>
                        <span className="text-sm font-semibold tabular-nums text-warning">
                          {Number(m.stockQuantity ?? m.quantityAvailable ?? 0)} {m.unit || 'units'}
                        </span>
                        <Badge variant="warning">Low</Badge>
                      </>
                    }
                  />
                ))}
              </Panel>
            )}
          </TabsContent>

          {/* ───────── TAB 3: FINANCIALS & TRENDS ───────── */}
          <TabsContent value="financials" className="mt-0 space-y-4">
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
                  <EmptyState icon={TrendingUp} title="No revenue yet" description="Nothing recorded in the past 7 days." className="py-6" />
                )}
              </Panel>

              <Panel
                title="Accounting"
                icon={Wallet}
                flush
                actions={
                  <Button size="sm" onClick={() => navigate('/admin/reports')}>
                    Financial statement
                  </Button>
                }
              >
                <ListRow
                  title="Daily cash reconciliation"
                  meta="End-of-shift drawer counts and variance"
                  trailing={<ArrowRight className="h-4 w-4 text-muted-foreground" />}
                  onClick={() => navigate('/admin/reconciliation')}
                />
                <ListRow
                  title="Insurance claims"
                  meta="Corporate and private insurance claims"
                  trailing={<ArrowRight className="h-4 w-4 text-muted-foreground" />}
                  onClick={() => navigate('/admin/insurance-claims')}
                />
                <ListRow
                  title="Accounts receivable"
                  meta="Outstanding patient and corporate debts"
                  trailing={<ArrowRight className="h-4 w-4 text-muted-foreground" />}
                  onClick={() => navigate('/reception/accounts-receivable')}
                />
              </Panel>
            </div>
          </TabsContent>

          {/* ───────── TAB 4: SYSTEM ADMIN & MAINTENANCE ───────── */}
          <TabsContent value="admin_system" className="mt-0 space-y-4">
            <Panel title="Administration and setup">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <AdminTool icon={Shield} label="Staff & roles" to="/admin/users" navigate={navigate} />
                <AdminTool icon={Building2} label="Branches & APIs" to="/admin/branches" navigate={navigate} />
                <AdminTool icon={FileCheck} label="Insurance" to="/admin/insurance" navigate={navigate} />
                <AdminTool icon={FileCheck} label="Insurance claims" to="/admin/insurance-claims" navigate={navigate} />
                <AdminTool icon={ShieldOff} label="Block list" to="/admin/insurance-blocks" navigate={navigate} />
                <AdminTool icon={Tags} label="Service pricing" to="/admin/service-pricing" navigate={navigate} />
                <AdminTool icon={UserCog} label="Doctors" to="/admin/doctors" navigate={navigate} />
                <AdminTool icon={BedDouble} label="Rooms & beds" to="/admin/rooms" navigate={navigate} />
                <AdminTool icon={FileText} label="Report templates" to="/admin/report-template" navigate={navigate} />
                <AdminTool icon={Printer} label="Printers" to="/admin/printers" navigate={navigate} />
                <AdminTool icon={ClipboardList} label="Audit logs" to="/admin/audit-logs" navigate={navigate} />
                <AdminTool icon={Settings} label="System settings" to="/admin/settings" navigate={navigate} />
              </div>
            </Panel>

            <Panel
              title="Recent audit activity"
              icon={FileSearch}
              flush
              actions={
                <Button variant="ghost" size="sm" className="gap-1" onClick={() => navigate('/admin/audit-logs')}>
                  All audit logs <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              }
              bodyClassName="max-h-64 overflow-y-auto"
            >
              {recentAuditLogs.length > 0 ? (
                recentAuditLogs.map((log: any) => (
                  <ListRow
                    key={log._id || log.id}
                    leading={<Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
                    title={log.action || log.event}
                    meta={
                      <>
                        {log.userId?.fullName || log.user?.fullName || log.newData?.actorEmail || 'System'} ·{' '}
                        {new Date(log.createdAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {log.details ? ` · ${log.details}` : ''}
                      </>
                    }
                    trailing={
                      log.tableName ? <Badge variant="neutral" className="font-mono">{log.tableName}</Badge> : undefined
                    }
                  />
                ))
              ) : (
                <EmptyState icon={FileSearch} title="No recent activity" description="Audit events will appear here." className="py-6" />
              )}
            </Panel>

            <BackupsCard />

            <DangerZone />
          </TabsContent>
        </Tabs>
      </div>
    </RoleLayout>
  );
}

// ───────── Preserved Backups Component ─────────

function BackupsCard() {
  const qc = useQueryClient();
  const [showAll, setShowAll] = useState(false);
  const { data: status, refetch: refetchStatus } = useQuery({
    queryKey: ['admin', 'backup', 'status'],
    queryFn: () => adminAPI.getBackupStatus(),
    refetchInterval: 60 * 1000,
  });
  const { data: list, refetch: refetchList, isFetching } = useQuery({
    queryKey: ['admin', 'backup', 'list'],
    queryFn: () => adminAPI.listBackups(),
    refetchInterval: 60 * 1000,
  });

  const trigger = useMutation({
    mutationFn: () => adminAPI.triggerBackup(),
    onSuccess: (backup: any) => {
      toast.success(`Backup ${backup.id} created (${fmtBytes(backup.size)}, ${backup.documents} docs)`);
      qc.invalidateQueries({ queryKey: ['admin', 'backup'] });
    },
    onError: (e: any) => {
      toast.error(`Backup failed: ${e?.response?.data?.message || e?.message || 'unknown'}`);
    },
  });

  const del = useMutation({
    mutationFn: (id: string) => adminAPI.deleteBackup(id),
    onSuccess: () => {
      toast.success('Backup deleted');
      qc.invalidateQueries({ queryKey: ['admin', 'backup'] });
    },
    onError: (e: any) => {
      toast.error(`Delete failed: ${e?.response?.data?.message || e?.message || 'unknown'}`);
    },
  });

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const handleDownload = async (id: string, filename?: string) => {
    setDownloadingId(id);
    try {
      await adminAPI.downloadBackup(id, filename);
    } catch (e: any) {
      toast.error(`Download failed: ${e?.response?.status === 404 ? 'backup no longer on server' : e?.message || 'unknown error'}`);
    } finally {
      setDownloadingId(null);
    }
  };

  const backups = list?.backups || [];
  const visible = showAll ? backups : backups.slice(0, 5);

  return (
    <section className="overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <HardDriveDownload className="h-4 w-4 text-muted-foreground" aria-hidden />
            Database backups
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {status?.schedule
              ? `Schedule: ${status.schedule === '0 2 * * *' ? 'daily at 02:00' : `cron ${status.schedule}`} ${status.scheduleTimeZone || 'UTC'}`
              : 'Schedule loading…'}
            {' · '}Server disk is wiped on redeploy — download archives off-box.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1"
            onClick={() => {
              refetchStatus();
              refetchList();
            }}
          >
            <RefreshCw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
            Refresh
          </Button>
          <Button
            size="sm"
            className="h-8 gap-1"
            disabled={trigger.isPending || status?.isRunning}
            onClick={() => trigger.mutate()}
          >
            {trigger.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            Run backup now
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 border-b p-4 text-sm md:grid-cols-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Last backup</p>
          <p className="mt-1 font-medium text-foreground tabular-nums">
            {status?.lastBackupAt
              ? new Date(status.lastBackupAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
              : 'Never'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Next scheduled</p>
          <p className="mt-1 font-medium text-foreground tabular-nums">
            {status?.nextScheduledAt
              ? new Date(status.nextScheduledAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
              : '—'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Total archives</p>
          <p className="mt-1 font-medium text-foreground tabular-nums">{status?.totalBackups ?? 0}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Total size</p>
          <p className="mt-1 font-medium text-foreground tabular-nums">{fmtBytes(status?.totalSizeBytes || 0)}</p>
        </div>
      </div>

      <div className="max-h-64 divide-y overflow-y-auto">
        {visible.length === 0 ? (
          <EmptyState
            icon={Database}
            title="No backups yet"
            description="Select Run backup now to take a snapshot."
            className="py-6"
          />
        ) : (
          visible.map((b) => (
            <div key={b.id} className="flex items-center gap-3 px-4 py-2.5">
              <Database className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{b.filename}</p>
                <p className="truncate text-xs text-muted-foreground tabular-nums">
                  {new Date(b.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                  {' · '}
                  {fmtBytes(b.size)}
                  {b.documents > 0 ? ` · ${b.documents} docs` : ''}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 gap-1 px-2 text-primary"
                disabled={downloadingId === b.id}
                onClick={() => handleDownload(b.id, b.filename)}
              >
                {downloadingId === b.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                Download
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 gap-1 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => {
                  if (window.confirm(`Delete backup ${b.id}? This cannot be undone.`)) {
                    del.mutate(b.id);
                  }
                }}
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </Button>
            </div>
          ))
        )}
      </div>

      {backups.length > 5 && (
        <div className="border-t px-4 py-2 text-center">
          <Button variant="ghost" size="sm" className="h-8" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Show fewer' : `Show all ${backups.length} backups`}
          </Button>
        </div>
      )}
    </section>
  );
}

// ───────── Preserved Danger Zone Component ─────────

function DangerZone() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ deleted: Record<string, number>; preserved: string[]; timestamp: string } | null>(null);

  const { data: preview, isLoading: previewLoading } = useQuery({
    queryKey: ['admin', 'clear-test-data', 'preview'],
    queryFn: () => adminAPI.clearTestDataPreview(),
    enabled: open,
    staleTime: 30_000,
  });

  const clearMutation = useMutation({
    mutationFn: () => adminAPI.clearTestData('DISABLED'),
    onSuccess: (data) => {
      setResult(data);
      toast.success(`Cleared ${Object.values(data.deleted as Record<string, number>).reduce((s: number, n: number) => s + n, 0)} records`);
      queryClient.invalidateQueries();
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Failed to clear test data');
    },
  });

  const totalToDelete = preview ? Object.values(preview).reduce((s, n) => s + (n as number), 0) : 0;
  const canSubmit = false;

  const reset = () => {
    setOpen(false);
    setResult(null);
  };

  return (
    <section className="overflow-hidden rounded-lg border border-destructive/30 bg-card">
      <div className="flex items-center justify-between gap-3 border-b border-destructive/20 px-4 py-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <AlertTriangle className="h-4 w-4" aria-hidden />
            Danger zone
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Destructive operations safeguard policy</p>
        </div>
        <Badge variant="neutral">Bulk delete disabled</Badge>
      </div>
      <div className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
        <div className="flex-1">
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Database className="h-4 w-4 text-muted-foreground" aria-hidden />
            Clear transactional test data
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Bulk deletion is disabled per AGENTS.md policy. Use this preview to audit transactional records.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          <Database className="w-4 h-4 mr-1.5" />
          Preview data counts
        </Button>
      </div>

      <Dialog open={open} onOpenChange={(v) => { if (!v) reset(); else setOpen(true); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="w-5 h-5" />
              Clear all test data disabled
            </DialogTitle>
            <DialogDescription>
              Broad transactional data deletion is disabled. Review counts here, then use a targeted cleanup workflow.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 p-3 text-xs text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <div>
              <p className="font-semibold">Cleanup policy:</p>
              <ol className="list-decimal pl-4 mt-1 space-y-0.5">
                <li>List the exact record IDs to remove.</li>
                <li>Confirm each affected category.</li>
                <li>Run only targeted deletion after approval.</li>
              </ol>
            </div>
          </div>

          {result ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-status-normal/30 bg-status-normal/10 p-4">
                <p className="font-semibold text-status-normal">Cleared successfully at {new Date(result.timestamp).toLocaleString()}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {Object.values(result.deleted).reduce((s, n) => s + n, 0)} records removed across {Object.keys(result.deleted).length} collections.
                </p>
              </div>
              <div className="rounded-lg border p-3 max-h-72 overflow-y-auto">
                <p className="mb-2 text-xs font-medium text-muted-foreground">Deleted counts</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  {Object.entries(result.deleted).map(([k, v]) => (
                    <div key={k} className="flex justify-between border-b border-dashed py-1">
                      <span className="capitalize text-muted-foreground">{k.replace(/([A-Z])/g, ' $1')}</span>
                      <span className="font-mono font-semibold">{v}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border p-3">
                <p className="mb-2 text-xs font-medium text-muted-foreground">Preserved reference data</p>
                <ul className="text-xs text-muted-foreground grid grid-cols-2 gap-1">
                  {result.preserved.map((p) => (<li key={p}>• {p}</li>))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border p-3 max-h-72 overflow-y-auto">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  {previewLoading ? 'Counting records...' : `${totalToDelete.toLocaleString()} transactional records found`}
                </p>
                {preview && (
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    {Object.entries(preview)
                      .filter(([, v]) => (v as number) > 0)
                      .sort(([, a], [, b]) => (b as number) - (a as number))
                      .map(([k, v]) => (
                        <div key={k} className="flex justify-between border-b border-dashed py-1">
                          <span className="capitalize text-muted-foreground">{k.replace(/([A-Z])/g, ' $1')}</span>
                          <span className="font-mono font-semibold">{(v as number).toLocaleString()}</span>
                        </div>
                      ))}
                    {totalToDelete === 0 && (
                      <p className="text-xs text-muted-foreground col-span-2 py-2">No transactional data found.</p>
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                <p className="text-xs text-muted-foreground mb-1">Preserved:</p>
                <p className="text-xs">
                  users, branches, medications, rooms, doctor profiles, LIS catalog, machines, suppliers, report templates.
                </p>
              </div>

              <div className="rounded-lg border border-muted bg-muted/30 p-3">
                <p className="text-xs font-medium">Bulk clear is disabled.</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Create a targeted cleanup with explicit IDs instead of deleting whole collections.
                </p>
              </div>
            </div>
          )}

          <DialogFooter>
            {result ? (
              <Button onClick={reset}>Close</Button>
            ) : (
              <>
                <Button variant="outline" onClick={reset}>Cancel</Button>
                <Button
                  variant="destructive"
                  disabled={!canSubmit}
                  onClick={() => clearMutation.mutate()}
                >
                  {clearMutation.isPending ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4 mr-2" />
                  )}
                  Bulk clear disabled
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

// ───────── Small inline components ─────────

/** One step of the patient-flow strip. Neutral unless its count needs attention. */
function PipelineStep({
  label, value, attention, onClick,
}: { label: string; value: number; attention?: Tone; onClick: () => void }) {
  const tone: Tone = attention && value > 0 ? attention : 'default';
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

function AdminTool({
  icon: Icon, label, to, navigate,
}: { icon: LucideIcon; label: string; to: string; navigate: (to: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => navigate(to)}
      className="flex flex-col items-center justify-center gap-2 rounded-md border bg-card px-2 py-3 text-center transition-colors hover:border-foreground/20 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
      <span className="text-sm font-medium leading-tight text-foreground">{label}</span>
    </button>
  );
}
