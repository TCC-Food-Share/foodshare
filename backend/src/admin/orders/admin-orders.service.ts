import { Injectable, NotFoundException } from '@nestjs/common';

import { Prisma } from '../../../generated/prisma/client';
import { lockEstablishmentForShare } from '../../account-deletion/institution-locks';
import { type AuditAdministrator, AuditService } from '../../audit/audit.service';
import { publicName } from '../../common/institution-public';
import { lockFood, returnReservedQuantity } from '../../foods/food-order-effects';
import { lockOrders } from '../../orders/order-locks';
import { ORDER_STATUS } from '../../orders/orders.constants';
import { PrismaService } from '../../prisma/prisma.service';
import { brasiliaDay } from '../lists/common/day-month-year';
import { type Paginated, paginateInMemory } from '../lists/common/paginate-in-memory';
import type {
  AdminOrderDetailDto,
  AdminOrderRowDto,
  ListAdminOrdersQueryDto,
} from './admin-order.dto';

const INSTITUTION_SELECT = {
  select: { id: true, companyName: true, tradeName: true, deleted: true },
} as const;

const ORDER_INCLUDE = {
  status: true,
  food: {
    select: {
      id: true,
      deleted: true,
      catalogItem: { select: { name: true, category: { select: { name: true } } } },
      measurementUnit: { select: { name: true, abbreviation: true } },
    },
  },
  beneficiaryEntity: INSTITUTION_SELECT,
  establishment: INSTITUTION_SELECT,
  cancellationReason: { select: { name: true } },
} as const satisfies Prisma.OrderInclude;

type OrderRow = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

type InstitutionRow = OrderRow['establishment'];

const AUDIT_ENTITY = 'Order';

interface SearchableRow extends AdminOrderRowDto {
  searchText: string[];
}

const orderNotFound = () => new NotFoundException('Order not found.');

@Injectable()
export class AdminOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListAdminOrdersQueryDto): Promise<Paginated<AdminOrderRowDto>> {
    const orders = await this.prisma.order.findMany({
      where: {
        ...(query.status !== undefined && { status: { name: query.status } }),
        ...(query.situation !== undefined && { deleted: query.situation === 'deleted' }),
      },
      include: ORDER_INCLUDE,
    });

    const rows: SearchableRow[] = orders.map((order) => ({
      ...toRow(order),
      searchText: [
        order.food.catalogItem.name,
        order.beneficiaryEntity.companyName,
        order.beneficiaryEntity.tradeName ?? '',
        order.establishment.companyName,
        order.establishment.tradeName ?? '',
        brasiliaDay.format(order.orderDate),
      ],
    }));

    const result = paginateInMemory(
      rows,
      {
        page: query.page,
        pageSize: query.pageSize,
        search: query.search,
        sort: query.sort ?? 'orderDate',
        order: query.sort ? query.order : (query.order ?? 'desc'),
      },
      {
        searchText: (row) => row.searchText,
        sortValues: {
          orderDate: (row) => row.orderDate.getTime(),
          food: (row) => row.food.name,
          quantity: (row) => Number(row.quantity),
          status: (row) => row.status,
          beneficiaryEntity: (row) => row.beneficiaryEntity.publicName,
          establishment: (row) => row.establishment.publicName,
        },
      },
    );
    return { ...result, data: result.data.map(({ searchText: _text, ...row }) => row) };
  }

  async get(id: number): Promise<AdminOrderDetailDto> {
    const order = await this.prisma.order.findUnique({ where: { id }, include: ORDER_INCLUDE });
    if (!order) throw orderNotFound();
    return {
      ...toRow(order),
      food: {
        id: order.food.id,
        name: order.food.catalogItem.name,
        category: order.food.catalogItem.category.name,
      },
      acceptedAt: order.acceptedAt,
      quantityUpdatedAt: order.quantityUpdatedAt,
      cancellationReason: order.cancellationReason?.name ?? null,
      cancelledBy: order.cancelledBy,
    };
  }

  async remove(actor: AuditAdministrator, id: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const owner = await tx.order.findUnique({
        where: { id },
        select: { foodId: true, establishmentId: true },
      });
      if (!owner) throw orderNotFound();
      if (!(await lockEstablishmentForShare(tx, owner.establishmentId))) throw orderNotFound();
      await lockFood(tx, owner.foodId);
      await lockOrders(tx, { id });

      const order = await tx.order.findUnique({ where: { id }, include: ORDER_INCLUDE });
      if (!order) throw orderNotFound();

      const returnsStock = order.status.name === ORDER_STATUS.IN_PROGRESS && !order.food.deleted;
      if (returnsStock) await returnReservedQuantity(tx, order.foodId, order.quantity);

      await tx.order.delete({ where: { id } });

      await this.audit.record(tx, {
        administrator: actor,
        action: 'order.delete',
        entityType: AUDIT_ENTITY,
        entityId: id,
        details: {
          food: { id: order.food.id, name: order.food.catalogItem.name },
          beneficiaryEntity: {
            id: order.beneficiaryEntity.id,
            companyName: order.beneficiaryEntity.companyName,
          },
          establishment: {
            id: order.establishment.id,
            companyName: order.establishment.companyName,
          },
          status: order.status.name,
          quantity: order.quantity.toFixed(2),
          unit: order.food.measurementUnit.abbreviation,
          orderDate: order.orderDate.toISOString(),
          returnedQuantity: returnsStock ? order.quantity.toFixed(2) : '0.00',
        },
      });
    });
  }
}

function toInstitution(institution: InstitutionRow): AdminOrderRowDto['establishment'] {
  return {
    id: institution.id,
    publicName: publicName(institution.tradeName, institution.companyName),
    companyName: institution.companyName,
    deleted: institution.deleted,
  };
}

function toRow(order: OrderRow): AdminOrderRowDto {
  return {
    id: order.id,
    orderDate: order.orderDate,
    food: { id: order.food.id, name: order.food.catalogItem.name },
    quantity: order.quantity.toFixed(2),
    measurementUnit: {
      name: order.food.measurementUnit.name,
      abbreviation: order.food.measurementUnit.abbreviation,
    },
    type: order.type,
    status: order.status.name,
    deleted: order.deleted,
    beneficiaryEntity: toInstitution(order.beneficiaryEntity),
    establishment: toInstitution(order.establishment),
  };
}
