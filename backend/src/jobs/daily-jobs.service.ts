import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { BRASILIA_TIME_ZONE } from '../foods/food-dates';
import {
  DAILY_JOBS,
  DAILY_JOBS_CRON,
  ENTITY_REMINDERS_JOB,
  ESTABLISHMENT_REMINDERS_JOB,
  ORDER_EXPIRATION_JOB,
} from './jobs.constants';
import { JobResult } from './jobs.service';
import { OrderExpirationService } from './order-expiration.service';
import { OrderRemindersService } from './order-reminders.service';

interface DailyStep {
  name: string;
  run: () => Promise<JobResult>;
}

@Injectable()
export class DailyJobsService {
  private readonly logger = new Logger(DailyJobsService.name);

  constructor(
    private readonly orderExpiration: OrderExpirationService,
    private readonly orderReminders: OrderRemindersService,
  ) {}

  @Cron(DAILY_JOBS_CRON, { name: DAILY_JOBS, timeZone: BRASILIA_TIME_ZONE })
  async run(): Promise<void> {
    for (const step of this.steps()) {
      try {
        await step.run();
      } catch (error) {
        this.logger.error(
          `Daily step ${step.name} failed`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  private steps(): DailyStep[] {
    return [
      { name: ORDER_EXPIRATION_JOB, run: () => this.orderExpiration.run() },
      {
        name: ESTABLISHMENT_REMINDERS_JOB,
        run: () => this.orderReminders.runEstablishmentReminders(),
      },
      { name: ENTITY_REMINDERS_JOB, run: () => this.orderReminders.runEntityReminders() },
    ];
  }
}
