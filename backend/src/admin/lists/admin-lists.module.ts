import { Module } from '@nestjs/common';

import { CatalogModule } from '../../catalog/catalog.module';
import { AdminCancellationReasonsController } from './cancellation-reasons/admin-cancellation-reasons.controller';
import { AdminCancellationReasonsService } from './cancellation-reasons/admin-cancellation-reasons.service';
import { AdminCategoriesController } from './categories/admin-categories.controller';
import { AdminCategoriesService } from './categories/admin-categories.service';
import { AdminFoodItemsController } from './food-items/admin-food-items.controller';
import { AdminFoodItemsService } from './food-items/admin-food-items.service';
import { AdminMeasurementUnitsController } from './measurement-units/admin-measurement-units.controller';
import { AdminMeasurementUnitsService } from './measurement-units/admin-measurement-units.service';

@Module({
  imports: [CatalogModule],
  controllers: [
    AdminCategoriesController,
    AdminFoodItemsController,
    AdminMeasurementUnitsController,
    AdminCancellationReasonsController,
  ],
  providers: [
    AdminCategoriesService,
    AdminFoodItemsService,
    AdminMeasurementUnitsService,
    AdminCancellationReasonsService,
  ],
  exports: [
    AdminCategoriesService,
    AdminFoodItemsService,
    AdminMeasurementUnitsService,
    AdminCancellationReasonsService,
  ],
})
export class AdminListsModule {}
