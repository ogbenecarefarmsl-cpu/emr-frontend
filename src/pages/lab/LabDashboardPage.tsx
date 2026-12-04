import { useState, useMemo, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { usePendingCollectionOrders, useProcessingOrders, useTodayOrders, useCollectOrder } from '@/hooks/useOrders';
import { useCriticalResults, usePendingVerificationResults, useVerifyResult } from '@/hooks/useResults';
import { useCreateSample } from '@/hooks/useSamples';
import { useMachines } from '@/hooks/useMachines';
import { useRealtimeOrders } from '@/hooks/useRealtimeOrders';
import { useRealtimeResults } from '@/hooks/useRealtimeResults';
import { useRealtimePatients } from '@/hooks/useRealtimePatients';
import api, { visitsAPI } from '@/services/api';

// UI Components
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MachineStatusCard } from '@/components/dashboard/MachineStatusCard';
import { StatTile, StatGrid, Panel, ListRow, EmptyState, StatusDot, type Tone } from '@/components/dashboard/DashboardKit';
import { LiveConnectionMonitor } from '@/components/machines/LiveConnectionMonitor';
import { SendToAnalyzerDialog } from '@/components/machines/SendToAnalyzerDialog';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  getPatient,
  getOrderId,
  getPatientName,
  getOrderPriority,
  getGroupedTestsByPanel,
  getOrderNumber,
  getOrderTests,
} from '@/utils/orderHelpers';

// Icons
import {
  TestTube,
  FileText,
  FlaskConical,
  AlertTriangle,
  CheckCircle,
  Cpu,
  Loader2,
  ArrowRight,
  Search,
  ClipboardCheck,
  Clock,
  Timer,
  AlertCircle,
  Send,
  Printer,
  RefreshCw,
  CheckCheck,
  Check,
} from 'lucide-react';

export default function LabDashboardPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Realtime events
  useRealtimeOrders();
  useRealtimeResults();
  useRealtimePatients();

  // Queries
  const { data: pendingOrders = [], isLoading: pendingLoading, refetch: refetchPending } = usePendingCollectionOrders();
  const { data: processingOrders = [], isLoading: processingLoading, refetch: refetchProcessing } = useProcessingOrders();
  const { data: todayOrders = [], refetch: refetchToday } = useTodayOrders();
  const { data: criticalResults = [], refetch: refetchCritical } = useCriticalResults();
  const { data: pendingVerification = [], refetch: refetchVerification } = usePendingVerificationResults();
  const { data: machines = [] } = useMachines();

  const { data: qcResults = [] } = useQuery({
    queryKey: ['qc', 'recent-failures'],
    queryFn: async () => {
      const res = await api.get('/qc-results?status=fail&limit=5');
      return res.data || [];
    },
    refetchInterval: 5 * 60 * 1000,
  });

  // Mutations
  const collectOrder = useCollectOrder();
  const createSample = useCreateSample();
  const verifyResult = useVerifyResult();

  // State
  const [activeTab, setActiveTab] = useState<string>('collection');
  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'stat' | 'urgent' | 'routine'>('all');

  // Sample collection dialog state
  const [collectModalOpen, setCollectModalOpen] = useState(false);
  const [orderToCollect, setOrderToCollect] = useState<any>(null);
  const [sampleType, setSampleType] = useState('blood_edta');
  const [sampleNotes, setSampleNotes] = useState('');
  const [collectedResult, setCollectedResult] = useState<{ sampleId: string; barcode: string } | null>(null);

  // Analyzer dispatch dialog state
  const [analyzerDialogOpen, setAnalyzerDialogOpen] = useState(false);
  const [analyzerOrder, setAnalyzerOrder] = useState<{ id: string; number: string; tests: string[] } | null>(null);

  // Verifying state
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [isBulkVerifying, setIsBulkVerifying] = useState(false);

  // Computed metrics
  const completedToday = useMemo(() => {
    return Array.isArray(todayOrders) ? todayOrders.filter(o => o.status === 'completed').length : 0;
  }, [todayOrders]);

  const onlineMachines = useMemo(() => {
    return Array.isArray(machines) ? machines.filter(m => m.status === 'online' || m.status === 'processing').length : 0;
  }, [machines]);

  const avgTurnaround = useMemo(() => {
    if (!Array.isArray(todayOrders)) return null;
    const completed = todayOrders.filter(o => o.status === 'completed' && o.completedAt && o.createdAt);
    if (completed.length === 0) return null;
    const totalMinutes = completed.reduce((sum: number, o: any) => {
      const start = new Date(o.createdAt).getTime();
      const end = new Date(o.completedAt).getTime();
      return sum + (end - start) / (1000 * 60);
    }, 0);
    return Math.round(totalMinutes / completed.length);
  }, [todayOrders]);

  // STAT count
  const statCount = useMemo(() => {
    const pStat = (pendingOrders || []).filter(o => o.priority === 'stat').length;
    const prStat = (processingOrders || []).filter(o => o.priority === 'stat').length;
    return pStat + prStat;
  }, [pendingOrders, processingOrders]);

  // Filtered collections
  const filteredCollectionOrders = useMemo(() => {
    return (pendingOrders || []).filter((o: any) => {
      const pName = getPatientName(o)?.toLowerCase() || '';
      const oNum = o.orderNumber?.toLowerCase() || '';
      const q = searchTerm.toLowerCase();
      const matchesSearch = !searchTerm || pName.includes(q) || oNum.includes(q);
      const matchesPriority = priorityFilter === 'all' || o.priority === priorityFilter;
      return matchesSearch && matchesPriority;
    });
  }, [pendingOrders, searchTerm, priorityFilter]);

  // Filtered processing
  const filteredProcessingOrders = useMemo(() => {
    return (processingOrders || []).filter((o: any) => {
      const pName = getPatientName(o)?.toLowerCase() || '';
      const oNum = o.orderNumber?.toLowerCase() || '';
      const q = searchTerm.toLowerCase();
      const matchesSearch = !searchTerm || pName.includes(q) || oNum.includes(q);
      const matchesPriority = priorityFilter === 'all' || o.priority === priorityFilter;
      return matchesSearch && matchesPriority;
    });
  }, [processingOrders, searchTerm, priorityFilter]);

  // Filtered verification results
  const filteredVerificationResults = useMemo(() => {
    return (pendingVerification || []).filter((r: any) => {
      const pName = (r.orders?.patientId?.fullName || r.patientName || '').toLowerCase();
      const test = (r.testName || r.testCode || '').toLowerCase();
      const q = searchTerm.toLowerCase();
      return !searchTerm || pName.includes(q) || test.includes(q);
    });
  }, [pendingVerification, searchTerm]);

  // Handle sample draw action
  const openCollectDialog = (order: any) => {
    setOrderToCollect(order);
    setSampleNotes('');
    setCollectedResult(null);

    // Auto-detect default sample type based on test codes
    const tests = getOrderTests(order);
    const codes = tests.map((t: any) => (t.testCode || t.code || '').toUpperCase());
    if (codes.some((c: string) => c.includes('URINE') || c === 'UA')) {
      setSampleType('urine_sterile');
    } else if (codes.some((c: string) => c.includes('STOOL'))) {
      setSampleType('stool_container');
    } else if (codes.some((c: string) => c.includes('FBC') || c.includes('CBC') || c.includes('MALARIA'))) {
      setSampleType('blood_edta');
    } else if (codes.some((c: string) => c.includes('PT') || c.includes('INR'))) {
      setSampleType('blood_citrate');
    } else {
      setSampleType('blood_plain');
    }

    setCollectModalOpen(true);
  };

  const handleConfirmCollection = async () => {
    if (!orderToCollect) return;

    try {
      const orderId = getOrderId(orderToCollect);
      const patient = getPatient(orderToCollect);
      const patientId = patient?._id || patient?.id;

      if (!orderId || !patientId) {
        toast.error('Missing order or patient record identifier');
        return;
      }

      // 1. Create sample in inventory/LIS
      const sample = await createSample.mutateAsync({
        orderId,
        patientId,
        sampleType,
      });

      // 2. Mark order status as collected / processing
      await collectOrder.mutateAsync(orderId);

      const sampleBarcode = sample.sampleId || sample.sample_id || `SMP-${Date.now().toString().slice(-6)}`;
      setCollectedResult({
        sampleId: sample._id || sample.id || sampleBarcode,
        barcode: sampleBarcode,
      });

      toast.success(`Sample drawn successfully. Tube ID: ${sampleBarcode}`);
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['samples'] });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to record sample collection');
    }
  };

  // Handle single result verification
  const handleVerifySingle = async (result: any) => {
    const resId = result.id || result._id;
    if (!resId) return;

    setVerifyingId(resId);
    try {
      await verifyResult.mutateAsync(resId);

      const orderId = result.orderId?._id || result.orders?._id;
      const visitId = result.orderId?.visitId || result.orders?.visitId;

      // Check if all results for this order are now verified
      if (orderId && Array.isArray(pendingVerification)) {
        const remainingForOrder = pendingVerification.filter((r: any) => {
          const rOrderId = r.orderId?._id || r.orders?._id;
          const rId = r.id || r._id;
          return rOrderId === orderId && rId !== resId;
        });

        if (remainingForOrder.length === 0 && visitId) {
          const vid = typeof visitId === 'object' ? visitId?._id : visitId;
          if (vid) {
            try {
              await visitsAPI.resultsReleased(vid);
              toast.success('All order results verified! Lab report released to doctor.');
            } catch (e) {
              console.warn('Could not mark results released on visit:', e);
            }
          }
        }
      }

      toast.success(`${result.testName || result.testCode} verified`);
      queryClient.invalidateQueries({ queryKey: ['results'] });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to verify result');
    } finally {
      setVerifyingId(null);
    }
  };

  // Handle batch verify normal
  const handleVerifyAllNormal = async () => {
    const normalResults = (pendingVerification || []).filter((r: any) => !r.flag || r.flag === 'normal');
    if (normalResults.length === 0) {
      toast.info('No pending normal results to batch verify');
      return;
    }

    setIsBulkVerifying(true);
    let count = 0;
    try {
      for (const res of normalResults) {
        const id = res.id || res._id;
        if (id) {
          await verifyResult.mutateAsync(id);
          count++;
        }
      }
      toast.success(`Verified ${count} normal lab result(s)`);
      queryClient.invalidateQueries({ queryKey: ['results'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Error during batch verification');
    } finally {
      setIsBulkVerifying(false);
    }
  };

  const openSendToAnalyzer = (order: any) => {
    const id = getOrderId(order);
    const num = getOrderNumber(order);
    const tests = getOrderTests(order).map((t: any) => t.testCode || t.code || '');
    setAnalyzerOrder({ id, number: num, tests });
    setAnalyzerDialogOpen(true);
  };

  const hasCritical = (criticalResults?.length || 0) > 0;

  return (
    <RoleLayout
      title="Laboratory"
      subtitle="Sample draws, processing and result verification"
      role="lab_tech"
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        {/* Urgent alert: STAT orders and panic values */}
        {(hasCritical || statCount > 0) && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-critical/30 bg-critical/5 px-4 py-3"
          >
            <div className="flex items-start gap-3">
              <span className="relative mt-1.5 flex h-2 w-2 shrink-0">
                {hasCritical && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-critical opacity-60" />
                )}
                <span className="relative inline-flex h-2 w-2 rounded-full bg-critical" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">Urgent attention needed</p>
                <p className="text-xs text-muted-foreground">
                  {statCount > 0 && <span>{statCount} STAT order(s) pending</span>}
                  {statCount > 0 && hasCritical && ' · '}
                  {hasCritical && (
                    <span className="font-medium text-critical">
                      {criticalResults.length} critical value(s) awaiting review
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {hasCritical && (
                <Button size="sm" variant="destructive" onClick={() => setActiveTab('verification')}>
                  Review critical values ({criticalResults.length})
                </Button>
              )}
              {statCount > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPriorityFilter('stat');
                    setActiveTab('collection');
                  }}
                >
                  Show STAT orders
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Pulse row */}
        <StatGrid>
          <StatTile
            label="STAT orders"
            value={statCount}
            icon={AlertTriangle}
            tone={statCount > 0 ? 'critical' : 'default'}
            hint={priorityFilter === 'stat' ? 'Filter on' : 'Click to filter'}
            active={priorityFilter === 'stat'}
            onClick={() => setPriorityFilter(priorityFilter === 'stat' ? 'all' : 'stat')}
          />
          <StatTile
            label="Pending draws"
            value={pendingOrders?.length || 0}
            icon={TestTube}
            hint="Stage 1"
            active={activeTab === 'collection'}
            onClick={() => setActiveTab('collection')}
          />
          <StatTile
            label="In processing"
            value={processingOrders?.length || 0}
            icon={FlaskConical}
            hint="Stage 2"
            active={activeTab === 'processing'}
            onClick={() => setActiveTab('processing')}
          />
          <StatTile
            label="To verify"
            value={pendingVerification?.length || 0}
            icon={ClipboardCheck}
            tone={hasCritical ? 'critical' : 'default'}
            hint={hasCritical ? `${criticalResults.length} critical` : 'Stage 3'}
            active={activeTab === 'verification'}
            onClick={() => setActiveTab('verification')}
          />
          <StatTile
            label="Analyzers online"
            value={
              <>
                {onlineMachines}
                <span className="text-sm font-normal text-muted-foreground">/{machines?.length || 0}</span>
              </>
            }
            icon={Cpu}
            tone={(machines?.length || 0) > 0 && onlineMachines === 0 ? 'warning' : 'default'}
            active={activeTab === 'analyzers'}
            onClick={() => setActiveTab('analyzers')}
          />
          <StatTile
            label="Avg turnaround"
            value={avgTurnaround ? `${avgTurnaround} min` : '—'}
            icon={Timer}
            hint={`${completedToday} completed today`}
          />
        </StatGrid>

        {/* Workbench */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          {/* Toolbar: filter + tabs */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex max-w-xl flex-1 items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Filter by patient, order # or test"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-9 pl-8 text-sm"
                />
              </div>
              {searchTerm && (
                <Button variant="ghost" size="sm" onClick={() => setSearchTerm('')} className="h-9 px-2">
                  Clear
                </Button>
              )}
              <Select value={priorityFilter} onValueChange={(v: any) => setPriorityFilter(v)}>
                <SelectTrigger className="h-9 w-36 text-sm">
                  <SelectValue placeholder="Priority" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All priorities</SelectItem>
                  <SelectItem value="stat">STAT only</SelectItem>
                  <SelectItem value="urgent">Urgent only</SelectItem>
                  <SelectItem value="routine">Routine only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex min-w-0 items-center justify-between gap-2 lg:justify-end">
              {/* Scrolls sideways on phones instead of pushing the page wider */}
              <div className="min-w-0 overflow-x-auto">
              <TabsList className="h-9">
                <TabsTrigger value="collection" className="h-7 gap-1.5 text-sm">
                  Draws
                  <TabCount value={pendingOrders?.length || 0} />
                </TabsTrigger>
                <TabsTrigger value="processing" className="h-7 gap-1.5 text-sm">
                  Processing
                  <TabCount value={processingOrders?.length || 0} />
                </TabsTrigger>
                <TabsTrigger value="verification" className="h-7 gap-1.5 text-sm">
                  Verify
                  <TabCount value={pendingVerification?.length || 0} critical={hasCritical} />
                </TabsTrigger>
                <TabsTrigger value="analyzers" className="h-7 gap-1.5 text-sm">
                  Analyzers &amp; QC
                </TabsTrigger>
              </TabsList>
              </div>

              <Button
                variant="outline"
                size="sm"
                className="h-9 shrink-0 gap-1.5"
                aria-label="Completed orders"
                onClick={() => navigate('/lab/completed-orders')}
                title="View all completed and released lab orders"
              >
                <CheckCircle className="h-4 w-4 text-muted-foreground" />
                <span className="hidden sm:inline">Completed</span>
              </Button>
            </div>
          </div>

          {/* Stage 1: Sample draws */}
          <TabsContent value="collection" className="mt-0">
            <Panel
              title="Sample draws"
              description="Paid lab orders waiting for sample collection"
              count={filteredCollectionOrders.length}
              flush
              actions={
                <>
                  <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => refetchPending()}>
                    <RefreshCw className={cn('h-4 w-4', pendingLoading && 'animate-spin')} />
                    Refresh
                  </Button>
                  <Button variant="outline" size="sm" className="gap-1.5" onClick={() => navigate('/lab/collect')}>
                    Phlebotomy desk <ArrowRight className="h-4 w-4" />
                  </Button>
                </>
              }
            >
              {pendingLoading ? (
                <LoadingRows label="Loading pending orders" />
              ) : filteredCollectionOrders.length === 0 ? (
                <EmptyState
                  icon={TestTube}
                  title="No samples to draw"
                  description={
                    searchTerm
                      ? 'No orders match your filter.'
                      : 'Doctor lab orders appear here once reception confirms payment.'
                  }
                />
              ) : (
                <div className="max-h-[580px] overflow-y-auto">
                  {filteredCollectionOrders.map((order: any) => {
                    const patientName = getPatientName(order);
                    const orderId = getOrderId(order);
                    const orderNum = getOrderNumber(order);
                    const tests = getOrderTests(order);
                    const panelSummary = getGroupedTestsByPanel(order);
                    const isStat = order.priority === 'stat';
                    const isUrgent = order.priority === 'urgent';

                    return (
                      <WorkRow key={orderId} tone={isStat ? 'critical' : isUrgent ? 'warning' : 'default'}>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-foreground">{patientName}</span>
                            <OrderNumber value={orderNum} />
                            <PriorityBadge priority={order.priority} />
                            {order.createdAt && (
                              <span className="flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
                                <Clock className="h-3 w-3" />
                                {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 truncate text-xs text-muted-foreground">
                            {panelSummary || `${tests.length} tests`}
                          </p>
                          <TestCodes tests={tests} max={4} />
                        </div>

                        <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                          <Button size="sm" className="gap-1.5" onClick={() => openCollectDialog(order)}>
                            <TestTube className="h-4 w-4" />
                            Draw sample
                          </Button>
                        </div>
                      </WorkRow>
                    );
                  })}
                </div>
              )}
            </Panel>
          </TabsContent>

          {/* Stage 2: Processing */}
          <TabsContent value="processing" className="mt-0">
            <Panel
              title="Processing"
              description="Collected samples on an analyzer or at the bench"
              count={filteredProcessingOrders.length}
              flush
              actions={
                <>
                  <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => refetchProcessing()}>
                    <RefreshCw className={cn('h-4 w-4', processingLoading && 'animate-spin')} />
                    Refresh
                  </Button>
                  <Button variant="outline" size="sm" className="gap-1.5" onClick={() => navigate('/lab/processing')}>
                    Results entry <ArrowRight className="h-4 w-4" />
                  </Button>
                </>
              }
            >
              {processingLoading ? (
                <LoadingRows label="Loading samples in processing" />
              ) : filteredProcessingOrders.length === 0 ? (
                <EmptyState
                  icon={FlaskConical}
                  title="Nothing in processing"
                  description="Draw samples first, then send them to an analyzer or enter bench results."
                />
              ) : (
                <div className="max-h-[580px] overflow-y-auto">
                  {filteredProcessingOrders.map((order: any) => {
                    const patientName = getPatientName(order);
                    const orderId = getOrderId(order);
                    const orderNum = getOrderNumber(order);
                    const tests = getOrderTests(order);
                    const panelSummary = getGroupedTestsByPanel(order);
                    const isStat = order.priority === 'stat';

                    return (
                      <WorkRow key={orderId} tone={isStat ? 'critical' : 'default'}>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-foreground">{patientName}</span>
                            <OrderNumber value={orderNum} />
                            <PriorityBadge priority={order.priority} />
                            <Badge variant="info">In testing</Badge>
                          </div>
                          <p className="mt-1 truncate text-xs text-muted-foreground">
                            {panelSummary || `${tests.length} tests`}
                          </p>
                          <TestCodes tests={tests} />
                        </div>

                        <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => openSendToAnalyzer(order)}
                            title="Send the worklist to a connected analyzer"
                          >
                            <Send className="h-4 w-4" />
                            Send to analyzer
                          </Button>
                          <Button
                            size="sm"
                            className="gap-1.5"
                            onClick={() => navigate(`/lab/processing?order=${orderId}`)}
                          >
                            <FileText className="h-4 w-4" />
                            Enter results
                          </Button>
                        </div>
                      </WorkRow>
                    );
                  })}
                </div>
              )}
            </Panel>
          </TabsContent>

          {/* Stage 3: Verification */}
          <TabsContent value="verification" className="mt-0">
            <Panel
              title="Verification"
              description="Review critical values before releasing results to doctors"
              count={filteredVerificationResults.length}
              flush
              actions={
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={isBulkVerifying || filteredVerificationResults.length === 0}
                    onClick={handleVerifyAllNormal}
                    title="Verify every pending result that is within the normal range"
                  >
                    {isBulkVerifying ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCheck className="h-4 w-4" />
                    )}
                    Verify all normal
                  </Button>
                  <Button variant="outline" size="sm" className="gap-1.5" onClick={() => navigate('/lab/verify-results')}>
                    Verification desk <ArrowRight className="h-4 w-4" />
                  </Button>
                </>
              }
            >
              {filteredVerificationResults.length === 0 ? (
                <EmptyState
                  icon={CheckCircle}
                  title="All results verified"
                  description="Released results are visible to doctors in their consultation workspace."
                />
              ) : (
                <div className="max-h-[580px] overflow-y-auto">
                  {filteredVerificationResults.map((result: any) => {
                    const resId = result.id || result._id;
                    const isCritical = result.flag === 'critical_high' || result.flag === 'critical_low';
                    const isAbnormal = result.flag === 'high' || result.flag === 'low';
                    const patientName =
                      result.orders?.patientId?.fullName ||
                      result.patientName ||
                      (result.patient ? `${result.patient.firstName || ''} ${result.patient.lastName || ''}`.trim() : 'Patient');

                    return (
                      <WorkRow
                        key={resId}
                        tone={isCritical ? 'critical' : 'default'}
                        className={cn('md:flex-row md:items-center', isCritical && 'bg-critical/5')}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-foreground">{result.testName || result.testCode}</span>
                            <OrderNumber value={result.testCode} plain />
                            <span className="text-xs text-muted-foreground">{patientName}</span>
                            {isCritical && (
                              <Badge variant="critical" className="gap-1">
                                <AlertCircle className="h-3 w-3" />
                                Critical
                              </Badge>
                            )}
                            {isAbnormal && !isCritical && (
                              <Badge variant="warning">{result.flag === 'high' ? 'High' : 'Low'}</Badge>
                            )}
                            {!result.flag || result.flag === 'normal' ? <Badge variant="neutral">Normal</Badge> : null}
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                            <div>
                              <span className="text-muted-foreground">Value </span>
                              <span
                                className={cn(
                                  'rounded px-1.5 py-0.5 font-mono text-sm font-semibold tabular-nums',
                                  isCritical
                                    ? 'bg-critical/10 text-critical'
                                    : isAbnormal
                                    ? 'bg-warning/10 text-warning'
                                    : 'bg-muted text-foreground',
                                )}
                              >
                                {result.value} {result.unit || ''}
                              </span>
                            </div>
                            {result.referenceRange && (
                              <div className="text-muted-foreground">
                                Ref <span className="font-mono text-foreground">{result.referenceRange}</span>
                              </div>
                            )}
                            {result.createdAt && (
                              <div className="tabular-nums text-muted-foreground">
                                Entered {new Date(result.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2 self-end md:self-center">
                          <Button
                            size="sm"
                            variant={isCritical ? 'destructive' : 'default'}
                            className="gap-1.5"
                            disabled={verifyingId === resId}
                            onClick={() => handleVerifySingle(result)}
                          >
                            {verifyingId === resId ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Check className="h-4 w-4" />
                            )}
                            Verify &amp; release
                          </Button>
                        </div>
                      </WorkRow>
                    );
                  })}
                </div>
              )}
            </Panel>
          </TabsContent>

          {/* Analyzers & QC */}
          <TabsContent value="analyzers" className="mt-0 space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Panel
                title="Analyzers"
                description="ASTM / HL7 machine connections"
                actions={
                  <StatusDot
                    tone={
                      (machines?.length || 0) === 0
                        ? 'default'
                        : onlineMachines === 0
                        ? 'critical'
                        : onlineMachines < (machines?.length || 0)
                        ? 'warning'
                        : 'success'
                    }
                  >
                    <span className="tabular-nums">
                      {onlineMachines} of {machines?.length || 0} online
                    </span>
                  </StatusDot>
                }
              >
                <div className="grid grid-cols-1 gap-3">
                  {machines?.map(machine => (
                    <MachineStatusCard key={machine.id} machine={machine as any} />
                  ))}
                  {(!machines || machines.length === 0) && (
                    <EmptyState
                      icon={Cpu}
                      title="No analyzers configured"
                      description="Add analyzers in the machine settings to see them here."
                      className="py-6"
                    />
                  )}
                </div>
              </Panel>

              <LiveConnectionMonitor />
            </div>

            <Panel
              title="Quality control"
              description="Recent control violations"
              count={Array.isArray(qcResults) ? qcResults.length : 0}
              flush
              actions={
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => navigate('/lab/qc')}>
                  QC data entry <ArrowRight className="h-4 w-4" />
                </Button>
              }
            >
              <div className="max-h-64 overflow-y-auto">
                {Array.isArray(qcResults) && qcResults.length > 0 ? (
                  qcResults.map((qc: any) => (
                    <ListRow
                      key={qc._id || qc.id}
                      tone="critical"
                      leading={<AlertCircle className="h-4 w-4 shrink-0 text-critical" />}
                      title={qc.testName || qc.testCode}
                      meta={
                        <>
                          Lot {qc.lotNumber || 'N/A'} · Expected {qc.expectedValue} · Measured {qc.actualValue} · Recorded{' '}
                          {new Date(qc.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </>
                      }
                      trailing={<Badge variant="critical">Violation</Badge>}
                    />
                  ))
                ) : (
                  <EmptyState
                    icon={CheckCircle}
                    title="No QC failures"
                    description="All control runs are within Westgard limits."
                    className="py-8"
                  />
                )}
              </div>
            </Panel>
          </TabsContent>
        </Tabs>
      </div>

      {/* Sample draw dialog */}
      <Dialog open={collectModalOpen} onOpenChange={setCollectModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record sample draw</DialogTitle>
            <DialogDescription>
              Record the draw, generate a tube barcode and move the order to processing.
            </DialogDescription>
          </DialogHeader>

          {orderToCollect && (
            <div className="space-y-4 py-2">
              <dl className="space-y-1.5 rounded-lg border bg-muted/40 p-3 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Patient</dt>
                  <dd className="font-medium text-foreground">{getPatientName(orderToCollect)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Order #</dt>
                  <dd className="font-mono text-foreground">#{getOrderNumber(orderToCollect)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted-foreground">Priority</dt>
                  <dd>
                    <PriorityBadge priority={orderToCollect.priority} />
                  </dd>
                </div>
                <div className="flex justify-between gap-3 border-t pt-1.5">
                  <dt className="text-muted-foreground">Tests</dt>
                  <dd className="max-w-[200px] truncate font-medium text-foreground">
                    {getGroupedTestsByPanel(orderToCollect)}
                  </dd>
                </div>
              </dl>

              {!collectedResult ? (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-foreground">Tube or container</label>
                    <Select value={sampleType} onValueChange={setSampleType}>
                      <SelectTrigger className="h-9 text-sm">
                        <SelectValue placeholder="Select tube type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="blood_edta">Whole blood: EDTA (lavender top)</SelectItem>
                        <SelectItem value="blood_plain">Serum: plain / clot activator (red top)</SelectItem>
                        <SelectItem value="blood_citrate">Coagulation: sodium citrate (light blue top)</SelectItem>
                        <SelectItem value="blood_heparin">Plasma: lithium heparin (green top)</SelectItem>
                        <SelectItem value="blood_fluoride">Glucose: sodium fluoride (grey top)</SelectItem>
                        <SelectItem value="urine_sterile">Urine: sterile universal container</SelectItem>
                        <SelectItem value="stool_container">Stool: specimen container</SelectItem>
                        <SelectItem value="swab_sterile">Swab: sterile transport medium</SelectItem>
                        <SelectItem value="sputum_sterile">Sputum: wide-mouth sterile cup</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-sm font-medium text-foreground">Notes (optional)</label>
                    <Input
                      placeholder="e.g. Fasting confirmed, left antecubital fossa"
                      value={sampleNotes}
                      onChange={(e) => setSampleNotes(e.target.value)}
                      className="h-9 text-sm"
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3 rounded-lg border border-success/30 bg-success/5 p-4 text-center">
                  <CheckCircle className="mx-auto h-6 w-6 text-success" />
                  <div>
                    <p className="text-sm font-semibold text-foreground">Sample drawn</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">Barcode label is ready for the tube</p>
                  </div>
                  <div className="rounded-md border bg-card p-3 text-center">
                    <p className="mb-1 text-xs text-muted-foreground">Specimen ID</p>
                    <p className="font-mono text-xl font-semibold tracking-wider text-foreground">
                      {collectedResult.barcode}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            {!collectedResult ? (
              <>
                <Button variant="outline" size="sm" onClick={() => setCollectModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="gap-1.5"
                  disabled={createSample.isPending || collectOrder.isPending}
                  onClick={handleConfirmCollection}
                >
                  {createSample.isPending || collectOrder.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Confirm draw
                </Button>
              </>
            ) : (
              <div className="flex w-full items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => {
                    toast.success(`Printing barcode label for ${collectedResult.barcode}`);
                  }}
                >
                  <Printer className="h-4 w-4" />
                  Print tube label
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setCollectModalOpen(false);
                    setCollectedResult(null);
                    setOrderToCollect(null);
                  }}
                >
                  Done
                </Button>
              </div>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send to analyzer dialog */}
      {analyzerOrder && (
        <SendToAnalyzerDialog
          open={analyzerDialogOpen}
          onOpenChange={setAnalyzerDialogOpen}
          orderId={analyzerOrder.id}
          orderNumber={analyzerOrder.number}
          testCodes={analyzerOrder.tests}
        />
      )}
    </RoleLayout>
  );
}

/* ------------------------------------------------------------------ */
/* Local presentation helpers                                          */
/* ------------------------------------------------------------------ */

const toneBar: Record<Tone, string> = {
  default: '',
  success: 'bg-success',
  warning: 'bg-warning',
  critical: 'bg-critical',
  info: 'bg-info',
};

/** Work-queue row with a thin status bar on the left (matches ListRow). */
function WorkRow({ tone = 'default', className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'relative flex flex-col justify-between gap-3 border-b px-4 py-3 last:border-b-0 hover:bg-muted/40 sm:flex-row sm:items-center',
        className,
      )}
    >
      {tone !== 'default' && (
        <span className={cn('absolute inset-y-2 left-0 w-0.5 rounded-full', toneBar[tone])} aria-hidden />
      )}
      {children}
    </div>
  );
}

function PriorityBadge({ priority }: { priority?: string }) {
  if (priority === 'stat') return <Badge variant="critical">STAT</Badge>;
  if (priority === 'urgent') return <Badge variant="warning">Urgent</Badge>;
  const label = priority ? priority.charAt(0).toUpperCase() + priority.slice(1) : 'Routine';
  return <Badge variant="neutral">{label}</Badge>;
}

function OrderNumber({ value, plain }: { value?: string; plain?: boolean }) {
  if (!value) return null;
  return (
    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
      {plain ? value : `#${value}`}
    </span>
  );
}

function TestCodes({ tests, max }: { tests: any[]; max?: number }) {
  const shown = max ? tests.slice(0, max) : tests;
  if (shown.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
      {shown.map((t: any, idx: number) => (
        <span key={idx} className="rounded border bg-muted/50 px-1.5 py-0.5 font-mono text-xs text-foreground">
          {t.testCode || t.name}
        </span>
      ))}
      {max && tests.length > max && <span className="text-xs text-muted-foreground">+{tests.length - max} more</span>}
    </div>
  );
}

function TabCount({ value, critical }: { value: number; critical?: boolean }) {
  if (value <= 0) return null;
  return (
    <span
      className={cn(
        'rounded-md px-1.5 text-xs font-medium tabular-nums',
        critical ? 'bg-critical/10 text-critical' : 'bg-muted text-muted-foreground',
      )}
    >
      {value}
    </span>
  );
}

function LoadingRows({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
