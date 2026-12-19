import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RoleLayout } from '@/components/layout/RoleLayout';
import { useAuth } from '@/context/AuthContext';
import { useUsers, useAssignRole, useRemoveRole, useUpdateUser, useResetPassword, useDeleteUser } from '@/hooks/useUsers';
import { useAllBranches } from '@/hooks/useBranch';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { Building2, UserPlus, Shield, Trash2, Loader2, Mail, Pencil, KeyRound, Power } from 'lucide-react';
import { usersAPI } from '@/services/api';
import type { Database } from '@/integrations/supabase/types';

type AppRole = Database['public']['Enums']['app_role'];

export default function UserManagementPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const { data: users, isLoading } = useUsers();
  const { data: branches = [] } = useAllBranches();
  const assignRole = useAssignRole();
  const removeRole = useRemoveRole();
  const updateUser = useUpdateUser();
  const resetPassword = useResetPassword();
  const deleteUser = useDeleteUser();

  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [showRoleDialog, setShowRoleDialog] = useState(false);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  const [selectedRole, setSelectedRole] = useState<AppRole>('receptionist');
  const [isCreating, setIsCreating] = useState(false);

  // Create user form state
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState<AppRole>('receptionist');
  const [newUserBranchId, setNewUserBranchId] = useState('unassigned');
  const [branchFilter, setBranchFilter] = useState('all');

  // Edit user form state
  const [editFullName, setEditFullName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editBranchId, setEditBranchId] = useState('unassigned');
  const [editIsActive, setEditIsActive] = useState(true);

  // Reset password form state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const roleColors: Record<AppRole, string> = {
    admin: 'bg-status-critical/10 text-status-critical border-status-critical/20',
    receptionist: 'bg-primary/10 text-primary border-primary/20',
    lab_tech: 'bg-status-normal/10 text-status-normal border-status-normal/20',
    doctor: 'bg-blue-500/10 text-blue-600 border-blue-500/20',
    specialist: 'bg-purple-500/10 text-purple-600 border-purple-500/20',
    nurse: 'bg-pink-500/10 text-pink-600 border-pink-500/20',
    pharmacist: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20',
    inventory_manager: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
  };

  const roleLabels: Record<AppRole, string> = {
    admin: 'Administrator',
    receptionist: 'Receptionist',
    lab_tech: 'Lab Technician',
    doctor: 'Doctor',
    specialist: 'Specialist',
    nurse: 'Nurse',
    pharmacist: 'Pharmacist',
    inventory_manager: 'Inventory Manager',
  };

  const branchById = new Map(branches.map((branch: any) => [branch._id, branch]));
  const visibleUsers = (users || []).filter((user) => {
    if (branchFilter === 'all') return true;
    if (branchFilter === 'unassigned') return !user.branchId;
    return user.branchId === branchFilter;
  });

  const handleAssignRole = async () => {
    if (!selectedUser) return;

    try {
      await assignRole.mutateAsync({
        userId: selectedUser.id,
        role: selectedRole
      });
      toast.success(`Role ${roleLabels[selectedRole]} assigned to ${selectedUser.full_name}`);
      setShowRoleDialog(false);
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : '';
      if (errorMessage.includes('duplicate')) {
        toast.error('User already has this role');
      } else {
        toast.error('Failed to assign role');
      }
    }
  };

  const handleRemoveRole = async (userId: string, role: AppRole, userName: string) => {
    if (userId === profile?.id) {
      toast.error('You cannot remove a role from yourself');
      return;
    }
    if (!confirm(`Remove ${roleLabels[role]} role from ${userName}?`)) return;

    try {
      await removeRole.mutateAsync({ userId, role });
      toast.success(`Role removed from ${userName}`);
    } catch (error) {
      toast.error('Failed to remove role');
    }
  };

  const handleCreateUser = async () => {
    if (!newUserEmail || !newUserPassword || !newUserName) {
      toast.error('Please fill in all fields');
      return;
    }

    if (newUserPassword.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }

    if (newUserRole !== 'admin' && newUserBranchId === 'unassigned') {
      toast.error('Choose a branch: non-admin staff cannot sign in without one');
      return;
    }

    setIsCreating(true);
    try {
      // Role is saved in the same call as the account (no half-created users).
      await usersAPI.create({
        email: newUserEmail,
        password: newUserPassword,
        fullName: newUserName,
        branchId: newUserBranchId === 'unassigned' ? undefined : newUserBranchId,
        role: newUserRole,
      });
      queryClient.invalidateQueries({ queryKey: ['users'] });

      toast.success(`User ${newUserName} created successfully with ${roleLabels[newUserRole]} role`);

      setNewUserEmail('');
      setNewUserPassword('');
      setNewUserName('');
      setNewUserRole('receptionist');
      setNewUserBranchId('unassigned');
      setShowCreateDialog(false);

    } catch (error: unknown) {
      const axiosError = error as { response?: { data?: { message?: string } }; message?: string };
      if (axiosError.response?.data?.message?.includes('duplicate') || axiosError.response?.data?.message?.includes('already exists')) {
        toast.error('A user with this email already exists');
      } else {
        toast.error(axiosError.response?.data?.message || axiosError.message || 'Failed to create user');
      }
    } finally {
      setIsCreating(false);
    }
  };

  const openEditDialog = (user: any) => {
    setSelectedUser(user);
    setEditFullName(user.full_name);
    setEditEmail(user.email);
    setEditDepartment(user.department || '');
    setEditBranchId(user.branchId || 'unassigned');
    setEditIsActive(true);
    setShowEditDialog(true);
  };

  const openPasswordDialog = (user: any) => {
    setSelectedUser(user);
    setNewPassword('');
    setConfirmPassword('');
    setShowPasswordDialog(true);
  };

  const handleSaveEdit = async () => {
    if (!selectedUser) return;
    if (!editFullName.trim() || !editEmail.trim()) {
      toast.error('Name and email are required');
      return;
    }
    try {
      await updateUser.mutateAsync({
        id: selectedUser.id,
        data: {
          fullName: editFullName.trim(),
          email: editEmail.trim(),
          department: editDepartment.trim() || undefined,
          branchId: editBranchId === 'unassigned' ? null : editBranchId,
          isActive: editIsActive,
        },
      });
      toast.success(`User ${editFullName} updated`);
      setShowEditDialog(false);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to update user');
    }
  };

  const handleResetPassword = async () => {
    if (!selectedUser) return;
    if (newPassword.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    try {
      await resetPassword.mutateAsync({ id: selectedUser.id, newPassword });
      toast.success(`Password reset for ${selectedUser.full_name}`);
      setShowPasswordDialog(false);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to reset password');
    }
  };

  const handleDelete = async (user: any) => {
    if (user.id === profile?.id) {
      toast.error('You cannot delete your own account');
      return;
    }
    if (!confirm(`Deactivate ${user.full_name}? They will no longer be able to sign in.`)) return;
    try {
      await deleteUser.mutateAsync(user.id);
      toast.success(`${user.full_name} deactivated`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to deactivate user');
    }
  };

  return (
    <RoleLayout
      title="Staff & Roles"
      subtitle="Manage staff accounts and role-based access"
      role="admin"
      userName={profile?.fullName}
    >
      <div className="flex justify-between items-center mb-6">
        <div></div>
        <Button onClick={() => setShowCreateDialog(true)}>
          <UserPlus className="w-4 h-4 mr-2" />
          Create User
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-card border rounded-lg p-4">
          <p className="text-sm text-muted-foreground">Total Users</p>
          <p className="text-2xl font-bold">{visibleUsers.length}</p>
        </div>
        <div className="bg-card border rounded-lg p-4">
          <p className="text-sm text-muted-foreground">Administrators</p>
          <p className="text-2xl font-bold text-purple-600">
            {users?.filter(u => u.user_roles.some(r => r.role === 'admin')).length || 0}
          </p>
        </div>
        <div className="bg-card border rounded-lg p-4">
          <p className="text-sm text-muted-foreground">Receptionists</p>
          <p className="text-2xl font-bold text-blue-600">
            {users?.filter(u => u.user_roles.some(r => r.role === 'receptionist')).length || 0}
          </p>
        </div>
        <div className="bg-card border rounded-lg p-4">
          <p className="text-sm text-muted-foreground">Lab Technicians</p>
          <p className="text-2xl font-bold text-green-600">
            {users?.filter(u => u.user_roles.some(r => r.role === 'lab_tech')).length || 0}
          </p>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-card border rounded-lg overflow-hidden">
        <div className="border-b p-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="font-semibold">System Users</h3>
            <p className="text-sm text-muted-foreground">Create users, assign roles, and attach staff to a branch.</p>
          </div>
          <Select value={branchFilter} onValueChange={setBranchFilter}>
            <SelectTrigger className="w-full md:w-64">
              <SelectValue placeholder="Filter by branch" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All branches</SelectItem>
              <SelectItem value="unassigned">Unassigned users</SelectItem>
              {branches.map((branch: any) => (
                <SelectItem key={branch._id} value={branch._id}>{branch.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Email</th>
                <th>Department</th>
                <th>Branch</th>
                <th>Roles</th>
                <th>Joined</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleUsers.map(user => (
                <tr key={user.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                        <span className="font-semibold text-primary">
                          {user.full_name.split(' ').map(n => n[0]).join('').toUpperCase()}
                        </span>
                      </div>
                      <div>
                        <p className="font-medium">{user.full_name}</p>
                        {user.id === profile?.id && (
                          <Badge variant="outline" className="text-xs">You</Badge>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-muted-foreground" />
                      <span className="text-sm">{user.email}</span>
                    </div>
                  </td>
                  <td>{user.department || '-'}</td>
                  <td>
                    {user.branchId ? (
                      <Badge variant="outline" className="gap-1">
                        <Building2 className="h-3 w-3" />
                        {branchById.get(user.branchId)?.name || 'Assigned'}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">Unassigned</Badge>
                    )}
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {user.user_roles.length > 0 ? (
                        user.user_roles.map(roleItem => (
                          <Badge
                            key={roleItem.id}
                            variant="outline"
                            className={roleColors[roleItem.role]}
                          >
                            {roleLabels[roleItem.role]}
                            {user.id !== profile?.id && (
                              <button
                                onClick={() => handleRemoveRole(user.id, roleItem.role, user.full_name)}
                                className="ml-1 hover:text-destructive"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-sm text-muted-foreground">No roles</span>
                      )}
                    </div>
                  </td>
                  <td className="text-sm text-muted-foreground">
                    {new Date(user.created_at).toLocaleDateString()}
                  </td>
                  <td>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditDialog(user)}
                        title="Edit user details"
                      >
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openPasswordDialog(user)}
                        title="Reset password"
                      >
                        <KeyRound className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSelectedUser(user);
                          setShowRoleDialog(true);
                        }}
                        title="Assign role"
                      >
                        <Shield className="w-4 h-4" />
                      </Button>
                      {user.id !== profile?.id && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(user)}
                          title="Deactivate user"
                          className="text-destructive hover:text-destructive"
                        >
                          <Power className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {visibleUsers.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-muted-foreground">
                    No users found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* Edit User Dialog */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit user details</DialogTitle>
            <DialogDescription>Update the user&apos;s name, email, or department.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-name">Full name</Label>
              <Input
                id="edit-name"
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-email">Email</Label>
              <Input
                id="edit-email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-department">Department</Label>
              <Input
                id="edit-department"
                placeholder="e.g. Laboratory, Pharmacy, Front Desk"
                value={editDepartment}
                onChange={(e) => setEditDepartment(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Branch</Label>
              <Select value={editBranchId} onValueChange={setEditBranchId}>
                <SelectTrigger>
                  <SelectValue placeholder="Assign branch" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {branches.map((branch: any) => (
                    <SelectItem key={branch._id} value={branch._id}>{branch.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Branch changes apply to new logins and refreshed sessions.</p>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <p className="text-sm font-medium">Account status</p>
                <p className="text-xs text-muted-foreground">Inactive users cannot sign in.</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{editIsActive ? 'Active' : 'Inactive'}</span>
                <Switch checked={editIsActive} onCheckedChange={setEditIsActive} />
              </div>
            </div>

          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveEdit} disabled={updateUser.isPending}>
              {updateUser.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={showPasswordDialog} onOpenChange={setShowPasswordDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset password</DialogTitle>
            <DialogDescription>
              Set a new password for <span className="font-medium">{selectedUser?.full_name}</span>.
              The user can change it after signing in.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">Confirm password</Label>
              <Input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPasswordDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleResetPassword} disabled={resetPassword.isPending}>
              {resetPassword.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Reset password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Role Assignment Dialog */}
      <Dialog open={showRoleDialog} onOpenChange={setShowRoleDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Role to {selectedUser?.full_name}</DialogTitle>
            <DialogDescription>Assign a new role to this user.</DialogDescription>
          </DialogHeader>

          <div className="py-4">
            <div className="mb-4">
              <p className="text-sm text-muted-foreground mb-2">Current Roles:</p>
              <div className="flex flex-wrap gap-2">
                {selectedUser?.user_roles.length > 0 ? (
                  selectedUser.user_roles.map((roleItem: any) => (
                    <Badge
                      key={roleItem.id}
                      variant="outline"
                      className={roleColors[roleItem.role]}
                    >
                      {roleLabels[roleItem.role]}
                    </Badge>
                  ))
                ) : (
                  <span className="text-sm text-muted-foreground">No roles assigned</span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Select Role to Assign</label>
              <Select value={selectedRole} onValueChange={(value) => setSelectedRole(value as AppRole)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-purple-600" />
                      Administrator
                    </div>
                  </SelectItem>
                  <SelectItem value="receptionist">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-blue-600" />
                      Receptionist
                    </div>
                  </SelectItem>
                  <SelectItem value="lab_tech">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-green-600" />
                      Lab Technician
                    </div>
                  </SelectItem>
                  <SelectItem value="doctor">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-blue-400" />
                      Doctor
                    </div>
                  </SelectItem>
                  <SelectItem value="specialist">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-purple-400" />
                      Specialist
                    </div>
                  </SelectItem>
                  <SelectItem value="nurse">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-pink-500" />
                      Nurse
                    </div>
                  </SelectItem>
                  <SelectItem value="pharmacist">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-emerald-600" />
                      Pharmacist
                    </div>
                  </SelectItem>
                  <SelectItem value="inventory_manager">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-amber-600" />
                      Inventory Manager
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowRoleDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleAssignRole}
              disabled={assignRole.isPending}
            >
              {assignRole.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              <Shield className="w-4 h-4 mr-2" />
              Assign Role
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create User Dialog */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New User</DialogTitle>
            <DialogDescription>Create a new user account.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="new-user-name">Full Name</Label>
              <Input
                id="new-user-name"
                placeholder="John Doe"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="new-user-email">Email</Label>
              <Input
                id="new-user-email"
                type="email"
                placeholder="john@example.com"
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="new-user-password">Password</Label>
              <Input
                id="new-user-password"
                type="password"
                placeholder="Minimum 8 characters"
                value={newUserPassword}
                onChange={(e) => setNewUserPassword(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Password must be at least 8 characters. User can change it after first login.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Assign Role</Label>
              <Select value={newUserRole} onValueChange={(value) => setNewUserRole(value as AppRole)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-purple-600" />
                      Administrator
                    </div>
                  </SelectItem>
                  <SelectItem value="receptionist">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-blue-600" />
                      Receptionist
                    </div>
                  </SelectItem>
                  <SelectItem value="lab_tech">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-green-600" />
                      Lab Technician
                    </div>
                  </SelectItem>
                  <SelectItem value="doctor">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-blue-400" />
                      Doctor
                    </div>
                  </SelectItem>
                  <SelectItem value="specialist">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-purple-400" />
                      Specialist
                    </div>
                  </SelectItem>
                  <SelectItem value="nurse">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-pink-500" />
                      Nurse
                    </div>
                  </SelectItem>
                  <SelectItem value="pharmacist">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-emerald-600" />
                      Pharmacist
                    </div>
                  </SelectItem>
                  <SelectItem value="inventory_manager">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-amber-600" />
                      Inventory Manager
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Assign Branch{newUserRole !== 'admin' ? ' (required)' : ''}</Label>
              <Select value={newUserBranchId} onValueChange={setNewUserBranchId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">{newUserRole === 'admin' ? 'No branch (admin)' : 'Choose a branch'}</SelectItem>
                  {branches.map((branch: any) => (
                    <SelectItem key={branch._id} value={branch._id}>{branch.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleCreateUser}
              disabled={isCreating}
            >
              {isCreating && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              <UserPlus className="w-4 h-4 mr-2" />
              Create User
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </RoleLayout>
  );
}
