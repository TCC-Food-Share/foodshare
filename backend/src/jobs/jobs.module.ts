import { Module } from '@nestjs/common';

import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { DailyJobsService } from './daily-jobs.service';
import { JobsService } from './jobs.service';
import { OrderExpirationService } from './order-expiration.service';
import { OrderRemindersService } from './order-reminders.service';
import { UnverifiedAccountsCleanupService } from './unverified-accounts-cleanup.service';

@Module({
  imports: [WhatsappModule],
  providers: [
    JobsService,
    UnverifiedAccountsCleanupService,
    OrderExpirationService,
    OrderRemindersService,
    DailyJobsService,
  ],
  exports: [JobsService, OrderRemindersService],
})
export class JobsModule {}
