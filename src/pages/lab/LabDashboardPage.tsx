import { useState, useMemo, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { usePendingCollectionOrders, useProcessingOrders, useCollectOrder } from '@/hooks/useOrders';
import { useCriticalResults, usePendingVerificationResults, useVerifyResult } from '@/hooks/useResults';
import { useCreateSample } from '@/hooks/useSamples';
import { useTodayLabOrders, computeLabTurnaround } from './labOrderActions';
import { SampleRejectionDialog } from '@/components/samples/SampleRejectionDialog';
import { useMachines } from '@/hooks/useMachines';
import { useRealtimeOrders } from '@/hooks/useRealtimeOrders';
import { useRealtimeResults } from '@/hooks/useRealtimeResults';
import { useRealtimePatients } from '@/hooks/useRealtimePatients';
import api from '@/services/api';

// UI Components
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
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
  RefreshCw,
  XCircle,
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
  const { data: todayLabOrders = [] } = useTodayLabOrders();
  const { data: criticalData } = useCriticalResults();
  const { data: verificationData } = usePendingVerificationResults();
  const criticalResults: any[] = criticalData?.results ?? [];
  const criticalTotal = criticalData?.total ?? 0;
  const pendingVerification: any[] = verificationData?.results ?? [];
  const pendingVerificationTotal = verificationData?.total ?? 0;
  const { data: machines = [] } = useMachines();

  // Recent Westgard violations (out-of-range QC runs)
  const {
    data: qcData,
    isError: qcError,
    isLoading: qcLoading,
  } = useQuery({
    queryKey: ['qc', 'recent-failures'],
    queryFn: async () => {
      const res = await api.get('/qc/results/out-of-range', { params: { limit: 5 } });
      const payload = res.data;
      const results = Array.isArray(payload) ? payload : Array.isArray(payload?.results) ? payload.results : [];
      return { results, total: typeof payload?.total === 'number' ? payload.total : results.length };
    },
    refetchInterval: 5 * 60 * 1000,
  });
  const qcResults: any[] = qcData?.results ?? [];
  const qcTotal = qcData?.total ?? 0;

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
  const [tubeOption, setTubeOption] = useState<TubeOptionKey>('blood_edta');
  const [sampleNotes, setSampleNotes] = useState('');
  const [collectedResult, setCollectedResult] = useState<{ sampleId: string; barcode: string } | null>(null);

  // Analyzer dispatch dialog state
  const [analyzerDialogOpen, setAnalyzerDialogOpen] = useState(false);
  const [analyzerOrder, setAnalyzerOrder] = useState<{ id: string; number: string; tests: string[] } | null>(null);

  // Verifying state
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [isBulkVerifying, setIsBulkVerifying] = useState(false);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);

  // Sample rejection (processing queue)
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [findingSampleFor, setFindingSampleFor] = useState<string | null>(null);

  // Computed metrics: today's lab orders, TAT = sample collected -> completed
  const { completed: completedToday, avgMinutes: avgTurnaround } = useMemo(
    () => computeLabTurnaround(todayLabOrders),
    [todayLabOrders],
  );

  const onlineMachines = useMemo(() => {
    return Array.isArray(machines) ? machines.filter(m => m.status === 'online' || m.status === 'processing').length : 0;
  }, [machines]);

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
      const pName = resultPatientName(r).toLowerCase();
      const test = (r.testName || r.testCode || '').toLowerCase();
      const orderNo = (r.orderId?.orderNumber || '').toLowerCase();
      const q = searchTerm.toLowerCase();
      return !searchTerm || pName.includes(q) || test.includes(q) || orderNo.includes(q);
    });
  }, [pendingVerification, searchTerm]);

  // Handle sample draw action
  const openCollectDialog = (order: any) => {
    setOrderToCollect(order);
    setSampleNotes('');
    setCollectedResult(null);

    // Auto-detect default tube based on test codes
    const tests = getOrderTests(order);
    const codes = tests.map((t: any) => (t.testCode || t.code || '').toUpperCase());
    if (codes.some((c: string) => c.includes('URINE') || c === 'UA')) {
      setTubeOption('urine_sterile');
    } else if (codes.some((c: string) => c.includes('STOOL'))) {
      setTubeOption('stool_container');
    } else if (codes.some((c: string) => c.includes('FBC') || c.includes('CBC') || c.includes('MALARIA'))) {
      setTubeOption('blood_edta');
    } else if (codes.some((c: string) => c === 'PT' || c.includes('INR') || c.includes('APTT'))) {
      setTubeOption('blood_citrate');
    } else {
      setTubeOption('blood_plain');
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
      const tube = TUBE_OPTIONS[tubeOption];
      const sample = await createSample.mutateAsync({
        orderId,
        patientId,
        sampleType: tube.sampleType,
        tubeType: tube.tubeType,
        notes: sampleNotes.trim() || undefined,
      });

      // 2. Mark order status as collected / processing
      await collectOrder.mutateAsync(orderId);

      const sampleBarcode = sample.sampleId || sample.sample_id || 'Not assigned';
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

  // Handle single result verification. The backend completes the order and
  // releases the visit to the doctor once the last result is verified.
  const handleVerifySingle = async (result: any) => {
    const resId = result.id || result._id;
    if (!resId) return;

    setVerifyingId(resId);
    try {
      await verifyResult.mutateAsync(resId);
      toast.success(`${result.testName || result.testCode} verified`);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to verify result');
    } finally {
      setVerifyingId(null);
    }
  };

  // Results eligible for "Verify all normal": explicitly flagged normal, judged
  // against a reference range, and not an abnormal qualitative finding.
  const bulkNormalResults = useMemo(
    () => (pendingVerification || []).filter(isSafeToBulkVerify),
    [pendingVerification],
  );

  const handleVerifyAllNormal = async () => {
    setBulkConfirmOpen(false);
    if (bulkNormalResults.length === 0) {
      toast.info('No pending normal results to batch verify');
      return;
    }

    setIsBulkVerifying(true);
    let count = 0;
    let failed = 0;
    for (const res of bulkNormalResults) {
      const id = res.id || res._id;
      if (!id) continue;
      try {
        await verifyResult.mutateAsync(id);
        count++;
      } catch {
        failed++;
      }
    }
    setIsBulkVerifying(false);
    if (count > 0) toast.success(`Verified ${count} normal lab result(s)`);
    if (failed > 0) toast.error(`${failed} result(s) could not be verified`);
    queryClient.invalidateQueries({ queryKey: ['results'] });
    queryClient.invalidateQueries({ queryKey: ['orders'] });
  };

  // Reject the specimen of an order in processing (needs a redraw)
  const openRejectForOrder = async (order: any) => {
    const orderId = getOrderId(order);
    if (!orderId) return;
    setFindingSampleFor(orderId);
    try {
      const res = await api.get('/samples', { params: { orderId, limit: 20 } });
      const samples: any[] = Array.isArray(res.data) ? res.data : res.data?.data || [];
      const active = samples.find((s) => s.status === 'collected' || s.status === 'processing');
      if (!active) {
        toast.error('No collected sample on record for this order');
        return;
      }
      setRejectTarget(active);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Could not load the sample for this order');
    } finally {
      setFindingSampleFor(null);
    }
  };

  const openSendToAnalyzer = (order: any) => {
    const id = getOrderId(order);
    const num = getOrderNumber(order);
    const tests = getOrderTests(order).map((t: any) => t.testCode || t.code || '');
    setAnalyzerOrder({ id, number: num, tests });
    setAnalyzerDialogOpen(true);
  };

  const hasCritical = criticalTotal > 0;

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
                      {criticalTotal} critical value(s) awaiting review
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {hasCritical && (
                <Button size="sm" variant="destructive" onClick={() => setActiveTab('verification')}>
                  Review critical values ({criticalTotal})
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
            value={pendingVerificationTotal}
            icon={ClipboardCheck}
            tone={hasCritical ? 'critical' : 'default'}
            hint={hasCritical ? `${criticalTotal} critical` : 'Stage 3'}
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
            hint={`${completedToday} completed today · draw to result`}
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
                  <TabCount value={pendingVerificationTotal} critical={hasCritical} />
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
                            variant="ghost"
                            size="sm"
                            className="gap-1.5 text-critical hover:text-critical"
                            disabled={findingSampleFor === orderId}
                            onClick={() => openRejectForOrder(order)}
                            title="Reject the specimen (haemolysed, clotted, mislabelled...) and send the order back for a redraw"
                          >
                            {findingSampleFor === orderId ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <XCircle className="h-4 w-4" />
                            )}
                            Reject sample
                          </Button>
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
              count={pendingVerificationTotal}
              flush
              actions={
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={isBulkVerifying || bulkNormalResults.length === 0}
                    onClick={() => setBulkConfirmOpen(true)}
                    title="Review and verify pending results flagged normal against a reference range"
                  >
                    {isBulkVerifying ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCheck className="h-4 w-4" />
                    )}
                    Verify all normal ({bulkNormalResults.length})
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
                    const patientName = resultPatientName(result) || 'Unknown patient';
                    const patientCode = result.orderId?.patientId?.patientId;
                    const orderNo = result.orderId?.orderNumber;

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
                            <span className="text-xs font-medium text-foreground">{patientName}</span>
                            {patientCode && <OrderNumber value={patientCode} plain />}
                            {orderNo && <OrderNumber value={orderNo} />}
                            {result.status === 'amended' && <Badge variant="warning">Amended – re-verify</Badge>}
                            {isCritical && (
                              <Badge variant="critical" className="gap-1">
                                <AlertCircle className="h-3 w-3" />
                                Critical
                              </Badge>
                            )}
                            {isAbnormal && !isCritical && (
                              <Badge variant="warning">{result.flag === 'high' ? 'High' : 'Low'}</Badge>
                            )}
                            {result.flag === 'normal' ? <Badge variant="neutral">Normal</Badge> : null}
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
              count={qcTotal}
              flush
              actions={
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => navigate('/lab/qc')}>
                  QC data entry <ArrowRight className="h-4 w-4" />
                </Button>
              }
            >
              <div className="max-h-64 overflow-y-auto">
                {qcLoading ? (
                  <LoadingRows label="Loading QC runs" />
                ) : qcError ? (
                  <EmptyState
                    icon={AlertTriangle}
                    title="QC status unavailable"
                    description="Could not load QC results. Do not assume controls passed; check QC data entry."
                    className="py-8"
                  />
                ) : qcResults.length > 0 ? (
                  qcResults.map((qc: any) => {
                    const control = typeof qc.qcSampleId === 'object' ? qc.qcSampleId : null;
                    const when = qc.testedAt || qc.createdAt;
                    return (
                      <ListRow
                        key={qc._id || qc.id}
                        tone="critical"
                        leading={<AlertCircle className="h-4 w-4 shrink-0 text-critical" />}
                        title={control?.testName || qc.testCode || control?.testCode || 'QC run'}
                        meta={
                          <>
                            Lot {control?.lotNumber || 'N/A'}
                            {control?.targetValue != null && <> · Target {control.targetValue}</>}
                            {' '}· Measured {qc.value}
                            {when && (
                              <>
                                {' '}· {new Date(when).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </>
                            )}
                          </>
                        }
                        trailing={<Badge variant="critical">{qc.flags?.[0] || 'Violation'}</Badge>}
                      />
                    );
                  })
                ) : (
                  <EmptyState
                    icon={CheckCircle}
                    title="No QC failures"
                    description="No out-of-range control runs recorded."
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
              Record the draw and get the specimen ID for the tube label.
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
                    <Select value={tubeOption} onValueChange={(v) => setTubeOption(v as TubeOptionKey)}>
                      <SelectTrigger className="h-9 text-sm">
                        <SelectValue placeholder="Select tube type" />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(TUBE_OPTIONS) as TubeOptionKey[]).map((key) => (
                          <SelectItem key={key} value={key}>
                            {TUBE_OPTIONS[key].label}
                          </SelectItem>
                        ))}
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
                    <p className="mt-0.5 text-xs text-muted-foreground">Label the tube with this specimen ID</p>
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
                <p className="text-xs text-muted-foreground">Write or attach this specimen ID on the tube.</p>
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

      {/* Verify all normal: confirm the exact list first */}
      <AlertDialog open={bulkConfirmOpen} onOpenChange={setBulkConfirmOpen}>
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Verify {bulkNormalResults.length} normal result(s)?</AlertDialogTitle>
            <AlertDialogDescription>
              Only results flagged normal against a reference range are included. Abnormal, critical,
              unflagged, no-range and positive/reactive results must be verified one by one.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="max-h-64 space-y-1 overflow-y-auto rounded-md border p-2 text-xs">
            {bulkNormalResults.map((r: any) => (
              <li key={r._id || r.id} className="flex justify-between gap-3">
                <span className="truncate">
                  <span className="font-medium">{resultPatientName(r) || 'Unknown patient'}</span>
                  {' · '}
                  {r.testName || r.testCode}
                </span>
                <span className="shrink-0 font-mono">
                  {r.value} {r.unit || ''} <span className="text-muted-foreground">({r.referenceRange})</span>
                </span>
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleVerifyAllNormal}>Verify these results</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {rejectTarget && (
        <SampleRejectionDialog
          open={!!rejectTarget}
          onOpenChange={(open) => !open && setRejectTarget(null)}
          sample={rejectTarget}
          onSuccess={() => {
            setRejectTarget(null);
            queryClient.invalidateQueries({ queryKey: ['orders'] });
            queryClient.invalidateQueries({ queryKey: ['samples'] });
          }}
        />
      )}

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
/* Specimen / verification helpers                                     */
/* ------------------------------------------------------------------ */

/** Tube choices: specimen type (backend SampleTypeEnum) + container kept separately. */
const TUBE_OPTIONS = {
  blood_edta: { label: 'Whole blood: EDTA (lavender top)', sampleType: 'blood', tubeType: 'edta' },
  blood_plain: { label: 'Serum: plain / clot activator (red top)', sampleType: 'blood', tubeType: 'plain' },
  blood_citrate: { label: 'Coagulation: sodium citrate (light blue top)', sampleType: 'blood', tubeType: 'citrate' },
  blood_heparin: { label: 'Plasma: lithium heparin (green top)', sampleType: 'blood', tubeType: 'heparin' },
  blood_fluoride: { label: 'Glucose: sodium fluoride (grey top)', sampleType: 'blood', tubeType: 'fluoride' },
  urine_sterile: { label: 'Urine: sterile universal container', sampleType: 'urine', tubeType: 'sterile_container' },
  stool_container: { label: 'Stool: specimen container', sampleType: 'stool', tubeType: 'stool_container' },
  swab_sterile: { label: 'Swab: sterile transport medium', sampleType: 'swab', tubeType: 'transport_medium' },
  sputum_sterile: { label: 'Sputum: wide-mouth sterile cup', sampleType: 'other', tubeType: 'sputum_cup' },
} as const;
type TubeOptionKey = keyof typeof TUBE_OPTIONS;

/** Qualitative findings that are never "normal", whatever the flag says. */
const ABNORMAL_QUALITATIVE_TERMS = [
  'positive',
  'detected',
  'seen',
  'reactive',
  'present',
  'growth',
  'isolated',
  'trace',
  'abnormal',
];
const NEGATING_TERMS = ['non-reactive', 'non reactive', 'nonreactive', 'not detected', 'not seen', 'no growth', 'negative', 'absent', 'nil', 'none seen'];

function isAbnormalQualitative(value: unknown): boolean {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return false;
  if (!Number.isNaN(Number(text))) return false;
  // Strip negated phrases first so "Non-Reactive" / "Not detected" are not caught
  let rest = text;
  for (const neg of NEGATING_TERMS) rest = rest.split(neg).join(' ');
  return ABNORMAL_QUALITATIVE_TERMS.some((term) => rest.includes(term)) || /\+/.test(rest);
}

function isSafeToBulkVerify(result: any): boolean {
  if (result?.flag !== 'normal') return false;
  if (!String(result?.referenceRange || '').trim()) return false;
  if (isAbnormalQualitative(result?.value)) return false;
  return true;
}

function resultPatientName(result: any): string {
  const patient = result?.orderId?.patientId;
  if (patient && typeof patient === 'object') {
    return [patient.firstName, patient.lastName].filter(Boolean).join(' ');
  }
  return result?.patientName || '';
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
