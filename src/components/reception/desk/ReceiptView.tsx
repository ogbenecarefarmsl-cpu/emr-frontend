import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { Check, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useMyBranch } from '@/hooks/useBranch';
import { useThermalPrint } from '@/hooks/useThermalPrint';
import type { ReceiptData } from '@/utils/escpos';
import type { BillPatient, CheckoutResult, PaymentMethod, Receipt } from '@/services/billingService';
import { firstName, formatLe, methodLabel, sexLetter } from './format';

interface ReceiptViewProps {
  result: CheckoutResult;
  patient: BillPatient | null;
  onNext: () => void;
}

const PRINT_METHODS: PaymentMethod[] = ['cash', 'orange_money', 'afrimoney', 'wallet'];

/**
 * Map a billing receipt into the thermal printer's ReceiptData.
 * ReceiptData holds one payment method, so a split payment prints the largest part's method
 * and names every method in the order-number line.
 */
function toReceiptData(
  receipt: Receipt,
  patient: BillPatient | null,
  cashier: string,
  branch: ReturnType<typeof useMyBranch>['data'],
): ReceiptData {
  const largest = [...receipt.payments].sort((a, b) => b.amount - a.amount)[0];
  const method = PRINT_METHODS.includes(largest?.method as PaymentMethod) ? (largest.method as PaymentMethod) : 'cash';
  const split = receipt.payments.length > 1 ? ` · ${receipt.payments.map((p) => `${methodLabel(p.method)} ${formatLe(p.amount)}`).join(' + ')}` : '';
  return {
    receiptNumber: receipt.receiptNumber,
    orderNumber: `${receipt.items.map((i) => i.refNumber).filter(Boolean).join(', ')}${split}`,
    patientName: receipt.patientName,
    patientId: receipt.patientCode,
    patientPhone: patient?.phone,
    patientAge: patient?.age != null ? `${patient.age} y` : undefined,
    patientGender: sexLetter(patient?.sex) || undefined,
    tests: receipt.items.map((i) => ({ code: i.refNumber, name: i.title, price: i.amount })),
    subtotal: receipt.total,
    discount: 0,
    discountType: 'fixed',
    total: receipt.total,
    amountPaid: receipt.cashTendered ?? receipt.total,
    paymentMethod: method,
    paymentDate: receipt.createdAt,
    cashier: receipt.cashierName || cashier,
    branch: branch
      ? {
          name: branch.name,
          address: branch.address,
          phone: branch.phone,
          email: branch.email,
          tagline: branch.tagline,
          website: branch.website,
          operatingHours: branch.operatingHours,
          footerText: branch.footerText,
        }
      : undefined,
  };
}

/** After payment: receipt, where the patient goes next, print, next patient. */
export function ReceiptView({ result, patient, onNext }: ReceiptViewProps) {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { data: branch } = useMyBranch();
  const { printBothCopies } = useThermalPrint();
  const [printing, setPrinting] = useState(false);
  const { receipt, nextSteps } = result;
  const who = firstName(receipt.patientName);
  const time = (() => {
    const d = new Date(receipt.createdAt);
    return Number.isNaN(d.getTime()) ? '' : format(d, 'HH:mm');
  })();

  const print = async () => {
    setPrinting(true);
    try {
      const data = toReceiptData(receipt, patient, user?.fullName || profile?.full_name || 'Cashier', branch);
      const res = await printBothCopies(null, null, receipt.receiptNumber, data);
      if (res.success) toast.success(`Receipt ${receipt.receiptNumber} printed.`);
      else
        toast.error('No receipt printer answered.', {
          action: { label: 'Printer setup', onClick: () => navigate('/reception/printer') },
        });
    } catch {
      toast.error('The receipt could not be printed.');
    } finally {
      setPrinting(false);
    }
  };

  const steps = nextSteps.length > 0 ? nextSteps : [{ kind: 'none' as const, text: 'Nothing else today.' }];

  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 md:p-5">
      <section aria-labelledby="receipt-heading" className="rounded-lg border bg-card p-4">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-success/10 text-success">
            <Check className="h-5 w-5" strokeWidth={3} />
          </span>
          <div className="min-w-0">
            <h1 id="receipt-heading" className="text-lg font-semibold tabular-nums">Paid · {receipt.receiptNumber}</h1>
            <p className="text-sm text-muted-foreground tabular-nums">
              {receipt.patientName} · {receipt.patientCode}
              {time && ` · ${time}`}
            </p>
          </div>
        </div>
        <ul className="mt-4 space-y-1.5 text-sm">
          {receipt.items.map((item, i) => (
            <li key={`${item.refId}-${i}`} className="flex justify-between gap-3">
              <span className="min-w-0">{item.title}</span>
              <span className="whitespace-nowrap tabular-nums">{formatLe(item.amount)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-baseline justify-between gap-3 border-t pt-3">
          <span className="font-medium">Total paid</span>
          <span className="text-xl font-semibold tabular-nums">{formatLe(receipt.total)}</span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground tabular-nums">
          Paid with {receipt.payments.map((p) => `${methodLabel(p.method)} ${formatLe(p.amount)}${p.reference ? ` (ref ${p.reference})` : ''}`).join(' + ') || 'no payment needed'}
        </p>
        {receipt.change > 0 && (
          <p className="mt-2 rounded-md bg-success/10 px-3 py-2 text-sm font-semibold text-success tabular-nums">Give change: {formatLe(receipt.change)}</p>
        )}
      </section>

      <section aria-labelledby="next-heading" className="rounded-lg border bg-card p-4">
        <h2 id="next-heading" className="text-sm font-semibold">Where {who} goes next</h2>
        <ul className="mt-2 space-y-2">
          {steps.map((step, i) => (
            <li key={i} className="flex flex-wrap items-center gap-3">
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-primary" />
              <span className="min-w-0 flex-1 text-sm">{step.text}</span>
              {step.kind === 'pharmacy' && step.prescriptionId && (
                <Button variant="outline" className="h-10" onClick={() => navigate(`/reception/dispense/${step.prescriptionId}`)}>
                  Dispense here
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-2 sm:grid-cols-2">
        <Button variant="outline" className="h-11 gap-2" onClick={print} disabled={printing}>
          <Printer className="h-4 w-4" aria-hidden="true" /> {printing ? 'Printing…' : 'Print receipt'}
        </Button>
        <Button className="h-11" onClick={onNext}>Next patient</Button>
      </div>
    </div>
  );
}
