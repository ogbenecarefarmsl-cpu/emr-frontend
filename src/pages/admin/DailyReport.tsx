import { useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useDailyReport } from '@/hooks/useReconciliation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { LoadError } from '@/components/dashboard/LoadError';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import {
  Banknote,
  FlaskConical,
  ClipboardList,
  Receipt,
  Calculator,
  TrendingDown,
  CheckCircle2,
  XCircle,
  Clock,
  FileDown,
} from 'lucide-react';

export default function DailyReport() {
  const { profile } = useAuth();
  const { pathname } = useLocation();
  const role = pathname.startsWith('/reception') ? 'receptionist' : 'admin';
  const reportRef = useRef<HTMLDivElement>(null);
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().split('T')[0],
  );

  const { data: report, isLoading, isLoadingError, error, refetch } = useDailyReport(selectedDate);

  const handleExportPDF = () => {
    if (!reportRef.current) return;
    const printContents = reportRef.current.innerHTML;
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Daily Report - ${format(new Date(selectedDate), 'MMM dd, yyyy')}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 20px; color: #111; font-size: 12px; }
          h2 { text-align: center; margin-bottom: 4px; font-size: 18px; }
          .subtitle { text-align: center; color: #666; margin-bottom: 16px; font-size: 12px; }
          .section { border: 1px solid #ddd; border-radius: 6px; padding: 12px; margin-bottom: 12px; }
          .section-title { font-weight: 700; font-size: 13px; margin-bottom: 8px; border-bottom: 1px solid #eee; padding-bottom: 4px; }
          .grid { display: grid; gap: 8px; }
          .grid-2 { grid-template-columns: 1fr 1fr; }
          .grid-3 { grid-template-columns: 1fr 1fr 1fr; }
          .grid-4 { grid-template-columns: 1fr 1fr 1fr 1fr; }
          .grid-5 { grid-template-columns: 1fr 1fr 1fr 1fr 1fr; }
          .stat { text-align: center; background: #f9f9f9; padding: 8px; border-radius: 4px; }
          .stat .value { font-size: 16px; font-weight: 700; }
          .stat .label { font-size: 10px; color: #888; }
          .row { display: flex; justify-content: space-between; padding: 4px 0; }
          .row.border-t { border-top: 1px solid #eee; margin-top: 4px; padding-top: 8px; }
          .bold { font-weight: 700; }
          .red { color: #dc2626; }
          .green { color: #16a34a; }
          .amber { color: #d97706; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th, td { padding: 6px 8px; text-align: left; border-bottom: 1px solid #eee; }
          th { background: #f5f5f5; font-weight: 600; }
          .text-right { text-align: right; }
          .text-center { text-align: center; }
          .badge { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 10px; font-weight: 600; text-transform: capitalize; }
          .badge-pending { background: #fef3c7; color: #d97706; }
          .badge-approved { background: #dcfce7; color: #16a34a; }
          .badge-rejected { background: #fee2e2; color: #dc2626; }
          @media print { body { padding: 10px; } }
        </style>
      </head>
      <body>
        <h2>Harbour EMR - Daily Report</h2>
        <p class="subtitle">${format(new Date(selectedDate), 'EEEE, MMMM dd, yyyy')}</p>
        ${buildPrintHTML(report)}
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => printWindow.print(), 300);
  };

  return (
    <RoleLayout
      title="Daily report"
      subtitle="Tests, income, discounts, expenses and reconciliation for one day"
      role={role as any}
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Label htmlFor="report-date" className="text-sm text-muted-foreground">Date</Label>
            <Input
              id="report-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              max={new Date().toISOString().split('T')[0]}
              className="h-10 w-44 tabular-nums"
            />
          </div>
          {report && (
            <Button onClick={handleExportPDF} variant="outline" className="h-10 gap-2">
              <FileDown className="h-4 w-4" aria-hidden /> Export PDF
            </Button>
          )}
        </div>

        {isLoading ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Skeleton className="h-44 rounded-lg" />
              <Skeleton className="h-44 rounded-lg" />
            </div>
            <Skeleton className="h-28 rounded-lg" />
            <Skeleton className="h-28 rounded-lg" />
          </div>
        ) : isLoadingError ? (
          <div className="rounded-lg border bg-card">
            <LoadError title="The daily report could not be loaded" error={error} onRetry={() => refetch()} />
          </div>
        ) : !report ? (
          <div className="rounded-lg border bg-card">
            <EmptyState icon={ClipboardList} title="No data for this date" description="Pick another date above." />
          </div>
        ) : (
          <div ref={reportRef} className="space-y-4">
            {/* Row 1: Orders & Tests */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Panel title="Orders" icon={ClipboardList}>
                <div className="grid grid-cols-3 gap-3">
                  <MiniStat label="Total" value={report.orders.total} />
                  <MiniStat label="Paid" value={report.orders.paid} />
                  <MiniStat label="Pending" value={report.orders.pending} tone={report.orders.pending > 0 ? 'warning' : undefined} />
                </div>
                <div className="mt-4 space-y-1 border-t pt-3 text-sm tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span>Le {report.orders.subtotal.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Discounts</span>
                    <span>− Le {report.orders.discounts.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between border-t pt-1 font-semibold">
                    <span>Billed total</span>
                    <span>Le {report.orders.billed.toLocaleString()}</span>
                  </div>
                </div>
              </Panel>

              <Panel title="Tests done" icon={FlaskConical}>
                <div className="grid grid-cols-3 gap-3">
                  <MiniStat label="Total" value={report.tests.total} />
                  <MiniStat label="Completed" value={report.tests.completed} />
                  <MiniStat label="Pending" value={report.tests.pending} tone={report.tests.pending > 0 ? 'warning' : undefined} />
                </div>
                {report.tests.breakdown && report.tests.breakdown.length > 0 && (
                  <div className="mt-3 border-t pt-3">
                    <p className="mb-2 text-xs font-medium text-muted-foreground">Test breakdown</p>
                    <div className="flex flex-wrap gap-1.5">
                      {report.tests.breakdown.map((item: any) => (
                        <Badge key={item.name} variant="neutral" className="gap-1.5">
                          {item.name} <span className="font-semibold tabular-nums text-foreground">{item.count}</span>
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </Panel>
            </div>

            {/* Row 2: Income Breakdown */}
            <Panel title="Income collected" icon={Banknote}>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <MiniStat label="Cash" value={`Le ${report.income.cash.toLocaleString()}`} />
                <MiniStat label="Orange Money" value={`Le ${report.income.orangeMoney.toLocaleString()}`} />
                <MiniStat label="Afrimoney" value={`Le ${report.income.afrimoney.toLocaleString()}`} />
                <MiniStat label="Total collected" value={`Le ${report.income.total.toLocaleString()}`} strong />
              </div>
            </Panel>

            {/* Row 3: Expenditures */}
            <Panel title="Expenses" icon={Receipt} bodyClassName="space-y-4">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                <MiniStat label="Cash" value={`Le ${report.expenditures.cash.toLocaleString()}`} />
                <MiniStat label="Orange Money" value={`Le ${report.expenditures.orangeMoney.toLocaleString()}`} />
                <MiniStat label="Afrimoney" value={`Le ${report.expenditures.afrimoney.toLocaleString()}`} />
                <MiniStat label="Bank / other" value={`Le ${report.expenditures.other.toLocaleString()}`} />
                <MiniStat label="Total spent" value={`Le ${report.expenditures.total.toLocaleString()}`} strong />
              </div>

              {report.expenditures.items.length > 0 && (
                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full min-w-[420px] text-sm">
                    <thead className="bg-muted/50">
                      <tr className="border-b">
                        <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Description</th>
                        <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Method</th>
                        <th className="px-3 py-2 text-right text-xs font-medium text-muted-foreground">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {report.expenditures.items.map((item: any, i: number) => (
                        <tr key={i}>
                          <td className="px-3 py-2">{item.description}</td>
                          <td className="px-3 py-2 capitalize">{item.paymentMethod?.replace('_', ' ')}</td>
                          <td className="px-3 py-2 text-right tabular-nums">Le {item.amount.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            {/* Row 4: Net for the day */}
            <Panel title="Net for the day" description="Collected minus all expenses. Shift floats are not included." icon={Calculator}>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                <MiniStat label="Cash" value={`Le ${report.netExpected.cash.toLocaleString()}`} />
                <MiniStat label="Orange Money" value={`Le ${report.netExpected.orangeMoney.toLocaleString()}`} />
                <MiniStat label="Afrimoney" value={`Le ${report.netExpected.afrimoney.toLocaleString()}`} />
                <MiniStat label="Bank / other" value={`Le ${report.netExpected.other.toLocaleString()}`} />
                <MiniStat label="Net total" value={`Le ${report.netExpected.total.toLocaleString()}`} strong />
              </div>
            </Panel>

            {/* Row 5: Reconciliation / Submitted */}
            <Panel title="Reconciliation" icon={TrendingDown}>
              {!report.reconciliation ? (
                <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
                  <Clock className="h-4 w-4" aria-hidden />
                  <span>No reconciliation submitted for this date yet.</span>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-muted-foreground">Submitted by</span>
                    <span className="font-medium">{report.reconciliation.submittedBy}</span>
                    <Badge
                      variant={
                        report.reconciliation.status === 'approved' ? 'success'
                          : report.reconciliation.status === 'rejected' ? 'critical'
                          : report.reconciliation.status === 'pending' ? 'warning'
                          : 'neutral'
                      }
                      className="gap-1 capitalize"
                    >
                      {report.reconciliation.status === 'approved' && <CheckCircle2 className="h-3 w-3" aria-hidden />}
                      {report.reconciliation.status === 'rejected' && <XCircle className="h-3 w-3" aria-hidden />}
                      {report.reconciliation.status === 'pending' && <Clock className="h-3 w-3" aria-hidden />}
                      {report.reconciliation.status}
                    </Badge>
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Expected is the system's figure at the moment the day was submitted. It includes shift floats, so it can differ from the net above.
                  </p>

                  {/* Breakdown table */}
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full min-w-[480px] text-sm tabular-nums">
                      <thead className="bg-muted/50">
                        <tr className="border-b">
                          <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Method</th>
                          <th className="px-3 py-2 text-right text-xs font-medium text-muted-foreground">Expected</th>
                          <th className="px-3 py-2 text-right text-xs font-medium text-muted-foreground">Actual</th>
                          <th className="px-3 py-2 text-right text-xs font-medium text-muted-foreground">Difference</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        <VarianceRow
                          label="Cash"
                          expected={report.reconciliation.expectedCash}
                          actual={report.reconciliation.actualCash}
                          variance={report.reconciliation.cashVariance}
                        />
                        <VarianceRow
                          label="Orange Money"
                          expected={report.reconciliation.expectedOrangeMoney}
                          actual={report.reconciliation.actualOrangeMoney}
                          variance={report.reconciliation.orangeMoneyVariance}
                        />
                        <VarianceRow
                          label="Afrimoney"
                          expected={report.reconciliation.expectedAfrimoney}
                          actual={report.reconciliation.actualAfrimoney}
                          variance={report.reconciliation.afrimoneyVariance}
                        />
                        {unassignedExpected(report.reconciliation) !== 0 && (
                          <VarianceRow
                            label="Mobile money expenses (method not recorded)"
                            expected={unassignedExpected(report.reconciliation)}
                            actual={0}
                            variance={unassignedExpected(report.reconciliation)}
                          />
                        )}
                      </tbody>
                      <tfoot className="border-t bg-muted/50 font-semibold">
                        <tr>
                          <td className="px-3 py-2">Total</td>
                          <td className="px-3 py-2 text-right">Le {report.reconciliation.expectedTotal.toLocaleString()}</td>
                          <td className="px-3 py-2 text-right">Le {report.reconciliation.actualTotal.toLocaleString()}</td>
                          <td className={cn('px-3 py-2 text-right',
                            report.reconciliation.totalVariance > 0 ? 'text-critical' :
                            report.reconciliation.totalVariance < 0 ? 'text-success' : ''
                          )}>
                            {report.reconciliation.totalVariance > 0 ? 'Shortage: ' :
                             report.reconciliation.totalVariance < 0 ? 'Surplus: ' : ''}
                            Le {Math.abs(report.reconciliation.totalVariance).toLocaleString()}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </Panel>
          </div>
        )}
      </div>
    </RoleLayout>
  );
}

/**
 * Part of the expected total that belongs to no method: old "mobile money" expenses, which
 * were taken off the total only. Shown as its own row so the column adds up.
 */
function unassignedExpected(rec: any): number {
  const rest = rec.expectedTotal - rec.expectedCash - rec.expectedOrangeMoney - rec.expectedAfrimoney;
  return Math.abs(rest) < 0.01 ? 0 : Math.round(rest * 100) / 100;
}

function MiniStat({ label, value, tone, strong }: { label: string; value: React.ReactNode; tone?: 'warning'; strong?: boolean }) {
  return (
    <div className={cn('rounded-md border px-3 py-2.5', strong ? 'bg-muted/60' : 'bg-card')}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('mt-0.5 text-lg font-semibold tabular-nums', tone === 'warning' && 'text-warning')}>{value}</p>
    </div>
  );
}

function VarianceRow({
  label,
  expected,
  actual,
  variance,
}: {
  label: string;
  expected: number;
  actual: number;
  variance: number;
}) {
  return (
    <tr>
      <td className="px-3 py-2">{label}</td>
      <td className="px-3 py-2 text-right">Le {expected.toLocaleString()}</td>
      <td className="px-3 py-2 text-right">Le {actual.toLocaleString()}</td>
      <td className={cn('px-3 py-2 text-right font-medium',
        variance > 0 ? 'text-critical' :
        variance < 0 ? 'text-success' : ''
      )}>
        {variance > 0 ? 'Short: ' : variance < 0 ? 'Surplus: ' : ''}
        Le {Math.abs(variance).toLocaleString()}
      </td>
    </tr>
  );
}

function buildPrintHTML(report: any): string {
  if (!report) return '';
  const L = (n: number) => (n || 0).toLocaleString();
  const varColor = (v: number) => v > 0 ? 'red' : v < 0 ? 'green' : '';
  const varLabel = (v: number) => v > 0 ? 'Shortage: ' : v < 0 ? 'Surplus: ' : '';

  let expRows = '';
  if (report.expenditures.items.length > 0) {
    expRows = `<table><thead><tr><th>Description</th><th>Method</th><th class="text-right">Amount</th></tr></thead><tbody>`;
    report.expenditures.items.forEach((item: any) => {
      expRows += `<tr><td>${item.description}</td><td style="text-transform:capitalize">${(item.paymentMethod || '').replace('_', ' ')}</td><td class="text-right">Le ${L(item.amount)}</td></tr>`;
    });
    expRows += `</tbody></table>`;
  }

  const unassigned = report.reconciliation ? unassignedExpected(report.reconciliation) : 0;
  const recSection = !report.reconciliation
    ? `<p style="color:#888;padding:8px 0">No reconciliation submitted for this date</p>`
    : `
      <p style="margin-bottom:8px">Submitted by: <strong>${report.reconciliation.submittedBy}</strong>
        <span class="badge badge-${report.reconciliation.status}">${report.reconciliation.status}</span>
      </p>
      <table>
        <thead><tr><th>Method</th><th class="text-right">Expected</th><th class="text-right">Actual</th><th class="text-right">Variance</th></tr></thead>
        <tbody>
          <tr><td>Cash</td><td class="text-right">Le ${L(report.reconciliation.expectedCash)}</td><td class="text-right">Le ${L(report.reconciliation.actualCash)}</td><td class="text-right ${varColor(report.reconciliation.cashVariance)}">${varLabel(report.reconciliation.cashVariance)}Le ${L(Math.abs(report.reconciliation.cashVariance))}</td></tr>
          <tr><td>Orange Money</td><td class="text-right">Le ${L(report.reconciliation.expectedOrangeMoney)}</td><td class="text-right">Le ${L(report.reconciliation.actualOrangeMoney)}</td><td class="text-right ${varColor(report.reconciliation.orangeMoneyVariance)}">${varLabel(report.reconciliation.orangeMoneyVariance)}Le ${L(Math.abs(report.reconciliation.orangeMoneyVariance))}</td></tr>
          <tr><td>Afrimoney</td><td class="text-right">Le ${L(report.reconciliation.expectedAfrimoney)}</td><td class="text-right">Le ${L(report.reconciliation.actualAfrimoney)}</td><td class="text-right ${varColor(report.reconciliation.afrimoneyVariance)}">${varLabel(report.reconciliation.afrimoneyVariance)}Le ${L(Math.abs(report.reconciliation.afrimoneyVariance))}</td></tr>
          ${unassigned !== 0 ? `<tr><td>Mobile money expenses (method not recorded)</td><td class="text-right">Le ${L(unassigned)}</td><td class="text-right">Le 0</td><td class="text-right ${varColor(unassigned)}">${varLabel(unassigned)}Le ${L(Math.abs(unassigned))}</td></tr>` : ''}
        </tbody>
        <tfoot><tr style="font-weight:700;background:#f5f5f5"><td>Total</td><td class="text-right">Le ${L(report.reconciliation.expectedTotal)}</td><td class="text-right">Le ${L(report.reconciliation.actualTotal)}</td><td class="text-right ${varColor(report.reconciliation.totalVariance)}">${varLabel(report.reconciliation.totalVariance)}Le ${L(Math.abs(report.reconciliation.totalVariance))}</td></tr></tfoot>
      </table>
    `;

  return `
    <div class="grid grid-2" style="margin-bottom:12px">
      <div class="section">
        <div class="section-title">Orders</div>
        <div class="grid grid-3">
          <div class="stat"><div class="value">${report.orders.total}</div><div class="label">Total</div></div>
          <div class="stat"><div class="value green">${report.orders.paid}</div><div class="label">Paid</div></div>
          <div class="stat"><div class="value amber">${report.orders.pending}</div><div class="label">Pending</div></div>
        </div>
        <div style="margin-top:8px;border-top:1px solid #eee;padding-top:6px">
          <div class="row"><span>Subtotal</span><span>Le ${L(report.orders.subtotal)}</span></div>
          <div class="row red"><span>Discounts</span><span>− Le ${L(report.orders.discounts)}</span></div>
          <div class="row border-t bold"><span>Billed Total</span><span>Le ${L(report.orders.billed)}</span></div>
        </div>
      </div>
        <div class="section">
        <div class="section-title">Tests Done</div>
        <div class="grid grid-3">
          <div class="stat"><div class="value">${report.tests.total}</div><div class="label">Total</div></div>
          <div class="stat"><div class="value green">${report.tests.completed}</div><div class="label">Completed</div></div>
          <div class="stat"><div class="value amber">${report.tests.pending}</div><div class="label">Pending</div></div>
        </div>
        ${Array.isArray(report.tests.breakdown) && report.tests.breakdown.length > 0
          ? `<div style="margin-top:8px;border-top:1px solid #eee;padding-top:6px"><strong style="font-size:10px;color:#888">Test Breakdown: </strong>${report.tests.breakdown.map((b: any) => `<span style="display:inline-block;background:#e0e7ff;color:#3730a3;border-radius:10px;padding:1px 8px;margin:2px;font-size:10px;font-weight:600">${b.name} ${b.count}</span>`).join('')}</div>`
          : ''}
      </div>
    </div>

    <div class="section">
      <div class="section-title">Income Collected</div>
      <div class="grid grid-4">
        <div class="stat"><div class="value">Le ${L(report.income.cash)}</div><div class="label">Cash</div></div>
        <div class="stat"><div class="value">Le ${L(report.income.orangeMoney)}</div><div class="label">Orange Money</div></div>
        <div class="stat"><div class="value">Le ${L(report.income.afrimoney)}</div><div class="label">Afrimoney</div></div>
        <div class="stat" style="background:#e0e7ff"><div class="value" style="color:#4338ca">Le ${L(report.income.total)}</div><div class="label">Total Collected</div></div>
      </div>
    </div>

    <div class="section">
      <div class="section-title">Expenditures</div>
      <div class="grid grid-5" style="margin-bottom:8px">
        <div class="stat"><div class="value red">Le ${L(report.expenditures.cash)}</div><div class="label">Cash</div></div>
        <div class="stat"><div class="value red">Le ${L(report.expenditures.orangeMoney)}</div><div class="label">Orange Money</div></div>
        <div class="stat"><div class="value red">Le ${L(report.expenditures.afrimoney)}</div><div class="label">Afrimoney</div></div>
        <div class="stat"><div class="value red">Le ${L(report.expenditures.other)}</div><div class="label">Bank / other</div></div>
        <div class="stat"><div class="value red">Le ${L(report.expenditures.total)}</div><div class="label">Total Spent</div></div>
      </div>
      ${expRows}
    </div>

    <div class="section" style="border:2px solid #818cf8">
      <div class="section-title" style="color:#4338ca">Net for the Day (Collected − All Expenditures)</div>
      <div class="grid grid-5">
        <div class="stat"><div class="value">Le ${L(report.netExpected.cash)}</div><div class="label">Cash</div></div>
        <div class="stat"><div class="value">Le ${L(report.netExpected.orangeMoney)}</div><div class="label">Orange Money</div></div>
        <div class="stat"><div class="value">Le ${L(report.netExpected.afrimoney)}</div><div class="label">Afrimoney</div></div>
        <div class="stat"><div class="value">Le ${L(report.netExpected.other)}</div><div class="label">Bank / other</div></div>
        <div class="stat" style="background:#e0e7ff"><div class="value" style="color:#4338ca">Le ${L(report.netExpected.total)}</div><div class="label">Net Total</div></div>
      </div>
    </div>

    <div class="section">
      <div class="section-title">Reconciliation</div>
      ${recSection}
    </div>
  `;
}

