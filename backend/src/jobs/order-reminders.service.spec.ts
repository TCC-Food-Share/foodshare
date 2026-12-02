import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';

import { OrderReminderKind } from '../../generated/prisma/client';
import { ORDER_STATUS } from '../orders/orders.constants';
import { PrismaService } from '../prisma/prisma.service';
import { N8nWebhookClient, WebhookConfig } from '../whatsapp/n8n-webhook.client';
import { ReminderPayload } from '../whatsapp/reminder-payload';
import { ENTITY_REMINDERS_JOB, ESTABLISHMENT_REMINDERS_JOB } from './jobs.constants';
import { JobsService } from './jobs.service';
import { OrderRemindersService } from './order-reminders.service';

type AnyFn = (...args: any[]) => any;

const STATUS_IDS: Record<string, number> = {
  [ORDER_STATUS.PENDING]: 1,
  [ORDER_STATUS.IN_PROGRESS]: 2,
  [ORDER_STATUS.REJECTED]: 3,
  [ORDER_STATUS.DONATED]: 4,
  [ORDER_STATUS.CANCELLED]: 5,
};

const ENABLED: WebhookConfig = {
  state: 'enabled',
  url: 'http://n8n.local/hook',
  secret: 'secret',
  frontendUrl: 'http://localhost:5173',
};

interface FakeInstitution {
  tradeName: string | null;
  companyName: string;
  institutionalPhone: string;
  deleted: boolean;
}

interface FakeOrder {
  id: number;
  statusId: number;
  orderDate: Date;
  acceptedAt: Date | null;
  quantityUpdatedAt: Date | null;
  deleted: boolean;
  quantity: string;
  foodName: string;
  unit: string;
  establishment: FakeInstitution;
  beneficiaryEntity: FakeInstitution;
}

interface Range {
  gte: Date;
  lt: Date;
}

interface OrderWhere {
  id?: number;
  statusId?: number;
  deleted?: boolean;
  orderDate?: Range;
  acceptedAt?: Range;
  reminders?: { none: { kind: OrderReminderKind } };
  establishment?: { deleted: boolean };
  beneficiaryEntity?: { deleted: boolean };
}

function brt(isoLocal: string): Date {
  return new Date(`${isoLocal}-03:00`);
}

function inRange(value: Date | null, range: Range): boolean {
  return value !== null && value >= range.gte && value < range.lt;
}

function createFake() {
  const orders: FakeOrder[] = [];
  const reminders: Array<{ orderId: number; kind: OrderReminderKind }> = [];
  const hooks = {
    afterFindMany: (): void => undefined,
    failCreate: false,
  };

  const hasReminder = (orderId: number, kind: OrderReminderKind) =>
    reminders.some((item) => item.orderId === orderId && item.kind === kind);

  const matches = (order: FakeOrder, where: OrderWhere): boolean => {
    if (where.id !== undefined && order.id !== where.id) return false;
    if (where.statusId !== undefined && order.statusId !== where.statusId) return false;
    if (where.deleted !== undefined && order.deleted !== where.deleted) return false;
    if (where.orderDate && !inRange(order.orderDate, where.orderDate)) return false;
    if (where.acceptedAt && !inRange(order.acceptedAt, where.acceptedAt)) return false;
    if (where.reminders && hasReminder(order.id, where.reminders.none.kind)) return false;
    if (where.establishment && order.establishment.deleted !== where.establishment.deleted) {
      return false;
    }
    if (
      where.beneficiaryEntity &&
      order.beneficiaryEntity.deleted !== where.beneficiaryEntity.deleted
    ) {
      return false;
    }
    return true;
  };

  const select = (institution: FakeInstitution) => ({
    tradeName: institution.tradeName,
    companyName: institution.companyName,
    institutionalPhone: institution.institutionalPhone,
  });

  const prisma = {
    orderStatus: {
      findUniqueOrThrow: jest.fn<AnyFn>(({ where }: { where: { name: string } }) =>
        Promise.resolve({ id: STATUS_IDS[where.name] }),
      ),
    },
    order: {
      findMany: jest.fn<AnyFn>(({ where }: { where: OrderWhere }) => {
        const found = orders
          .filter((order) => matches(order, where))
          .sort((a, b) => a.id - b.id)
          .map((order) => ({
            id: order.id,
            quantity: order.quantity,
            food: {
              catalogItem: { name: order.foodName },
              measurementUnit: { abbreviation: order.unit },
            },
            establishment: select(order.establishment),
            beneficiaryEntity: select(order.beneficiaryEntity),
          }));
        hooks.afterFindMany();
        return Promise.resolve(found);
      }),
      count: jest.fn<AnyFn>(({ where }: { where: OrderWhere }) =>
        Promise.resolve(orders.filter((order) => matches(order, where)).length),
      ),
    },
    orderReminder: {
      createMany: jest.fn<AnyFn>(
        async ({ data }: { data: Array<{ orderId: number; kind: OrderReminderKind }> }) => {
          await Promise.resolve();
          if (hooks.failCreate) throw new Error('database down');
          let count = 0;
          for (const item of data) {
            if (!hasReminder(item.orderId, item.kind)) {
              reminders.push(item);
              count++;
            }
          }
          return { count };
        },
      ),
    },
  };

  const institution = (overrides: Partial<FakeInstitution> = {}): FakeInstitution => ({
    tradeName: null,
    companyName: 'Instituição Ltda',
    institutionalPhone: '(18) 99999-9999',
    deleted: false,
    ...overrides,
  });

  const addOrder = (overrides: Partial<FakeOrder> & { id: number }): FakeOrder => {
    const order: FakeOrder = {
      statusId: STATUS_IDS[ORDER_STATUS.PENDING],
      orderDate: brt('2026-11-01T10:00:00'),
      acceptedAt: null,
      quantityUpdatedAt: null,
      deleted: false,
      quantity: '10',
      foodName: 'Arroz',
      unit: 'kg',
      establishment: institution({
        tradeName: 'Padaria Pão Bom',
        institutionalPhone: '(18) 98888-7777',
      }),
      beneficiaryEntity: institution({
        tradeName: 'Lar Esperança',
        institutionalPhone: '(18) 99999-9999',
      }),
      ...overrides,
    };
    orders.push(order);
    return order;
  };

  const pending = (id: number, orderDate: Date, extra: Partial<FakeOrder> = {}) =>
    addOrder({ id, orderDate, ...extra });

  const inProgress = (id: number, acceptedAt: Date, extra: Partial<FakeOrder> = {}) =>
    addOrder({
      id,
      statusId: STATUS_IDS[ORDER_STATUS.IN_PROGRESS],
      orderDate: new Date(acceptedAt.getTime() - 60 * 60 * 1000),
      acceptedAt,
      ...extra,
    });

  return { prisma, orders, reminders, hooks, institution, addOrder, pending, inProgress };
}

describe('OrderRemindersService', () => {
  let fake: ReturnType<typeof createFake>;
  let config: WebhookConfig;
  let send: jest.Mock<(url: string, secret: string, payload: ReminderPayload) => Promise<boolean>>;
  let jobs: JobsService;
  let service: OrderRemindersService;
  let logs: { log: jest.Mock<AnyFn>; error: jest.Mock<AnyFn> };

  const sentKinds = () =>
    send.mock.calls.map(([, , payload]) => `${payload.orderId}:${payload.kind}`);

  beforeEach(() => {
    fake = createFake();
    config = ENABLED;
    send = jest.fn((_url: string, _secret: string, _payload: ReminderPayload) =>
      Promise.resolve(true),
    );
    const webhook = { config: () => config, send };
    jobs = new JobsService();
    service = new OrderRemindersService(
      fake.prisma as unknown as PrismaService,
      jobs,
      webhook as unknown as N8nWebhookClient,
    );
    logs = {
      log: jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined) as never,
      error: jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined) as never,
    };
  });

  describe('lembrete do estabelecimento (RF74, DT67)', () => {
    it('envia no 5º dia o pedido feito às 15:00 do dia 01', async () => {
      fake.pending(1, brt('2026-11-01T15:00:00'));

      await expect(service.runEstablishmentReminders(brt('2026-11-06T08:00:00'))).resolves.toEqual({
        affected: 1,
      });

      expect(sentKinds()).toEqual(['1:ESTABLISHMENT_DAY_5']);
      expect(fake.reminders).toEqual([{ orderId: 1, kind: OrderReminderKind.ESTABLISHMENT_DAY_5 }]);
    });

    it('não envia no 4º dia', async () => {
      fake.pending(1, brt('2026-11-01T00:05:00'));

      await expect(service.runEstablishmentReminders(brt('2026-11-05T08:00:00'))).resolves.toEqual({
        affected: 0,
      });

      expect(send).not.toHaveBeenCalled();
    });

    it('conta a data de Brasília do pedido feito às 22:30, já dia 02 em UTC', async () => {
      const order = fake.pending(1, brt('2026-11-01T22:30:00'));
      expect(order.orderDate.toISOString()).toBe('2026-11-02T01:30:00.000Z');

      await service.runEstablishmentReminders(brt('2026-11-06T08:00:00'));

      expect(sentKinds()).toEqual(['1:ESTABLISHMENT_DAY_5']);
    });

    it('recupera no 6º dia', async () => {
      fake.pending(1, brt('2026-11-01T10:00:00'));

      await service.runEstablishmentReminders(brt('2026-11-07T08:00:00'));

      expect(sentKinds()).toEqual(['1:ESTABLISHMENT_DAY_5']);
    });

    it('não envia no 7º dia', async () => {
      fake.pending(1, brt('2026-11-01T10:00:00'));

      await service.runEstablishmentReminders(brt('2026-11-08T08:00:00'));

      expect(send).not.toHaveBeenCalled();
    });

    it('não envia para pedido já respondido', async () => {
      for (const [id, status] of [
        [1, ORDER_STATUS.IN_PROGRESS],
        [2, ORDER_STATUS.REJECTED],
        [3, ORDER_STATUS.CANCELLED],
      ] as const) {
        fake.addOrder({ id, statusId: STATUS_IDS[status], orderDate: brt('2026-11-01T10:00:00') });
      }

      await service.runEstablishmentReminders(brt('2026-11-06T08:00:00'));

      expect(send).not.toHaveBeenCalled();
    });

    it('conta da data do pedido mesmo com a quantidade atualizada no 3º dia', async () => {
      fake.pending(1, brt('2026-11-01T10:00:00'), {
        quantityUpdatedAt: brt('2026-11-04T10:00:00'),
      });

      await service.runEstablishmentReminders(brt('2026-11-06T08:00:00'));

      expect(sentKinds()).toEqual(['1:ESTABLISHMENT_DAY_5']);
    });
  });

  describe('lembretes da entidade (RF73, DT67)', () => {
    it('envia o do 3º dia ao pedido aceito às 18:00 do dia 01', async () => {
      fake.inProgress(1, brt('2026-11-01T18:00:00'));

      await expect(service.runEntityReminders(brt('2026-11-04T08:00:00'))).resolves.toEqual({
        affected: 1,
      });

      expect(sentKinds()).toEqual(['1:ENTITY_DAY_3']);
    });

    it('envia o do 7º dia a quem já recebeu o do 3º', async () => {
      fake.inProgress(1, brt('2026-11-01T18:00:00'));
      fake.reminders.push({ orderId: 1, kind: OrderReminderKind.ENTITY_DAY_3 });

      await service.runEntityReminders(brt('2026-11-08T08:00:00'));

      expect(sentKinds()).toEqual(['1:ENTITY_DAY_7']);
    });

    it('não envia no 2º dia', async () => {
      fake.inProgress(1, brt('2026-11-01T00:05:00'));

      await service.runEntityReminders(brt('2026-11-03T08:00:00'));

      expect(send).not.toHaveBeenCalled();
    });

    it('recupera o do 3º dia no 6º dia', async () => {
      fake.inProgress(1, brt('2026-11-01T10:00:00'));

      await service.runEntityReminders(brt('2026-11-06T08:00:00'));

      expect(sentKinds()).toEqual(['1:ENTITY_DAY_3']);
    });

    it('no 7º dia sem nenhum envio manda só o do 7º', async () => {
      fake.inProgress(1, brt('2026-11-01T10:00:00'));

      await service.runEntityReminders(brt('2026-11-08T08:00:00'));

      expect(sentKinds()).toEqual(['1:ENTITY_DAY_7']);
    });

    it('envia o do 7º dia até o 13º e nada no 14º', async () => {
      fake.inProgress(1, brt('2026-11-01T10:00:00'));
      fake.inProgress(2, brt('2026-11-01T10:00:00'));

      await service.runEntityReminders(brt('2026-11-14T08:00:00'));
      expect(sentKinds()).toEqual(['1:ENTITY_DAY_7', '2:ENTITY_DAY_7']);

      send.mockClear();
      fake.inProgress(3, brt('2026-11-01T10:00:00'));
      await service.runEntityReminders(brt('2026-11-15T08:00:00'));
      expect(send).not.toHaveBeenCalled();
    });

    it('não envia para pedido doado ou cancelado', async () => {
      fake.inProgress(1, brt('2026-11-01T10:00:00'), {
        statusId: STATUS_IDS[ORDER_STATUS.DONATED],
      });
      fake.inProgress(2, brt('2026-11-01T10:00:00'), {
        statusId: STATUS_IDS[ORDER_STATUS.CANCELLED],
      });

      await service.runEntityReminders(brt('2026-11-04T08:00:00'));

      expect(send).not.toHaveBeenCalled();
    });

    it('ignora pedido e instituições excluídos logicamente', async () => {
      fake.inProgress(1, brt('2026-11-01T10:00:00'), { deleted: true });
      fake.inProgress(2, brt('2026-11-01T10:00:00'), {
        beneficiaryEntity: fake.institution({ deleted: true }),
      });
      fake.inProgress(3, brt('2026-11-01T10:00:00'), {
        establishment: fake.institution({ deleted: true }),
      });

      await service.runEntityReminders(brt('2026-11-04T08:00:00'));

      expect(send).not.toHaveBeenCalled();
    });
  });

  describe('envio único e falhas (RN42, RN43)', () => {
    it('não reenvia na segunda execução do mesmo dia', async () => {
      fake.inProgress(1, brt('2026-11-01T10:00:00'));
      const now = brt('2026-11-04T08:00:00');

      await service.runEntityReminders(now);
      await expect(service.runEntityReminders(now)).resolves.toEqual({ affected: 0 });

      expect(send).toHaveBeenCalledTimes(1);
    });

    it('não grava quando o webhook falha, e a execução seguinte envia', async () => {
      fake.pending(1, brt('2026-11-01T10:00:00'));
      send.mockResolvedValueOnce(false);

      await expect(service.runEstablishmentReminders(brt('2026-11-06T08:00:00'))).resolves.toEqual({
        affected: 0,
      });
      expect(fake.reminders).toEqual([]);

      await expect(service.runEstablishmentReminders(brt('2026-11-07T08:00:00'))).resolves.toEqual({
        affected: 1,
      });
      expect(fake.reminders).toHaveLength(1);
    });

    it('segue para os próximos quando um envio falha', async () => {
      fake.inProgress(1, brt('2026-11-01T10:00:00'));
      fake.inProgress(2, brt('2026-11-01T10:00:00'));
      fake.inProgress(3, brt('2026-11-01T10:00:00'));
      send.mockImplementation((_url, _secret, payload) => Promise.resolve(payload.orderId !== 2));

      await expect(service.runEntityReminders(brt('2026-11-04T08:00:00'))).resolves.toEqual({
        affected: 2,
      });

      expect(fake.reminders.map((item) => item.orderId)).toEqual([1, 3]);
      expect(logs.log).toHaveBeenCalledWith(
        'Entity reminders finished: 2 sent, 0 skipped, 1 failed.',
      );
    });

    it('não envia quando o status mudou depois da busca', async () => {
      const order = fake.inProgress(1, brt('2026-11-01T10:00:00'));
      fake.hooks.afterFindMany = () => {
        order.statusId = STATUS_IDS[ORDER_STATUS.DONATED];
      };

      await expect(service.runEntityReminders(brt('2026-11-04T08:00:00'))).resolves.toEqual({
        affected: 0,
      });

      expect(send).not.toHaveBeenCalled();
      expect(fake.reminders).toEqual([]);
    });

    it('registra a falha da gravação depois do envio e segue', async () => {
      fake.inProgress(1, brt('2026-11-01T10:00:00'));
      fake.inProgress(2, brt('2026-11-01T10:00:00'));
      fake.hooks.failCreate = true;

      await expect(service.runEntityReminders(brt('2026-11-04T08:00:00'))).resolves.toEqual({
        affected: 0,
      });

      expect(send).toHaveBeenCalledTimes(2);
      expect(logs.error).toHaveBeenCalledWith('Order 1: ENTITY_DAY_3 failed', expect.any(String));
      expect(logs.log).toHaveBeenCalledWith(
        'Entity reminders finished: 0 sent, 0 skipped, 2 failed.',
      );
    });

    it('duas execuções simultâneas enviam cada lembrete uma vez', async () => {
      fake.inProgress(1, brt('2026-11-01T10:00:00'));
      fake.inProgress(2, brt('2026-11-01T10:00:00'));
      const now = brt('2026-11-04T08:00:00');

      const results = await Promise.all([
        service.runEntityReminders(now),
        service.runEntityReminders(now),
      ]);

      expect(results.map((result) => result.affected).sort()).toEqual([0, 2]);
      expect(send).toHaveBeenCalledTimes(2);
    });

    it('não muda nada no pedido', async () => {
      const order = fake.inProgress(1, brt('2026-11-01T10:00:00'));
      const before = structuredClone(order);

      await service.runEntityReminders(brt('2026-11-08T08:00:00'));

      expect(sentKinds()).toEqual(['1:ENTITY_DAY_7']);
      expect(order).toEqual(before);
    });
  });

  describe('configuração, destino e payload', () => {
    it('com o webhook desligado não consulta nem envia', async () => {
      config = { state: 'disabled' };
      fake.pending(1, brt('2026-11-01T10:00:00'));
      fake.inProgress(2, brt('2026-11-03T10:00:00'));

      await expect(service.runEstablishmentReminders(brt('2026-11-06T08:00:00'))).resolves.toEqual({
        affected: 0,
      });
      await expect(service.runEntityReminders(brt('2026-11-06T08:00:00'))).resolves.toEqual({
        affected: 0,
      });

      expect(fake.prisma.order.findMany).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
      expect(logs.log).toHaveBeenCalledWith(
        'Entity reminders skipped: WhatsApp reminders are disabled (N8N_WEBHOOK_URL is empty).',
      );
    });

    it('com configuração incompleta registra erro e não envia', async () => {
      config = { state: 'misconfigured', missing: ['N8N_WEBHOOK_SECRET'] };
      fake.pending(1, brt('2026-11-01T10:00:00'));

      await expect(service.runEstablishmentReminders(brt('2026-11-06T08:00:00'))).resolves.toEqual({
        affected: 0,
      });

      expect(send).not.toHaveBeenCalled();
      expect(logs.error).toHaveBeenCalledWith(
        'Establishment reminders skipped: WhatsApp reminders are misconfigured (N8N_WEBHOOK_SECRET not set).',
      );
    });

    it('pula destinatário com telefone fixo (DT68)', async () => {
      fake.inProgress(1, brt('2026-11-01T10:00:00'), {
        beneficiaryEntity: fake.institution({ institutionalPhone: '(18) 3622-1234' }),
      });

      await expect(service.runEntityReminders(brt('2026-11-04T08:00:00'))).resolves.toEqual({
        affected: 0,
      });

      expect(send).not.toHaveBeenCalled();
      expect(fake.reminders).toEqual([]);
      expect(logs.log).toHaveBeenCalledWith(
        'Order 1: ENTITY_DAY_3 skipped: institutional phone is not a mobile number.',
      );
      expect(logs.log).toHaveBeenCalledWith(
        'Entity reminders finished: 0 sent, 1 skipped, 0 failed.',
      );
    });

    it('monta o payload da entidade com a outra parte (DT70)', async () => {
      fake.inProgress(123, brt('2026-11-01T10:00:00'), { quantity: '2.50' });

      await service.runEntityReminders(brt('2026-11-04T08:00:00'));

      expect(send).toHaveBeenCalledWith('http://n8n.local/hook', 'secret', {
        kind: OrderReminderKind.ENTITY_DAY_3,
        phone: '5518999999999',
        institutionName: 'Lar Esperança',
        counterpartName: 'Padaria Pão Bom',
        foodName: 'Arroz',
        quantity: '2,5',
        unit: 'kg',
        orderId: 123,
        orderUrl: 'http://localhost:5173/pedidos/123',
      });
    });

    it('monta o payload do estabelecimento sem nome fantasia', async () => {
      fake.pending(7, brt('2026-11-01T10:00:00'), {
        quantity: '10.00',
        establishment: fake.institution({
          tradeName: null,
          companyName: 'Pão Bom Ltda',
          institutionalPhone: '(18) 98888-7777',
        }),
      });

      await service.runEstablishmentReminders(brt('2026-11-06T08:00:00'));

      expect(send.mock.calls[0][2]).toMatchObject({
        kind: OrderReminderKind.ESTABLISHMENT_DAY_5,
        phone: '5518988887777',
        institutionName: 'Pão Bom Ltda',
        counterpartName: 'Lar Esperança',
        quantity: '10',
      });
    });

    it('quantidade grande sai sem separador de milhar', async () => {
      fake.pending(1, brt('2026-11-01T10:00:00'), { quantity: '1500.25' });

      await service.runEstablishmentReminders(brt('2026-11-06T08:00:00'));

      expect(send.mock.calls[0][2].quantity).toBe('1500,25');
    });
  });

  describe('lembrete de teste (disparo manual)', () => {
    it('monta o corpo com os dados de exemplo e manda para o celular informado', async () => {
      await expect(
        service.sendTestReminder(OrderReminderKind.ENTITY_DAY_3, '(18) 97777-6666'),
      ).resolves.toEqual({
        kind: OrderReminderKind.ENTITY_DAY_3,
        phone: '5518977776666',
        institutionName: 'Lar Esperança',
        counterpartName: 'Padaria Pão Bom',
        foodName: 'Arroz',
        quantity: '2,5',
        unit: 'kg',
        orderId: 0,
        orderUrl: 'http://localhost:5173/pedidos',
      });
      expect(send).toHaveBeenCalledWith(
        'http://n8n.local/hook',
        'secret',
        expect.objectContaining({ phone: '5518977776666' }),
      );
      expect(fake.prisma.order.findMany).not.toHaveBeenCalled();
      expect(fake.prisma.orderReminder.createMany).not.toHaveBeenCalled();
    });

    it('inverte os nomes no lembrete do estabelecimento', async () => {
      const payload = await service.sendTestReminder(
        OrderReminderKind.ESTABLISHMENT_DAY_5,
        '18977776666',
      );

      expect(payload.institutionName).toBe('Padaria Pão Bom');
      expect(payload.counterpartName).toBe('Lar Esperança');
    });

    it('recusa telefone fixo com INVALID_WHATSAPP_PHONE sem chamar o webhook', async () => {
      await expect(
        service.sendTestReminder(OrderReminderKind.ENTITY_DAY_7, '(18) 3622-1234'),
      ).rejects.toMatchObject({ status: 400, response: { code: 'INVALID_WHATSAPP_PHONE' } });
      expect(send).not.toHaveBeenCalled();
    });

    it('responde WHATSAPP_REMINDERS_DISABLED com o webhook desligado', async () => {
      config = { state: 'disabled' };

      await expect(
        service.sendTestReminder(OrderReminderKind.ENTITY_DAY_7, '18977776666'),
      ).rejects.toMatchObject({ status: 409, response: { code: 'WHATSAPP_REMINDERS_DISABLED' } });
      expect(send).not.toHaveBeenCalled();
    });

    it('responde WHATSAPP_REMINDERS_MISCONFIGURED com variável faltando', async () => {
      config = { state: 'misconfigured', missing: ['N8N_WEBHOOK_SECRET'] };

      await expect(
        service.sendTestReminder(OrderReminderKind.ENTITY_DAY_7, '18977776666'),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'WHATSAPP_REMINDERS_MISCONFIGURED' },
      });
    });

    it('responde WHATSAPP_WEBHOOK_FAILED quando o n8n não aceita', async () => {
      send.mockResolvedValue(false);

      await expect(
        service.sendTestReminder(OrderReminderKind.ENTITY_DAY_3, '18977776666'),
      ).rejects.toMatchObject({ status: 502, response: { code: 'WHATSAPP_WEBHOOK_FAILED' } });
    });
  });

  describe('registro das tarefas', () => {
    it('responde pelos nomes establishment-reminders e entity-reminders', async () => {
      service.onModuleInit();
      fake.pending(1, brt('2026-11-01T10:00:00'));
      jest.useFakeTimers({
        now: brt('2026-11-06T08:00:00'),
        doNotFake: ['nextTick', 'setImmediate'],
      });
      try {
        await expect(jobs.run(ESTABLISHMENT_REMINDERS_JOB)).resolves.toEqual({ affected: 1 });
        await expect(jobs.run(ENTITY_REMINDERS_JOB)).resolves.toEqual({ affected: 0 });
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
