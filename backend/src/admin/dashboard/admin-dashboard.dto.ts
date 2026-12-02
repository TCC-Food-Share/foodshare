import { ApiProperty } from '@nestjs/swagger';

import { FoodActivityDto, OrderActivityDto } from '../institutions/admin-institution.dto';

export class DashboardTotalsDto {
  @ApiProperty({ example: 12, description: 'Estabelecimentos não excluídos' })
  establishments!: number;

  @ApiProperty({ example: 8, description: 'Entidades beneficiárias não excluídas' })
  beneficiaryEntities!: number;

  @ApiProperty({ example: 2, description: 'Administradores não excluídos' })
  administrators!: number;

  @ApiProperty({
    example: 5,
    description: 'Alimentos disponíveis no feed: "Ativo", não excluídos, não vencidos e com saldo',
  })
  availableFoods!: number;

  @ApiProperty({ example: 3, description: 'Sugestões aguardando análise' })
  pendingSuggestions!: number;
}

export class DashboardMonthDto {
  @ApiProperty({ example: '2026-11', description: 'Mês no fuso de Brasília (AAAA-MM)' })
  month!: string;

  @ApiProperty({ example: 2, description: 'Estabelecimentos cadastrados no mês' })
  establishments!: number;

  @ApiProperty({ example: 1, description: 'Entidades beneficiárias cadastradas no mês' })
  beneficiaryEntities!: number;

  @ApiProperty({ example: 9, description: 'Alimentos publicados no mês' })
  foods!: number;

  @ApiProperty({ example: 14, description: 'Pedidos feitos no mês' })
  orders!: number;

  @ApiProperty({ example: 6, description: 'Pedidos feitos no mês que terminaram "Doado"' })
  donations!: number;
}

export class DashboardActionDto {
  @ApiProperty({ example: 42 })
  id!: number;

  @ApiProperty({ example: 'category.create' })
  action!: string;

  @ApiProperty({ example: 'Category' })
  entityType!: string;

  @ApiProperty({ example: '7' })
  entityId!: string;

  @ApiProperty({ example: 'Maria Souza', nullable: true, type: String })
  administratorName!: string | null;

  @ApiProperty({ example: '2026-11-30T14:02:11.000Z' })
  createdAt!: Date;
}

export class AdminDashboardDto {
  @ApiProperty({ type: DashboardTotalsDto })
  totals!: DashboardTotalsDto;

  @ApiProperty({ type: FoodActivityDto, description: 'Alimentos por status; inclui excluídos' })
  foods!: FoodActivityDto;

  @ApiProperty({ type: OrderActivityDto, description: 'Pedidos por status; inclui excluídos' })
  orders!: OrderActivityDto;

  @ApiProperty({
    type: [DashboardMonthDto],
    description: 'Últimos 6 meses, do mais antigo ao atual',
  })
  monthly!: DashboardMonthDto[];

  @ApiProperty({ type: [DashboardActionDto], description: 'Últimas ações auditadas do painel' })
  recentActions!: DashboardActionDto[];
}
