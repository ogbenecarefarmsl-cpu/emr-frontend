import { useState, useMemo, useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Pill, Loader2, AlertTriangle, Check, Search } from 'lucide-react';
import { medicationService } from '@/services/medicationService';
import { prescriptionService } from '@/services/prescriptionService';
import type { Medication, Prescription } from '@/types/prescription';
import { UserRole } from '@/types/lis';

interface DispenseLine {
  lineId: string;
  prescriptionId: string;
  prescriptionNumber: string;
  medicationId: string;
  originalMedicationId: string;
  medicationName: string;
  /** What the doctor prescribed (in base units) */
  prescribedBaseUnits: number;
  /** What we'll actually dispense — sell units */
  sellUnits: number;
  /** Compute from sell units and pack size */
  baseUnits: number;
  /** "individual" or "pack" */
  dispenseMode: 'individual' | 'pack';
  packSizeIndex?: number;
  /** Price snapshot at this moment */
  pricePerSellUnit: number;
  lineTotal: number;
  /** Manual charge fields for catalogs that do not yet have clean base units */
  manualSellUnitLabel: string;
  manualPricePerSellUnit: number;
  manualBaseUnitsPerSellUnit: number;
  /** True only once the receptionist edits the charge unit themselves */
  manualUnitOverride?: boolean;
  /** True once the user typed a price; until then the catalogue price is used */
  manualPriceEdited?: boolean;
  /** True once the user changed anything on this line. Untouched lines are not sent,
   *  so the server dispenses exactly what was billed (no adjustment row). */
  touched?: boolean;
  /** Removed from this dispense: sent as 0 units (nothing deducted or charged) */
  removed?: boolean;
  /** Per-unit price snapshot from prescribing (fallback when the catalogue has none) */
  prescribedUnitPrice?: number;
  doctorInstruction?: string;
  pharmacistNote?: string;
  /** Substitute tracking */
  isSubstitute: boolean;
  /** Live medication object (for showing stock/packs) */
  medication?: Medication;
  /** Error messages from validation */
  error?: string;
}

const getUnitsPerPack = (pack: Medication['packSizes'][number]) =>
  Number(pack.unitsPerPack || (pack as any).quantityPerPack || 1) || 1;

const isSingleUseMedication = (med?: Medication) => {
  const text = `${med?.name || ''} ${med?.dosageForm || ''} ${med?.baseUnit || ''}`.toLowerCase();
  return /\b(vial|ampoule|ampule|infusion|bag)\b/.test(text);
};

const suggestManualUnit = (name = '', instruction = '') => {
  const text = `${name} ${instruction}`.toLowerCase();
  if (/\b(cream|ointment|gel|lotion)\b/.test(text)) return 'tube';
  if (/\b(syrup|suspension|solution|drops?)\b/.test(text)) return 'bottle';
  if (/\b(vial|ampoule|ampule|injection|intravenous|iv|infusion)\b/.test(text)) return 'vial';
  if (/\b(capsule|caps)\b/.test(text)) return 'card';
  if (/\b(tablet|tab|paracetamol|cipro|azithromycin)\b/.test(text)) return 'card';
  return 'unit';
};

/**
 * Starting price for a line that has no catalogue product (legacy free-text items):
 * the per-unit price recorded at prescribing, else an even share of the billed total.
 * Catalogue lines never use this — they are priced from the catalogue.
 */
const getManualUnitPriceFallback = (prescription: Prescription, item: any) => {
  const atPrescribe = Number(item.unitPriceAtPrescribe || 0);
  if (atPrescribe > 0) return Math.round(atPrescribe * 100) / 100;
  const itemCount = Math.max(1, prescription.items?.length || 1);
  const lineTotal = Number(prescription.totalAmount || 0) / itemCount;
  const sellUnits = Math.max(1, Number(item.quantity || 1));
  return Math.max(0, Math.round((lineTotal / sellUnits) * 100) / 100);
};

const errorText = (error: any, fallback: string) => {
  const msg = error?.response?.data?.message || error?.message || fallback;
  return Array.isArray(msg) ? msg.join(', ') : String(msg);
};

export default function ReceptionDispensePage() {
  const { user, profile, primaryRole } = useAuth();
  const activeRole = (primaryRole === 'pharmacist' || primaryRole === 'admin' ? primaryRole : 'receptionist') as UserRole;
  const isPharmacist = primaryRole === 'pharmacist';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const rxIds = useMemo(() => {
    const raw = searchParams.get('rxIds');
    const ids = raw ? raw.split(',').map((value) => value.trim()).filter(Boolean) : [];
    return ids.length > 0 ? ids : (id ? [id] : []);
  }, [id, searchParams]);

  const [lines, setLines] = useState<DispenseLine[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [substituteFor, setSubstituteFor] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<Medication[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  /** 'original' = adjustments go back through the method the patient paid with. */
  const [paymentMethod, setPaymentMethod] = useState('cash');
  /** Prescriptions already dispensed in this session (skipped on retry). */
  const [doneIds, setDoneIds] = useState<string[]>([]);

  // Load just the prescriptions being dispensed, by id.
  const { data: loadedBundle = [], isLoading: rxLoading, error: rxError } = useQuery<Prescription[]>({
    queryKey: ['prescription-dispense-bundle', rxIds],
    queryFn: async () => {
      const results = await Promise.allSettled(rxIds.map((rxId) => prescriptionService.findById(rxId)));
      const found = results
        .filter((r): r is PromiseFulfilledResult<Prescription> => r.status === 'fulfilled' && !!r.value)
        .map((r) => r.value);
      if (found.length === 0) throw new Error('Prescription not found');
      return found;
    },
    enabled: rxIds.length > 0,
  });

  // Only pending prescriptions can be dispensed; the others are listed as skipped.
  const pendingLoaded = useMemo(
    () => loadedBundle.filter((p: any) => p.status === 'pending'),
    [loadedBundle],
  );
  const rxBundle = useMemo(
    () => pendingLoaded.filter((p: any) => !doneIds.includes(p._id)),
    [pendingLoaded, doneIds],
  );
  const skippedBundle = useMemo(
    () => loadedBundle.filter((p: any) => p.status !== 'pending' && !doneIds.includes(p._id)),
    [loadedBundle, doneIds],
  );
  const allPaid = rxBundle.length > 0 && rxBundle.every((p) => p.isPaid);
  const unpaidInBundle = rxBundle.filter((p) => !p.isPaid);
  // Pharmacists may not dispense unpaid prescriptions (the server enforces this too).
  const blockedUnpaid = isPharmacist && unpaidInBundle.length > 0;

  // Already-paid bundles default to "same method as the original payment" so a
  // difference is never booked as cash when the patient paid by wallet / mobile money.
  useEffect(() => {
    setPaymentMethod(allPaid ? 'original' : 'cash');
  }, [allPaid]);

  const paymentMethodFor = (prescription: Prescription): string | undefined => {
    if (paymentMethod === 'original') return prescription.isPaid ? undefined : 'cash';
    return paymentMethod;
  };

  const rx = rxBundle[0] || loadedBundle[0] || null;
  const prescribedTotal = rxBundle.reduce((sum, prescription) => sum + (prescription.totalAmount || 0), 0);

  // Init lines when prescription loads
  useEffect(() => {
    if (pendingLoaded.length === 0) {
      setPrescriptions([]);
      setLines([]);
      return;
    }
    setPrescriptions(pendingLoaded);
    const initialLines: DispenseLine[] = pendingLoaded.flatMap((prescription) =>
      (prescription.items || []).map((item: any, idx: number) => {
        const medId = typeof item.medicationId === 'object'
          ? (item.medicationId?._id || item.medicationId?.id)
          : item.medicationId;
        const lineMedicationId = medId || item.medicationName || `${prescription._id}-${idx}`;
        const instruction = item.instructions || item.dosage || '';
        const fallbackUnitPrice = getManualUnitPriceFallback(prescription, item);
        return {
          lineId: `${prescription._id}-${lineMedicationId}-${idx}`,
          prescriptionId: prescription._id,
          prescriptionNumber: prescription.prescriptionNumber,
          medicationId: lineMedicationId,
          originalMedicationId: lineMedicationId,
          medicationName: item.medicationName,
          prescribedBaseUnits: item.quantity,
          sellUnits: item.quantity,
          baseUnits: item.quantity,
          dispenseMode: 'individual',
          pricePerSellUnit: fallbackUnitPrice,
          lineTotal: fallbackUnitPrice * Math.max(1, Number(item.quantity || 1)),
          manualSellUnitLabel: suggestManualUnit(item.medicationName, instruction),
          manualPricePerSellUnit: fallbackUnitPrice,
          manualBaseUnitsPerSellUnit: 1,
          manualUnitOverride: false,
          manualPriceEdited: false,
          touched: false,
          prescribedUnitPrice: Number(item.unitPriceAtPrescribe || 0) || undefined,
          doctorInstruction: instruction,
          pharmacistNote: item.pharmacistNote || '',
          isSubstitute: false,
        };
      }),
    );
    setLines(initialLines);
    // Hydrate each line's medication data
    initialLines.forEach((l) => hydrateLine(l));
  }, [pendingLoaded]);

  // Hydrate a single line with medication details (stock, packs, price)
  const hydrateLine = async (line: DispenseLine) => {
    if (!line.medicationId || line.medicationId === 'undefined') return;
    try {
      const med = await medicationService.findById(line.medicationId);
      updateLineInState(recommendDispenseLine({ ...line, medication: med }));
    } catch {
      // Could be a CAF product, not a local med
      // Try fetching from the search list
      try {
        const results = await medicationService.search(line.medicationName);
        const found = results.find((m: any) => m._id === line.medicationId);
        if (found) updateLineInState(recommendDispenseLine({ ...line, medication: found }));
      } catch {
        // Ignore
      }
    }
  };

  const updateLineInState = (updated: DispenseLine, recompute: boolean = true) => {
    setLines((current) => {
      const next = current.map((l) => {
        if (l.lineId !== updated.lineId) return l;
        if (recompute) {
          return computeLineTotals({ ...l, ...updated });
        }
        return { ...l, ...updated };
      });
      return next;
    });
  };

  const computeLineTotals = (line: DispenseLine): DispenseLine => {
    const med = line.medication;
    let baseUnits = line.sellUnits;
    // A typed price wins; otherwise catalogue lines use the catalogue price (the
    // same one the server bills) and only non-catalogue lines use the fallback.
    const cataloguePrice = Number(med?.unitPrice || 0) || Number(line.prescribedUnitPrice || 0);
    let pricePerSellUnit = line.manualPriceEdited || !med
      ? Number(line.manualPricePerSellUnit || 0)
      : cataloguePrice;
    if (line.dispenseMode === 'pack' && line.packSizeIndex != null && med?.packSizes?.[line.packSizeIndex]) {
      const pack = med.packSizes[line.packSizeIndex];
      baseUnits = line.sellUnits * getUnitsPerPack(pack);
      pricePerSellUnit = pack.sellingPrice;
    } else {
      baseUnits = line.sellUnits * Math.max(1, Number(line.manualBaseUnitsPerSellUnit || 1));
    }
    const stock = Number(med?.stockQuantity ?? 0);
    const error = med && baseUnits > stock
      ? `Insufficient stock: have ${stock} ${med.baseUnit || 'units'}, need ${baseUnits} ${med.baseUnit || 'units'}`
      : undefined;
    return {
      ...line,
      baseUnits,
      pricePerSellUnit,
      lineTotal: line.sellUnits * pricePerSellUnit,
      error,
    };
  };

  /**
   * Mirrors the server's billing rule (prescriptions.service billingPlanFor): the
   * smallest priced pack combination covering the prescribed quantity, cheapest
   * first, unless the product is sold individually. An untouched line therefore
   * shows exactly what was billed.
   */
  const recommendDispenseLine = (line: DispenseLine): DispenseLine => {
    const med = line.medication;
    const needed = Math.max(1, Number(line.prescribedBaseUnits || 1));
    const candidates = (med?.packSizes || [])
      .map((pack, index) => ({
        index,
        units: Number(pack.unitsPerPack || (pack as any).quantityPerPack || 0) || 0,
        price: Number(pack.sellingPrice || 0) || 0,
      }))
      .filter((pack) => pack.units > 0 && pack.price > 0)
      .map((pack) => ({ ...pack, sellUnits: Math.max(1, Math.ceil(needed / pack.units)) }))
      .map((pack) => ({ ...pack, covered: pack.sellUnits * pack.units, total: pack.sellUnits * pack.price }))
      .sort((a, b) => a.covered - b.covered || a.total - b.total);

    const best = candidates[0];
    if (!med || med.sellMode === 'individual' || !best) {
      return computeLineTotals({
        ...line,
        dispenseMode: 'individual',
        packSizeIndex: undefined,
        sellUnits: needed,
      });
    }

    return computeLineTotals({
      ...line,
      dispenseMode: 'pack',
      packSizeIndex: best.index,
      sellUnits: best.sellUnits,
    });
  };

  const setDispenseMode = (lineId: string, mode: 'individual' | 'pack') => {
    setLines((current) =>
      current.map((l) => {
        if (l.lineId !== lineId) return l;
        return computeLineTotals({
          ...l,
          touched: true,
          dispenseMode: mode,
          packSizeIndex: mode === 'pack' ? 0 : undefined,
        });
      }),
    );
  };

  const setPackSize = (lineId: string, index: number) => {
    setLines((current) =>
      current.map((l) => {
        if (l.lineId !== lineId) return l;
        return computeLineTotals({ ...l, touched: true, packSizeIndex: index });
      }),
    );
  };

  const setSellUnits = (lineId: string, units: number) => {
    setLines((current) =>
      current.map((l) => {
        if (l.lineId !== lineId) return l;
        return computeLineTotals({ ...l, touched: true, sellUnits: Math.max(0, units) });
      }),
    );
  };

  const setManualField = (lineId: string, field: 'manualSellUnitLabel' | 'manualPricePerSellUnit' | 'manualBaseUnitsPerSellUnit', value: string | number) => {
    setLines((current) =>
      current.map((l) => {
        if (l.lineId !== lineId) return l;
        const next = {
          ...l,
          touched: true,
          ...(field === 'manualPricePerSellUnit' ? { manualPriceEdited: true } : {}),
          [field]: field === 'manualSellUnitLabel' ? String(value) : Number(value),
          ...(field === 'manualSellUnitLabel' || field === 'manualBaseUnitsPerSellUnit'
            ? { manualUnitOverride: true }
            : {}),
        };
        return computeLineTotals(next);
      }),
    );
  };

  // Removing a line dispenses 0 of it (nothing deducted or charged); it is still
  // sent to the server, otherwise the server would dispense the billed quantity.
  const removeLine = (lineId: string) => {
    setLines((current) => current.map((l) => (l.lineId === lineId ? { ...l, removed: true, touched: true } : l)));
  };

  const startSubstitute = (lineId: string) => {
    setSubstituteFor(lineId);
    setSearchTerm('');
  };

  const chooseSubstitute = (med: Medication) => {
    if (!substituteFor) return;
    setLines((current) =>
      current.map((l) => {
        if (l.lineId !== substituteFor) return l;
        // Replace this line with a substitute
        return recommendDispenseLine({
          ...l,
          medicationId: med._id,
          medicationName: med.name,
          pricePerSellUnit: 0,
          lineTotal: 0,
          manualPriceEdited: false,
          touched: true,
          isSubstitute: true,
          medication: med,
        });
      }),
    );
    setSubstituteFor(null);
    setSearchResults([]);
    setSearchTerm('');
    toast.success(`Substituted: ${med.name}`);
  };

  // Search for substitute medications
  useEffect(() => {
    if (!substituteFor || searchTerm.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const results = await medicationService.search(searchTerm);
        setSearchResults(results.slice(0, 10));
      } catch {
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm, substituteFor]);

  const activeLines = useMemo(
    () => lines.filter((l) => !l.removed && !doneIds.includes(l.prescriptionId)),
    [lines, doneIds],
  );
  const totalAmount = useMemo(
    () => activeLines.reduce((sum, l) => sum + (l.lineTotal || 0), 0),
    [activeLines],
  );

  const hasErrors = activeLines.some((l) => l.error || l.sellUnits <= 0);
  const canSubmit = activeLines.length > 0 && !hasErrors && !blockedUnpaid;

  // The bundle itself is not refetched: that would reset the lines being edited.
  const invalidateAfterDispense = () => {
    queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
    queryClient.invalidateQueries({ queryKey: ['prescription'] });
    queryClient.invalidateQueries({ queryKey: ['visits'] });
    queryClient.invalidateQueries({ queryKey: ['medications'] });
    queryClient.invalidateQueries({ queryKey: ['payments'], exact: false });
    queryClient.invalidateQueries({ queryKey: ['payment-stats'], exact: false });
    queryClient.invalidateQueries({ queryKey: ['daily-income'], exact: false });
    queryClient.invalidateQueries({ queryKey: ['revenue'], exact: false });
    queryClient.invalidateQueries({ queryKey: ['tills'], exact: false });
  };

  const itemsFor = (prescriptionId: string) =>
    lines
      .filter((l) => l.prescriptionId === prescriptionId)
      // Untouched catalogue lines are left out: the server then dispenses exactly
      // what was billed. Non-catalogue lines always carry their manual price.
      .filter((l) => l.touched || l.isSubstitute || l.removed || !l.medication)
      .map((l) =>
        l.removed
          ? { medicationId: l.originalMedicationId, dispenseMode: 'individual' as const, sellUnits: 0, manualPricePerSellUnit: 0 }
          : {
              medicationId: l.originalMedicationId,
              dispenseMode: l.dispenseMode,
              packSizeIndex: l.packSizeIndex,
              sellUnits: l.sellUnits,
              manualSellUnitLabel: l.dispenseMode === 'individual' ? l.manualSellUnitLabel : undefined,
              manualPricePerSellUnit:
                l.dispenseMode === 'individual' && (l.manualPriceEdited || !l.medication) ? l.manualPricePerSellUnit : undefined,
              manualBaseUnitsPerSellUnit: l.dispenseMode === 'individual' ? l.manualBaseUnitsPerSellUnit : undefined,
              manualUnitOverride: l.dispenseMode === 'individual' ? !!l.manualUnitOverride : undefined,
              ...(l.medicationId !== l.originalMedicationId ? { substituteMedicationId: l.medicationId } : {}),
            },
      );

  const handleConfirm = async () => {
    if (prescriptions.length === 0 || !canSubmit) return;
    setIsSubmitting(true);
    const finished: Prescription[] = [];
    // Skip any prescription already dispensed (by this screen on an earlier try, or elsewhere).
    const toDispense = prescriptions.filter((p) => !doneIds.includes(p._id));
    try {
      for (const prescription of toDispense) {
        const items = itemsFor(prescription._id);
        await prescriptionService.dispense(prescription._id, {
          ...(items.length > 0 ? { items } : {}),
          dispensingNotes: `Dispensed by ${profile?.fullName || user?.email || 'staff'}`,
          paymentMethod: paymentMethodFor(prescription),
        });
        finished.push(prescription);
        setDoneIds((current) => [...current, prescription._id]);
      }
      toast.success(
        toDispense.length === 1
          ? `Prescription ${toDispense[0].prescriptionNumber} dispensed.`
          : `${toDispense.length} prescriptions dispensed.`,
      );
      invalidateAfterDispense();
      const allDone = [...doneIds, ...finished.map((p) => p._id)];
      if (allDone.length === 1) {
        navigate(`/reception/prescription-receipt/${allDone[0]}`);
      } else {
        navigate(isPharmacist ? '/pharmacy' : '/reception/dispensing');
      }
    } catch (error: any) {
      const msg = errorText(error, 'Failed to dispense');
      toast.error(
        finished.length > 0 || doneIds.length > 0
          ? `${doneIds.length + finished.length} of ${loadedBundle.length} dispensed. The rest failed: ${msg}. Fix it and press Dispense again — finished ones are skipped.`
          : msg,
      );
      invalidateAfterDispense();
    } finally {
      setIsSubmitting(false);
      setConfirmOpen(false);
    }
  };

  if (rxLoading) {
    return (
      <RoleLayout title="Dispense prescription" subtitle="Choose packs or substitutes, then dispense" role={activeRole} userName={profile?.fullName}>
        <div className="max-w-5xl space-y-4">
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-48 w-full rounded-lg" />
          <Skeleton className="h-48 w-full rounded-lg" />
        </div>
      </RoleLayout>
    );
  }

  if (rxError || !rx) {
    return (
      <RoleLayout title="Dispense prescription" subtitle="Choose packs or substitutes, then dispense" role={activeRole} userName={profile?.fullName}>
        <div className="rounded-lg border bg-card">
          <EmptyState
            icon={AlertTriangle}
            title="Prescription not found"
            description="It may already be dispensed or removed. Go back and open it again from the list."
            action={
              <Button variant="outline" className="h-10" onClick={() => navigate(activeRole === 'pharmacist' ? '/pharmacy' : '/reception/payments')}>
                Back
              </Button>
            }
          />
        </div>
      </RoleLayout>
    );
  }

  return (
    <RoleLayout
      title="Dispense prescription"
      subtitle={rxBundle.length > 1 ? `Packs and substitutes for ${rxBundle.length} prescriptions` : `Packs and substitutes for ${rx.prescriptionNumber}`}
      role={activeRole}
      userName={profile?.fullName}
    >
      <div className="max-w-5xl space-y-4">
        {/* Patient + prescription header */}
        <section className="flex flex-wrap items-start justify-between gap-3 rounded-lg border bg-card p-4">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Patient</p>
            <p className="text-base font-semibold">
              {rx.patientId?.firstName} {rx.patientId?.lastName}{' '}
              <span className="text-sm font-normal text-muted-foreground">
                ({rx.patientId?.patientId})
              </span>
            </p>
            {rx.patientId?.allergies && rx.patientId.allergies.length > 0 && (
              <p className="mt-1 flex items-center gap-1 text-xs font-medium text-critical">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Allergies: {rx.patientId.allergies.join(', ')}
              </p>
            )}
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Prescribed total</p>
            <p className="text-base font-semibold tabular-nums">Le {prescribedTotal.toLocaleString()}</p>
            <p className="text-xs tabular-nums text-muted-foreground">
              {rxBundle.length} prescription{rxBundle.length !== 1 ? 's' : ''}
            </p>
          </div>
        </section>

        {blockedUnpaid && (
          <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
            <p>
              {unpaidInBundle.map((p) => p.prescriptionNumber).join(', ')}{' '}
              {unpaidInBundle.length === 1 ? 'is' : 'are'} not paid. Send the patient to reception to pay before dispensing.
            </p>
          </div>
        )}
        {(skippedBundle.length > 0 || doneIds.length > 0) && (
          <p className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            {doneIds.length > 0 && `${doneIds.length} already dispensed on this screen. `}
            {skippedBundle.length > 0 &&
              `Skipped (not pending): ${skippedBundle.map((p: any) => `${p.prescriptionNumber} (${p.status})`).join(', ')}.`}
          </p>
        )}

        {/* Per-item dispense rows */}
        {activeLines.length === 0 ? (
          <div className="rounded-lg border bg-card">
            <EmptyState
              icon={Pill}
              title="No items to dispense"
              description="This prescription has no medicines left. Go back to the list."
              action={<Button variant="outline" className="h-10" onClick={() => navigate(-1)}>Back</Button>}
            />
          </div>
        ) : (
          <div className="space-y-3">
          {activeLines.map((line) => {
            const med = line.medication;
            const packSizes = med?.packSizes || [];
            return (
              <section key={line.lineId} className="rounded-lg border bg-card">
                <header className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
                  <div className="min-w-0">
                    <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      {line.medicationName}
                      {rxBundle.length > 1 && (
                        <Badge variant="neutral">{line.prescriptionNumber}</Badge>
                      )}
                      {line.isSubstitute && (
                        <Badge variant="info">Substitute</Badge>
                      )}
                    </h2>
                    {med && (
                      <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                        Stock: <span className="font-medium text-foreground">{med.stockQuantity}</span> {med.baseUnit || 'units'} · Base unit price: Le {med.unitPrice?.toLocaleString() || 0}
                      </p>
                    )}
                    {line.doctorInstruction && (
                      <p className="mt-2 rounded-md bg-info/10 px-2 py-1 text-xs text-foreground">
                        Doctor instruction: <span className="font-medium">{line.doctorInstruction}</span>
                      </p>
                    )}
                    {line.pharmacistNote && (
                      <p className="mt-1 text-xs text-warning">Pharmacist note: {line.pharmacistNote}</p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" className="h-10" onClick={() => startSubstitute(line.lineId)}>
                      Substitute
                    </Button>
                    <Button variant="ghost" className="h-10 text-muted-foreground hover:text-critical" onClick={() => removeLine(line.lineId)}>
                      Remove
                    </Button>
                  </div>
                </header>
                <div className="space-y-3 p-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {/* Mode toggle */}
                    <div className="space-y-1.5">
                      <Label className="text-xs">Charge mode</Label>
                      <Select
                        value={line.dispenseMode}
                        onValueChange={(v: 'individual' | 'pack') => setDispenseMode(line.lineId, v)}
                      >
                        <SelectTrigger className="h-10">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="individual">Manual unit</SelectItem>
                          <SelectItem value="pack" disabled={packSizes.length === 0}>
                            Pack{packSizes.length > 0 ? ` (${packSizes.length} options)` : ' (no packs)'}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Pack selector (if pack mode) */}
                    {line.dispenseMode === 'pack' && packSizes.length > 0 && (
                      <div className="space-y-1.5">
                        <Label className="text-xs">Pack size</Label>
                        <Select
                          value={String(line.packSizeIndex ?? 0)}
                          onValueChange={(v) => setPackSize(line.lineId, Number(v))}
                        >
                          <SelectTrigger className="h-10">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {packSizes.map((p, idx) => (
                              <SelectItem key={idx} value={String(idx)}>
                                {p.name} ({getUnitsPerPack(p)} {med?.baseUnit || 'units'}) · Le {p.sellingPrice.toLocaleString()}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {line.dispenseMode === 'individual' && (
                      <>
                        <div className="space-y-1.5">
                          <Label className="text-xs">Charge as</Label>
                          <Input
                            value={line.manualSellUnitLabel}
                            onChange={(e) => setManualField(line.lineId, 'manualSellUnitLabel', e.target.value)}
                            placeholder="card, tube, bottle"
                            className="h-10"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs">Unit price</Label>
                          <Input
                            type="number"
                            min={0}
                            value={line.manualPricePerSellUnit}
                            onChange={(e) => setManualField(line.lineId, 'manualPricePerSellUnit', Number(e.target.value))}
                            className="h-10 tabular-nums"
                          />
                        </div>
                      </>
                    )}

                    {/* Sell units */}
                    <div className="space-y-1.5">
                      <Label className="text-xs">
                        {line.dispenseMode === 'pack'
                          ? `How many ${packSizes[line.packSizeIndex ?? 0]?.unit || 'packs'} to dispense`
                          : `How many ${line.manualSellUnitLabel || 'units'} to charge`}
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        value={line.sellUnits}
                        onChange={(e) => setSellUnits(line.lineId, Number(e.target.value))}
                        className="h-10 tabular-nums"
                      />
                    </div>
                    {line.dispenseMode === 'individual' && (
                      <div className="space-y-1.5">
                        <Label className="text-xs">Stock units per charge unit</Label>
                        <Input
                          type="number"
                          min={0}
                          value={line.manualBaseUnitsPerSellUnit}
                          onChange={(e) => setManualField(line.lineId, 'manualBaseUnitsPerSellUnit', Number(e.target.value))}
                          className="h-10 tabular-nums"
                        />
                      </div>
                    )}
                  </div>

                  {/* Stock check warning */}
                  {line.error && (
                    <p className="flex items-center gap-1 text-xs font-medium text-critical">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                      {line.error}
                    </p>
                  )}

                  {/* Line total */}
                  <div className="flex items-end justify-between gap-3 border-t pt-3">
                    <div className="min-w-0 text-xs tabular-nums text-muted-foreground">
                      <p>
                        Prescribed: <span className="font-medium text-foreground">{line.prescribedBaseUnits} {med?.baseUnit || 'units'}</span>
                        {' → '}
                        Dispensing: <span className="font-medium text-foreground">{line.baseUnits} {med?.baseUnit || 'units'}</span>
                        {line.dispenseMode === 'pack' && packSizes[line.packSizeIndex ?? 0] && (
                          <> ({line.sellUnits} × {getUnitsPerPack(packSizes[line.packSizeIndex ?? 0])})</>
                        )}
                        {line.dispenseMode === 'individual' && (
                          <> ({line.sellUnits} x {line.manualSellUnitLabel || 'unit'})</>
                        )}
                      </p>
                      <p className="mt-0.5">
                        @ Le {line.pricePerSellUnit.toLocaleString()} per {line.dispenseMode === 'pack' ? (packSizes[line.packSizeIndex ?? 0]?.name || 'pack') : (line.manualSellUnitLabel || 'unit')}
                      </p>
                    </div>
                    <p className="whitespace-nowrap font-semibold tabular-nums">Le {line.lineTotal.toLocaleString()}</p>
                  </div>
                </div>
              </section>
            );
          })}
          </div>
        )}

        {/* Total + actions */}
        {activeLines.length > 0 && (
          <section className="space-y-3 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-sm text-muted-foreground">Total bill</p>
                <p className="text-2xl font-semibold tabular-nums">Le {totalAmount.toLocaleString()}</p>
                {Math.abs(totalAmount - prescribedTotal) > 0.01 && (
                  <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                    Doctor estimated Le {prescribedTotal.toLocaleString()}. The difference comes from the packs and units chosen.
                  </p>
                )}
              </div>
              <div className="w-full space-y-1.5 sm:w-44">
                <Label htmlFor="dispense-method" className="text-xs">
                  {allPaid ? 'Any difference paid / refunded by' : 'Payment method'}
                </Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger id="dispense-method" className="h-10">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {allPaid && <SelectItem value="original">Same as original payment</SelectItem>}
                    <SelectItem value="cash">Cash</SelectItem>
                    <SelectItem value="orange_money">Orange Money</SelectItem>
                    <SelectItem value="afrimoney">Afrimoney</SelectItem>
                    <SelectItem value="qmoney">QMoney</SelectItem>
                    <SelectItem value="card">Card</SelectItem>
                    <SelectItem value="bank_transfer">Bank transfer</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {(rx.patientId as any)?.insurance?.programCode ? (
              <p className="rounded-md bg-warning/10 px-3 py-2 text-xs text-warning">
                This screen records patient payments only. Insurance cannot be used as a payment method without a linked claim.
              </p>
            ) : null}
            <div className="flex flex-col-reverse gap-2 border-t pt-3 sm:flex-row sm:justify-end">
              <Button variant="outline" className="h-10" onClick={() => navigate(-1)}>Cancel</Button>
              <Button
                className="h-10 gap-2"
                onClick={() => setConfirmOpen(true)}
                disabled={!canSubmit || isSubmitting}
              >
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
                Dispense and finish
              </Button>
            </div>
          </section>
        )}
      </div>

      {/* Substitute search dialog */}
      <Dialog open={!!substituteFor} onOpenChange={(open) => { if (!open) { setSubstituteFor(null); setSearchResults([]); setSearchTerm(''); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-lg">Substitute medication</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                placeholder="Search medication to substitute"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-10 pl-9"
                autoFocus
              />
            </div>
            {isSearching && (
              <div className="space-y-1">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
              </div>
            )}
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {searchResults.map((m) => (
                <button
                  key={m._id}
                  className="w-full rounded-md border p-2.5 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => chooseSubstitute(m)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{m.name}</p>
                    <Badge variant={m.stockQuantity > 0 ? 'neutral' : 'critical'} className="shrink-0 tabular-nums">{m.stockQuantity} in stock</Badge>
                  </div>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {m.baseUnit} · Le {m.unitPrice?.toLocaleString()} per {m.baseUnit}
                    {m.packSizes && m.packSizes.length > 0 && ` · ${m.packSizes.length} pack option(s)`}
                  </p>
                </button>
              ))}
              {searchTerm.length >= 2 && !isSearching && searchResults.length === 0 && (
                <p className="py-4 text-center text-sm text-muted-foreground">No matches. Try another name.</p>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirm dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-lg">Confirm dispense</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm">
              You are about to dispense <span className="font-semibold">{rxBundle.length} prescription{rxBundle.length !== 1 ? 's' : ''}</span> for{' '}
              <span className="font-semibold">{rx.patientId?.firstName} {rx.patientId?.lastName}</span>.
            </p>
            <div className="space-y-1 rounded-lg border p-3 text-sm tabular-nums">
              {activeLines.map((l, idx) => (
                <div key={idx} className="flex justify-between gap-3">
                  <span className="min-w-0">
                    {l.medicationName} <span className="text-muted-foreground">× {l.sellUnits}</span>
                  </span>
                  <span className="whitespace-nowrap">Le {l.lineTotal.toLocaleString()}</span>
                </div>
              ))}
              <div className="mt-1 flex justify-between border-t pt-1 font-semibold">
                <span>Total</span>
                <span>Le {totalAmount.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Payment method</span>
                <span className="capitalize">
                  {paymentMethod === 'original' ? 'Same as original payment' : paymentMethod.replace(/_/g, ' ')}
                </span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Stock will be deducted and the bill saved as the dispensed total.
              {rx.visitId ? ' The visit will move to the doctor\'s review.' : ''}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setConfirmOpen(false)}>Cancel</Button>
            <Button className="h-10 gap-2" onClick={handleConfirm} disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Check className="h-4 w-4" aria-hidden />}
              Confirm and dispense
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}
