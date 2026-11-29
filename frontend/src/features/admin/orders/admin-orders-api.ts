import type { AdminListParams, Paginated } from '@/features/admin/lists/list-api';
import type { OrderStatusName } from '@/features/orders/order-status';
import type { OrderType } from '@/features/orders/order-type';
import type { OrderCancelledBy } from '@/features/orders/orders-api';
import { api } from '@/lib/api';

export const ADMIN_ORDERS_PATH = '/admin/pedidos';

export const adminOrderPath = (id: number) => `${ADMIN_ORDERS_PATH}/${id}`;

export interface AdminOrderInstitution {
  id: number;
  publicName: string;
  companyName: string;
  deleted: boolean;
}

export interface AdminOrderRow {
  id: number;
  orderDate: string;
  food: { id: number; name: string };
  quantity: string;
  measurementUnit: { name: string; abbreviation: string };
  type: OrderType;
  status: OrderStatusName;
  deleted: boolean;
  beneficiaryEntity: AdminOrderInstitution;
  establishment: AdminOrderInstitution;
}

export interface AdminOrderDetail extends AdminOrderRow {
  food: { id: number; name: string; category: string };
  acceptedAt: string | null;
  quantityUpdatedAt: string | null;
  cancellationReason: string | null;
  cancelledBy: OrderCancelledBy | null;
}

const BASE = '/admin/orders';

export const ADMIN_ORDERS_QUERY_KEY = ['admin', 'orders'] as const;

export const adminOrdersApi = {
  list: (params: AdminListParams) => api.get<Paginated<AdminOrderRow>>(BASE, { query: params }),
  get: (id: number) => api.get<AdminOrderDetail>(`${BASE}/${id}`),
  remove: (id: number) => api.delete(`${BASE}/${id}`),
};

export const ADMIN_CANCELLED_BY_LABELS: Record<OrderCancelledBy, string> = {
  ESTABLISHMENT: 'Estabelecimento',
  BENEFICIARY_ENTITY: 'Entidade',
  ADMINISTRATOR: 'Administrador',
  SYSTEM: 'Sistema',
};

export const formatOrderQuantity = (order: Pick<AdminOrderRow, 'quantity' | 'measurementUnit'>) =>
  `${Number(order.quantity).toString()} ${order.measurementUnit.abbreviation}`;
