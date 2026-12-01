import { OrderReminderKind } from '../../generated/prisma/client';

export interface ReminderPayload {
  kind: OrderReminderKind;
  phone: string;
  institutionName: string;
  counterpartName: string;
  foodName: string;
  quantity: string;
  unit: string;
  orderId: number;
  orderUrl: string;
}
