import { useState } from 'react';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useUsers } from '@/hooks/useUsers';
import { useAllBranches, useUpdateBranch, useAssignUserBranch, useTestBranchCaf, useTestBranchLis, useProvisionBranchCaf } from '@/hooks/useBranch';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { LoadError } from '@/components/dashboard/LoadError';
import { apiErrorMessage } from '@/lib/apiError';
import { toast } from 'sonner';
import {
  Building2, MapPin, Phone, Mail, Globe, Clock, Tag, FileText,
  Plus, Pencil, Loader2, Store, Users, FlaskConical, Pill, KeyRound, Link2, PlugZap, Info,
} from 'lucide-react';
import BranchSetupWizard from './BranchSetupWizard';
import { LIS_LOGO_ALT, LIS_LOGO_URL } from '@/lib/branding';

/** Everything saveEdit sends. Also used to tell whether the form differs from what is saved. */
const EDITABLE_TEXT = [
  'name', 'address', 'phone', 'email', 'logoUrl', 'tagline', 'website', 'footerText', 'operatingHours',
  'cafBaseUrl', 'cafUsername', 'cafPassword', 'cafBranchId', 'cafTerminalId',
  'lisBaseUrl', 'labApiKey', 'labFacilityId',
] as const;
const EDITABLE_FLAGS = ['cafEnabled', 'lisEnabled'] as const;

const hasUnsavedChanges = (form: any, saved: any): boolean =>
  !!saved && (
    EDITABLE_TEXT.some((key) => (form[key] || '') !== (saved[key] || '')) ||
    EDITABLE_FLAGS.some((key) => !!form[key] !== !!saved[key])
  );

const isBranchActive = (branch: any): boolean => branch?.isActive !== false;

export default function BranchManagementPage() {
  const { profile } = useAuth();
  const branchesQuery = useAllBranches(true);
  const usersQuery = useUsers();
  const branches = branchesQuery.data ?? [];
  const activeBranches = branches.filter(isBranchActive);
  const users = usersQuery.data ?? [];
  const branchesLoading = branchesQuery.isLoading;
  const usersLoading = usersQuery.isLoading;
  const updateBranch = useUpdateBranch();
  const assignUserBranch = useAssignUserBranch();
  const testCaf = useTestBranchCaf();
  const testLis = useTestBranchLis();
  const provisionCaf = useProvisionBranchCaf();

  const [editingBranch, setEditingBranch] = useState<any | null>(null);
  const [editForm, setEditForm] = useState<any>({});
  const [showWizard, setShowWizard] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [assignTo, setAssignTo] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [statusTarget, setStatusTarget] = useState<any | null>(null);

  const openEdit = (branch: any) => {
    setEditingBranch(branch);
    setEditForm({ ...branch });
  };

  const saveEdit = async () => {
    if (!editingBranch) return;
    try {
      await updateBranch.mutateAsync({
        id: editingBranch._id,
        data: {
          name: editForm.name,
          address: editForm.address,
          phone: editForm.phone,
          email: editForm.email,
          logoUrl: editForm.logoUrl,
          tagline: editForm.tagline,
          website: editForm.website,
          footerText: editForm.footerText,
          operatingHours: editForm.operatingHours,
          cafEnabled: !!editForm.cafEnabled,
          cafBaseUrl: editForm.cafBaseUrl,
          cafUsername: editForm.cafUsername,
          cafPassword: editForm.cafPassword,
          cafBranchId: editForm.cafBranchId,
          cafTerminalId: editForm.cafTerminalId,
          lisEnabled: !!editForm.lisEnabled,
          lisBaseUrl: editForm.lisBaseUrl,
          labApiKey: editForm.labApiKey,
          labFacilityId: editForm.labFacilityId,
        },
      });
      toast.success('Branch updated');
      setEditingBranch(null);
    } catch (e: any) {
      toast.error(apiErrorMessage(e, 'Failed to update branch'));
    }
  };

  const toggleActive = async () => {
    if (!statusTarget) return;
    const activate = !isBranchActive(statusTarget);
    try {
      await updateBranch.mutateAsync({ id: statusTarget._id, data: { isActive: activate } });
      toast.success(activate ? `${statusTarget.name} is active again` : `${statusTarget.name} deactivated`);
      // Keep any typed but unsaved changes; only the status was saved.
      setEditingBranch((prev: any) => (prev?._id === statusTarget._id ? { ...prev, isActive: activate } : prev));
      setStatusTarget(null);
    } catch (e) {
      toast.error(apiErrorMessage(e, 'Failed to change branch status'));
    }
  };

  const runTest = async (kind: 'caf' | 'lis') => {
    if (!editingBranch) return;
    try {
      const result = kind === 'caf'
        ? await testCaf.mutateAsync(editingBranch._id)
        : await testLis.mutateAsync(editingBranch._id);
      if (result?.ok) {
        if (kind === 'caf' && result?.productCount === 0) {
          toast.warning(result.message || 'CAF connected, but 0 products found in this CAF branch');
        } else {
          toast.success(result.message || `${kind.toUpperCase()} connection ok`);
        }
      } else {
        toast.error(result?.message || `${kind.toUpperCase()} connection failed`);
      }
    } catch (e: any) {
      toast.error(apiErrorMessage(e, `${kind.toUpperCase()} connection failed`));
    }
  };

  const runCafProvision = async () => {
    if (!editingBranch) return;
    try {
      const result = await provisionCaf.mutateAsync({ branchId: editingBranch._id });
      const saved = { ...editingBranch, ...(result?.branch || {}) };
      setEditingBranch(saved);
      setEditForm({ ...saved });
      const passwordNote = result?.generatedPassword ? ` Password: ${result.generatedPassword}` : '';
      toast.success(`CAF provisioned. Username: ${result?.cafUsername || 'saved'}.${passwordNote}`);
    } catch (e: any) {
      toast.error(apiErrorMessage(e, 'CAF provisioning failed'));
    }
  };

  const unsaved = hasUnsavedChanges(editForm, editingBranch);
  const cafReady = !!(editForm.cafEnabled && editForm.cafBaseUrl && editForm.cafUsername && (editForm.hasCafPassword || editForm.cafPassword) && editForm.cafBranchId);
  const lisReady = !!(editForm.lisEnabled && editForm.lisBaseUrl && (editForm.hasLabApiKey || editForm.labApiKey));

  const closeAssign = () => {
    setSelectedUserId(null);
    setAssignTo('');
  };

  const handleAssignUser = async (userId: string, branchId: string | null) => {
    try {
      await assignUserBranch.mutateAsync({ userId, branchId });
      toast.success(branchId ? 'User assigned to branch' : 'User unassigned from branch');
      closeAssign();
    } catch (e: any) {
      toast.error(apiErrorMessage(e, 'Failed to assign user'));
    }
  };

  const selectedUser = users.find((u) => u.id === selectedUserId);
  const selectedIsAdmin = !!selectedUser?.user_roles.some((r) => r.role === 'admin');
  const unassigning = assignTo === 'unassign';

  // Group users by their branch
  const usersByBranch: Record<string, any[]> = { unassigned: [] };
  for (const b of branches) usersByBranch[b._id] = [];
  for (const u of users) {
    const bid = u.branchId || 'unassigned';
    if (!usersByBranch[bid]) usersByBranch[bid] = [];
    usersByBranch[bid].push(u);
  }

  return (
    <RoleLayout
      title="Branch Management"
      subtitle="Configure outlet letterhead and assign users to branches"
      role="admin"
      userName={profile?.fullName}
    >
      <div className="max-w-6xl space-y-4">
        {/* Branches list */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Building2 className="w-5 h-5" />
              Outlets{branchesQuery.isSuccess ? ` (${activeBranches.length})` : ''}
            </CardTitle>
            <div className="flex items-center gap-2">
              {branches.length > activeBranches.length && (
                <Button size="sm" variant="outline" onClick={() => setShowInactive((v) => !v)}>
                  {showInactive ? 'Hide inactive' : `Show inactive (${branches.length - activeBranches.length})`}
                </Button>
              )}
              <Button size="sm" onClick={() => setShowWizard(true)}>
                <Plus className="w-4 h-4 mr-1" />
                New Branch
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {branchesLoading ? (
              <div className="text-center py-8 text-muted-foreground">
                <Loader2 className="w-5 h-5 mx-auto animate-spin" />
              </div>
            ) : branchesQuery.isError ? (
              <LoadError title="Could not load branches" error={branchesQuery.error} onRetry={() => branchesQuery.refetch()} />
            ) : branches.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No branches yet. Click "New Branch" to add one.
              </div>
            ) : (
              <div className="space-y-2">
                {activeBranches.length === 0 && !showInactive && (
                  <p className="py-6 text-center text-sm text-muted-foreground">Every branch is inactive.</p>
                )}
                {(showInactive ? branches : activeBranches).map((branch: any) => (
                  <div
                    key={branch._id}
                    className="flex items-center justify-between border rounded-lg p-3 hover:bg-muted/30"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded bg-primary/10 flex items-center justify-center text-lg">
                        <img src={LIS_LOGO_URL} alt={LIS_LOGO_ALT} className="w-10 h-10 object-contain" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold">{branch.name}</p>
                          {!isBranchActive(branch) && <Badge variant="neutral" className="text-[10px]">Inactive</Badge>}
                          <Badge
                            variant="outline"
                            className={branch.cafEnabled && branch.cafBranchId ? 'border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px]' : 'border-amber-200 bg-amber-50 text-amber-800 text-[10px]'}
                          >
                            {branch.cafEnabled && branch.cafBranchId ? 'CAF Connected' : 'CAF Setup Needed'}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={branch.lisEnabled && branch.lisBaseUrl ? 'border-cyan-200 bg-cyan-50 text-cyan-700 text-[10px]' : 'border-slate-200 bg-slate-50 text-slate-600 text-[10px]'}
                          >
                            {branch.lisEnabled && branch.lisBaseUrl ? 'LIS Connected' : 'LIS Setup Needed'}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {branch.code} · {branch.address || 'No address set'}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {branch.tagline || 'No tagline'} · {usersQuery.isSuccess ? usersByBranch[branch._id]?.length || 0 : '–'} user(s)
                        </p>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => openEdit(branch)}>
                      <Pencil className="w-3 h-3 mr-1" /> Edit
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Users per branch */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="w-5 h-5" />
              Users per Branch
            </CardTitle>
          </CardHeader>
          <CardContent>
            {usersLoading ? (
              <div className="text-center py-6 text-muted-foreground">
                <Loader2 className="w-5 h-5 mx-auto animate-spin" />
              </div>
            ) : usersQuery.isError ? (
              <LoadError title="Could not load staff" error={usersQuery.error} onRetry={() => usersQuery.refetch()} />
            ) : (
              <div className="space-y-2">
                {/* Unassigned */}
                {usersByBranch.unassigned.length > 0 && (
                  <div className="border rounded-lg p-3 bg-amber-50">
                    <p className="font-semibold text-amber-900 mb-2">⚠ Unassigned ({usersByBranch.unassigned.length})</p>
                    <div className="space-y-1">
                      {usersByBranch.unassigned.map((u: any) => (
                        <UserRow key={u.id} user={u} onAssign={() => setSelectedUserId(u.id)} branches={branches} />
                      ))}
                    </div>
                  </div>
                )}
                {branches.filter((b: any) => isBranchActive(b) || usersByBranch[b._id]?.length).map((branch: any) => (
                  <div key={branch._id} className="border rounded-lg p-3">
                    <p className="font-semibold mb-2 flex items-center gap-2">
                      <Store className="w-4 h-4 text-primary" />
                      {branch.name}
                      {!isBranchActive(branch) && <Badge variant="neutral" className="text-[10px]">Inactive</Badge>}
                      <Badge variant="outline" className="text-[10px]">
                        {usersByBranch[branch._id]?.length || 0} user(s)
                      </Badge>
                    </p>
                    {(usersByBranch[branch._id] || []).length === 0 ? (
                      <p className="text-xs text-muted-foreground italic">No users assigned to this branch.</p>
                    ) : (
                      <div className="space-y-1">
                        {(usersByBranch[branch._id] || []).map((u: any) => (
                          <UserRow
                            key={u.id}
                            user={u}
                            onAssign={() => setSelectedUserId(u.id)}
                            branches={branches}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Edit branch dialog */}
      <Dialog open={!!editingBranch} onOpenChange={(o) => !o && setEditingBranch(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Branch: {editingBranch?.name}</DialogTitle>
            <DialogDescription>
              These fields appear on every receipt printed at this outlet.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 flex items-center justify-between gap-3 rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">{isBranchActive(editingBranch) ? 'This branch is active' : 'This branch is inactive'}</p>
                <p className="text-xs text-muted-foreground">
                  {isBranchActive(editingBranch) ? 'It is offered in branch lists.' : 'It is hidden from branch lists.'}
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setStatusTarget(editingBranch)}>
                {isBranchActive(editingBranch) ? 'Deactivate' : 'Reactivate'}
              </Button>
            </div>
            <div className="col-span-2 border-b pb-2">
              <p className="font-semibold flex items-center gap-2"><Building2 className="w-4 h-4" /> Branch Identity</p>
            </div>
            <div className="col-span-2 space-y-1">
              <Label>Branch Name *</Label>
              <Input
                value={editForm.name || ''}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label>Code</Label>
              <Input value={editForm.code || ''} disabled />
            </div>
            <div className="space-y-1">
              <Label><Tag className="w-3 h-3 inline" /> Tagline / Motto</Label>
              <Input
                placeholder="e.g. Trusted by clinics & hospitals"
                value={editForm.tagline || ''}
                onChange={(e) => setEditForm({ ...editForm, tagline: e.target.value })}
              />
            </div>
            <div className="col-span-2 space-y-1">
              <Label><MapPin className="w-3 h-3 inline" /> Address</Label>
              <Input
                placeholder="Street, City, Country"
                value={editForm.address || ''}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label><Phone className="w-3 h-3 inline" /> Phone</Label>
              <Input
                placeholder="+232..."
                value={editForm.phone || ''}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label><Mail className="w-3 h-3 inline" /> Email</Label>
              <Input
                placeholder="reception@..."
                value={editForm.email || ''}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label><Globe className="w-3 h-3 inline" /> Website</Label>
              <Input
                placeholder="https://..."
                value={editForm.website || ''}
                onChange={(e) => setEditForm({ ...editForm, website: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label><Clock className="w-3 h-3 inline" /> Operating Hours</Label>
              <Input
                placeholder="e.g. Mon-Sat 8am-8pm"
                value={editForm.operatingHours || ''}
                onChange={(e) => setEditForm({ ...editForm, operatingHours: e.target.value })}
              />
            </div>
            <div className="col-span-2 space-y-1">
              <Label>Outlet Logo</Label>
              <div className="flex items-center gap-3 rounded-md border bg-muted/30 p-3">
                <img src={LIS_LOGO_URL} alt={LIS_LOGO_ALT} className="h-10 w-auto object-contain" />
                <span className="text-xs text-muted-foreground">Fixed to the LIS brand mark</span>
              </div>
            </div>
            <div className="col-span-2 space-y-1">
              <Label><FileText className="w-3 h-3 inline" /> Custom Footer Text</Label>
              <Input
                placeholder="Thank you for choosing us! | Open 24/7"
                value={editForm.footerText || ''}
                onChange={(e) => setEditForm({ ...editForm, footerText: e.target.value })}
              />
            </div>

            <div className="col-span-2 border-b pb-2 pt-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold flex items-center gap-2"><Pill className="w-4 h-4" /> CAF Pharmacy API</p>
                <Badge variant={cafReady ? 'default' : 'outline'}>{cafReady ? 'CAF Ready' : 'CAF Needs Setup'}</Badge>
              </div>
            </div>
            <Alert className="col-span-2 border-amber-200 bg-amber-50">
              <Info className="h-4 w-4 text-amber-700" />
              <AlertTitle>CAF setup guide</AlertTitle>
              <AlertDescription className="text-amber-800">
                Use <strong>Provision CAF</strong> when the EMR backend has a CAF admin credential that can create branches. Use the fields below when the CAF branch already exists and you only need to paste its branch manager credentials.
              </AlertDescription>
            </Alert>
            <div className="col-span-2 flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Enable CAF for this branch</p>
                <p className="text-xs text-muted-foreground">Medication search, stock, shift and dispensing use this branch's CAF config.</p>
              </div>
              <Switch checked={!!editForm.cafEnabled} onCheckedChange={(v) => setEditForm({ ...editForm, cafEnabled: v })} />
            </div>
            <div className="space-y-1">
              <Label><Link2 className="w-3 h-3 inline" /> CAF Base URL</Label>
              <Input value={editForm.cafBaseUrl || ''} onChange={(e) => setEditForm({ ...editForm, cafBaseUrl: e.target.value })} placeholder="https://caf.example.com" />
            </div>
            <div className="space-y-1">
              <Label>CAF Username</Label>
              <Input value={editForm.cafUsername || ''} onChange={(e) => setEditForm({ ...editForm, cafUsername: e.target.value })} placeholder="branch manager username" />
            </div>
            <div className="space-y-1">
              <Label><KeyRound className="w-3 h-3 inline" /> CAF Password</Label>
              <Input type="password" value={editForm.cafPassword || ''} onChange={(e) => setEditForm({ ...editForm, cafPassword: e.target.value })} placeholder={editForm.hasCafPassword ? 'Saved - type to replace' : 'CAF password'} />
            </div>
            <div className="space-y-1">
              <Label>CAF Branch ID</Label>
              <Input value={editForm.cafBranchId || ''} onChange={(e) => setEditForm({ ...editForm, cafBranchId: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>CAF Terminal ID</Label>
              <Input value={editForm.cafTerminalId || ''} onChange={(e) => setEditForm({ ...editForm, cafTerminalId: e.target.value })} />
            </div>
            <div className="flex items-end">
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={runCafProvision} disabled={provisionCaf.isPending || unsaved}>
                  {provisionCaf.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Pill className="w-4 h-4 mr-2" />}
                  Provision CAF
                </Button>
                <Button type="button" variant="outline" onClick={() => runTest('caf')} disabled={testCaf.isPending || unsaved}>
                  {testCaf.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <PlugZap className="w-4 h-4 mr-2" />}
                  Test CAF
                </Button>
              </div>
            </div>
            <SavedSettingsNote unsaved={unsaved} />

            <div className="col-span-2 border-b pb-2 pt-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold flex items-center gap-2"><FlaskConical className="w-4 h-4" /> LIS Lab API</p>
                <Badge variant={lisReady ? 'default' : 'outline'}>{lisReady ? 'LIS Ready' : 'LIS Needs Setup'}</Badge>
              </div>
            </div>
            <Alert className="col-span-2 border-cyan-200 bg-cyan-50">
              <Info className="h-4 w-4 text-cyan-700" />
              <AlertTitle>LIS setup guide</AlertTitle>
              <AlertDescription className="text-cyan-800">
                The current LIS external API supports catalog/order/result sync, but does not expose facility or API-key provisioning. Create the facility/API key in LIS, paste it here, then use <strong>Test LIS</strong>.
              </AlertDescription>
            </Alert>
            <div className="col-span-2 flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Enable LIS for this branch</p>
                <p className="text-xs text-muted-foreground">Lab catalog, orders, payment sync and result import use this branch's LIS config.</p>
              </div>
              <Switch checked={!!editForm.lisEnabled} onCheckedChange={(v) => setEditForm({ ...editForm, lisEnabled: v })} />
            </div>
            <div className="space-y-1">
              <Label><Link2 className="w-3 h-3 inline" /> LIS Base URL</Label>
              <Input value={editForm.lisBaseUrl || ''} onChange={(e) => setEditForm({ ...editForm, lisBaseUrl: e.target.value })} placeholder="https://lis.example.com" />
            </div>
            <div className="space-y-1">
              <Label><KeyRound className="w-3 h-3 inline" /> LIS API Key</Label>
              <Input type="password" value={editForm.labApiKey || ''} onChange={(e) => setEditForm({ ...editForm, labApiKey: e.target.value })} placeholder={editForm.hasLabApiKey ? 'Saved - type to replace' : 'LIS API key'} />
            </div>
            <div className="space-y-1">
              <Label>LIS Facility / Branch Code</Label>
              <Input value={editForm.labFacilityId || ''} onChange={(e) => setEditForm({ ...editForm, labFacilityId: e.target.value })} />
            </div>
            <div className="flex items-end">
              <Button type="button" variant="outline" onClick={() => runTest('lis')} disabled={testLis.isPending || unsaved}>
                {testLis.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <PlugZap className="w-4 h-4 mr-2" />}
                Test LIS
              </Button>
            </div>
            <SavedSettingsNote unsaved={unsaved} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingBranch(null)}>Cancel</Button>
            <Button onClick={saveEdit} disabled={updateBranch.isPending}>
              {updateBranch.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deactivate / reactivate branch */}
      <Dialog open={!!statusTarget} onOpenChange={(o) => !o && !updateBranch.isPending && setStatusTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{isBranchActive(statusTarget) ? 'Deactivate' : 'Reactivate'} {statusTarget?.name}?</DialogTitle>
            <DialogDescription>
              {isBranchActive(statusTarget)
                ? 'The branch disappears from branch lists, so nobody can be assigned to it or switch to it. Its records are kept.'
                : 'The branch appears in branch lists again.'}
            </DialogDescription>
          </DialogHeader>
          {statusTarget && isBranchActive(statusTarget) && (
            <Alert className="border-amber-200 bg-amber-50">
              <AlertTitle>
                {usersQuery.isSuccess ? `${usersByBranch[statusTarget._id]?.length || 0} staff assigned here` : 'Staff assigned here'}
              </AlertTitle>
              <AlertDescription className="text-amber-800">
                Deactivating does not sign them out: they can still sign in and record work in this branch. To stop that, move them to another branch or unassign them.
              </AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusTarget(null)} disabled={updateBranch.isPending}>Cancel</Button>
            <Button variant={isBranchActive(statusTarget) ? 'destructive' : 'default'} onClick={toggleActive} disabled={updateBranch.isPending}>
              {updateBranch.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {isBranchActive(statusTarget) ? 'Deactivate' : 'Reactivate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Branch setup wizard */}
      <BranchSetupWizard open={showWizard} onOpenChange={setShowWizard} />

      {/* Assign user to branch dialog */}
      <Dialog open={!!selectedUserId} onOpenChange={(o) => !o && !assignUserBranch.isPending && closeAssign()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{unassigning ? 'Remove from branch' : 'Assign to branch'}{selectedUser ? `: ${selectedUser.full_name}` : ''}</DialogTitle>
            <DialogDescription>
              The change applies at once: from their next action they work in the new branch and see only its records.
              Receipts they print carry that branch's letterhead.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Branch</Label>
            <Select value={assignTo} onValueChange={setAssignTo}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a branch..." />
              </SelectTrigger>
              <SelectContent>
                {selectedUser?.branchId && <SelectItem value="unassign">No branch (unassign)</SelectItem>}
                {activeBranches.filter((b: any) => b._id !== selectedUser?.branchId).map((b: any) => (
                  <SelectItem key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {unassigning && (
            <Alert variant="destructive">
              <AlertTitle>{selectedIsAdmin ? 'This admin will have no branch' : 'They will be locked out immediately'}</AlertTitle>
              <AlertDescription>
                {selectedIsAdmin
                  ? 'Admins can still sign in without a branch and choose one to work in.'
                  : `${selectedUser?.full_name || 'This person'} cannot use the system or sign in again until you assign them to a branch.`}
              </AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeAssign} disabled={assignUserBranch.isPending}>Cancel</Button>
            <Button
              variant={unassigning ? 'destructive' : 'default'}
              disabled={!assignTo || !selectedUserId || assignUserBranch.isPending}
              onClick={() => selectedUserId && handleAssignUser(selectedUserId, unassigning ? null : assignTo)}
            >
              {assignUserBranch.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {unassigning ? 'Unassign' : 'Assign'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}

function SavedSettingsNote({ unsaved }: { unsaved: boolean }) {
  return (
    <p className="col-span-2 text-xs text-muted-foreground">
      {unsaved
        ? 'You have unsaved changes. Save them first: these buttons use the saved settings, not what is typed here.'
        : 'These buttons use the saved settings.'}
    </p>
  );
}

function UserRow({ user, onAssign }: { user: any; onAssign: () => void; branches?: any[] }) {
  return (
    <div className="flex items-center justify-between py-1">
      <div>
        <p className="text-sm font-medium">{user.full_name || user.fullName || user.email}</p>
        <p className="text-xs text-muted-foreground">
          {user.email} · {(user.user_roles || []).map((roleItem: any) => roleItem.role).join(', ') || 'no role'}
        </p>
      </div>
      <Button size="sm" variant="ghost" onClick={onAssign}>
        Reassign
      </Button>
    </div>
  );
}
