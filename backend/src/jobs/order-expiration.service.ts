import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

import { OrderCancelledBy } from '../../generated/prisma/client';
import { SYSTEM_CANCELLATION_REASON } from '../catalog/cancellation-reasons.constants';
import {
  brasiliaMidnight,
  dateInBrasilia,
  daysBefore,
  startOfTodayInBrasiliaUtc,
} from '../foods/food-dates';
import { lockFood, orderStatusId } from '../foods/food-order-effects';
import { ORDER_STATUS } from '../orders/orders.constants';
import { PrismaService } from '../prisma/prisma.service';
import { ORDER_EXPIRATION_DAYS, ORDER_EXPIRATION_JOB } from './jobs.constants';
import { JobResult, JobsService } from './jobs.service';

interface ExpirationContext {
  pendingId: number;
  cancelledId: number;
  foodExpiredReasonId: number;
  orderExpiredReasonId: number;
  expiredBefore: Date;
  orderCutoff: Date;
}

interface FoodOutcome {
  foodExpired: number;
  orderExpired: number;
}

@Injectable()
export class OrderExpirationService implements OnModuleInit {
  private readonly logger = new Logger(OrderExpirationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register(ORDER_EXPIRATION_JOB, () => this.run());
  }

  async run(now: Date = new Date()): Promise<JobResult> {
    this.logger.log('Order expiration started.');
    const context = await this.loadContext(now);

    const candidates = await this.prisma.order.findMany({
      where: {
        statusId: context.pendingId,
        OR: [
          { food: { expirationDate: { lt: context.expiredBefore } } },
          { orderDate: { lt: context.orderCutoff } },
        ],
      },
      distinct: ['foodId'],
      select: { foodId: true },
      orderBy: { foodId: 'asc' },
    });

    let foodExpired = 0;
    let orderExpired = 0;
    let failedFoods = 0;
    for (const { foodId } of candidates) {
      try {
        const outcome = await this.expireFoodOrders(foodId, context);
        foodExpired += outcome.foodExpired;
        orderExpired += outcome.orderExpired;
      } catch (error) {
        failedFoods++;
        this.logger.error(
          `Could not expire orders of food ${foodId}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }

    const affected = foodExpired + orderExpired;
    this.logger.log(
      `Order expiration finished: ${affected} cancelled (food expired: ${foodExpired}, ` +
        `no response: ${orderExpired}, failed foods: ${failedFoods}).`,
    );
    return { affected };
  }

  private async loadContext(now: Date): Promise<ExpirationContext> {
    const [pendingId, cancelledId, foodExpiredReason, orderExpiredReason] = await Promise.all([
      orderStatusId(this.prisma, ORDER_STATUS.PENDING),
      orderStatusId(this.prisma, ORDER_STATUS.CANCELLED),
      this.prisma.cancellationReason.findUniqueOrThrow({
        where: { name: SYSTEM_CANCELLATION_REASON.FOOD_EXPIRED, isSystem: true },
      }),
      this.prisma.cancellationReason.findUniqueOrThrow({
        where: { name: SYSTEM_CANCELLATION_REASON.ORDER_EXPIRED, isSystem: true },
      }),
    ]);
    return {
      pendingId,
      cancelledId,
      foodExpiredReasonId: foodExpiredReason.id,
      orderExpiredReasonId: orderExpiredReason.id,
      expiredBefore: startOfTodayInBrasiliaUtc(now),
      orderCutoff: brasiliaMidnight(daysBefore(dateInBrasilia(now), ORDER_EXPIRATION_DAYS - 1)),
    };
  }

  private expireFoodOrders(foodId: number, context: ExpirationContext): Promise<FoodOutcome> {
    return this.prisma.$transaction(async (tx) => {
      await lockFood(tx, foodId);
      const food = await tx.food.findUniqueOrThrow({
        where: { id: foodId },
        select: { expirationDate: true },
      });
      const cancel = {
        statusId: context.cancelledId,
        cancelledBy: OrderCancelledBy.SYSTEM,
      };

      if (food.expirationDate < context.expiredBefore) {
        const { count } = await tx.order.updateMany({
          where: { foodId, statusId: context.pendingId },
          data: { ...cancel, cancellationReasonId: context.foodExpiredReasonId },
        });
        return { foodExpired: count, orderExpired: 0 };
      }

      const { count } = await tx.order.updateMany({
        where: { foodId, statusId: context.pendingId, orderDate: { lt: context.orderCutoff } },
        data: { ...cancel, cancellationReasonId: context.orderExpiredReasonId },
      });
      return { foodExpired: 0, orderExpired: count };
    });
  }
}
