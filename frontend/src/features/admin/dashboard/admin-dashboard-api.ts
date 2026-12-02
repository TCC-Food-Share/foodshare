import { api } from '@/lib/api';

export interface DashboardTotals {
  establishments: number;
  beneficiaryEntities: number;
  administrators: number;
  availableFoods: number;
  pendingSuggestions: number;
}

export interface DashboardFoods {
  active: number;
  reserved: number;
  inactive: number;
  deleted: number;
}

export interface DashboardOrders {
  pending: number;
  inProgress: number;
  rejected: number;
  donated: number;
  cancelled: number;
}

export interface DashboardMonth {
  month: string;
  establishments: number;
  beneficiaryEntities: number;
  foods: number;
  orders: number;
  donations: number;
}

export interface DashboardAction {
  id: number;
  action: string;
  entityType: string;
  entityId: string;
  administratorName: string | null;
  createdAt: string;
}

export interface AdminDashboard {
  totals: DashboardTotals;
  foods: DashboardFoods;
  orders: DashboardOrders;
  monthly: DashboardMonth[];
  recentActions: DashboardAction[];
}

export const getAdminDashboard = () => api.get<AdminDashboard>('/admin/dashboard');
