import { Injectable } from '@nestjs/common';

import { Prisma, SuggestionStatus } from '../../../generated/prisma/client';
import { ROLE } from '../../auth/roles.constants';
import { startOfTodayUtc } from '../../foods/food-dates';
import { FOOD_STATUS } from '../../foods/foods.constants';
import { ORDER_STATUS } from '../../orders/orders.constants';
import { PrismaService } from '../../prisma/prisma.service';
import type {
  AdminDashboardDto,
  DashboardActionDto,
  DashboardMonthDto,
} from './admin-dashboard.dto';

export const DASHBOARD_MONTHS = 6;
export const DASHBOARD_RECENT_ACTIONS = 8;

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

type MonthRow = Record<keyof DashboardMonthDto, string | number>;

const brasiliaMonth = (column: Prisma.Sql) =>
  Prisma.sql`date_trunc('month', ${column} AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')`;

function administratorNameOf(details: Prisma.JsonValue): string | null {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return null;
  const administrator = details.administrator;
  if (!administrator || typeof administrator !== 'object' || Array.isArray(administrator)) {
    return null;
  }
  return typeof administrator.name === 'string' ? administrator.name : null;
}

@Injectable()
export class AdminDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<AdminDashboardDto> {
    const [totals, foods, orders, monthly, recentActions] = await Promise.all([
      this.totals(),
      this.foodsByStatus(),
      this.ordersByStatus(),
      this.monthly(),
      this.recentActions(),
    ]);
    return { totals, foods, orders, monthly, recentActions };
  }

  private async totals(): Promise<AdminDashboardDto['totals']> {
    const [
      establishments,
      beneficiaryEntities,
      administrators,
      availableFoods,
      pendingSuggestions,
    ] = await Promise.all([
      this.prisma.establishment.count({ where: { deleted: false } }),
      this.prisma.beneficiaryEntity.count({ where: { deleted: false } }),
      this.prisma.user.count({ where: { deleted: false, role: { name: ROLE.ADMINISTRATOR } } }),
      this.prisma.food.count({
        where: {
          deleted: false,
          status: { name: FOOD_STATUS.ACTIVE },
          expirationDate: { gte: startOfTodayUtc() },
          quantity: { gt: 0 },
          establishment: { deleted: false },
        },
      }),
      this.prisma.suggestion.count({ where: { status: SuggestionStatus.PENDING } }),
    ]);
    return {
      establishments,
      beneficiaryEntities,
      administrators,
      availableFoods,
      pendingSuggestions,
    };
  }

  private async foodsByStatus(): Promise<AdminDashboardDto['foods']> {
    const foods = { active: 0, reserved: 0, inactive: 0, deleted: 0 };
    const [statuses, groups, deleted] = await Promise.all([
      this.prisma.foodStatus.findMany({ select: { id: true, name: true } }),
      this.prisma.food.groupBy({
        by: ['statusId'],
        where: { deleted: false },
        _count: { _all: true },
      }),
      this.prisma.food.count({ where: { deleted: true } }),
    ]);
    for (const group of groups) {
      const name = statuses.find((status) => status.id === group.statusId)?.name;
      const key = FOOD_KEYS[name as keyof typeof FOOD_KEYS];
      if (key) foods[key] = group._count._all;
    }
    foods.deleted = deleted;
    return foods;
  }

  private async ordersByStatus(): Promise<AdminDashboardDto['orders']> {
    const orders = { pending: 0, inProgress: 0, rejected: 0, donated: 0, cancelled: 0 };
    const [statuses, groups] = await Promise.all([
      this.prisma.orderStatus.findMany({ select: { id: true, name: true } }),
      this.prisma.order.groupBy({ by: ['statusId'], _count: { _all: true } }),
    ]);
    for (const group of groups) {
      const name = statuses.find((status) => status.id === group.statusId)?.name;
      const key = ORDER_KEYS[name as keyof typeof ORDER_KEYS];
      if (key) orders[key] = group._count._all;
    }
    return orders;
  }

  private async monthly(): Promise<DashboardMonthDto[]> {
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
        (SELECT count(*)::int FROM establishment e
          WHERE ${brasiliaMonth(Prisma.sql`e."createdAt"`)} = m.month) AS "establishments",
        (SELECT count(*)::int FROM beneficiary_entity b
          WHERE ${brasiliaMonth(Prisma.sql`b."createdAt"`)} = m.month) AS "beneficiaryEntities",
        (SELECT count(*)::int FROM food f
          WHERE ${brasiliaMonth(Prisma.sql`f."publishedAt"`)} = m.month) AS "foods",
        (SELECT count(*)::int FROM "order" o
          WHERE ${brasiliaMonth(Prisma.sql`o."orderDate"`)} = m.month) AS "orders",
        (SELECT count(*)::int FROM "order" o
          JOIN order_status s ON s.id = o."statusId"
          WHERE s.name = ${ORDER_STATUS.DONATED}
            AND ${brasiliaMonth(Prisma.sql`o."orderDate"`)} = m.month) AS "donations"
      FROM months m
      ORDER BY m.month
    `);
    return rows.map((row) => ({
      month: String(row.month),
      establishments: Number(row.establishments),
      beneficiaryEntities: Number(row.beneficiaryEntities),
      foods: Number(row.foods),
      orders: Number(row.orders),
      donations: Number(row.donations),
    }));
  }

  private async recentActions(): Promise<DashboardActionDto[]> {
    const rows = await this.prisma.auditLog.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: DASHBOARD_RECENT_ACTIONS,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        details: true,
        createdAt: true,
        administrator: { select: { name: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      administratorName: row.administrator?.name ?? administratorNameOf(row.details),
      createdAt: row.createdAt,
    }));
  }
}
