import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { PrismaService } from '../prisma/prisma.service';
import { STATS_CACHE_SECONDS, StatsService } from './stats.service';

describe('StatsService', () => {
  const establishmentCount = jest.fn<(args: unknown) => Promise<number>>();
  const beneficiaryCount = jest.fn<(args: unknown) => Promise<number>>();
  const orderCount = jest.fn<(args: unknown) => Promise<number>>();
  const prisma = {
    establishment: { count: establishmentCount },
    beneficiaryEntity: { count: beneficiaryCount },
    order: { count: orderCount },
  } as unknown as PrismaService;

  beforeEach(() => {
    jest.clearAllMocks();
    establishmentCount.mockResolvedValue(3);
    beneficiaryCount.mockResolvedValue(2);
    orderCount.mockResolvedValue(7);
  });

  it('counts active, confirmed institutions and donated orders', async () => {
    await expect(new StatsService(prisma).get(0)).resolves.toEqual({
      establishments: 3,
      beneficiaryEntities: 2,
      donations: 7,
    });

    const institutionWhere = {
      where: { deleted: false, user: { deleted: false, emailVerified: true } },
    };
    expect(establishmentCount).toHaveBeenCalledWith(institutionWhere);
    expect(beneficiaryCount).toHaveBeenCalledWith(institutionWhere);
    expect(orderCount).toHaveBeenCalledWith({ where: { status: { name: 'Doado' } } });
  });

  it('serves the cached value until it expires', async () => {
    const service = new StatsService(prisma);
    const ttl = STATS_CACHE_SECONDS * 1000;

    await service.get(0);
    orderCount.mockResolvedValue(8);

    await expect(service.get(ttl - 1)).resolves.toMatchObject({ donations: 7 });
    expect(orderCount).toHaveBeenCalledTimes(1);

    await expect(service.get(ttl)).resolves.toMatchObject({ donations: 8 });
    expect(orderCount).toHaveBeenCalledTimes(2);
  });
});
