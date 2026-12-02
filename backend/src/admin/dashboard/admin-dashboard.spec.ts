import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

import { ROLE } from '../../auth/roles.constants';
import { ROLES_KEY } from '../../auth/roles.guard';
import type { PrismaService } from '../../prisma/prisma.service';
import { AdminDashboardController } from './admin-dashboard.controller';
import { AdminDashboardService, DASHBOARD_RECENT_ACTIONS } from './admin-dashboard.service';

const meta = (key: string, target: object): unknown => Reflect.getMetadata(key, target);

describe('admin dashboard', () => {
  it('lives at GET /admin/dashboard and requires the Administrator role', () => {
    expect(meta(PATH_METADATA, AdminDashboardController)).toBe('admin/dashboard');
    expect(meta(ROLES_KEY, AdminDashboardController)).toEqual([ROLE.ADMINISTRATOR]);
    const handler = AdminDashboardController.prototype.get;
    expect([meta(METHOD_METADATA, handler), meta(PATH_METADATA, handler)]).toEqual([
      RequestMethod.GET,
      '/',
    ]);
  });

  describe('service', () => {
    const fn = <T>(value: T) => jest.fn<() => Promise<T>>().mockResolvedValue(value);
    let prisma: Record<string, unknown>;

    beforeEach(() => {
      prisma = {
        establishment: { count: fn(4) },
        beneficiaryEntity: { count: fn(3) },
        user: { count: fn(2) },
        suggestion: { count: fn(1) },
        food: {
          count: jest
            .fn<(args: { where: { deleted?: boolean } }) => Promise<number>>()
            .mockImplementation(({ where }) => Promise.resolve(where.deleted === true ? 2 : 5)),
          groupBy: fn([
            { statusId: 1, _count: { _all: 5 } },
            { statusId: 3, _count: { _all: 1 } },
          ]),
        },
        foodStatus: {
          findMany: fn([
            { id: 1, name: 'Ativo' },
            { id: 2, name: 'Reservado' },
            { id: 3, name: 'Inativo' },
          ]),
        },
        order: {
          groupBy: fn([
            { statusId: 10, _count: { _all: 4 } },
            { statusId: 13, _count: { _all: 6 } },
          ]),
        },
        orderStatus: {
          findMany: fn([
            { id: 10, name: 'Pendente' },
            { id: 13, name: 'Doado' },
          ]),
        },
        $queryRaw: fn([
          {
            month: '2026-12',
            establishments: 1,
            beneficiaryEntities: 2,
            foods: 3,
            orders: 4,
            donations: 1,
          },
        ]),
        auditLog: {
          findMany: fn([
            {
              id: 9,
              action: 'category.create',
              entityType: 'Category',
              entityId: '4',
              details: { administrator: { name: 'Ana', email: 'ana@example.com' } },
              createdAt: new Date('2026-12-01T10:00:00Z'),
              administrator: null,
            },
          ]),
        },
      };
    });

    it('assembles totals, status counts, months and recent actions', async () => {
      const result = await new AdminDashboardService(prisma as unknown as PrismaService).get();

      expect(result.totals).toEqual({
        establishments: 4,
        beneficiaryEntities: 3,
        administrators: 2,
        availableFoods: 5,
        pendingSuggestions: 1,
      });
      expect(result.foods).toEqual({ active: 5, reserved: 0, inactive: 1, deleted: 2 });
      expect(result.orders).toEqual({
        pending: 4,
        inProgress: 0,
        rejected: 0,
        donated: 6,
        cancelled: 0,
      });
      expect(result.monthly).toEqual([
        {
          month: '2026-12',
          establishments: 1,
          beneficiaryEntities: 2,
          foods: 3,
          orders: 4,
          donations: 1,
        },
      ]);
      expect(result.recentActions).toEqual([
        {
          id: 9,
          action: 'category.create',
          entityType: 'Category',
          entityId: '4',
          administratorName: 'Ana',
          createdAt: new Date('2026-12-01T10:00:00Z'),
        },
      ]);
    });

    it('limits the recent actions and never exposes the e-mail', async () => {
      const result = await new AdminDashboardService(prisma as unknown as PrismaService).get();
      const auditLog = prisma.auditLog as { findMany: jest.Mock };

      expect(auditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: DASHBOARD_RECENT_ACTIONS }),
      );
      expect(JSON.stringify(result.recentActions)).not.toContain('ana@example.com');
    });
  });
});
