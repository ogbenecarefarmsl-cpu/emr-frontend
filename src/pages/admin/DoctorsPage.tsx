import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useCreateDoctor, useDoctors, useUpdateDoctor, type Doctor } from '@/hooks/useDoctors';
import { useUsers } from '@/hooks/useUsers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/dashboard/DashboardKit';
import { LoadError } from '@/components/dashboard/LoadError';
import { apiErrorMessage } from '@/lib/apiError';
import { Loader2, Pencil, Plus, Printer, Search, Stethoscope } from 'lucide-react';
import { toast } from 'sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const NO_LINKED_USER = '__none__';

/** Same values as DoctorTypeEnum and SpecialtyEnum on the server. */
const DOCTOR_TYPES = [
  { value: 'general', label: 'General' },
  { value: 'specialist', label: 'Specialist' },
];
const SPECIALTIES = [
  { value: 'general_practice', label: 'General practice' },
  { value: 'cardiology', label: 'Cardiology' },
  { value: 'dermatology', label: 'Dermatology' },
  { value: 'endocrinology', label: 'Endocrinology' },
  { value: 'ent', label: 'Ear, nose and throat' },
  { value: 'gastroenterology', label: 'Gastroenterology' },
  { value: 'gynecology', label: 'Gynecology' },
  { value: 'neurology', label: 'Neurology' },
  { value: 'oncology', label: 'Oncology' },
  { value: 'ophthalmology', label: 'Ophthalmology' },
  { value: 'orthopedics', label: 'Orthopedics' },
  { value: 'pediatrics', label: 'Pediatrics' },
  { value: 'psychiatry', label: 'Psychiatry' },
  { value: 'pulmonology', label: 'Pulmonology' },
  { value: 'surgery', label: 'Surgery' },
  { value: 'urology', label: 'Urology' },
  { value: 'other', label: 'Other' },
];
const specialtyLabel = (value?: string) => SPECIALTIES.find((s) => s.value === value)?.label || value || '—';

const EMPTY_FORM = { fullName: '', phone: '', facility: '', doctorType: 'general', specialty: 'general_practice', userId: '' };

export default function DoctorsPage() {
  const { profile } = useAuth();
  const { pathname } = useLocation();
  const role = pathname.startsWith('/reception') ? 'receptionist' : 'admin';
  // Only admins may add or change doctors on the server; reception uses this page as a directory.
  const canManage = role === 'admin';

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive' | 'all'>('active');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Doctor | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [statusTarget, setStatusTarget] = useState<Doctor | null>(null);

  const doctorsQuery = useDoctors(undefined, !canManage);
  const usersQuery = useUsers(canManage);
  const createDoctor = useCreateDoctor();
  const updateDoctor = useUpdateDoctor();

  const allDoctors: Doctor[] = useMemo(
    () => (Array.isArray(doctorsQuery.data) ? doctorsQuery.data : []),
    [doctorsQuery.data],
  );
  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);

  const doctors = useMemo(() => {
    const term = search.trim().toLowerCase();
    return allDoctors.filter((d) => {
      const active = d.isActive !== false;
      if (canManage && status === 'active' && !active) return false;
      if (canManage && status === 'inactive' && active) return false;
      return !term || d.fullName.toLowerCase().includes(term);
    });
  }, [allDoctors, canManage, search, status]);

  // Logins that can be linked: doctors of the active branch not already linked to another record.
  const linkableUsers = useMemo(() => {
    const linkedElsewhere = new Set(allDoctors.filter((d) => d.userId && d._id !== editing?._id).map((d) => d.userId));
    return users.filter((u) => {
      if (editing?.userId && u.id === editing.userId) return true;
      return (
        u.is_active &&
        !!profile?.branchId &&
        u.branchId === profile.branchId &&
        !linkedElsewhere.has(u.id) &&
        u.user_roles.some((r) => (r.role as string) === 'doctor' || (r.role as string) === 'specialist')
      );
    });
  }, [allDoctors, editing, profile?.branchId, users]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (doctor: Doctor) => {
    setEditing(doctor);
    setForm({
      fullName: doctor.fullName,
      phone: doctor.phone || '',
      facility: doctor.facility || '',
      doctorType: doctor.doctorType || 'general',
      specialty: doctor.specialty || 'general_practice',
      userId: doctor.userId || '',
    });
    setFormOpen(true);
  };

  const onSave = async () => {
    if (!form.fullName.trim()) {
      toast.error('Doctor name is required');
      return;
    }
    const details = {
      fullName: form.fullName.trim(),
      phone: form.phone.trim(),
      facility: form.facility.trim(),
      doctorType: form.doctorType,
      specialty: form.specialty,
    };
    try {
      if (editing) {
        const linkChanged = form.userId !== (editing.userId || '');
        await updateDoctor.mutateAsync({
          id: editing._id,
          data: { ...details, ...(linkChanged ? { userId: form.userId || null } : {}) },
        });
        toast.success('Doctor updated');
      } else {
        await createDoctor.mutateAsync({
          ...details,
          phone: details.phone || undefined,
          facility: details.facility || undefined,
          userId: form.userId || undefined,
        });
        toast.success('Doctor added');
      }
      setFormOpen(false);
    } catch (e) {
      toast.error(apiErrorMessage(e, editing ? 'Failed to update doctor' : 'Failed to add doctor'));
    }
  };

  const onToggleActive = async () => {
    if (!statusTarget) return;
    const activate = statusTarget.isActive === false;
    try {
      await updateDoctor.mutateAsync({ id: statusTarget._id, data: { isActive: activate } });
      toast.success(activate ? `${statusTarget.fullName} is active again` : `${statusTarget.fullName} deactivated`);
      setStatusTarget(null);
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Failed to change the doctor’s status'));
    }
  };

  const saving = createDoctor.isPending || updateDoctor.isPending;
  const filtered = !!search.trim() || (canManage && status !== 'active');

  return (
    <RoleLayout
      title={role === 'receptionist' ? 'Doctor directory' : 'Doctors'}
      subtitle={role === 'receptionist' ? 'Find doctors for referrals, reports, and patient routing' : 'Manage doctors used in visits, orders and referral reports'}
      role={role}
      userName={profile?.fullName}
    >
      <style>{`
        @media print {
          .doctor-directory-no-print { display: none !important; }
          .doctor-directory-print { box-shadow: none !important; border: none !important; }
        }
      `}</style>
      <section className="doctor-directory-print rounded-lg border bg-card">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            Doctors
            {doctorsQuery.isSuccess && (
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">{doctors.length}</span>
            )}
          </h2>
          <div className="doctor-directory-no-print flex gap-2">
            <Button variant="outline" onClick={() => window.print()} className="h-10 gap-2">
              <Printer className="h-4 w-4" aria-hidden />
              Print
            </Button>
            {canManage && (
              <Button onClick={openAdd} className="h-10 gap-2">
                <Plus className="h-4 w-4" aria-hidden />
                Add doctor
              </Button>
            )}
          </div>
        </header>
        <div className="doctor-directory-no-print flex flex-wrap gap-2 border-b p-3">
          <div className="relative w-full sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              className="h-10 pl-9"
              placeholder="Filter by doctor name"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter doctors"
            />
          </div>
          {canManage && (
            <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
              <SelectTrigger className="h-10 w-full sm:w-40" aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
                <SelectItem value="all">All</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>

        {doctorsQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : doctorsQuery.isError ? (
          <LoadError title="Could not load doctors" error={doctorsQuery.error} onRetry={() => doctorsQuery.refetch()} />
        ) : doctors.length === 0 ? (
          <EmptyState
            icon={Stethoscope}
            title={filtered ? 'No matching doctors' : 'No doctors yet'}
            description={filtered ? 'Try another name or status.' : canManage ? 'Add a doctor to use them for referrals and routing.' : 'An administrator can add doctors.'}
            action={filtered ? <Button variant="outline" className="h-10" onClick={() => { setSearch(''); setStatus('active'); }}>Clear filter</Button> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-muted/50">
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Specialty</th>
                  <th className="px-4 py-2.5 font-medium">Phone</th>
                  <th className="px-4 py-2.5 font-medium">Facility</th>
                  {canManage && <th className="px-4 py-2.5 font-medium">Linked login</th>}
                  {canManage && <th className="doctor-directory-no-print px-4 py-2.5 text-right font-medium">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {doctors.map((doctor) => (
                  <tr key={doctor._id} className="border-b last:border-b-0">
                    <td className="px-4 py-2.5 font-medium">
                      <span className="flex flex-wrap items-center gap-2">
                        {doctor.fullName}
                        {doctor.isActive === false && <Badge variant="neutral">Inactive</Badge>}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">{specialtyLabel(doctor.specialty)}</td>
                    <td className="px-4 py-2.5 tabular-nums">{doctor.phone || '—'}</td>
                    <td className="px-4 py-2.5">{doctor.facility || '—'}</td>
                    {canManage && (
                      <td className="px-4 py-2.5">
                        {doctor.userId ? (
                          <Badge variant="neutral">
                            {users.find((u) => u.id === doctor.userId)?.full_name || 'Linked'}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    )}
                    {canManage && (
                      <td className="doctor-directory-no-print px-4 py-1.5">
                        {doctor.isSystemDoctor ? (
                          <p className="text-right text-xs text-muted-foreground">Built-in record</p>
                        ) : (
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="sm" onClick={() => openEdit(doctor)}>
                              <Pencil className="mr-1 h-4 w-4" aria-hidden />Edit
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setStatusTarget(doctor)}>
                              {doctor.isActive === false ? 'Reactivate' : 'Deactivate'}
                            </Button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={formOpen} onOpenChange={(open) => !saving && setFormOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit doctor' : 'Add doctor'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Changes apply wherever this doctor is chosen.' : 'The doctor is added to the branch you are signed in to.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="doctor-name">Name</Label>
              <Input id="doctor-name" className="h-10" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Doctor full name" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="doctor-phone">Phone (optional)</Label>
                <Input id="doctor-phone" className="h-10" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doctor-facility">Facility (optional)</Label>
                <Input id="doctor-facility" className="h-10" value={form.facility} onChange={(e) => setForm({ ...form, facility: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doctor-type">Type</Label>
                <Select value={form.doctorType} onValueChange={(v) => setForm({ ...form, doctorType: v })}>
                  <SelectTrigger id="doctor-type" className="h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DOCTOR_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doctor-specialty">Specialty</Label>
                <Select value={form.specialty} onValueChange={(v) => setForm({ ...form, specialty: v })}>
                  <SelectTrigger id="doctor-specialty" className="h-10"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SPECIALTIES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doctor-login">Linked login (optional)</Label>
              <Select
                value={form.userId || NO_LINKED_USER}
                onValueChange={(v) => setForm({ ...form, userId: v === NO_LINKED_USER ? '' : v })}
                disabled={!usersQuery.isSuccess}
              >
                <SelectTrigger id="doctor-login" className="h-10">
                  <SelectValue placeholder={usersQuery.isError ? 'Could not load logins' : 'Loading logins…'} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_LINKED_USER}>None (external or referral only)</SelectItem>
                  {linkableUsers.map((u) => (
                    <SelectItem key={u.id} value={u.id}>{u.full_name} ({u.email})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {usersQuery.isError ? (
                <p className="text-xs text-critical">
                  Could not load logins.{' '}
                  <button type="button" className="underline" onClick={() => usersQuery.refetch()}>Retry</button>
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Shows doctor logins of this branch that are not linked to another doctor. The linked user sees this doctor’s queue.
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
            <Button className="h-10" onClick={onSave} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {editing ? 'Save changes' : 'Add doctor'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!statusTarget} onOpenChange={(open) => !open && setStatusTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {statusTarget?.isActive === false ? 'Reactivate' : 'Deactivate'} {statusTarget?.fullName}?
            </DialogTitle>
            <DialogDescription>
              {statusTarget?.isActive === false
                ? 'They can be chosen again for visits and referrals.'
                : 'They can no longer be chosen for new visits and referrals. Past records keep their name. This does not close their login; do that under Staff & Roles.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="h-10" onClick={() => setStatusTarget(null)}>Cancel</Button>
            <Button
              variant={statusTarget?.isActive === false ? 'default' : 'destructive'}
              className="h-10"
              onClick={onToggleActive}
              disabled={updateDoctor.isPending}
            >
              {updateDoctor.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {statusTarget?.isActive === false ? 'Reactivate' : 'Deactivate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}
