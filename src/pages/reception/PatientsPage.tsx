import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { usePatientPage, useCreatePatient, useDeletePatient } from '@/hooks/usePatients';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { LoadError } from '@/components/dashboard/LoadError';
import { apiErrorMessage } from '@/lib/apiError';
import { ChevronLeft, ChevronRight, Search, Plus, Eye, ClipboardList, Loader2, Trash2, User } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { format } from 'date-fns';
import { getPatientAgeDisplay, getPatientFullName } from '@/utils/orderHelpers';

type AgeUnit = 'years' | 'months' | 'weeks' | 'days';

const convertAgeToYears = (ageValue: number, ageUnit: AgeUnit): number => {
  switch (ageUnit) {
    case 'months':
      return Number((ageValue / 12).toFixed(2));
    case 'weeks':
      return Number((ageValue / 52.1429).toFixed(2));
    case 'days':
      return Number((ageValue / 365.25).toFixed(2));
    case 'years':
    default:
      return ageValue;
  }
};

const formatAgeDisplay = (patient: { age: number; ageValue?: number; ageUnit?: AgeUnit }) => {
  return getPatientAgeDisplay(patient);
};

const PAGE_SIZE = 50;

export default function PatientsPage() {
  const { profile, primaryRole } = useAuth();
  const currentRole = primaryRole === 'admin' ? 'admin' : primaryRole === 'lab_tech' ? 'lab_tech' : 'receptionist';
  const navigate = useNavigate();
  const isAdmin = primaryRole === 'admin';
  
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  // Search on the server once typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(searchTerm.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const patientsQuery = usePatientPage(page, PAGE_SIZE, query);
  const { isLoading } = patientsQuery;
  const patients = patientsQuery.data?.patients;
  const total = patientsQuery.data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // Deleting the last patient on the last page would otherwise leave an empty page.
  useEffect(() => {
    if (patientsQuery.isSuccess && !patientsQuery.isPlaceholderData && page > lastPage) setPage(lastPage);
  }, [lastPage, page, patientsQuery.isPlaceholderData, patientsQuery.isSuccess]);

  const createPatient = useCreatePatient();
  const deletePatient = useDeletePatient();

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    age: '',
    ageUnit: 'years' as AgeUnit,
    gender: '' as 'M' | 'F' | 'O' | '',
    phone: '',
    email: '',
    address: '',
  });

  const handleCreatePatient = async () => {
    if (!formData.firstName || !formData.lastName || !formData.age || !formData.gender) {
      toast.error('Please fill in required fields');
      return;
    }

    const ageValue = Number(formData.age);
    if (isNaN(ageValue) || ageValue < 0) {
      toast.error('Please enter a valid age value');
      return;
    }

    const normalizedAge = convertAgeToYears(ageValue, formData.ageUnit);
    if (normalizedAge > 150) {
      toast.error('Age exceeds allowed limit (150 years)');
      return;
    }

    try {
      const result = await createPatient.mutateAsync({
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        age: normalizedAge,
        ageValue,
        ageUnit: formData.ageUnit,
        gender: formData.gender,
        phone: formData.phone.trim() || undefined,
        email: formData.email.trim() || undefined,
        address: formData.address.trim() || undefined,
      });

      toast.success(`Patient registered: ${result.patientId}`);
      setShowAddDialog(false);
      setFormData({
        firstName: '',
        lastName: '',
        age: '',
        ageUnit: 'years',
        gender: '',
        phone: '',
        email: '',
        address: '',
      });
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Failed to register patient'));
    }
  };

  const handleDeletePatient = async () => {
    if (!deleteConfirmId) return;
    try {
      await deletePatient.mutateAsync(deleteConfirmId);
      toast.success('Patient deleted');
      setDeleteConfirmId(null);
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Failed to delete patient'));
    }
  };

  const openPatient = (patientObjectId?: string) => {
    if (!patientObjectId) { toast.error('Patient record is missing ID'); return; }
    navigate(
      currentRole === 'lab_tech' ? `/lab/patients/${patientObjectId}`
      : currentRole === 'admin' ? `/admin/patients/${patientObjectId}`
      : `/reception/patients/${patientObjectId}`,
    );
  };

  const startVisit = (patientObjectId?: string) => {
    if (!patientObjectId) { toast.error('Patient record is missing ID'); return; }
    navigate(`/reception/visit-registration?patient=${patientObjectId}`);
  };

  return (
    <RoleLayout 
      title="Patients" 
      subtitle="Search and manage patient records"
      role={currentRole}
      userName={profile?.fullName}
    >
      <div className="space-y-4">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-0 flex-1 sm:max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              placeholder="Search by name, ID or phone"
              aria-label="Search patients"
              className="h-10 pl-10"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>
          <Button className="h-10" onClick={() => setShowAddDialog(true)}>
            <Plus className="mr-2 h-4 w-4" aria-hidden />
            Register patient
          </Button>
        </div>

        {/* Patients */}
        <section className="overflow-hidden rounded-lg border bg-card">
          {isLoading ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3, 4].map(i => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : patientsQuery.isError ? (
            <LoadError title="Could not load patients" error={patientsQuery.error} onRetry={() => patientsQuery.refetch()} />
          ) : !patients || patients.length === 0 ? (
            <EmptyState
              icon={User}
              title={query ? 'No patients match this search' : 'No patients registered yet'}
              description={query ? 'Check the spelling, or search by patient ID or phone.' : 'Register the first patient to get started.'}
              action={!query ? (
                <Button className="h-10" onClick={() => setShowAddDialog(true)}>
                  <Plus className="mr-2 h-4 w-4" aria-hidden />Register patient
                </Button>
              ) : undefined}
            />
          ) : (
            <>
              {/* Phone: stacked rows */}
              <div className="divide-y md:hidden">
                {patients.map(patient => {
                  const patientObjectId = patient.id;
                  return (
                    <div key={patientObjectId} className="space-y-2 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{getPatientFullName(patient)}</p>
                          <p className="text-xs text-muted-foreground">
                            <span className="font-mono">{patient.patientId}</span>
                            {' · '}{formatAgeDisplay(patient)}
                            {' · '}{patient.gender === 'M' ? 'Male' : patient.gender === 'F' ? 'Female' : 'Other'}
                          </p>
                          {patient.phone && <p className="text-xs text-muted-foreground tabular-nums">{patient.phone}</p>}
                        </div>
                        <span className="whitespace-nowrap text-sm font-semibold tabular-nums">
                          Le {Number(patient.walletBalance || 0).toLocaleString()}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" className="h-10 flex-1" onClick={() => openPatient(patientObjectId)}>
                          <Eye className="mr-1 h-4 w-4" aria-hidden />View
                        </Button>
                        <Button variant="outline" className="h-10 flex-1" onClick={() => startVisit(patientObjectId)}>
                          <ClipboardList className="mr-1 h-4 w-4" aria-hidden />Visit
                        </Button>
                        {isAdmin && (
                          <Button
                            variant="ghost"
                            className="h-10 text-critical hover:bg-critical/10 hover:text-critical"
                            aria-label={`Delete ${getPatientFullName(patient)}`}
                            onClick={() => {
                              setDeleteConfirmId(patient.id);
                              setDeleteConfirmName(getPatientFullName(patient));
                            }}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Wide screens: table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Patient ID</th>
                      <th>Name</th>
                      <th>Age</th>
                      <th>Sex</th>
                      <th>Phone</th>
                      <th className="!text-right">Wallet</th>
                      <th>Registered</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {patients.map(patient => {
                      const initials = `${(patient.firstName?.[0] || '').toUpperCase()}${(patient.lastName?.[0] || '').toUpperCase()}` || '?';
                      const patientObjectId = patient.id;
                      return (
                      <tr key={patientObjectId}>
                        <td className="font-mono text-sm">{patient.patientId}</td>
                        <td>
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                              <span className="text-xs font-semibold text-muted-foreground">{initials}</span>
                            </div>
                            <span className="font-medium">{getPatientFullName(patient)}</span>
                          </div>
                        </td>
                        <td className="tabular-nums">{formatAgeDisplay(patient)}</td>
                        <td>
                          <Badge variant="neutral">
                            {patient.gender === 'M' ? 'Male' : patient.gender === 'F' ? 'Female' : 'Other'}
                          </Badge>
                        </td>
                        <td className="text-muted-foreground tabular-nums">{patient.phone || '-'}</td>
                        <td className="text-right">
                          <span className="font-semibold tabular-nums">
                            Le {Number(patient.walletBalance || 0).toLocaleString()}
                          </span>
                        </td>
                        <td className="text-sm text-muted-foreground tabular-nums">
                          {format(new Date(patient.createdAt), 'MMM dd, yyyy')}
                        </td>
                        <td>
                          <div className="flex gap-1">
                            <Button variant="ghost" size="sm" onClick={() => openPatient(patientObjectId)}>
                              <Eye className="mr-1 h-4 w-4" aria-hidden />View
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => startVisit(patientObjectId)}>
                              <ClipboardList className="mr-1 h-4 w-4" aria-hidden />Visit
                            </Button>
                            {isAdmin && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-critical hover:bg-critical/10 hover:text-critical"
                                aria-label={`Delete ${getPatientFullName(patient)}`}
                                onClick={() => {
                                  setDeleteConfirmId(patient.id);
                                  setDeleteConfirmName(getPatientFullName(patient));
                                }}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
                <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
                  {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total.toLocaleString()} patients
                </p>
                {lastPage > 1 && (
                  <div className="flex items-center gap-2">
                    <Button variant="outline" className="h-10" onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || patientsQuery.isFetching}>
                      <ChevronLeft className="mr-1 h-4 w-4" aria-hidden />Previous
                    </Button>
                    <span className="text-sm tabular-nums">Page {page} of {lastPage}</span>
                    <Button variant="outline" className="h-10" onClick={() => setPage((p) => p + 1)} disabled={page >= lastPage || patientsQuery.isFetching}>
                      Next<ChevronRight className="ml-1 h-4 w-4" aria-hidden />
                    </Button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Add Patient Dialog */}
      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Register new patient</DialogTitle>
          </DialogHeader>
          
          <div className="grid grid-cols-1 gap-4 py-2 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>First name *</Label>
              <Input 
                value={formData.firstName}
                onChange={e => setFormData(prev => ({ ...prev, firstName: e.target.value }))}
                placeholder="Enter first name"
              />
            </div>
            <div className="space-y-2">
              <Label>Last name *</Label>
              <Input 
                value={formData.lastName}
                onChange={e => setFormData(prev => ({ ...prev, lastName: e.target.value }))}
                placeholder="Enter last name"
              />
            </div>
            <div className="space-y-2">
              <Label>Age *</Label>
              <div className="grid grid-cols-2 gap-2">
                <Input 
                  type="number"
                  min="0"
                  step="1"
                  value={formData.age}
                  onChange={e => setFormData(prev => ({ ...prev, age: e.target.value }))}
                  placeholder="Enter value"
                />
                <Select value={formData.ageUnit} onValueChange={v => setFormData(prev => ({ ...prev, ageUnit: v as AgeUnit }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Unit" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="years">Years</SelectItem>
                    <SelectItem value="months">Months</SelectItem>
                    <SelectItem value="weeks">Weeks</SelectItem>
                    <SelectItem value="days">Days</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Gender *</Label>
              <Select value={formData.gender} onValueChange={v => setFormData(prev => ({ ...prev, gender: v as 'M' | 'F' | 'O' }))}>
                <SelectTrigger>
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="M">Male</SelectItem>
                  <SelectItem value="F">Female</SelectItem>
                  <SelectItem value="O">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Phone number</Label>
              <Input 
                value={formData.phone}
                onChange={e => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                placeholder="+232 XX XXX XXXX"
              />
            </div>
            <div className="space-y-2">
              <Label>Email</Label>
              <Input 
                type="email"
                value={formData.email}
                onChange={e => setFormData(prev => ({ ...prev, email: e.target.value }))}
                placeholder="patient@email.com"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Address</Label>
              <Input 
                value={formData.address}
                onChange={e => setFormData(prev => ({ ...prev, address: e.target.value }))}
                placeholder="Enter address"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddDialog(false)}>Cancel</Button>
            <Button onClick={handleCreatePatient} disabled={createPatient.isPending}>
              {createPatient.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Register patient
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteConfirmId} onOpenChange={(open) => !open && setDeleteConfirmId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete patient</DialogTitle>
            <DialogDescription>
              Permanently delete <strong>{deleteConfirmName}</strong>? This cannot be undone. Only a patient registered by mistake can be deleted: if the record has visits, orders, payments, prescriptions, admissions, insurance claims or wallet money, the system will refuse.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirmId(null)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={handleDeletePatient}
              disabled={deletePatient.isPending}
            >
              {deletePatient.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              Delete patient
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}

