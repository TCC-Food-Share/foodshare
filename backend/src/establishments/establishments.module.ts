import { Module } from '@nestjs/common';

import { AccountDeletionModule } from '../account-deletion/account-deletion.module';
import { InstitutionsCoreModule } from '../institutions/institutions-core.module';
import { EstablishmentDashboardController } from './dashboard/establishment-dashboard.controller';
import { EstablishmentDashboardService } from './dashboard/establishment-dashboard.service';
import { EstablishmentsController } from './establishments.controller';
import { EstablishmentsService } from './establishments.service';

@Module({
  imports: [AccountDeletionModule, InstitutionsCoreModule],
  controllers: [EstablishmentDashboardController, EstablishmentsController],
  providers: [EstablishmentDashboardService, EstablishmentsService],
})
export class EstablishmentsModule {}
