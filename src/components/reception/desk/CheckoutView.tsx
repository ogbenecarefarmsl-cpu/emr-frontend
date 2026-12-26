import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { PatientBanner } from '@/components/clinical/PatientBanner';
import { useCheckout, usePatientBill } from '@/hooks/useBilling';
import { apiErrorMessage, apiErrorStatus } from '@/lib/apiError';
import { cn } from '@/lib/utils';
import {
  newIdempotencyKey,
  type BillGroup,
  type BillPatient,
  type CheckoutResult,
  type PatientBill,
  type PaymentMethod,
} from '@/services/billingService';
import { amountInput, blockEnter, firstName, formatLe, kindMeta, METHOD_LABEL, parseAmount, round2 } from './format';

interface PayRow {
  id: number;
  method: PaymentMethod;
  amount: string;
  reference: string;
}

interface CheckoutViewProps {
  patientId: string;
  /** Which groups start ticked; default all */
  preselect?: (group: BillGroup) => boolean;
  onPaid: (result: CheckoutResult, patient: BillPatient) => void;
  onDone: () => void;
}

const METHODS: PaymentMethod[] = ['cash', 'orange_money', 'afrimoney', 'wallet'];

function sumDue(groups: BillGroup[], sel: Set<string>) {
  return round2(groups.filter((g) => sel.has(g.key)).reduce((a, g) => a + (Number(g.due) || 0), 0));
}

/** What changed between the bill the person saw and the fresh one (after a 409). */
function describeChanges(before: PatientBill | undefined, after: PatientBill | undefined): string[] {
  if (!before || !after) return [];
  const out: string[] = [];
  const next = new Map(after.groups.map((g) => [g.key, g]));
  const prev = new Map(before.groups.map((g) => [g.key, g]));
  for (const g of before.groups) {
    const now = next.get(g.key);
    if (!now) out.push(`${g.title} is no longer on the bill (paid or cancelled).`);
    else if (round2(now.due) !== round2(g.due)) out.push(`${g.title} is now ${formatLe(now.due)} (was ${formatLe(g.due)}).`);
  }
  for (const g of after.groups) {
    if (!prev.has(g.key)) out.push(`${g.title} was added (${formatLe(g.due)}). It is not ticked.`);
  }
  return out;
}

/** Bill on the left, payment panel on the right (stacked under the bill on small screens). */
export function CheckoutView({ patientId, preselect, onPaid, onDone }: CheckoutViewProps) {
  const bill = usePatientBill(patientId);
  const checkout = useCheckout();
  const data = bill.data;
  const groups = useMemo(() => data?.groups ?? [], [data]);
  const patient = data?.patient;

  const [sel, setSel] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<PayRow[]>([{ id: 1, method: 'cash', amount: '', reference: '' }]);
  const [tendered, setTendered] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);
  const [changeNotice, setChangeNotice] = useState<string[] | null>(null);
  const idempotencyKey = useRef<string | null>(null);
  const initializedFor = useRef<string | null>(null);
  const nextRowId = useRef(2);

  // Start ticked (all, or the caller's choice) once per patient, with one cash row for the full amount.
  useEffect(() => {
    if (!data || initializedFor.current === patientId) return;
    initializedFor.current = patientId;
    const payableGroups = data.groups.filter((g) => !g.priceAtDispense);
    const picked = payableGroups.filter((g) => (preselect ? preselect(g) : true));
    const start = new Set((picked.length ? picked : payableGroups).map((g) => g.key));
    setSel(start);
    setRows([{ id: 1, method: 'cash', amount: amountInput(sumDue(data.groups, start)), reference: '' }]);
    setTendered('');
    setServerError(null);
    setChangeNotice(null);
    idempotencyKey.current = null;
  }, [data, patientId, preselect]);

  /** Any edit makes a new checkout attempt (new key). */
  const touch = () => {
    idempotencyKey.current = null;
    setServerError(null);
  };

  const applySelection = (next: Set<string>, list: BillGroup[] = groups) => {
    touch();
    setSel(next);
    setRows((r) => (r.length === 1 ? [{ ...r[0], amount: amountInput(sumDue(list, next)) }] : r));
  };

  // Prescriptions with no price yet are priced and paid on the dispense page, never here.
  const payable = groups.filter((g) => !g.priceAtDispense);
  const selected = payable.filter((g) => sel.has(g.key));
  const allOn = payable.length > 0 && payable.every((g) => sel.has(g.key));
  const gross = round2(selected.reduce((a, g) => a + (Number(g.gross) || 0), 0));
  const cover = round2(selected.reduce((a, g) => a + (Number(g.coverage) || 0), 0));
  const alreadyPaid = round2(selected.reduce((a, g) => a + (Number(g.paid) || 0), 0));
  const due = sumDue(groups, sel);

  const amounts = rows.map((r) => parseAmount(r.amount));
  const rowsSum = round2(amounts.reduce((a, n) => a + n, 0));
  const cashPart = round2(rows.reduce((a, r, i) => a + (r.method === 'cash' ? amounts[i] : 0), 0));
  const walletPart = round2(rows.reduce((a, r, i) => a + (r.method === 'wallet' ? amounts[i] : 0), 0));
  const walletBalance = Number(patient?.walletBalance) || 0;
  const tenderedValue = tendered.trim() === '' ? null : parseAmount(tendered);
  const change = tenderedValue === null ? 0 : round2(tenderedValue - cashPart);
  const walletShort = walletPart > walletBalance + 0.001;
  const diff = round2(rowsSum - due);
  const negative = amounts.some((n) => n < 0);

  let mismatch: string | null = null;
  if (selected.length > 0) {
    if (negative) mismatch = 'Amounts cannot be below zero.';
    else if (walletShort) mismatch = `Wallet balance is too low for that amount. It has ${formatLe(walletBalance)}.`;
    else if (Math.abs(diff) > 0.01) mismatch = diff < 0 ? `Still ${formatLe(-diff)} to cover.` : `${formatLe(diff)} more than the bill.`;
    else if (cashPart > 0 && tenderedValue !== null && change < 0) mismatch = 'Cash handed over is less than the cash part.';
  }
  const canPay = selected.length > 0 && !mismatch && !checkout.isPending;

  const updateRow = (id: number, patch: Partial<PayRow>) => {
    touch();
    setRows((r) => r.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const addRow = () => {
    touch();
    const used = new Set(rows.map((r) => r.method));
    const method = METHODS.find((m) => !used.has(m) && (m !== 'wallet' || walletBalance > 0)) ?? 'orange_money';
    const left = Math.max(0, round2(due - rowsSum));
    setRows((r) => [...r, { id: nextRowId.current++, method, amount: amountInput(left), reference: '' }]);
  };

  const removeRow = (id: number) => {
    touch();
    setRows((r) => r.filter((row) => row.id !== id));
  };

  const takePayment = async () => {
    if (!canPay || !patient || !data) return;
    if (!idempotencyKey.current) idempotencyKey.current = newIdempotencyKey();
    setServerError(null);
    setChangeNotice(null);
    const payments = rows
      .map((r, i) => ({ method: r.method, amount: amounts[i], reference: r.reference.trim() || undefined }))
      .filter((p) => p.amount > 0)
      .map((p) => (p.method === 'orange_money' || p.method === 'afrimoney' ? p : { method: p.method, amount: p.amount }));
    try {
      const result = await checkout.mutateAsync({
        patientId,
        items: selected.map((g) => ({ kind: g.kind, refId: g.refId, amount: round2(g.due) })),
        payments,
        cashTendered: cashPart > 0 && tenderedValue !== null ? tenderedValue : undefined,
        idempotencyKey: idempotencyKey.current,
      });
      idempotencyKey.current = null;
      onPaid(result, patient);
    } catch (error) {
      const status = apiErrorStatus(error);
      const message = apiErrorMessage(error, 'The payment did not go through.');
      if (status === 409) {
        idempotencyKey.current = null;
        const before = data;
        const fresh = (await bill.refetch()).data;
        const changes = describeChanges(before, fresh);
        setChangeNotice([message, ...changes]);
        if (fresh) {
          const keys = new Set(fresh.groups.filter((g) => !g.priceAtDispense).map((g) => g.key));
          applySelection(new Set([...sel].filter((k) => keys.has(k))), fresh.groups);
        }
        toast.warning('The bill changed. Check it, then take the payment again.');
      } else if (status === undefined) {
        // Keep the key: retrying the same attempt can never charge twice.
        setServerError('Could not reach the server, so the payment is not confirmed. Press the button again to retry; the patient will not be charged twice.');
      } else if (status >= 500) {
        setServerError(`${message} Press the button again to retry; the patient will not be charged twice.`);
      } else {
        idempotencyKey.current = null;
        setServerError(message);
      }
    }
  };

  if (bill.isLoading) {
    return (
      <div className="space-y-3 p-4 md:p-5">
        <Skeleton className="h-16" />
        <Skeleton className="h-40" />
        <Skeleton className="h-56" />
      </div>
    );
  }

  if (bill.isError || !data || !patient) {
    return (
      <EmptyState
        title="The bill could not load"
        description={apiErrorMessage(bill.error, 'Check the connection, then try again.')}
        action={<Button variant="outline" className="h-10" onClick={() => bill.refetch()}>Try again</Button>}
      />
    );
  }

  const [first, ...rest] = patient.name.trim().split(/\s+/);
  const coverageText = patient.coverage ? `${patient.coverage.payerName} · ${patient.coverage.description}` : 'Self-pay';
  const hasPlan = groups.some((g) => g.kind === 'treatment_plan');

  return (
    <div>
      <PatientBanner
        patient={{ firstName: first, lastName: rest.join(' '), age: patient.age, gender: patient.sex, patientId: patient.patientCode, allergies: patient.allergies }}
        coverage={coverageText}
        showJourney={false}
        actions={<Badge variant="neutral" className="h-8 whitespace-nowrap px-3 text-sm tabular-nums">Wallet {formatLe(walletBalance)}</Badge>}
      />

      {changeNotice && (
        <div role="alert" className="mx-4 mt-4 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm md:mx-5">
          <p className="font-medium">The bill changed since you opened it.</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {changeNotice.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
        </div>
      )}

      {groups.length === 0 ? (
        <EmptyState
          title={`${first} owes nothing`}
          description="Everything on this bill is paid."
          action={<Button className="h-10" onClick={onDone}>Back to the desk</Button>}
        />
      ) : (
        <div className="grid items-start gap-4 p-4 md:p-5 xl:grid-cols-[minmax(0,1fr)_360px]">
          {/* Bill */}
          <section aria-labelledby="bill-heading" className="rounded-lg border bg-card">
            <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
              <h2 id="bill-heading" className="text-sm font-semibold">What {firstName(patient.name)} owes</h2>
              <Button variant="ghost" className="h-10" onClick={() => applySelection(allOn ? new Set() : new Set(payable.map((g) => g.key)))} disabled={payable.length === 0}>
                {allOn ? 'Unselect all' : 'Select all'}
              </Button>
            </header>
            <div className="space-y-2 p-3">
              {groups.map((g) => {
                if (g.priceAtDispense) {
                  return (
                    <div key={g.key} className="rounded-lg border border-dashed border-warning/40 bg-warning/5">
                      <div className="flex flex-wrap items-start justify-between gap-3 p-3">
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium">{g.title} {g.refNumber}</span>
                            <Badge variant="warning" className="whitespace-nowrap">Price at dispense</Badge>
                          </span>
                          <span className="text-xs text-muted-foreground">{g.subtitle}</span>
                          {g.lines.length > 0 && <span className="text-xs text-muted-foreground">{g.lines.map((l) => l.label).join(', ')}</span>}
                          <span className="text-xs text-muted-foreground">No price yet. It is priced and paid when the medicines are given out.</span>
                        </span>
                        <Button asChild variant="outline" className="h-10 whitespace-nowrap">
                          <Link to={`/reception/dispense/${g.refId}`}>Price and give medicines</Link>
                        </Button>
                      </div>
                    </div>
                  );
                }
                const meta = kindMeta(g.kind);
                const on = sel.has(g.key);
                const id = `bill-${g.key.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
                const extras = [
                  g.coverage > 0 ? `cover ${formatLe(g.coverage)}` : '',
                  g.paid > 0 ? `paid ${formatLe(g.paid)}` : '',
                ].filter(Boolean);
                return (
                  <div key={g.key} className={cn('rounded-lg border', on ? 'border-primary/40' : 'border-border')}>
                    <div className="flex items-start gap-3 p-3">
                      <Checkbox
                        id={id}
                        checked={on}
                        onCheckedChange={(v) => {
                          const next = new Set(sel);
                          if (v === true) next.add(g.key);
                          else next.delete(g.key);
                          applySelection(next);
                        }}
                        className="mt-0.5 h-5 w-5"
                      />
                      <label htmlFor={id} className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-start justify-between gap-3">
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium">{g.title}</span>
                            {g.kind !== 'order' && meta.label.toLowerCase() !== g.title.toLowerCase() && (
                              <Badge variant={meta.tone} className="whitespace-nowrap">{meta.label}</Badge>
                            )}
                            {g.isOldBalance && <Badge variant="warning" className="whitespace-nowrap">Earlier visit</Badge>}
                          </span>
                          <span className="text-xs text-muted-foreground">{g.subtitle}</span>
                          {extras.length > 0 && (
                            <span className="text-xs tabular-nums text-muted-foreground">
                              Full price {formatLe(g.gross)} · {extras.join(' · ')}
                            </span>
                          )}
                        </span>
                        <span className="whitespace-nowrap text-sm font-semibold tabular-nums">{formatLe(g.due)}</span>
                      </label>
                    </div>
                    {g.lines.length > 0 && (
                      <ul className="space-y-1 border-t bg-muted/30 py-2 pl-11 pr-3 text-sm">
                        {g.lines.map((l, i) => (
                          <li key={i} className="flex justify-between gap-3">
                            <span className="min-w-0">{l.label}</span>
                            <span className="whitespace-nowrap tabular-nums text-muted-foreground">{formatLe(l.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
              {hasPlan && (
                <p className="px-1 pt-1 text-xs text-muted-foreground">A treatment plan is paid as one item, so its tests and medicines never show up twice.</p>
              )}
            </div>
          </section>

          {/* Payment */}
          <aside aria-labelledby="pay-heading" className="space-y-4 rounded-lg border bg-card p-4">
            <h2 id="pay-heading" className="text-sm font-semibold">Take payment</h2>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Selected items</dt>
                <dd className="tabular-nums">{formatLe(gross)}</dd>
              </div>
              {cover > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{patient.coverage?.payerName ?? 'Insurance'} covers</dt>
                  <dd className="tabular-nums">− {formatLe(cover)}</dd>
                </div>
              )}
              {alreadyPaid > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Already paid</dt>
                  <dd className="tabular-nums">− {formatLe(alreadyPaid)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3 border-t pt-2">
                <dt className="font-medium">Patient pays</dt>
                <dd className="text-xl font-semibold tabular-nums">{formatLe(due)}</dd>
              </div>
            </dl>

            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">Paid with</legend>
              {rows.map((row, i) => {
                const n = i + 1;
                const mobile = row.method === 'orange_money' || row.method === 'afrimoney';
                return (
                  <div key={row.id} className="space-y-2">
                    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,7.5rem)_auto] items-center gap-2">
                      <select
                        aria-label={`Method for payment ${n}`}
                        value={row.method}
                        onChange={(e) => updateRow(row.id, { method: e.target.value as PaymentMethod })}
                        className="h-10 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {METHODS.map((m) => (
                          <option key={m} value={m} disabled={m === 'wallet' && walletBalance <= 0 && row.method !== 'wallet'}>
                            {m === 'wallet' && walletBalance <= 0 ? 'Wallet (empty)' : METHOD_LABEL[m]}
                          </option>
                        ))}
                      </select>
                      <Input
                        aria-label={`Amount for payment ${n} in Leones`}
                        inputMode="decimal"
                        value={row.amount}
                        onChange={(e) => updateRow(row.id, { amount: e.target.value })}
                        onKeyDown={blockEnter}
                        className="h-10 text-right tabular-nums"
                      />
                      {rows.length > 1 ? (
                        <Button variant="ghost" size="icon" className="h-10 w-10" aria-label={`Remove payment ${n}`} onClick={() => removeRow(row.id)}>
                          <X className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      ) : (
                        <span className="w-0" />
                      )}
                    </div>
                    {mobile && (
                      <Input
                        aria-label={`${METHOD_LABEL[row.method]} reference for payment ${n} (optional)`}
                        placeholder={`${METHOD_LABEL[row.method]} reference (optional)`}
                        value={row.reference}
                        onChange={(e) => updateRow(row.id, { reference: e.target.value })}
                        onKeyDown={blockEnter}
                        className="h-10"
                      />
                    )}
                  </div>
                );
              })}
              {rows.length < METHODS.length && (
                <Button variant="ghost" className="h-10 gap-1.5 px-2" onClick={addRow}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> Split with another method
                </Button>
              )}
              {walletPart > 0 && (
                <p className={cn('text-xs tabular-nums', walletShort ? 'text-critical' : 'text-muted-foreground')}>
                  Wallet has {formatLe(walletBalance)}.
                </p>
              )}
            </fieldset>

            {cashPart > 0 && (
              <div className="space-y-2">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,7.5rem)] items-center gap-2">
                  <Label htmlFor="cash-tendered">Cash handed over</Label>
                  <Input
                    id="cash-tendered"
                    inputMode="decimal"
                    value={tendered}
                    onChange={(e) => {
                      touch();
                      setTendered(e.target.value);
                    }}
                    onKeyDown={blockEnter}
                    placeholder={amountInput(cashPart)}
                    className="h-10 text-right tabular-nums"
                  />
                </div>
                <div className="flex justify-between gap-3 text-sm" aria-live="polite">
                  <span className="text-muted-foreground">Change to give</span>
                  <span className={cn('font-semibold tabular-nums', change > 0 && 'text-success')}>
                    {tenderedValue === null ? '—' : formatLe(Math.max(0, change))}
                  </span>
                </div>
              </div>
            )}

            {mismatch && (
              <p role="alert" className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
                {mismatch}
              </p>
            )}
            {serverError && (
              <p role="alert" className="rounded-md border border-critical/30 bg-critical/10 px-3 py-2 text-sm text-critical">
                {serverError}
              </p>
            )}

            <Button type="button" className="h-[52px] w-full text-base font-semibold tabular-nums" disabled={!canPay} onClick={takePayment}>
              {checkout.isPending
                ? 'Taking payment…'
                : selected.length === 0
                  ? 'Tick at least one item'
                  : due === 0
                    ? 'Confirm · nothing to pay'
                    : canPay
                      ? `Take ${formatLe(due)} · one receipt`
                      : 'Take payment'}
            </Button>
            <p className="text-xs text-muted-foreground">One payment, one receipt. Lab, pharmacy and nurses are told straight away.</p>
          </aside>
        </div>
      )}
    </div>
  );
}
