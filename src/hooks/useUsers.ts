import { usersAPI } from '@/services/api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { AppRole } from '@/types/lis';

interface UserWithRoles {
  id: string;
  email: string;
  full_name: string;
  branchId?: string | null;
  department: string | null;
  avatar_url: string | null;
  created_at: string;
  is_active: boolean;
  user_roles: Array<{
    id: string;
    role: AppRole;
    created_at: string;
  }>;
}

export function useUsers(enabled = true) {
  return useQuery({
    queryKey: ['users'],
    enabled,
    queryFn: async () => {
      // The API pages (default 10). Fetch every page so Staff & Roles, doctor
      // linking and branch assignment see all accounts, not just the first 10.
      const PAGE_SIZE = 500;
      const all: any[] = [];
      for (let page = 1; page <= 50; page += 1) {
        const response = await usersAPI.getAll({ page, limit: PAGE_SIZE });
        const batch: any[] = Array.isArray(response?.users) ? response.users : [];
        all.push(...batch);
        const totalPages = Number(response?.totalPages) || 1;
        if (batch.length < PAGE_SIZE || page >= totalPages) break;
      }

      // Transform backend response to match frontend interface
      const users: UserWithRoles[] = all.map((user: any) => ({
        id: user.id,
        email: user.email,
        full_name: user.fullName,
        branchId: user.branchId || null,
        department: user.department || null,
        avatar_url: user.avatarUrl || null,
        created_at: user.createdAt,
        is_active: user.isActive !== false,
        user_roles: (user.roles || []).map((role: string) => ({
          id: `${user.id}-${role}`,
          role: role as AppRole,
          created_at: user.createdAt
        }))
      }));

      return users;
    },
  });
}

export interface StaffUser {
  id: string;
  email: string;
  fullName: string;
  department?: string | null;
  branchId?: string | null;
  roles: AppRole[];
  isActive: boolean;
  createdAt: string;
}

export interface StaffFilters {
  page: number;
  limit: number;
  search?: string;
  role?: string;
  branchId?: string;
  status?: string;
}

export interface StaffPage {
  users: StaffUser[];
  total: number;
  page: number;
  totalPages: number;
  counts?: { all: number; active: number; inactive: number; byRole: Record<string, number> };
}

/** One page of staff, filtered on the server (Staff & Roles page). */
export function usePagedUsers(filters: StaffFilters) {
  const params: Record<string, string | number> = { page: filters.page, limit: filters.limit };
  if (filters.search?.trim()) params.search = filters.search.trim();
  if (filters.role && filters.role !== 'all') params.role = filters.role;
  if (filters.branchId && filters.branchId !== 'all') params.branchId = filters.branchId;
  if (filters.status && filters.status !== 'all') params.status = filters.status;
  return useQuery({
    queryKey: ['users', 'page', params],
    placeholderData: (prev) => prev,
    queryFn: async (): Promise<StaffPage> => {
      const res = await usersAPI.getAll(params);
      return {
        users: (Array.isArray(res?.users) ? res.users : []).map((u: any) => ({
          id: u.id,
          email: u.email,
          fullName: u.fullName,
          department: u.department ?? null,
          branchId: u.branchId ?? null,
          roles: (u.roles || []) as AppRole[],
          isActive: u.isActive !== false,
          createdAt: u.createdAt,
        })),
        total: Number(res?.total) || 0,
        page: Number(res?.page) || filters.page,
        totalPages: Math.max(1, Number(res?.totalPages) || 1),
        counts: res?.counts,
      };
    },
  });
}

export function useAssignRole() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: AppRole }) => {
      return await usersAPI.assignRole(userId, role);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useRemoveRole() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: AppRole }) => {
      return await usersAPI.removeRole(userId, role);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useCreateUserRole() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ user_id, role }: { user_id: string; role: AppRole }) => {
      return await usersAPI.assignRole(user_id, role);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useDeleteUserRole() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (roleId: string) => {
      // Extract userId and role from roleId (format: userId-role)
      const [userId, role] = roleId.split('-');
      return await usersAPI.removeRole(userId, role);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { fullName?: string; email?: string; department?: string; branchId?: string | null; isActive?: boolean } }) => {
      return await usersAPI.update(id, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}

export function useResetPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, newPassword }: { id: string; newPassword: string }) => {
      return await usersAPI.resetPassword(id, newPassword);
    },
  });
}

export function useDeleteUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      return await usersAPI.delete(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });
}
