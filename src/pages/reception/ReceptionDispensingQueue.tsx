import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { prescriptionService } from '@/services/prescriptionService';
import { format } from 'date-fns';
import { Pill, Search, ArrowRight, Clock, CheckCircle } from 'lucide-react';

const patientName = (p: any) => p ? `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Unknown' : 'Unknown';

export default function ReceptionDispensingQueue() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');

  const { data: prescriptions = [], isLoading } = useQuery({
    queryKey: ['prescriptions', 'dispensing-queue'],
    queryFn: () => prescriptionService.findAll(),
    refetchInterval: 15000,
    staleTime: 10000,
  });

  const readyToDispense = prescriptions.filter((rx: any) => rx.isPaid && rx.status !== 'dispensed');
  const dispensed = prescriptions.filter((rx: any) => rx.status === 'dispensed');

  const groupedReadyToDispense = Object.values(
    readyToDispense.reduce((acc: Record<string, any>, rx: any) => {
      const patientId = rx.patientId?._id || rx.patientId?.patientId || 'unknown';
      if (!acc[patientId]) {
        acc[patientId] = {
          patientId,
          patient: rx.patientId,
          prescriptions: [],
          itemCount: 0,
          total: 0,
          earliestDate: rx.createdAt,
        };
      }
      acc[patientId].prescriptions.push(rx);
      acc[patientId].itemCount += (rx.items || []).length;
      acc[patientId].total += rx.actualTotalAmount || rx.totalAmount || 0;
      if (rx.createdAt && (!acc[patientId].earliestDate || new Date(rx.createdAt) < new Date(acc[patientId].earliestDate))) {
        acc[patientId].earliestDate = rx.createdAt;
      }
      return acc;
    }, {}),
  ).sort((a: any, b: any) => new Date(a.earliestDate || 0).getTime() - new Date(b.earliestDate || 0).getTime());

  const filtered = searchTerm.trim()
    ? groupedReadyToDispense.filter((group: any) => {
        const q = searchTerm.toLowerCase();
        const name = patientName(group.patient).toLowerCase();
        const num = group.prescriptions.map((rx: any) => rx.prescriptionNumber || '').join(' ').toLowerCase();
        return name.includes(q) || num.includes(q);
      })
    : groupedReadyToDispense;

  return (
    <RoleLayout
      title="Dispensing"
      subtitle="Paid prescriptions ready to dispense"
      role="receptionist"
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        <StatGrid className="md:grid-cols-3 xl:grid-cols-3">
          <StatTile
            label="Patients ready"
            value={groupedReadyToDispense.length}
            icon={Clock}
            tone={groupedReadyToDispense.length > 0 ? 'warning' : 'default'}
          />
          <StatTile label="Dispensed today" value={dispensed.length} icon={CheckCircle} />
          <StatTile label="All prescriptions" value={prescriptions.length} icon={Pill} />
        </StatGrid>

        <Panel
          title="Ready to dispense"
          count={filtered.length}
          flush
          actions={
            <div className="relative hidden w-64 sm:block">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                placeholder="Filter by name or Rx number"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 pl-9"
                aria-label="Filter prescriptions"
              />
            </div>
          }
        >
          <div className="relative border-b p-3 sm:hidden">
            <Search className="absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              placeholder="Filter by name or Rx number"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-10 pl-9"
              aria-label="Filter prescriptions"
            />
          </div>

          {isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Pill}
              title={searchTerm ? 'No matching prescriptions' : 'Nothing to dispense'}
              description={searchTerm ? 'Try another name or Rx number.' : 'Paid prescriptions show up here as soon as they are paid.'}
              action={searchTerm ? <Button variant="outline" className="h-10" onClick={() => setSearchTerm('')}>Clear filter</Button> : undefined}
            />
          ) : (
            <div>
              {filtered.map((group: any) => {
                const pName = patientName(group.patient);
                const date = group.earliestDate ? format(new Date(group.earliestDate), 'dd MMM, HH:mm') : '';
                const rxIds = group.prescriptions.map((rx: any) => rx._id).join(',');
                const primaryRx = group.prescriptions[0];
                const go = () => navigate(`/reception/dispense/${primaryRx._id}?rxIds=${encodeURIComponent(rxIds)}`);

                return (
                  <div
                    key={group.patientId}
                    role="button"
                    tabIndex={0}
                    onClick={go}
                    onKeyDown={(e) => { if (e.key === 'Enter') go(); }}
                    className="flex cursor-pointer items-center gap-3 border-b px-4 py-3 last:border-b-0 hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{pName}</span>
                        <Badge variant="neutral" className="shrink-0 tabular-nums">
                          {group.prescriptions.length} Rx
                        </Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums text-muted-foreground">
                        <span>{group.itemCount} item{group.itemCount !== 1 ? 's' : ''}</span>
                        <span>Le {group.total.toLocaleString()}</span>
                        <span>{date}</span>
                      </div>
                      <p className="mt-1 truncate text-xs text-muted-foreground">
                        {group.prescriptions.map((rx: any) => rx.prescriptionNumber).join(', ')}
                      </p>
                    </div>
                    <Button className="h-10 shrink-0 gap-1">
                      Dispense <ArrowRight className="h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    </RoleLayout>
  );
}
