import { Module } from '@nestjs/common';

import { DailyJobsService } from './daily-jobs.service';
import { JobsService } from './jobs.service';
import { OrderExpirationService } from './order-expiration.service';
import { UnverifiedAccountsCleanupService } from './unverified-accounts-cleanup.service';

@Module({
  providers: [
    JobsService,
    UnverifiedAccountsCleanupService,
    OrderExpirationService,
    DailyJobsService,
  ],
  exports: [JobsService],
})
export class JobsModule {}
