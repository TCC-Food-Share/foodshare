import { Injectable } from '@nestjs/common';

import { ORDER_STATUS } from '../orders/orders.constants';
import { PrismaService } from '../prisma/prisma.service';
import type { PublicStatsDto } from './stats.dto';

export const STATS_CACHE_SECONDS = 300;

@Injectable()
export class StatsService {
  private cached?: { value: PublicStatsDto; expiresAt: number };

  constructor(private readonly prisma: PrismaService) {}

  async get(now: number = Date.now()): Promise<PublicStatsDto> {
    if (this.cached && this.cached.expiresAt > now) return this.cached.value;

    const activeInstitution = { deleted: false, user: { deleted: false, emailVerified: true } };
    const [establishments, beneficiaryEntities, donations] = await Promise.all([
      this.prisma.establishment.count({ where: activeInstitution }),
      this.prisma.beneficiaryEntity.count({ where: activeInstitution }),
      this.prisma.order.count({ where: { status: { name: ORDER_STATUS.DONATED } } }),
    ]);

    const value = { establishments, beneficiaryEntities, donations };
    this.cached = { value, expiresAt: now + STATS_CACHE_SECONDS * 1000 };
    return value;
  }
}
