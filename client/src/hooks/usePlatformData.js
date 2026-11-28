import { useQuery } from '@tanstack/react-query';
import api from '../api/axios';

export const useOrganizations = () => useQuery({
  queryKey: ['admin-organizations'],
  queryFn: async () => (await api.get('/admin/organizations')).data,
});

export const usePlatformStats = () => useQuery({
  queryKey: ['admin-stats'],
  queryFn: async () => (await api.get('/admin/stats')).data,
});
