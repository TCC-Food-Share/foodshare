import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@thallesp/nestjs-better-auth', () => ({
  Session: () => () => undefined,
}));

import { NotFoundException } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';

import { Prisma } from '../../../generated/prisma/client';
import { ROLE } from '../../auth/roles.constants';
import { ROLES_KEY } from '../../auth/roles.guard';
import type { PrismaService } from '../../prisma/prisma.service';
import { EstablishmentDashboardController } from './establishment-dashboard.controller';
import {
  calendarDaysSince,
  DASHBOARD_LIST_SIZE,
  EstablishmentDashboardService,
} from './establishment-dashboard.service';

const fn = <T>(value: T) => jest.fn<(args?: unknown) => Promise<T>>().mockResolvedValue(value);

describe('establishment dashboard', () => {
  it('lives at /establishments/me/dashboard and only for the establishment', () => {
    expect(Reflect.getMetadata(PATH_METADATA, EstablishmentDashboardController)).toBe(
      'establishments/me/dashboard',
    );
    expect(Reflect.getMetadata(ROLES_KEY, EstablishmentDashboardController)).toEqual([
      ROLE.ESTABLISHMENT,
    ]);
  });

  describe('calendarDaysSince', () => {
    it('counts calendar days in Brasília, not 24-hour blocks', () => {
      const now = new Date('2026-12-02T02:30:00Z');
      expect(calendarDaysSince(new Date('2026-11-30T23:00:00Z'), now)).toBe(1);
      expect(calendarDaysSince(new Date('2026-12-01T22:00:00Z'), now)).toBe(0);
    });
  });

  describe('service', () => {
    let prisma: Record<string, Record<string, jest.Mock>>;
    const service = () => new EstablishmentDashboardService(prisma as unknown as PrismaService);

    beforeEach(() => {
      prisma = {
        establishment: { findUnique: fn({ id: 7 }) },
        foodStatus: {
          findMany: fn([
            { id: 1, name: 'Ativo' },
            { id: 2, name: 'Reservado' },
            { id: 3, name: 'Inativo' },
          ]),
        },
        orderStatus: {
          findMany: fn([
            { id: 10, name: 'Pendente' },
            { id: 11, name: 'Em andamento' },
            { id: 13, name: 'Doado' },
          ]),
        },
        food: {
          groupBy: fn([
            { statusId: 1, _count: { _all: 4 } },
            { statusId: 2, _count: { _all: 1 } },
          ]),
          count: jest
            .fn<(args: { where: { expirationDate: { lt?: Date } } }) => Promise<number>>()
            .mockImplementation(({ where }) => Promise.resolve(where.expirationDate.lt ? 1 : 3)),
          findMany: fn([
            {
              id: 5,
              quantity: new Prisma.Decimal('2.5'),
              expirationDate: new Date('2026-12-03T00:00:00Z'),
              catalogItem: { name: 'Pão francês' },
              measurementUnit: { abbreviation: 'kg' },
              status: { name: 'Ativo' },
            },
          ]),
        },
        order: {
          groupBy: jest
            .fn<(args: { by: string[] }) => Promise<unknown[]>>()
            .mockImplementation(({ by }) =>
              Promise.resolve(
                by[0] === 'statusId'
                  ? [
                      { statusId: 10, _count: { _all: 2 } },
                      { statusId: 13, _count: { _all: 9 } },
                    ]
                  : [{ beneficiaryEntityId: 1 }, { beneficiaryEntityId: 2 }],
              ),
            ),
          findMany: fn([
            {
              id: 31,
              quantity: new Prisma.Decimal('1'),
              orderDate: new Date('2026-11-28T14:00:00Z'),
              food: { catalogItem: { name: 'Arroz' }, measurementUnit: { abbreviation: 'kg' } },
              beneficiaryEntity: { tradeName: null, companyName: 'Associação Vida' },
            },
          ]),
        },
        $queryRaw: fn([{ month: '2026-12', foods: 2, orders: 3, donations: 1 }]) as never,
      };
    });

    it('scopes everything to the establishment of the user', async () => {
      await service().get(42);
      expect(prisma.establishment.findUnique).toHaveBeenCalledWith({
        where: { userId: 42 },
        select: { id: true },
      });
      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { establishmentId: 7, deleted: false, status: { name: 'Pendente' } },
          orderBy: [{ orderDate: 'asc' }, { id: 'asc' }],
          take: DASHBOARD_LIST_SIZE,
        }),
      );
    });

    it('assembles totals, status counts and the attention lists', async () => {
      const result = await service().get(42);

      expect(result.totals).toEqual({
        availableFoods: 3,
        pendingOrders: 2,
        inProgressOrders: 0,
        donatedOrders: 9,
        beneficiariesServed: 2,
        expiredActiveFoods: 1,
      });
      expect(result.foods).toEqual({ active: 4, reserved: 1, inactive: 0 });
      expect(result.monthly).toEqual([{ month: '2026-12', foods: 2, orders: 3, donations: 1 }]);
      expect(result.expiringFoods).toEqual([
        {
          id: 5,
          name: 'Pão francês',
          quantity: '2.5',
          unit: 'kg',
          status: 'Ativo',
          expirationDate: new Date('2026-12-03T00:00:00Z'),
        },
      ]);
      expect(result.waitingOrders[0]).toMatchObject({
        id: 31,
        foodName: 'Arroz',
        beneficiaryName: 'Associação Vida',
        quantity: '1',
        unit: 'kg',
      });
    });

    it('answers 404 when the user has no establishment', async () => {
      prisma.establishment.findUnique = fn(null);
      await expect(service().get(42)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
