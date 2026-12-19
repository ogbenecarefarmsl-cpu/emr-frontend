import { useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { toast } from 'sonner';
import { 
  FlaskConical, 
  CheckCircle, 
  XCircle, 
  Search,
  AlertCircle,
  Clock
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getPatientAgeDisplay } from '@/utils/orderHelpers';

interface UnmatchedResult {
  /** Server queue index (stable for the backend's lifetime). */
  index: number;
  /** Persistent id; sent with the index so a stale index never hits the wrong entry. */
  id?: string;
  machineId: string;
  machineName: string;
  protocol: string;
  parsedResults: Array<{
    testCode: string;
    testName: string;
    value: string;
    unit?: string;
    referenceRange?: string;
    abnormalFlag?: string;
  }>;
  receivedAt: string;
  position?: number;
  status: 'pending' | 'matched' | 'rejected';
}

export default function MatchResults() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  // Server-side queue index of the selected entry (never the list position)
  const [selectedResult, setSelectedResult] = useState<number | null>(null);
  const [sampleId, setSampleId] = useState('');
  const [orderSearch, setOrderSearch] = useState('');

  // Fetch unmatched results
  const { data: unmatchedResults = [], isLoading } = useQuery({
    queryKey: ['unmatched-results'],
    queryFn: async () => {
      const response = await api.get('/hl7/unmatched-results');
      return response.data as UnmatchedResult[];
    },
    refetchInterval: 5000, // Poll every 5 seconds for new results
  });

  // Find the order by EXACT specimen ID (SMP-...) or EXACT order number.
  // A partial match could attach analyzer results to the wrong patient.
  const { data: searchedOrder, isLoading: searchLoading } = useQuery({
    queryKey: ['order-search', orderSearch],
    queryFn: async () => {
      const term = orderSearch.trim();
      if (!term) return null;

      // 1) Specimen ID -> its order
      try {
        const sampleRes = await api.get(`/samples/by-sample-id/${encodeURIComponent(term)}`);
        const sampleOrderId = sampleRes.data?.orderId?._id || sampleRes.data?.orderId;
        if (sampleOrderId) {
          const orderRes = await api.get(`/orders/${sampleOrderId}`);
          if (orderRes.data) return orderRes.data;
        }
      } catch {
        // not a specimen ID; fall through to order number
      }

      // 2) Exact order number (search is a regex server-side: escape + anchor, then re-check)
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const response = await api.get('/orders', { params: { search: `^${escaped}$`, limit: 5 } });
      const rows: any[] = response.data?.data || [];
      const exact = rows.filter((o) => String(o.orderNumber || '').toLowerCase() === term.toLowerCase());
      return exact.length === 1 ? exact[0] : null;
    },
    enabled: orderSearch.trim().length > 0,
  });

  // Match result mutation
  const matchMutation = useMutation({
    mutationFn: async ({ resultIndex, resultId, orderId }: { resultIndex: number; resultId?: string; orderId: string }) => {
      const response = await api.post('/hl7/match-result', { resultIndex, resultId, orderId });
      if (response.data && response.data.success === false) {
        throw Object.assign(new Error(response.data.message || 'Match failed'), {
          response: { data: { message: response.data.message } },
        });
      }
      return response.data;
    },
    onSuccess: () => {
      toast.success('Results attached to the order. Verify them before release.');
      queryClient.invalidateQueries({ queryKey: ['unmatched-results'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      setSelectedResult(null);
      setSampleId('');
      setOrderSearch('');
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to match results');
    },
  });

  // Reject result mutation
  const rejectMutation = useMutation({
    mutationFn: async ({ resultIndex, resultId }: { resultIndex: number; resultId?: string }) => {
      const response = await api.post(`/hl7/reject-result/${resultIndex}`, undefined, {
        params: resultId ? { resultId } : undefined,
      });
      return response.data;
    },
    onSuccess: () => {
      toast.success('Result rejected');
      queryClient.invalidateQueries({ queryKey: ['unmatched-results'] });
      setSelectedResult(null);
    },
    onError: (error: any) => {
      toast.error(error.response?.data?.message || 'Failed to reject result');
    },
  });

  const handleSearch = () => {
    setOrderSearch(sampleId);
  };

  const selectedResultData =
    selectedResult !== null ? unmatchedResults.find((r) => r.index === selectedResult) ?? null : null;

  const handleMatch = () => {
    if (!selectedResultData || !searchedOrder) {
      toast.error('Please select a result and search for an order');
      return;
    }
    const orderId = searchedOrder._id || searchedOrder.id;
    if (!orderId) {
      toast.error('Order has no id');
      return;
    }

    matchMutation.mutate({
      resultIndex: selectedResultData.index,
      resultId: selectedResultData.id,
      orderId,
    });
  };

  const handleReject = () => {
    if (!selectedResultData) return;
    if (confirm('Are you sure you want to reject this result? This cannot be undone.')) {
      rejectMutation.mutate({ resultIndex: selectedResultData.index, resultId: selectedResultData.id });
    }
  };

  return (
    <RoleLayout
      title="Match Analyzer Results"
      subtitle="Link incoming results to patient samples"
      role="lab_tech"
      userName={profile?.fullName}
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Unmatched Results */}
        <div>
          <Card className="p-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold flex items-center gap-2">
                <FlaskConical className="w-5 h-5" />
                Pending Results
              </h3>
              <Badge variant="secondary">
                {unmatchedResults.length} unmatched
              </Badge>
            </div>

            {isLoading ? (
              <div className="text-center py-8 text-muted-foreground">
                Loading...
              </div>
            ) : unmatchedResults.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <CheckCircle className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>No pending results</p>
                <p className="text-sm">All results have been matched</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[600px] overflow-y-auto">
                {unmatchedResults.map((result) => (
                  <button
                    key={result.id || result.index}
                    onClick={() => setSelectedResult(result.index)}
                    className={cn(
                      'w-full text-left p-4 rounded-lg border transition-colors',
                      selectedResult === result.index
                        ? 'bg-primary/10 border-primary'
                        : 'hover:bg-muted/50'
                    )}
                  >
                    <div className="flex items-start justify-between mb-2">
                      <div>
                        <p className="font-medium">{result.machineName}</p>
                        <p className="text-sm text-muted-foreground">
                          {result.protocol} • {result.parsedResults.length} tests
                        </p>
                      </div>
                      {result.position && (
                        <Badge variant="outline">Pos {result.position}</Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Clock className="w-3 h-3" />
                      {new Date(result.receivedAt).toLocaleString()}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1">
                      {result.parsedResults.slice(0, 5).map((test, i) => (
                        <Badge key={i} variant="secondary" className="text-xs">
                          {test.testCode}
                        </Badge>
                      ))}
                      {result.parsedResults.length > 5 && (
                        <Badge variant="secondary" className="text-xs">
                          +{result.parsedResults.length - 5} more
                        </Badge>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Right: Matching Interface */}
        <div>
          <Card className="p-4">
            <h3 className="font-semibold mb-4">Match to Sample</h3>

            {selectedResultData ? (
              <div className="space-y-4">
                {/* Selected Result Details */}
                <div className="bg-muted rounded-lg p-4">
                  <p className="font-medium mb-2">{selectedResultData.machineName}</p>
                  <div className="space-y-1 text-sm">
                    {selectedResultData.parsedResults.map((test, i) => (
                      <div key={i} className="flex justify-between">
                        <span className="text-muted-foreground">{test.testCode}:</span>
                        <span className="font-medium">
                          {test.value} {test.unit}
                          {test.abnormalFlag && (
                            <Badge variant="destructive" className="ml-2 text-xs">
                              {test.abnormalFlag}
                            </Badge>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Sample ID Search */}
                <div>
                  <label className="text-sm font-medium mb-2 block">
                    Specimen ID or order number (exact)
                  </label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="SMP-YYYYMMDD-#### or order number"
                      value={sampleId}
                      onChange={(e) => setSampleId(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                    />
                    <Button onClick={handleSearch} disabled={searchLoading}>
                      <Search className="w-4 h-4" />
                    </Button>
                  </div>
                </div>

                {/* Order Details */}
                {searchedOrder && (() => {
                  const patient = typeof searchedOrder.patientId === 'object' ? searchedOrder.patientId : null;
                  const tests: any[] = searchedOrder.order_tests || searchedOrder.tests || [];
                  return (
                    <div className="bg-status-normal/10 border border-status-normal rounded-lg p-4">
                      <div className="flex items-start gap-3">
                        <CheckCircle className="w-5 h-5 text-status-normal flex-shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <p className="font-medium">
                            {patient ? `${patient.firstName || ''} ${patient.lastName || ''}`.trim() : 'Unknown patient'}
                            {patient?.patientId && (
                              <span className="ml-2 font-mono text-xs text-muted-foreground">{patient.patientId}</span>
                            )}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {patient?.gender ? (String(patient.gender).toLowerCase().startsWith('m') ? 'Male' : 'Female') : 'Sex not recorded'} •
                            Age: {getPatientAgeDisplay(patient)}
                          </p>
                          <p className="text-sm text-muted-foreground mt-1">
                            Order: {searchedOrder.orderNumber} · {searchedOrder.status}
                          </p>
                          <div className="flex flex-wrap gap-1 mt-2">
                            {tests.map((test: any, i: number) => (
                              <Badge key={i} variant="outline" className="text-xs">
                                {test.testCode || test.test_code}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {orderSearch && !searchedOrder && !searchLoading && (
                  <div className="bg-destructive/10 border border-destructive rounded-lg p-4">
                    <div className="flex items-start gap-3">
                      <AlertCircle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium">Order not found</p>
                        <p className="text-sm text-muted-foreground">
                          No single order matches specimen ID or order number "{orderSearch}" exactly
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div className="flex gap-3 pt-4 border-t">
                  <Button
                    onClick={handleMatch}
                    disabled={!searchedOrder || matchMutation.isPending}
                    className="flex-1"
                  >
                    <CheckCircle className="w-4 h-4 mr-2" />
                    Confirm Match
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={handleReject}
                    disabled={rejectMutation.isPending}
                  >
                    <XCircle className="w-4 h-4 mr-2" />
                    Reject
                  </Button>
                </div>
              </div>
            ) : (
              <div className="text-center py-12 text-muted-foreground">
                <FlaskConical className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>Select a result to match</p>
                <p className="text-sm">Choose from the pending results list</p>
              </div>
            )}
          </Card>
        </div>
      </div>
    </RoleLayout>
  );
}

