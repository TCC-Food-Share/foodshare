import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { OrderCancelledBy } from '../../generated/prisma/client';
import { SYSTEM_CANCELLATION_REASON } from '../catalog/cancellation-reasons.constants';
import { ORDER_STATUS } from '../orders/orders.constants';
import { PrismaService } from '../prisma/prisma.service';
import { ORDER_EXPIRATION_JOB } from './jobs.constants';
import { JobsService } from './jobs.service';
import { OrderExpirationService } from './order-expiration.service';

const STATUS_IDS: Record<string, number> = {
  [ORDER_STATUS.PENDING]: 1,
  [ORDER_STATUS.IN_PROGRESS]: 2,
  [ORDER_STATUS.REJECTED]: 3,
  [ORDER_STATUS.DONATED]: 4,
  [ORDER_STATUS.CANCELLED]: 5,
};
const PENDING = STATUS_IDS[ORDER_STATUS.PENDING];
const CANCELLED = STATUS_IDS[ORDER_STATUS.CANCELLED];

const REASON_IDS: Record<string, number> = {
  [SYSTEM_CANCELLATION_REASON.FOOD_EXPIRED]: 90,
  [SYSTEM_CANCELLATION_REASON.ORDER_EXPIRED]: 91,
};
const FOOD_EXPIRED = REASON_IDS[SYSTEM_CANCELLATION_REASON.FOOD_EXPIRED];
const ORDER_EXPIRED = REASON_IDS[SYSTEM_CANCELLATION_REASON.ORDER_EXPIRED];
const USER_REASON = 7;

interface FakeFood {
  id: number;
  expirationDate: Date;
  quantity: number;
  statusId: number;
}

interface FakeOrder {
  id: number;
  foodId: number;
  statusId: number;
  orderDate: Date;
  quantityUpdatedAt: Date | null;
  cancellationReasonId: number | null;
  cancelledBy: OrderCancelledBy | null;
}

interface OrderWhere {
  foodId?: number;
  statusId?: number;
  orderDate?: { lt: Date };
  OR?: Array<{ food?: { expirationDate: { lt: Date } }; orderDate?: { lt: Date } }>;
}

type AnyFn = (...args: any[]) => any;

function brt(isoLocal: string): Date {
  return new Date(`${isoLocal}-03:00`);
}

function day(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

function createFake() {
  const foods: FakeFood[] = [];
  const orders: FakeOrder[] = [];
  const failingFoods = new Set<number>();

  const matches = (order: FakeOrder, where: OrderWhere): boolean => {
    if (where.foodId !== undefined && order.foodId !== where.foodId) return false;
    if (where.statusId !== undefined && order.statusId !== where.statusId) return false;
    if (where.orderDate && !(order.orderDate < where.orderDate.lt)) return false;
    if (where.OR) {
      const food = foods.find((item) => item.id === order.foodId)!;
      return where.OR.some((clause) =>
        clause.food
          ? food.expirationDate < clause.food.expirationDate.lt
          : order.orderDate < clause.orderDate!.lt,
      );
    }
    return true;
  };

  const updateMany = jest.fn<AnyFn>(
    ({ where, data }: { where: OrderWhere; data: Partial<FakeOrder> }) => {
      const hit = orders.filter((order) => matches(order, where));
      hit.forEach((order) => Object.assign(order, data));
      return { count: hit.length };
    },
  );

  const tx = {
    $queryRaw: jest.fn<AnyFn>((_strings: TemplateStringsArray, foodId: number) => {
      if (failingFoods.has(foodId)) throw new Error('lock timeout');
      return [{ id: foodId }];
    }),
    food: {
      findUniqueOrThrow: jest.fn<AnyFn>(({ where }: { where: { id: number } }) => {
        const food = foods.find((item) => item.id === where.id)!;
        return { expirationDate: food.expirationDate };
      }),
    },
    order: { updateMany },
  };

  const prisma = {
    orderStatus: {
      findUniqueOrThrow: jest.fn<AnyFn>(({ where }: { where: { name: string } }) => ({
        id: STATUS_IDS[where.name],
      })),
    },
    cancellationReason: {
      findUniqueOrThrow: jest.fn<AnyFn>(({ where }: { where: { name: string } }) => ({
        id: REASON_IDS[where.name],
      })),
    },
    order: {
      findMany: jest.fn<AnyFn>(({ where }: { where: OrderWhere }) => {
        const ids = [...new Set(orders.filter((o) => matches(o, where)).map((o) => o.foodId))];
        return ids.sort((a, b) => a - b).map((foodId) => ({ foodId }));
      }),
    },
    $transaction: jest.fn<AnyFn>(async (callback: (client: typeof tx) => unknown) => {
      const snapshot = orders.map((order) => ({ ...order }));
      try {
        return await callback(tx);
      } catch (error) {
        orders.forEach((order, index) => Object.assign(order, snapshot[index]));
        throw error;
      }
    }),
  };

  const addFood = (id: number, expirationDate: string, quantity = 5): FakeFood => {
    const food = { id, expirationDate: day(expirationDate), quantity, statusId: 1 };
    foods.push(food);
    return food;
  };

  const addOrder = (
    id: number,
    foodId: number,
    orderDate: Date,
    status: string = ORDER_STATUS.PENDING,
    extra: Partial<FakeOrder> = {},
  ): FakeOrder => {
    const order: FakeOrder = {
      id,
      foodId,
      statusId: STATUS_IDS[status],
      orderDate,
      quantityUpdatedAt: null,
      cancellationReasonId: null,
      cancelledBy: null,
      ...extra,
    };
    orders.push(order);
    return order;
  };

  return { prisma, tx, foods, orders, failingFoods, addFood, addOrder };
}

describe('OrderExpirationService', () => {
  let fake: ReturnType<typeof createFake>;
  let jobs: JobsService;
  let service: OrderExpirationService;

  beforeEach(() => {
    fake = createFake();
    jobs = new JobsService();
    service = new OrderExpirationService(fake.prisma as unknown as PrismaService, jobs);
  });

  const expectExpired = (order: FakeOrder, reasonId: number) => {
    expect(order).toMatchObject({
      statusId: CANCELLED,
      cancellationReasonId: reasonId,
      cancelledBy: OrderCancelledBy.SYSTEM,
    });
  };

  const expectUntouched = (order: FakeOrder, statusId = PENDING) => {
    expect(order).toMatchObject({ statusId, cancellationReasonId: null, cancelledBy: null });
  };

  describe('contagem dos 7 dias (DT65)', () => {
    const now = brt('2026-11-08T08:00:00');

    beforeEach(() => {
      fake.addFood(1, '2026-12-31');
    });

    it('cancela o pendente de 7 dias de calendário com "Pedido expirado sem resposta"', async () => {
      const order = fake.addOrder(1, 1, brt('2026-11-01T10:00:00'));

      await expect(service.run(now)).resolves.toEqual({ affected: 1 });

      expectExpired(order, ORDER_EXPIRED);
    });

    it('mantém o pendente de 6 dias de calendário', async () => {
      const order = fake.addOrder(1, 1, brt('2026-11-02T00:05:00'));

      await expect(service.run(now)).resolves.toEqual({ affected: 0 });

      expectUntouched(order);
    });

    it('cancela no dia 08 às 08:00 o pedido feito às 15:00 do dia 01', async () => {
      const order = fake.addOrder(1, 1, brt('2026-11-01T15:00:00'));

      await service.run(now);

      expectExpired(order, ORDER_EXPIRED);
    });

    it('mantém no dia 07 às 08:00 o pedido feito às 00:05 do dia 01', async () => {
      const order = fake.addOrder(1, 1, brt('2026-11-01T00:05:00'));

      await service.run(brt('2026-11-07T08:00:00'));

      expectUntouched(order);
    });

    it('conta a data de Brasília do pedido feito às 22:30, já dia 02 em UTC', async () => {
      const order = fake.addOrder(1, 1, brt('2026-11-01T22:30:00'));
      expect(order.orderDate.toISOString()).toBe('2026-11-02T01:30:00.000Z');

      await service.run(now);

      expectExpired(order, ORDER_EXPIRED);
    });

    it('não reinicia a contagem quando a quantidade do pedido total foi atualizada', async () => {
      const order = fake.addOrder(1, 1, brt('2026-11-01T09:00:00'), ORDER_STATUS.PENDING, {
        quantityUpdatedAt: brt('2026-11-06T09:00:00'),
      });

      await service.run(now);

      expectExpired(order, ORDER_EXPIRED);
    });
  });

  describe('alimento vencido (RN19, DT66)', () => {
    const now = brt('2026-11-08T08:00:00');

    it('cancela com "Alimento vencido" o pendente de alimento que venceu ontem', async () => {
      fake.addFood(1, '2026-11-07');
      const order = fake.addOrder(1, 1, brt('2026-11-07T10:00:00'));

      await service.run(now);

      expectExpired(order, FOOD_EXPIRED);
    });

    it('mantém o pendente de alimento que vence hoje', async () => {
      fake.addFood(1, '2026-11-08');
      const order = fake.addOrder(1, 1, brt('2026-11-07T10:00:00'));

      await service.run(now);

      expectUntouched(order);
    });

    it('trata como válido o alimento que vence hoje numa execução às 22:30 de Brasília', async () => {
      fake.addFood(1, '2026-11-08');
      const order = fake.addOrder(1, 1, brt('2026-11-07T10:00:00'));

      await service.run(brt('2026-11-08T22:30:00'));

      expectUntouched(order);
    });

    it('grava "Alimento vencido" quando o pedido também tem 7 dias ou mais', async () => {
      fake.addFood(1, '2026-11-05');
      const order = fake.addOrder(1, 1, brt('2026-10-30T10:00:00'));

      await service.run(now);

      expectExpired(order, FOOD_EXPIRED);
    });

    it('cancela todos os pendentes do alimento vencido com "Alimento vencido"', async () => {
      fake.addFood(1, '2026-11-06');
      const recent = fake.addOrder(1, 1, brt('2026-11-07T10:00:00'));
      const middle = fake.addOrder(2, 1, brt('2026-11-04T10:00:00'));
      const old = fake.addOrder(3, 1, brt('2026-10-31T10:00:00'));

      await expect(service.run(now)).resolves.toEqual({ affected: 3 });

      [recent, middle, old].forEach((order) => expectExpired(order, FOOD_EXPIRED));
    });
  });

  describe('o que não muda', () => {
    const now = brt('2026-11-08T08:00:00');

    it('mantém pedidos fora de "Pendente" de alimento vencido, com motivo e autor anteriores', async () => {
      fake.addFood(1, '2026-11-01');
      const old = brt('2026-10-29T10:00:00');
      const inProgress = fake.addOrder(1, 1, old, ORDER_STATUS.IN_PROGRESS);
      const rejected = fake.addOrder(2, 1, old, ORDER_STATUS.REJECTED);
      const donated = fake.addOrder(3, 1, old, ORDER_STATUS.DONATED);
      const cancelled = fake.addOrder(4, 1, old, ORDER_STATUS.CANCELLED, {
        cancellationReasonId: USER_REASON,
        cancelledBy: OrderCancelledBy.BENEFICIARY_ENTITY,
      });

      await expect(service.run(now)).resolves.toEqual({ affected: 0 });

      expectUntouched(inProgress, STATUS_IDS[ORDER_STATUS.IN_PROGRESS]);
      expectUntouched(rejected, STATUS_IDS[ORDER_STATUS.REJECTED]);
      expectUntouched(donated, STATUS_IDS[ORDER_STATUS.DONATED]);
      expect(cancelled).toMatchObject({
        statusId: CANCELLED,
        cancellationReasonId: USER_REASON,
        cancelledBy: OrderCancelledBy.BENEFICIARY_ENTITY,
      });
    });

    it('só cancela o pendente antigo e não mexe no alimento nem nos outros pedidos', async () => {
      const food = fake.addFood(1, '2026-12-31', 5);
      const old = fake.addOrder(1, 1, brt('2026-10-31T10:00:00'));
      const recent = fake.addOrder(2, 1, brt('2026-11-06T10:00:00'));
      const inProgress = fake.addOrder(3, 1, brt('2026-10-20T10:00:00'), ORDER_STATUS.IN_PROGRESS);

      await service.run(now);

      expectExpired(old, ORDER_EXPIRED);
      expectUntouched(recent);
      expectUntouched(inProgress, STATUS_IDS[ORDER_STATUS.IN_PROGRESS]);
      expect(food).toMatchObject({ quantity: 5, statusId: 1 });
    });

    it('trava o alimento antes de alterar os pedidos, um alimento por transação', async () => {
      fake.addFood(2, '2026-11-01');
      fake.addFood(1, '2026-12-31');
      fake.addOrder(1, 2, brt('2026-11-07T10:00:00'));
      fake.addOrder(2, 1, brt('2026-10-30T10:00:00'));
      const calls: string[] = [];
      fake.tx.$queryRaw.mockImplementation((_s: TemplateStringsArray, foodId: number) => {
        calls.push(`lock ${foodId}`);
        return [{ id: foodId }];
      });
      fake.tx.order.updateMany.mockImplementationOnce(() => {
        calls.push('update');
        return { count: 1 };
      });
      fake.tx.order.updateMany.mockImplementationOnce(() => {
        calls.push('update');
        return { count: 1 };
      });

      await service.run(now);

      expect(fake.prisma.$transaction).toHaveBeenCalledTimes(2);
      expect(calls).toEqual(['lock 1', 'update', 'lock 2', 'update']);
    });
  });

  describe('idempotência e falhas', () => {
    const now = brt('2026-11-08T08:00:00');

    it('a segunda execução no mesmo dia não altera nada', async () => {
      fake.addFood(1, '2026-11-01');
      fake.addFood(2, '2026-12-31');
      fake.addOrder(1, 1, brt('2026-11-07T10:00:00'));
      fake.addOrder(2, 2, brt('2026-10-30T10:00:00'));

      await expect(service.run(now)).resolves.toEqual({ affected: 2 });
      const afterFirst = fake.orders.map((order) => ({ ...order }));
      fake.tx.order.updateMany.mockClear();

      await expect(service.run(brt('2026-11-08T15:00:00'))).resolves.toEqual({ affected: 0 });

      expect(fake.tx.order.updateMany).not.toHaveBeenCalled();
      expect(fake.orders).toEqual(afterFirst);
    });

    it('a falha de um alimento não impede os outros', async () => {
      fake.addFood(1, '2026-11-01');
      fake.addFood(2, '2026-12-31');
      const failing = fake.addOrder(1, 1, brt('2026-11-07T10:00:00'));
      const other = fake.addOrder(2, 2, brt('2026-10-30T10:00:00'));
      fake.failingFoods.add(1);

      await expect(service.run(now)).resolves.toEqual({ affected: 1 });

      expectUntouched(failing);
      expectExpired(other, ORDER_EXPIRED);
    });

    it('soma os dois motivos no total afetado', async () => {
      fake.addFood(1, '2026-11-01');
      fake.addFood(2, '2026-12-31');
      fake.addOrder(1, 1, brt('2026-11-07T10:00:00'));
      fake.addOrder(2, 1, brt('2026-11-06T10:00:00'));
      fake.addOrder(3, 2, brt('2026-10-30T10:00:00'));

      await expect(service.run(now)).resolves.toEqual({ affected: 3 });
    });

    it('se registra no JobsService como order-expiration', async () => {
      fake.addFood(1, '2026-11-01');
      fake.addOrder(1, 1, new Date(Date.now() - 24 * 60 * 60 * 1000));
      service.onModuleInit();

      await expect(jobs.run(ORDER_EXPIRATION_JOB)).resolves.toEqual({ affected: 1 });
    });
  });
});
