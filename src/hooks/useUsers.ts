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
  user_roles: Array<{
    id: string;
    role: AppRole;
    created_at: string;
  }>;
}

export function useUsers() {
  return useQuery({
    queryKey: ['users'],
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
