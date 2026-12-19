import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCloseTill, useCurrentTill, useOpenTill } from '@/hooks/useBilling';
import { apiErrorMessage } from '@/lib/apiError';
import { cn } from '@/lib/utils';
import type { TillSession } from '@/services/billingService';
import { blockEnter, formatLe, parseAmount, round2 } from './format';

interface TillButtonProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const COUNTED_FIELDS = [
  { key: 'cash', label: 'Cash counted' },
  { key: 'orange_money', label: 'Orange Money on the phone' },
  { key: 'afrimoney', label: 'Afrimoney on the phone' },
] as const;

type CountKey = (typeof COUNTED_FIELDS)[number]['key'];

/** Cash the server expects in the drawer at close (float + cash taken − cash paid out). */
export function expectedInDrawer(till: TillSession): number {
  return till.expectedInDrawer ?? round2(till.expected.cash - (till.cashExpenditures ?? 0));
}

/** New money taken this shift, excluding the opening float and wallet debits. */
export function collectedThisShift(till: TillSession): number {
  return (
    till.collected ??
    round2(till.expected.cash - (till.openingFloat || 0) + till.expected.orange_money + till.expected.afrimoney)
  );
}

/** Expected amount per counted method, exactly as the server computes it at close. */
function expectedFor(till: TillSession, key: CountKey): number {
  return key === 'cash' ? expectedInDrawer(till) : till.expected[key];
}

/** Top-bar shift pill (a cashier session; called a till in the code) with the expected amounts, and the end-of-shift count form. */
export function TillButton({ open, onOpenChange }: TillButtonProps) {
  const { data: till, isLoading, isError, refetch } = useCurrentTill();
  const openTill = useOpenTill();
  const [floatValue, setFloatValue] = useState('');
  const [closing, setClosing] = useState<TillSession | null>(null);

  const pill = isLoading ? 'My shift' : till ? `My shift · ${formatLe(collectedThisShift(till))}` : 'Shift not started';

  const startTill = async () => {
    try {
      await openTill.mutateAsync(parseAmount(floatValue));
      setFloatValue('');
      toast.success('Shift started.');
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Your shift could not be started. Try again.'));
    }
  };

  return (
    <>
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={pill}
            className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full border border-white/25 px-3 text-sm font-medium tabular-nums text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <Wallet className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{pill}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" sideOffset={8} collisionPadding={8} className="w-[min(22rem,calc(100vw-1rem))] p-4 shadow-lg">
          {isError ? (
            <div className="space-y-3">
              <p className="text-sm">Your shift could not load.</p>
              <Button variant="outline" className="h-10" onClick={() => refetch()}>Try again</Button>
            </div>
          ) : !till ? (
            <div className="space-y-3">
              <div>
                <h2 className="text-sm font-semibold">My shift</h2>
                <p className="text-xs text-muted-foreground">Your shift has not started. It starts by itself with your first payment, or start it now and enter the cash already in the drawer.</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="till-float">Cash in the drawer to start (Le)</Label>
                <Input
                  id="till-float"
                  inputMode="decimal"
                  value={floatValue}
                  onChange={(e) => setFloatValue(e.target.value)}
                  onKeyDown={blockEnter}
                  placeholder="0"
                  className="h-10 tabular-nums"
                />
              </div>
              <Button className="h-10 w-full" onClick={startTill} disabled={openTill.isPending}>
                {openTill.isPending ? 'Starting…' : 'Start my shift'}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <h2 className="text-sm font-semibold">My shift</h2>
                <p className="text-xs text-muted-foreground">
                  Started {format(new Date(till.openedAt), 'HH:mm')} by {till.cashierName} · {till.receiptCount} receipt{till.receiptCount === 1 ? '' : 's'}
                </p>
              </div>
              <dl className="space-y-1.5 text-sm">
                <TillRow label="Cash taken" value={formatLe(round2(till.expected.cash - (till.openingFloat || 0)))} />
                <TillRow label="Orange Money" value={formatLe(till.expected.orange_money)} />
                <TillRow label="Afrimoney" value={formatLe(till.expected.afrimoney)} />
                <div className="flex items-center justify-between border-t pt-2 font-semibold">
                  <dt>Collected this shift</dt>
                  <dd className="tabular-nums">{formatLe(collectedThisShift(till))}</dd>
                </div>
                <TillRow label="Cash to start (float)" value={formatLe(till.openingFloat || 0)} muted />
                {(till.cashExpenditures ?? 0) > 0 && (
                  <TillRow label="Cash paid out of the drawer" value={`− ${formatLe(till.cashExpenditures)}`} muted />
                )}
                {till.expected.expenditures - (till.cashExpenditures ?? 0) > 0.009 && (
                  <TillRow
                    label="Paid out by mobile money"
                    value={`− ${formatLe(round2(till.expected.expenditures - (till.cashExpenditures ?? 0)))}`}
                    muted
                  />
                )}
                <TillRow label="Cash that should be in the drawer" value={formatLe(expectedInDrawer(till))} />
                <TillRow label="Paid from patient wallets (not in the drawer)" value={formatLe(till.expected.wallet)} muted />
              </dl>
              <p className="text-xs text-muted-foreground">End your shift when you hand over. The next cashier starts their own shift; the end-of-day report adds all shifts together.</p>
              <Button
                className="h-10 w-full"
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                  setClosing(till);
                }}
              >
                Count the money and end my shift
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>
      {closing && <CloseTillDialog till={closing} onClose={() => setClosing(null)} />}
    </>
  );
}

function TillRow({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={cn('flex items-center justify-between gap-3', muted && 'text-muted-foreground')}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function CloseTillDialog({ till, onClose }: { till: TillSession; onClose: () => void }) {
  const closeTill = useCloseTill();
  const [counted, setCounted] = useState<Record<CountKey, string>>({ cash: '', orange_money: '', afrimoney: '' });
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TillSession | null>(null);

  // Preview only; the server's variance is the one recorded.
  const preview = useMemo(() => {
    const out = {} as Record<CountKey, number | null>;
    for (const { key } of COUNTED_FIELDS) {
      out[key] = counted[key].trim() === '' ? null : round2(parseAmount(counted[key]) - expectedFor(till, key));
    }
    return out;
  }, [counted, till]);

  const allEntered = COUNTED_FIELDS.every(({ key }) => counted[key].trim() !== '');
  const anyVariance = COUNTED_FIELDS.some(({ key }) => (preview[key] ?? 0) !== 0);
  const noteMissing = anyVariance && !note.trim();

  const submit = async () => {
    setError(null);
    if (!allEntered) {
      setError('Enter what you counted for each method. Enter 0 if there is none.');
      return;
    }
    if (noteMissing) {
      setError('The count does not match. Write a short note saying why.');
      return;
    }
    try {
      const closed = await closeTill.mutateAsync({
        id: till._id,
        counted: { cash: parseAmount(counted.cash), orange_money: parseAmount(counted.orange_money), afrimoney: parseAmount(counted.afrimoney) },
        note: note.trim() || undefined,
      });
      setResult(closed);
      toast.success('Shift ended.');
    } catch (e) {
      setError(apiErrorMessage(e, 'Your shift could not be ended. Try again.'));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1rem)] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{result ? 'Shift ended' : 'End my shift'}</DialogTitle>
          <DialogDescription>
            {result ? `Ended at ${format(new Date(result.closedAt ?? Date.now()), 'HH:mm')}.` : 'Count the drawer and check the mobile money balances, then enter what you found.'}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <dl className="space-y-1.5 text-sm">
            {COUNTED_FIELDS.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between gap-3">
                <dt>{label.replace(' counted', '').replace(' on the phone', '')}</dt>
                <dd className="tabular-nums">
                  {formatLe(result.counted?.[key] ?? 0)}
                  {result.variance && result.variance[key] !== 0 && (
                    <span className="ml-2 text-warning">({result.variance[key] > 0 ? '+' : ''}{formatLe(result.variance[key])})</span>
                  )}
                </dd>
              </div>
            ))}
            <div className="flex items-center justify-between border-t pt-2 font-semibold">
              <dt>Difference</dt>
              <dd className={cn('tabular-nums', result.variance?.total ? 'text-warning' : '')}>{formatLe(result.variance?.total ?? 0)}</dd>
            </div>
          </dl>
        ) : (
          <div className="space-y-3">
            {COUNTED_FIELDS.map(({ key, label }) => {
              const v = preview[key];
              return (
                <div key={key} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <Label htmlFor={`count-${key}`}>{label}</Label>
                    <span className="text-xs tabular-nums text-muted-foreground">Expected {formatLe(expectedFor(till, key))}</span>
                  </div>
                  <Input
                    id={`count-${key}`}
                    inputMode="decimal"
                    value={counted[key]}
                    onChange={(e) => setCounted((c) => ({ ...c, [key]: e.target.value }))}
                    onKeyDown={blockEnter}
                    className="h-10 tabular-nums"
                    aria-describedby={`count-${key}-diff`}
                  />
                  <p id={`count-${key}-diff`} className={cn('text-xs tabular-nums', v ? 'text-warning' : 'text-muted-foreground')}>
                    {v === null ? '' : v === 0 ? 'Matches' : v > 0 ? `${formatLe(v)} over` : `${formatLe(-v)} short`}
                  </p>
                </div>
              );
            })}
            <div className="space-y-1.5">
              <Label htmlFor="count-note">Note{anyVariance ? ' (required when the count does not match)' : ' (optional)'}</Label>
              <Textarea id="count-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} aria-invalid={noteMissing || undefined} />
            </div>
            {error && (
              <p role="alert" className="rounded-md border border-critical/30 bg-critical/10 px-3 py-2 text-sm text-critical">
                {error}
              </p>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          {result ? (
            <Button className="h-10" onClick={onClose}>Done</Button>
          ) : (
            <>
              <Button variant="outline" className="h-10" onClick={onClose}>Cancel</Button>
              <Button className="h-10" onClick={submit} disabled={closeTill.isPending}>
                {closeTill.isPending ? 'Ending…' : 'End shift'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
