import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@thallesp/nestjs-better-auth', () => ({
  Session: () => () => undefined,
}));

import { BadRequestException, RequestMethod, ValidationPipe } from '@nestjs/common';
import { HTTP_CODE_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { OrderReminderKind } from '../../../generated/prisma/client';
import { ROLE } from '../../auth/roles.constants';
import { ROLES_KEY } from '../../auth/roles.guard';
import { JOB_NOT_FOUND } from '../../jobs/jobs.constants';
import { JobsService } from '../../jobs/jobs.service';
import { OrderRemindersService } from '../../jobs/order-reminders.service';
import type { TestVerificationEmailService } from '../../mail/test-verification-email.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { N8nWebhookClient } from '../../whatsapp/n8n-webhook.client';
import { AdminJobsController } from './admin-jobs.controller';
import { TestEmailDto } from './dto/test-email.dto';

describe('AdminJobsController', () => {
  const session = {
    user: { id: '7', name: 'Ana Admin', email: 'ana@foodshare.local' },
  } as never;
  const record = jest.fn((_tx: unknown, _entry: unknown) => Promise.resolve());
  const tx = { marker: 'tx' };
  const prisma = {
    $transaction: (fn: (client: unknown) => Promise<unknown>) => fn(tx),
  } as unknown as PrismaService;
  const sendTestReminder = jest.fn<OrderRemindersService['sendTestReminder']>();
  const sendTestEmail = jest.fn<TestVerificationEmailService['send']>();
  let jobs: JobsService;
  let controller: AdminJobsController;

  beforeEach(() => {
    record.mockClear();
    jobs = new JobsService();
    sendTestReminder.mockReset();
    sendTestEmail.mockReset();
    controller = new AdminJobsController(
      jobs,
      { record },
      prisma,
      { sendTestReminder } as unknown as OrderRemindersService,
      { send: sendTestEmail } as unknown as TestVerificationEmailService,
    );
  });

  it('answers JOB_NOT_FOUND for an unknown job and writes no audit', async () => {
    await expect(controller.run(session, 'order-expiration')).rejects.toMatchObject({
      status: 404,
      response: { code: JOB_NOT_FOUND },
    });
    expect(record).not.toHaveBeenCalled();
  });

  it('runs a registered job and audits it', async () => {
    jobs.register('order-expiration', () => Promise.resolve({ affected: 3 }));

    await expect(controller.run(session, 'order-expiration')).resolves.toEqual({
      name: 'order-expiration',
      affected: 3,
    });
    expect(record).toHaveBeenCalledWith(tx, {
      administrator: { id: 7, name: 'Ana Admin', email: 'ana@foodshare.local' },
      action: 'job.run',
      entityType: 'Job',
      entityId: 'order-expiration',
      details: { affected: 3 },
    });
  });

  it.each(['establishment-reminders', 'entity-reminders'])(
    'runs %s with reminders disabled, answering affected 0 and auditing it',
    async (name) => {
      const webhook = { config: () => ({ state: 'disabled' }), send: jest.fn() };
      new OrderRemindersService(
        prisma,
        jobs,
        webhook as unknown as N8nWebhookClient,
      ).onModuleInit();

      await expect(controller.run(session, name)).resolves.toEqual({ name, affected: 0 });
      expect(webhook.send).not.toHaveBeenCalled();
      expect(record).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ action: 'job.run', entityId: name, details: { affected: 0 } }),
      );
    },
  );

  it('sends a test reminder and audits only the kind', async () => {
    const payload = {
      kind: OrderReminderKind.ENTITY_DAY_7,
      phone: '5518999999999',
      institutionName: 'Lar Esperança',
      counterpartName: 'Padaria Pão Bom',
      foodName: 'Arroz',
      quantity: '2,5',
      unit: 'kg',
      orderId: 0,
      orderUrl: 'http://localhost:5173/pedidos',
    };
    sendTestReminder.mockResolvedValue(payload);

    await expect(
      controller.testReminder(session, {
        kind: OrderReminderKind.ENTITY_DAY_7,
        phone: '(18) 99999-9999',
      }),
    ).resolves.toEqual(payload);
    expect(sendTestReminder).toHaveBeenCalledWith(
      OrderReminderKind.ENTITY_DAY_7,
      '(18) 99999-9999',
    );
    expect(record).toHaveBeenCalledWith(tx, {
      administrator: { id: 7, name: 'Ana Admin', email: 'ana@foodshare.local' },
      action: 'job.test_reminder',
      entityType: 'Job',
      entityId: OrderReminderKind.ENTITY_DAY_7,
      details: { kind: OrderReminderKind.ENTITY_DAY_7 },
    });
  });

  it('writes no audit when the test reminder is not sent', async () => {
    sendTestReminder.mockRejectedValue(new Error('webhook down'));

    await expect(
      controller.testReminder(session, {
        kind: OrderReminderKind.ENTITY_DAY_3,
        phone: '18999999999',
      }),
    ).rejects.toThrow('webhook down');
    expect(record).not.toHaveBeenCalled();
  });

  it('exposes POST reminders/test answering 200', () => {
    const handler = AdminJobsController.prototype.testReminder;
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('reminders/test');
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(200);
  });

  it('sends a test confirmation email and audits it without the address', async () => {
    const result = {
      email: 'ana@example.com',
      subject: 'Confirme seu e-mail – Food Share',
      code: '482915',
    };
    sendTestEmail.mockResolvedValue(result);

    await expect(controller.testEmailSend(session, { email: 'ana@example.com' })).resolves.toEqual(
      result,
    );
    expect(sendTestEmail).toHaveBeenCalledWith('ana@example.com');
    expect(record).toHaveBeenCalledWith(tx, {
      administrator: { id: 7, name: 'Ana Admin', email: 'ana@foodshare.local' },
      action: 'job.test_email',
      entityType: 'Job',
      entityId: 'email-verification',
      details: { type: 'email-verification' },
    });
  });

  it('writes no audit when the test email is not sent', async () => {
    sendTestEmail.mockRejectedValue(new Error('resend down'));

    await expect(controller.testEmailSend(session, { email: 'ana@example.com' })).rejects.toThrow(
      'resend down',
    );
    expect(record).not.toHaveBeenCalled();
  });

  it('exposes POST emails/test answering 200', () => {
    const handler = AdminJobsController.prototype.testEmailSend;
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.POST);
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('emails/test');
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(200);
  });

  it('validates the test email body', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const run = (value: unknown) => pipe.transform(value, { type: 'body', metatype: TestEmailDto });

    await expect(run({ email: '  Ana@Example.com ' })).resolves.toEqual({
      email: 'ana@example.com',
    });
    await expect(run({ email: 'nao-e-email' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(run({})).rejects.toBeInstanceOf(BadRequestException);
  });

  it('lives under /admin/jobs and requires the Administrator role', () => {
    expect(Reflect.getMetadata(PATH_METADATA, AdminJobsController)).toBe('admin/jobs');
    expect(Reflect.getMetadata(ROLES_KEY, AdminJobsController)).toEqual([ROLE.ADMINISTRATOR]);
  });
});
