import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Receipt, RefreshCw, Search } from 'lucide-react';
import { usePatientTransactions } from '@/hooks/usePatients';
import type { StatementEntry } from '@/types/patientStatement';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'charges' | 'payments' | 'wallet';

const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'charges', label: 'Charges' },
  { key: 'payments', label: 'Payments & refunds' },
  { key: 'wallet', label: 'Wallet' },
];

const KIND_LABEL: Record<StatementEntry['kind'], string> = {
  charge: 'Charge',
  payment: 'Payment',
  refund: 'Refund',
  adjustment: 'Adjustment',
  wallet: 'Wallet',
};

const KIND_VARIANT: Record<StatementEntry['kind'], 'outline' | 'success' | 'critical' | 'warning' | 'info'> = {
  charge: 'outline',
  payment: 'success',
  refund: 'critical',
  adjustment: 'warning',
  wallet: 'info',
};

const le = (n: number) => `Le ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
const methodLabel = (m?: string) =>
  !m ? undefined : m === 'orange_money' ? 'Orange Money' : m === 'afrimoney' ? 'Afrimoney' : m.replace(/_/g, ' ');

function when(at: string) {
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? '—' : format(d, 'dd MMM yyyy, HH:mm');
}

function matchesFilter(e: StatementEntry, f: Filter) {
  if (f === 'all') return true;
  if (f === 'charges') return e.kind === 'charge';
  if (f === 'payments') return e.kind === 'payment' || e.kind === 'refund' || e.kind === 'adjustment';
  return e.kind === 'wallet';
}

/**
 * Every money movement for one patient: what they were charged, what was paid (cash,
 * mobile money, wallet, insurance), refunds, dispense adjustments and wallet activity.
 */
export function PatientTransactionsPanel({ patientId }: { patientId: string }) {
  const { data, isLoading, isError, error, refetch, isFetching } = usePatientTransactions(patientId);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.entries || []).filter(
      (e) =>
        matchesFilter(e, filter) &&
        (!q ||
          [e.description, e.reference, e.visitNumber, e.method, e.by, e.notes]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q))),
    );
  }, [data, filter, query]);

  const counts = useMemo(() => {
    const all = data?.entries || [];
    return Object.fromEntries(FILTERS.map((f) => [f.key, all.filter((e) => matchesFilter(e, f.key)).length])) as Record<Filter, number>;
  }, [data]);

  const s = data?.summary;

  return (
    <div className="space-y-4">
      {/* Totals */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total billed', value: s?.billed },
          { label: 'Paid', value: s?.paid, hint: 'After refunds' },
          { label: 'Insurance', value: s?.coveredByInsurance },
          { label: 'Refunded', value: s?.refunded },
          { label: 'Outstanding', value: s?.outstanding, tone: (s?.outstanding || 0) > 0 ? 'warn' : undefined },
          { label: 'Wallet balance', value: s?.walletBalance },
        ].map((t) => (
          <div key={t.label} className={cn('rounded-lg border bg-card px-3 py-2.5', t.tone === 'warn' && 'border-amber-300 bg-amber-50')}>
            <p className="text-xs font-medium text-muted-foreground">{t.label}</p>
            {isLoading ? (
              <Skeleton className="mt-1 h-6 w-20" />
            ) : (
              <p className={cn('mt-0.5 text-lg font-semibold tabular-nums', t.tone === 'warn' && 'text-amber-800')}>{le(t.value || 0)}</p>
            )}
            {t.hint && <p className="text-[11px] text-muted-foreground">{t.hint}</p>}
          </div>
        ))}
      </div>

      <Panel
        title="All transactions"
        count={isLoading ? undefined : entries.length}
        flush
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search ref, visit, method…"
                className="h-8 w-52 pl-7 text-sm"
                aria-label="Search transactions"
              />
            </div>
            <Button variant="outline" size="sm" className="h-8" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', isFetching && 'animate-spin')} aria-hidden />
              Refresh
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap gap-1 border-b px-4 py-2" role="tablist" aria-label="Filter transactions">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                filter === f.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
              )}
            >
              {f.label}
              {data && <span className="ml-1 tabular-nums opacity-80">{counts[f.key]}</span>}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full" />)}
          </div>
        ) : isError ? (
          <EmptyState
            icon={Receipt}
            title="Could not load transactions"
            description={(error as any)?.response?.status === 403 ? 'Your role cannot view patient payments.' : 'Check the connection and try again.'}
            action={<Button size="sm" variant="outline" onClick={() => refetch()}>Retry</Button>}
          />
        ) : entries.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title={data?.entries.length ? 'Nothing matches' : 'No transactions yet'}
            description={data?.entries.length ? 'Try another filter or search.' : 'Charges, payments and wallet activity for this patient show up here.'}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-4 py-2 font-medium">Transaction</th>
                  <th className="px-4 py-2 font-medium">Method / by</th>
                  <th className="px-4 py-2 text-right font-medium">Charged</th>
                  <th className="px-4 py-2 text-right font-medium">Received</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className="border-b align-top last:border-0">
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground tabular-nums">{when(e.at)}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={KIND_VARIANT[e.kind]} className="text-[11px]">{KIND_LABEL[e.kind]}</Badge>
                        <span className="font-medium">{e.description}</span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                        {e.reference && <span className="font-mono">{e.reference}</span>}
                        {e.visitNumber && e.visitNumber !== e.reference && <span>Visit {e.visitNumber}</span>}
                        {e.status && <span className="capitalize">{e.status.replace(/_/g, ' ')}</span>}
                        {e.kind === 'charge' && (e.balanceDue || 0) > 0 && (
                          <span className="font-medium text-amber-700">{le(e.balanceDue || 0)} due</span>
                        )}
                      </div>
                      {e.notes && <p className="mt-0.5 text-xs text-muted-foreground">{e.notes}</p>}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      {methodLabel(e.method) && <span className="capitalize">{methodLabel(e.method)}</span>}
                      {e.by && <p className="text-muted-foreground">by {e.by}</p>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                      {e.direction === 'debit' && <span className={cn(e.kind === 'refund' && 'text-red-700')}>{le(e.amount)}</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                      {e.direction === 'credit' && <span className="font-medium text-emerald-700">{le(e.amount)}</span>}
                      {e.direction === 'wallet' && (
                        <span className="text-muted-foreground">
                          {['wallet_withdrawal', 'wallet_payment'].includes(e.category) ? '−' : '+'}{le(e.amount)}
                          {typeof e.walletBalanceAfter === 'number' && (
                            <span className="block text-[11px]">Wallet: {le(e.walletBalanceAfter)}</span>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <p className="text-xs text-muted-foreground">
        Walk-in counter sales are not linked to a patient, so they do not appear here.
      </p>
    </div>
  );
}
