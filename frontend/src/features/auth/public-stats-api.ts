import { api } from '@/lib/api';

export interface PublicStats {
  establishments: number;
  beneficiaryEntities: number;
  donations: number;
}

export const getPublicStats = () => api.get<PublicStats>('/stats');
