import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Loader2, Send } from 'lucide-react';
import { cn } from '@/lib/utils';

export type BedsideRdtKey =
  | 'malaria'
  | 'typhoid'
  | 'blood_glucose'
  | 'urine_dipstick'
  | 'pregnancy_test'
  | 'hiv_rdt'
  | 'hepb_rdt'
  | 'syphilis_rdt';

export type SelectedRdtsState = Partial<Record<BedsideRdtKey, boolean>>;

export const DOCTOR_RDT_CATALOG: Array<{
  key: BedsideRdtKey;
  testCode: string;
  label: string;
  detail: string;
  priceField: string;
  defaultPrice: number;
}> = [
  {
    key: 'malaria',
    testCode: 'RAPID_MALARIA',
    label: 'Rapid Malaria Test (RDT)',
    detail: 'HRP-2 / pLDH antigen bedside blood test',
    priceField: 'rapid_malaria',
    defaultPrice: 50,
  },
  {
    key: 'typhoid',
    testCode: 'RAPID_TYPHOID',
    label: 'Rapid Typhoid Test (RDT)',
    detail: 'Salmonella Typhi O/H IgM/IgG rapid test',
    priceField: 'rapid_typhoid',
    defaultPrice: 50,
  },
  {
    key: 'blood_glucose',
    testCode: 'RAPID_GLUCOSE',
    label: 'Bedside Blood Glucose (RBG / FBG)',
    detail: 'Capillary glucometer point-of-care check',
    priceField: 'rapid_blood_glucose',
    defaultPrice: 40,
  },
  {
    key: 'urine_dipstick',
    testCode: 'RAPID_URINE_DIPSTICK',
    label: 'Urine Dipstick',
    detail: 'Protein, glucose, ketones, leukocytes & nitrites',
    priceField: 'rapid_urine_dipstick',
    defaultPrice: 40,
  },
  {
    key: 'pregnancy_test',
    testCode: 'RAPID_PREGNANCY',
    label: 'Pregnancy Test (Urine hCG)',
    detail: 'Qualitative bedside beta-hCG strip',
    priceField: 'rapid_pregnancy',
    defaultPrice: 50,
  },
  {
    key: 'hiv_rdt',
    testCode: 'RAPID_HIV',
    label: 'HIV 1/2 Rapid Screening',
    detail: 'Point-of-care antibody/antigen rapid strip',
    priceField: 'rapid_hiv',
    defaultPrice: 60,
  },
  {
    key: 'hepb_rdt',
    testCode: 'RAPID_HEPB',
    label: 'Hepatitis B Surface Antigen (HBsAg)',
    detail: 'Rapid lateral-flow HBsAg screening',
    priceField: 'rapid_hepb',
    defaultPrice: 60,
  },
  {
    key: 'syphilis_rdt',
    testCode: 'RAPID_SYPHILIS',
    label: 'Syphilis Rapid Test (RPR / TP)',
    detail: 'Treponemal rapid bedside screening',
    priceField: 'rapid_syphilis',
    defaultPrice: 60,
  },
];

interface DoctorRdtOrderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedRdts: SelectedRdtsState;
  onToggleRdt: (key: BedsideRdtKey, checked: boolean) => void;
  servicePrices?: Record<string, number>;
  onCancel: () => void;
  onSubmit: () => void;
  isPending: boolean;
}

export function DoctorRdtOrderModal({
  open,
  onOpenChange,
  selectedRdts,
  onToggleRdt,
  servicePrices = {},
  onCancel,
  onSubmit,
  isPending,
}: DoctorRdtOrderModalProps) {
  const selectedKeys = DOCTOR_RDT_CATALOG.filter((item) => selectedRdts[item.key]);
  const totalEstimate = selectedKeys.reduce(
    (sum, item) => sum + Number(servicePrices[item.priceField] ?? item.defaultPrice),
    0,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Order Bedside Rapid Tests (Point-of-Care)</DialogTitle>
          <DialogDescription>
            Performed at the Nursing Station (not sent to external LIS). Patient clears fee at reception, then nurse records the bedside result.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 py-2 overflow-y-auto pr-1">
          {DOCTOR_RDT_CATALOG.map((rdt) => {
            const checked = Boolean(selectedRdts[rdt.key]);
            const price = Number(servicePrices[rdt.priceField] ?? rdt.defaultPrice);
            return (
              <label
                key={rdt.key}
                className={cn(
                  'flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors',
                  checked
                    ? 'border-emerald-500 bg-emerald-50/70 shadow-2xs'
                    : 'border-slate-200 hover:bg-slate-50'
                )}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  checked={checked}
                  onChange={(e) => onToggleRdt(rdt.key, e.target.checked)}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-950 leading-snug">{rdt.label}</p>
                    <span className="text-xs font-semibold text-slate-900 shrink-0">Le {price}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground leading-tight">{rdt.detail}</p>
                </div>
              </label>
            );
          })}
        </div>

        <DialogFooter className="flex items-center justify-between sm:justify-between border-t pt-3">
          <span className="text-xs text-slate-500">
            {selectedKeys.length > 0
              ? `${selectedKeys.length} test${selectedKeys.length === 1 ? '' : 's'} · Est. Le ${totalEstimate.toLocaleString()}`
              : 'Select one or more bedside tests'}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button onClick={onSubmit} disabled={isPending || selectedKeys.length === 0}>
              {isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
              Order Bedside RDT
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
