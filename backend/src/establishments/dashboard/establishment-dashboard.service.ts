import { Injectable, NotFoundException } from '@nestjs/common';

import { Prisma } from '../../../generated/prisma/client';
import { publicName } from '../../common/institution-public';
import { dateInBrasilia, startOfTodayUtc } from '../../foods/food-dates';
import { FOOD_STATUS } from '../../foods/foods.constants';
import { ORDER_STATUS } from '../../orders/orders.constants';
import { PrismaService } from '../../prisma/prisma.service';
import type {
  EstablishmentDashboardDto,
  EstablishmentDashboardMonthDto,
  ExpiringFoodDto,
  WaitingOrderDto,
} from './establishment-dashboard.dto';

export const DASHBOARD_MONTHS = 6;
export const EXPIRING_WINDOW_DAYS = 3;
export const DASHBOARD_LIST_SIZE = 5;

const DAY_MS = 86_400_000;

const FOOD_KEYS = {
  [FOOD_STATUS.ACTIVE]: 'active',
  [FOOD_STATUS.RESERVED]: 'reserved',
  [FOOD_STATUS.INACTIVE]: 'inactive',
} as const;

const ORDER_KEYS = {
  [ORDER_STATUS.PENDING]: 'pending',
  [ORDER_STATUS.IN_PROGRESS]: 'inProgress',
  [ORDER_STATUS.REJECTED]: 'rejected',
  [ORDER_STATUS.DONATED]: 'donated',
  [ORDER_STATUS.CANCELLED]: 'cancelled',
} as const;

type MonthRow = Record<keyof EstablishmentDashboardMonthDto, string | number>;

const brasiliaMonth = (column: Prisma.Sql) =>
  Prisma.sql`date_trunc('month', ${column} AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')`;

/** DT65: calendar days in Brasília between the order and today. */
export function calendarDaysSince(instant: Date, now: Date = new Date()): number {
  const from = Date.parse(dateInBrasilia(instant));
  const to = Date.parse(dateInBrasilia(now));
  return Math.round((to - from) / DAY_MS);
}

@Injectable()
export class EstablishmentDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: number): Promise<EstablishmentDashboardDto> {
    const establishment = await this.prisma.establishment.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!establishment) throw new NotFoundException('Establishment not found.');
    const { id } = establishment;

    const [foods, orders, availableFoods, expiredActiveFoods, beneficiaries, monthly] =
      await Promise.all([
        this.foodsByStatus(id),
        this.ordersByStatus(id),
        this.prisma.food.count({
          where: {
            establishmentId: id,
            deleted: false,
            status: { name: FOOD_STATUS.ACTIVE },
            expirationDate: { gte: startOfTodayUtc() },
            quantity: { gt: 0 },
          },
        }),
        this.prisma.food.count({
          where: {
            establishmentId: id,
            deleted: false,
            status: { name: FOOD_STATUS.ACTIVE },
            expirationDate: { lt: startOfTodayUtc() },
          },
        }),
        this.prisma.order.groupBy({
          by: ['beneficiaryEntityId'],
          where: { establishmentId: id, deleted: false, status: { name: ORDER_STATUS.DONATED } },
        }),
        this.monthly(id),
      ]);
    const [expiringFoods, waitingOrders] = await Promise.all([
      this.expiringFoods(id),
      this.waitingOrders(id),
    ]);

    return {
      totals: {
        availableFoods,
        pendingOrders: orders.pending,
        inProgressOrders: orders.inProgress,
        donatedOrders: orders.donated,
        beneficiariesServed: beneficiaries.length,
        expiredActiveFoods,
      },
      foods,
      orders,
      monthly,
      expiringFoods,
      waitingOrders,
    };
  }

  private async foodsByStatus(establishmentId: number) {
    const foods = { active: 0, reserved: 0, inactive: 0 };
    const [statuses, groups] = await Promise.all([
      this.prisma.foodStatus.findMany({ select: { id: true, name: true } }),
      this.prisma.food.groupBy({
        by: ['statusId'],
        where: { establishmentId, deleted: false },
        _count: { _all: true },
      }),
    ]);
    for (const group of groups) {
      const name = statuses.find((status) => status.id === group.statusId)?.name;
      const key = FOOD_KEYS[name as keyof typeof FOOD_KEYS];
      if (key) foods[key] = group._count._all;
    }
    return foods;
  }

  private async ordersByStatus(establishmentId: number) {
    const orders = { pending: 0, inProgress: 0, rejected: 0, donated: 0, cancelled: 0 };
    const [statuses, groups] = await Promise.all([
      this.prisma.orderStatus.findMany({ select: { id: true, name: true } }),
      this.prisma.order.groupBy({
        by: ['statusId'],
        where: { establishmentId, deleted: false },
        _count: { _all: true },
      }),
    ]);
    for (const group of groups) {
      const name = statuses.find((status) => status.id === group.statusId)?.name;
      const key = ORDER_KEYS[name as keyof typeof ORDER_KEYS];
      if (key) orders[key] = group._count._all;
    }
    return orders;
  }

  private async monthly(establishmentId: number): Promise<EstablishmentDashboardMonthDto[]> {
    const rows = await this.prisma.$queryRaw<MonthRow[]>(Prisma.sql`
      WITH months AS (
        SELECT generate_series(
          date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')
            - make_interval(months => ${DASHBOARD_MONTHS - 1}),
          date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo'),
          interval '1 month'
        ) AS month
      )
      SELECT
        to_char(m.month, 'YYYY-MM') AS month,
        (SELECT count(*)::int FROM food f
          WHERE f."establishmentId" = ${establishmentId} AND f.deleted = false
            AND ${brasiliaMonth(Prisma.sql`f."publishedAt"`)} = m.month) AS "foods",
        (SELECT count(*)::int FROM "order" o
          WHERE o."establishmentId" = ${establishmentId} AND o.deleted = false
            AND ${brasiliaMonth(Prisma.sql`o."orderDate"`)} = m.month) AS "orders",
        (SELECT count(*)::int FROM "order" o
          JOIN order_status s ON s.id = o."statusId"
          WHERE o."establishmentId" = ${establishmentId} AND o.deleted = false
            AND s.name = ${ORDER_STATUS.DONATED}
            AND ${brasiliaMonth(Prisma.sql`o."orderDate"`)} = m.month) AS "donations"
      FROM months m
      ORDER BY m.month
    `);
    return rows.map((row) => ({
      month: String(row.month),
      foods: Number(row.foods),
      orders: Number(row.orders),
      donations: Number(row.donations),
    }));
  }

  private async expiringFoods(establishmentId: number): Promise<ExpiringFoodDto[]> {
    const today = startOfTodayUtc();
    const limit = new Date(today.getTime() + EXPIRING_WINDOW_DAYS * DAY_MS);
    const rows = await this.prisma.food.findMany({
      where: {
        establishmentId,
        deleted: false,
        status: { name: { in: [FOOD_STATUS.ACTIVE, FOOD_STATUS.RESERVED] } },
        expirationDate: { gte: today, lte: limit },
      },
      orderBy: [{ expirationDate: 'asc' }, { id: 'asc' }],
      take: DASHBOARD_LIST_SIZE,
      select: {
        id: true,
        quantity: true,
        expirationDate: true,
        catalogItem: { select: { name: true } },
        measurementUnit: { select: { abbreviation: true } },
        status: { select: { name: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.catalogItem.name,
      quantity: row.quantity.toString(),
      unit: row.measurementUnit.abbreviation,
      status: row.status.name,
      expirationDate: row.expirationDate,
    }));
  }

  private async waitingOrders(establishmentId: number): Promise<WaitingOrderDto[]> {
    const rows = await this.prisma.order.findMany({
      where: { establishmentId, deleted: false, status: { name: ORDER_STATUS.PENDING } },
      orderBy: [{ orderDate: 'asc' }, { id: 'asc' }],
      take: DASHBOARD_LIST_SIZE,
      select: {
        id: true,
        quantity: true,
        orderDate: true,
        food: {
          select: {
            catalogItem: { select: { name: true } },
            measurementUnit: { select: { abbreviation: true } },
          },
        },
        beneficiaryEntity: { select: { tradeName: true, companyName: true } },
      },
    });
    const now = new Date();
    return rows.map((row) => ({
      id: row.id,
      foodName: row.food.catalogItem.name,
      beneficiaryName: publicName(
        row.beneficiaryEntity.tradeName,
        row.beneficiaryEntity.companyName,
      ),
      quantity: row.quantity.toString(),
      unit: row.food.measurementUnit.abbreviation,
      orderDate: row.orderDate,
      daysWaiting: calendarDaysSince(row.orderDate, now),
    }));
  }
}
