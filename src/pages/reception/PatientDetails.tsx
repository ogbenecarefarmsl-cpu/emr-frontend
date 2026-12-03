import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { usePatient, usePatientResults, useUpdatePatient, usePatientWallet, useWalletTransactions, useDepositWallet, useWithdrawWallet } from '@/hooks/usePatients';
import { useOrders } from '@/hooks/useOrders';
import { useInsuranceLookup } from '@/hooks/useInsurance';
import { paymentsAPI } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel } from '@/components/dashboard/DashboardKit';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import {
  ArrowLeft, Edit, Eye, Loader2, Save, X, Wallet, ArrowDownToLine, ArrowUpFromLine,
  Clock, User, FileText, FlaskConical, ShoppingCart, Calendar, AlertTriangle, Phone, Mail, MapPin, Hash, CreditCard
} from 'lucide-react';
import { PatientNotesPanel } from '@/components/patients/PatientNotesPanel';
import { InsuranceStatusBadge } from '@/components/insurance/InsuranceStatusBadge';
import { getPatientAgeDisplay, getPatientFullName } from '@/utils/orderHelpers';

type AgeUnit = 'years' | 'months' | 'weeks' | 'days';

interface InsuranceFormState {
  programCode: string;
  subEntityCode: string;
  memberNumber: string;
  memberName: string;
  responsiblePerson: string;
  responsiblePhone: string;
  responsibleAddress: string;
}

interface FormState {
  firstName: string;
  lastName: string;
  ageValue: string;
  ageUnit: AgeUnit;
  gender: 'M' | 'F' | 'O';
  phone: string;
  email: string;
  address: string;
  isInsurancePatient: boolean;
  insurance: InsuranceFormState;
}

interface NormalizedPatient {
  id: string;
  patientId: string;
  mrn?: string;
  firstName: string;
  lastName: string;
  age: number;
  ageValue: number;
  ageUnit: AgeUnit;
  gender: 'M' | 'F' | 'O';
  phone?: string;
  email?: string;
  address?: string;
  createdAt?: string;
  allergies?: string[];
  bloodType?: string;
  insurance?: InsuranceFormState;
}

const convertAgeToYears = (ageValue: number, ageUnit: AgeUnit): number => {
  switch (ageUnit) {
    case 'months': return Number((ageValue / 12).toFixed(2));
    case 'weeks': return Number((ageValue / 52.1429).toFixed(2));
    case 'days': return Number((ageValue / 365.25).toFixed(2));
    default: return ageValue;
  }
};

const getField = <T,>(record: any, keys: string[], fallback: T): T => {
  for (const key of keys) {
    const value = record?.[key];
    if (value !== undefined && value !== null) return value as T;
  }
  return fallback;
};

const emptyInsurance = (): InsuranceFormState => ({
  programCode: '',
  subEntityCode: '',
  memberNumber: '',
  memberName: '',
  responsiblePerson: '',
  responsiblePhone: '',
  responsibleAddress: '',
});

const normalizePatient = (patient: any): NormalizedPatient => {
  const age = Number(getField<number | string>(patient, ['age'], 0));
  const ageValue = Number(getField<number | string>(patient, ['ageValue', 'age_value'], age));
  const ageUnit = getField<AgeUnit>(patient, ['ageUnit', 'age_unit'], 'years');
  const insuranceRaw = getField<any>(patient, ['insurance'], undefined);
  return {
    id: getField<string>(patient, ['id', '_id'], ''),
    patientId: getField<string>(patient, ['patientId', 'patient_id'], '-'),
    mrn: getField<string | undefined>(patient, ['mrn'], undefined),
    firstName: getField<string>(patient, ['firstName', 'first_name'], ''),
    lastName: getField<string>(patient, ['lastName', 'last_name'], ''),
    age,
    ageValue: Number.isFinite(ageValue) ? ageValue : age,
    ageUnit,
    gender: getField<'M' | 'F' | 'O'>(patient, ['gender'], 'O'),
    phone: getField<string | undefined>(patient, ['phone'], undefined),
    email: getField<string | undefined>(patient, ['email'], undefined),
    address: getField<string | undefined>(patient, ['address'], undefined),
    createdAt: getField<string | undefined>(patient, ['createdAt', 'created_at'], undefined),
    allergies: getField<string[] | undefined>(patient, ['allergies'], undefined),
    bloodType: getField<string | undefined>(patient, ['bloodType', 'blood_type'], undefined),
    insurance: insuranceRaw ? {
      programCode: insuranceRaw.programCode || '',
      subEntityCode: insuranceRaw.subEntityCode || '',
      memberNumber: insuranceRaw.memberNumber || '',
      memberName: insuranceRaw.memberName || '',
      responsiblePerson: insuranceRaw.responsiblePerson || '',
      responsiblePhone: insuranceRaw.responsiblePhone || '',
      responsibleAddress: insuranceRaw.responsibleAddress || '',
    } : undefined,
  };
};

const resolveOrderPatientId = (order: any): string | undefined => {
  const candidates = [
    typeof order?.patientId === 'string' ? order.patientId : undefined,
    typeof order?.patientId === 'object' ? order.patientId?.id || order.patientId?._id : undefined,
    order?.patient?.id, order?.patient?._id, order?.patients?.id, order?.patients?._id, order?.patient_id,
  ];
  return candidates.find((c) => typeof c === 'string');
};

const getOrderId = (order: any): string | undefined => order?.id || order?._id;
const getOrderNumber = (order: any): string => order?.orderNumber || order?.order_number || '-';
const getOrderDate = (order: any): string | undefined => order?.createdAt || order?.created_at;
const getResultDate = (result: any): string | undefined => result?.resultedAt || result?.createdAt;

const formatDateSafe = (value?: string): string => {
  if (!value) return '-';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '-' : format(parsed, 'MMM dd, yyyy');
};

const formatDateTimeSafe = (value?: string): string => {
  if (!value) return '-';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '-' : format(parsed, 'MMM dd, yyyy HH:mm');
};

const flagLabel = (flag?: string): string => (!flag ? 'normal' : flag.replace(/_/g, ' '));

const getInitials = (firstName: string, lastName: string): string => {
  return `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase() || '?';
};

const statusVariant = (status: string): 'neutral' | 'success' | 'warning' | 'critical' | 'info' => {
  switch (status) {
    case 'completed': return 'success';
    case 'paid': return 'success';
    case 'cancelled': return 'critical';
    case 'awaiting_payment': return 'warning';
    case 'pending_collection':
    case 'collected':
    case 'processing': return 'info';
    default: return 'neutral';
  }
};

export default function PatientDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { profile, primaryRole } = useAuth();
  const currentRole = primaryRole === 'admin' ? 'admin' : primaryRole === 'lab_tech' ? 'lab_tech' : 'receptionist';
  const canEditPatient = currentRole === 'admin' || currentRole === 'receptionist';

  const { data: patient, isLoading } = usePatient(id || '');
  const { data: orders } = useOrders('all');
  const { data: patientResults, isLoading: isLoadingResults } = usePatientResults(id || '');
  const { data: wallet } = usePatientWallet(id || '');
  const { data: insuranceLookup = [] } = useInsuranceLookup();
  const updatePatient = useUpdatePatient();

  const { data: patientPayments = [], isLoading: isLoadingPayments } = useQuery({
    queryKey: ['payments', 'patient', id],
    queryFn: () => paymentsAPI.findByPatient(id || ''),
    enabled: !!id,
    staleTime: 30_000,
  });

  const normalizedPatient = useMemo(() => {
    if (!patient) return null;
    return normalizePatient(patient);
  }, [patient]);

  const patientOrders = useMemo(() => {
    if (!id || !orders) return [];
    return orders.filter((order) => resolveOrderPatientId(order) === id);
  }, [id, orders]);

  const totalSpent = useMemo(() => {
    return patientOrders.reduce((sum, o) => sum + Number(o.total || o.totalAmount || 0), 0);
  }, [patientOrders]);

  const lastOrderDate = useMemo(() => {
    if (patientOrders.length === 0) return null;
    const sorted = [...patientOrders].sort((a, b) => {
      const da = new Date(getOrderDate(a) || 0).getTime();
      const db = new Date(getOrderDate(b) || 0).getTime();
      return db - da;
    });
    return getOrderDate(sorted[0]);
  }, [patientOrders]);

  const groupedResultsByDate = useMemo(() => {
    const map = new Map<string, typeof patientResults>();
    for (const result of patientResults || []) {
      const rawDate = getResultDate(result);
      const date = rawDate ? new Date(rawDate) : null;
      const key = date && !Number.isNaN(date.getTime()) ? format(date, 'yyyy-MM-dd') : 'unknown';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(result);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => (a === 'unknown' ? 1 : b === 'unknown' ? -1 : b.localeCompare(a)))
      .map(([dateKey, results]) => ({
        dateKey,
        displayDate: dateKey === 'unknown' ? 'Unknown date' : format(new Date(`${dateKey}T00:00:00`), 'EEEE, MMM dd, yyyy'),
        results: [...results].sort((a, b) => new Date(getResultDate(b) || 0).getTime() - new Date(getResultDate(a) || 0).getTime()),
      }));
  }, [patientResults]);

  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState<FormState>({
    firstName: '', lastName: '', ageValue: '', ageUnit: 'years', gender: 'M', phone: '', email: '', address: '',
    isInsurancePatient: false, insurance: emptyInsurance(),
  });

  const handleEdit = () => {
    if (!normalizedPatient) return;
    const hasIns = !!normalizedPatient.insurance?.programCode;
    setFormData({
      firstName: normalizedPatient.firstName, lastName: normalizedPatient.lastName,
      ageValue: String(normalizedPatient.ageValue || normalizedPatient.age || ''),
      ageUnit: normalizedPatient.ageUnit, gender: normalizedPatient.gender,
      phone: normalizedPatient.phone || '', email: normalizedPatient.email || '', address: normalizedPatient.address || '',
      isInsurancePatient: hasIns,
      insurance: hasIns ? { ...emptyInsurance(), ...normalizedPatient.insurance } : emptyInsurance(),
    });
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (!id) return;
    if (!formData.firstName.trim() || !formData.lastName.trim() || !formData.ageValue.trim()) {
      toast.error('First name, last name, and age are required'); return;
    }
    if (formData.isInsurancePatient && !formData.insurance.programCode) {
      toast.error('Select an insurance program or uncheck insurance patient'); return;
    }
    const ageValueNumber = Number(formData.ageValue);
    if (Number.isNaN(ageValueNumber) || ageValueNumber < 0) {
      toast.error('Please enter a valid age value'); return;
    }
    try {
      const insurancePayload = formData.isInsurancePatient && formData.insurance.programCode
        ? {
            programCode: formData.insurance.programCode || undefined,
            subEntityCode: formData.insurance.subEntityCode || undefined,
            memberNumber: formData.insurance.memberNumber || undefined,
            memberName: formData.insurance.memberName || undefined,
            responsiblePerson: formData.insurance.responsiblePerson || undefined,
            responsiblePhone: formData.insurance.responsiblePhone || undefined,
            responsibleAddress: formData.insurance.responsibleAddress || undefined,
          }
        : null;
      await updatePatient.mutateAsync({
        id, updates: {
          firstName: formData.firstName.trim(), lastName: formData.lastName.trim(),
          age: convertAgeToYears(ageValueNumber, formData.ageUnit), ageValue: ageValueNumber,
          ageUnit: formData.ageUnit, gender: formData.gender,
          phone: formData.phone.trim() || undefined, email: formData.email.trim() || undefined,
          address: formData.address.trim() || undefined,
          insurance: insurancePayload as any,
        },
      });
      toast.success('Patient details updated');
      setIsEditing(false);
    } catch { toast.error('Failed to update patient details'); }
  };

  const getReportPath = (orderId: string) =>
    currentRole === 'lab_tech' ? `/lab/reports/${orderId}` : `/reception/reports/${orderId}`;

  const openOrderReport = (orderId?: string) => {
    if (!orderId) { toast.error('No report found for this entry'); return; }
    navigate(getReportPath(orderId));
  };

  const goBackPath = currentRole === 'lab_tech' ? '/lab/patients' : currentRole === 'admin' ? '/admin/patients' : '/reception/patients';

  if (isLoading) {
    return (
      <RoleLayout title="Patient details" subtitle="Loading…" role={currentRole} userName={profile?.fullName}>
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-lg" />
          <Skeleton className="h-10 w-full max-w-md" />
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </div>
      </RoleLayout>
    );
  }

  if (!normalizedPatient) {
    return (
      <RoleLayout title="Patient not found" subtitle="" role={currentRole} userName={profile?.fullName}>
        <section className="rounded-lg border bg-card">
          <EmptyState
            icon={User}
            title="Patient not found"
            description="The record may have been removed, or the link is wrong. Search the patient list instead."
            action={
              <Button variant="outline" className="h-10" onClick={() => navigate(goBackPath)}>
                <ArrowLeft className="mr-2 h-4 w-4" aria-hidden />Back to patients
              </Button>
            }
          />
        </section>
      </RoleLayout>
    );
  }

  const initials = getInitials(normalizedPatient.firstName, normalizedPatient.lastName);
  const fullName = getPatientFullName(normalizedPatient as any);

  return (
    <RoleLayout title={fullName} subtitle={normalizedPatient.patientId} role={currentRole} userName={profile?.fullName}>
      <div className="space-y-4">
      {/* Back button */}
      <Button variant="ghost" className="-ml-2 h-10 text-muted-foreground" onClick={() => navigate(goBackPath)}>
        <ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden />Back to patients
      </Button>

      {/* Patient header */}
      <section className="overflow-hidden rounded-lg border bg-card">
        <div className="px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {/* Avatar */}
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-muted">
              <span className="text-lg font-semibold text-muted-foreground">{initials}</span>
            </div>
            {/* Info */}
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">{fullName}</h2>
                <Badge variant="neutral" className="font-mono">{normalizedPatient.patientId}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span className="flex items-center gap-1">
                  <User className="h-3.5 w-3.5" aria-hidden />
                  {normalizedPatient.gender === 'M' ? 'Male' : normalizedPatient.gender === 'F' ? 'Female' : 'Other'}
                </span>
                <span>{getPatientAgeDisplay(normalizedPatient as any)}</span>
                {normalizedPatient.phone && (
                  <span className="flex items-center gap-1 tabular-nums"><Phone className="h-3.5 w-3.5" aria-hidden />{normalizedPatient.phone}</span>
                )}
                {normalizedPatient.email && (
                  <span className="flex min-w-0 items-center gap-1 break-all"><Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />{normalizedPatient.email}</span>
                )}
              </div>
              {/* Badges */}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {normalizedPatient.bloodType && (
                  <Badge variant="neutral" className="gap-1">
                    Blood type {normalizedPatient.bloodType}
                  </Badge>
                )}
                {normalizedPatient.allergies && normalizedPatient.allergies.length > 0 && (
                  <Badge variant="critical" className="gap-1">
                    <AlertTriangle className="h-3 w-3" aria-hidden />Allergies: {normalizedPatient.allergies.join(', ')}
                  </Badge>
                )}
                {normalizedPatient.mrn && (
                  <Badge variant="neutral" className="gap-1">
                    <Hash className="h-3 w-3" aria-hidden />MRN: {normalizedPatient.mrn}
                  </Badge>
                )}
                {normalizedPatient.address && (
                  <Badge variant="neutral" className="gap-1">
                    <MapPin className="h-3 w-3" aria-hidden />{normalizedPatient.address}
                  </Badge>
                )}
                <InsuranceStatusBadge
                  insurance={normalizedPatient.insurance}
                  compact
                  className="text-xs"
                />
              </div>
            </div>
            {/* Edit button */}
            {canEditPatient && !isEditing && (
              <Button variant="outline" onClick={handleEdit} className="h-10 shrink-0">
                <Edit className="mr-1.5 h-4 w-4" aria-hidden />Edit
              </Button>
            )}
            {canEditPatient && isEditing && (
              <div className="flex shrink-0 gap-2">
                <Button variant="outline" className="h-10" onClick={() => setIsEditing(false)}>
                  <X className="mr-1.5 h-4 w-4" aria-hidden />Cancel
                </Button>
                <Button className="h-10" onClick={handleSave} disabled={updatePatient.isPending}>
                  {updatePatient.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
                  <Save className="mr-1.5 h-4 w-4" aria-hidden />Save
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Quick stats */}
        <dl className="grid grid-cols-2 border-t md:grid-cols-4">
          {[
            { label: 'Total orders', value: patientOrders.length, icon: ShoppingCart },
            { label: 'Total spent', value: `Le ${totalSpent.toLocaleString()}`, icon: Wallet },
            { label: 'Wallet balance', value: `Le ${Number(wallet?.balance || 0).toLocaleString()}`, icon: Wallet },
            { label: 'Last visit', value: lastOrderDate ? formatDateSafe(lastOrderDate) : 'Never', icon: Calendar },
          ].map((stat, i) => (
            <div key={stat.label} className={`px-4 py-3 sm:px-5 ${i % 2 === 0 ? 'border-r' : ''} ${i < 2 ? 'border-b md:border-b-0' : ''} ${i === 1 ? 'md:border-r' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-muted-foreground">{stat.label}</dt>
                  <dd className="mt-0.5 truncate text-base font-semibold tabular-nums">{stat.value}</dd>
                </div>
                <stat.icon className="h-4 w-4 shrink-0 text-muted-foreground/70" aria-hidden />
              </div>
            </div>
          ))}
        </dl>
      </section>

      {/* Edit Form (inline) */}
      {isEditing && (
        <Panel title="Edit patient information" className="border-primary/40">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>First name</Label>
                <Input value={formData.firstName} onChange={(e) => setFormData(prev => ({ ...prev, firstName: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Last name</Label>
                <Input value={formData.lastName} onChange={(e) => setFormData(prev => ({ ...prev, lastName: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Age</Label>
                <Input type="number" min="0" value={formData.ageValue} onChange={(e) => setFormData(prev => ({ ...prev, ageValue: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Age unit</Label>
                <Select value={formData.ageUnit} onValueChange={(v) => setFormData(prev => ({ ...prev, ageUnit: v as AgeUnit }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="years">Years</SelectItem>
                    <SelectItem value="months">Months</SelectItem>
                    <SelectItem value="weeks">Weeks</SelectItem>
                    <SelectItem value="days">Days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Gender</Label>
                <Select value={formData.gender} onValueChange={(v) => setFormData(prev => ({ ...prev, gender: v as 'M' | 'F' | 'O' }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="M">Male</SelectItem>
                    <SelectItem value="F">Female</SelectItem>
                    <SelectItem value="O">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input value={formData.phone} onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input type="email" value={formData.email} onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))} />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label>Address</Label>
                <Input value={formData.address} onChange={(e) => setFormData(prev => ({ ...prev, address: e.target.value }))} />
              </div>

              <div className="mt-1 space-y-3 border-t pt-4 md:col-span-2">
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="editIsInsurance"
                    checked={formData.isInsurancePatient}
                    onCheckedChange={(checked) => setFormData(prev => ({
                      ...prev,
                      isInsurancePatient: !!checked,
                      insurance: checked ? prev.insurance : emptyInsurance(),
                    }))}
                  />
                  <div>
                    <Label htmlFor="editIsInsurance" className="cursor-pointer text-sm font-medium">Insurance patient</Label>
                    <p className="text-xs text-muted-foreground">Update program, member number, and responsible party.</p>
                  </div>
                </div>

                {formData.isInsurancePatient && (
                  <div className="grid grid-cols-1 gap-3 rounded-md border p-3 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Program</Label>
                      <Select
                        value={formData.insurance.programCode}
                        onValueChange={(v) => setFormData(prev => ({
                          ...prev,
                          insurance: { ...prev.insurance, programCode: v, subEntityCode: '' },
                        }))}
                      >
                        <SelectTrigger><SelectValue placeholder="Select program" /></SelectTrigger>
                        <SelectContent>
                          {insuranceLookup.map((prog: any) => (
                            <SelectItem key={prog.code} value={prog.code}>{prog.name || prog.code}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Sub-entity</Label>
                      <Select
                        value={formData.insurance.subEntityCode || undefined}
                        onValueChange={(v) => setFormData(prev => ({
                          ...prev,
                          insurance: { ...prev.insurance, subEntityCode: v },
                        }))}
                        disabled={!formData.insurance.programCode}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder={formData.insurance.programCode ? 'Select sub-entity' : 'Select program first'} />
                        </SelectTrigger>
                        <SelectContent>
                          {(insuranceLookup.find((p: any) => p.code === formData.insurance.programCode)?.subEntities || []).map((sub: any) => (
                            <SelectItem key={sub.code} value={sub.code}>{sub.name || sub.code}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Member number</Label>
                      <Input
                        value={formData.insurance.memberNumber}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          insurance: { ...prev.insurance, memberNumber: e.target.value },
                        }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Member name</Label>
                      <Input
                        value={formData.insurance.memberName}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          insurance: { ...prev.insurance, memberName: e.target.value },
                        }))}
                        placeholder="Name on insurance card"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Responsible person</Label>
                      <Input
                        value={formData.insurance.responsiblePerson}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          insurance: { ...prev.insurance, responsiblePerson: e.target.value },
                        }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Responsible phone</Label>
                      <Input
                        value={formData.insurance.responsiblePhone}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          insurance: { ...prev.insurance, responsiblePhone: e.target.value },
                        }))}
                      />
                    </div>
                    <div className="space-y-1.5 md:col-span-2">
                      <Label>Responsible address</Label>
                      <Input
                        value={formData.insurance.responsibleAddress}
                        onChange={(e) => setFormData(prev => ({
                          ...prev,
                          insurance: { ...prev.insurance, responsibleAddress: e.target.value },
                        }))}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
        </Panel>
      )}

      {/* Tabs */}
      <Tabs defaultValue="orders" className="w-full">
        <div className="overflow-x-auto border-b">
        <TabsList className="mb-0 h-auto min-w-max rounded-none bg-transparent p-0">
          <TabsTrigger value="orders" className="h-10 rounded-none border-b-2 border-transparent px-4 data-[state=active]:border-primary data-[state=active]:shadow-none">
            Orders <Badge variant="neutral" className="ml-1.5 tabular-nums">{patientOrders.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="history" className="h-10 rounded-none border-b-2 border-transparent px-4 data-[state=active]:border-primary data-[state=active]:shadow-none">
            Results <Badge variant="neutral" className="ml-1.5 tabular-nums">{patientResults?.length || 0}</Badge>
          </TabsTrigger>
          <TabsTrigger value="wallet" className="h-10 rounded-none border-b-2 border-transparent px-4 data-[state=active]:border-primary data-[state=active]:shadow-none">
            Wallet
          </TabsTrigger>
          <TabsTrigger value="notes" className="h-10 rounded-none border-b-2 border-transparent px-4 data-[state=active]:border-primary data-[state=active]:shadow-none">
            Notes
          </TabsTrigger>
          <TabsTrigger value="billing" className="h-10 rounded-none border-b-2 border-transparent px-4 data-[state=active]:border-primary data-[state=active]:shadow-none">
            Billing <Badge variant="neutral" className="ml-1.5 tabular-nums">{patientPayments.length}</Badge>
          </TabsTrigger>
        </TabsList>
        </div>

        {/* Orders Tab */}
        <TabsContent value="orders" className="mt-4">
          {patientOrders.length === 0 ? (
            <section className="rounded-lg border bg-card">
              <EmptyState icon={ShoppingCart} title="No orders yet" description="Orders show up here once a doctor or nurse creates them." />
            </section>
          ) : (
            <div className="divide-y rounded-lg border bg-card">
              {patientOrders.map((order) => {
                const orderId = getOrderId(order);
                const orderTests = order.tests || order.order_tests || [];
                const status = String(order.status || '-');
                return (
                  <div key={orderId || getOrderNumber(order)} className="p-4 hover:bg-muted/40">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium">{getOrderNumber(order)}</p>
                          <Badge variant={statusVariant(status)} className="capitalize">
                            {status.replace(/_/g, ' ')}
                          </Badge>
                          <Badge variant="neutral" className="capitalize">
                            {order.orderType || order.order_type || 'lab'}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground tabular-nums">{formatDateSafe(getOrderDate(order))}</p>
                        {orderTests.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {orderTests.slice(0, 6).map((t: any, i: number) => (
                              <Badge key={i} variant="neutral" className="font-normal">
                                {t.testName || t.test_name || t.testCode || t.test_code}
                              </Badge>
                            ))}
                            {orderTests.length > 6 && (
                              <Badge variant="neutral">+{orderTests.length - 6} more</Badge>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                        <p className="text-sm font-semibold tabular-nums">Le {Number(order.total || order.totalAmount || 0).toLocaleString()}</p>
                        <Button variant="outline" size="sm" className="h-10" onClick={() => openOrderReport(orderId)}>
                          <Eye className="mr-1 h-4 w-4" aria-hidden />Report
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* Result History Tab */}
        <TabsContent value="history" className="mt-4">
          {isLoadingResults ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}
            </div>
          ) : groupedResultsByDate.length === 0 ? (
            <section className="rounded-lg border bg-card">
              <EmptyState icon={FlaskConical} title="No results yet" description="Test results show up here once the lab releases them." />
            </section>
          ) : (
            <Accordion type="multiple" className="space-y-2">
              {groupedResultsByDate.map((group) => (
                <AccordionItem key={group.dateKey} value={group.dateKey} className="overflow-hidden rounded-lg border bg-card">
                  <AccordionTrigger className="px-4 py-3 hover:no-underline sm:px-5">
                    <div className="flex w-full items-center justify-between pr-2">
                      <div className="text-left">
                        <p className="text-sm font-semibold tabular-nums">{group.displayDate}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">{group.results.length} result(s)</p>
                      </div>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="px-4 pb-4 sm:px-5">
                    <div className="overflow-x-auto rounded-lg border">
                      <table className="w-full min-w-[560px] text-sm">
                        <thead className="bg-muted/50">
                          <tr>
                            <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Time</th>
                            <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Test</th>
                            <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Result</th>
                            <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Flag</th>
                            <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground">Order</th>
                            <th className="px-3 py-2 text-left text-xs font-medium text-muted-foreground"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {group.results.map((result: any, index: number) => (
                            <tr key={result.id || `${result.testCode}-${index}`} className="hover:bg-muted/30">
                              <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground tabular-nums">{formatDateTimeSafe(getResultDate(result))}</td>
                              <td className="px-3 py-2">
                                <p className="font-medium">{result.testName || result.testCode || '-'}</p>
                              </td>
                              <td className="px-3 py-2">
                                <span className="font-semibold tabular-nums">{result.value}</span>
                                {result.unit && <span className="ml-1 text-xs text-muted-foreground">{result.unit}</span>}
                              </td>
                              <td className="px-3 py-2">
                                <Badge variant={result.flag && result.flag !== 'normal' ? 'critical' : 'neutral'} className="capitalize">
                                  {flagLabel(result.flag)}
                                </Badge>
                              </td>
                              <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{result.orderNumber || '-'}</td>
                              <td className="px-3 py-2">
                                <Button variant="ghost" size="sm" onClick={() => openOrderReport(result.orderId)} disabled={!result.orderId}>
                                  <Eye className="mr-1 h-4 w-4" aria-hidden />View
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </TabsContent>

        {/* Wallet Tab */}
        <TabsContent value="wallet" className="mt-4">
          <WalletPanel patientId={id || ''} />
        </TabsContent>

        {/* Notes Tab */}
        <TabsContent value="notes" className="mt-4">
          <div className="rounded-lg border bg-card p-4">
            <PatientNotesPanel patientId={id || ''} />
          </div>
        </TabsContent>

        {/* Billing Tab */}
        <TabsContent value="billing" className="mt-4">
          <Panel title="Payments" count={isLoadingPayments ? undefined : patientPayments.length} flush>
              {isLoadingPayments ? (
                <div className="space-y-2 p-4">
                  {[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}
                </div>
              ) : patientPayments.length === 0 ? (
                <EmptyState icon={CreditCard} title="No payment records yet" description="Payments made by this patient show up here." />
              ) : (
                <div>
                  {patientPayments.map((payment: any) => (
                    <div key={payment._id} className="flex items-start justify-between gap-3 border-b px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="neutral" className="capitalize">
                            {payment.paymentMethod?.replace(/_/g, ' ')}
                          </Badge>
                          <Badge variant="neutral" className="capitalize">
                            {payment.paymentType}
                          </Badge>
                          {payment.orderId && (
                            <span className="text-xs text-muted-foreground">Order: {payment.orderId.orderNumber || '-'}</span>
                          )}
                          {payment.treatmentPlanId && (
                            <span className="text-xs text-muted-foreground">Plan: {payment.treatmentPlanId.planNumber || '-'}</span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground tabular-nums">{formatDateTimeSafe(payment.createdAt)}</p>
                        {payment.notes && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{payment.notes}</p>
                        )}
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-semibold tabular-nums">Le {payment.amount.toLocaleString()}</p>
                        {payment.receivedBy && (
                          <p className="text-xs text-muted-foreground">by {payment.receivedBy.fullName || '-'}</p>
                        )}
                      </div>
                    </div>
                  ))}
                  <div className="flex justify-between px-4 py-3 text-sm font-semibold tabular-nums">
                    <span>Total payments</span>
                    <span>Le {patientPayments.reduce((sum: number, p: any) => sum + (p.amount || 0), 0).toLocaleString()}</span>
                  </div>
                </div>
              )}
          </Panel>
        </TabsContent>
      </Tabs>
      </div>
    </RoleLayout>
  );
}

function WalletPanel({ patientId }: { patientId: string }) {
  const { data: wallet, isLoading: walletLoading } = usePatientWallet(patientId);
  const { data: txData, isLoading: txLoading } = useWalletTransactions(patientId);
  const deposit = useDepositWallet();
  const withdraw = useWithdrawWallet();
  const [depositOpen, setDepositOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [depositMethod, setDepositMethod] = useState('cash');

  const handleDeposit = async () => {
    const num = Number(amount);
    if (!num || num <= 0) { toast.error('Enter a valid positive amount'); return; }
    const result = await deposit.mutateAsync({ id: patientId, amount: num, notes: notes || undefined, paymentMethod: depositMethod });
    const applied = Number(result?.autoAppliedAmount || 0);
    toast.success(
      applied > 0
        ? `Le ${num.toLocaleString()} deposited; Le ${applied.toLocaleString()} auto-applied to outstanding bills`
        : `Le ${num.toLocaleString()} deposited`,
    );
    setDepositOpen(false); setAmount(''); setNotes(''); setDepositMethod('cash');
  };

  const handleWithdraw = async () => {
    const num = Number(amount);
    if (!num || num <= 0) { toast.error('Enter a valid positive amount'); return; }
    if (wallet && num > (wallet.balance || 0)) { toast.error('Insufficient balance'); return; }
    await withdraw.mutateAsync({ id: patientId, amount: num, notes: notes || undefined });
    toast.success(`Le ${num.toLocaleString()} withdrawn`);
    setWithdrawOpen(false); setAmount(''); setNotes('');
  };

  if (walletLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full rounded-lg" />
        <Skeleton className="h-40 w-full rounded-lg" />
      </div>
    );
  }

  const transactions = txData?.data || txData || [];
  const txTotal = txData?.total || (Array.isArray(transactions) ? transactions.length : 0);

  return (
    <div className="space-y-4">
      {/* Balance Card */}
      <div className="rounded-lg border bg-card p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <Wallet className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            <div>
              <p className="text-sm font-medium text-muted-foreground">Wallet balance</p>
              <p className="text-2xl font-semibold tabular-nums">Le {(wallet?.balance || 0).toLocaleString()}</p>
              {wallet?.lastUpdated && (
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">Updated {format(new Date(wallet.lastUpdated), 'MMM dd, yyyy HH:mm')}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Dialog open={depositOpen} onOpenChange={setDepositOpen}>
              <DialogTrigger asChild>
                <Button className="h-10"><ArrowDownToLine className="mr-2 h-4 w-4" aria-hidden />Deposit</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Deposit to wallet</DialogTitle></DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label>Amount (Le)</Label>
                    <Input type="number" min="1" value={amount} onChange={e => setAmount(e.target.value)} placeholder="Enter amount" />
                  </div>
                  <div>
                    <Label>Payment method</Label>
                    <Select value={depositMethod} onValueChange={setDepositMethod}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="orange_money">Orange money</SelectItem>
                        <SelectItem value="afrimoney">Afrimoney</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Notes (optional)</Label>
                    <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. cash deposit at reception" />
                  </div>
                  <Button onClick={handleDeposit} className="h-10 w-full tabular-nums" disabled={deposit.isPending}>
                    {deposit.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    Deposit Le {Number(amount || 0).toLocaleString()}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" className="h-10"><ArrowUpFromLine className="mr-2 h-4 w-4" aria-hidden />Withdraw</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>Withdraw from wallet</DialogTitle></DialogHeader>
                <div className="space-y-4">
                  <div>
                    <Label>Amount (Le)</Label>
                    <Input type="number" min="1" value={amount} onChange={e => setAmount(e.target.value)} placeholder="Enter amount" />
                    {wallet && <p className="mt-1 text-xs text-muted-foreground tabular-nums">Available: Le {wallet.balance.toLocaleString()}</p>}
                  </div>
                  <div>
                    <Label>Reason (optional)</Label>
                    <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="e.g. payment refund" />
                  </div>
                  <Button onClick={handleWithdraw} className="h-10 w-full tabular-nums" variant="destructive" disabled={withdraw.isPending}>
                    {withdraw.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                    Withdraw Le {Number(amount || 0).toLocaleString()}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>

      {/* Transaction history */}
      <Panel title="Transaction history" icon={Clock} count={txTotal} flush>
        {txLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : !Array.isArray(transactions) || transactions.length === 0 ? (
          <EmptyState icon={Wallet} title="No transactions yet" description="Deposits, withdrawals and wallet payments show up here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table min-w-[720px]">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th className="!text-right">Amount</th>
                  <th className="!text-right">Balance</th>
                  <th>Method</th>
                  <th>Notes</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx: any) => (
                  <tr key={tx._id || tx.id}>
                    <td className="whitespace-nowrap text-xs tabular-nums">{format(new Date(tx.createdAt), 'MMM dd, HH:mm')}</td>
                    <td>
                      <Badge variant={
                        tx.type === 'deposit' || tx.type === 'refund' ? 'success' :
                        tx.type === 'withdrawal' || tx.type === 'payment' ? 'warning' : 'neutral'
                      } className="capitalize">{tx.type}</Badge>
                    </td>
                    <td className={`whitespace-nowrap text-right font-semibold tabular-nums ${tx.type === 'deposit' || tx.type === 'refund' ? 'text-success' : 'text-foreground'}`}>
                      {tx.type === 'deposit' || tx.type === 'refund' ? '+' : '-'}Le {Math.abs(tx.amount).toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap text-right text-xs tabular-nums">Le {tx.balanceAfter?.toLocaleString() || '-'}</td>
                    <td className="text-xs capitalize">{tx.paymentMethod?.replace(/_/g, ' ') || '-'}</td>
                    <td className="max-w-[160px] truncate text-xs text-muted-foreground">{tx.notes || '-'}</td>
                    <td className="text-xs">{tx.performedBy?.fullName || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
