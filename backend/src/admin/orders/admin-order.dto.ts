import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

import { OrderCancelledBy, OrderType } from '../../../generated/prisma/client';
import { ORDER_STATUS_NAMES } from '../../orders/orders.constants';
import { createAdminListQueryDto } from '../lists/common/admin-list-query.dto';

export const ADMIN_ORDER_SORT_FIELDS = [
  'orderDate',
  'food',
  'quantity',
  'status',
  'beneficiaryEntity',
  'establishment',
] as const;

export const ADMIN_ORDER_SITUATIONS = ['active', 'deleted'] as const;

export type AdminOrderSituation = (typeof ADMIN_ORDER_SITUATIONS)[number];

export class ListAdminOrdersQueryDto extends createAdminListQueryDto(ADMIN_ORDER_SORT_FIELDS) {
  @ApiPropertyOptional({ enum: ORDER_STATUS_NAMES, description: 'Filtra por status do pedido' })
  @IsOptional()
  @IsIn(ORDER_STATUS_NAMES)
  status?: string;

  @ApiPropertyOptional({
    enum: ADMIN_ORDER_SITUATIONS,
    description:
      'Filtra por situação: `active` (não excluídos) ou `deleted` (excluídos). Sem o filtro, ' +
      'traz os dois (DT63)',
  })
  @IsOptional()
  @IsIn(ADMIN_ORDER_SITUATIONS)
  situation?: AdminOrderSituation;
}

class AdminOrderFoodDto {
  @ApiProperty({ example: 100 })
  id!: number;

  @ApiProperty({ example: 'Arroz, integral', description: 'Nome do item do catálogo' })
  name!: string;
}

class AdminOrderUnitDto {
  @ApiProperty({ example: 'Quilograma' })
  name!: string;

  @ApiProperty({ example: 'kg' })
  abbreviation!: string;
}

class AdminOrderInstitutionDto {
  @ApiProperty({ example: 30 })
  id!: number;

  @ApiProperty({
    example: 'Associação Esperança',
    description: 'Nome fantasia ou, sem ele, razão social',
  })
  publicName!: string;

  @ApiProperty({ example: 'Associação Esperança de Birigui' })
  companyName!: string;

  @ApiProperty({ example: false, description: 'Instituição excluída logicamente' })
  deleted!: boolean;
}

export class AdminOrderRowDto {
  @ApiProperty({ example: 500 })
  id!: number;

  @ApiProperty({ example: '2026-11-05T13:00:00.000Z' })
  orderDate!: Date;

  @ApiProperty({ type: AdminOrderFoodDto })
  food!: AdminOrderFoodDto;

  @ApiProperty({ example: '2.00', description: 'Quantidade pedida, como string' })
  quantity!: string;

  @ApiProperty({ type: AdminOrderUnitDto })
  measurementUnit!: AdminOrderUnitDto;

  @ApiProperty({ enum: OrderType, example: OrderType.PARTIAL })
  type!: OrderType;

  @ApiProperty({ example: 'Pendente' })
  status!: string;

  @ApiProperty({ example: false, description: 'Pedido excluído logicamente' })
  deleted!: boolean;

  @ApiProperty({ type: AdminOrderInstitutionDto })
  beneficiaryEntity!: AdminOrderInstitutionDto;

  @ApiProperty({ type: AdminOrderInstitutionDto })
  establishment!: AdminOrderInstitutionDto;
}

export class PaginatedAdminOrdersDto {
  @ApiProperty({ type: [AdminOrderRowDto] })
  data!: AdminOrderRowDto[];

  @ApiProperty({ example: 42 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  pageSize!: number;
}

class AdminOrderDetailFoodDto extends AdminOrderFoodDto {
  @ApiProperty({ example: 'Grãos e cereais' })
  category!: string;
}

export class AdminOrderDetailDto extends AdminOrderRowDto {
  @ApiProperty({ type: AdminOrderDetailFoodDto })
  declare food: AdminOrderDetailFoodDto;

  @ApiProperty({ example: '2026-11-06T10:00:00.000Z', nullable: true, type: Date })
  acceptedAt!: Date | null;

  @ApiProperty({
    example: null,
    nullable: true,
    type: Date,
    description: 'Última vez que a quantidade acompanhou o estoque (RN20, DT31, DT32)',
  })
  quantityUpdatedAt!: Date | null;

  @ApiProperty({
    example: null,
    nullable: true,
    type: String,
    description: 'Motivo do cancelamento',
  })
  cancellationReason!: string | null;

  @ApiProperty({
    enum: OrderCancelledBy,
    nullable: true,
    example: null,
    description: 'Quem cancelou (DT33)',
  })
  cancelledBy!: OrderCancelledBy | null;
}
