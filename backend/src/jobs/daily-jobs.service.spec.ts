import { describe, expect, it, jest } from '@jest/globals';
import { SCHEDULE_CRON_OPTIONS, SCHEDULER_NAME } from '@nestjs/schedule/dist/schedule.constants';

import { DailyJobsService } from './daily-jobs.service';
import { JobResult } from './jobs.service';
import { OrderExpirationService } from './order-expiration.service';
import { OrderRemindersService } from './order-reminders.service';

function serviceWith(expiration: () => Promise<JobResult>) {
  const calls: string[] = [];
  const track = (name: string, run: () => Promise<JobResult>) =>
    jest.fn(() => {
      calls.push(name);
      return run();
    });
  const ok = () => Promise.resolve({ affected: 0 });
  const orderExpiration = { run: track('order-expiration', expiration) };
  const orderReminders = {
    runEstablishmentReminders: track('establishment-reminders', ok),
    runEntityReminders: track('entity-reminders', ok),
  };
  const service = new DailyJobsService(
    orderExpiration as unknown as OrderExpirationService,
    orderReminders as unknown as OrderRemindersService,
  );
  return { service, calls };
}

describe('DailyJobsService', () => {
  it('roda todo dia às 08:00 no fuso de Brasília', () => {
    const handler = DailyJobsService.prototype.run;

    expect(Reflect.getMetadata(SCHEDULER_NAME, handler)).toBe('daily-jobs');
    expect(Reflect.getMetadata(SCHEDULE_CRON_OPTIONS, handler)).toMatchObject({
      cronTime: '0 8 * * *',
      timeZone: 'America/Sao_Paulo',
    });
  });

  it('roda a expiração, o lembrete do estabelecimento e os da entidade, nessa ordem', async () => {
    const { service, calls } = serviceWith(() => Promise.resolve({ affected: 2 }));

    await service.run();

    expect(calls).toEqual(['order-expiration', 'establishment-reminders', 'entity-reminders']);
  });

  it('registra o erro de uma etapa sem propagar e segue para as próximas', async () => {
    const { service, calls } = serviceWith(() => Promise.reject(new Error('database down')));
    const logError = jest
      .spyOn(
        (service as unknown as { logger: { error: (message: string, stack?: string) => void } })
          .logger,
        'error',
      )
      .mockImplementation(() => undefined);

    await expect(service.run()).resolves.toBeUndefined();

    expect(logError).toHaveBeenCalledWith('Daily step order-expiration failed', expect.any(String));
    expect(calls).toEqual(['order-expiration', 'establishment-reminders', 'entity-reminders']);
  });
});
