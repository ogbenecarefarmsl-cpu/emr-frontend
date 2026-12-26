import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ordersAPI, visitsAPI } from '@/services/api';
import { cn } from '@/lib/utils';
import { showLisSyncResult } from '@/utils/lisSyncResult';
import { Check, ChevronsUpDown, FlaskConical, Loader2, RefreshCw, Search, Send, X } from 'lucide-react';

/** "awaiting_payment" -> "Awaiting payment" */
const toSentence = (value: unknown) => {
  const text = String(value ?? '').replace(/_/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

interface LisOrderable {
  _id?: string;
  code: string;
  name: string;
  price: number;
  isPanel?: boolean;
  category?: string;
  panelComponents?: Array<{ testCode: string; testName: string }>;
}

const patientName = (visit: any) => {
  const patient = visit?.patientId || visit?.patient;
  const name = `${patient?.firstName || ''} ${patient?.lastName || ''}`.trim();
  return name || 'Unnamed patient';
};

const patientId = (visit: any) => {
  const patient = visit?.patientId || visit?.patient;
  return typeof patient === 'string' ? patient : patient?._id || patient?.id || '';
};

export default function NurseLabRequestsPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [visitId, setVisitId] = useState('');
  const [visitPickerOpen, setVisitPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [priority, setPriority] = useState<'routine' | 'urgent' | 'stat'>('routine');
  const [notes, setNotes] = useState('');
  const [selectedTests, setSelectedTests] = useState<LisOrderable[]>([]);

  const {
    data: visits = [],
    isLoading: visitsLoading,
    isFetching: visitsFetching,
    isError: visitsError,
    error: visitsLoadError,
    refetch: refetchVisits,
  } = useQuery({
    queryKey: ['visits', 'nurse-lab-request-candidates'],
    queryFn: () => visitsAPI.getNurseOrderCandidates(),
    staleTime: 10 * 1000,
    refetchInterval: 30 * 1000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const {
    data: lisCatalog = [],
    isLoading: catalogLoading,
    isError: catalogError,
    error: catalogLoadError,
  } = useQuery({
    queryKey: ['orders', 'lis-catalog'],
    queryFn: () => ordersAPI.getLisCatalog(),
    staleTime: 5 * 60 * 1000,
  });

  const activeVisits = useMemo(() => {
    const list = Array.isArray(visits) ? visits : visits?.data || [];
    return [...list].sort(
      (a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
    );
  }, [visits]);

  const selectedVisit = activeVisits.find((visit: any) => (visit._id || visit.id) === visitId);
  const selectedPatientId = patientId(selectedVisit);

  // Fetch existing orders for the selected visit
  const { data: existingOrders = [] } = useQuery({
    queryKey: ['orders', 'visit', visitId],
    queryFn: () => ordersAPI.getAll({ visitId, limit: 50 }),
    enabled: !!visitId,
    staleTime: 10 * 1000,
  });

  const filteredCatalog = useMemo(() => {
    const list = Array.isArray(lisCatalog) ? lisCatalog : [];
    const query = search.trim().toLowerCase();
    if (!query) return list.slice(0, 40);
    return list
      .filter((item: LisOrderable) =>
        item.code?.toLowerCase().includes(query) ||
        item.name?.toLowerCase().includes(query) ||
        item.category?.toLowerCase().includes(query),
      )
      .slice(0, 80);
  }, [lisCatalog, search]);

  const subtotal = selectedTests.reduce((sum, test) => sum + Number(test.price || 0), 0);

  const createLabOrder = useMutation({
    mutationFn: async () => {
      if (!selectedVisit || !selectedPatientId) {
        throw new Error('Select a patient visit before creating the test order');
      }
      if (selectedTests.length === 0) {
        throw new Error('Select at least one test or panel');
      }

      return ordersAPI.create({
        patientId: selectedPatientId,
        visitId,
        orderType: 'lab',
        priority,
        notes: notes.trim() || undefined,
        tests: selectedTests.map((test) => ({
          testId: test._id || test.code,
          testCode: test.code,
          testName: test.name,
          price: Number(test.price || 0),
          panelCode: test.isPanel ? test.code : undefined,
          panelName: test.isPanel ? test.name : undefined,
        })),
      });
    },
    onSuccess: (order: any) => {
      toast.success(`${order?.orderNumber || 'Order'} sent to reception for payment`);
      setSelectedTests([]);
      setNotes('');
      setPriority('routine');
      queryClient.invalidateQueries({ queryKey: ['orders'], exact: false });
      queryClient.invalidateQueries({ queryKey: ['visits'], exact: false });
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || error?.message || 'Failed to create test order');
    },
  });

  const retryLisSync = useMutation({
    mutationFn: (orderId: string) => ordersAPI.syncToLis(orderId),
    onSuccess: (result) => {
      showLisSyncResult(result);
      queryClient.invalidateQueries({ queryKey: ['orders', 'visit', visitId], exact: false });
    },
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || error?.message || 'Could not send to the lab. Try again, or tell the lab team.');
    },
  });

  const toggleTest = (test: LisOrderable) => {
    setSelectedTests((current) => {
      const exists = current.some((item) => item.code === test.code);
      return exists ? current.filter((item) => item.code !== test.code) : [...current, test];
    });
  };

  const removeTest = (code: string) => {
    setSelectedTests((current) => current.filter((item) => item.code !== code));
  };

  return (
    <RoleLayout
      title="Lab requests"
      subtitle="Order tests for a patient in clinic. Reception collects payment."
      role="nurse"
      userName={profile?.fullName}
    >
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Panel
            title="Patient visit"
            actions={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 text-muted-foreground"
                onClick={() => refetchVisits()}
                disabled={visitsFetching}
              >
                <RefreshCw className={cn('mr-1.5 h-4 w-4', visitsFetching && 'animate-spin')} aria-hidden="true" />
                Refresh
              </Button>
            }
            bodyClassName="space-y-4"
          >
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_180px]">
                <div className="min-w-0 space-y-2">
                  <Label>Patient in triage or clinic</Label>
                  {visitsError && (
                    <div role="alert" className="rounded-md border border-critical/30 bg-critical/10 px-3 py-2 text-sm text-critical">
                      {(visitsLoadError as any)?.response?.data?.message
                        || (visitsLoadError as any)?.message
                        || 'Could not load patients in clinic.'}{' '}
                      Use Refresh to try again.
                    </div>
                  )}
                  <Popover open={visitPickerOpen} onOpenChange={setVisitPickerOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        role="combobox"
                        aria-expanded={visitPickerOpen}
                        className="h-10 w-full justify-between font-normal"
                        disabled={visitsLoading}
                      >
                        <span className="truncate">
                          {visitsLoading
                            ? 'Loading patients'
                            : selectedVisit
                              ? `${patientName(selectedVisit)} · ${selectedVisit.visitNumber || 'No visit number'}`
                              : 'Choose a patient by name, ID or visit number'}
                        </span>
                        {visitsLoading
                          ? <Loader2 className="ml-2 h-4 w-4 shrink-0 animate-spin" />
                          : <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
                      <Command>
                        <CommandInput placeholder="Find patient or visit" />
                        <CommandList>
                          <CommandEmpty>
                            {activeVisits.length === 0
                              ? 'No patients in triage or clinic at this branch right now.'
                              : 'No matching patient visit.'}
                          </CommandEmpty>
                          <CommandGroup heading={`${activeVisits.length} patients in clinic`}>
                            {activeVisits.map((visit: any) => {
                              const id = visit._id || visit.id;
                              const patient = visit.patientId || visit.patient;
                              const searchableValue = [
                                patientName(visit),
                                patient?.patientId,
                                patient?.phone,
                                visit.visitNumber,
                              ].filter(Boolean).join(' ');

                              return (
                                <CommandItem
                                  key={id}
                                  value={searchableValue}
                                  onSelect={() => {
                                    setVisitId(id);
                                    setVisitPickerOpen(false);
                                  }}
                                  className="items-start gap-2 py-2.5"
                                >
                                  <Check className={cn('mt-0.5 h-4 w-4 shrink-0', visitId === id ? 'opacity-100' : 'opacity-0')} />
                                  <div className="min-w-0">
                                    <p className="truncate font-medium">{patientName(visit)}</p>
                                    <p className="truncate text-xs text-muted-foreground">
                                      {[patient?.patientId, visit.visitNumber, (visit.status || '').replace(/_/g, ' ')]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </p>
                                  </div>
                                  {visit.consultationCoverageType === 'insurance' && (
                                    <Badge variant="info" className="ml-auto shrink-0">Insurance</Badge>
                                  )}
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="space-y-2">
                  <Label>Priority</Label>
                  <Select value={priority} onValueChange={(value: 'routine' | 'urgent' | 'stat') => setPriority(value)}>
                    <SelectTrigger className="h-10">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="routine">Routine</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                      <SelectItem value="stat">STAT</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {selectedVisit && (
                <div className="rounded-md border bg-muted/40 p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{patientName(selectedVisit)}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">{selectedVisit.visitNumber}</span>
                    <Badge variant="neutral">{toSentence(selectedVisit.status)}</Badge>
                  </div>
                  {selectedVisit.chiefComplaint && (
                    <p className="mt-2 text-muted-foreground">{selectedVisit.chiefComplaint}</p>
                  )}
                </div>
              )}
          </Panel>

          {/* Existing orders for this visit */}
          {visitId && (
            <Panel icon={FlaskConical} title="Orders on this visit" count={existingOrders.length} flush>
                {existingOrders.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-muted-foreground">No orders yet for this visit.</p>
                ) : (
                  <div>
                    {existingOrders.map((order: any) => (
                      <div key={order._id} className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 last:border-b-0">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium tabular-nums">{order.orderNumber}</span>
                            <Badge variant="neutral">{toSentence(order.orderType)}</Badge>
                            <Badge
                              variant={
                                order.status === 'completed' ? 'success'
                                : order.status === 'awaiting_payment' ? 'warning'
                                : 'info'
                              }
                            >
                              {toSentence(order.status)}
                            </Badge>
                          </div>
                          {order.order_tests?.length > 0 && (
                            <p className="mt-1 truncate text-xs text-muted-foreground">
                              {order.order_tests.map((t: any) => t.testName).join(', ')}
                            </p>
                          )}
                        </div>
                        {order.priority && order.priority !== 'routine' && (
                          <Badge variant={order.priority === 'stat' ? 'critical' : 'warning'}>
                            {order.priority === 'stat' ? 'STAT' : String(order.priority).charAt(0).toUpperCase() + String(order.priority).slice(1)}
                          </Badge>
                        )}
                        {order.lisSyncStatus === 'failed' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-9 text-critical hover:text-critical"
                            onClick={() => retryLisSync.mutate(order._id)}
                            disabled={retryLisSync.isPending}
                          >
                            <RefreshCw className={cn('mr-1.5 h-4 w-4', retryLisSync.isPending && 'animate-spin')} aria-hidden="true" />
                            Not sent to lab. Retry
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
            </Panel>
          )}

          <Panel title="Tests and panels" bodyClassName="space-y-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Filter tests by code or name"
                  aria-label="Filter tests"
                  className="h-10 pl-9"
                />
              </div>

              <ScrollArea className="h-[calc(100vh-430px)] min-h-[320px] rounded-md border">
                {catalogLoading ? (
                  <div className="space-y-4 p-4" aria-busy="true" aria-label="Loading tests">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="flex items-center justify-between gap-3">
                        <div className="flex-1 space-y-1.5">
                          <Skeleton className="h-4 w-1/2" />
                          <Skeleton className="h-3 w-1/4" />
                        </div>
                        <Skeleton className="h-4 w-16" />
                      </div>
                    ))}
                  </div>
                ) : catalogError ? (
                  <div role="alert" className="m-3 rounded-md border border-critical/30 bg-critical/10 p-3 text-sm text-critical">
                    {(catalogLoadError as any)?.response?.data?.message || (catalogLoadError as any)?.message || 'Could not load the test list.'}{' '}
                    Reload the page to try again.
                  </div>
                ) : filteredCatalog.length === 0 ? (
                  <EmptyState
                    icon={Search}
                    title="No matching tests"
                    description="Try a shorter name or the test code."
                    action={search ? <Button variant="outline" className="h-10" onClick={() => setSearch('')}>Clear filter</Button> : undefined}
                  />
                ) : (
                  <div className="divide-y">
                    {filteredCatalog.map((test: LisOrderable) => {
                      const selected = selectedTests.some((item) => item.code === test.code);
                      return (
                        <button
                          key={test.code}
                          type="button"
                          onClick={() => toggleTest(test)}
                          className={cn(
                            'min-h-12 w-full px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none',
                            selected && 'bg-accent',
                          )}
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-medium">{test.name}</span>
                                <span className="text-xs tabular-nums text-muted-foreground">{test.code}</span>
                                {test.isPanel && <Badge variant="neutral">Panel</Badge>}
                              </div>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {test.category || 'Test'}{test.panelComponents?.length ? ` · ${test.panelComponents.length} tests` : ''}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-3">
                              <span className="text-sm font-semibold tabular-nums">Le {Number(test.price || 0).toLocaleString()}</span>
                              <span className={cn('flex h-6 w-6 items-center justify-center rounded-full border', selected && 'border-primary bg-primary text-primary-foreground')}>
                                {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </ScrollArea>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title="Request summary" className="xl:sticky xl:top-6" bodyClassName="space-y-4">
              <div className="space-y-2">
                <Label>Clinical notes</Label>
                <Textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Optional notes for lab and reception"
                  rows={4}
                />
              </div>

              <div className="rounded-md border">
                <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-2 text-sm font-medium">
                  <span>Selected tests</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{selectedTests.length}</span>
                </div>
                <div className="max-h-72 overflow-y-auto">
                  {selectedTests.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">No tests selected. Pick tests from the list.</p>
                  ) : (
                    selectedTests.map((test) => (
                      <div key={test.code} className="flex items-center justify-between gap-3 border-b px-3 py-2 last:border-b-0">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{test.name}</p>
                          <p className="text-xs tabular-nums text-muted-foreground">{test.code} · Le {Number(test.price || 0).toLocaleString()}</p>
                        </div>
                        <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0" onClick={() => removeTest(test.code)} aria-label={`Remove ${test.name}`}>
                          <X className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-3">
                <span className="text-sm text-muted-foreground">Patient pays at reception</span>
                <span className="font-semibold tabular-nums">Le {subtotal.toLocaleString()}</span>
              </div>

              <Button
                className="h-10 w-full"
                onClick={() => createLabOrder.mutate()}
                disabled={createLabOrder.isPending || !selectedVisit || selectedTests.length === 0}
              >
                {createLabOrder.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="mr-2 h-4 w-4" aria-hidden="true" />}
                Send to reception
              </Button>
          </Panel>
        </div>
      </div>
    </RoleLayout>
  );
}
