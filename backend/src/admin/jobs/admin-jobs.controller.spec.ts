import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@thallesp/nestjs-better-auth', () => ({
  Session: () => () => undefined,
}));

import { PATH_METADATA } from '@nestjs/common/constants';

import { ROLE } from '../../auth/roles.constants';
import { ROLES_KEY } from '../../auth/roles.guard';
import { JOB_NOT_FOUND } from '../../jobs/jobs.constants';
import { JobsService } from '../../jobs/jobs.service';
import { OrderRemindersService } from '../../jobs/order-reminders.service';
import type { PrismaService } from '../../prisma/prisma.service';
import type { N8nWebhookClient } from '../../whatsapp/n8n-webhook.client';
import { AdminJobsController } from './admin-jobs.controller';

describe('AdminJobsController', () => {
  const session = {
    user: { id: '7', name: 'Ana Admin', email: 'ana@foodshare.local' },
  } as never;
  const record = jest.fn((_tx: unknown, _entry: unknown) => Promise.resolve());
  const tx = { marker: 'tx' };
  const prisma = {
    $transaction: (fn: (client: unknown) => Promise<unknown>) => fn(tx),
  } as unknown as PrismaService;
  let jobs: JobsService;
  let controller: AdminJobsController;

  beforeEach(() => {
    record.mockClear();
    jobs = new JobsService();
    controller = new AdminJobsController(jobs, { record }, prisma);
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

  it('lives under /admin/jobs and requires the Administrator role', () => {
    expect(Reflect.getMetadata(PATH_METADATA, AdminJobsController)).toBe('admin/jobs');
    expect(Reflect.getMetadata(ROLES_KEY, AdminJobsController)).toEqual([ROLE.ADMINISTRATOR]);
  });
});
