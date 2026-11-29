import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { OrderCancelledBy, OrderType, Prisma } from '../../../generated/prisma/client';
import { AuditService } from '../../audit/audit.service';
import { FOOD_STATUS } from '../../foods/foods.constants';
import { ORDER_STATUS } from '../../orders/orders.constants';
import { PrismaService } from '../../prisma/prisma.service';
import { ListAdminOrdersQueryDto } from './admin-order.dto';
import { AdminOrdersService } from './admin-orders.service';

const ORDER_STATUS_ID: Record<string, number> = {
  [ORDER_STATUS.PENDING]: 1,
  [ORDER_STATUS.IN_PROGRESS]: 2,
  [ORDER_STATUS.REJECTED]: 3,
  [ORDER_STATUS.DONATED]: 4,
  [ORDER_STATUS.CANCELLED]: 5,
};
const FOOD_STATUS_ID: Record<string, number> = {
  [FOOD_STATUS.ACTIVE]: 10,
  [FOOD_STATUS.RESERVED]: 11,
  [FOOD_STATUS.INACTIVE]: 12,
};
const statusName = (ids: Record<string, number>, id: number) =>
  Object.entries(ids).find(([, value]) => value === id)![0];

const actor = { id: 1, name: 'Admin', email: 'admin@foodshare.com.br' };

interface FakeFood {
  id: number;
  quantity: Prisma.Decimal;
  statusId: number;
  deleted: boolean;
  name: string;
  category: string;
  unit: { name: string; abbreviation: string };
}

interface FakeInstitution {
  id: number;
  companyName: string;
  tradeName: string | null;
  deleted: boolean;
}

interface FakeOrder {
  id: number;
  orderDate: Date;
  quantity: Prisma.Decimal;
  type: OrderType;
  statusId: number;
  deleted: boolean;
  acceptedAt: Date | null;
  quantityUpdatedAt: Date | null;
  cancelledBy: OrderCancelledBy | null;
  cancellationReason: string | null;
  foodId: number;
  establishmentId: number;
  beneficiaryEntityId: number;
}

interface State {
  foods: FakeFood[];
  orders: FakeOrder[];
  establishments: FakeInstitution[];
  entities: FakeInstitution[];
}

const entity = (overrides: Partial<FakeInstitution> = {}): FakeInstitution => ({
  id: 40,
  companyName: 'Associação Esperança de Birigui',
  tradeName: 'Associação Esperança',
  deleted: false,
  ...overrides,
});

const establishment = (overrides: Partial<FakeInstitution> = {}): FakeInstitution => ({
  id: 30,
  companyName: 'Mercado Bom Preço Ltda',
  tradeName: null,
  deleted: false,
  ...overrides,
});

const fakeFood = (overrides: Partial<FakeFood> = {}): FakeFood => ({
  id: 100,
  quantity: new Prisma.Decimal(0),
  statusId: FOOD_STATUS_ID[FOOD_STATUS.ACTIVE],
  deleted: false,
  name: 'Arroz, integral',
  category: 'Grãos e cereais',
  unit: { name: 'Unidade', abbreviation: 'un' },
  ...overrides,
});

let nextId = 500;
const order = (overrides: Partial<FakeOrder> & { status?: string } = {}): FakeOrder => {
  const { status = ORDER_STATUS.PENDING, ...rest } = overrides;
  return {
    id: nextId++,
    orderDate: new Date('2026-11-01T15:00:00.000Z'),
    quantity: new Prisma.Decimal(1),
    type: OrderType.PARTIAL,
    statusId: ORDER_STATUS_ID[status],
    deleted: false,
    acceptedAt: null,
    quantityUpdatedAt: null,
    cancelledBy: null,
    cancellationReason: null,
    foodId: 100,
    establishmentId: 30,
    beneficiaryEntityId: 40,
    ...rest,
  };
};

const clone = (state: State): State => ({
  foods: state.foods.map((food) => ({ ...food })),
  orders: state.orders.map((item) => ({ ...item })),
  establishments: state.establishments.map((item) => ({ ...item })),
  entities: state.entities.map((item) => ({ ...item })),
});

type Where = Record<string, unknown>;

function matchesQuantity(value: Prisma.Decimal, condition: unknown): boolean {
  if (condition === undefined) return true;
  if (typeof condition === 'number') return value.equals(condition);
  const { not, gt } = condition as { not?: number; gt?: number };
  if (not !== undefined && value.equals(not)) return false;
  if (gt !== undefined && !value.greaterThan(gt)) return false;
  return true;
}

function matchesOrder(item: FakeOrder, where: Where = {}): boolean {
  if (where.id !== undefined && item.id !== where.id) return false;
  if (where.foodId !== undefined && item.foodId !== where.foodId) return false;
  if (where.statusId !== undefined && item.statusId !== where.statusId) return false;
  if (where.deleted !== undefined && item.deleted !== where.deleted) return false;
  if (where.type !== undefined && item.type !== where.type) return false;
  const status = where.status as { name?: string } | undefined;
  if (status?.name !== undefined && statusName(ORDER_STATUS_ID, item.statusId) !== status.name) {
    return false;
  }
  return matchesQuantity(item.quantity, where.quantity);
}

function createFakePrisma(initial: State) {
  let state = clone(initial);

  const institution = (list: FakeInstitution[], id: number) => ({
    ...list.find((item) => item.id === id)!,
  });
  const withIncludes = (item: FakeOrder) => {
    const food = state.foods.find((candidate) => candidate.id === item.foodId)!;
    return {
      ...item,
      status: { id: item.statusId, name: statusName(ORDER_STATUS_ID, item.statusId) },
      food: {
        id: food.id,
        deleted: food.deleted,
        catalogItem: { name: food.name, category: { name: food.category } },
        measurementUnit: { ...food.unit },
      },
      establishment: institution(state.establishments, item.establishmentId),
      beneficiaryEntity: institution(state.entities, item.beneficiaryEntityId),
      cancellationReason: item.cancellationReason ? { name: item.cancellationReason } : null,
    };
  };

  const prisma = {
    lockedEstablishmentExists: true,
    order: {
      findMany: jest.fn(({ where }: { where?: Where; select?: unknown }) =>
        Promise.resolve(state.orders.filter((item) => matchesOrder(item, where)).map(withIncludes)),
      ),
      findUnique: jest.fn(({ where }: { where: { id: number } }) => {
        const found = state.orders.find((item) => item.id === where.id);
        return Promise.resolve(found ? withIncludes(found) : null);
      }),
      delete: jest.fn(({ where }: { where: { id: number } }) => {
        state.orders = state.orders.filter((item) => item.id !== where.id);
        return Promise.resolve({});
      }),
      updateMany: jest.fn(({ where, data }: { where: Where; data: Record<string, unknown> }) => {
        const targets = state.orders.filter((item) => matchesOrder(item, where));
        for (const target of targets) {
          if (data.quantity !== undefined) {
            target.quantity = new Prisma.Decimal(data.quantity as number);
          }
          if (data.quantityUpdatedAt !== undefined) {
            target.quantityUpdatedAt = data.quantityUpdatedAt as Date;
          }
          if (data.statusId !== undefined) target.statusId = data.statusId as number;
        }
        return Promise.resolve({ count: targets.length });
      }),
    },
    orderStatus: {
      findUniqueOrThrow: jest.fn(({ where }: { where: { name: string } }) =>
        Promise.resolve({ id: ORDER_STATUS_ID[where.name], name: where.name }),
      ),
    },
    foodStatus: {
      findUniqueOrThrow: jest.fn(({ where }: { where: { name: string } }) =>
        Promise.resolve({ id: FOOD_STATUS_ID[where.name], name: where.name }),
      ),
    },
    food: {
      findUniqueOrThrow: jest.fn(({ where }: { where: { id: number } }) => {
        const food = state.foods.find((item) => item.id === where.id)!;
        return Promise.resolve({
          ...food,
          status: { id: food.statusId, name: statusName(FOOD_STATUS_ID, food.statusId) },
        });
      }),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: number };
          data: { quantity?: { increment: Prisma.Decimal }; statusId?: number };
        }) => {
          const food = state.foods.find((item) => item.id === where.id)!;
          if (data.quantity) food.quantity = food.quantity.plus(data.quantity.increment);
          if (data.statusId !== undefined) food.statusId = data.statusId;
          return Promise.resolve({});
        },
      ),
    },
    $queryRaw: jest.fn((strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('FROM establishment')) {
        return Promise.resolve(prisma.lockedEstablishmentExists ? [{ id: 30 }] : []);
      }
      return Promise.resolve([]);
    }),
    $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
      const snapshot = clone(state);
      try {
        return await cb(prisma);
      } catch (error) {
        state = snapshot;
        throw error;
      }
    }),
    get state() {
      return state;
    },
  };
  return prisma;
}

describe('AdminOrdersService', () => {
  const auditMock = { record: jest.fn<(tx: unknown, entry: unknown) => Promise<void>>() };
  let prisma: ReturnType<typeof createFakePrisma>;
  let service: AdminOrdersService;

  const setup = async (state: Partial<State>) => {
    prisma = createFakePrisma({
      foods: state.foods ?? [fakeFood()],
      orders: state.orders ?? [],
      establishments: state.establishments ?? [establishment()],
      entities: state.entities ?? [entity()],
    });
    const moduleRef = await Test.createTestingModule({
      providers: [
        AdminOrdersService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: auditMock },
      ],
    }).compile();
    service = moduleRef.get(AdminOrdersService);
  };

  const foodOf = (id = 100) => prisma.state.foods.find((food) => food.id === id)!;
  const orderOf = (id: number) => prisma.state.orders.find((item) => item.id === id);
  const auditEntry = () => auditMock.record.mock.calls[0]?.[1] as Record<string, unknown>;
  const query = (values: Record<string, unknown> = {}) =>
    plainToInstance(ListAdminOrdersQueryDto, values);
  const queryErrors = (values: Record<string, unknown>) => validate(query(values));

  beforeEach(() => {
    jest.clearAllMocks();
    auditMock.record.mockResolvedValue(undefined);
  });

  describe('list', () => {
    it('lists every status, soft-deleted orders and orders of deleted institutions', async () => {
      const orders = Object.keys(ORDER_STATUS_ID).map((status) => order({ status }));
      orders[4].deleted = true;
      orders[4].beneficiaryEntityId = 41;
      await setup({ orders, entities: [entity(), entity({ id: 41, deleted: true })] });

      const result = await service.list(query());

      expect(result.total).toBe(5);
      const cancelled = result.data.find((row) => row.id === orders[4].id)!;
      expect(cancelled).toMatchObject({ deleted: true, beneficiaryEntity: { deleted: true } });
    });

    it('filters by status and by situation in the query', async () => {
      await setup({ orders: [order()] });

      await service.list(query({ status: ORDER_STATUS.IN_PROGRESS, situation: 'deleted' }));

      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: { name: ORDER_STATUS.IN_PROGRESS }, deleted: true },
        }),
      );
    });

    it('searches food, entity and establishment names without accents', async () => {
      const rice = order();
      const beans = order({ foodId: 101, beneficiaryEntityId: 41, establishmentId: 31 });
      await setup({
        foods: [fakeFood(), fakeFood({ id: 101, name: 'Feijão, carioca' })],
        orders: [rice, beans],
        entities: [entity(), entity({ id: 41, companyName: 'Lar Feliz', tradeName: null })],
        establishments: [
          establishment(),
          establishment({ id: 31, companyName: 'Padaria Pão Quente', tradeName: null }),
        ],
      });

      const ids = async (search: string) =>
        (await service.list(query({ search }))).data.map((row) => row.id);

      expect(await ids('associacao esperanca')).toEqual([rice.id]);
      expect(await ids('esperanca de birigui')).toEqual([rice.id]);
      expect(await ids('bom preco')).toEqual([rice.id]);
      expect(await ids('pao quente')).toEqual([beans.id]);
      expect(await ids('feijao')).toEqual([beans.id]);
    });

    it('matches the order date in Brasília', async () => {
      const late = order({ orderDate: new Date('2026-11-06T01:00:00.000Z') });
      await setup({ orders: [late] });

      expect((await service.list(query({ search: '05/11' }))).total).toBe(1);
      expect((await service.list(query({ search: '06/11' }))).total).toBe(0);
    });

    it('orders by the newest order date by default', async () => {
      const old = order({ orderDate: new Date('2026-10-01T12:00:00.000Z') });
      const recent = order({ orderDate: new Date('2026-11-20T12:00:00.000Z') });
      await setup({ orders: [old, recent] });

      const result = await service.list(query());

      expect(result.data.map((row) => row.id)).toEqual([recent.id, old.id]);
    });

    it('rejects an unknown status, page size or sort field', async () => {
      expect(await queryErrors({ status: 'Ativo' })).not.toHaveLength(0);
      expect(await queryErrors({ pageSize: 15 })).not.toHaveLength(0);
      expect(await queryErrors({ sort: 'image' })).not.toHaveLength(0);
      expect(await queryErrors({ situation: 'all' })).not.toHaveLength(0);
      expect(await queryErrors({ status: ORDER_STATUS.DONATED, sort: 'food' })).toHaveLength(0);
    });
  });

  describe('get', () => {
    it('shows a cancelled order of a deleted entity with reason and author', async () => {
      const cancelled = order({
        status: ORDER_STATUS.CANCELLED,
        cancelledBy: OrderCancelledBy.ADMINISTRATOR,
        cancellationReason: 'Cadastro irregular',
      });
      await setup({ orders: [cancelled], entities: [entity({ deleted: true })] });

      const detail = await service.get(cancelled.id);

      expect(detail).toMatchObject({
        status: ORDER_STATUS.CANCELLED,
        cancelledBy: OrderCancelledBy.ADMINISTRATOR,
        cancellationReason: 'Cadastro irregular',
        beneficiaryEntity: { deleted: true },
        food: { id: 100, name: 'Arroz, integral', category: 'Grãos e cereais' },
      });
    });

    it('shows the type and the quantity update of a total order', async () => {
      const updatedAt = new Date('2026-11-10T12:00:00.000Z');
      const total = order({
        type: OrderType.TOTAL,
        quantity: new Prisma.Decimal(4),
        quantityUpdatedAt: updatedAt,
      });
      await setup({ orders: [total] });

      const detail = await service.get(total.id);

      expect(detail).toMatchObject({ type: OrderType.TOTAL, quantity: '4.00' });
      expect(detail.quantityUpdatedAt).toEqual(updatedAt);
    });

    it('never returns contacts, address or personal data', async () => {
      const inProgress = order({ status: ORDER_STATUS.IN_PROGRESS });
      const contacts = {
        institutionalEmail: 'contato@x.com.br',
        institutionalPhone: '18999990000',
        address: { street: 'Rua A' },
      };
      await setup({
        orders: [inProgress],
        entities: [{ ...entity(), ...contacts }],
        establishments: [{ ...establishment(), ...contacts }],
      });

      const json = JSON.stringify(await service.get(inProgress.id));

      expect(json).not.toMatch(/"[^"]*(email|phone|address|street)[^"]*":/i);
      expect(json).not.toContain('contato@x.com.br');
    });

    it('answers 404 for an unknown order', async () => {
      await setup({});

      await expect(service.get(999)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove without stock return', () => {
    it.each([
      ORDER_STATUS.PENDING,
      ORDER_STATUS.REJECTED,
      ORDER_STATUS.DONATED,
      ORDER_STATUS.CANCELLED,
    ])('deletes a %s order without touching the food or other orders', async (status) => {
      const target = order({ status, quantity: new Prisma.Decimal(2) });
      const other = order({ type: OrderType.TOTAL, quantity: new Prisma.Decimal(3) });
      await setup({
        foods: [fakeFood({ quantity: new Prisma.Decimal(3) })],
        orders: [target, other],
      });

      await service.remove(actor, target.id);

      expect(orderOf(target.id)).toBeUndefined();
      expect(foodOf().quantity.toNumber()).toBe(3);
      expect(foodOf().statusId).toBe(FOOD_STATUS_ID[FOOD_STATUS.ACTIVE]);
      expect(orderOf(other.id)).toMatchObject({
        statusId: ORDER_STATUS_ID[ORDER_STATUS.PENDING],
        quantityUpdatedAt: null,
      });
      expect(auditEntry()).toMatchObject({
        details: expect.objectContaining({ returnedQuantity: '0.00' }),
      });
    });

    it('deletes a soft-deleted order', async () => {
      const hidden = order({ status: ORDER_STATUS.CANCELLED, deleted: true });
      await setup({ orders: [hidden] });

      await service.remove(actor, hidden.id);

      expect(orderOf(hidden.id)).toBeUndefined();
    });

    it('frees the slot of the entity open orders', async () => {
      const pending = order();
      await setup({ orders: [pending] });

      await service.remove(actor, pending.id);

      const open = prisma.state.orders.filter(
        (item) =>
          item.beneficiaryEntityId === 40 &&
          [
            ORDER_STATUS_ID[ORDER_STATUS.PENDING],
            ORDER_STATUS_ID[ORDER_STATUS.IN_PROGRESS],
          ].includes(item.statusId),
      );
      expect(open).toHaveLength(0);
    });

    it('answers 404 for an unknown order, without audit', async () => {
      await setup({});

      await expect(service.remove(actor, 999)).rejects.toBeInstanceOf(NotFoundException);
      expect(auditMock.record).not.toHaveBeenCalled();
    });

    it('answers 404 when the order vanished while waiting for the locks', async () => {
      const pending = order();
      await setup({ orders: [pending] });
      const findUnique = prisma.order.findUnique.getMockImplementation()!;
      prisma.order.findUnique
        .mockImplementationOnce(findUnique)
        .mockImplementationOnce(() => Promise.resolve(null));

      await expect(service.remove(actor, pending.id)).rejects.toBeInstanceOf(NotFoundException);
      expect(auditMock.record).not.toHaveBeenCalled();
    });
  });

  describe('remove with stock return', () => {
    it('gives a reserved food its quantity back and makes it active again', async () => {
      const inProgress = order({
        status: ORDER_STATUS.IN_PROGRESS,
        type: OrderType.TOTAL,
        quantity: new Prisma.Decimal(5),
      });
      await setup({
        foods: [fakeFood({ statusId: FOOD_STATUS_ID[FOOD_STATUS.RESERVED] })],
        orders: [inProgress],
      });

      await service.remove(actor, inProgress.id);

      expect(orderOf(inProgress.id)).toBeUndefined();
      expect(foodOf().quantity.toNumber()).toBe(5);
      expect(foodOf().statusId).toBe(FOOD_STATUS_ID[FOOD_STATUS.ACTIVE]);
    });

    it('adds to an active food and the pending total order follows the new stock', async () => {
      const inProgress = order({
        status: ORDER_STATUS.IN_PROGRESS,
        quantity: new Prisma.Decimal(2),
      });
      const total = order({ type: OrderType.TOTAL, quantity: new Prisma.Decimal(3) });
      const partial = order({ quantity: new Prisma.Decimal(1) });
      await setup({
        foods: [fakeFood({ quantity: new Prisma.Decimal(3) })],
        orders: [inProgress, total, partial],
      });

      await service.remove(actor, inProgress.id);

      expect(foodOf().quantity.toNumber()).toBe(5);
      expect(foodOf().statusId).toBe(FOOD_STATUS_ID[FOOD_STATUS.ACTIVE]);
      expect(orderOf(total.id)!.quantity.toNumber()).toBe(5);
      expect(orderOf(total.id)!.quantityUpdatedAt).toBeInstanceOf(Date);
      expect(orderOf(total.id)!.statusId).toBe(ORDER_STATUS_ID[ORDER_STATUS.PENDING]);
      expect(orderOf(partial.id)).toMatchObject({
        statusId: ORDER_STATUS_ID[ORDER_STATUS.PENDING],
        quantityUpdatedAt: null,
      });
      expect(orderOf(partial.id)!.quantity.toNumber()).toBe(1);
    });

    it('gives nothing back to a soft-deleted food', async () => {
      const inProgress = order({
        status: ORDER_STATUS.IN_PROGRESS,
        quantity: new Prisma.Decimal(2),
      });
      await setup({
        foods: [fakeFood({ deleted: true, statusId: FOOD_STATUS_ID[FOOD_STATUS.RESERVED] })],
        orders: [inProgress],
      });

      await service.remove(actor, inProgress.id);

      expect(orderOf(inProgress.id)).toBeUndefined();
      expect(foodOf().quantity.toNumber()).toBe(0);
      expect(foodOf().statusId).toBe(FOOD_STATUS_ID[FOOD_STATUS.RESERVED]);
      expect(auditEntry()).toMatchObject({
        details: expect.objectContaining({ returnedQuantity: '0.00' }),
      });
    });

    it('uses the status read after the locks', async () => {
      const target = order({ status: ORDER_STATUS.IN_PROGRESS, quantity: new Prisma.Decimal(2) });
      await setup({ foods: [fakeFood({ quantity: new Prisma.Decimal(2) })], orders: [target] });
      prisma.$queryRaw.mockImplementation((strings: TemplateStringsArray) => {
        if (strings.join('?').includes('FROM food')) {
          prisma.state.orders[0].statusId = ORDER_STATUS_ID[ORDER_STATUS.CANCELLED];
        }
        return Promise.resolve([{ id: 30 }]);
      });

      await service.remove(actor, target.id);

      expect(foodOf().quantity.toNumber()).toBe(2);
    });
  });

  describe('audit', () => {
    it('records the deleted order without personal data', async () => {
      const inProgress = order({
        status: ORDER_STATUS.IN_PROGRESS,
        quantity: new Prisma.Decimal(2),
        orderDate: new Date('2026-11-05T01:00:00.000Z'),
      });
      await setup({
        foods: [fakeFood({ unit: { name: 'Quilograma', abbreviation: 'kg' } })],
        orders: [inProgress],
      });

      await service.remove(actor, inProgress.id);

      expect(auditEntry()).toEqual({
        administrator: actor,
        action: 'order.delete',
        entityType: 'Order',
        entityId: inProgress.id,
        details: {
          food: { id: 100, name: 'Arroz, integral' },
          beneficiaryEntity: { id: 40, companyName: 'Associação Esperança de Birigui' },
          establishment: { id: 30, companyName: 'Mercado Bom Preço Ltda' },
          status: ORDER_STATUS.IN_PROGRESS,
          quantity: '2.00',
          unit: 'kg',
          orderDate: '2026-11-05T01:00:00.000Z',
          returnedQuantity: '2.00',
        },
      });
    });

    it('keeps the order and the stock when the audit fails', async () => {
      const inProgress = order({
        status: ORDER_STATUS.IN_PROGRESS,
        quantity: new Prisma.Decimal(2),
      });
      await setup({
        foods: [fakeFood({ statusId: FOOD_STATUS_ID[FOOD_STATUS.RESERVED] })],
        orders: [inProgress],
      });
      auditMock.record.mockRejectedValueOnce(new Error('audit down'));

      await expect(service.remove(actor, inProgress.id)).rejects.toThrow('audit down');

      expect(orderOf(inProgress.id)).toBeDefined();
      expect(foodOf().quantity.toNumber()).toBe(0);
      expect(foodOf().statusId).toBe(FOOD_STATUS_ID[FOOD_STATUS.RESERVED]);
    });
  });
});
