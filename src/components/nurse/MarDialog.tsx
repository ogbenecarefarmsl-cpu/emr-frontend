import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Clock, Loader2, Pill, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { prescriptionService } from '@/services/prescriptionService';
import { apiErrorMessage, apiErrorStatus } from '@/lib/apiError';

interface MarDialogProps {
  prescription: any | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ROUTE_OPTIONS = [
  { value: 'oral', label: 'PO' },
  { value: 'intravenous', label: 'IV' },
  { value: 'intramuscular', label: 'IM' },
  { value: 'subcutaneous', label: 'SC' },
  { value: 'topical', label: 'Topical' },
  { value: 'inhalation', label: 'Inhalation' },
  { value: 'rectal', label: 'PR' },
  { value: 'other', label: 'Other' },
];

export function MarDialog({ prescription, open, onOpenChange }: MarDialogProps) {
  const qc = useQueryClient();
  const [selectedItemIndex, setSelectedItemIndex] = useState(0);
  const [form, setForm] = useState({
    medicationName: '',
    dosage: '',
    route: 'oral',
    refused: false,
    refusalReason: '',
    notes: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Set when the server blocks a dose as too early; the nurse can give it anyway with a reason.
  const [blocked, setBlocked] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState('');

  // Reset selected item index whenever switching to a different prescription
  // Start on the first item a nurse gives (marItemIndexes), not a take-home item.
  useEffect(() => {
    const marIndexes = (prescription as any)?.marItemIndexes as number[] | undefined;
    setSelectedItemIndex(Array.isArray(marIndexes) && marIndexes.length > 0 ? marIndexes[0] : 0);
  }, [prescription?._id]);

  useEffect(() => {
    setBlocked(null);
    setOverrideReason('');
  }, [prescription?._id, selectedItemIndex, open]);

  // Reset form when prescription changes or selected item changes
  useEffect(() => {
    if (prescription) {
      const items = prescription.items || [];
      const safeIdx = selectedItemIndex < items.length ? selectedItemIndex : 0;
      const item = items[safeIdx] || items[0];
      setForm({
        medicationName: item?.medicationName || '',
        dosage: item?.strengthPerDose || item?.dosage || '',
        route: item?.route || 'oral',
        refused: false,
        refusalReason: '',
        notes: '',
      });
    }
  }, [prescription?._id, selectedItemIndex]);

  if (!prescription) return null;

  const items = prescription.items || [];
  // Outpatients: only the items marked for nurse administration (marItemIndexes) can be charted
  // here; the rest are take-home medicines. Inpatients can chart any item.
  const marIndexes = ((prescription as any).marItemIndexes as number[] | undefined)?.filter(
    (i) => Number.isInteger(i) && i >= 0 && i < items.length,
  );
  const selectableIndexes: number[] =
    !prescription.isAdmitted && Array.isArray(marIndexes) && marIndexes.length > 0
      ? marIndexes
      : items.map((_: unknown, i: number) => i);
  const isSelectable = (idx: number) => selectableIndexes.includes(idx);
  const currentItem = items[selectedItemIndex] || items[0];

  const patient = prescription.patientId;
  const firstItem = prescription.items?.[0];
  const adminLog = prescription.administrationLog || [];
  const progress = prescription.totalDoses > 0
    ? Math.round((prescription.dosesGiven / prescription.totalDoses) * 100)
    : 0;
  const isCompleted = prescription.status === 'completed';

  const submit = async (withOverride = false) => {
    if (items.length > 0 && !isSelectable(selectedItemIndex)) {
      toast.error('This medicine is a take-home item and is not given by the nurse here');
      return;
    }
    if (!form.medicationName || !form.dosage) {
      toast.error('Medication name and dose are required');
      return;
    }
    if (form.refused && !form.refusalReason.trim()) {
      toast.error('Please record a reason for the refusal');
      return;
    }
    if (withOverride && !overrideReason.trim()) {
      toast.error('Write why this dose is being given now');
      return;
    }

    setIsSubmitting(true);
    try {
      await prescriptionService.administer(prescription._id, {
        medicationName: form.medicationName,
        itemIndex: items.length > 0 ? Math.min(selectedItemIndex, items.length - 1) : undefined,
        dosage: form.dosage,
        route: form.route,
        given: !form.refused,
        refused: form.refused,
        refusalReason: form.refused ? form.refusalReason.trim() : undefined,
        notes: form.notes || undefined,
        override: withOverride || undefined,
        overrideReason: withOverride ? overrideReason.trim() : undefined,
      });

      toast.success(form.refused ? 'Refusal recorded' : withOverride ? 'Dose recorded with your reason' : 'Medication administered');
      qc.invalidateQueries({ queryKey: ['prescriptions', 'mar-worklist'] });
      setBlocked(null);
      setOverrideReason('');
      onOpenChange(false);

      // Reset form but keep same medication
      setForm((f) => ({
        ...f,
        refused: false,
        refusalReason: '',
        notes: '',
      }));
    } catch (e: unknown) {
      if (apiErrorStatus(e) === 409 && !form.refused && !withOverride) {
        // Too early, or the course is already complete. Show it in the dialog so the nurse can decide.
        setBlocked(apiErrorMessage(e, 'This dose looks too early.'));
      } else {
        toast.error(apiErrorMessage(e, 'Failed to record administration'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pill className="w-5 h-5 text-primary" />
            MAR: {patient?.firstName} {patient?.lastName}
          </DialogTitle>
        </DialogHeader>

        <div className="text-xs text-muted-foreground">
          {prescription.prescriptionNumber}
          {prescription.isAdmitted && ` — ${prescription.admissionNumber}`}
          {` — ${currentItem?.route?.toUpperCase() || 'PO'}`}
        </div>

        {/* Multi-Item Selector if prescription contains more than 1 item */}
        {items.length > 1 && (
          <div className="space-y-1.5 pt-1">
            <Label className="text-xs font-semibold text-slate-700">Prescription Items ({items.length})</Label>
            <div className="flex flex-wrap gap-2">
              {items.map((item: any, idx: number) => {
                const isSelected = selectedItemIndex === idx;
                const selectable = isSelectable(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!selectable}
                    title={selectable ? undefined : 'Take-home medicine: not given by the nurse'}
                    onClick={() => setSelectedItemIndex(idx)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg border text-xs font-medium text-left transition-all flex items-center gap-2",
                      isSelected
                        ? "border-emerald-600 bg-emerald-50 text-emerald-900 shadow-2xs font-semibold"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                      !selectable && "cursor-not-allowed opacity-50 hover:bg-white"
                    )}
                  >
                    <Pill className={cn("h-3.5 w-3.5", isSelected ? "text-emerald-600" : "text-slate-400")} />
                    <span>{item.medicationName || `Item #${idx + 1}`}</span>
                    <span className="text-[10px] opacity-75 font-mono">({item.strengthPerDose || item.dosage || '1 dose'})</span>
                    {!selectable && <span className="text-[10px]">take-home</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-5">
          {/* Progress */}
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-medium">Course Progress</span>
              <span className="text-sm text-muted-foreground">{prescription.dosesGiven} of {prescription.totalDoses} doses</span>
            </div>
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div
                className={cn('h-full rounded-full transition-all', isCompleted ? 'bg-green-500' : 'bg-primary')}
                style={{ width: `${progress}%` }}
              />
            </div>
            {prescription.nextDueAt && !isCompleted && (
              <p className="text-xs text-muted-foreground mt-1.5">
                Next dose: {new Date(prescription.nextDueAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </p>
            )}
          </div>

          {/* Record administration form */}
          <div className="border rounded-lg p-4 bg-muted/30 space-y-3">
            <h4 className="text-sm font-semibold">Record Administration</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Medication</Label>
                {/* Fixed to the prescribed item: the server only accepts doses of what was prescribed. */}
                <Input value={form.medicationName} readOnly aria-readonly="true" className="bg-muted/60" />
              </div>
              <div>
                <Label>Dose *</Label>
                <Input value={form.dosage} onChange={(e) => setForm({ ...form, dosage: e.target.value })} placeholder="500mg" />
              </div>
              <div>
                <Label>Route</Label>
                <Select value={form.route} onValueChange={(v) => setForm({ ...form, route: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROUTE_OPTIONS.map((route) => (
                      <SelectItem key={route.value} value={route.value}>{route.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.refused} onChange={(e) => setForm({ ...form, refused: e.target.checked })} />
                  Patient refused
                </label>
              </div>
            </div>
            {form.refused && (
              <div>
                <Label>Reason for refusal *</Label>
                <Input value={form.refusalReason} onChange={(e) => setForm({ ...form, refusalReason: e.target.value })} placeholder="e.g., NPO, vomiting, anxious" />
              </div>
            )}
            <div>
              <Label>Notes</Label>
              <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} placeholder="Site, patient response, etc." />
            </div>
            {blocked && (
              <div role="alert" className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-3">
                <p className="text-sm font-medium">Not recorded: {blocked}</p>
                <p className="text-sm text-muted-foreground">
                  If this dose is meant to be given now (for example a doctor's instruction), write why and give it anyway. The reason is saved with the dose.
                </p>
                <Label htmlFor="mar-override-reason">Reason for giving now *</Label>
                <Input
                  id="mar-override-reason"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="e.g. Dr. Koroma asked for an extra dose at 10:40"
                />
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => submit(true)} disabled={isSubmitting || !overrideReason.trim()}>
                    Give anyway
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => { setBlocked(null); setOverrideReason(''); }}>
                    Don't give
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Administration history */}
          {adminLog.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                <Clock className="w-4 h-4" /> Administration History
              </h4>
              <div className="border rounded-lg overflow-hidden max-h-48 overflow-y-auto">
                {[...adminLog].reverse().map((entry: any, index: number) => (
                  <div key={`${entry.administeredAt}-${index}`} className="p-2.5 pl-4 text-xs border-b last:border-b-0">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-medium">{entry.medicationName}</span>
                        <span className="text-muted-foreground"> - {entry.dosage} ({entry.route})</span>
                        {entry.refused && entry.refusalReason && (
                          <span className="text-rose-600 ml-2">- {entry.refusalReason}</span>
                        )}
                        {entry.notes && <p className="text-muted-foreground italic mt-0.5">{entry.notes}</p>}
                      </div>
                      <Badge variant={entry.refused ? 'destructive' : 'default'} className="flex-shrink-0">
                        {entry.refused ? 'Refused' : 'Given'}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground text-[10px] mt-0.5">
                      {new Date(entry.administeredAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      {entry.administeredByName && ` by ${entry.administeredByName}`}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          <Button onClick={() => submit(false)} disabled={isSubmitting || isCompleted || Boolean(blocked)}>
            {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Check className="w-4 h-4 mr-1" />}
            {isCompleted ? 'Course Complete' : (form.refused ? 'Record Refusal' : 'Mark as Given')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
