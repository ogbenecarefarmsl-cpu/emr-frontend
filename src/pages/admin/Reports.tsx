import { useState } from 'react';
import { eachDayOfInterval, endOfDay, format, startOfDay, subDays } from 'date-fns';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Banknote, Calendar, Download, Receipt, Users } from 'lucide-react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { EmptyState, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { LoadError } from '@/components/dashboard/LoadError';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import { useRevenueReport, type RevenueReport } from '@/hooks/useOrders';
import { downloadCsv } from '@/utils/csv';

const RANGES: Record<string, { label: string; days: number }> = {
  today: { label: 'Today', days: 1 },
  '7days': { label: 'Last 7 days', days: 7 },
  '30days': { label: 'Last 30 days', days: 30 },
  '90days': { label: 'Last 90 days', days: 90 },
};

const SOURCE_LABELS: Record<string, string> = {
  consultation: 'Consultations',
  lab_order: 'Lab orders',
  pharmacy_order: 'Pharmacy orders',
  procedure: 'Procedures',
  prescription: 'Prescriptions',
  walk_in: 'Walk-in pharmacy sales',
  treatment_plan: 'Treatment plans',
  wallet_deposit: 'Wallet deposits',
  other: 'Other',
};

const METHOD_LABELS: Record<string, string> = {
  cash: 'Cash',
  orange_money: 'Orange Money',
  afrimoney: 'Afrimoney',
  insurance: 'Insurance (claims settled)',
};

const plain = (key: string) => {
  const text = key.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const le = (value: number) => `Le ${Number(value || 0).toLocaleString()}`;

interface DayRow {
  key: string;
  date: Date;
  payments: number;
  cash: number;
  orange: number;
  afrimoney: number;
  other: number;
  total: number;
}

/** One row per day of the range, including days with no income. */
function buildDays(daily: RevenueReport['daily'], start: Date, end: Date): DayRow[] {
  const days = new Map<string, DayRow>();
  const ensure = (key: string) => {
    const existing = days.get(key);
    if (existing) return existing;
    const row = { key, date: new Date(`${key}T00:00:00`), payments: 0, cash: 0, orange: 0, afrimoney: 0, other: 0, total: 0 };
    days.set(key, row);
    return row;
  };
  eachDayOfInterval({ start, end }).forEach((day) => ensure(format(day, 'yyyy-MM-dd')));
  for (const day of daily) {
    const row = ensure(day.dateKey || format(new Date(day.date), 'yyyy-MM-dd'));
    row.payments += day.paymentCount;
    row.cash += day.cashPayments;
    row.orange += day.orangeMoneyPayments;
    row.afrimoney += day.afrimoneyPayments;
    row.total += day.totalIncome;
    row.other = Math.round((row.total - row.cash - row.orange - row.afrimoney) * 100) / 100;
  }
  return Array.from(days.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export default function Reports() {
  const { profile } = useAuth();
  const [dateRange, setDateRange] = useState('7days');
  const range = RANGES[dateRange];

  // Whole-day bounds: a live timestamp here would change the query key on every render.
  const endDate = endOfDay(new Date());
  const startDate = subDays(startOfDay(new Date()), range.days - 1);
  const { data: report, error, isLoadingError, refetch } = useRevenueReport(startDate.toISOString(), endDate.toISOString());

  const days = report ? buildDays(report.daily, startDate, endDate) : [];
  const sources = (report?.bySource || []).map((row) => ({ ...row, label: SOURCE_LABELS[row.key] || plain(row.key) }));
  const methods = (report?.byMethod || []).map((row) => ({ ...row, label: METHOD_LABELS[row.key] || plain(row.key) }));
  const hasOtherIncome = days.some((day) => day.other !== 0);

  const handleExport = () => {
    if (!report) return;
    const from = format(startDate, 'yyyy-MM-dd');
    const to = format(endDate, 'yyyy-MM-dd');
    downloadCsv(`revenue-${from}-to-${to}.csv`, [
      ['Revenue report'],
      ['From', from],
      ['To', to],
      [],
      ['Summary'],
      ['Collected (Le)', report.collected],
      ['Payments', report.paymentCount],
      ['Patients seen', report.patientsSeen],
      ['Orders', report.orders.total],
      ['Orders fully paid', report.orders.paid],
      ['Orders billed (Le)', report.orders.billed],
      ['Average order bill (Le)', report.orders.averageBill],
      ['Lab tests and panels ordered', report.tests.total],
      [],
      ['Collected by service', 'Payments', 'Amount (Le)'],
      ...sources.map((row) => [row.label, row.count, row.total]),
      [],
      ['Collected by method', 'Payments', 'Amount (Le)'],
      ...methods.map((row) => [row.label, row.count, row.total]),
      [],
      ['Day', 'Payments', 'Cash (Le)', 'Orange Money (Le)', 'Afrimoney (Le)', 'Other (Le)', 'Total (Le)'],
      ...days.map((day) => [day.key, day.payments, day.cash, day.orange, day.afrimoney, day.other, day.total]),
      [],
      ['Order status', 'Orders'],
      ...report.orders.byStatus.map((row) => [plain(row.status), row.count]),
      [],
      ['Most ordered lab tests', 'Code', 'Orders'],
      ...report.tests.top.map((row) => [row.name, row.code, row.count]),
    ]);
  };

  return (
    <RoleLayout title="Revenue" subtitle="Money received and work done in the dates you choose" role="admin" userName={profile?.fullName}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Calendar className="h-4 w-4 text-muted-foreground" aria-hidden />
            <Select value={dateRange} onValueChange={setDateRange}>
              <SelectTrigger className="h-10 w-44" aria-label="Date range">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(RANGES).map(([value, { label }]) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button variant="outline" className="h-10 gap-2" onClick={handleExport} disabled={!report}>
            <Download className="h-4 w-4" aria-hidden />
            Export CSV
          </Button>
        </div>

        {isLoadingError ? (
          <section className="rounded-lg border bg-card">
            <LoadError title="Revenue could not be loaded" error={error} onRetry={() => refetch()} />
          </section>
        ) : !report ? (
          <div className="space-y-4">
            <Skeleton className="h-24 rounded-lg" />
            <Skeleton className="h-64 rounded-lg" />
            <Skeleton className="h-48 rounded-lg" />
          </div>
        ) : (
          <>
            <StatGrid className="xl:grid-cols-4">
              <StatTile
                label="Collected"
                icon={Banknote}
                value={le(report.collected)}
                hint={`${report.paymentCount} payments · ${range.label.toLowerCase()}`}
              />
              <StatTile label="Patients seen" icon={Users} value={report.patientsSeen.toLocaleString()} hint="Different patients with a visit" />
              <StatTile
                label="Orders"
                icon={Receipt}
                value={report.orders.total.toLocaleString()}
                hint={`${report.orders.paid} fully paid · cancelled left out`}
              />
              <StatTile
                label="Average order bill"
                value={le(report.orders.averageBill)}
                hint={`${le(report.orders.billed)} billed on orders`}
              />
            </StatGrid>

            <p className="text-xs text-muted-foreground">
              Collected is money received: refunds, spending from a patient wallet and unpaid insurance claims are left out.
            </p>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <BreakdownPanel title="Collected by service" rows={sources} total={report.collected} />
              <BreakdownPanel title="Collected by method" rows={methods} total={report.collected} />
            </div>

            {days.length > 1 && (
              <Panel title="Collected per day" description={range.label}>
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={days}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-muted" />
                    <XAxis dataKey="key" tickFormatter={(key: string) => format(new Date(`${key}T00:00:00`), 'd MMM')} minTickGap={16} className="text-xs" />
                    <YAxis tickFormatter={(value: number) => value.toLocaleString()} width={70} className="text-xs" />
                    <Tooltip
                      formatter={(value: number) => [le(value), 'Collected']}
                      labelFormatter={(key: string) => format(new Date(`${key}T00:00:00`), 'EEE d MMM yyyy')}
                      contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}
                    />
                    <Bar dataKey="total" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Panel>
            )}

            <Panel title="Daily income" description={range.label} flush>
              <div className="max-h-96 overflow-auto">
                <table className="w-full min-w-[640px] text-sm tabular-nums">
                  <thead className="sticky top-0 bg-card">
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="px-4 py-2 text-left font-medium">Day</th>
                      <th className="px-4 py-2 text-right font-medium">Payments</th>
                      <th className="px-4 py-2 text-right font-medium">Cash</th>
                      <th className="px-4 py-2 text-right font-medium">Orange Money</th>
                      <th className="px-4 py-2 text-right font-medium">Afrimoney</th>
                      {hasOtherIncome && <th className="px-4 py-2 text-right font-medium">Other</th>}
                      <th className="px-4 py-2 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...days].reverse().map((day) => (
                      <tr key={day.key} className="border-b last:border-b-0">
                        <td className="px-4 py-2">{format(day.date, 'EEE, MMM dd')}</td>
                        <td className="px-4 py-2 text-right">{day.payments}</td>
                        <td className="px-4 py-2 text-right">{le(day.cash)}</td>
                        <td className="px-4 py-2 text-right">{le(day.orange)}</td>
                        <td className="px-4 py-2 text-right">{le(day.afrimoney)}</td>
                        {hasOtherIncome && <td className="px-4 py-2 text-right">{le(day.other)}</td>}
                        <td className="px-4 py-2 text-right font-semibold">{le(day.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Panel title="Orders by status" description="Orders created in these dates" flush>
                {report.orders.byStatus.length === 0 ? (
                  <EmptyState title="No orders in these dates" />
                ) : (
                  <CountTable rows={report.orders.byStatus.map((row) => ({ key: row.status, label: plain(row.status), count: row.count }))} />
                )}
              </Panel>
              <Panel title="Most ordered lab tests" description={`${report.tests.total} tests and panels ordered; a panel counts once`} flush>
                {report.tests.top.length === 0 ? (
                  <EmptyState title="No lab tests ordered in these dates" />
                ) : (
                  <CountTable rows={report.tests.top.map((row) => ({ key: row.code, label: row.name, count: row.count }))} />
                )}
              </Panel>
            </div>
          </>
        )}
      </div>
    </RoleLayout>
  );
}

function BreakdownPanel({ title, rows, total }: { title: string; rows: Array<{ key: string; label: string; total: number; count: number }>; total: number }) {
  return (
    <Panel title={title} flush>
      {rows.length === 0 ? (
        <EmptyState title="No money received in these dates" />
      ) : (
        <table className="w-full text-sm tabular-nums">
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b">
                <td className="px-4 py-2">{row.label}</td>
                <td className="px-4 py-2 text-right text-xs text-muted-foreground">{row.count} payment{row.count === 1 ? '' : 's'}</td>
                <td className="px-4 py-2 text-right font-medium">{le(row.total)}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="px-4 py-2" colSpan={2}>Total</td>
              <td className="px-4 py-2 text-right">{le(total)}</td>
            </tr>
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function CountTable({ rows }: { rows: Array<{ key: string; label: string; count: number }> }) {
  return (
    <table className="w-full text-sm tabular-nums">
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="border-b last:border-b-0">
            <td className="px-4 py-2">{row.label}</td>
            <td className="px-4 py-2 text-right font-medium">{row.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
