import { Module } from '@nestjs/common';

import { JobsModule } from '../jobs/jobs.module';
import { MailModule } from '../mail/mail.module';
import { AdminAdministratorsModule } from './administrators/admin-administrators.module';
import { AdminDashboardModule } from './dashboard/admin-dashboard.module';
import { AdminFoodsModule } from './foods/admin-foods.module';
import { AdminInstitutionsModule } from './institutions/admin-institutions.module';
import { AdminJobsController } from './jobs/admin-jobs.controller';
import { AdminListsModule } from './lists/admin-lists.module';
import { AdminOrdersModule } from './orders/admin-orders.module';
import { AdminSuggestionsModule } from './suggestions/admin-suggestions.module';

@Module({
  imports: [
    JobsModule,
    MailModule,
    AdminAdministratorsModule,
    AdminDashboardModule,
    AdminFoodsModule,
    AdminInstitutionsModule,
    AdminListsModule,
    AdminOrdersModule,
    AdminSuggestionsModule,
  ],
  controllers: [AdminJobsController],
})
export class AdminModule {}
