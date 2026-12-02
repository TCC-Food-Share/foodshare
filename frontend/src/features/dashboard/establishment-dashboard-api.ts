import type { FoodStatusName } from '@/features/foods/food-status';
import { api } from '@/lib/api';

export interface EstablishmentDashboardTotals {
  availableFoods: number;
  pendingOrders: number;
  inProgressOrders: number;
  donatedOrders: number;
  beneficiariesServed: number;
  expiredActiveFoods: number;
}

export interface EstablishmentDashboardMonth {
  month: string;
  foods: number;
  orders: number;
  donations: number;
}

export interface ExpiringFood {
  id: number;
  name: string;
  quantity: string;
  unit: string;
  status: FoodStatusName;
  expirationDate: string;
}

export interface WaitingOrder {
  id: number;
  foodName: string;
  beneficiaryName: string;
  quantity: string;
  unit: string;
  orderDate: string;
  daysWaiting: number;
}

export interface EstablishmentDashboard {
  totals: EstablishmentDashboardTotals;
  foods: { active: number; reserved: number; inactive: number };
  orders: {
    pending: number;
    inProgress: number;
    rejected: number;
    donated: number;
    cancelled: number;
  };
  monthly: EstablishmentDashboardMonth[];
  expiringFoods: ExpiringFood[];
  waitingOrders: WaitingOrder[];
}

export const getEstablishmentDashboard = () =>
  api.get<EstablishmentDashboard>('/establishments/me/dashboard');
