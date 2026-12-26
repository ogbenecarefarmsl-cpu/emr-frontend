import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router-dom';
import { patientService } from '@/services/patientService';
import { soapNoteService } from '@/services/soapNoteService';
import { ordersAPI } from '@/services/api';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { showLisSyncResult } from '@/utils/lisSyncResult';
import { useAuth } from '@/context/AuthContext';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { InsuranceStatusBadge } from '@/components/insurance/InsuranceStatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { EmptyState, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { PatientBanner } from '@/components/clinical/PatientBanner';
import { cn } from '@/lib/utils';
import {
  Loader2, ArrowLeft, User, Activity, Stethoscope, Pill, FileText, FlaskConical,
  Clock, AlertTriangle, ChevronDown, Calendar, Droplets, ExternalLink, RefreshCw,
  Phone, Lock
} from 'lucide-react';
import { PatientTreatmentPlans } from './PatientTreatmentPlans';
import { toast } from 'sonner';

/** "awaiting_payment" -> "Awaiting payment" */
const toSentence = (value: unknown) => {
  const text = String(value ?? '').replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const FBC_TEST_ORDER = [
  'WBC', 'NEUTA', 'LYMPHA', 'MONOA', 'EOSA', 'BASOA',
  'RBC', 'HB', 'HCT', 'MCV', 'MCH', 'MCHC', 'RDWCV', 'RDWSD',
  'PLT', 'MPV', 'PDW', 'PLTCT', 'PLCC', 'PLCR',
];

function getFbcOrderIndex(testCode: string | undefined) {
  const index = FBC_TEST_ORDER.indexOf((testCode || '').toUpperCase());
  return index === -1 ? 999 : index;
}

const PatientRecord = () => {
  const { patientId } = useParams();
  const navigate = useNavigate();
  const { primaryRole, profile } = useAuth();
  const layoutRole = primaryRole || 'doctor';
  const queryClient = useQueryClient();
  const [addendumTarget, setAddendumTarget] = useState<string | null>(null);
  const [addendumText, setAddendumText] = useState('');

  const createAddendum = useMutation({
    mutationFn: ({ noteId, text }: { noteId: string; text: string }) => soapNoteService.createAddendum(noteId, text),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patient-chart', patientId] });
      setAddendumTarget(null);
      setAddendumText('');
      toast.success('Signed addendum recorded');
    },
    onError: (error: any) => toast.error(error?.response?.data?.message || 'Failed to record addendum'),
  });

  const { data: chart, isLoading: chartLoading } = useQuery({
    queryKey: ['patient-chart', patientId],
    queryFn: () => patientService.getChart(patientId!),
    enabled: !!patientId,
  });

  const fetchLisResults = useMutation({
    mutationFn: (orderId: string) => ordersAPI.fetchLisResults(orderId),
    onSuccess: (data) => {
      toast.success(`Imported ${data.imported || 0} LIS result${data.imported === 1 ? '' : 's'}`);
      queryClient.invalidateQueries({ queryKey: ['patient-chart', patientId] });
    },
    onError: () => toast.error('Could not fetch LIS results'),
  });

  const syncLisPayment = useMutation({
    mutationFn: (orderId: string) => ordersAPI.syncLisPayment(orderId),
    onSuccess: (data) => {
      showLisSyncResult(data, 'Payment');
      queryClient.invalidateQueries({ queryKey: ['patient-chart', patientId] });
    },
    onError: () => toast.error('Could not sync payment to LIS'),
  });

  const syncToLis = useMutation({
    mutationFn: (orderId: string) => ordersAPI.syncToLis(orderId),
    onSuccess: (data) => {
      showLisSyncResult(data);
      queryClient.invalidateQueries({ queryKey: ['patient-chart', patientId] });
    },
    onError: () => toast.error('Could not sync order to LIS'),
  });

  if (chartLoading) {
    return (
      <RoleLayout title="Patient record" subtitle="Loading clinical history" role={layoutRole} userName={profile?.fullName}>
        <div className="space-y-4" aria-busy="true" aria-label="Loading patient record">
          <div className="flex items-center gap-3 rounded-lg border bg-card p-4">
            <Skeleton className="h-11 w-11 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-32" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-20 rounded-lg" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-lg" />
        </div>
      </RoleLayout>
    );
  }

  if (!chart?.patient) {
    return (
      <RoleLayout title="Patient record" role={layoutRole} userName={profile?.fullName}>
        <div className="rounded-lg border bg-card">
          <EmptyState
            icon={User}
            title="Patient not found"
            description="The record may have been merged or the link is wrong. Search for the patient again."
            action={
              <Button variant="outline" className="h-10" onClick={() => navigate(-1)}>
                <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                Go back
              </Button>
            }
          />
        </div>
      </RoleLayout>
    );
  }

  const patient = chart.patient;
  const restricted = chart.restricted === true;
  const consultations = chart.consultations || [];
  const prescriptions = chart.prescriptions || [];
  const soapNotes = chart.soapNotes || [];
  const orders = chart.orders || [];
  const vitalsHistory = chart.vitalsHistory || [];
  const summary = chart.summary || {};

  const getFlagColor = (flag: string) => {
    switch (flag) {
      case 'critical_high':
      case 'critical_low':
        return 'text-critical bg-critical/10 border-critical/30';
      case 'high':
      case 'low':
        return 'text-warning bg-warning/10 border-warning/30';
      default:
        return 'text-foreground bg-transparent border-transparent';
    }
  };

  const getFlagLabel = (flag: string) => {
    switch (flag) {
      case 'critical_high': return 'Critical high';
      case 'critical_low': return 'Critical low';
      case 'high': return 'High';
      case 'low': return 'Low';
      default: return null;
    }
  };

  const getAllFlaggedResults = () => {
    const flagged: any[] = [];
    orders.forEach((order: any) => {
      if (!order.results) return;
      order.results.forEach((result: any) => {
        if (result.flag && result.flag !== 'normal') {
          flagged.push({ ...result, orderNumber: order.orderNumber, orderId: order._id });
        }
      });
    });
    flagged.sort((a: any, b: any) => {
      const priority: Record<string, number> = { critical_high: 0, critical_low: 0, high: 1, low: 1 };
      return (priority[a.flag] ?? 2) - (priority[b.flag] ?? 2);
    });
    return flagged;
  };

  const getStatusBadge = (status: string) => {
    const statusMap: Record<string, { variant: BadgeProps['variant']; label: string }> = {
      completed: { variant: 'success', label: 'Completed' },
      pending_collection: { variant: 'info', label: 'Awaiting sample' },
      processing: { variant: 'info', label: 'Processing' },
      cancelled: { variant: 'neutral', label: 'Cancelled' },
      awaiting_payment: { variant: 'warning', label: 'Unpaid' },
      paid: { variant: 'success', label: 'Paid' },
    };
    const config = statusMap[status] || { variant: 'neutral' as const, label: toSentence(status) };
    return <Badge variant={config.variant} className="whitespace-nowrap">{config.label}</Badge>;
  };

  const groupResultsByPanel = (order: any) => {
    const panels: Record<string, { name: string; tests: any[] }> = {};
    const standalone: any[] = [];
    const orderedTests = [...(order.orderTests || [])].sort((a: any, b: any) => {
      if (a.panelCode === 'FBC' && b.panelCode === 'FBC') return getFbcOrderIndex(a.testCode) - getFbcOrderIndex(b.testCode);
      return 0;
    });
    orderedTests.forEach((test: any) => {
      const result = order.results?.find((r: any) =>
        r.orderTestId?.toString() === test._id?.toString() ||
        (r.testCode || '').toUpperCase() === (test.testCode || '').toUpperCase()
      );
      const testWithResult = { ...test, result };
      if (test.panelCode) {
        if (!panels[test.panelCode]) panels[test.panelCode] = { name: test.panelName || test.panelCode, tests: [] };
        panels[test.panelCode].tests.push(testWithResult);
      } else {
        standalone.push(testWithResult);
      }
    });
    return { panels, standalone };
  };

  const formatDate = (date: string | Date) => new Date(date).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const formatTime = (date: string | Date) => new Date(date).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  /** One test line: name and code on the left, value + flag word on the right. */
  const renderTestRow = (test: any, idx: number) => {
    const flagLabel = test.result ? getFlagLabel(test.result.flag) : null;
    const critical = test.result?.flag === 'critical_high' || test.result?.flag === 'critical_low';
    return (
      <div key={idx} className="flex items-center justify-between gap-3 border-b py-2 last:border-b-0">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{test.testName}</p>
          <p className="text-xs text-muted-foreground">{test.testCode}</p>
        </div>
        {test.result ? (
          <div className="shrink-0 text-right">
            <p className={cn('inline-flex items-center gap-1 rounded border px-2 py-0.5 text-sm font-semibold tabular-nums', getFlagColor(test.result.flag))}>
              {critical && <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
              {test.result.value} {test.result.unit}
            </p>
            <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
              {flagLabel && <span className={cn('font-medium', critical ? 'text-critical' : 'text-warning')}>{flagLabel} · </span>}
              {test.result.referenceRange}
            </p>
          </div>
        ) : (
          <Badge variant="neutral">Pending</Badge>
        )}
      </div>
    );
  };

  const tabTrigger = 'h-10 rounded-none border-b-2 border-transparent px-3 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none';
  const tabCount = (n: number) => (
    <span className="ml-1.5 rounded bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{n}</span>
  );

  return (
    <RoleLayout title="Patient record" subtitle="Clinical history across visits" role={layoutRole} userName={profile?.fullName}>
      <div className="space-y-4">
        {/* Patient header */}
        <div className="overflow-hidden rounded-lg border bg-card">
          <PatientBanner
            patient={patient}
            showJourney={false}
            className="border-b-0"
            coverage={<InsuranceStatusBadge insurance={patient.insurance} compact className="align-middle" />}
            actions={
              <Button variant="outline" className="h-10" onClick={() => navigate(-1)}>
                <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Back
              </Button>
            }
          />
          {(patient.phone || patient.bloodType || patient.chronicConditions?.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t px-4 py-2.5 text-sm text-muted-foreground md:px-5">
              {patient.phone && (
                <span className="flex items-center gap-1 tabular-nums">
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  {patient.phone}
                </span>
              )}
              {patient.bloodType && (
                <span className="flex items-center gap-1">
                  <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
                  Blood group {patient.bloodType}
                </span>
              )}
              {patient.chronicConditions?.length > 0 && (
                <span>Long-term conditions: {patient.chronicConditions.join(', ')}</span>
              )}
            </div>
          )}
        </div>

        {/* Quick stats */}
        <StatGrid className={cn('md:grid-cols-4 xl:grid-cols-4', restricted && 'md:grid-cols-3 xl:grid-cols-3')}>
          <StatTile label="Consultations" value={summary.totalConsultations || 0} icon={Stethoscope} />
          {!restricted && <StatTile label="Prescriptions" value={summary.totalPrescriptions || 0} icon={Pill} />}
          <StatTile label="Test orders" value={summary.totalLabOrders || 0} icon={FlaskConical} />
          <StatTile label="Last visit" value={<span className="text-base">{summary.lastVisit ? formatDate(summary.lastVisit) : 'None'}</span>} icon={Calendar} />
        </StatGrid>

        {restricted && (
          <p className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
            Clinical notes are visible to doctors and nurses only.
          </p>
        )}

        {/* Main content tabs */}
        <Tabs defaultValue="timeline" className="space-y-4">
          <div className="-mx-4 overflow-x-auto border-b px-4 md:mx-0 md:px-0">
            <TabsList className="h-auto min-w-max justify-start gap-1 rounded-none bg-transparent p-0">
              <TabsTrigger value="timeline" className={tabTrigger}>
                Timeline
              </TabsTrigger>
              <TabsTrigger value="lab-results" className={tabTrigger}>
                Test results {tabCount(orders.length)}
              </TabsTrigger>
              {!restricted && (
                <>
                  <TabsTrigger value="prescriptions" className={tabTrigger}>
                    Prescriptions {tabCount(prescriptions.length)}
                  </TabsTrigger>
                  <TabsTrigger value="soap-notes" className={tabTrigger}>
                    Notes {tabCount(soapNotes.length)}
                  </TabsTrigger>
                  <TabsTrigger value="vitals" className={tabTrigger}>
                    Vitals
                  </TabsTrigger>
                  <TabsTrigger value="treatment-plans" className={tabTrigger}>
                    Treatment plans
                  </TabsTrigger>
                </>
              )}
            </TabsList>
          </div>

          {/* Timeline Tab */}
          <TabsContent value="timeline" className="space-y-3">
            {soapNotes.length === 0 && consultations.length === 0 && orders.length === 0 ? (
              <div className="rounded-lg border bg-card">
                <EmptyState icon={Clock} title="No clinical history yet" description="Visits, notes and tests appear here as they are recorded." />
              </div>
            ) : (
              <ol className="space-y-3">
                {soapNotes.map((note: any) => (
                  <li key={note._id} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-card">
                        <Stethoscope className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      </div>
                      <div className="mt-1 w-px flex-1 bg-border" />
                    </div>
                    <Panel
                      className="min-w-0 flex-1"
                      title="Consultation"
                      description={
                        <span className="tabular-nums">
                          {note.doctorId?.fullName ? `Dr. ${note.doctorId.fullName}` : 'Clinical staff'} · {formatDate(note.createdAt)} {formatTime(note.createdAt)}
                        </span>
                      }
                      bodyClassName="space-y-2 text-sm"
                    >
                      {note.chiefComplaint && <NoteLine label="Complaint">{note.chiefComplaint}</NoteLine>}
                      {note.diagnosis && <NoteLine label="Diagnosis">{note.diagnosis}</NoteLine>}
                      {note.treatmentPlan && <NoteLine label="Plan">{note.treatmentPlan}</NoteLine>}
                    </Panel>
                  </li>
                ))}

                {orders.map((order: any) => (
                  <li key={order._id} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-card">
                        <FlaskConical className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      </div>
                      <div className="mt-1 w-px flex-1 bg-border" />
                    </div>
                    <Panel
                      className="min-w-0 flex-1"
                      title={<span className="tabular-nums">{order.orderNumber}</span>}
                      description={
                        <span className="tabular-nums">
                          {formatDate(order.createdAt)} {formatTime(order.createdAt)} · Dr. {order.doctorId?.fullName || 'N/A'}
                        </span>
                      }
                      actions={getStatusBadge(order.status)}
                    >
                      <div className="flex flex-wrap gap-1">
                        {order.orderTests?.slice(0, 6).map((test: any, idx: number) => (
                          <Badge key={idx} variant="neutral" className="font-normal">{test.testName || test.testCode}</Badge>
                        ))}
                        {order.orderTests?.length > 6 && (
                          <Badge variant="neutral" className="tabular-nums">+{order.orderTests.length - 6} more</Badge>
                        )}
                      </div>
                    </Panel>
                  </li>
                ))}
              </ol>
            )}
          </TabsContent>

          {/* Lab Results Tab */}
          <TabsContent value="lab-results" className="space-y-4">
            {orders.length === 0 ? (
              <div className="rounded-lg border bg-card">
                <EmptyState icon={FlaskConical} title="No test orders yet" description="Results appear here once tests are ordered and run." />
              </div>
            ) : (() => {
              const flaggedResults = getAllFlaggedResults();
              return (
                <>
                  {flaggedResults.length > 0 && (
                    <Panel icon={AlertTriangle} title="Abnormal results" count={flaggedResults.length} className="border-warning/40">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {flaggedResults.map((r: any, idx: number) => (
                          <div key={idx} className={cn('flex items-center justify-between rounded-md border p-2.5', getFlagColor(r.flag))}>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{r.testName}</p>
                              <p className="truncate text-xs text-muted-foreground">{r.panelName || r.panelCode || r.orderNumber}</p>
                            </div>
                            <div className="ml-3 shrink-0 text-right">
                              <p className="text-sm font-semibold tabular-nums">{r.value} {r.unit}</p>
                              <p className="text-xs tabular-nums">{getFlagLabel(r.flag)} · Ref {r.referenceRange}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Panel>
                  )}

                  {orders.map((order: any) => {
                    const { panels, standalone } = groupResultsByPanel(order);
                    const hasResults = order.results?.length > 0;
                    const resultCount = order.results?.length || 0;

                    return (
                      <section key={order._id} className="rounded-lg border bg-card">
                        <header className="flex flex-col gap-3 border-b px-4 py-3 md:flex-row md:items-start md:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-semibold tabular-nums">{order.orderNumber}</h3>
                              {getStatusBadge(order.status)}
                              {order.lisSyncStatus === 'synced' && order.lisPaymentSyncStatus !== 'synced' && order.paymentStatus === 'paid' && (
                                <Badge variant="warning">Payment not sent to lab</Badge>
                              )}
                              {order.lisSyncStatus === 'synced' && order.lisPaymentSyncStatus === 'synced' && (
                                <Badge variant="neutral">Sent to lab</Badge>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                              {formatDate(order.createdAt)} · Dr. {order.doctorId?.fullName || 'N/A'}
                              {resultCount > 0 && <span> · {resultCount} results</span>}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {order.lisSyncStatus === 'failed' && (
                              <Button variant="outline" size="sm" className="h-10 gap-1.5 border-critical/40 text-critical hover:text-critical"
                                onClick={() => syncToLis.mutate(order._id)}
                                disabled={syncToLis.isPending}
                                title={order.lisSyncError || 'Retry LIS sync'}
                              >
                                {syncToLis.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
                                Not sent to lab. Retry
                              </Button>
                            )}
                            {order.lisPaymentSyncStatus === 'failed' && (
                              <Button variant="outline" size="sm" className="h-10 gap-1.5 border-warning/40 text-warning hover:text-warning"
                                onClick={() => syncLisPayment.mutate(order._id)}
                                disabled={syncLisPayment.isPending}
                                title={order.lisPaymentSyncError || 'Retry payment sync'}
                              >
                                {syncLisPayment.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
                                Retry payment
                              </Button>
                            )}
                            {order.lisSyncStatus === 'synced' && (
                              <Button variant="outline" size="sm" className="h-10 gap-1.5"
                                onClick={() => fetchLisResults.mutate(order._id)}
                                disabled={fetchLisResults.isPending}
                                title={order.lisResultsFetchedAt ? `Last fetched ${formatDate(order.lisResultsFetchedAt)}` : 'Fetch LIS results'}
                              >
                                <RefreshCw className={cn('h-4 w-4', fetchLisResults.isPending && 'animate-spin')} aria-hidden="true" />
                                Get results
                              </Button>
                            )}
                            {order.status === 'completed' && (
                              <Button variant="outline" size="sm" className="h-10 gap-1.5"
                                onClick={() => {
                                  const reportPath = primaryRole === 'receptionist'
                                    ? `/reception/reports/${order._id}`
                                    : primaryRole === 'nurse'
                                      ? `/nurse/reports/${order._id}`
                                      : `/lab/reports/${order._id}`;
                                  navigate(reportPath);
                                }}
                              >
                                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                                Report
                              </Button>
                            )}
                          </div>
                        </header>
                        <div className="space-y-3 p-4">
                          {Object.entries(panels).map(([code, panel]: [string, any]) => {
                            const flaggedCount = panel.tests.filter((t: any) => t.result?.flag && t.result.flag !== 'normal').length;
                            return (
                              <Collapsible key={code} defaultOpen={flaggedCount > 0}>
                                <CollapsibleTrigger asChild>
                                  <button
                                    type="button"
                                    className="flex min-h-10 w-full items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                  >
                                    <ChevronDown className="collapsible-icon h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                    <span className="text-sm font-medium">{panel.name}</span>
                                    <span className="ml-auto text-xs tabular-nums text-muted-foreground">{panel.tests.length} tests</span>
                                    {flaggedCount > 0 && (
                                      <Badge variant="warning" className="tabular-nums">{flaggedCount} abnormal</Badge>
                                    )}
                                  </button>
                                </CollapsibleTrigger>
                                <CollapsibleContent className="space-y-1 pl-3 pt-2 md:pl-6">
                                  {panel.tests.map(renderTestRow)}
                                </CollapsibleContent>
                              </Collapsible>
                            );
                          })}

                          {standalone.length > 0 && (
                            <div className="space-y-1">
                              {standalone.map(renderTestRow)}
                            </div>
                          )}

                          {!hasResults && order.orderTests?.length === 0 && (
                            <p className="py-4 text-center text-sm text-muted-foreground">No tests recorded for this order</p>
                          )}
                        </div>
                      </section>
                    );
                  })}
                </>
              );
            })()}
          </TabsContent>

          {!restricted && (
            <>
              {/* Prescriptions Tab */}
              <TabsContent value="prescriptions" className="space-y-3">
                {prescriptions.length === 0 ? (
                  <div className="rounded-lg border bg-card">
                    <EmptyState icon={Pill} title="No prescriptions yet" description="Prescriptions written for this patient appear here." />
                  </div>
                ) : (
                  prescriptions.map((p: any) => (
                    <Panel
                      key={p._id}
                      title={<span className="tabular-nums">{p.prescriptionNumber}</span>}
                      description={
                        <span className="tabular-nums">
                          Dr. {p.prescribedBy?.fullName || p.doctorId?.fullName || 'N/A'} · {formatDate(p.createdAt)}
                        </span>
                      }
                      actions={<Badge variant={p.isPaid ? 'success' : 'warning'}>{p.isPaid ? 'Paid' : 'Unpaid'}</Badge>}
                      flush
                    >
                      {p.items?.map((item: any, idx: number) => (
                        <div key={idx} className="flex items-start gap-3 border-b px-4 py-3 last:border-b-0">
                          <Pill className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium">{item.medicationName}</p>
                            <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                              {[item.dosage, item.frequency, item.duration].filter(Boolean).join(' · ')}
                            </p>
                            {item.route && (
                              <p className="text-xs text-muted-foreground">Route: {item.route}</p>
                            )}
                            {item.instructions && (
                              <p className="mt-1 text-xs text-muted-foreground">{item.instructions}</p>
                            )}
                          </div>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{item.quantity} units</span>
                        </div>
                      ))}
                    </Panel>
                  ))
                )}
              </TabsContent>

              {/* SOAP Notes Tab */}
              <TabsContent value="soap-notes" className="space-y-3">
                {soapNotes.length === 0 ? (
                  <div className="rounded-lg border bg-card">
                    <EmptyState icon={FileText} title="No notes yet" description="Consultation notes appear here once a doctor writes them." />
                  </div>
                ) : (
                  soapNotes.map((note: any) => (
                    <Panel
                      key={note._id}
                      icon={Stethoscope}
                      title={note.addendumTo ? 'Signed addendum' : 'Consultation note'}
                      description={
                        <span className="tabular-nums">
                          {note.doctorId?.fullName ? `Dr. ${note.doctorId.fullName}` : 'Clinical staff'} · {formatDate(note.createdAt)} {formatTime(note.createdAt)}
                        </span>
                      }
                      actions={
                        <>
                          {note.isSigned && <Badge variant="success">Signed</Badge>}
                          {note.isSigned && !note.addendumTo && ['admin', 'doctor', 'specialist'].includes((primaryRole || '').toLowerCase()) && (
                            <Button size="sm" variant="outline" className="h-10" onClick={() => setAddendumTarget(note._id)}>
                              Add correction
                            </Button>
                          )}
                        </>
                      }
                      bodyClassName="space-y-3"
                    >
                      {note.addendumText && (
                        <NoteBlock label="Addendum" tone="warning">{note.addendumText}</NoteBlock>
                      )}
                      {note.chiefComplaint && <NoteBlock label="Subjective">{note.chiefComplaint}</NoteBlock>}
                      {note.historyPresentIllness && (
                        <NoteBlock label="History of present illness">{note.historyPresentIllness}</NoteBlock>
                      )}
                      {note.vitalSigns && (
                        <NoteBlock label="Objective: vitals">
                          <div className="mt-1 grid grid-cols-2 gap-2 tabular-nums md:grid-cols-3">
                            {note.vitalSigns.bloodPressure && <div><span className="text-muted-foreground">BP:</span> <span className="font-medium">{note.vitalSigns.bloodPressure}</span></div>}
                            {note.vitalSigns.temperature && <div><span className="text-muted-foreground">Temp:</span> <span className="font-medium">{note.vitalSigns.temperature}&deg;C</span></div>}
                            {note.vitalSigns.heartRate && <div><span className="text-muted-foreground">HR:</span> <span className="font-medium">{note.vitalSigns.heartRate} bpm</span></div>}
                            {note.vitalSigns.respiratoryRate && <div><span className="text-muted-foreground">RR:</span> <span className="font-medium">{note.vitalSigns.respiratoryRate}</span></div>}
                            {note.vitalSigns.weight && <div><span className="text-muted-foreground">Weight:</span> <span className="font-medium">{note.vitalSigns.weight} kg</span></div>}
                            {note.vitalSigns.oxygenSaturation && <div><span className="text-muted-foreground">SpO2:</span> <span className="font-medium">{note.vitalSigns.oxygenSaturation}%</span></div>}
                          </div>
                        </NoteBlock>
                      )}
                      {note.diagnosis && <NoteBlock label="Assessment">{note.diagnosis}</NoteBlock>}
                      {note.assessment && <NoteBlock label="Clinical assessment">{note.assessment}</NoteBlock>}
                      {note.treatmentPlan && <NoteBlock label="Plan">{note.treatmentPlan}</NoteBlock>}
                    </Panel>
                  ))
                )}
              </TabsContent>

              {/* Vitals Tab */}
              <TabsContent value="vitals" className="space-y-3">
                {vitalsHistory.length === 0 ? (
                  <div className="rounded-lg border bg-card">
                    <EmptyState icon={Activity} title="No vitals recorded yet" description="Vitals appear here after nurse triage." />
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-lg border bg-card">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="bg-muted/50">
                          <tr className="border-b text-left">
                            {['Date', 'BP', 'Temp', 'HR', 'RR', 'Weight', 'SpO2', 'BMI'].map((h) => (
                              <th key={h} className="whitespace-nowrap px-4 py-2.5 text-xs font-medium text-muted-foreground">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y tabular-nums">
                          {vitalsHistory.map((v: any, idx: number) => (
                            <tr key={idx} className="hover:bg-muted/40">
                              <td className="whitespace-nowrap px-4 py-2.5 font-medium">{formatDate(v.date)}</td>
                              <td className="whitespace-nowrap px-4 py-2.5">{v.vitalSigns?.bloodPressure || '—'}</td>
                              <td className="whitespace-nowrap px-4 py-2.5">{v.vitalSigns?.temperature ? `${v.vitalSigns.temperature}°C` : '—'}</td>
                              <td className="whitespace-nowrap px-4 py-2.5">{v.vitalSigns?.heartRate ? `${v.vitalSigns.heartRate} bpm` : '—'}</td>
                              <td className="whitespace-nowrap px-4 py-2.5">{v.vitalSigns?.respiratoryRate || '—'}</td>
                              <td className="whitespace-nowrap px-4 py-2.5">{v.vitalSigns?.weight ? `${v.vitalSigns.weight} kg` : '—'}</td>
                              <td className="whitespace-nowrap px-4 py-2.5">{v.vitalSigns?.oxygenSaturation ? `${v.vitalSigns.oxygenSaturation}%` : '—'}</td>
                              <td className="whitespace-nowrap px-4 py-2.5">{v.vitalSigns?.bmi || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </TabsContent>

              {/* Treatment Plans Tab */}
              <TabsContent value="treatment-plans" className="space-y-3">
                <PatientTreatmentPlans patientId={patient._id} />
              </TabsContent>
            </>
          )}
        </Tabs>
      </div>
      <Dialog open={!!addendumTarget} onOpenChange={(open) => { if (!open) { setAddendumTarget(null); setAddendumText(''); } }}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-lg">
          <DialogHeader>
            <DialogTitle>Add correction to signed note</DialogTitle>
            <DialogDescription>The original note stays unchanged. This correction is signed and timestamped separately.</DialogDescription>
          </DialogHeader>
          <Textarea value={addendumText} onChange={(event) => setAddendumText(event.target.value)} rows={5} placeholder="State the correction and the clinical reason" />
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" className="h-10" onClick={() => { setAddendumTarget(null); setAddendumText(''); }}>Cancel</Button>
            <Button
              className="h-10"
              onClick={() => addendumTarget && createAddendum.mutate({ noteId: addendumTarget, text: addendumText.trim() })}
              disabled={!addendumText.trim() || createAddendum.isPending}
            >
              {createAddendum.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Sign addendum
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
};

/** Short labelled line inside a timeline card */
function NoteLine({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p>
      <span className="font-medium text-muted-foreground">{label}:</span> {children}
    </p>
  );
}

/** Labelled block in a SOAP note. Neutral by default; warning for an addendum. */
function NoteBlock({ label, tone, children }: { label: string; tone?: 'warning'; children: ReactNode }) {
  return (
    <div className={cn('rounded-md border p-3 text-sm', tone === 'warning' ? 'border-warning/30 bg-warning/10' : 'bg-muted/30')}>
      <p className={cn('text-xs font-medium', tone === 'warning' ? 'text-warning' : 'text-muted-foreground')}>{label}</p>
      <div className="mt-1 whitespace-pre-wrap">{children}</div>
    </div>
  );
}

export default PatientRecord;
