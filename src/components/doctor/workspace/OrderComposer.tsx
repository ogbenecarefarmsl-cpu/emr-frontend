import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { DoctorLabOrderModal, type TestItem } from '@/components/doctor/modals/DoctorLabOrderModal';
import { DoctorRdtOrderModal, DOCTOR_RDT_CATALOG, type SelectedRdtsState } from '@/components/doctor/modals/DoctorRdtOrderModal';
import { DoctorPrescriptionModal, type PrescriptionModalItem } from '@/components/doctor/modals/DoctorPrescriptionModal';
import { DoctorReferralModal } from '@/components/doctor/modals/DoctorReferralModal';
import { DoctorAdmissionModal } from '@/components/doctor/modals/DoctorAdmissionModal';
import { TreatmentPlanBuilder } from '@/pages/shared/TreatmentPlanBuilder';
import { admissionsAPI, doctorsAPI, ordersAPI, visitsAPI } from '@/services/api';
import { prescriptionService } from '@/services/prescriptionService';
import { medicationService } from '@/services/medicationService';
import { apiErrorMessage } from '@/services/encounterService';
import { useAuth } from '@/context/AuthContext';
import { useMyBranch } from '@/hooks/useBranch';
import {
  buildSmartInstruction,
  buildSmartRegimen,
  computeMedicationQuantity,
  getMedicationBaseUnit,
  getMedicationPrice,
  type MedicationLike,
} from '@/lib/medicationIntelligence';
import { getVisitPatient } from '@/lib/visitStatus';
import { visitKey, visitPatientName, type AnyVisit } from './encounterUtils';

export type OrderKind = 'prescription' | 'lab' | 'rdt' | 'plan' | 'referral' | 'admission';

interface OrderComposerProps {
  visit: AnyVisit;
  kind: OrderKind | null;
  onClose: () => void;
  /** Referral or admission closed the encounter */
  onEncounterClosed: (visitId: string, how: 'referred' | 'admitted') => void;
  /** Plain-text summary of a new treatment plan, to append to the plan note */
  onPlanSummary: (text: string) => void;
  diagnosis: string;
}

const ALLERGY_FAMILIES: Record<string, string[]> = {
  penicillin: ['amoxicillin', 'ampicillin', 'penicillin', 'augmentin', 'cloxacillin'],
  sulfa: ['sulfamethoxazole', 'trimethoprim', 'bactrim', 'sulfa', 'septrin'],
  aspirin: ['aspirin', 'acetylsalicylic'],
  nsaid: ['ibuprofen', 'diclofenac', 'naproxen', 'ketoprofen'],
};

function allergyMatch(allergies: string[], med: AnyVisit): string | undefined {
  const text = `${med.name ?? ''} ${med.genericName ?? ''}`.toLowerCase();
  return allergies.find((a) => {
    const allergen = a.toLowerCase().trim();
    if (!allergen) return false;
    if (text.includes(allergen)) return true;
    return Object.entries(ALLERGY_FAMILIES).some(([root, related]) => allergen.includes(root) && related.some((r) => text.includes(r)));
  });
}

function buildItem(med: MedicationLike, pharmacistNote = ''): PrescriptionModalItem {
  const regimen = buildSmartRegimen(med);
  const computedQuantity = computeMedicationQuantity(regimen, med);
  return {
    medicationId: med._id,
    medicationName: med.name,
    strengthPerDose: regimen.strengthPerDose,
    dosesPerDay: regimen.dosesPerDay,
    durationDays: regimen.durationDays,
    quantity: computedQuantity,
    computedQuantity,
    quantityTouched: false,
    route: regimen.route,
    unitPrice: getMedicationPrice(med),
    sellMode: (med as AnyVisit).sellMode,
    packSizes: med.packSizes,
    baseUnit: getMedicationBaseUnit(med),
    isControlled: med.isControlled,
    requiresPrescription: med.requiresPrescription,
    __cafProduct: !!(med as any).isCafSourced || !!(med as any).__cafProduct,
    isCafSourced: !!(med as any).isCafSourced || !!(med as any).__cafProduct,
    instructions: '',
    pharmacistNote,
  };
}

const PLAN_TYPE_LABELS: Record<string, string> = { drug: 'Medicines', iv: 'IV', lab: 'Tests', procedure: 'Procedures', other: 'Other' };

/**
 * The single "orders" area of the consultation: opens the same prescription, lab, rapid test,
 * treatment plan, referral and admission dialogs the classic doctor screen uses.
 */
export function OrderComposer({ visit, kind, onClose, onEncounterClosed, onPlanSummary, diagnosis }: OrderComposerProps) {
  const queryClient = useQueryClient();
  const { user, profile } = useAuth();
  const visitId = visitKey(visit);
  const patient = getVisitPatient(visit);
  const patientMongoId = String((patient as AnyVisit | null)?._id ?? visit.patientId ?? '');
  const allergies = (patient?.allergies ?? []).filter(Boolean);

  const [selectedTests, setSelectedTests] = useState<TestItem[]>([]);
  const [selectedRdts, setSelectedRdts] = useState<SelectedRdtsState>({});
  const [rxItems, setRxItems] = useState<PrescriptionModalItem[]>([]);
  const [allergyHold, setAllergyHold] = useState<{ med: AnyVisit; allergy: string } | null>(null);
  const [overrideText, setOverrideText] = useState('');
  const [referralForm, setReferralForm] = useState({ specialistId: '', reason: '', notes: '' });
  const [admitForm, setAdmitForm] = useState({ wardType: 'general', bedNumber: '', admissionReason: '', diagnosis: '', notes: '' });

  useEffect(() => {
    if (kind === 'admission') setAdmitForm((f) => ({ ...f, diagnosis: f.diagnosis || diagnosis, admissionReason: f.admissionReason || visit.chiefComplaint || '' }));
    if (kind === 'referral') setReferralForm((f) => ({ ...f, reason: f.reason || diagnosis }));
  }, [kind, diagnosis, visit.chiefComplaint]);

  const { data: branch } = useMyBranch(kind === 'lab' || kind === 'rdt');
  const testsQuery = useQuery({ queryKey: ['orders', 'lis-catalog'], queryFn: () => ordersAPI.getLisCatalog(), staleTime: 60_000, enabled: kind === 'lab' });
  const medsQuery = useQuery({ queryKey: ['medications', 'all'], queryFn: () => medicationService.findAll(), staleTime: 300_000, enabled: kind === 'prescription' });
  const specialistsQuery = useQuery({ queryKey: ['doctors', 'specialists'], queryFn: () => doctorsAPI.getSpecialists(), staleTime: 300_000, enabled: kind === 'referral' });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['visits'] });
    queryClient.invalidateQueries({ queryKey: ['orders'] });
    queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
    queryClient.invalidateQueries({ queryKey: ['patient-chart'] });
  };
  const fail = (fallback: string) => (err: unknown) => toast.error(apiErrorMessage(err, fallback));

  const createLab = useMutation({
    mutationFn: () =>
      ordersAPI.create({
        patientId: patientMongoId,
        visitId,
        orderType: 'lab',
        priority: 'routine',
        tests: selectedTests.map((t) => ({ testId: t._id, testCode: t.code, testName: t.name, price: t.price })),
      }),
    onSuccess: () => {
      toast.success('Lab order sent. The patient pays at reception.');
      setSelectedTests([]);
      refresh();
      onClose();
    },
    onError: fail('Could not create the lab order'),
  });

  const createRdt = useMutation({
    mutationFn: () => {
      const prices = ((branch as AnyVisit | null | undefined)?.servicePrices ?? {}) as Record<string, number>;
      const tests = DOCTOR_RDT_CATALOG.filter((item) => selectedRdts[item.key]).map((item) => ({
        testCode: item.testCode,
        testName: item.label,
        price: Number(prices[item.priceField] ?? item.defaultPrice),
      }));
      return ordersAPI.create({ patientId: patientMongoId, visitId, orderType: 'lab', priority: 'routine', tests });
    },
    onSuccess: () => {
      toast.success('Rapid test ordered. The nurse records the result after payment.');
      setSelectedRdts({});
      refresh();
      onClose();
    },
    onError: fail('Could not order the rapid test'),
  });

  const createRx = useMutation({
    mutationFn: () =>
      prescriptionService.create({
        patientId: patientMongoId,
        visitId,
        totalAmount: 0,
        items: rxItems.map(({ unitPrice: _u, sellMode: _s, packSizes: _p, baseUnit, computedQuantity, quantityTouched: _q, isControlled: _c, requiresPrescription: _r, __cafProduct: _caf, isCafSourced: _cafSrc, ...item }) => ({
          ...item,
          quantity: Math.max(1, Number(item.quantity || computedQuantity || computeMedicationQuantity(item, { baseUnit }) || 1)),
          instructions: item.instructions?.trim() || undefined,
          pharmacistNote: item.pharmacistNote?.trim() || undefined,
        })),
      } as any),
    onSuccess: () => {
      toast.success('Prescription sent. The patient pays at reception.');
      setRxItems([]);
      refresh();
      onClose();
    },
    onError: fail('Could not create the prescription'),
  });

  const refer = useMutation({
    mutationFn: () => visitsAPI.referToSpecialist(visitId, referralForm),
    onSuccess: () => {
      toast.success(`${visitPatientName(visit)} referred.`);
      setReferralForm({ specialistId: '', reason: '', notes: '' });
      refresh();
      onClose();
      onEncounterClosed(visitId, 'referred');
    },
    onError: fail('Could not refer the patient'),
  });

  const admit = useMutation({
    mutationFn: () =>
      admissionsAPI.create({
        patientId: patientMongoId,
        visitId,
        doctorId: user?.doctorId || profile?.id,
        wardType: admitForm.wardType,
        bedNumber: admitForm.bedNumber || undefined,
        admissionReason: admitForm.admissionReason,
        diagnosis: admitForm.diagnosis || undefined,
        notes: admitForm.notes || undefined,
      }),
    onSuccess: () => {
      toast.success(`${visitPatientName(visit)} admitted. The ward has been told.`);
      refresh();
      onClose();
      onEncounterClosed(visitId, 'admitted');
    },
    onError: fail('Could not admit the patient'),
  });

  const addMedication = (med: AnyVisit) => {
    const allergy = allergyMatch(allergies, med);
    if (allergy) {
      setAllergyHold({ med, allergy });
      setOverrideText('');
      return;
    }
    setRxItems((items) => [...items, buildItem(med as MedicationLike)]);
  };

  const updateRxItem = (index: number, field: string, value: unknown) => {
    setRxItems((items) => {
      const updated = [...items];
      const previous = { ...updated[index] };
      updated[index] = { ...updated[index], [field]: value };
      if (['strengthPerDose', 'dosesPerDay', 'durationDays', 'route'].includes(field)) {
        const nextQty = computeMedicationQuantity(updated[index], {
          baseUnit: updated[index].baseUnit,
          isCafSourced: updated[index].isCafSourced,
          __cafProduct: updated[index].__cafProduct,
        });
        updated[index].computedQuantity = nextQty;
        if (!previous.quantityTouched || Number(previous.quantity || 0) === Number(previous.computedQuantity || 0)) {
          updated[index].quantity = nextQty;
          updated[index].quantityTouched = false;
        }
        if (!previous.instructions) {
          updated[index].instructions = buildSmartInstruction({
            strengthPerDose: updated[index].strengthPerDose,
            dosesPerDay: Number(updated[index].dosesPerDay || 1),
            durationDays: Number(updated[index].durationDays || 1),
            route: updated[index].route,
          });
        }
      }
      if (field === 'quantity') {
        updated[index].quantity = Math.max(0, Number(value) || 0);
        updated[index].quantityTouched = Number(value) !== Number(updated[index].computedQuantity || 0);
      }
      return updated;
    });
  };

  const closeAnd = (reset?: () => void) => (open: boolean) => {
    if (!open) {
      reset?.();
      onClose();
    }
  };

  return (
    <>
      <DoctorLabOrderModal
        open={kind === 'lab'}
        onOpenChange={closeAnd(() => setSelectedTests([]))}
        editingOrder={null}
        tests={(testsQuery.data as TestItem[]) ?? []}
        testsLoading={testsQuery.isLoading}
        testsError={testsQuery.isError}
        testsLoadError={testsQuery.error}
        selectedTests={selectedTests}
        onAddTest={(test) => setSelectedTests((list) => (list.some((t) => (t._id || t.code) === (test._id || test.code)) ? list : [...list, test]))}
        onRemoveTest={(id) => setSelectedTests((list) => list.filter((t) => (t._id || t.code) !== id))}
        onCancel={() => {
          setSelectedTests([]);
          onClose();
        }}
        onSubmit={() => selectedTests.length > 0 && createLab.mutate()}
        isPending={createLab.isPending}
      />

      <DoctorRdtOrderModal
        open={kind === 'rdt'}
        onOpenChange={closeAnd()}
        selectedRdts={selectedRdts}
        onToggleRdt={(key, checked) => setSelectedRdts((prev) => ({ ...prev, [key]: checked }))}
        servicePrices={(branch as AnyVisit | null | undefined)?.servicePrices as Record<string, number> | undefined}
        onCancel={onClose}
        onSubmit={() => Object.values(selectedRdts).some(Boolean) && createRdt.mutate()}
        isPending={createRdt.isPending}
      />

      <DoctorPrescriptionModal
        open={kind === 'prescription'}
        onOpenChange={closeAnd(() => setRxItems([]))}
        editingPrescription={null}
        patientName={visitPatientName(visit)}
        patientId={patient?.patientId}
        allergies={allergies}
        medications={(medsQuery.data as any[]) ?? []}
        medicationsLoading={medsQuery.isLoading}
        prescriptionItems={rxItems}
        onSelectMedication={addMedication}
        onUpdateItem={updateRxItem}
        onRemoveItem={(idx) => setRxItems((items) => items.filter((_, i) => i !== idx))}
        onCancel={() => {
          setRxItems([]);
          onClose();
        }}
        onSubmit={() => rxItems.length > 0 && createRx.mutate()}
        isPending={createRx.isPending}
      />

      <DoctorReferralModal
        open={kind === 'referral'}
        onOpenChange={closeAnd()}
        specialists={(specialistsQuery.data as any[]) ?? []}
        referralForm={referralForm}
        setReferralForm={setReferralForm}
        onCancel={onClose}
        onSubmit={() => refer.mutate()}
        isPending={refer.isPending}
      />

      <DoctorAdmissionModal
        open={kind === 'admission'}
        onOpenChange={closeAnd()}
        admitForm={admitForm}
        setAdmitForm={setAdmitForm}
        onCancel={onClose}
        onSubmit={() => admit.mutate()}
        isPending={admit.isPending}
      />

      <Dialog open={kind === 'plan'} onOpenChange={closeAnd()}>
        <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col overflow-hidden">
          <DialogHeader className="shrink-0 border-b px-6 pb-3 pt-4">
            <DialogTitle>Treatment plan</DialogTitle>
            <DialogDescription>Medicines, IV, tests and procedures for this visit. Reception bills it as one plan.</DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto px-6 py-4">
            <TreatmentPlanBuilder
              preselectedVisitId={visitId}
              inline
              onPlanCreated={(plan) => {
                queryClient.invalidateQueries({ queryKey: ['visits'] });
                queryClient.invalidateQueries({ queryKey: ['treatment-plans'] });
                onClose();
                if (plan?.items?.length) {
                  const groups = new Map<string, string[]>();
                  for (const item of plan.items) {
                    const key = PLAN_TYPE_LABELS[item.type || 'other'] ?? 'Other';
                    const label = item.description || item.medicationName || item.testName || 'Item';
                    groups.set(key, [...(groups.get(key) ?? []), label]);
                  }
                  onPlanSummary(
                    `Treatment plan: ${Array.from(groups.entries())
                      .map(([k, v]) => `${k}: ${v.join(', ')}`)
                      .join('. ')}.`,
                  );
                }
              }}
            />
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!allergyHold}
        onOpenChange={(open) => {
          if (!open) setAllergyHold(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-critical">Allergy alert</DialogTitle>
            <DialogDescription>
              {visitPatientName(visit)} is allergic to <span className="font-semibold text-critical">{allergyHold?.allergy}</span>. {allergyHold?.med?.name} may contain or be related to it.
            </DialogDescription>
          </DialogHeader>
          <label htmlFor="allergy-override" className="text-sm">
            Type <span className="font-mono font-semibold">PROCEED</span> to prescribe anyway.
          </label>
          <Input id="allergy-override" value={overrideText} onChange={(e) => setOverrideText(e.target.value)} className="h-10 font-mono" autoFocus />
          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setAllergyHold(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="h-10"
              disabled={overrideText !== 'PROCEED'}
              onClick={() => {
                if (allergyHold) setRxItems((items) => [...items, buildItem(allergyHold.med as MedicationLike, `Allergy override approved: ${allergyHold.allergy}`)]);
                setAllergyHold(null);
              }}
            >
              Prescribe anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
