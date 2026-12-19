import { useEffect, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { MedicationPicker } from '@/components/medications/MedicationPicker';
import {
  buildSmartInstruction,
  buildSmartRegimen,
  computeMedicationQuantity,
  estimateMedicationDispense,
  getMedicationBaseUnit,
  getMedicationPrice,
  getMedicationStock,
  isParenteralOrInfusion,
  type MedicationLike,
} from '@/lib/medicationIntelligence';
import { medicationService } from '@/services/medicationService';
import { treatmentPlanService } from '@/services/treatmentPlanService';
import type { CreateTreatmentPlanItemInput } from '@/types/treatment-plan';
import { visitsAPI, ordersAPI } from '@/services/api';
import { Loader2, Pill, Plus, Search, Send, Trash2, Beaker, Scissors, FileText, FlaskConical, Pencil, RotateCcw, Sparkles } from 'lucide-react';

const CLOSED_VISIT_STATUSES = new Set(['completed', 'cancelled']);

const ROUTE_OPTIONS = [
  { value: 'oral', label: 'Oral' },
  { value: 'intravenous', label: 'IV' },
  { value: 'intramuscular', label: 'IM' },
  { value: 'subcutaneous', label: 'SC' },
  { value: 'topical', label: 'Topical' },
  { value: 'inhalation', label: 'Inhalation' },
  { value: 'rectal', label: 'Rectal' },
  { value: 'ophthalmic', label: 'Eye drops' },
  { value: 'otic', label: 'Ear drops' },
  { value: 'nasal', label: 'Nasal' },
  { value: 'sublingual', label: 'Sublingual' },
  { value: 'other', label: 'Other' },
];

const TYPE_META: Record<string, { label: string; icon: any; color: string }> = {
  drug: { label: 'Drug', icon: Pill, color: 'bg-blue-100 text-blue-700' },
  iv: { label: 'IV', icon: FlaskConical, color: 'bg-purple-100 text-purple-700' },
  lab: { label: 'Test', icon: Beaker, color: 'bg-green-100 text-green-700' },
  procedure: { label: 'Procedure', icon: Scissors, color: 'bg-orange-100 text-orange-700' },
  other: { label: 'Other', icon: FileText, color: 'bg-gray-100 text-gray-700' },
};

const patientName = (visit: any) => {
  const patient = visit?.patientId || visit?.patient;
  return `${patient?.firstName || ''} ${patient?.lastName || ''}`.trim() || 'Unnamed patient';
};

const patientIdStr = (visit: any) => {
  const patient = visit?.patientId || visit?.patient;
  return typeof patient === 'string' ? patient : patient?._id || patient?.id || '';
};

interface TreatmentPlanBuilderProps {
  /** Pre-selected visit ID (optional â€” if not provided, user selects from list) */
  preselectedVisitId?: string;
  /** Pre-selected patient ID for plans not tied to a visit */
  preselectedPatientId?: string;
  /** Pre-selected patient name for display */
  preselectedPatientName?: string;
  /** Pre-selected patient code (e.g. PT-0042) for display */
  preselectedPatientCode?: string;
  /** Called after plan is created successfully, with the items and notes */
  onPlanCreated?: (plan?: { items: CreateTreatmentPlanItemInput[]; notes?: string }) => void;
  /** Show as inline form (no Card wrapper) */
  inline?: boolean;
}

export function TreatmentPlanBuilder({ preselectedVisitId, preselectedPatientId, preselectedPatientName, preselectedPatientCode, onPlanCreated, inline }: TreatmentPlanBuilderProps) {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [visitId, setVisitId] = useState(preselectedVisitId || '');
  const [activeTab, setActiveTab] = useState('drug');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<CreateTreatmentPlanItemInput[]>([]);

  // Drug/IV form state
  const [selectedMed, setSelectedMed] = useState<any>(null);
  const [strengthPerDose, setStrengthPerDose] = useState('1 tablet');
  const [dosesPerDay, setDosesPerDay] = useState(3);
  const [durationDays, setDurationDays] = useState(7);
  const [route, setRoute] = useState('oral');
  const [dispenseQuantity, setDispenseQuantity] = useState(1);
  const [itemType, setItemType] = useState<'drug' | 'iv'>('drug');

  // Lab form state
  const [labSearch, setLabSearch] = useState('');
  const [selectedLab, setSelectedLab] = useState<any>(null);

  // Procedure/Other form state
  const [procedureForm, setProcedureForm] = useState({ name: '', amount: 0, notes: '' });
  const [otherForm, setOtherForm] = useState({ description: '', amount: 0, notes: '' });
  const [sendConfirmOpen, setSendConfirmOpen] = useState(false);

  // Fetch visits only for the visit picker. Callers that know the visit pass the patient id too,
  // so the builder never loads every branch visit just to find one patient.
  const { data: visits = [], isLoading: visitsLoading } = useQuery({
    queryKey: ['visits', 'tp-candidates'],
    queryFn: () => visitsAPI.getAll({ limit: 200 }),
    staleTime: 15_000,
    enabled: !preselectedPatientId,
  });

  // Fetch all medications for dropdown
  const { data: allMedications = [], isLoading: medsLoading } = useQuery({
    queryKey: ['medications', 'tp-all'],
    queryFn: () => medicationService.findAll(),
    staleTime: 60_000,
  });

  // Fetch LIS catalog for lab tests
  const { data: lisCatalog = [] } = useQuery({
    queryKey: ['lis-catalog'],
    queryFn: () => ordersAPI.getLisCatalog(),
    staleTime: 60_000,
  });

  const activeVisits = useMemo(() => {
    const list = Array.isArray(visits) ? visits : visits?.data || [];
    return list
      .filter((v: any) => !CLOSED_VISIT_STATUSES.has((v.status || '').toLowerCase()))
      .sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }, [visits]);

  const selectedVisit = activeVisits.find((v: any) => (v._id || v.id) === visitId);
  const selectedPatientId = preselectedPatientId || patientIdStr(selectedVisit);
  const draftKey = `emr_tp_draft_${selectedPatientId || 'new'}`;
  const [hasDraftLoaded, setHasDraftLoaded] = useState(false);
  const [selectedLabCategory, setSelectedLabCategory] = useState('all');

  // Load draft from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.items) && parsed.items.length > 0) {
          setItems(parsed.items);
          if (parsed.notes) setNotes(parsed.notes);
          setHasDraftLoaded(true);
        }
      }
    } catch {
      // Ignore parse errors
    }
  }, [draftKey]);

  // Auto-save draft to localStorage
  useEffect(() => {
    if (items.length > 0 || notes.trim()) {
      try {
        localStorage.setItem(draftKey, JSON.stringify({ items, notes }));
      } catch {
        // Ignore quota errors
      }
    }
  }, [items, notes, draftKey]);

  const clearDraft = () => {
    setItems([]);
    setNotes('');
    setHasDraftLoaded(false);
    try {
      localStorage.removeItem(draftKey);
    } catch {}
    toast.info('Draft discarded');
  };

  const selectMedicationForPlan = (med: MedicationLike, type: 'drug' | 'iv' = itemType) => {
    const regimen = buildSmartRegimen(med);
    setSelectedMed(med);
    setStrengthPerDose(regimen.strengthPerDose);
    setDosesPerDay(regimen.dosesPerDay);
    setDurationDays(regimen.durationDays);
    setRoute(type === 'iv' ? 'intravenous' : regimen.route);
    setDispenseQuantity(computeMedicationQuantity(regimen, med));
    setItemType(type);
  };

  // Lab categories
  const labCategories = useMemo(() => {
    const cats = new Set<string>();
    (lisCatalog || []).forEach((t: any) => {
      const cat = t.category || t.department;
      if (cat && typeof cat === 'string') cats.add(cat.trim());
    });
    return ['all', ...Array.from(cats)];
  }, [lisCatalog]);

  // Filter lab tests by category and search
  const filteredLabs = useMemo(() => {
    let list = lisCatalog || [];
    if (selectedLabCategory !== 'all') {
      list = list.filter((t: any) => (t.category || t.department) === selectedLabCategory);
    }
    if (!labSearch.trim()) return list.slice(0, 30);
    const q = labSearch.toLowerCase();
    return list.filter(
      (t: any) => ((t.testCode || t.code || '') as string).toLowerCase().includes(q) || ((t.testName || t.name || '') as string).toLowerCase().includes(q)
    );
  }, [lisCatalog, labSearch, selectedLabCategory]);

  // Estimated total
  const estimatedTotal = useMemo(() => {
    return items.reduce((sum, item) => {
      if (item.type === 'drug' || item.type === 'iv') {
        const med = allMedications.find((m: any) => m._id === item.medicationId);
        return sum + estimateMedicationDispense(item, med).lineTotal;
      }
      if (item.type === 'lab') {
        return sum + (item.testPrice || 0);
      }
      return sum + (item.amount || 0);
    }, 0);
  }, [items, allMedications]);

  // ── Add handlers ─────────────────────────────────────────────────────────────

  const addDrugOrIv = () => {
    if (!selectedMed) return toast.error('Select a medication');
    if (!strengthPerDose.trim()) return toast.error('Enter strength per dose');
    if (dosesPerDay < 1) return toast.error('Doses per day must be at least 1');
    if (durationDays < 1) return toast.error('Duration must be at least 1 day');

    const duplicate = items.some((item) => (item.type === 'drug' || item.type === 'iv') && item.medicationId === selectedMed._id);
    const rawQuantity = Math.max(1, Number(dispenseQuantity) || 1);
    const quantity = selectedMed.isCafSourced || selectedMed.__cafProduct
      ? Math.floor(rawQuantity)
      : rawQuantity;
    const estimate = estimateMedicationDispense({ strengthPerDose, dosesPerDay, durationDays, quantity }, selectedMed);
    const newItem: CreateTreatmentPlanItemInput = {
      type: itemType,
      medicationId: selectedMed._id,
      medicationName: selectedMed.name,
      strengthPerDose,
      dosesPerDay,
      durationDays,
      quantity,
      amount: estimate.lineTotal,
      route,
      notes: buildSmartInstruction({ strengthPerDose, dosesPerDay, durationDays, route }),
    };
    setItems((prev) => [...prev, newItem]);
    // Reset form
    setSelectedMed(null);
    setStrengthPerDose('1 tablet');
    setDosesPerDay(3);
    setDurationDays(7);
    setDispenseQuantity(1);
    toast.success(`Added ${itemType === 'iv' ? 'IV' : 'drug'}: ${selectedMed.name}${duplicate ? ' (duplicate)' : ''}`);
  };

  const addLabTest = () => {
    if (!selectedLab) return toast.error('Select a test');
    const duplicate = items.some((item) => item.type === 'lab' && (item.testId || item.testCode) === (selectedLab._id || selectedLab.testId || selectedLab.testCode || selectedLab.code));
    const newItem: CreateTreatmentPlanItemInput = {
      type: 'lab',
      testCode: selectedLab.testCode || selectedLab.code,
      testName: selectedLab.testName || selectedLab.name,
      testPrice: selectedLab.price || selectedLab.testPrice || 0,
      testId: selectedLab._id || selectedLab.testId,
    };
    setItems((prev) => [...prev, newItem]);
    setSelectedLab(null);
    setLabSearch('');
    toast.success(`Added test: ${newItem.testName}${duplicate ? ' (duplicate)' : ''}`);
  };

  const addProcedure = () => {
    if (!procedureForm.name.trim()) return toast.error('Enter procedure name');
    const procedureName = procedureForm.name.trim();
    const procedureAmount = Number(procedureForm.amount || 0);
    const newItem: CreateTreatmentPlanItemInput = {
      type: 'procedure',
      testCode: `PROC-${Date.now()}`,
      testName: procedureName,
      testPrice: procedureAmount,
      description: procedureForm.notes || procedureName,
      amount: procedureAmount,
      notes: procedureForm.notes || procedureName,
    };
    setItems((prev) => [...prev, newItem]);
    setProcedureForm({ name: '', amount: 0, notes: '' });
    toast.success(`Added procedure: ${procedureName}`);
  };

  const addOther = () => {
    if (!otherForm.description.trim()) return toast.error('Enter description');
    const newItem: CreateTreatmentPlanItemInput = {
      type: 'other',
      description: otherForm.description,
      amount: otherForm.amount,
      notes: otherForm.notes,
    };
    setItems((prev) => [...prev, newItem]);
    setOtherForm({ description: '', amount: 0, notes: '' });
    toast.success('Added item');
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const editItem = (index: number) => {
    const item = items[index];
    if (!item) return;

    if (item.type === 'drug' || item.type === 'iv') {
      const med = allMedications.find((m: any) => m._id === item.medicationId);
      if (med) {
        setSelectedMed(med);
      } else {
        setSelectedMed({
          _id: item.medicationId,
          name: item.medicationName,
        });
      }
      setStrengthPerDose(item.strengthPerDose || '1 tablet');
      setDosesPerDay(item.dosesPerDay || 1);
      setDurationDays(item.durationDays || 1);
      setDispenseQuantity(item.quantity || 1);
      setRoute(item.route || (item.type === 'iv' ? 'intravenous' : 'oral'));
      setItemType(item.type);
      setActiveTab('drug');
    } else if (item.type === 'lab') {
      const test = (lisCatalog || []).find(
        (t: any) => (t._id || t.testId) === item.testId || (t.testCode || t.code) === item.testCode
      );
      if (test) {
        setSelectedLab(test);
        setLabSearch(test.testCode || test.code || '');
      }
      setActiveTab('lab');
    } else if (item.type === 'procedure') {
      setProcedureForm({
        name: item.testName || item.description || '',
        amount: item.amount || item.testPrice || 0,
        notes: item.notes || '',
      });
      setActiveTab('procedure');
    } else if (item.type === 'other') {
      setOtherForm({
        description: item.description || '',
        amount: item.amount || 0,
        notes: item.notes || '',
      });
      setActiveTab('other');
    }

    setItems((prev) => prev.filter((_, i) => i !== index));
    toast.info(`Editing item: ${item.medicationName || item.testName || item.description}`);
  };

  // ── Create mutation ──────────────────────────────────────────────────────────

  const createMutation = useMutation({
    mutationFn: (sendNow: boolean) =>
      treatmentPlanService.create({
        patientId: selectedPatientId,
        visitId: visitId || undefined,
        items,
        notes,
      }),
    onSuccess: async (plan, sendNow) => {
      try {
        localStorage.removeItem(draftKey);
      } catch {}

      if (sendNow) {
        try {
          await treatmentPlanService.sendToReception(plan._id);
          toast.success('Treatment plan sent to reception!');
        } catch {
          toast.success('Treatment plan created (draft). You can send it later.');
        }
      } else {
        toast.success('Treatment plan saved as draft');
      }

      queryClient.invalidateQueries({ queryKey: ['treatment-plans'] });
      onPlanCreated?.({ items, notes });
      setItems([]);
      setNotes('');
      setHasDraftLoaded(false);
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.message || 'Failed to create treatment plan');
    },
  });

  // ── Render ───────────────────────────────────────────────────────────────────

  const content = (
    <div className="space-y-4">
      {/* Draft restored banner */}
      {(hasDraftLoaded || (items.length > 0 && !createMutation.isPending)) && (
        <div className="flex items-center justify-between rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-900/40 dark:bg-blue-950/40 dark:text-blue-200">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>
              {hasDraftLoaded ? 'Restored saved treatment plan draft' : 'Draft auto-saved locally'} ({items.length} item{items.length === 1 ? '' : 's'})
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearDraft}
            className="h-6 px-2 text-[11px] text-blue-700 hover:bg-blue-100 hover:text-blue-900 dark:text-blue-300 dark:hover:bg-blue-900"
          >
            <RotateCcw className="mr-1 h-3 w-3" />
            Discard draft
          </Button>
        </div>
      )}

      {/* Visit selector */}
      {!preselectedVisitId && !preselectedPatientId && (
        <div>
          <Label className="text-sm font-medium">Select Visit</Label>
          <Select value={visitId} onValueChange={setVisitId}>
            <SelectTrigger className="mt-1">
              <SelectValue placeholder={visitsLoading ? 'Loading visits...' : 'Choose a visit'} />
            </SelectTrigger>
            <SelectContent>
              {activeVisits.map((v: any) => (
                <SelectItem key={v._id} value={v._id}>
                  {v.visitNumber} — {patientName(v)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Selected patient info */}
      {(selectedVisit || preselectedPatientId) && (
        <div className="flex items-center gap-2 p-2 bg-muted rounded text-sm">
          <span className="font-medium">{preselectedPatientName || patientName(selectedVisit)}</span>
          {(selectedVisit || preselectedPatientCode) && (
            <Badge variant="outline" className="text-xs">
              {preselectedPatientCode || (selectedVisit as any).patientId?.patientId || (selectedVisit as any).patient?.patientId}
            </Badge>
          )}
        </div>
      )}

      {/* Item type tabs */}
      <Tabs value={activeTab} onValueChange={(value) => {
        setActiveTab(value);
        if (value === 'drug') {
          setItemType('drug');
        }
      }}>
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="drug" className="text-xs">
            <Pill className="h-3 w-3 mr-1" /> Drug
          </TabsTrigger>
          <TabsTrigger value="lab" className="text-xs">
            <Beaker className="h-3 w-3 mr-1" /> Test
          </TabsTrigger>
          <TabsTrigger value="procedure" className="text-xs">
            <Scissors className="h-3 w-3 mr-1" /> Proc
          </TabsTrigger>
          <TabsTrigger value="other" className="text-xs">
            <FileText className="h-3 w-3 mr-1" /> Other
          </TabsTrigger>
        </TabsList>

        {/* Drug tab */}
        <TabsContent value="drug" className="space-y-3">
          <SmartDrugIvForm
            type="drug"
            allMedications={allMedications}
            medsLoading={medsLoading}
            selectedMed={selectedMed}
            setSelectedMed={(med) => selectMedicationForPlan(med)}
            strengthPerDose={strengthPerDose}
            setStrengthPerDose={setStrengthPerDose}
            dosesPerDay={dosesPerDay}
            setDosesPerDay={setDosesPerDay}
            durationDays={durationDays}
            setDurationDays={setDurationDays}
            route={route}
            setRoute={setRoute}
            quantity={dispenseQuantity}
            setQuantity={setDispenseQuantity}
            onAdd={addDrugOrIv}
          />
        </TabsContent>

        {/* Lab tab */}
        <TabsContent value="lab" className="space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <Label className="text-sm">Search Tests</Label>
              <span className="text-[11px] text-muted-foreground">{lisCatalog.length} tests in catalog</span>
            </div>
            {labCategories.length > 1 && (
              <div className="mb-2 flex flex-wrap gap-1">
                {labCategories.map((cat) => (
                  <Button
                    key={cat}
                    type="button"
                    size="sm"
                    variant={selectedLabCategory === cat ? 'default' : 'outline'}
                    className="h-6 px-2 text-[11px] capitalize"
                    onClick={() => setSelectedLabCategory(cat)}
                  >
                    {cat}
                  </Button>
                ))}
              </div>
            )}
            <div className="relative mt-1">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by code or name..."
                value={labSearch}
                onChange={(e) => {
                  setLabSearch(e.target.value);
                  setSelectedLab(null);
                }}
                className="pl-8"
              />
            </div>
            {labSearch.trim().length > 0 && !selectedLab && (
              <div className="mt-1 max-h-48 overflow-y-auto border rounded-md bg-background">
                {filteredLabs.slice(0, 20).map((test: any, i: number) => (
                  <div
                    key={i}
                    className="px-3 py-2 hover:bg-muted cursor-pointer text-sm flex justify-between"
                    onClick={() => {
                      setSelectedLab(test);
                      setLabSearch(test.testCode || test.code);
                    }}
                  >
                    <span>
                      <span className="font-mono text-xs text-muted-foreground mr-2">
                        {test.testCode || test.code}
                      </span>
                      {test.testName || test.name}
                    </span>
                    <span className="text-muted-foreground">Le {(test.price || test.testPrice || 0).toLocaleString()}</span>
                  </div>
                ))}
                {filteredLabs.length === 0 && (
                  <div className="px-3 py-2 text-sm text-muted-foreground">No tests found</div>
                )}
              </div>
            )}
          </div>
          {selectedLab && (
            <div className="p-2 bg-muted rounded text-sm">
              <span className="font-mono text-xs mr-2">{selectedLab.testCode || selectedLab.code}</span>
              {selectedLab.testName || selectedLab.name}
              <span className="ml-2 text-muted-foreground">
                Le {(selectedLab.price || selectedLab.testPrice || 0).toLocaleString()}
              </span>
            </div>
          )}
          <Button onClick={addLabTest} disabled={!selectedLab} size="sm">
            <Plus className="h-4 w-4 mr-1" /> Add Test
          </Button>
        </TabsContent>

        {/* Procedure tab */}
        <TabsContent value="procedure" className="space-y-3">
          <div>
            <Label className="text-sm">Procedure Name</Label>
            <Input
              className="mt-1"
              placeholder="e.g. Wound Dressing, Injection, etc."
              value={procedureForm.name}
              onChange={(e) => setProcedureForm((prev) => ({ ...prev, name: e.target.value }))}
            />
          </div>
          <div>
            <Label className="text-sm">Estimated Cost (Le)</Label>
            <Input
              type="number"
              className="mt-1"
              value={procedureForm.amount}
              onChange={(e) => setProcedureForm((prev) => ({ ...prev, amount: Number(e.target.value) }))}
            />
          </div>
          <div>
            <Label className="text-sm">Notes (optional)</Label>
            <Input
              className="mt-1"
              placeholder="Additional details..."
              value={procedureForm.notes}
              onChange={(e) => setProcedureForm((prev) => ({ ...prev, notes: e.target.value }))}
            />
          </div>
          <Button onClick={addProcedure} disabled={!procedureForm.name.trim()} size="sm">
            <Plus className="h-4 w-4 mr-1" /> Add Procedure
          </Button>
        </TabsContent>

        {/* Other tab */}
        <TabsContent value="other" className="space-y-3">
          <div>
            <Label className="text-sm">Description</Label>
            <Input
              className="mt-1"
              placeholder="e.g. Referral, Follow-up, etc."
              value={otherForm.description}
              onChange={(e) => setOtherForm((prev) => ({ ...prev, description: e.target.value }))}
            />
          </div>
          <div>
            <Label className="text-sm">Estimated Cost (Le)</Label>
            <Input
              type="number"
              className="mt-1"
              value={otherForm.amount}
              onChange={(e) => setOtherForm((prev) => ({ ...prev, amount: Number(e.target.value) }))}
            />
          </div>
          <div>
            <Label className="text-sm">Notes (optional)</Label>
            <Input
              className="mt-1"
              placeholder="Additional details..."
              value={otherForm.notes}
              onChange={(e) => setOtherForm((prev) => ({ ...prev, notes: e.target.value }))}
            />
          </div>
          <Button onClick={addOther} disabled={!otherForm.description.trim()} size="sm">
            <Plus className="h-4 w-4 mr-1" /> Add Item
          </Button>
        </TabsContent>
      </Tabs>

      {/* Items list */}
      {items.length > 0 && (
        <div className="space-y-2">
          <Label className="text-sm font-medium">Treatment Plan Items ({items.length})</Label>
          <div className="space-y-2">
            {items.map((item, idx) => {
              const meta = TYPE_META[item.type] || TYPE_META.other;
              const Icon = meta.icon;
              const isDrugOrIv = item.type === 'drug' || item.type === 'iv';
              const med = isDrugOrIv ? allMedications.find((m: any) => m._id === item.medicationId) : null;
              const qty = isDrugOrIv ? Number(item.quantity || computeMedicationQuantity(item, med)) : 0;
              const estimate = isDrugOrIv ? estimateMedicationDispense({ ...item, quantity: qty }, med) : null;
              const lineTotal = isDrugOrIv ? estimate?.lineTotal || 0 : (item.type === 'lab' ? item.testPrice || 0 : item.amount || 0);
              const isDuplicate =
                (isDrugOrIv && items.filter((candidate) => (candidate.type === 'drug' || candidate.type === 'iv') && candidate.medicationId === item.medicationId).length > 1) ||
                (item.type === 'lab' && items.filter((candidate) => candidate.type === 'lab' && (candidate.testId || candidate.testCode) === (item.testId || item.testCode)).length > 1);

              return (
                <div key={idx} className="p-3 bg-muted rounded-lg text-sm space-y-1.5">
                  {/* Header row */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Badge variant="outline" className={`text-[10px] shrink-0 ${meta.color}`}>
                        <Icon className="h-3 w-3 mr-0.5" />
                        {meta.label}
                      </Badge>
                      <span className="font-medium truncate">
                        {isDrugOrIv ? item.medicationName : item.type === 'lab' ? item.testName : item.testName || item.description}
                      </span>
                      {isDuplicate && (
                        <Badge variant="outline" className="border-amber-300 bg-amber-50 text-[10px] text-amber-700">
                          Duplicate
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-semibold mr-1">Le {lineTotal.toLocaleString()}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Edit item"
                        className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                        onClick={() => editItem(idx)}
                      >
                        <Pencil className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Remove item"
                        className="h-6 w-6 p-0 text-destructive"
                        onClick={() => removeItem(idx)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>

                  {/* Detail breakdown */}
                  {isDrugOrIv && (
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground pl-1">
                      <span>Strength: <span className="text-foreground">{item.strengthPerDose}</span></span>
                      <span>Route: <span className="text-foreground capitalize">{item.route}</span></span>
                      <span>Frequency: <span className="text-foreground">{item.dosesPerDay}x/day</span></span>
                      <span>Duration: <span className="text-foreground">{item.durationDays} days</span></span>
                      <span>Qty: <span className="text-foreground">{qty} {med ? getMedicationBaseUnit(med) : 'units'}</span></span>
                      <span>
                        Estimate:{' '}
                        <span className="text-foreground">
                          {estimate?.mode === 'pack'
                            ? `${estimate.sellQuantity} ${estimate.sellUnitLabel}`
                            : `${estimate?.sellQuantity || qty} ${estimate?.sellUnitLabel || (med ? getMedicationBaseUnit(med) : 'units')}`}
                        </span>
                      </span>
                    </div>
                  )}
                  {item.type === 'lab' && (
                    <div className="text-xs text-muted-foreground pl-1">
                      Code: <span className="text-foreground font-mono">{item.testCode}</span>
                    </div>
                  )}
                  {item.type === 'procedure' && item.description && (
                    <div className="text-xs text-muted-foreground pl-1">
                      Notes: <span className="text-foreground">{item.description}</span>
                    </div>
                  )}
                  {item.type === 'other' && item.notes && (
                    <div className="text-xs text-muted-foreground pl-1">
                      Notes: <span className="text-foreground">{item.notes}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="text-right font-semibold text-sm">
            Total: Le {estimatedTotal.toLocaleString()}
          </div>
        </div>
      )}

      {/* Notes */}
      <div>
        <Label className="text-sm">General Notes (optional)</Label>
        <Textarea
          className="mt-1"
          placeholder="Any additional notes for this treatment plan..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
        />
      </div>

      {/* Actions */}
      <div className="flex gap-2 pt-2">
        <Button
          variant="outline"
          disabled={items.length === 0 || !selectedPatientId || createMutation.isPending}
          onClick={() => createMutation.mutate(false)}
        >
          {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
          Save Draft
        </Button>
        <Button
          disabled={items.length === 0 || !selectedPatientId || createMutation.isPending}
          onClick={() => setSendConfirmOpen(true)}
        >
          {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : (
            <Send className="h-4 w-4 mr-1" />
          )}
          Send to Reception
        </Button>
      </div>
      <AlertDialog open={sendConfirmOpen} onOpenChange={setSendConfirmOpen}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Send treatment plan to reception?</AlertDialogTitle>
            <AlertDialogDescription>
              Reception will see this plan for payment and fulfilment. {items.length} items, total estimate Le {estimatedTotal.toLocaleString()}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={createMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={createMutation.isPending}
              onClick={(e) => { e.preventDefault(); setSendConfirmOpen(false); createMutation.mutate(true); }}
            >
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Send className="h-4 w-4 mr-1" />}
              Send
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );

  if (inline) return content;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Create Treatment Plan</CardTitle>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}

// â”€â”€ Drug/IV sub-form â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

interface DrugIvFormProps {
  type: 'drug' | 'iv';
  allMedications: any[];
  medsLoading: boolean;
  selectedMed: any;
  setSelectedMed: (med: any) => void;
  strengthPerDose: string;
  setStrengthPerDose: (v: string) => void;
  dosesPerDay: number;
  setDosesPerDay: (v: number) => void;
  durationDays: number;
  setDurationDays: (v: number) => void;
  route: string;
  setRoute: (v: string) => void;
  quantity: number;
  setQuantity: (v: number) => void;
  onAdd: () => void;
}


function SmartDrugIvForm({
  type,
  allMedications,
  medsLoading,
  selectedMed,
  setSelectedMed,
  strengthPerDose,
  setStrengthPerDose,
  dosesPerDay,
  setDosesPerDay,
  durationDays,
  setDurationDays,
  route,
  setRoute,
  quantity,
  setQuantity,
  onAdd,
}: DrugIvFormProps) {
  const wholeCatalogueUnits = !!(selectedMed?.isCafSourced || selectedMed?.__cafProduct);
  const medicationsForMode = useMemo(() => {
    if (type !== 'iv') return allMedications;
    const ivMeds = allMedications.filter((med: any) => isParenteralOrInfusion(med));
    const otherMeds = allMedications.filter((med: any) => !isParenteralOrInfusion(med));
    return [...ivMeds, ...otherMeds];
  }, [allMedications, type]);

  return (
    <>
      <MedicationPicker
        medications={medicationsForMode}
        loading={medsLoading}
        selectedId={selectedMed?._id}
        onSelect={(med) => setSelectedMed(med)}
        compact
        title={type === 'iv' ? 'IV / injection / infusion products' : 'CAF / local medication catalog'}
      />

      {selectedMed && (
        <div className="p-2 bg-muted rounded text-sm">
          {selectedMed.name}
          {selectedMed.strength ? ` (${selectedMed.strength})` : ''}
          <span className="ml-2 text-muted-foreground">
            Stock: {getMedicationStock(selectedMed)} {getMedicationBaseUnit(selectedMed)} | Le {getMedicationPrice(selectedMed).toLocaleString()}/{getMedicationBaseUnit(selectedMed)}
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div>
          <Label className="text-xs">Strength/Dose</Label>
          <Input
            className="mt-1"
            value={strengthPerDose}
            onChange={(e) => setStrengthPerDose(e.target.value)}
            placeholder="e.g. 1 vial"
          />
        </div>
        <div>
          <Label className="text-xs">Doses/Day</Label>
          <Input
            type="number"
            className="mt-1"
            value={dosesPerDay}
            onChange={(e) => setDosesPerDay(Math.max(1, Number(e.target.value)))}
            min={1}
          />
        </div>
        <div>
          <Label className="text-xs">Duration (days)</Label>
          <Input
            type="number"
            className="mt-1"
            value={durationDays}
            onChange={(e) => setDurationDays(Math.max(1, Number(e.target.value)))}
            min={1}
          />
        </div>
        <div>
          <Label className="text-xs">Qty to dispense</Label>
          <div className="mt-1 flex items-center gap-1">
            <Input
              type="number"
              className="h-9"
              value={quantity}
              onChange={(e) => {
                const raw = Number(e.target.value);
                // CAF catalogue units are whole containers; the API rejects fractions.
                const next = wholeCatalogueUnits ? Math.floor(raw) : raw;
                setQuantity(Math.max(1, next || 1));
              }}
              min={1}
              step={1}
            />
            <span className="whitespace-nowrap text-xs text-muted-foreground">
              {selectedMed ? getMedicationBaseUnit(selectedMed) : 'unit'}
            </span>
          </div>
        </div>
      </div>

      {type === 'drug' && (
        <div>
          <Label className="text-xs">Route</Label>
          <Select value={route} onValueChange={setRoute}>
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ROUTE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="text-xs text-muted-foreground">
        {(() => {
          const estimate = estimateMedicationDispense({ strengthPerDose, dosesPerDay, durationDays, quantity }, selectedMed || undefined);
          return (
            <>
              Dispense: {quantity} {selectedMed ? getMedicationBaseUnit(selectedMed) : 'units'}; estimate:{' '}
              {estimate.sellQuantity} {estimate.sellUnitLabel} = Le {estimate.lineTotal.toLocaleString()}
            </>
          );
        })()}
      </div>

      <Button onClick={onAdd} size="sm">
        <Plus className="h-4 w-4 mr-1" /> Add {type === 'iv' ? 'IV' : 'Drug'}
      </Button>
    </>
  );
}