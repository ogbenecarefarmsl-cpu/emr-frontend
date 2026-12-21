import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { KeyRound, Loader2, MoreHorizontal, Pencil, Power, Search, UserPlus } from 'lucide-react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { EmptyState, Panel, StatGrid, StatTile } from '@/components/dashboard/DashboardKit';
import { useAuth } from '@/context/AuthContext';
import {
  usePagedUsers,
  useAssignRole,
  useRemoveRole,
  useUpdateUser,
  useResetPassword,
  useDeleteUser,
  type StaffUser,
} from '@/hooks/useUsers';
import { useAllBranches } from '@/hooks/useBranch';
import { usersAPI } from '@/services/api';
import type { AppRole } from '@/types/lis';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const ROLES: { value: AppRole; label: string; hint: string }[] = [
  { value: 'admin', label: 'Administrator', hint: 'All settings, all branches' },
  { value: 'receptionist', label: 'Receptionist', hint: 'Registration, payments, shifts' },
  { value: 'doctor', label: 'Doctor', hint: 'Consultations, orders, prescriptions' },
  { value: 'specialist', label: 'Specialist', hint: 'Specialist consultations' },
  { value: 'nurse', label: 'Nurse', hint: 'Triage, ward, medicines' },
  { value: 'lab_tech', label: 'Lab technician', hint: 'Samples and results' },
  { value: 'pharmacist', label: 'Pharmacist', hint: 'Dispensing' },
  { value: 'inventory_manager', label: 'Inventory manager', hint: 'Stock' },
];
const ROLE_LABEL = Object.fromEntries(ROLES.map((r) => [r.value, r.label])) as Record<string, string>;
const PAGE_SIZES = [10, 25, 50];

type FormState = {
  fullName: string;
  email: string;
  password: string;
  department: string;
  branchId: string;
  roles: AppRole[];
  isActive: boolean;
};
const EMPTY_FORM: FormState = { fullName: '', email: '', password: '', department: '', branchId: 'unassigned', roles: ['receptionist'], isActive: true };

function apiError(err: unknown, fallback: string) {
  const e = err as { response?: { data?: { message?: string | string[] } }; message?: string };
  const m = e?.response?.data?.message;
  return (Array.isArray(m) ? m.join(', ') : m) || e?.message || fallback;
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((n) => n[0]).join('').toUpperCase() || '?';
}

export default function UserManagementPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const { data: branches = [] } = useAllBranches();
  const assignRole = useAssignRole();
  const removeRole = useRemoveRole();
  const updateUser = useUpdateUser();
  const resetPassword = useResetPassword();
  const deactivate = useDeleteUser();

  // List filters (all applied on the server)
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [branchId, setBranchId] = useState('all');
  const [status, setStatus] = useState('active');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput]);
  useEffect(() => setPage(1), [search, role, branchId, status, limit]);

  const list = usePagedUsers({ page, limit, search, role, branchId, status });
  const users = list.data?.users ?? [];
  const total = list.data?.total ?? 0;
  const totalPages = list.data?.totalPages ?? 1;
  const counts = list.data?.counts;

  const branchName = useMemo(() => new Map((branches as any[]).map((b) => [b._id, b.name as string])), [branches]);

  // Dialogs
  const [editing, setEditing] = useState<StaffUser | 'new' | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [pwUser, setPwUser] = useState<StaffUser | null>(null);
  const [pw, setPw] = useState({ a: '', b: '' });
  const [confirmOff, setConfirmOff] = useState<StaffUser | null>(null);

  const isSelf = (u: StaffUser) => u.id === profile?.id;

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setEditing('new');
  };
  const openEdit = (u: StaffUser) => {
    setForm({
      fullName: u.fullName,
      email: u.email,
      password: '',
      department: u.department || '',
      branchId: u.branchId || 'unassigned',
      roles: u.roles,
      isActive: u.isActive,
    });
    setEditing(u);
  };

  const toggleRole = (r: AppRole, on: boolean) =>
    setForm((f) => ({ ...f, roles: on ? Array.from(new Set([...f.roles, r])) : f.roles.filter((x) => x !== r) }));

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['users'] });

  const save = async () => {
    const creating = editing === 'new';
    if (!form.fullName.trim() || !form.email.trim()) return toast.error('Enter the name and email.');
    if (form.roles.length === 0) return toast.error('Choose at least one role.');
    if (!form.roles.includes('admin') && form.branchId === 'unassigned') {
      return toast.error('Choose a branch. Staff other than administrators cannot sign in without one.');
    }
    if (creating && form.password.length < 8) return toast.error('The password needs at least 8 characters.');
    if (!creating && isSelf(editing as StaffUser) && !form.roles.includes('admin')) {
      return toast.error('You cannot remove your own Administrator role.');
    }

    setSaving(true);
    try {
      if (creating) {
        const [first, ...rest] = form.roles;
        const created = await usersAPI.create({
          email: form.email.trim(),
          password: form.password,
          fullName: form.fullName.trim(),
          department: form.department.trim() || undefined,
          branchId: form.branchId === 'unassigned' ? undefined : form.branchId,
          role: first,
        });
        const id = created?.id ?? created?._id;
        for (const r of rest) if (id) await usersAPI.assignRole(id, r);
        toast.success(`${form.fullName.trim()} can now sign in.`);
      } else {
        const u = editing as StaffUser;
        await updateUser.mutateAsync({
          id: u.id,
          data: {
            fullName: form.fullName.trim(),
            email: form.email.trim(),
            department: form.department.trim() || undefined,
            branchId: form.branchId === 'unassigned' ? null : form.branchId,
            isActive: isSelf(u) ? true : form.isActive,
          },
        });
        for (const r of form.roles.filter((x) => !u.roles.includes(x))) await assignRole.mutateAsync({ userId: u.id, role: r });
        for (const r of u.roles.filter((x) => !form.roles.includes(x))) await removeRole.mutateAsync({ userId: u.id, role: r });
        toast.success(`${form.fullName.trim()} updated.`);
      }
      setEditing(null);
    } catch (err) {
      toast.error(apiError(err, creating ? 'The account could not be created.' : 'The changes could not be saved.'));
    } finally {
      setSaving(false);
      refresh();
    }
  };

  const savePassword = async () => {
    if (!pwUser) return;
    if (pw.a.length < 8) return toast.error('The password needs at least 8 characters.');
    if (pw.a !== pw.b) return toast.error('The two passwords do not match.');
    try {
      await resetPassword.mutateAsync({ id: pwUser.id, newPassword: pw.a });
      toast.success(`New password set for ${pwUser.fullName}.`);
      setPwUser(null);
    } catch (err) {
      toast.error(apiError(err, 'The password could not be changed.'));
    }
  };

  const setActive = async (u: StaffUser, active: boolean) => {
    try {
      if (active) await updateUser.mutateAsync({ id: u.id, data: { isActive: true } });
      else await deactivate.mutateAsync(u.id);
      toast.success(active ? `${u.fullName} can sign in again.` : `${u.fullName} can no longer sign in.`);
    } catch (err) {
      toast.error(apiError(err, 'The account could not be changed.'));
    } finally {
      setConfirmOff(null);
      refresh();
    }
  };

  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  const filtered = Boolean(search || role !== 'all' || branchId !== 'all' || status !== 'active');

  return (
    <RoleLayout title="Staff & Roles" subtitle="Staff accounts, what each person can do, and which branch they work in" role="admin" userName={profile?.fullName}>
      <div className="space-y-4">
        <StatGrid className="md:grid-cols-4 xl:grid-cols-4">
          <StatTile label="Active staff" value={counts ? counts.active : '…'} active={status === 'active' && role === 'all'} onClick={() => { setStatus('active'); setRole('all'); }} />
          <StatTile label="Doctors" value={counts ? counts.byRole.doctor ?? 0 : '…'} active={role === 'doctor'} onClick={() => setRole('doctor')} />
          <StatTile label="Nurses" value={counts ? counts.byRole.nurse ?? 0 : '…'} active={role === 'nurse'} onClick={() => setRole('nurse')} />
          <StatTile
            label="Deactivated"
            value={counts ? counts.inactive : '…'}
            hint="Cannot sign in"
            active={status === 'inactive'}
            onClick={() => { setStatus('inactive'); setRole('all'); }}
          />
        </StatGrid>

        <Panel
          title="Staff"
          count={list.data ? total : undefined}
          flush
          actions={
            <Button className="h-9 gap-1.5" onClick={openCreate}>
              <UserPlus className="h-4 w-4" aria-hidden="true" /> Add staff member
            </Button>
          }
        >
          <div className="flex flex-col gap-2 border-b p-3 md:flex-row md:items-center">
            <div className="relative md:max-w-xs md:flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search name, email or department"
                aria-label="Search staff"
                className="h-9 pl-8"
              />
            </div>
            <div className="grid grid-cols-3 gap-2 md:flex">
              <Select value={role} onValueChange={setRole}>
                <SelectTrigger className="h-9 md:w-44" aria-label="Filter by role"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All roles</SelectItem>
                  {ROLES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={branchId} onValueChange={setBranchId}>
                <SelectTrigger className="h-9 md:w-48" aria-label="Filter by branch"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All branches</SelectItem>
                  <SelectItem value="unassigned">No branch</SelectItem>
                  {(branches as any[]).map((b) => <SelectItem key={b._id} value={b._id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="h-9 md:w-36" aria-label="Filter by status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Deactivated</SelectItem>
                  <SelectItem value="all">Everyone</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {filtered && (
              <Button
                variant="ghost"
                className="h-9 md:ml-auto"
                onClick={() => { setSearchInput(''); setRole('all'); setBranchId('all'); setStatus('active'); }}
              >
                Clear filters
              </Button>
            )}
          </div>

          {list.isLoading ? (
            <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : list.isError ? (
            <EmptyState
              title="Staff could not load"
              description={apiError(list.error, 'Check the connection and try again.')}
              action={<Button variant="outline" onClick={() => list.refetch()}>Try again</Button>}
            />
          ) : users.length === 0 ? (
            <EmptyState
              title={filtered ? 'No staff match these filters' : 'No staff yet'}
              description={filtered ? 'Change or clear the filters.' : 'Add the first staff member to get started.'}
              action={!filtered ? <Button onClick={openCreate}>Add staff member</Button> : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Name</th>
                    <th className="px-4 py-2.5">Roles</th>
                    <th className="hidden px-4 py-2.5 md:table-cell">Branch</th>
                    <th className="hidden px-4 py-2.5 lg:table-cell">Added</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className={list.isFetching ? 'opacity-60 transition-opacity' : undefined}>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary" aria-hidden="true">
                            {initials(u.fullName)}
                          </span>
                          <span className="min-w-0">
                            <span className="flex items-center gap-2 font-medium">
                              <span className="truncate">{u.fullName}</span>
                              {isSelf(u) && <Badge variant="outline" className="text-xs">You</Badge>}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {[u.email, u.department].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {u.roles.length ? u.roles.map((r) => <Badge key={r} variant="secondary" className="font-normal">{ROLE_LABEL[r] ?? r}</Badge>) : <span className="text-muted-foreground">No role</span>}
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        {u.branchId ? branchName.get(u.branchId) ?? 'Unknown branch' : <span className="text-warning">No branch</span>}
                      </td>
                      <td className="hidden px-4 py-3 text-muted-foreground lg:table-cell">
                        {u.createdAt ? format(new Date(u.createdAt), 'd MMM yyyy') : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {u.isActive ? <Badge variant="outline" className="border-success/30 text-success">Active</Badge> : <Badge variant="outline" className="text-muted-foreground">Deactivated</Badge>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => openEdit(u)}>
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={`More actions for ${u.fullName}`}>
                                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => { setPw({ a: '', b: '' }); setPwUser(u); }}>
                                <KeyRound className="mr-2 h-4 w-4" aria-hidden="true" /> Set a new password
                              </DropdownMenuItem>
                              {!isSelf(u) && (
                                <>
                                  <DropdownMenuSeparator />
                                  {u.isActive ? (
                                    <DropdownMenuItem className="text-critical focus:text-critical" onSelect={() => setConfirmOff(u)}>
                                      <Power className="mr-2 h-4 w-4" aria-hidden="true" /> Deactivate
                                    </DropdownMenuItem>
                                  ) : (
                                    <DropdownMenuItem onSelect={() => void setActive(u, true)}>
                                      <Power className="mr-2 h-4 w-4" aria-hidden="true" /> Reactivate
                                    </DropdownMenuItem>
                                  )}
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {total > 0 && (
            <div className="flex flex-col gap-2 border-t px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <span className="text-muted-foreground tabular-nums">Showing {from}–{to} of {total}</span>
              <div className="flex items-center gap-2">
                <Select value={String(limit)} onValueChange={(v) => setLimit(Number(v))}>
                  <SelectTrigger className="h-8 w-[7.5rem]" aria-label="Rows per page"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PAGE_SIZES.map((n) => <SelectItem key={n} value={String(n)}>{n} per page</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" className="h-8" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <span className="tabular-nums text-muted-foreground">Page {page} of {totalPages}</span>
                <Button variant="outline" size="sm" className="h-8" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          )}
        </Panel>
      </div>

      {/* Add / edit */}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === 'new' ? 'Add staff member' : `Edit ${form.fullName || 'staff member'}`}</DialogTitle>
            <DialogDescription>
              {editing === 'new' ? 'They sign in with this email and password, and can change the password later.' : 'Changes to roles and branch apply the next time they load a page.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sf-name">Full name</Label>
                <Input id="sf-name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sf-email">Email</Label>
                <Input id="sf-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              {editing === 'new' && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="sf-pw">Password</Label>
                  <Input id="sf-pw" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="sf-dept">Department (optional)</Label>
                <Input id="sf-dept" placeholder="e.g. Front desk" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sf-branch">Branch</Label>
                <Select value={form.branchId} onValueChange={(v) => setForm({ ...form, branchId: v })}>
                  <SelectTrigger id="sf-branch"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned">{form.roles.includes('admin') ? 'No branch (administrator)' : 'Choose a branch'}</SelectItem>
                    {(branches as any[]).map((b) => <SelectItem key={b._id} value={b._id}>{b.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Roles</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {ROLES.map((r) => {
                  const id = `sf-role-${r.value}`;
                  const locked = editing !== 'new' && editing !== null && isSelf(editing) && r.value === 'admin';
                  return (
                    <label key={r.value} htmlFor={id} className="flex cursor-pointer items-start gap-2 rounded-md border p-2.5 hover:bg-muted/40">
                      <Checkbox id={id} checked={form.roles.includes(r.value)} disabled={locked} onCheckedChange={(c) => toggleRole(r.value, c === true)} className="mt-0.5" />
                      <span>
                        <span className="block text-sm font-medium">{r.label}</span>
                        <span className="block text-xs text-muted-foreground">{r.hint}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {editing !== 'new' && editing !== null && !isSelf(editing) && (
              <div className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <p className="text-sm font-medium">Can sign in</p>
                  <p className="text-xs text-muted-foreground">Turn off to deactivate the account. Their records are kept.</p>
                </div>
                <Switch checked={form.isActive} onCheckedChange={(v) => setForm({ ...form, isActive: v })} aria-label="Can sign in" />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={() => void save()} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {editing === 'new' ? 'Add staff member' : 'Save changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* New password */}
      <Dialog open={pwUser !== null} onOpenChange={(o) => !o && setPwUser(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New password for {pwUser?.fullName}</DialogTitle>
            <DialogDescription>Tell them the new password. They can change it after signing in.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="pw-a">New password</Label>
              <Input id="pw-a" type="password" autoComplete="new-password" placeholder="At least 8 characters" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pw-b">Type it again</Label>
              <Input id="pw-b" type="password" autoComplete="new-password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPwUser(null)}>Cancel</Button>
            <Button onClick={() => void savePassword()} disabled={resetPassword.isPending}>
              {resetPassword.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Set password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deactivate */}
      <AlertDialog open={confirmOff !== null} onOpenChange={(o) => !o && setConfirmOff(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate {confirmOff?.fullName}?</AlertDialogTitle>
            <AlertDialogDescription>
              They will not be able to sign in. Their patients, notes and payments stay on record, and you can reactivate the account later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmOff && void setActive(confirmOff, false)}>Deactivate</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </RoleLayout>
  );
}
