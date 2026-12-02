import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

import { OrderReminderKind, Prisma } from '../../generated/prisma/client';
import { brasiliaMidnight, dateInBrasilia, daysBefore } from '../foods/food-dates';
import { orderStatusId } from '../foods/food-order-effects';
import { ORDER_STATUS } from '../orders/orders.constants';
import { PrismaService } from '../prisma/prisma.service';
import { N8nWebhookClient } from '../whatsapp/n8n-webhook.client';
import { publicInstitutionName } from '../whatsapp/public-institution-name';
import { ReminderPayload } from '../whatsapp/reminder-payload';
import {
  invalidWhatsappPhone,
  whatsappRemindersDisabled,
  whatsappRemindersMisconfigured,
  whatsappWebhookFailed,
} from '../whatsapp/whatsapp.errors';
import { toWhatsappNumber } from '../whatsapp/whatsapp-phone';
import {
  ENTITY_REMINDERS_JOB,
  ESTABLISHMENT_REMINDERS_JOB,
  REMINDER_WINDOWS,
} from './jobs.constants';
import { JobResult, JobsService } from './jobs.service';

const INSTITUTION_SELECT = {
  select: { tradeName: true, companyName: true, institutionalPhone: true },
} as const;

const REMINDER_ORDER_SELECT = {
  id: true,
  quantity: true,
  food: {
    select: {
      catalogItem: { select: { name: true } },
      measurementUnit: { select: { abbreviation: true } },
    },
  },
  establishment: INSTITUTION_SELECT,
  beneficiaryEntity: INSTITUTION_SELECT,
} satisfies Prisma.OrderSelect;

type ReminderOrder = Prisma.OrderGetPayload<{ select: typeof REMINDER_ORDER_SELECT }>;

type Outcome = 'sent' | 'skipped' | 'failed' | 'stale';

interface WebhookTarget {
  url: string;
  secret: string;
  frontendUrl: string;
}

const ESTABLISHMENT_KINDS = [OrderReminderKind.ESTABLISHMENT_DAY_5];

const ENTITY_KINDS = [OrderReminderKind.ENTITY_DAY_3, OrderReminderKind.ENTITY_DAY_7];

function isEstablishmentKind(kind: OrderReminderKind): boolean {
  return kind === OrderReminderKind.ESTABLISHMENT_DAY_5;
}

function formatQuantity(quantity: ReminderOrder['quantity']): string {
  return Number(quantity).toLocaleString('pt-BR', {
    maximumFractionDigits: 2,
    useGrouping: false,
  });
}

export const TEST_REMINDER_ORDER_ID = 0;

const TEST_REMINDER_ORDER: ReminderOrder = {
  id: TEST_REMINDER_ORDER_ID,
  quantity: new Prisma.Decimal('2.5'),
  food: {
    catalogItem: { name: 'Arroz' },
    measurementUnit: { abbreviation: 'kg' },
  },
  establishment: { tradeName: 'Padaria Pão Bom', companyName: '', institutionalPhone: '' },
  beneficiaryEntity: { tradeName: 'Lar Esperança', companyName: '', institutionalPhone: '' },
};

function parties(kind: OrderReminderKind, order: ReminderOrder) {
  return isEstablishmentKind(kind)
    ? { recipient: order.establishment, counterpart: order.beneficiaryEntity }
    : { recipient: order.beneficiaryEntity, counterpart: order.establishment };
}

function buildPayload(
  kind: OrderReminderKind,
  order: ReminderOrder,
  phone: string,
  orderUrl: string,
): ReminderPayload {
  const { recipient, counterpart } = parties(kind, order);
  return {
    kind,
    phone,
    institutionName: publicInstitutionName(recipient),
    counterpartName: publicInstitutionName(counterpart),
    foodName: order.food.catalogItem.name,
    quantity: formatQuantity(order.quantity),
    unit: order.food.measurementUnit.abbreviation,
    orderId: order.id,
    orderUrl,
  };
}

@Injectable()
export class OrderRemindersService implements OnModuleInit {
  private readonly logger = new Logger(OrderRemindersService.name);
  private running: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly webhook: N8nWebhookClient,
  ) {}

  onModuleInit(): void {
    this.jobs.register(ESTABLISHMENT_REMINDERS_JOB, () => this.runEstablishmentReminders());
    this.jobs.register(ENTITY_REMINDERS_JOB, () => this.runEntityReminders());
  }

  runEstablishmentReminders(now: Date = new Date()): Promise<JobResult> {
    return this.exclusive(() => this.runKinds('Establishment', ESTABLISHMENT_KINDS, now));
  }

  runEntityReminders(now: Date = new Date()): Promise<JobResult> {
    return this.exclusive(() => this.runKinds('Entity', ENTITY_KINDS, now));
  }

  async sendTestReminder(kind: OrderReminderKind, rawPhone: string): Promise<ReminderPayload> {
    const phone = toWhatsappNumber(rawPhone);
    if (!phone) throw invalidWhatsappPhone();

    const config = this.webhook.config();
    if (config.state === 'disabled') throw whatsappRemindersDisabled();
    if (config.state === 'misconfigured') throw whatsappRemindersMisconfigured(config.missing);

    const payload = buildPayload(kind, TEST_REMINDER_ORDER, phone, `${config.frontendUrl}/pedidos`);
    if (!(await this.webhook.send(config.url, config.secret, payload))) {
      throw whatsappWebhookFailed();
    }
    this.logger.log(`Test reminder ${kind} sent.`);
    return payload;
  }

  private exclusive(task: () => Promise<JobResult>): Promise<JobResult> {
    const result = this.running.then(task);
    this.running = result.catch(() => undefined);
    return result;
  }

  private async runKinds(label: string, kinds: OrderReminderKind[], now: Date): Promise<JobResult> {
    const config = this.webhook.config();
    if (config.state === 'disabled') {
      this.logger.log(
        `${label} reminders skipped: WhatsApp reminders are disabled (N8N_WEBHOOK_URL is empty).`,
      );
      return { affected: 0 };
    }
    if (config.state === 'misconfigured') {
      this.logger.error(
        `${label} reminders skipped: WhatsApp reminders are misconfigured (${config.missing.join(', ')} not set).`,
      );
      return { affected: 0 };
    }

    this.logger.log(`${label} reminders started.`);
    const counts: Record<Outcome, number> = { sent: 0, skipped: 0, failed: 0, stale: 0 };
    const today = dateInBrasilia(now);

    for (const kind of kinds) {
      const statusId = await orderStatusId(
        this.prisma,
        isEstablishmentKind(kind) ? ORDER_STATUS.PENDING : ORDER_STATUS.IN_PROGRESS,
      );
      const window = REMINDER_WINDOWS[kind];
      const range = {
        gte: brasiliaMidnight(daysBefore(today, window.to)),
        lt: brasiliaMidnight(daysBefore(today, window.from - 1)),
      };

      const orders = await this.prisma.order.findMany({
        where: {
          statusId,
          deleted: false,
          ...(isEstablishmentKind(kind) ? { orderDate: range } : { acceptedAt: range }),
          reminders: { none: { kind } },
          establishment: { deleted: false },
          beneficiaryEntity: { deleted: false },
        },
        select: REMINDER_ORDER_SELECT,
        orderBy: { id: 'asc' },
      });

      for (const order of orders) {
        counts[await this.remind(kind, order, statusId, config)]++;
      }
    }

    this.logger.log(
      `${label} reminders finished: ${counts.sent} sent, ${counts.skipped} skipped, ` +
        `${counts.failed} failed.`,
    );
    return { affected: counts.sent };
  }

  private async remind(
    kind: OrderReminderKind,
    order: ReminderOrder,
    statusId: number,
    target: WebhookTarget,
  ): Promise<Outcome> {
    const label = `Order ${order.id}: ${kind}`;
    try {
      const { recipient } = parties(kind, order);

      const phone = toWhatsappNumber(recipient.institutionalPhone);
      if (!phone) {
        this.logger.log(`${label} skipped: institutional phone is not a mobile number.`);
        return 'skipped';
      }

      const stillOpen = await this.prisma.order.count({
        where: { id: order.id, statusId, deleted: false },
      });
      if (stillOpen === 0) return 'stale';

      const payload = buildPayload(kind, order, phone, `${target.frontendUrl}/pedidos/${order.id}`);
      if (!(await this.webhook.send(target.url, target.secret, payload))) return 'failed';

      const { count } = await this.prisma.orderReminder.createMany({
        data: [{ orderId: order.id, kind }],
        skipDuplicates: true,
      });
      return count === 1 ? 'sent' : 'stale';
    } catch (error) {
      this.logger.error(`${label} failed`, error instanceof Error ? error.stack : String(error));
      return 'failed';
    }
  }
}
