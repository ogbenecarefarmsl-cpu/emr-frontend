import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Loader2, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useMyServicePrices } from '@/hooks/useServicePrices';
import { useRefreshCareTasks } from '@/hooks/useCareTasks';
import { careTaskService } from '@/services/careTaskService';
import { apiErrorMessage } from '@/lib/apiError';

interface PriceRow {
  code: string;
  label: string;
  category?: string;
  amount: number;
  isActive?: boolean;
  isCustom?: boolean;
}

interface Chosen {
  key: string;
  serviceCode?: string;
  name: string;
  price: number;
}

interface ProcedureModalProps {
  open: boolean;
  onClose: () => void;
  visitId?: string;
  patientName?: string;
  /** Nurses open this without a visit and choose the patient here */
  visitOptions?: Array<{ id: string; label: string }>;
}

/** Order procedures from the branch price list. Reception collects, then nurses see them on their list. */
export function ProcedureModal({ open, onClose, visitId, patientName, visitOptions }: ProcedureModalProps) {
  const refresh = useRefreshCareTasks();
  const prices = useMyServicePrices();
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<Chosen[]>([]);
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [emergency, setEmergency] = useState(false);
  const [notes, setNotes] = useState('');
  const [pickedVisit, setPickedVisit] = useState('');

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setChosen([]);
    setCustomName('');
    setCustomPrice('');
    setEmergency(false);
    setNotes('');
    setPickedVisit('');
  }, [open, visitId]);

  // Services the clinic added itself; the built-in fees (consultation, rapid tests...) are not procedures.
  const services = useMemo(
    () => ((Array.isArray(prices.data) ? prices.data : []) as PriceRow[]).filter((p) => p.isCustom && p.isActive !== false),
    [prices.data],
  );
  const query = search.trim().toLowerCase();
  const shown = services.filter((s) => !query || `${s.label} ${s.category ?? ''}`.toLowerCase().includes(query));
  const total = chosen.reduce((sum, c) => sum + c.price, 0);
  const targetVisit = visitId || pickedVisit;

  const toggle = (s: PriceRow) =>
    setChosen((list) =>
      list.some((c) => c.key === s.code)
        ? list.filter((c) => c.key !== s.code)
        : [...list, { key: s.code, serviceCode: s.code, name: s.label, price: Number(s.amount) || 0 }],
    );

  const customAmount = Number(customPrice);
  const customValid = !!customName.trim() && customPrice.trim() !== '' && Number.isFinite(customAmount) && customAmount >= 0;
  const addCustom = () => {
    if (!customValid) return;
    const name = customName.trim();
    if (chosen.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      toast.info(`${name} is already added`);
      return;
    }
    setChosen((list) => [...list, { key: `other:${name}`, name, price: customAmount }]);
    setCustomName('');
    setCustomPrice('');
  };

  const submit = useMutation({
    mutationFn: () =>
      careTaskService.orderProcedures({
        visitId: targetVisit,
        emergency,
        notes: notes.trim() || undefined,
        items: chosen.map((c) => (c.serviceCode ? { serviceCode: c.serviceCode } : { name: c.name, price: c.price })),
      }),
    onSuccess: () => {
      toast.success(emergency ? 'Sent to the nurses as an emergency. Reception collects afterwards.' : 'Procedure sent. The nurse does it after the patient pays at reception.');
      refresh();
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Could not order the procedure')),
  });

  // Typed but not added: do not silently drop it
  const unfinishedCustom = !!customName.trim() || !!customPrice.trim();

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[90vh] max-w-xl flex-col">
        <DialogHeader>
          <DialogTitle>Order a procedure</DialogTitle>
          <DialogDescription>{patientName ? `${patientName}. ` : ''}A nurse carries it out once the patient has paid.</DialogDescription>
        </DialogHeader>

        <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
          {visitOptions && (
            <div className="space-y-1">
              <label htmlFor="procedure-visit" className="text-sm font-medium">
                Patient
              </label>
              <select
                id="procedure-visit"
                value={pickedVisit}
                onChange={(e) => setPickedVisit(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Choose a patient with an open visit</option>
                {visitOptions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-2">
            {services.length > 6 && (
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search the price list" aria-label="Search the price list" className="h-10 pl-9" />
              </div>
            )}
            {prices.isLoading ? (
              <p className="py-4 text-sm text-muted-foreground">Loading price list…</p>
            ) : prices.isError ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-critical/30 bg-critical/10 p-3 text-sm text-critical">
                The price list could not be loaded.
                <Button variant="outline" size="sm" className="h-9" onClick={() => prices.refetch()}>
                  Try again
                </Button>
              </div>
            ) : services.length === 0 ? (
              <p className="rounded-lg border bg-muted/50 p-3 text-sm text-muted-foreground">
                No procedures on the price list yet. An admin can add them under Service Pricing. Until then, type the name and price below.
              </p>
            ) : shown.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">Nothing on the price list matches "{search.trim()}".</p>
            ) : (
              <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border">
                {shown.map((s) => (
                  <li key={s.code}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50">
                      <Checkbox checked={chosen.some((c) => c.key === s.code)} onCheckedChange={() => toggle(s)} />
                      <span className="min-w-0 flex-1 text-sm">{s.label}</span>
                      <span className="text-sm tabular-nums text-muted-foreground">Le {Number(s.amount || 0).toLocaleString()}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">Not on the list</legend>
            <div className="flex flex-wrap gap-2">
              <Input value={customName} onChange={(e) => setCustomName(e.target.value)} maxLength={120} placeholder="Procedure name" aria-label="Procedure name" className="h-10 min-w-40 flex-1" />
              <Input type="number" min={0} value={customPrice} onChange={(e) => setCustomPrice(e.target.value)} placeholder="Price (Le)" aria-label="Price in Leones" className="h-10 w-28" />
              <Button type="button" variant="outline" className="h-10" disabled={!customValid} onClick={addCustom}>
                <Plus className="mr-1 h-4 w-4" aria-hidden="true" /> Add
              </Button>
            </div>
          </fieldset>

          {chosen.length > 0 && (
            <ul aria-label="Chosen procedures" className="divide-y rounded-lg border">
              {chosen.map((c) => (
                <li key={c.key} className="flex items-center gap-3 py-1 pl-3 pr-1 text-sm">
                  <span className="min-w-0 flex-1">{c.name}</span>
                  <span className="tabular-nums">Le {c.price.toLocaleString()}</span>
                  <Button type="button" variant="ghost" size="icon" className="h-9 w-9" aria-label={`Remove ${c.name}`} onClick={() => setChosen((list) => list.filter((x) => x.key !== c.key))}>
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
              <li className="flex justify-between px-3 py-2 text-sm font-semibold tabular-nums">
                <span>Total</span>
                <span>Le {total.toLocaleString()}</span>
              </li>
            </ul>
          )}

          <div className="space-y-1">
            <label htmlFor="procedure-notes" className="text-sm font-medium">
              Note for the nurse <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Textarea id="procedure-notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Which wound, what size, what to use" />
          </div>

          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3">
            <Checkbox checked={emergency} onCheckedChange={(v) => setEmergency(v === true)} className="mt-0.5" />
            <span>
              <span className="block text-sm font-medium">Emergency: do it now</span>
              <span className="block text-xs text-muted-foreground">The nurse does not wait for payment. The bill stays open at reception.</span>
            </span>
          </label>
        </div>

        <DialogFooter className="gap-2 sm:items-center">
          {unfinishedCustom && <span className="mr-auto text-xs text-warning">Press Add, or clear the typed procedure.</span>}
          <Button variant="outline" className="h-10" onClick={onClose}>
            Cancel
          </Button>
          <Button className="h-10" disabled={!targetVisit || chosen.length === 0 || unfinishedCustom || submit.isPending} onClick={() => submit.mutate()}>
            {submit.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            Send procedure
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
