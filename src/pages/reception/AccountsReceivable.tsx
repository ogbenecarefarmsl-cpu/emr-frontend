import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { Input } from '@/components/ui/input';
import { ordersAPI } from '@/services/api';
import { Users, DollarSign, Eye, Search } from 'lucide-react';

export default function AccountsReceivable() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['patient-outstanding'],
    queryFn: () => ordersAPI.getPatientOutstanding(),
    staleTime: 30_000,
  });

  const patients = data?.patients || [];
  const summary = data?.summary || { totalPatients: 0, totalOutstanding: 0 };

  const filtered = patients.filter((p: any) => {
    const term = search.toLowerCase();
    return (
      p.firstName?.toLowerCase().includes(term) ||
      p.lastName?.toLowerCase().includes(term) ||
      p.patientCode?.toLowerCase().includes(term) ||
      p.phone?.includes(term)
    );
  });

  return (
    <RoleLayout title="Accounts receivable" subtitle="Patients with outstanding balances" role="receptionist">
      <div className="space-y-4">
        <StatGrid className="md:grid-cols-2 xl:grid-cols-2">
          <StatTile label="Patients owing" value={summary.totalPatients} icon={Users} />
          <StatTile
            label="Total outstanding"
            value={`Le ${summary.totalOutstanding.toLocaleString()}`}
            icon={DollarSign}
            tone={summary.totalOutstanding > 0 ? 'critical' : 'default'}
          />
        </StatGrid>

        <Panel
          title="Outstanding balances"
          count={isLoading ? undefined : filtered.length}
          flush
          actions={
            <div className="relative w-40 sm:w-64">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                placeholder="Filter patients"
                aria-label="Filter patients"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 pl-9"
              />
            </div>
          }
        >
          {isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Users}
              title={search ? 'No patients match this filter' : 'No outstanding balances'}
              description={search ? 'Clear the filter to see everyone who owes.' : 'Patients with unpaid bills show up here.'}
              action={search ? <Button variant="outline" className="h-10" onClick={() => setSearch('')}>Clear filter</Button> : undefined}
            />
          ) : (
            <div className="divide-y">
              {filtered.map((patient: any) => (
                <div key={patient.patientId} className="p-4 hover:bg-muted/50">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{patient.firstName} {patient.lastName}</span>
                        <Badge variant="neutral" className="font-mono">{patient.patientCode}</Badge>
                        {patient.phone && (
                          <span className="text-xs text-muted-foreground tabular-nums">{patient.phone}</span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground tabular-nums">
                        {patient.billCount || patient.orderCount} unpaid bill{(patient.billCount || patient.orderCount) !== 1 ? 's' : ''}
                        {patient.treatmentPlanCount > 0 ? ` (${patient.treatmentPlanCount} treatment plan${patient.treatmentPlanCount !== 1 ? 's' : ''})` : ''}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {patient.orders.slice(0, 3).map((order: any) => (
                          <Badge
                            key={order._id}
                            variant={order.paymentStatus === 'partial' ? 'warning' : 'critical'}
                            className="tabular-nums"
                          >
                            {order.billType === 'treatment_plan' ? 'Plan' : 'Order'} {order.orderNumber}: Le {order.total.toLocaleString()}
                            {order.paymentStatus === 'partial' && ` (Bal: Le ${order.balance.toLocaleString()})`}
                          </Badge>
                        ))}
                        {patient.orders.length > 3 && (
                          <Badge variant="neutral">+{patient.orders.length - 3} more</Badge>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-end sm:text-right">
                      <p className="text-lg font-semibold tabular-nums text-critical">Le {patient.totalOwed.toLocaleString()}</p>
                      <Button
                        variant="outline"
                        className="h-10"
                        onClick={() => navigate(`/reception/patients/${patient.patientId}`)}
                      >
                        <Eye className="mr-1 h-4 w-4" aria-hidden /> View patient
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </RoleLayout>
  );
}
