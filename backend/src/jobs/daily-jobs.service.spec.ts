import { describe, expect, it, jest } from '@jest/globals';
import { SCHEDULE_CRON_OPTIONS, SCHEDULER_NAME } from '@nestjs/schedule/dist/schedule.constants';

import { DailyJobsService } from './daily-jobs.service';
import { JobResult } from './jobs.service';
import { OrderExpirationService } from './order-expiration.service';

function serviceWith(run: () => Promise<JobResult>) {
  const orderExpiration = { run: jest.fn(run) };
  const service = new DailyJobsService(orderExpiration as unknown as OrderExpirationService);
  return { service, orderExpiration };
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

  it('roda a expiração de pedidos', async () => {
    const { service, orderExpiration } = serviceWith(() => Promise.resolve({ affected: 2 }));

    await service.run();

    expect(orderExpiration.run).toHaveBeenCalledTimes(1);
  });

  it('registra o erro de uma etapa sem propagar', async () => {
    const { service } = serviceWith(() => Promise.reject(new Error('database down')));
    const logError = jest
      .spyOn(
        (service as unknown as { logger: { error: (message: string, stack?: string) => void } })
          .logger,
        'error',
      )
      .mockImplementation(() => undefined);

    await expect(service.run()).resolves.toBeUndefined();

    expect(logError).toHaveBeenCalledWith('Daily step order-expiration failed', expect.any(String));
  });
});
