import { doctorsAPI } from '@/services/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export interface Doctor {
  _id: string;
  fullName: string;
  phone?: string;
  facility?: string;
  doctorType?: string;
  specialty?: string;
  department?: string;
  isActive: boolean;
  /** Built-in "Admin Doctor" record used by admin doctor mode. */
  isSystemDoctor?: boolean;
  userId?: string;
}

export interface DoctorPayload {
  fullName: string;
  phone?: string;
  facility?: string;
  doctorType?: string;
  specialty?: string;
  userId?: string;
}

export function useDoctors(search?: string, activeOnly = true) {
  return useQuery({
    queryKey: ['doctors', search, activeOnly],
    queryFn: async () => {
      return await doctorsAPI.getAll({ search, activeOnly });
    },
    staleTime: 60 * 1000,
  });
}

export function useCreateDoctor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: DoctorPayload) => {
      return await doctorsAPI.create(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
    },
  });
}

export function useUpdateDoctor() {
  const queryClient = useQueryClient();
  return useMutation({
    /** `userId: null` removes the linked login. */
    mutationFn: async ({ id, data }: { id: string; data: Omit<Partial<DoctorPayload>, 'userId'> & { userId?: string | null; isActive?: boolean } }) => {
      return await doctorsAPI.update(id, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
    },
  });
}
