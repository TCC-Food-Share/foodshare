export type OrderType = 'TOTAL' | 'PARTIAL';

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  TOTAL: 'Total',
  PARTIAL: 'Parcial',
};
